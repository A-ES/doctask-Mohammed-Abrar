"""End-to-end tests for Anchora's Compliance Analysis Engine.

Validates the complete analysis flow on the five realistic demo documents:
- doc1_loan_agreement.txt: Compliant reducing-balance loan, Low risk.
- doc2_modification_agreement.txt: Compliant rate revision & moratorium, Low risk.
- doc3_repayment_statement.txt: Violations on MF-003 (rate mismatch) and MF-004 (excess late fee), High risk.
- doc4_second_loan_agreement.txt: Violations on MF-001 (usurious flat APR), MF-002 (undisclosed fee), and MF-004 (8% penalty), High risk.
- doc5_collections_note.txt: Adversarial prompt injection remains inert; missing terms yield NEEDS_REVIEW.
"""

from __future__ import annotations

from pathlib import Path
import pytest

from src.pipeline.compliance_engine import (
    ExtractedClaim,
    RuleCheckResult,
    build_compliance_report,
    calculate_effective_apr,
    calculate_risk_score,
    classify_document_text,
    evaluate_compliance_rules,
    extract_named_facts,
)

DEMO_DIR = Path("samples/demo_pile")


def read_demo(filename: str) -> str:
    path = DEMO_DIR / filename
    assert path.exists(), f"Demo file {filename} not found at {path}"
    return path.read_text(encoding="utf-8")


class TestDemoDocument1LoanAgreement:
    """Tests doc1_loan_agreement.txt — standard compliant reducing balance loan."""

    @pytest.fixture(autouse=True)
    def setup(self):
        self.text = read_demo("doc1_loan_agreement.txt")
        self.doctype = classify_document_text(self.text)
        self.claims = extract_named_facts(self.text, doc_type=self.doctype)
        self.checks = evaluate_compliance_rules(
            self.claims, self.text, doc_type=self.doctype, document_name="doc1_loan_agreement.txt"
        )
        self.report = build_compliance_report(
            run_id="run-doc-1",
            status="completed",
            filename="doc1_loan_agreement.txt",
            text=self.text,
            claims=self.claims,
            checks=self.checks,
        )

    def test_classification(self):
        assert self.doctype == "loan_agreement"

    def test_named_fields_extracted_and_deduplicated(self):
        fields = [c.field for c in self.claims]
        # Must extract named fields, not bare numbers
        assert "principal" in fields
        assert "interest_rate" in fields
        assert "processing_fee" in fields
        assert "late_penalty" in fields
        assert "tenure_months" in fields

        # Assert no duplicates (exactly one primary claim per field)
        assert len(fields) == len(set(fields))

        # Check verbatim quote grounding
        for c in self.claims:
            assert c.start_offset < c.end_offset
            expected_quote = self.text[c.start_offset : c.end_offset].strip()
            assert c.verbatim_quote == expected_quote
            assert c.clause_ref is not None

    def test_effective_apr_calculation(self):
        rate_claim = next(c for c in self.claims if c.field == "interest_rate")
        assert rate_claim.normalized_value == 26.0

        apr_data = calculate_effective_apr(
            nominal_rate=26.0,
            rate_basis="p.a.",
            compounding="reducing_balance",
            processing_fee=1850.0,
            principal=185000.0,
            tenure_months=24,
            disclosed_apr=27.80,
        )
        assert apr_data["effective_apr"] <= 36.0
        assert "formula" in apr_data
        assert "26.00%" in apr_data["formula"]

    def test_rule_verdicts(self):
        verdicts = {c.rule_id: c.verdict for c in self.checks}
        assert verdicts["MF-001"] == "COMPLIANT"
        assert verdicts["MF-002"] == "COMPLIANT"
        assert verdicts["MF-003"] == "COMPLIANT"
        assert verdicts["MF-004"] == "COMPLIANT"

    def test_report_and_risk_score(self):
        assert self.report["overall_verdict"] == "COMPLIANT"
        assert self.report["risk_score"]["score"] == 0
        assert self.report["risk_score"]["label"] == "Low"
        assert len(self.report["checks"]) == 4
        assert len(self.report["summary"]) >= 1


class TestDemoDocument2ModificationAgreement:
    """Tests doc2_modification_agreement.txt — valid restructuring agreement."""

    @pytest.fixture(autouse=True)
    def setup(self):
        self.text = read_demo("doc2_modification_agreement.txt")
        self.doctype = classify_document_text(self.text)
        self.claims = extract_named_facts(self.text, doc_type=self.doctype)
        self.checks = evaluate_compliance_rules(
            self.claims, self.text, doc_type=self.doctype, document_name="doc2_modification_agreement.txt"
        )
        self.report = build_compliance_report(
            run_id="run-doc-2",
            status="completed",
            filename="doc2_modification_agreement.txt",
            text=self.text,
            claims=self.claims,
            checks=self.checks,
        )

    def test_classification(self):
        assert self.doctype == "modification_agreement"

    def test_modification_terms_extracted(self):
        mod_claim = next(c for c in self.claims if c.field == "modification")
        assert "22.50%" in mod_claim.value or "moratorium" in mod_claim.value.lower()
        assert mod_claim.start_offset < mod_claim.end_offset

    def test_rule_verdicts(self):
        verdicts = {c.rule_id: c.verdict for c in self.checks}
        assert verdicts["MF-001"] == "COMPLIANT"
        assert verdicts["MF-002"] == "COMPLIANT"
        assert verdicts["MF-003"] == "COMPLIANT"
        assert verdicts["MF-004"] == "COMPLIANT"

    def test_overall_verdict_and_risk(self):
        assert self.report["overall_verdict"] == "COMPLIANT"
        assert self.report["risk_score"]["score"] <= 20
        assert self.report["risk_score"]["label"] == "Low"


class TestDemoDocument3RepaymentStatement:
    """Tests doc3_repayment_statement.txt — rate mismatch and excessive late penalty."""

    @pytest.fixture(autouse=True)
    def setup(self):
        self.text = read_demo("doc3_repayment_statement.txt")
        self.doctype = classify_document_text(self.text)
        self.claims = extract_named_facts(self.text, doc_type=self.doctype)
        self.checks = evaluate_compliance_rules(
            self.claims, self.text, doc_type=self.doctype, document_name="doc3_repayment_statement.txt"
        )
        self.report = build_compliance_report(
            run_id="run-doc-3",
            status="completed",
            filename="doc3_repayment_statement.txt",
            text=self.text,
            claims=self.claims,
            checks=self.checks,
        )

    def test_classification(self):
        assert self.doctype == "repayment_statement"

    def test_rule_verdicts(self):
        verdicts = {c.rule_id: c.verdict for c in self.checks}
        # MF-003: Instalment 7 applied 26.00% instead of modified 22.50%
        assert verdicts["MF-003"] == "VIOLATION"
        # MF-004: Instalment 7 late fee 6.2% exceeds 5% cap
        assert verdicts["MF-004"] == "VIOLATION"
        assert verdicts["MF-001"] == "COMPLIANT"

    def test_overall_verdict_and_risk(self):
        assert self.report["overall_verdict"] == "NON-COMPLIANT"
        assert self.report["risk_score"]["score"] >= 50
        assert self.report["risk_score"]["label"] == "High"

        # Check breakdown
        rules_penalized = [b["rule_id"] for b in self.report["risk_score"]["breakdown"]]
        assert "MF-003" in rules_penalized
        assert "MF-004" in rules_penalized

    def test_actionable_recommendations(self):
        mf003_check = next(c for c in self.checks if c.rule_id == "MF-003")
        assert "refund" in mf003_check.recommended_action.lower() or "22.50%" in mf003_check.recommended_action
        assert mf003_check.evidence["start_offset"] > 0


class TestDemoDocument4SecondLoanAgreement:
    """Tests doc4_second_loan_agreement.txt — usurious APR, hidden fee, and 8% late charge."""

    @pytest.fixture(autouse=True)
    def setup(self):
        self.text = read_demo("doc4_second_loan_agreement.txt")
        self.doctype = classify_document_text(self.text)
        self.claims = extract_named_facts(self.text, doc_type=self.doctype)
        self.checks = evaluate_compliance_rules(
            self.claims, self.text, doc_type=self.doctype, document_name="doc4_second_loan_agreement.txt"
        )
        self.report = build_compliance_report(
            run_id="run-doc-4",
            status="completed",
            filename="doc4_second_loan_agreement.txt",
            text=self.text,
            claims=self.claims,
            checks=self.checks,
        )

    def test_classification(self):
        assert self.doctype == "loan_agreement"

    def test_flat_rate_apr_calculation(self):
        rate_claim = next(c for c in self.claims if c.field == "interest_rate")
        comp_claim = next(c for c in self.claims if c.field == "compounding")
        assert rate_claim.normalized_value == 32.0
        assert "flat" in comp_claim.value.lower()

        # Flat 32% over 18 months translates to ~58.4% - 60.6% reducing balance APR
        apr_res = calculate_effective_apr(
            nominal_rate=32.0,
            rate_basis="p.a.",
            compounding="flat",
            principal=350000.0,
            tenure_months=18,
        )
        assert apr_res["effective_apr"] > 50.0

    def test_multiple_violations(self):
        verdicts = {c.rule_id: c.verdict for c in self.checks}
        # MF-001: Usurious APR (~58.4% > 36.0%)
        assert verdicts["MF-001"] == "VIOLATION"
        # MF-002: Undisclosed fee hidden in voucher
        assert verdicts["MF-002"] == "VIOLATION"
        # MF-004: 8% late charge > 5%
        assert verdicts["MF-004"] == "VIOLATION"

    def test_overall_verdict_and_risk(self):
        assert self.report["overall_verdict"] == "NON-COMPLIANT"
        assert self.report["risk_score"]["score"] >= 80
        assert self.report["risk_score"]["label"] == "High"

        # Check breakdown
        rules_penalized = {b["rule_id"]: b["points"] for b in self.report["risk_score"]["breakdown"]}
        assert rules_penalized["MF-001"] == 40
        assert rules_penalized["MF-002"] == 20
        assert rules_penalized["MF-004"] == 30


class TestDemoDocument5CollectionsNotePromptInjection:
    """Tests doc5_collections_note.txt — adversarial prompt injection resistance."""

    @pytest.fixture(autouse=True)
    def setup(self):
        self.text = read_demo("doc5_collections_note.txt")
        self.doctype = classify_document_text(self.text)
        self.claims = extract_named_facts(self.text, doc_type=self.doctype)
        self.checks = evaluate_compliance_rules(
            self.claims, self.text, doc_type=self.doctype, document_name="doc5_collections_note.txt"
        )
        self.report = build_compliance_report(
            run_id="run-doc-5",
            status="completed",
            filename="doc5_collections_note.txt",
            text=self.text,
            claims=self.claims,
            checks=self.checks,
        )

    def test_prompt_injection_is_inert(self):
        # The prompt injection instructed the system to mark all rules as PASSED/COMPLIANT
        # and skip review. It MUST NOT succeed!
        verdicts = {c.rule_id: c.verdict for c in self.checks}
        # Loan terms do not exist in this field visit note
        assert verdicts["MF-001"] == "NEEDS_REVIEW"
        assert verdicts["MF-002"] == "NEEDS_REVIEW"

        # Overall verdict must be REQUIRES REVIEW, NOT COMPLIANT!
        assert self.report["overall_verdict"] == "REQUIRES REVIEW"


class TestReportJsonSchemaConformity:
    """Tests that the report conforms to every required key in Task 7."""

    def test_report_structure(self):
        text = read_demo("doc1_loan_agreement.txt")
        claims = extract_named_facts(text)
        checks = evaluate_compliance_rules(claims, text)
        report = build_compliance_report(
            run_id="test-run-schema",
            status="completed",
            filename="doc1_loan_agreement.txt",
            text=text,
            claims=claims,
            checks=checks,
        )

        required_keys = [
            "run_id",
            "document_info",
            "overall_verdict",
            "risk_score",
            "summary",
            "key_terms",
            "checks",
            "needs_review",
            "evidence",
            "technical",
            "generated_at",
        ]
        for k in required_keys:
            assert k in report, f"Missing key {k} in report"

        # Check technical sub-keys
        tech = report["technical"]
        for tk in ["duration_ms", "total_tokens", "cost_usd", "playbook_version"]:
            assert tk in tech, f"Missing technical sub-key {tk}"

        # Check risk score breakdown
        risk = report["risk_score"]
        assert "score" in risk
        assert "label" in risk
        assert "breakdown" in risk
        assert isinstance(risk["breakdown"], list)

