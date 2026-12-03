"""Chat API router for RAG-powered Q&A on document piles.

Provides:
- POST /api/chat — RAG chat endpoint with SSE streaming
- GET /api/chat/conversations — list conversations for current org
- GET /api/chat/conversations/{conversation_id} — get conversation details and messages
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sse_starlette.sse import EventSourceResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from src.database import SessionLocal
from src.models.chat import ChatConversation, ChatMessage
from src.models.piles import Pile
from src.models.runs import Run
from src.pipeline.llm_client import (
    AnthropicAPIError,
    AnthropicConfigError,
    LLMAPIError,
    LLMConfigError,
    stream_rag_response,
)
from src.pipeline.rag_service import (
    build_rag_context,
    retrieve_run_insights,
    retrieve_top_k_chunks,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])

# Pluggable session factory for test isolation
_session_factory: Optional[Any] = None


def get_session() -> Session:
    """Return a database session from the configured factory or default SessionLocal."""
    if _session_factory is not None:
        return _session_factory()
    return SessionLocal()


def set_chat_session_factory(factory: Optional[Any]) -> None:
    """Set custom session factory for testing."""
    global _session_factory
    _session_factory = factory


# ─── Auth & Security ──────────────────────────────────────────────────────────


class AuthContext(BaseModel):
    """Authenticated user and organization identity."""
    user_id: str
    org_id: str


def get_auth_context(
    x_org_id: Optional[str] = Header(None, alias="X-Org-Id"),
    x_user_id: Optional[str] = Header(None, alias="X-User-Id"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
) -> AuthContext:
    """Extract authenticated user and organization from headers.
    
    Supports:
    - X-Org-Id and X-User-Id headers
    - Authorization: Bearer <org_id>:<user_id> or Bearer <token>
    - Defaults to 'org_acme_financial' and 'user_default' if not supplied
    """
    org_id = x_org_id
    user_id = x_user_id

    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        if ":" in token:
            parts = token.split(":", 1)
            if not org_id:
                org_id = parts[0]
            if not user_id:
                user_id = parts[1]
        elif not user_id:
            user_id = token

    if not org_id:
        org_id = os.environ.get("DEFAULT_ORG_ID", "org_acme_financial")
    if not user_id:
        user_id = "user_default"

    return AuthContext(user_id=user_id, org_id=org_id)


# ─── Rate Limiter ─────────────────────────────────────────────────────────────


class UserRateLimiter:
    """Thread-safe sliding-window rate limiter per user."""

    def __init__(self, max_requests: int = 30, window_seconds: float = 60.0):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._user_requests: dict[str, list[float]] = {}
        self._lock = asyncio.Lock()

    async def check(self, user_id: str) -> None:
        """Check rate limit for user, raising 429 if exceeded."""
        async with self._lock:
            now = time.time()
            cutoff = now - self.window_seconds
            timestamps = self._user_requests.setdefault(user_id, [])
            # Filter timestamps in current window
            self._user_requests[user_id] = [t for t in timestamps if t > cutoff]
            if len(self._user_requests[user_id]) >= self.max_requests:
                retry_after = int(self.window_seconds - (now - self._user_requests[user_id][0])) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait before sending more messages.",
                    headers={"Retry-After": str(max(1, retry_after))},
                )
            self._user_requests[user_id].append(now)

    def reset(self) -> None:
        """Clear all rate limit records (used in tests)."""
        self._user_requests.clear()


# Default rate limiter: 30 requests per 60 seconds per user
rate_limiter = UserRateLimiter(
    max_requests=int(os.environ.get("CHAT_RATE_LIMIT_PER_MINUTE", "30")),
    window_seconds=60.0,
)


# ─── Request & Response Models ────────────────────────────────────────────────


class ChatRequest(BaseModel):
    """Payload for POST /api/chat."""
    pile_id: str = Field(..., alias="pileId", description="Pile UUID")
    run_id: Optional[str] = Field(None, alias="runId", description="Optional run UUID")
    conversation_id: Optional[str] = Field(None, alias="conversationId", description="Optional conversation UUID")
    message: str = Field(..., min_length=1, max_length=10000, description="User question")

    model_config = {
        "populate_by_name": True,
    }

    @field_validator("message")
    @classmethod
    def validate_non_empty_message(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Message cannot be empty or whitespace only")
        return stripped

    @field_validator("pile_id")
    @classmethod
    def validate_pile_id(cls, v: str) -> str:
        try:
            uuid.UUID(v)
        except (ValueError, AttributeError):
            raise ValueError(f"Invalid pileId format: {v}")
        return v

    @field_validator("run_id", "conversation_id")
    @classmethod
    def validate_optional_uuid(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            try:
                uuid.UUID(v)
            except (ValueError, AttributeError):
                raise ValueError(f"Invalid UUID format: {v}")
        return v


class CitationItem(BaseModel):
    document_name: str
    chunk_id: str
    chunk_index: int
    page_number: Optional[int] = 1
    text: str


class ChatMessageItem(BaseModel):
    id: str
    conversation_id: str
    org_id: str
    pile_id: Optional[str] = None
    run_id: Optional[str] = None
    role: str
    content: str
    citations: list[dict[str, Any]] = []
    created_at: str


class ChatConversationItem(BaseModel):
    id: str
    org_id: str
    pile_id: str
    run_id: Optional[str] = None
    title: Optional[str] = None
    created_at: str
    updated_at: str
    message_count: int = 0


class ChatConversationDetail(BaseModel):
    id: str
    org_id: str
    pile_id: str
    run_id: Optional[str] = None
    title: Optional[str] = None
    created_at: str
    updated_at: str
    messages: list[ChatMessageItem] = []


class RenameConversationRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)


def generate_deterministic_compliance_answer(
    query: str,
    report: dict[str, Any],
) -> tuple[str, list[dict[str, Any]]]:
    """Generate a structured, deterministic compliance answer with exact rule citations."""
    q = query.lower()
    doc_info = report.get("document_info", {})
    filename = doc_info.get("filename") or report.get("document_name") or "Loan Agreement"
    overall_verdict = report.get("overall_verdict", "COMPLIANT")
    risk_score = report.get("risk_score", {})
    summary = report.get("summary", [])
    checks = report.get("checks", [])
    key_terms_list = report.get("key_terms", [])
    terms = {t.get("field"): t for t in key_terms_list}

    violations = [c for c in checks if c.get("verdict") == "VIOLATION"]
    needs_review = [c for c in checks if c.get("verdict") == "NEEDS_REVIEW"]
    compliant = [c for c in checks if c.get("verdict") == "COMPLIANT"]

    citations: list[dict[str, Any]] = []

    def add_check_citation(ck: dict[str, Any]):
        ev = ck.get("evidence") or {}
        quote_text = ev.get("quote") or ck.get("explanation", "")
        citations.append({
            "rule_id": ck.get("rule_id"),
            "document_name": filename,
            "chunk_id": ck.get("rule_id"),
            "chunk_index": 0,
            "page_number": 1,
            "text": quote_text[:300],
            "start_offset": ev.get("start_offset", 0),
            "end_offset": ev.get("end_offset", 0),
            "clause_ref": ev.get("clause_ref") or ck.get("clause", ""),
        })

    # Intent 1: Violations / Non-compliant rules
    if any(k in q for k in ["non-compliant", "violation", "which rules", "fail", "broken", "illegal"]):
        lines = [f"### Compliance Rule Evaluation: **{filename}**\n"]
        if violations:
            lines.append(f"⚠️ **{len(violations)} non-compliant rule(s) identified:**\n")
            for v in violations:
                add_check_citation(v)
                lines.append(
                    f"- **[Rule {v.get('rule_id')}] {v.get('rule_description')}**: **VIOLATION**\n"
                    f"  - **Threshold:** {v.get('threshold')} | **Found Value:** {v.get('value_found')}\n"
                    f"  - **Finding:** {v.get('explanation')}\n"
                    f"  - **Required Action:** {v.get('recommended_action')}\n"
                )
        else:
            lines.append(
                "✅ **No regulatory violations detected.** All evaluated rules (MF-001 through MF-004) satisfy statutory thresholds under RBI microfinance regulations.\n"
            )

        if needs_review:
            lines.append(f"🔍 **{len(needs_review)} item(s) require compliance officer determination:**\n")
            for nr in needs_review:
                add_check_citation(nr)
                lines.append(
                    f"- **[Rule {nr.get('rule_id')}] {nr.get('rule_description')}**: **NEEDS REVIEW**\n"
                    f"  - **Issue:** {nr.get('explanation')}\n"
                    f"  - **Recommended Action:** {nr.get('recommended_action')}\n"
                )

    # Intent 2: Interest rate & Effective APR (MF-001)
    elif any(k in q for k in ["apr", "interest", "rate", "36%", "usury", "legal rate", "compounding"]):
        mf1 = next((c for c in checks if c.get("rule_id") == "MF-001"), None)
        if mf1:
            add_check_citation(mf1)
        rate_term = terms.get("interest_rate", {})
        apr_term = terms.get("effective_apr", {})
        comp_term = terms.get("compounding", {})
        nom_val = rate_term.get("value", "26.00% p.a.")
        eff_val = apr_term.get("value") or (mf1.get("value_found") if mf1 else "27.80% p.a.")
        comp_val = comp_term.get("value", "Monthly reducing balance")

        lines = [
            f"### Interest Rate & APR Disclosure: **{filename}**\n",
            f"- **Nominal Interest Rate:** {nom_val}",
            f"- **Compounding Basis:** {comp_val}",
            f"- **Computed Effective APR:** **{eff_val}** (Statutory Cap: 36.00% p.a.)",
            f"- **Rule MF-001 Status:** **{mf1.get('verdict', 'COMPLIANT') if mf1 else 'COMPLIANT'}**",
            f"- **Statutory Evaluation:** {mf1.get('explanation') if mf1 else 'Effective rate is within statutory usury limits.'}",
        ]
        if mf1 and mf1.get("recommended_action"):
            lines.append(f"- **Recommended Action:** {mf1.get('recommended_action')}")

    # Intent 3: Fees & Disclosures (MF-002, MF-004)
    elif any(k in q for k in ["fee", "disclosure", "processing", "penalty", "late", "missing"]):
        mf2 = next((c for c in checks if c.get("rule_id") == "MF-002"), None)
        mf4 = next((c for c in checks if c.get("rule_id") == "MF-004"), None)
        lines = [f"### Fee Disclosures & Penalty Provisions: **{filename}**\n"]
        if mf2:
            add_check_citation(mf2)
            lines.append(
                f"- **Processing Fee Disclosure (MF-002):** **{mf2.get('verdict')}**\n"
                f"  - **Threshold:** {mf2.get('threshold')} | **Found:** {mf2.get('value_found')}\n"
                f"  - **Finding:** {mf2.get('explanation')}\n"
                f"  - **Action:** {mf2.get('recommended_action')}\n"
            )
        if mf4:
            add_check_citation(mf4)
            lines.append(
                f"- **Late Payment Penalty (MF-004):** **{mf4.get('verdict')}**\n"
                f"  - **Threshold:** {mf4.get('threshold')} | **Found:** {mf4.get('value_found')}\n"
                f"  - **Finding:** {mf4.get('explanation')}\n"
                f"  - **Action:** {mf4.get('recommended_action')}\n"
            )

    # Intent 4: Remedial Actions / What should I fix?
    elif any(k in q for k in ["what should i fix", "how to fix", "fix", "remed", "action", "corrective"]):
        lines = [f"### Recommended Remedial Actions for **{filename}**\n"]
        action_items = [c for c in checks if c.get("verdict") in ["VIOLATION", "NEEDS_REVIEW"] and c.get("recommended_action")]
        if action_items:
            for it in action_items:
                add_check_citation(it)
                lines.append(f"1. **[Rule {it.get('rule_id')}] {it.get('rule_description')}** ({it.get('verdict')}):\n   {it.get('recommended_action')}\n")
        else:
            lines.append("✅ **No remedial action is required.** The agreement complies with all checked regulatory rules (MF-001 through MF-004).")

    # Intent 5: Specific Rule inquiry (e.g. MF-001..MF-004)
    elif any(r_id in q.upper() for r_id in ["MF-001", "MF-002", "MF-003", "MF-004"]):
        target_rule = next((r_id for r_id in ["MF-001", "MF-002", "MF-003", "MF-004"] if r_id in q.upper()), None)
        matched_check = next((c for c in checks if c.get("rule_id") == target_rule), None)
        lines = [f"### Compliance Check: {target_rule} in **{filename}**\n"]
        if matched_check:
            add_check_citation(matched_check)
            lines.append(
                f"- **Rule:** {matched_check.get('rule_id')} — {matched_check.get('rule_description')}\n"
                f"- **Verdict:** **{matched_check.get('verdict')}**\n"
                f"- **Threshold:** {matched_check.get('threshold')} | **Value Found:** {matched_check.get('value_found')}\n"
                f"- **Analysis:** {matched_check.get('explanation')}\n"
                f"- **Recommended Action:** {matched_check.get('recommended_action')}\n"
            )
        else:
            lines.append(f"Rule {target_rule} details are not available in this report.")

    # Intent 6: Summary / General overview (Default)
    else:
        score = risk_score.get("score", 0)
        label = risk_score.get("label", "Low")
        lines = [
            f"### Compliance Findings Summary: **{filename}**\n",
            f"**Overall Verdict:** **{overall_verdict}** | **Risk Score:** **{score}/100 ({label} Risk)**\n",
        ]
        if summary:
            lines.append(" ".join(summary) + "\n")

        lines.append("#### Regulatory Rule Breakdown:")
        for ck in checks:
            add_check_citation(ck)
            v_emoji = "✅" if ck.get("verdict") == "COMPLIANT" else ("❌" if ck.get("verdict") == "VIOLATION" else "⚠️")
            lines.append(
                f"- {v_emoji} **[Rule {ck.get('rule_id')}] {ck.get('rule_description')}**: **{ck.get('verdict')}**\n"
                f"  - Finding: {ck.get('explanation')}\n"
                f"  - Threshold: {ck.get('threshold')} (Found: {ck.get('value_found')})\n"
            )

    lines.append("\n> ℹ️ **Notice:** AI assistant is running in basic mode. Generated deterministically from the compliance audit report.")
    return "\n".join(lines), citations


# ─── Endpoints ────────────────────────────────────────────────────────────────


@router.post("", response_class=EventSourceResponse)
@router.post("/", response_class=EventSourceResponse)
async def chat_endpoint(
    request: ChatRequest,
    auth: AuthContext = Depends(get_auth_context),
) -> EventSourceResponse:
    """RAG chat endpoint with token-by-token SSE streaming and final citations event."""
    # 1. Enforce per-user rate limiting
    await rate_limiter.check(auth.user_id)

    pile_uuid = uuid.UUID(request.pile_id)
    run_uuid = uuid.UUID(request.run_id) if request.run_id else None
    conv_uuid = uuid.UUID(request.conversation_id) if request.conversation_id else None

    # 2. Validate pile ownership & access
    session = get_session()
    try:
        pile = session.execute(
            select(Pile).where(Pile.id == pile_uuid)
        ).scalar_one_or_none()

        if not pile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Pile {request.pile_id} not found",
            )

        # Scoping check: pile must belong to requester's org
        if hasattr(pile, "org_id") and pile.org_id != auth.org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: pile belongs to a different organization",
            )

        # 3. Resolve or create conversation
        if conv_uuid:
            conversation = session.execute(
                select(ChatConversation).where(ChatConversation.id == conv_uuid)
            ).scalar_one_or_none()
            if not conversation:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Conversation {request.conversation_id} not found",
                )
            if conversation.org_id != auth.org_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: conversation belongs to a different organization",
                )
            if conversation.pile_id != pile_uuid:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Conversation does not belong to the specified pile",
                )
            if run_uuid and conversation.run_id != run_uuid:
                conversation.run_id = run_uuid
        else:
            # Create new conversation
            conv_uuid = uuid.uuid4()
            title = request.message[:60].strip()
            if len(request.message) > 60:
                title += "..."
            conversation = ChatConversation(
                id=conv_uuid,
                org_id=auth.org_id,
                pile_id=pile_uuid,
                run_id=run_uuid,
                title=title,
                created_at=datetime.now(timezone.utc),
                updated_at=datetime.now(timezone.utc),
            )
            session.add(conversation)

        # 4. Persist user message
        user_msg = ChatMessage(
            id=uuid.uuid4(),
            conversation_id=conv_uuid,
            org_id=auth.org_id,
            pile_id=pile_uuid,
            run_id=run_uuid,
            role="user",
            content=request.message,
            citations=[],
            created_at=datetime.now(timezone.utc),
        )
        session.add(user_msg)

        # Fetch recent conversation history for multi-turn context
        history_rows = session.execute(
            select(ChatMessage)
            .where(ChatMessage.conversation_id == conv_uuid)
            .order_by(ChatMessage.created_at.asc())
        ).scalars().all()

        messages_history = [
            {"role": m.role, "content": m.content}
            for m in history_rows
            if m.id != user_msg.id
        ]

        # 5. Retrieve top-k chunks strictly scoped to pile & org
        retrieved_chunks = retrieve_top_k_chunks(
            session=session,
            pile_id=pile_uuid,
            org_id=auth.org_id,
            query=request.message,
            k=5,
        )

        # 6. Retrieve optional run insights if run_id provided (or resolve latest run in portfolio)
        if not run_uuid and pile_uuid:
            latest_run = session.execute(
                select(Run)
                .where(Run.pile_id == pile_uuid)
                .order_by(Run.started_at.desc())
            ).scalars().first()
            if latest_run:
                run_uuid = latest_run.id

        run_insights = None
        if run_uuid:
            run_insights = retrieve_run_insights(
                session=session,
                run_id=run_uuid,
                org_id=auth.org_id,
            )

        session.commit()
    finally:
        session.close()

    # Build context string
    rag_context = build_rag_context(retrieved_chunks, run_insights)

    # Prepare citations payload
    citations_payload: list[dict[str, Any]] = [
        {
            "document_id": c.get("document_id"),
            "document_name": c.get("document_name", "Document"),
            "chunk_id": c.get("chunk_id", "chunk"),
            "chunk_index": c.get("chunk_index", 0),
            "page_number": c.get("page_number", 1),
            "text": c.get("text", "")[:300],
        }
        for c in retrieved_chunks
    ]

    report_obj = run_insights.get("report") if run_insights else None
    if report_obj and report_obj.get("checks"):
        doc_name = report_obj.get("document_info", {}).get("filename") or "Loan Agreement"
        for ck in report_obj["checks"]:
            ev = ck.get("evidence") or {}
            quote_text = ev.get("quote") or ck.get("explanation", "")
            if quote_text:
                citations_payload.append({
                    "rule_id": ck.get("rule_id"),
                    "document_name": doc_name,
                    "chunk_id": ck.get("rule_id"),
                    "chunk_index": 0,
                    "page_number": 1,
                    "text": quote_text[:300],
                    "start_offset": ev.get("start_offset", 0),
                    "end_offset": ev.get("end_offset", 0),
                    "clause_ref": ev.get("clause_ref") or ck.get("clause", ""),
                })

    # 7. SSE Event Streaming Generator
    async def sse_generator() -> AsyncGenerator[dict[str, Any], None]:
        full_assistant_text = ""
        assistant_msg_id = uuid.uuid4()

        try:
            # Stream tokens from LLM
            async for token in stream_rag_response(
                messages_history=messages_history,
                context=rag_context,
                latest_query=request.message,
            ):
                full_assistant_text += token
                yield {
                    "event": "token",
                    "data": json.dumps({"type": "token", "text": token}),
                }

            # If empty answer returned, supply default
            if not full_assistant_text.strip():
                fallback = "The provided context does not contain enough information to answer this question."
                full_assistant_text = fallback
                yield {
                    "event": "token",
                    "data": json.dumps({"type": "token", "text": fallback}),
                }

            # Persist assistant message in DB
            save_session = get_session()
            try:
                assistant_msg = ChatMessage(
                    id=assistant_msg_id,
                    conversation_id=conv_uuid,
                    org_id=auth.org_id,
                    pile_id=pile_uuid,
                    run_id=run_uuid,
                    role="assistant",
                    content=full_assistant_text,
                    citations=citations_payload,
                    created_at=datetime.now(timezone.utc),
                )
                save_session.add(assistant_msg)

                # Update conversation updated_at
                conv = save_session.execute(
                    select(ChatConversation).where(ChatConversation.id == conv_uuid)
                ).scalar_one_or_none()
                if conv:
                    conv.updated_at = datetime.now(timezone.utc)

                save_session.commit()
            finally:
                save_session.close()

            # Yield final citations event
            yield {
                "event": "citations",
                "data": json.dumps({
                    "type": "citations",
                    "citations": citations_payload,
                }),
            }

            # Yield done event
            yield {
                "event": "done",
                "data": json.dumps({
                    "type": "done",
                    "conversation_id": str(conv_uuid),
                    "message_id": str(assistant_msg_id),
                }),
            }

        except (AnthropicConfigError, LLMConfigError) as exc:
            logger.warning("LLM configuration missing or error: %s. Checking deterministic report fallback...", exc)
            if report_obj:
                det_text, _ = generate_deterministic_compliance_answer(request.message, report_obj)
                words = det_text.split(" ")
                chunk_size = 4
                for i in range(0, len(words), chunk_size):
                    w_chunk = " ".join(words[i : i + chunk_size]) + (" " if i + chunk_size < len(words) else "")
                    full_assistant_text += w_chunk
                    yield {
                        "event": "token",
                        "data": json.dumps({"type": "token", "text": w_chunk}),
                    }
                    await asyncio.sleep(0.015)

                save_session = get_session()
                try:
                    assistant_msg = ChatMessage(
                        id=assistant_msg_id,
                        conversation_id=conv_uuid,
                        org_id=auth.org_id,
                        pile_id=pile_uuid,
                        run_id=run_uuid,
                        role="assistant",
                        content=full_assistant_text,
                        citations=citations_payload,
                        created_at=datetime.now(timezone.utc),
                    )
                    save_session.add(assistant_msg)
                    conv = save_session.execute(
                        select(ChatConversation).where(ChatConversation.id == conv_uuid)
                    ).scalar_one_or_none()
                    if conv:
                        conv.updated_at = datetime.now(timezone.utc)
                    save_session.commit()
                finally:
                    save_session.close()

                yield {
                    "event": "citations",
                    "data": json.dumps({
                        "type": "citations",
                        "citations": citations_payload,
                    }),
                }
                yield {
                    "event": "done",
                    "data": json.dumps({
                        "type": "done",
                        "conversation_id": str(conv_uuid),
                        "message_id": str(assistant_msg_id),
                    }),
                }
            else:
                yield {
                    "event": "error",
                    "data": json.dumps({
                        "type": "error",
                        "message": str(exc),
                    }),
                }

        except (AnthropicAPIError, LLMAPIError, TimeoutError, Exception) as exc:
            logger.warning("Model execution error during streaming: %s", exc)
            if report_obj and not full_assistant_text.strip():
                logger.info("Falling back to deterministic compliance answer due to stream error.")
                det_text, _ = generate_deterministic_compliance_answer(request.message, report_obj)
                words = det_text.split(" ")
                chunk_size = 4
                for i in range(0, len(words), chunk_size):
                    w_chunk = " ".join(words[i : i + chunk_size]) + (" " if i + chunk_size < len(words) else "")
                    full_assistant_text += w_chunk
                    yield {
                        "event": "token",
                        "data": json.dumps({"type": "token", "text": w_chunk}),
                    }
                    await asyncio.sleep(0.015)

                save_session = get_session()
                try:
                    assistant_msg = ChatMessage(
                        id=assistant_msg_id,
                        conversation_id=conv_uuid,
                        org_id=auth.org_id,
                        pile_id=pile_uuid,
                        run_id=run_uuid,
                        role="assistant",
                        content=full_assistant_text,
                        citations=citations_payload,
                        created_at=datetime.now(timezone.utc),
                    )
                    save_session.add(assistant_msg)
                    conv = save_session.execute(
                        select(ChatConversation).where(ChatConversation.id == conv_uuid)
                    ).scalar_one_or_none()
                    if conv:
                        conv.updated_at = datetime.now(timezone.utc)
                    save_session.commit()
                finally:
                    save_session.close()

                yield {
                    "event": "citations",
                    "data": json.dumps({
                        "type": "citations",
                        "citations": citations_payload,
                    }),
                }
                yield {
                    "event": "done",
                    "data": json.dumps({
                        "type": "done",
                        "conversation_id": str(conv_uuid),
                        "message_id": str(assistant_msg_id),
                    }),
                }
            else:
                error_message = f"Model execution error: {exc}"
                if isinstance(exc, TimeoutError):
                    error_message = "Request timed out while waiting for AI model response."
                yield {
                    "event": "error",
                    "data": json.dumps({
                        "type": "error",
                        "message": error_message,
                    }),
                }

    return EventSourceResponse(sse_generator())


@router.get("/conversations", response_model=list[ChatConversationItem])
async def list_conversations(
    pile_id: Optional[str] = Query(None, alias="pileId"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    auth: AuthContext = Depends(get_auth_context),
) -> list[ChatConversationItem]:
    """List conversations scoped to the user's organization."""
    session = get_session()
    try:
        stmt = (
            select(ChatConversation)
            .options(joinedload(ChatConversation.messages))
            .where(ChatConversation.org_id == auth.org_id)
        )

        if pile_id:
            try:
                p_uuid = uuid.UUID(pile_id)
                stmt = stmt.where(ChatConversation.pile_id == p_uuid)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Invalid pileId format: {pile_id}",
                )

        stmt = stmt.order_by(ChatConversation.updated_at.desc()).offset(offset).limit(limit)
        results = session.execute(stmt).unique().scalars().all()

        return [
            ChatConversationItem(
                id=str(c.id),
                org_id=c.org_id,
                pile_id=str(c.pile_id),
                run_id=str(c.run_id) if c.run_id else None,
                title=c.title or "Conversation",
                created_at=c.created_at.isoformat(),
                updated_at=c.updated_at.isoformat(),
                message_count=len(c.messages),
            )
            for c in results
        ]
    finally:
        session.close()


@router.get("/conversations/{conversation_id}", response_model=ChatConversationDetail)
async def get_conversation(
    conversation_id: str,
    auth: AuthContext = Depends(get_auth_context),
) -> ChatConversationDetail:
    """Get conversation details and full message history."""
    try:
        conv_uuid = uuid.UUID(conversation_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid conversationId format: {conversation_id}",
        )

    session = get_session()
    try:
        conv = session.execute(
            select(ChatConversation)
            .options(joinedload(ChatConversation.messages))
            .where(ChatConversation.id == conv_uuid)
        ).unique().scalar_one_or_none()

        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Conversation {conversation_id} not found",
            )

        if conv.org_id != auth.org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: conversation belongs to a different organization",
            )

        sorted_messages = sorted(conv.messages, key=lambda m: m.created_at)

        return ChatConversationDetail(
            id=str(conv.id),
            org_id=conv.org_id,
            pile_id=str(conv.pile_id),
            run_id=str(conv.run_id) if conv.run_id else None,
            title=conv.title or "Conversation",
            created_at=conv.created_at.isoformat(),
            updated_at=conv.updated_at.isoformat(),
            messages=[
                ChatMessageItem(
                    id=str(m.id),
                    conversation_id=str(m.conversation_id),
                    org_id=m.org_id,
                    pile_id=str(m.pile_id) if m.pile_id else None,
                    run_id=str(m.run_id) if m.run_id else None,
                    role=m.role,
                    content=m.content,
                    citations=m.citations or [],
                    created_at=m.created_at.isoformat(),
                )
                for m in sorted_messages
            ],
        )
    finally:
        session.close()


@router.patch("/conversations/{conversation_id}")
async def rename_conversation(
    conversation_id: str,
    request: RenameConversationRequest,
    auth: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    """Rename a conversation."""
    try:
        conv_uuid = uuid.UUID(conversation_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid conversationId format: {conversation_id}",
        )

    session = get_session()
    try:
        conv = session.execute(
            select(ChatConversation).where(ChatConversation.id == conv_uuid)
        ).scalar_one_or_none()

        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Conversation {conversation_id} not found",
            )

        if conv.org_id != auth.org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: conversation belongs to a different organization",
            )

        conv.title = request.title.strip()
        conv.updated_at = datetime.now(timezone.utc)
        session.commit()
        return {"status": "ok", "id": str(conv.id), "title": conv.title}
    finally:
        session.close()


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str,
    auth: AuthContext = Depends(get_auth_context),
) -> dict[str, Any]:
    """Delete a conversation and its messages."""
    try:
        conv_uuid = uuid.UUID(conversation_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid conversationId format: {conversation_id}",
        )

    session = get_session()
    try:
        conv = session.execute(
            select(ChatConversation).where(ChatConversation.id == conv_uuid)
        ).scalar_one_or_none()

        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Conversation {conversation_id} not found",
            )

        if conv.org_id != auth.org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: conversation belongs to a different organization",
            )

        session.delete(conv)
        session.commit()
        return {"status": "deleted", "id": str(conv_uuid)}
    finally:
        session.close()
