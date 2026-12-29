# Adversarial verification: Financial Accuracy Council (CERT-FIN)

Verifier: an independent adversarial verifier. Commit e2a2bd5 on branch audit/certification-2026-12-29. Date 2026-12-29.
Scope: tests/unit/cert-financial.test.mjs, docs/certification/FINANCIAL_FORMULA_AUDIT.md, evidence/fin-unit-run.txt and fin-probes.txt.
I changed no file except this one. Scratch work is in /tmp/fin-verify/scratch.test.mjs. Raw re-run logs are /tmp/fin-verify-run{1,2,3}.txt; the relevant lines are copied below.

## 1. Re-run of the council's tests

Command: `node --test tests/unit/cert-financial.test.mjs`, run 3 times.
The council created no Playwright spec, so I ran nothing on port 5151.

```
run1: ℹ tests 54 ℹ suites 11 ℹ pass 48 ℹ fail 0 ℹ todo 6
run2: ℹ tests 54 ℹ suites 11 ℹ pass 48 ℹ fail 0 ℹ todo 6
run3: ℹ tests 54 ℹ suites 11 ℹ pass 48 ℹ fail 0 ℹ todo 6
```

The counts match what the council claimed.
I also checked that each of the 6 todo tests fails because of the defect it is about. None of them fails from a harness or TypeError problem:
- T-10 (line 292): actual `₹7,09,99,99,99,99,999.30`, expected `.29`.
- T-11 (line 298): "neither warned nor exact: ₹9,00,71,99,25,47,409.92".
- G-03 (line 420): `0 !== 1200`.
- I-02 (line 484): "exact −10 % not reported".
- I-03 (line 490): the Food +25.0% insight is missing.
- I-04 (line 494): "Savings rate improved" is missing.

I checked the hand vectors myself:
- 32,130,600 × 0.9 = 28,917,540.
- 16,521,090 × 1.1 = 18,173,199.
- 45,076,188 × 1.25 = 56,345,235.
- 71 × 99,999,999,999,999 = 7,099,999,999,999,929.

## 2. Findings

| ID | Verdict | Severity | Evidence I produced myself |
|---|---|---|---|
| CERT-FIN-1 | confirmed | P3 (kept) | The code at script.js:3046 is `pctOf = (a-b)/Math.abs(b)*100`. Rule 3 compares it at line 3057 (`>= 10`) and rule 6 at line 3068 (`>= 25`). The spec, V2_ANALYTICS_SPEC.md lines 64 and 67, says "≥ 10 %" and "≥ 25 %". My scratch scan, with my own vectors: an exact −10% change was not reported in **8,732 of 20,000** cases. The first miss was ₹10,000.30 → ₹9,000.27. An exact +25% category rise was not reported in **1,696 of 4,000** cases. The first miss was ₹4,000.12 → ₹5,000.15. |
| CERT-FIN-2 | confirmed | P3 (kept) | The code at script.js:3060 is `Math.abs(t.savingsRate - p.savingsRate) >= 2`, compared on floats. Scratch run: 7%→9% **and** 9%→7% are both not reported, so the "fell" direction is affected too. With income ₹1000 and saved s→s+20, **174 of 981** cases are missed. |
| CERT-FIN-3 | confirmed | P3 (kept) | The sum and addMoney code at script.js:1471-1473 divides paise by 100 into a double. MAX_AMOUNT is used only at script.js:2278 (validateEdit) and script.js:3435 (moneyFieldError). Neither `backupValuesError` (script.js:1287) nor the warnings in `restorePreviewHtml` (script.js:1313-1323) check it. Scratch run: a backup row of ₹5,00,000 crore (5× MAX) produced no warning, and `backupValuesError` returned "". A row of 2^53+1 paise sums to `₹9,00,71,99,25,47,409.92`. It is P3 because the amounts are absurd and only hand-edited files can hold them. |
| CERT-FIN-4 | confirmed | P3 (kept) | computeTotals at script.js:1588 names blank categories 'Uncategorized'. budgetRows at script.js:2938 matches `sameText(r.category, name)` against the raw field. Scratch run: categories `[["Uncategorized",1200]]`, budget row `[["Uncategorized",0,"within"]]`. Mitigating detail: openBudgetModal (script.js:3453) leaves blanks out of the category datalist, so the user has to type "Uncategorized" by hand. P3 is right. |

None of the four is intended or documented behaviour. BUG_REGISTER lists DEFECT-01 as "Open (doc)". The "MAX_AMOUNT not enforced on restore" part of CERT-FIN-3 is new.

## 3. Spot-check of 'verified' claims

The oracles at lines 14-49 of the test file (`P`, `dec`, `indian`, `inr`, `pctOracle`) use only BigInt and strings and never call app code. That holds.

- **M-01/M-02 (toPaise):** the property compares the app with `Number(P(s))`. The inputs have at most 13 integer digits, which is below 2^53 paise, so the comparison is exact. **Sound.**
- **D-01 (fmt) and D-03 (pctText):** these compare the app with the hand-written Indian grouping and the BigInt half-away rounding oracle. Note: they run under Node ICU only, which the council disclosed. **Sound.**
- **T-01 / T-02 (computeTotals):**
  - I checked the T-01 working by hand: projected 54,200.75 − 35,000.29 − 3,799.60 − 300 = 15,100.86; used% 3,479,990 / 5,100,050 = 68.23%; savings rate 7.45% → "7.5%".
  - `oracleTotals` in T-02 re-implements the documented formulas (Net, Projected) in BigInt. It is independent arithmetic, but it was taken from the same formula definitions, so it cannot detect a formula that is wrong by design.
  - **Sound for arithmetic.**
- **T-05:** weak. It compares the app with the app (Σ categories against `t.expPaid`). It is not tautological, but T-02 already covers expPaid, and all random amounts are ≥ 0, so the OPEN-03 negative-amount case is never exercised.
- **L-01..L-03 (loans):**
  - I checked the L-01 working by hand: weighted rate (8.5×2.4M + 10.25×0.3M)/2.7M = 8.694 → "8.69%"; EMI 42,000/120,000 = 35%.
  - L-02 checks the guideline against a BigInt `emi*100 > inc*40`. The random cases have only Paid income, so Pending/Delayed income in the denominator is covered only by the L-01 hand vector.
  - **Sound.**
- **G-01 (budgetState):** this uses `fc.integer({max:1e14})`. I checked that fast-check 5.0.1 really generates values above 2^31 (2,582 of 3,000 runs; maximum 1e14). The oracle is BigInt. **Sound.**
- **S-03 (goalStatus):** the oracle for months left is `(ty*12+tm-1)-(cy*12+cm)+1`. The per-month ceiling is computed in BigInt and includes year crossings. **Sound.**
- **E-03 (JSON backup):** it checks round-trip invariance (app against app after JSON serialisation). Only income amounts are checked for verbatim strings. It is acceptable as an invariant, but weak as a check of correctness.
- **I-06 (rule 8 "exact 15% boundary"):** the claim is overstated. The test is exact against the average *rounded to paise* (`Math.round(Σ/3)`, script.js:3085), not against the true average. See gap G2.

## 4. Gaps the council missed

- **G1 (P3, confirmed by test): the 3-month average in rule 8 is not limited to recent months.** `past.slice(-3)` at script.js:3083 takes the last 3 *available* history months, and history covers 11 months. Scratch test: for March 2026, with history only for Apr–Jun 2025 (₹10,000 each) and ₹20,000 this month, it says "Paid expenses are 100.0% above your 3-month average of ₹10,000.00". Rule 3 checks that the previous month really is the month before (script.js:3143); rule 8 does no such check. The spec says only "needs 3 earlier months", so this may be a matter of how the spec is read. Reported as P3.
- **G2 (P3, confirmed by test): the rule 8 threshold uses the average rounded to paise, so it can fire just below 15% of the true average.** Example: Σ = 30,00,001 paise (true average 10,00,000.33 paise) and current 11,50,000 paise. The exact test `300·cur ≥ 115·Σ` is false, but the app fires. My scratch scan found 1,500 disagreements in a band of 3,000 sums. The error is less than one paisa of the average. The council's probe ("avg miss 0") compared against the rounded average only.
- **G3 (unverified): carry-over in migrateFromPreviousMonth and the Next Month staged total.** Both are untested. The council disclosed both. From reading script.js:777-830, amounts are copied as strings, which preserves them exactly.

## NOT VERIFIED

- Real Google OAuth and Drive behaviour. No browser run was needed, because the council made no e2e spec.
- Real SheetJS output.
- fmt grouping in browsers.
