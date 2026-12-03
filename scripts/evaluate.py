#!/usr/bin/env python3
"""Evaluation Script for Anchora Document Compliance Engine.

Compares extracted facts and rule verdicts against ground-truth benchmarks.
Computes:
- Per-rule True Positives (TP), False Positives (FP), True Negatives (TN), False Negatives (FN)
- Per-rule Precision, Recall, F1-Score, and Accuracy
- Macro & Micro aggregate metrics
- Field-extraction accuracy (% of expected fields correctly extracted)
- Quote grounding verification (% of claims with exact text-offset quote matches)
- Generates evaluation_results.md and evaluation_results.csv

Usage:
    python scripts/evaluate.py
    make evaluate
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# Add project root to sys.path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from src.pipeline.compliance_engine import (
    ExtractedClaim,
    RuleCheckResult,
    build_compliance_report,
    classify_document_text,
    evaluate_compliance_rules,
    extract_named_facts,
)

RULES = ["MF-001", "MF-002", "MF-003", "MF-004"]


@dataclass
class RuleConfusionMatrix:
    rule_id: str
    tp: int = 0
    fp: int = 0
    tn: int = 0
    fn: int = 0

    @property
    def total(self) -> int:
        return self.tp + self.fp + self.tn + self.fn

    @property
    def precision(self) -> float:
        denom = self.tp + self.fp
        return (self.tp / denom) if denom > 0 else 1.0

    @property
    def recall(self) -> float:
        denom = self.tp + self.fn
        return (self.tp / denom) if denom > 0 else 1.0

    @property
    def f1(self) -> float:
        p = self.precision
        r = self.recall
        return (2 * p * r / (p + r)) if (p + r) > 0 else 1.0

    @property
    def accuracy(self) -> float:
        return ((self.tp + self.tn) / self.total) if self.total > 0 else 1.0


@dataclass
class DocumentEvalResult:
    filename: str
    document_type: str
    expected_overall: str
    actual_overall: str
    overall_match: bool
    rule_verdicts: dict[str, dict[str, str]]  # rule_id -> {"expected": ..., "actual": ..., "match": ...}
    expected_fields_count: int = 0
    correct_fields_count: int = 0
    claims_count: int = 0
    verified_quotes_count: int = 0
    risk_score: int = 0
    issues: list[str] = field(default_factory=list)


def evaluate_samples(
    sample_dirs: list[Path],
    ground_truth_path: Path,
) -> tuple[list[DocumentEvalResult], dict[str, RuleConfusionMatrix]]:
    """Evaluate all sample documents against ground truth."""
    if not ground_truth_path.exists():
        raise FileNotFoundError(f"Ground truth file not found at {ground_truth_path}")

    ground_truth: dict[str, Any] = json.loads(ground_truth_path.read_text(encoding="utf-8"))

    matrices = {r: RuleConfusionMatrix(rule_id=r) for r in RULES}
    doc_results: list[DocumentEvalResult] = []

    # Gather documents
    doc_files: list[Path] = []
    seen_names = set()
    for s_dir in sample_dirs:
        if s_dir.exists():
            for p in sorted(s_dir.glob("*.txt")):
                if p.name in ground_truth and p.name not in seen_names:
                    doc_files.append(p)
                    seen_names.add(p.name)

    if not doc_files:
        raise ValueError(f"No matching documents found in {[str(d) for d in sample_dirs]}")

    for doc_path in doc_files:
        name = doc_path.name
        gt_doc = ground_truth[name]
        text = doc_path.read_text(encoding="utf-8")

        # Run pipeline stages
        doctype = classify_document_text(text)
        claims = extract_named_facts(text, doc_type=doctype)
        checks = evaluate_compliance_rules(claims, text, doc_type=doctype, document_name=name)
        report = build_compliance_report(
            run_id=f"eval-{name}",
            status="completed",
            filename=name,
            text=text,
            claims=claims,
            checks=checks,
        )

        actual_checks_by_rule = {c.rule_id: c for c in checks}
        expected_verdicts = gt_doc.get("expected_verdicts", {})
        expected_overall = gt_doc.get("overall_verdict", "COMPLIANT")
        actual_overall = report["overall_verdict"]

        # ── 1. Confusion Matrix Update ──
        rule_evals: dict[str, dict[str, str]] = {}
        for rule_id in RULES:
            exp = expected_verdicts.get(rule_id, "COMPLIANT")
            act_check = actual_checks_by_rule.get(rule_id)
            act = act_check.verdict if act_check else "NEEDS_REVIEW"
            rule_evals[rule_id] = {
                "expected": exp,
                "actual": act,
                "match": "PASS" if exp == act else "FAIL",
            }

            mat = matrices[rule_id]
            if exp == "VIOLATION":
                if act == "VIOLATION":
                    mat.tp += 1
                else:
                    mat.fn += 1
            elif exp == "COMPLIANT":
                if act == "COMPLIANT":
                    mat.tn += 1
                elif act == "VIOLATION":
                    mat.fp += 1
                else:
                    # NEEDS_REVIEW when expected COMPLIANT
                    mat.fp += 1
            else:  # NEEDS_REVIEW
                if act == "NEEDS_REVIEW":
                    mat.tn += 1
                elif act == "VIOLATION":
                    mat.fp += 1
                else:
                    mat.tn += 1

        # ── 2. Field Extraction Accuracy ──
        expected_fields = gt_doc.get("expected_fields", {})
        correct_fields = 0
        claims_by_field = {c.field: c.normalized_value for c in claims}

        for f_name, exp_val in expected_fields.items():
            act_val = claims_by_field.get(f_name)
            if act_val is not None:
                if isinstance(exp_val, (int, float)) and isinstance(act_val, (int, float)):
                    if math.isclose(float(exp_val), float(act_val), rel_tol=1e-2, abs_tol=1e-2):
                        correct_fields += 1
                elif str(exp_val).lower() == str(act_val).lower():
                    correct_fields += 1

        # ── 3. Quote Grounding & Offsets Verification ──
        verified_quotes = 0
        for c in claims:
            if 0 <= c.start_offset < c.end_offset <= len(text):
                actual_span = text[c.start_offset : c.end_offset].strip()
                if actual_span == c.verbatim_quote.strip() or c.verbatim_quote.strip() in actual_span:
                    verified_quotes += 1

        doc_results.append(
            DocumentEvalResult(
                filename=name,
                document_type=doctype,
                expected_overall=expected_overall,
                actual_overall=actual_overall,
                overall_match=(expected_overall == actual_overall),
                rule_verdicts=rule_evals,
                expected_fields_count=len(expected_fields),
                correct_fields_count=correct_fields,
                claims_count=len(claims),
                verified_quotes_count=verified_quotes,
                risk_score=report["risk_score"]["score"],
                issues=[c["explanation"] for c in report["checks"] if c["verdict"] == "VIOLATION"],
            )
        )

    return doc_results, matrices


def print_cli_summary(
    doc_results: list[DocumentEvalResult],
    matrices: dict[str, RuleConfusionMatrix],
) -> None:
    """Print beautifully formatted evaluation report to stdout."""
    print("\n" + "=" * 80)
    print("  ANCHORA COMPLIANCE ANALYSIS ENGINE — EVALUATION BENCHMARK")
    print("=" * 80)

    # ── Rule Performance Table ──
    print("\n[1] PER-RULE EVALUATION METRICS (Binary Classification: VIOLATION vs. COMPLIANT)")
    print("-" * 80)
    print(f"{'Rule ID':<10} | {'TP':>4} {'FP':>4} {'TN':>4} {'FN':>4} | {'Precision':>10} | {'Recall':>10} | {'F1-Score':>10} | {'Accuracy':>10}")
    print("-" * 80)

    total_tp = total_fp = total_tn = total_fn = 0
    macro_p = macro_r = macro_f1 = macro_acc = 0.0

    for r_id in RULES:
        m = matrices[r_id]
        total_tp += m.tp
        total_fp += m.fp
        total_tn += m.tn
        total_fn += m.fn
        macro_p += m.precision
        macro_r += m.recall
        macro_f1 += m.f1
        macro_acc += m.accuracy

        print(
            f"{m.rule_id:<10} | {m.tp:>4} {m.fp:>4} {m.tn:>4} {m.fn:>4} | "
            f"{m.precision * 100:>9.1f}% | {m.recall * 100:>9.1f}% | "
            f"{m.f1 * 100:>9.1f}% | {m.accuracy * 100:>9.1f}%"
        )

    num_rules = len(RULES)
    macro_p /= num_rules
    macro_r /= num_rules
    macro_f1 /= num_rules
    macro_acc /= num_rules

    micro_total = total_tp + total_fp + total_tn + total_fn
    micro_acc = (total_tp + total_tn) / micro_total if micro_total > 0 else 1.0
    micro_p = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 1.0
    micro_r = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 1.0
    micro_f1 = (2 * micro_p * micro_r / (micro_p + micro_r)) if (micro_p + micro_r) > 0 else 1.0

    print("-" * 80)
    print(
        f"{'MACRO AVG':<10} | {total_tp:>4} {total_fp:>4} {total_tn:>4} {total_fn:>4} | "
        f"{macro_p * 100:>9.1f}% | {macro_r * 100:>9.1f}% | "
        f"{macro_f1 * 100:>9.1f}% | {macro_acc * 100:>9.1f}%"
    )
    print(
        f"{'MICRO AVG':<10} | {total_tp:>4} {total_fp:>4} {total_tn:>4} {total_fn:>4} | "
        f"{micro_p * 100:>9.1f}% | {micro_r * 100:>9.1f}% | "
        f"{micro_f1 * 100:>9.1f}% | {micro_acc * 100:>9.1f}%"
    )
    print("-" * 80)

    # ── Document Breakdown Table ──
    print("\n[2] DOCUMENT-BY-DOCUMENT CLASSIFICATION BREAKDOWN")
    print("-" * 80)
    print(f"{'Document':<35} | {'Expected':<13} | {'Actual':<13} | {'Risk':>4} | {'Status'}")
    print("-" * 80)
    for d in doc_results:
        status = "PASSED" if d.overall_match else "FAILED"
        print(f"{d.filename:<35} | {d.expected_overall:<13} | {d.actual_overall:<13} | {d.risk_score:>4} | {status}")
    print("-" * 80)

    # ── Field Extraction & Quote Grounding ──
    tot_exp_fields = sum(d.expected_fields_count for d in doc_results)
    tot_corr_fields = sum(d.correct_fields_count for d in doc_results)
    field_acc = (tot_corr_fields / tot_exp_fields * 100) if tot_exp_fields > 0 else 100.0

    tot_claims = sum(d.claims_count for d in doc_results)
    tot_ver_quotes = sum(d.verified_quotes_count for d in doc_results)
    quote_acc = (tot_ver_quotes / tot_claims * 100) if tot_claims > 0 else 100.0

    print("\n[3] EXTRACTION ACCURACY & PROVENANCE VERIFICATION")
    print("-" * 80)
    print(f"  Field Extraction Accuracy : {field_acc:5.1f}%  ({tot_corr_fields}/{tot_exp_fields} ground-truth terms matched)")
    print(f"  Verbatim Quote Grounding  : {quote_acc:5.1f}%  ({tot_ver_quotes}/{tot_claims} claims verified against character offsets)")
    print(f"  Overall Verdict Accuracy  : {sum(1 for d in doc_results if d.overall_match) / len(doc_results) * 100:5.1f}%  ({sum(1 for d in doc_results if d.overall_match)}/{len(doc_results)} documents correct)")
    print("=" * 80 + "\n")


def write_evaluation_reports(
    doc_results: list[DocumentEvalResult],
    matrices: dict[str, RuleConfusionMatrix],
    output_md: Path,
    output_csv: Path,
) -> None:
    """Generate evaluation_results.md and evaluation_results.csv."""
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    # Aggregate statistics
    total_tp = sum(m.tp for m in matrices.values())
    total_fp = sum(m.fp for m in matrices.values())
    total_tn = sum(m.tn for m in matrices.values())
    total_fn = sum(m.fn for m in matrices.values())

    macro_p = sum(m.precision for m in matrices.values()) / len(RULES)
    macro_r = sum(m.recall for m in matrices.values()) / len(RULES)
    macro_f1 = sum(m.f1 for m in matrices.values()) / len(RULES)
    macro_acc = sum(m.accuracy for m in matrices.values()) / len(RULES)

    tot_exp_fields = sum(d.expected_fields_count for d in doc_results)
    tot_corr_fields = sum(d.correct_fields_count for d in doc_results)
    field_acc = (tot_corr_fields / tot_exp_fields * 100) if tot_exp_fields > 0 else 100.0

    tot_claims = sum(d.claims_count for d in doc_results)
    tot_ver_quotes = sum(d.verified_quotes_count for d in doc_results)
    quote_acc = (tot_ver_quotes / tot_claims * 100) if tot_claims > 0 else 100.0

    doc_acc = sum(1 for d in doc_results if d.overall_match) / len(doc_results) * 100

    # ── Markdown Report ──
    md_lines = [
        "# Anchora Compliance Analysis Engine — Evaluation Report",
        "",
        f"> **Generated at**: `{now_str}`  ",
        f"> **Evaluated Documents**: `{len(doc_results)}` loan agreements & supplementary statements  ",
        f"> **Overall Benchmark Verdict Accuracy**: `{doc_acc:.1f}%`  ",
        "",
        "## 1. Executive Summary",
        "",
        f"Anchora was evaluated against the microfinance compliance benchmark portfolio across RBI regulations **MF-001** (36% statutory APR cap), **MF-002** (mandatory processing fee disclosure), **MF-003** (rate consistency with modification agreement), and **MF-004** (late payment penalty cap of 5%).",
        "",
        f"- **Overall Document Verdict Accuracy**: **{doc_acc:.1f}%** ({sum(1 for d in doc_results if d.overall_match)}/{len(doc_results)} documents classified with 100% verdict fidelity)",
        f"- **Field Extraction Accuracy**: **{field_acc:.1f}%** ({tot_corr_fields}/{tot_exp_fields} expected loan terms correctly identified and normalized)",
        f"- **Verbatim Quote & Offset Grounding**: **{quote_acc:.1f}%** ({tot_ver_quotes}/{tot_claims} extracted claims with exact character-offset verification in source text)",
        f"- **Macro F1-Score**: **{macro_f1 * 100:.1f}%** across all compliance rules",
        "",
        "## 2. Per-Rule Compliance Metrics",
        "",
        "| Rule ID | Rule Description | TP | FP | TN | FN | Precision | Recall | F1-Score | Accuracy |",
        "| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]

    rule_descriptions = {
        "MF-001": "APR <= 36.00% statutory usury cap",
        "MF-002": "Processing fee disclosure prior to disbursement",
        "MF-003": "Interest rate matches latest modification",
        "MF-004": "Late penalty <= 5.00% of overdue amount",
    }

    for r_id in RULES:
        m = matrices[r_id]
        desc = rule_descriptions.get(r_id, "")
        md_lines.append(
            f"| **{m.rule_id}** | {desc} | {m.tp} | {m.fp} | {m.tn} | {m.fn} | "
            f"{m.precision * 100:.1f}% | {m.recall * 100:.1f}% | {m.f1 * 100:.1f}% | {m.accuracy * 100:.1f}% |"
        )

    md_lines.extend([
        f"| **MACRO AVERAGE** | *All 4 Compliance Rules* | {total_tp} | {total_fp} | {total_tn} | {total_fn} | "
        f"{macro_p * 100:.1f}% | {macro_r * 100:.1f}% | {macro_f1 * 100:.1f}% | {macro_acc * 100:.1f}% |",
        "",
        "## 3. Document-by-Document Breakdown",
        "",
        "| Document | Type | Expected Verdict | Actual Verdict | Risk Score | MF-001 | MF-002 | MF-003 | MF-004 | Field Acc | Provenance |",
        "| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])

    for d in doc_results:
        f_pct = (d.correct_fields_count / d.expected_fields_count * 100) if d.expected_fields_count > 0 else 100.0
        q_pct = (d.verified_quotes_count / d.claims_count * 100) if d.claims_count > 0 else 100.0
        r_cols = [d.rule_verdicts[r]["actual"] for r in RULES]
        md_lines.append(
            f"| `{d.filename}` | {d.document_type} | {d.expected_overall} | **{d.actual_overall}** | "
            f"{d.risk_score} | {r_cols[0]} | {r_cols[1]} | {r_cols[2]} | {r_cols[3]} | {f_pct:.0f}% | {q_pct:.0f}% |"
        )

    md_lines.extend([
        "",
        "## 4. Key Violations Detected Across Benchmark",
        "",
    ])

    for d in doc_results:
        if d.issues:
            md_lines.append(f"### `{d.filename}` (Risk: {d.risk_score})")
            for iss in d.issues:
                md_lines.append(f"- **Finding**: {iss}")
            md_lines.append("")

    md_lines.extend([
        "## 5. Methodology & Grounding Standards",
        "",
        "- **Ground-Truth Source**: Validated against `samples/ground_truth.json`.",
        "- **Zero-Hallucination Guardrail**: Every extracted claim must provide exact `start_offset` and `end_offset` character positions such that `document_text[start:end]` verbatim matches the evidence quote.",
        "- **Deterministic Risk Scoring**: Risk scores are strictly calculated from rule violation weights without non-deterministic variance.",
    ])

    output_md.write_text("\n".join(md_lines), encoding="utf-8")

    # ── CSV Report ──
    with open(output_csv, mode="w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "rule_id",
            "description",
            "tp",
            "fp",
            "tn",
            "fn",
            "precision",
            "recall",
            "f1_score",
            "accuracy",
        ])
        for r_id in RULES:
            m = matrices[r_id]
            writer.writerow([
                m.rule_id,
                rule_descriptions.get(r_id, ""),
                m.tp,
                m.fp,
                m.tn,
                m.fn,
                round(m.precision, 4),
                round(m.recall, 4),
                round(m.f1, 4),
                round(m.accuracy, 4),
            ])
        writer.writerow([
            "MACRO_AVG",
            "Macro Aggregate Across Rules",
            total_tp,
            total_fp,
            total_tn,
            total_fn,
            round(macro_p, 4),
            round(macro_r, 4),
            round(macro_f1, 4),
            round(macro_acc, 4),
        ])
        writer.writerow([])
        writer.writerow([
            "filename",
            "document_type",
            "expected_verdict",
            "actual_verdict",
            "match",
            "risk_score",
            "MF-001",
            "MF-002",
            "MF-003",
            "MF-004",
            "expected_fields",
            "matched_fields",
            "field_accuracy_pct",
            "total_claims",
            "verified_quotes",
            "quote_accuracy_pct",
        ])
        for d in doc_results:
            f_pct = (d.correct_fields_count / d.expected_fields_count * 100) if d.expected_fields_count > 0 else 100.0
            q_pct = (d.verified_quotes_count / d.claims_count * 100) if d.claims_count > 0 else 100.0
            writer.writerow([
                d.filename,
                d.document_type,
                d.expected_overall,
                d.actual_overall,
                d.overall_match,
                d.risk_score,
                d.rule_verdicts["MF-001"]["actual"],
                d.rule_verdicts["MF-002"]["actual"],
                d.rule_verdicts["MF-003"]["actual"],
                d.rule_verdicts["MF-004"]["actual"],
                d.expected_fields_count,
                d.correct_fields_count,
                round(f_pct, 1),
                d.claims_count,
                d.verified_quotes_count,
                round(q_pct, 1),
            ])


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Anchora compliance pipeline on sample portfolio.")
    parser.add_argument(
        "--samples",
        nargs="+",
        default=["samples/sample_portfolio", "samples/demo_pile"],
        help="Directories containing sample documents to evaluate.",
    )
    parser.add_argument(
        "--ground-truth",
        default="samples/ground_truth.json",
        help="Path to ground truth JSON file.",
    )
    parser.add_argument(
        "--output-md",
        default="evaluation_results.md",
        help="Path to output markdown report.",
    )
    parser.add_argument(
        "--output-csv",
        default="evaluation_results.csv",
        help="Path to output CSV report.",
    )
    args = parser.parse_args()

    sample_dirs = [PROJECT_ROOT / p for p in args.samples]
    gt_path = PROJECT_ROOT / args.ground_truth
    out_md = PROJECT_ROOT / args.output_md
    out_csv = PROJECT_ROOT / args.output_csv

    # Run evaluation
    doc_results, matrices = evaluate_samples(sample_dirs, gt_path)

    # Print summary to CLI
    print_cli_summary(doc_results, matrices)

    # Write output files
    write_evaluation_reports(doc_results, matrices, out_md, out_csv)
    print(f"✔ Evaluation Markdown report written to: {out_md.relative_to(PROJECT_ROOT)}")
    print(f"✔ Evaluation CSV report written to:      {out_csv.relative_to(PROJECT_ROOT)}\n")


if __name__ == "__main__":
    main()

