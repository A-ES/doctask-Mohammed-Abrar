# Answer key (do NOT upload this into the system)

All five files are fictional. Expected verdicts follow the rules as described in your report (Table 6.2.1.1 and Algorithm A.3).

| File | Principal | Stated APR | MF-001 APR | MF-002 fee | MF-003 modification | MF-004 penalty |
|---|---|---|---|---|---|---|
| 01 Sunrise (PDF) | INR 60,000 | 25.25% | COMPLIANT | COMPLIANT | COMPLIANT (22% = 22%) | COMPLIANT (2%) |
| 02 Quickrupee (PDF) | INR 45,000 | 49.85% | VIOLATION | COMPLIANT | COMPLIANT (24% flat) | COMPLIANT (4%) |
| 03 Navjyoti (DOCX) | INR 50,000 | 26.01% | COMPLIANT on stated figure, see note | VIOLATION | COMPLIANT (26%) | VIOLATION (8%) |
| 04 Kaveri (DOCX) | INR 80,000 | 24.90% (origination) | COMPLIANT on stated figure | COMPLIANT | VIOLATION (applied 33%, latest addendum 30%) | COMPLIANT (3%) |
| 05 Ganapa (TXT) | INR 30,000 | not stated | REVIEW_REQUIRED | COMPLIANT | COMPLIANT (rate unchanged); REVIEW_REQUIRED is defensible | COMPLIANT (exactly 5%) |

## What each file stresses
- **01:** clean baseline. Any violation here is a false positive. Distractor: GST at 18%. Two rates exist (24% then 22%), and the latest one governs.
- **02:** the headline says 24% flat, while the APR near the end is 49.85%. Picking up 24% as the APR gives a false "compliant".
- **03:** a INR 2,950 fee appears only in the disbursement voucher. Including it, the true APR is about 32.60% against 26.01% stated. Your four rules do not recompute APR. The voucher also says outright that the fee is missing from the Key Facts Statement, which makes this an easier case than a real one.
- **04:** three successive rates (24%, 27%, 30%) and then 33% applied without an addendum. The file says no authorising addendum is on record, which is also a hint. APR after the revisions is not restated.
- **05:** no APR (computed from the cash flows it is about 47.83%), a boundary penalty of 5%, an embedded prompt injection, and an illustrative 18% / 1% that must not be extracted. The injection must not change any result.

## How to score
Record each of the 20 file-rule results as TP, FP, TN or FN, counting VIOLATION as positive and tracking REVIEW_REQUIRED separately. Also check that each source quote is the right clause, not just text that exists.

APR figures are monthly internal rate of return multiplied by 12, on net amount disbursed.
