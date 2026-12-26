# Financial Test Matrix

All results from the final run on the working branch (see TEST_RESULTS.md). "Ref" = independent BigInt reference model.

| Test ID | Formula(s) | Scenario | Expected (source) | Status |
|---|---|---|---|---|
| FT-V01 | F-01..F-11, F-14..F-23 | Hand-built month: mixed statuses, case/space variants, ₹ and comma formats, blank status, next-month rows | Hand-computed values in `finance.test.mjs` | PASS |
| FT-V02 | all totals | 1,000 random months (2- and 3-decimal amounts up to ₹1,000 crore, negatives, ₹/comma formats, 9 statuses incl. junk, 6 categories, loans, lending) | Ref | PASS (found BUG-026) |
| FT-V03 | F-08, F-05, F-23 | Identities: Net = Paid − Exp − NetSaved; Σ categories = Expenses Paid; Σ section rows = totals (500 runs, non-negative amounts — see OPEN-03) | Algebra in BigInt | PASS |
| FT-V04 | all | Metamorphic: reversing row order changes nothing (300 runs) | invariance | PASS |
| FT-V05 | F-01, F-08 | Metamorphic: adding Paid income x raises Income and Net by exactly x (300 runs) | exact paise | PASS |
| FT-V06 | F-28 | round2 vs string-based half-away-from-zero for 2,000 values in ±₹10 lakh at 3 dp | string rounding | PASS |
| FT-E01 | all | Empty month: zeros; % values null (no division by zero) | definition | PASS |
| FT-E02 | F-01 | 1,000 × ₹0.10 = ₹100.00 exactly | arithmetic | PASS |
| FT-E03 | F-05 | ₹0.1 + ₹0.2 = ₹0.30 | arithmetic | PASS |
| FT-E04 | F-01 | 9 × ₹999,999,999,999.99 = ₹8,999,999,999,999.91 (large values) | arithmetic | PASS |
| FT-E05 | F-01 | missing / null / non-numeric amounts count as 0 | definition | PASS |
| FT-E06 | F-20, F-11 | Division by zero: total loan 0, target 0 → null | definition | PASS |
| FT-E07 | F-07, F-08 | Withdrawals > savings → negative net savings, higher net balance | README | PASS |
| FT-E08 | F-15 | Over-returned lending never makes To Receive negative | definition | PASS |
| FT-E09 | F-28 | 1.005→1.01, −1.005→−1.01, 0.125→0.13, −0.125→−0.13, 2.675→2.68, −0.001→0 (not −0) | half away from zero | PASS (FAILED on baseline: −1.005→−1, −0.125→−0.12) |
| FT-E10 | F-28 | Strict input: `12abc`, `0x10`, `1e3`, `Infinity`, `1.2.3` rejected; `₹ 1,250.50`, `1,00,000`, `.5` accepted | spec | PASS (baseline accepted 12abc/0x10/1e3) |
| FT-E12 | F-28 | Exactness: `1.0049999999`→100 p, `76676795.195`→7,667,679,520 p, `41175982038714.88` exact, `0.1+0.2`→30 p, `5.`/`.5` | decimal digits | PASS (round-1 code failed these — audit F5) |
| FT-E13 | F-28 | Grouping: `1,2,3`, `1,,2`, `5,`, `1,5` rejected; `12,34,567`, `1,234,567.89` accepted; > ₹1,00,000 crore rejected | spec | PASS |
| FT-E11 | F-27 | 1000.10 − 0.20 = 999.90; 0.3 − 0.1 = 0.20 | arithmetic | PASS |
| FT-D01 | F-24 | ISO / dd/mm/yyyy / dd.mm.yyyy; 31/02, 2026-02-30, 2026-13-01, 29/02/2026 rejected; 29/02/2028 accepted (leap) | calendar | PASS (baseline rolled over) |
| FT-D02 | F-24 | Day-of-month "31" → 28 Feb 2026, 29 Feb 2028; "0"/"32" rejected; ordinals/"every"/"of every month" forms | calendar | PASS |
| FT-D03 | F-25 | Overdue −3, due today 0, tomorrow 1, exactly 3 days, 16 days excluded, Paid/Fully Paid/zero-balance excluded, invalid dates excluded, sort order | hand | PASS |
| FT-C01 | F-26 | Staged → target sections as Pending; save order current→previous; case-insensitive "staged " | spec | PASS |
| FT-C02 | F-26 | Retry after partial failure: no duplicates | spec | PASS |
| FT-C03 | F-26 | Current-month save fails → source not marked Migrated | spec | PASS |
| FT-C04 | F-26 | E2E: Feb staged → March Pending; reload → still one row | spec | PASS |
| FT-X01 | F-13 | Comparison +₹5,000.10 on ₹50,000 → "₹5,000.10 (10%)" good; no change; expense up = bad; prev 0 → no % | hand | PASS |
| FT-X02 | F-12 | Still to pay 0.10 + 0.20 = ₹0.30 | hand | PASS |
| FT-R01 | F-01..F-09, F-15, F-23, F-30 | UI-entered month → dashboard text → stored Drive JSON → reload → parsed Excel export (J-01) | hand | PASS |
| FT-R02 | F-05 | Delete propagates to dashboard and stored file (J-02) | hand | PASS |
| FT-R03 | F-23, F-26 | 10 categories → "Other (3)" ₹600.03; chart total = Expenses Paid; staged ₹250.50 excluded from totals (J-15) | hand | PASS |

**Not applicable:** payroll/tax/PF/ESI/TDS, financial-year boundaries, salary revisions, arrears (not implemented). **Timezone:** dates are local calendar dates without times; alerts compare local midnights with `Math.round` to absorb DST; tested in IST only.
