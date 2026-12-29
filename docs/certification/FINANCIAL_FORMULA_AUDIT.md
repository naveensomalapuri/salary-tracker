# Financial Formula Audit — Financial Accuracy Council (CERT-FIN)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-FIN-1, CERT-FIN-2 and CERT-FIN-4 are fixed in `88b4101`. CERT-FIN-3 is fixed in `1ab51bd`: oversized amounts are now warned about. DEFECT-01 (totals above 2^46 paise) is open as a known limitation. No financial definition was changed. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Audited commit: `e2a2bd5` (origin/main, live site), branch `audit/certification-2026-12-29`, 2026-12-29.
Roles: Principal Financial Domain Auditor, Financial Mathematics Specialist.

The code in `script.js` was the source of truth. Formulas were found by reading `script.js` from start to end, not
from the earlier register (`docs/engineering/FINANCIAL_FORMULA_REGISTER.md`, F-01…F-46). IDs below (`FA-nn`) are new.
Where an older F-ID covers the same formula, it is given for cross-reference.

**Tests:** `tests/unit/cert-financial.test.mjs`, 54 tests: 48 pass and 6 are expected failures (`todo`), one for each
part of each confirmed defect. Every expected value was worked out by hand (the working is in a comment) or by the BigInt oracles at the top of
the file (`P`, `dec`, `indian`, `inr`, `pctOracle`, `oracleTotals`). None of these call the app. Property-based tests use fast-check.
**Run:** `node --test tests/unit/cert-financial.test.mjs` → tests 54 · pass 48 · fail 0 · todo 6. It gave the same result 3 times in a row.
The output is in `docs/certification/evidence/fin-unit-run.txt`. The exploratory probes are in `docs/certification/evidence/fin-probes.txt`.
Test references below use the form `T-01` = the test whose title starts with that ID in the test file.

## 1. Formula table

| ID | Formula | Code location (script.js) | Definition (as implemented) | Verified by | Result |
|---|---|---|---|---|---|
| FA-01 | Money parse | `toPaise` L1454 | Decimal string → integer paise. Strips ₹, commas and spaces, and treats U+2212 as a minus. Rounds half away from zero on the 3rd decimal, using string arithmetic only. A number is first turned into its shortest round-trip string. Anything else (`12abc`, `1e3`) is read leniently with `parseFloat`. NaN, ±Infinity and blank give 0, and the result is never −0. | M-01, M-02 (3000 random strings vs BigInt oracle), M-03, M-05 | PASS |
| FA-02 | Money text check | `isMoneyText`, `MONEY_RE` L1442 | Optional minus. Digits are ungrouped, Western-grouped or Indian-grouped. Optional decimal part. Needs at least one digit. | M-03 (1500 random amounts in 5 forms), M-04 | PASS |
| FA-03 | Round to paise | `round2` L1467 | `toPaise(v)/100` | M-06 (2×2000 random) | PASS |
| FA-04 | Exact sums | `sum`, `addMoney`, `sumIf` L1471-1474 | Σ of `toPaise` (integer), then ÷100. Status is matched with `sameText`, which trims and ignores case. | T-02, T-03 | PASS. Exact up to 2^46 paise; see CERT-FIN-3 |
| FA-05 | Amount limit | `MAX_AMOUNT`=1e12 L1449; `validateEdit` L2272; `moneyFieldError` L3428 | Per entry: ≤ ₹1,00,000 crore after rounding. Rejects negatives, values > 0 that round to ₹0.00, and invalid text. Lending: Returned ≤ Amount, both in paise. | M-07, M-09 | PASS for editing. **FAIL** for restore and hand-edited files (CERT-FIN-3) |
| FA-06 | Stored amount normalisation | `normalizeValue` L2289 | `String(round2(v))` for number columns | M-08 | PASS |
| FA-07 | Currency display | `fmt` L1475, `moneyText` | ₹, en-IN grouping, 2 dp, `−₹` for negatives, never `−₹0.00` | D-01 (3000 random, ±₹1,00,000 crore, vs hand-written Indian grouping), D-02 | PASS (Node ICU; browsers: see NOT VERIFIED) |
| FA-08 | Percentage text | `ratioText` L1829, `pctText` L1841, `moneyRatio`, `paiseOf` | Exact BigInt n/d×mult, rounded half away from zero to dp. `—` when d = 0 or the value is null. Never `−0.0%`. | D-03 (3000 random n,d ≤ 10^15, dp 0-3), D-04 | PASS |
| FA-09 | Income Paid / Pending / Delayed (F-01..03) | `computeTotals` L1529 | Σ amount by status | T-01, T-02 | PASS |
| FA-10 | Expected income (F-04) | L1541 | Paid + Pending + Delayed | T-01, T-02 | PASS |
| FA-11 | Expenses per section and total, by status (F-05/06) | L1542-1546 | Σ per section and status; total = Σ of the sections | T-01, T-02, T-03 | PASS |
| FA-12 | Saved / Savings pending / Withdrawn / Net savings (F-07) | L1535-1537, L1550 | netSaved = Saved − Withdrawn (can be negative) | T-01, T-02, T-07 | PASS |
| FA-13 | Net balance (F-08) | L1553 | Income Paid − Expenses Paid − Net Saved | T-01, T-02, T-07 | PASS |
| FA-14 | Projected month-end (F-09) | L1555-1556 | Expected income − (Paid+Pending+Delayed expenses) − Net Saved − Savings pending | T-01, T-02 | PASS |
| FA-15 | Spent+Saved vs Income % (F-10) | L1558, `q.usedPct` | (expPaid + netSaved) ÷ incomePaid; null if incomePaid = 0 | T-01, T-06 | PASS |
| FA-16 | Savings rate (F-31) | L1560, `q.savingsRate` | netSaved ÷ incomePaid; null if incomePaid = 0; can be negative | T-01, T-07, E-01 | PASS |
| FA-17 | Savings target % (F-11) | L1561, `q.savingsPct` | max(0, netSaved) ÷ Σ targetAmount (all savings rows) | T-01, T-07 | PASS |
| FA-18 | Still to pay (F-12) | `renderDashboard` L1689 | expPending + expDelayed | Covered by the T-03 invariant (expAll); the rendered text is not re-tested here | PASS (by the same identity) |
| FA-19 | Categories and subcategories (F-23) | L1584-1602 | Paid expense rows grouped by category, trimmed and lower-cased. Blank → "Uncategorized". Groups of ₹0 or less are dropped. Sorted by amount, largest first. | T-01, T-04 (order invariance), T-05 (Σ categories = expPaid), T-08 | PASS |
| FA-20 | Category chart share and "Other" (F-23) | `categoryChartHtml` L1883 | When there are more than 8 categories: top 7 plus Other = exact Σ of the rest. Share = paise ratio; 1 dp under 10 %, else 0 dp. | C-01 | PASS |
| FA-21 | Loans: count, EMI, principal remaining, total (F-18/19) | L1567-1573 | Loan = Fixed or Semi Fixed row with a Loan Number, or Total Loan Amount > ₹0.00 | L-01, L-05 | PASS |
| FA-22 | % repaid (F-20) | L1574-1575, `q.loanRepaidPct` | (Σtotal − Σpending of the loans that have a total) ÷ Σtotal, clamped to 0-100 | L-01, L-05 | PASS |
| FA-23 | EMI burden and 40 % flag (F-21) | L1576, `emiAboveGuideline` L1524 | EMI ÷ expected income. Above the guideline when EMI×100 > income×40, computed exactly (BigInt). | L-01, L-02 (1000 random + boundary 400.00 / 400.01) | PASS |
| FA-24 | Average interest (F-22) | L1578-1584, `loanRateRatio` L1426, `rateDecimal` L1419 | Σ(rate × pending) ÷ Σ pending, over loans with rate > 0 and pending > 0. Exact decimal for display. | L-01, L-03 (500 random vs BigInt oracle), L-04 | PASS (see observation O-2) |
| FA-25 | Lending balance (F-27) | `lendBalance` L1487; `monthDataFrom` L956; `updateCell`/`submitAddRow` | amount − returned in paise. Re-calculated on load, so a stale stored balance is replaced. | B-01, B-03, E-02 | PASS |
| FA-26 | Lent / Borrowed / To receive / To pay / open / settled (F-14..17) | L1613-1624, `isLendOpen` L1627 | Lent/Borrowed = Σ amount by type (any status). Open = status ≠ Fully Paid and balance > 0. To receive / to pay = Σ open balances. | B-01, B-02 (500 random vs oracle) | PASS |
| FA-27 | Budget state | `budgetState` L2916 | over: spent > limit. near: committed > limit, or spent×100 ≥ limit×80. Otherwise within. | G-01 (3000 random vs oracle), G-02 | PASS |
| FA-28 | Budget rows (section / category) | `budgetRows` L2921 | Section: Paid vs limit. Category: matched across all 4 sections, trimmed and case-insensitive. committed = Paid+Pending+Delayed. remaining = limit − spent. A limit ≤ 0 or blank gives no row. | G-02, G-03 | PASS, except the "Uncategorized" case (**CERT-FIN-4**) |
| FA-29 | Goal months left | `goalStatus` L2950 | (Y−curY)×12 + (M−1−curM) + 1; target date read as YYYY-MM only (day ignored); month outside 01-12 → no date | S-01, S-02 (Dec→Jan, 2028-02-29, invalid), S-03 (2000 random) | PASS |
| FA-30 | Goal needed per month, progress, state | `goalStatus` | perMonth = ceil(remaining paise ÷ months)/100. Progress = saved/target, and negative saved counts as 0. States: complete / overdue / on-track (planned ≥ perMonth) / behind / no-plan. | S-01, S-03 (perMonth = BigInt ceil oracle) | PASS |
| FA-31 | Month comparison (F-13) | `comparisonHtml` L1945 | diff = cur − prev (exact). % = |diff|/|prev|, with 1 dp under 10 %. "No change" when diff = 0. | C-02 | PASS |
| FA-32 | Insight rule 3: paid expenses ±10 % and ±₹500 | `buildInsights` L3055-3059 (`pctOf` L3046) | float (a−b)/|b|×100 ≥ 10 | I-01, **I-02** | **FAIL** at the exact boundary (**CERT-FIN-1**) |
| FA-33 | Insight rule 4: savings rate ±2 points | L3060 | float `Math.abs(t.savingsRate − p.savingsRate) >= 2` | I-05, **I-04** | **FAIL** at the exact boundary (**CERT-FIN-2**) |
| FA-34 | Insight rule 5: income lower by ≥ ₹500 | L3063-3065 | exact `addMoney` | I-07 | PASS |
| FA-35 | Insight rule 6: category up ≥25 % and ≥₹1,000 | L3066-3070 | float `pctOf` ≥ 25 | **I-03** | **FAIL** at the exact boundary (**CERT-FIN-1**) |
| FA-36 | Insight rule 7: recurring amount changed | L3071-3081 | Same Source (trimmed, case-insensitive), both amounts > 0 and different in paise | I-07 | PASS |
| FA-37 | Insight rule 8: 3-month average | L3083-3090 | avg = round(Σ paise/3). Fires when cur − avg ≥ ₹1,000 and (cur − avg)×100 ≥ avg×15, both in integers. | I-06, probe (0 misses in 5000 random exact-15 % cases) | PASS |
| FA-38 | History months (trend) | `loadHistory` L2994 | The 11 months before the open month (crossing the year boundary), each totalled with `computeTotals`. An invalid file is skipped. | H-03 (fake Drive functions stubbed in the vm) | PASS |
| FA-39 | Account totals and reconciliation (F-40..44) | `accountTotals` L2844, `renderAccounts` L3236 | Σ accounts paid + transfers paid = expPaid (in paise) | C-03 (500 random) | PASS (up to 2^46 paise) |
| FA-40 | Due-date parsing and day counts (F-24/25) | `parseDueDate` L1638, `calendarDate`, `computeDueAlerts` L1652 | Real calendar dates only. Day of month is capped at the month end (leap-aware). Days = round((due − today) ÷ 1 day). | H-01, H-02 | PASS |
| FA-41 | Next-month staged total (F-26) | `renderDashboard` L1791 | Σ amount of Staged rows | Code reading only (uses the same `sum` as FA-04) | NOT VERIFIED by a dedicated test |
| FA-42 | Excel export values (F-30) | `exportExcel` L1356 | Dashboard sheet takes its values from `computeTotals`. Percentages are text. Section sheets: number columns hold `round2` numbers, blank stays blank, Balance = `lendBalance`. | E-01, E-02 (XLSX stubbed in the vm) | PASS |
| FA-43 | JSON backup values | `buildPayload` L971, `downloadMonthJson` L1249, `monthDataFrom` | Amount strings are kept as they are. sno is renumbered. A backup reloads to identical totals. | E-03 (100 random months) | PASS |
| FA-44 | Restore preview totals | `restorePreviewHtml` L1312 | Now vs backup: incomePaid, expPaid, netSaved, net; difference with `addMoney` | T-11 (only the large-value path) | Partly verified; see CERT-FIN-3 |

## 2. Confirmed defects

| ID | Sev | Title | Evidence |
|---|---|---|---|
| CERT-FIN-1 | P3 | Insight rules 3 (±10 %) and 6 (+25 %) compare a floating-point percentage with the threshold. An exact 10 % or 25 % change is often not reported, although the spec says "≥". | I-02, I-03 (todo); `fin-probes.txt` probe3: about 40 % of random exact-10 % cases and about 49 % of random exact-25 % cases were not reported. Example: ₹3,21,306.00 → ₹2,89,175.40 (exactly −10.0 %, −₹32,130.60) gives no insight. |
| CERT-FIN-2 | P3 | Insight rule 4 (savings rate change ≥ 2 points) uses a float difference. 7.0 % → 9.0 % is not reported, because 9 − 7.000000000000001 < 2. | I-04 (todo); probe2: 226 of 1400 exact +2-point cases missed |
| CERT-FIN-3 | P3 | Known DEFECT-01 is still open. Totals are exact only below 2^46 paise (≈ ₹70.37 trillion). 71 rows at the per-row maximum give `₹7,09,99,99,99,99,999.30` instead of `…999.29`. New detail: `MAX_AMOUNT` is enforced only when editing. A restored backup or a hand-edited month file can hold any amount. The restore preview gives no warning for such a value, and a single row of ₹9,00,71,99,25,47,409.93 is shown as …409.92. | T-09 (pass at 70 rows), T-10, T-11 (todo); probe2 / p4 |
| CERT-FIN-4 | P3 | A category budget named "Uncategorized" never matches anything. The dashboard groups blank-category rows as "Uncategorized", but `budgetRows` matches the literal `category` field, which is blank. The budget shows ₹0 spent and "Within budget" while the dashboard shows ₹1,200 Uncategorized. | G-03 (todo) |

No P0, P1 or P2 defects were found. The core figures (FA-01…FA-31, FA-38…FA-40, FA-42, FA-43) matched the
independent oracles in every hand vector and every random case. Of these, FA-18 was checked through the T-03
identity only and FA-44 only partly (see the table).

**Is DEFECT-01 the only large-value limit?** It is the only one for values the app lets a user enter. The binding limit is
the paise → rupee double conversion at 2^46 paise. Other integer steps stay exact inside the entry limits:
- `budgetState` spent×100 is exact, because near the 80 % boundary spent ≤ 0.8 × 10^14 paise, and 0.8 × 10^14 × 100 < 2^53.
- `goalStatus` ceil, `ratioText` (BigInt), `emiAboveGuideline` (BigInt) and `loanRateRatio` (BigInt) are all exact.
- `toPaise` `Number(intDigits)*100` is exact up to about ₹90 trillion for a single value.

Above the limit, these also go wrong: the account reconciliation (`renderAccounts` compares `paiseOf(t.expPaid)`) and
every displayed total. CERT-FIN-3 records that the limit can be reached with one restored row.

## 3. Observations (documented or intended behaviour; not defects)

- **O-1** Statuses other than Paid/Pending/Delayed (income, expenses) or Saved/Pending/Withdrawn (savings), such as a hand-typed
  "Received", are left out of every total and get no warning (T-01 row "Received"). This is consistent with the select options.
- **O-2** A loan with an explicit `0%` rate is left out of the average interest (documented in F-22). The outstanding-weighted mean
  shown can therefore be higher than the true weighted rate (L-04: 10.00 % shown, 5.00 % if the 0 % loan were included).
- **O-3** Hand-edited amounts are read leniently: `12abc` → ₹12, `1e3` → ₹1,000, `1,5` → ₹15 (M-05). Restore warns about such rows
  (`isMoneyText`). The editors reject them (M-04, M-07).
- **O-4** The category display name is the first-seen spelling ("food" vs "Food"). Totals do not depend on row order (T-04).
- **O-5** Lent/Borrowed totals include settled entries. To receive / to pay include only open balances (B-01). This matches the labels.
- **O-6** `computeDueAlerts` uses `toNum` for bill amounts rather than `toPaise`. The displayed value is the same after `fmt` (H-02).

## 4. NOT VERIFIED

- `fmt` digit grouping in real browsers. The test uses Node's ICU `toLocaleString('en-IN')`. My allowed files do not include a
  browser spec, so Firefox, WebKit and Chromium grouping was not checked by this council.
- Real Google OAuth and Drive behaviour. Only stubbed Drive functions in the vm were used (H-03). No real Google service was contacted.
- The real SheetJS output (cell number formats, `.xlsx` bytes). `XLSX` was stubbed, so only the values passed to `aoa_to_sheet` were checked (E-01, E-02).
- FA-41 (Next Month staged total) and FA-18 rendered text. No dedicated test; both reuse the verified `sum`/`addMoney`.
- Carry-over amounts in `migrateFromPreviousMonth`. They copy `amount` strings as they are (code reading). They were not exercised by this council.
- Rendering of percentages and progress-bar widths (`usedBar`, `Math.min(100, …)`) on screen. These are covered by other councils' e2e specs, not re-checked here.
