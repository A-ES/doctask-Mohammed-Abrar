"""RAG service for document chunks indexing, vector similarity retrieval,
and run insights (claims, rules, findings) retrieval.
"""

from __future__ import annotations

import hashlib
import logging
import math
import os
import re
import uuid
from typing import Any, Optional

from sqlalchemy import select, text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from src.models.chat import DocumentChunk
from src.models.claims import Claim, SourceLocation
from src.models.documents import Document, DocumentVersion
from src.models.piles import Pile, PileDocument
from src.models.runs import Run, RunStep


# ─── Embedding Generation ───────────────────────────────────────────────────────

EMBEDDING_DIM = 1536


def compute_deterministic_embedding(text_content: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """Generate a deterministic, normalized 1536-dimensional semantic vector.
    
    Uses token hashing and n-gram projections with L2 normalization.
    This guarantees:
    - Same text always gives the exact same vector.
    - Word/token overlaps yield high cosine similarity.
    - Runs completely local/offline without external API calls or network dependencies.
    """
    if not text_content:
        return [0.0] * dim

    vec = [0.0] * dim
    # Normalize text to lower-case tokens
    tokens = re.findall(r"\w+", text_content.lower())
    if not tokens:
        tokens = [text_content.strip()]

    # Unigrams and bigrams
    features: list[str] = list(tokens)
    for i in range(len(tokens) - 1):
        features.append(f"{tokens[i]}_{tokens[i+1]}")

    for feat in features:
        # Generate 4 distinct hash buckets per feature for dense representation
        h = hashlib.sha256(feat.encode("utf-8")).digest()
        for b in range(0, min(16, len(h) - 3), 4):
            idx = int.from_bytes(h[b:b+2], byteorder="little") % dim
            sign = 1.0 if (h[b+2] % 2 == 0) else -1.0
            weight = 1.0 + (h[b+3] % 5) * 0.2
            vec[idx] += sign * weight

    # L2 normalize
    norm_sq = sum(x * x for x in vec)
    if norm_sq > 0:
        norm = math.sqrt(norm_sq)
        vec = [round(x / norm, 6) for x in vec]
    else:
        vec[0] = 1.0

    return vec


def cosine_similarity(v1: list[float], v2: list[float]) -> float:
    """Compute cosine similarity between two float vectors."""
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))
    if norm1 == 0.0 or norm2 == 0.0:
        return 0.0
    return dot / (norm1 * norm2)


# ─── Chunk Indexing ───────────────────────────────────────────────────────────


def index_chunks_for_pile(session: Session, pile_id: uuid.UUID, org_id: str) -> int:
    """Ensure document_chunks has indexed chunks for the given pile and org.
    
    Checks existing document_chunks rows for (pile_id, org_id). If empty,
    populates chunks from pipeline run_steps or document text.
    Returns the total number of chunks available for the pile.
    """
    # Count existing chunks
    existing_count = session.execute(
        select(DocumentChunk)
        .where(DocumentChunk.pile_id == pile_id, DocumentChunk.org_id == org_id)
    ).scalars().all()
    if existing_count:
        return len(existing_count)

    # Find documents in this pile
    pile_docs = session.execute(
        select(PileDocument).where(PileDocument.pile_id == pile_id)
    ).scalars().all()
    if not pile_docs:
        return 0

    total_indexed = 0

    all_runs = session.execute(
        select(Run)
        .where(Run.pile_id == pile_id)
        .order_by(Run.started_at.desc())
    ).scalars().all()

    for pd in pile_docs:
        doc_id = pd.document_id
        doc_str = str(doc_id)

        # Find document runs specifically matching this document, or all pile runs
        doc_runs = [
            r for r in all_runs
            if r.config_snapshot and r.config_snapshot.get("document_id") == doc_str
        ]
        if not doc_runs:
            doc_runs = all_runs

        chunks_found: list[dict[str, Any]] = []
        source_run_id: Optional[uuid.UUID] = None
        source_version_id: Optional[uuid.UUID] = None

        # Resolve latest document version
        versions = session.execute(
            select(DocumentVersion)
            .where(DocumentVersion.document_id == doc_id)
            .order_by(DocumentVersion.created_at.desc())
        ).scalars().all()
        if versions:
            source_version_id = versions[0].id

        for r in doc_runs:
            cfg_version = r.config_snapshot.get("document_version_id") if r.config_snapshot else None
            if cfg_version:
                try:
                    source_version_id = uuid.UUID(cfg_version)
                except Exception:
                    pass

            steps = session.execute(
                select(RunStep)
                .where(RunStep.run_id == r.id)
                .order_by(RunStep.step_order.asc())
            ).scalars().all()
            for step in steps:
                out = step.output_state or {}
                if "chunks" in out and isinstance(out["chunks"], list) and out["chunks"]:
                    chunks_found = out["chunks"]
                    source_run_id = r.id
                    break
            if chunks_found:
                break

        # Fallback: if no run steps have chunks, generate simple chunks from document version
        if not chunks_found:
            versions = session.execute(
                select(DocumentVersion)
                .where(DocumentVersion.document_id == doc_id)
                .order_by(DocumentVersion.created_at.desc())
            ).scalars().all()
            if versions:
                v = versions[0]
                source_version_id = v.id
                # Check for extracted text preview or file content
                text_to_chunk = ""
                doc = session.execute(
                    select(Document).where(Document.id == doc_id)
                ).scalar_one_or_none()
                if doc and doc.metadata_:
                    text_to_chunk = doc.metadata_.get("extracted_text", "")
                storage_loc = getattr(v, "storage_ref", None) or getattr(v, "storage_path", None)
                if not text_to_chunk and storage_loc:
                    try:
                        import os
                        if os.path.exists(storage_loc):
                            with open(storage_loc, "r", encoding="utf-8", errors="ignore") as f:
                                text_to_chunk = f.read(50000)
                    except Exception:
                        pass
                if text_to_chunk:
                    # Simple chunking
                    chunk_size = 500
                    stride = 400
                    for c_idx, start in enumerate(range(0, len(text_to_chunk), stride)):
                        end = min(start + chunk_size, len(text_to_chunk))
                        chunks_found.append({
                            "index": c_idx,
                            "text": text_to_chunk[start:end],
                            "start_offset": start,
                            "end_offset": end,
                        })

        for chunk_data in chunks_found:
            text_str = chunk_data.get("text", "")
            if not text_str.strip():
                continue
            emb = compute_deterministic_embedding(text_str)
            chunk_row = DocumentChunk(
                id=uuid.uuid4(),
                org_id=org_id,
                pile_id=pile_id,
                document_id=doc_id,
                document_version_id=source_version_id,
                run_id=source_run_id,
                chunk_index=chunk_data.get("index", 0),
                chunk_text=text_str,
                embedding=emb,
                metadata_={
                    "start_offset": chunk_data.get("start_offset"),
                    "end_offset": chunk_data.get("end_offset"),
                    "page_number": chunk_data.get("page_number", 1),
                },
            )
            session.add(chunk_row)
            total_indexed += 1

    session.commit()
    return total_indexed


# ─── Retrieval ─────────────────────────────────────────────────────────────────


def retrieve_top_k_chunks(
    session: Session,
    pile_id: uuid.UUID,
    org_id: str,
    query: str,
    k: int = 5,
) -> list[dict[str, Any]]:
    """Retrieve top-k relevant chunks for a pile strictly scoped to org_id.
    
    Guarantees:
    - Never returns chunks belonging to any other org (org_id is strictly filtered).
    - Returns up to k chunks ranked by cosine similarity and lexical relevance.
    """
    # Ensure pile chunks are indexed
    index_chunks_for_pile(session, pile_id, org_id)

    # Strictly filter by org_id and pile_id
    stmt = (
        select(DocumentChunk)
        .where(
            DocumentChunk.pile_id == pile_id,
            DocumentChunk.org_id == org_id,
        )
    )
    chunks = session.execute(stmt).scalars().all()
    if not chunks:
        return []

    query_vec = compute_deterministic_embedding(query)
    query_tokens = set(re.findall(r"\w+", query.lower()))

    # Load document filenames for citation formatting
    doc_ids = {c.document_id for c in chunks if c.document_id}
    doc_map: dict[uuid.UUID, str] = {}
    if doc_ids:
        docs = session.execute(
            select(Document).where(Document.id.in_(doc_ids))
        ).scalars().all()
        for d in docs:
            doc_map[d.id] = d.filename

    scored_chunks: list[tuple[float, DocumentChunk, str]] = []
    for c in chunks:
        # Cosine similarity
        chunk_vec = c.embedding or compute_deterministic_embedding(c.chunk_text)
        sim = cosine_similarity(query_vec, chunk_vec)

        # Lexical token match bonus
        chunk_tokens = set(re.findall(r"\w+", c.chunk_text.lower()))
        lexical_bonus = 0.0
        if query_tokens and chunk_tokens:
            common = query_tokens.intersection(chunk_tokens)
            lexical_bonus = 0.25 * (len(common) / len(query_tokens))

        total_score = sim + lexical_bonus
        doc_name = doc_map.get(c.document_id, "Document") if c.document_id else "Document"
        scored_chunks.append((total_score, c, doc_name))

    # Sort descending by score
    scored_chunks.sort(key=lambda x: x[0], reverse=True)
    top_chunks = scored_chunks[:k]

    results = []
    for score, c, doc_name in top_chunks:
        page_num = c.metadata_.get("page_number", 1) if c.metadata_ else 1
        results.append({
            "chunk_id": f"chunk {c.chunk_index}",
            "chunk_index": c.chunk_index,
            "document_id": str(c.document_id) if c.document_id else None,
            "document_name": doc_name,
            "page_number": page_num,
            "text": c.chunk_text,
            "score": round(score, 4),
        })

    return results


def retrieve_run_insights(
    session: Session,
    run_id: uuid.UUID,
    org_id: str,
) -> dict[str, Any]:
    """Retrieve claims, rules evaluations, and findings for a specific run.
    
    Verifies that the run belongs to a pile/document in the user's org.
    """
    # Verify run exists and belongs to org
    run = session.execute(
        select(Run).where(Run.id == run_id)
    ).scalar_one_or_none()
    if not run:
        return {"claims": [], "findings": [], "approval_decisions": []}

    # Verify pile org ownership if run has a pile_id
    if run.pile_id:
        pile = session.execute(
            select(Pile).where(Pile.id == run.pile_id, Pile.org_id == org_id)
        ).scalar_one_or_none()
        if not pile:
            # Org mismatch!
            return {"claims": [], "findings": [], "approval_decisions": []}

    # Retrieve claims and source locations
    claims_rows = session.execute(
        select(Claim).where(Claim.run_id == run_id)
    ).scalars().all()

    claims_data = []
    for cl in claims_rows:
        locations = session.execute(
            select(SourceLocation).where(SourceLocation.claim_id == cl.id)
        ).scalars().all()
        loc_summaries = [
            {
                "page": loc.page_number,
                "start": loc.start_offset,
                "end": loc.end_offset,
            }
            for loc in locations
        ]
        claims_data.append({
            "id": str(cl.id),
            "field_name": cl.field_name,
            "text": cl.extracted_text,
            "claim_type": cl.claim_type,
            "confidence": float(cl.confidence) if cl.confidence is not None else None,
            "extraction_method": cl.extraction_method,
            "locations": loc_summaries,
        })

    # Retrieve findings from run steps
    steps = session.execute(
        select(RunStep).where(RunStep.run_id == run_id).order_by(RunStep.step_order.asc())
    ).scalars().all()

    findings_data: list[dict[str, Any]] = []
    for st in steps:
        out = st.output_state or {}
        if "findings" in out and isinstance(out["findings"], list):
            findings_data.extend(out["findings"])
        elif "claim_findings" in out and isinstance(out["claim_findings"], list):
            findings_data.extend(out["claim_findings"])
        elif "source_findings" in out and isinstance(out["source_findings"], list):
            findings_data.extend(out["source_findings"])

    # Deduplicate findings by rule_id and verdict/description
    deduped_findings: list[dict[str, Any]] = []
    seen = set()
    for f in findings_data:
        key = (f.get("rule_id"), f.get("verdict"), str(f.get("description", ""))[:50])
        if key not in seen:
            seen.add(key)
            deduped_findings.append(f)

    # Build or retrieve full compliance audit report
    report: Optional[dict[str, Any]] = None
    document_filename: Optional[str] = None
    try:
        from src.pipeline.compliance_engine import (
            ExtractedClaim,
            build_compliance_report,
            evaluate_compliance_rules,
            extract_named_facts,
        )

        doc_id = run.config_snapshot.get("document_id") if run.config_snapshot else None
        doc_type = None
        extracted_text = ""

        if doc_id:
            try:
                doc = session.execute(
                    select(Document).where(Document.id == uuid.UUID(str(doc_id)))
                ).scalar_one_or_none()
                if doc:
                    document_filename = doc.filename
                    doc_type = doc.document_type
                    if doc.metadata_:
                        extracted_text = doc.metadata_.get("extracted_text", "")
            except Exception:
                pass

        if not extracted_text:
            text_step = session.execute(
                select(RunStep).where(RunStep.run_id == run_id, RunStep.step_name == "extract_text")
            ).scalar_one_or_none()
            if text_step and text_step.output_state:
                extracted_text = text_step.output_state.get("extracted_text", "")

        if not extracted_text and doc_id:
            try:
                vers = session.execute(
                    select(DocumentVersion)
                    .where(DocumentVersion.document_id == uuid.UUID(str(doc_id)))
                    .order_by(DocumentVersion.created_at.desc())
                ).scalars().all()
                if vers:
                    v = vers[0]
                    loc = getattr(v, "storage_ref", None) or getattr(v, "storage_path", None)
                    if loc and os.path.exists(loc):
                        with open(loc, "r", encoding="utf-8", errors="ignore") as f:
                            extracted_text = f.read(50000)
            except Exception:
                pass

        if not extracted_text and run.pile_id:
            try:
                pdoc_row = session.execute(
                    select(PileDocument).where(PileDocument.pile_id == run.pile_id)
                ).scalars().first()
                if pdoc_row:
                    pdoc = session.execute(
                        select(Document).where(Document.id == pdoc_row.document_id)
                    ).scalar_one_or_none()
                    if pdoc:
                        document_filename = pdoc.filename
                        doc_type = pdoc.document_type
                        if pdoc.metadata_:
                            extracted_text = pdoc.metadata_.get("extracted_text", "")
            except Exception:
                pass

        if extracted_text:
            claims_step = session.execute(
                select(RunStep).where(RunStep.run_id == run_id, RunStep.step_name == "extract_claims")
            ).scalar_one_or_none()
            raw_claims = (claims_step.output_state or {}).get("claims", []) if claims_step else []

            ext_claims = []
            if raw_claims:
                for c in raw_claims:
                    ext_claims.append(
                        ExtractedClaim(
                            claim_id=c.get("claim_id") or c.get("id") or str(uuid.uuid4()),
                            field=c.get("field", "unlabeled"),
                            value=c.get("value", c.get("claim_text", "")),
                            normalized_value=c.get("normalized_value"),
                            verbatim_quote=c.get("verbatim_quote", c.get("claim_text", "")),
                            start_offset=c.get("start_offset", 0),
                            end_offset=c.get("end_offset", 0),
                            clause_ref=c.get("clause_ref"),
                            section_id=c.get("section_id"),
                            page_number=c.get("page_number", 1),
                            confidence=float(c.get("confidence", 0.9)),
                            extra_evidence=c.get("extra_evidence", []),
                        )
                    )
            else:
                ext_claims = extract_named_facts(extracted_text, doc_type=doc_type)

            checks = evaluate_compliance_rules(
                ext_claims,
                extracted_text,
                doc_type=doc_type,
                document_name=document_filename or "document.txt",
            )
            report = build_compliance_report(
                run_id=str(run_id),
                status=run.status,
                filename=document_filename,
                text=extracted_text,
                claims=ext_claims,
                checks=checks,
            )
    except Exception as exc:
        logger.warning("Could not assemble compliance report for run %s: %s", run_id, exc)

    return {
        "run_id": str(run_id),
        "status": run.status,
        "claims": claims_data,
        "findings": deduped_findings,
        "report": report,
        "document_name": document_filename or "document.txt",
    }


def build_rag_context(
    chunks: list[dict[str, Any]],
    run_insights: Optional[dict[str, Any]] = None,
) -> str:
    """Format retrieved document chunks and run findings into structured LLM context."""
    sections = []

    # 1. Full Structured Compliance Audit Report (Priority Context)
    if run_insights and run_insights.get("report"):
        rep = run_insights["report"]
        doc_info = rep.get("document_info", {})
        doc_name = doc_info.get("filename") or run_insights.get("document_name") or "Loan Agreement"
        doc_type = doc_info.get("document_type", "loan_agreement")
        overall_verdict = rep.get("overall_verdict", "UNKNOWN")
        risk_score = rep.get("risk_score", {})
        summary = rep.get("summary", [])
        key_terms = rep.get("key_terms", [])
        checks = rep.get("checks", [])

        r_lines = [
            f"--- COMPLIANCE AUDIT REPORT & REGULATORY EVALUATION FOR [{doc_name}] ---",
            f"Document: {doc_name} (Type: {doc_type})",
            f"Overall Compliance Verdict: {overall_verdict}",
            f"Risk Score: {risk_score.get('score', 0)}/100 (Risk Level: {risk_score.get('label', 'Low')})",
        ]

        if summary:
            r_lines.append("\nEXECUTIVE SUMMARY:")
            for s in summary:
                r_lines.append(f"- {s}")

        if key_terms:
            r_lines.append("\nKEY EXTRACTED LOAN TERMS:")
            for kt in key_terms:
                field = kt.get("field", "")
                val = kt.get("value", "")
                quote = kt.get("quote", "")
                clause = kt.get("clause") or ""
                r_lines.append(f"- {field.upper()}: {val} (Clause: {clause}, Source Quote: \"{quote}\")")

        if checks:
            r_lines.append("\nREGULATORY RULE EVALUATIONS (MF-001 through MF-004):")
            for ck in checks:
                r_id = ck.get("rule_id")
                desc = ck.get("rule_description")
                verdict = ck.get("verdict")
                thresh = ck.get("threshold")
                val = ck.get("value_found")
                expl = ck.get("explanation")
                action = ck.get("recommended_action")
                ev = ck.get("evidence", {})
                quote = ev.get("quote", "")
                clause = ev.get("clause_ref", "")
                r_lines.append(
                    f"- [{r_id}] {desc}\n"
                    f"  Verdict: {verdict}\n"
                    f"  Threshold: {thresh} | Value Found: {val}\n"
                    f"  Explanation: {expl}\n"
                    f"  Recommended Action: {action}\n"
                    f"  Source Quote: \"{quote}\" ({clause})"
                )

        sections.append("\n".join(r_lines))

    # 2. Additional Pipeline Run Insights / Custom Findings
    if run_insights and (run_insights.get("claims") or run_insights.get("findings")):
        claims = run_insights.get("claims", [])
        findings = run_insights.get("findings", [])

        run_lines = []
        if findings:
            run_lines.append("ADDITIONAL RULE FINDINGS:")
            for f in findings:
                rule_id = f.get("rule_id", "Unknown Rule")
                verdict = f.get("verdict", "indeterminate")
                reason = f.get("reason") or f.get("description", "No details")
                severity = f.get("severity", "medium")
                run_lines.append(
                    f"- Rule: {rule_id} | Verdict: {verdict.upper()} | Severity: {severity}\n  Details: {reason}"
                )

        if claims and not (run_insights.get("report") and run_insights["report"].get("key_terms")):
            run_lines.append("\nEXTRACTED CLAIMS:")
            for cl in claims[:20]:
                field = cl.get("field_name") or cl.get("claim_type") or "fact"
                text_val = cl.get("text", "")
                locs = ", ".join(f"page {l.get('page')}" for l in cl.get("locations", []) if l.get("page"))
                loc_str = f" [{locs}]" if locs else ""
                run_lines.append(f"- Claim ({field}){loc_str}: \"{text_val}\"")

        if run_lines:
            sections.append("\n".join(run_lines))

    # 3. Document Text Chunks
    if chunks:
        chunk_lines = ["--- DOCUMENT CONTEXT (Cite sources as [doc name, page/chunk id]) ---"]
        for c in chunks:
            doc_name = c.get("document_name", "Document")
            chunk_id = c.get("chunk_id", "chunk")
            text_preview = c.get("text", "").strip()
            chunk_lines.append(f"[{doc_name}, {chunk_id}]:\n{text_preview}\n")
        sections.append("\n".join(chunk_lines))

    if not sections:
        return "No relevant documents or findings were found in the selected portfolio."

    return "\n\n".join(sections)
