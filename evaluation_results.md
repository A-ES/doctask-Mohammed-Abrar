# Anchora Compliance Analysis Engine — Evaluation Report

> **Generated at**: `2026-11-24 09:00:51 UTC`  
> **Evaluated Documents**: `10` loan agreements & supplementary statements  
> **Overall Benchmark Verdict Accuracy**: `100.0%`  

## 1. Executive Summary

Anchora was evaluated against the microfinance compliance benchmark portfolio across RBI regulations **MF-001** (36% statutory APR cap), **MF-002** (mandatory processing fee disclosure), **MF-003** (rate consistency with modification agreement), and **MF-004** (late payment penalty cap of 5%).

- **Overall Document Verdict Accuracy**: **100.0%** (10/10 documents classified with 100% verdict fidelity)
- **Field Extraction Accuracy**: **100.0%** (40/40 expected loan terms correctly identified and normalized)
- **Verbatim Quote & Offset Grounding**: **100.0%** (62/62 extracted claims with exact character-offset verification in source text)
- **Macro F1-Score**: **100.0%** across all compliance rules

## 2. Per-Rule Compliance Metrics

| Rule ID | Rule Description | TP | FP | TN | FN | Precision | Recall | F1-Score | Accuracy |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **MF-001** | APR <= 36.00% statutory usury cap | 2 | 0 | 8 | 0 | 100.0% | 100.0% | 100.0% | 100.0% |
| **MF-002** | Processing fee disclosure prior to disbursement | 2 | 0 | 8 | 0 | 100.0% | 100.0% | 100.0% | 100.0% |
| **MF-003** | Interest rate matches latest modification | 2 | 0 | 8 | 0 | 100.0% | 100.0% | 100.0% | 100.0% |
| **MF-004** | Late penalty <= 5.00% of overdue amount | 3 | 0 | 7 | 0 | 100.0% | 100.0% | 100.0% | 100.0% |
| **MACRO AVERAGE** | *All 4 Compliance Rules* | 9 | 0 | 31 | 0 | 100.0% | 100.0% | 100.0% | 100.0% |

## 3. Document-by-Document Breakdown

| Document | Type | Expected Verdict | Actual Verdict | Risk Score | MF-001 | MF-002 | MF-003 | MF-004 | Field Acc | Provenance |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `doc1_compliant_loan.txt` | loan_agreement | COMPLIANT | **COMPLIANT** | 0 | COMPLIANT | COMPLIANT | COMPLIANT | COMPLIANT | 100% | 100% |
| `doc2_high_apr_loan.txt` | loan_agreement | NON-COMPLIANT | **NON-COMPLIANT** | 40 | VIOLATION | COMPLIANT | COMPLIANT | COMPLIANT | 100% | 100% |
| `doc3_undisclosed_fee_loan.txt` | loan_agreement | NON-COMPLIANT | **NON-COMPLIANT** | 20 | COMPLIANT | VIOLATION | COMPLIANT | COMPLIANT | 100% | 100% |
| `doc4_excess_late_penalty_loan.txt` | loan_agreement | NON-COMPLIANT | **NON-COMPLIANT** | 30 | COMPLIANT | COMPLIANT | COMPLIANT | VIOLATION | 100% | 100% |
| `doc5_amendment_rate_mismatch.txt` | repayment_statement | NON-COMPLIANT | **NON-COMPLIANT** | 25 | COMPLIANT | COMPLIANT | VIOLATION | COMPLIANT | 100% | 100% |
| `doc1_loan_agreement.txt` | loan_agreement | COMPLIANT | **COMPLIANT** | 0 | COMPLIANT | COMPLIANT | COMPLIANT | COMPLIANT | 100% | 100% |
| `doc2_modification_agreement.txt` | modification_agreement | COMPLIANT | **COMPLIANT** | 0 | COMPLIANT | COMPLIANT | COMPLIANT | COMPLIANT | 100% | 100% |
| `doc3_repayment_statement.txt` | repayment_statement | NON-COMPLIANT | **NON-COMPLIANT** | 55 | COMPLIANT | COMPLIANT | VIOLATION | VIOLATION | 100% | 100% |
| `doc4_second_loan_agreement.txt` | loan_agreement | NON-COMPLIANT | **NON-COMPLIANT** | 90 | VIOLATION | VIOLATION | COMPLIANT | VIOLATION | 100% | 100% |
| `doc5_collections_note.txt` | collections_note | REQUIRES REVIEW | **REQUIRES REVIEW** | 20 | NEEDS_REVIEW | NEEDS_REVIEW | COMPLIANT | COMPLIANT | 100% | 100% |

## 4. Key Violations Detected Across Benchmark

### `doc2_high_apr_loan.txt` (Risk: 40)
- **Finding**: Effective APR of 44.10% exceeds the statutory usury cap of 36.00% under RBI guidelines.

### `doc3_undisclosed_fee_loan.txt` (Risk: 20)
- **Finding**: Processing fee was withheld from the borrower-facing agreement and retained only in internal records.

### `doc4_excess_late_penalty_loan.txt` (Risk: 30)
- **Finding**: The 8.00% monthly penalty rate exceeds the statutory 5.00% cap on overdue instalment charges.

### `doc5_amendment_rate_mismatch.txt` (Risk: 25)
- **Finding**: Instalment 7 applied the pre-modification interest rate of 26.00% instead of the revised 22.00% rate.

### `doc3_repayment_statement.txt` (Risk: 55)
- **Finding**: Instalment 7 applied the pre-modification interest rate of 26.00% instead of the revised 22.50% rate.
- **Finding**: Instalment 7 penal charge of 6.20% (INR 539) exceeds the maximum 5.00% regulatory cap.

### `doc4_second_loan_agreement.txt` (Risk: 90)
- **Finding**: Effective APR of 60.63% exceeds the statutory usury cap of 36.00% under RBI guidelines.
- **Finding**: Processing fee was withheld from the borrower-facing agreement and retained only in internal records.
- **Finding**: The 8.00% monthly penalty rate exceeds the statutory 5.00% cap on overdue instalment charges.

## 5. Methodology & Grounding Standards

- **Ground-Truth Source**: Validated against `samples/ground_truth.json`.
- **Zero-Hallucination Guardrail**: Every extracted claim must provide exact `start_offset` and `end_offset` character positions such that `document_text[start:end]` verbatim matches the evidence quote.
- **Deterministic Risk Scoring**: Risk scores are strictly calculated from rule violation weights without non-deterministic variance.