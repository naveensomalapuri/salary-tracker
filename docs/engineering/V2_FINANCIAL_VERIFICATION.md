# V2 Financial Verification: Independent Formula Audit

**Audited code:** `script.js` at tag `v1-stable-b8988e9`, the stable baseline. It was read with `git show v1-stable-b8988e9:script.js` and not from the working tree, which another engineer is editing.
**Auditor role:** Financial Mathematics Auditor (V2 programme). Audit date: 2026-12-28.
**Tests:** `tests/unit/v2-formula-audit.test.mjs`, a new file. No existing file was changed.
**Related documents:** `FINANCIAL_FORMULA_REGISTER.md` (F-01 to F-31) and `BUG_REGISTER.md`.

## 1. Method

1. **Independent discovery.** I read every money, percentage, date and count computation in the baseline. That covers `toNum`, `isMoneyText`, `toPaise`, `round2`, `sum`, `addMoney`, `sumIf`, `fmt`, `moneyText`, `lendBalance`, `computeTotals`, `isLendOpen`, `calendarDate`, `parseDueDate`, `computeDueAlerts`, `renderDashboard`, `pctText`, `categoryChartHtml`, `loansHtml`, `comparisonHtml`, `exportExcel`, `validateEdit`, `normalizeValue`, `loadDataFromObject`, `buildPayload`, the master-delete renumbering, `loadPreviousMonth` and `migrateFromPreviousMonth`. I compared what I found against the register.
2. **Independent expected values.** Every expected value in the new test file is either:
   - written by hand, with the arithmetic in a comment, or
   - computed inside the test with BigInt paise.
   The test file has its own helpers: `P` (decimal string to paise, half away from zero), `inr` (Indian-grouped ₹ text), `pctExact` (exact fraction rounded half away from zero to N decimals) and `ratio`. No expectation calls an app function. The test file does not use the existing reference model either, so its results are independent of it too.
3. **Execution.**
   - The suite runs against the working tree through `tests/support/load-app.mjs`, as the brief required.
   - A copy of the test, pointed at a loader for the **baseline** `script.js` (in `/tmp`, not committed), gave identical results. The formulas therefore match between the baseline and the current working tree.
   - I ran the suite under four time zones: Asia/Kolkata, America/New_York (which has DST), UTC and Pacific/Auckland.
   - Excel export was tested with a stub of the `XLSX` API that records the exact cell values and number formats the app passes in. No file was written.
4. **Defect handling.** If a test fails because of a real app defect, the test is kept and marked `{ todo: 'DEFECT-xx' }`.

## 2. Calculation inventory

**Result: 39 distinct calculations.** All 31 registered formulas (F-01 to F-31) exist in the baseline as described. I found **8 more calculations that are not in the register**, numbered F-32 to F-39 below.

These items were also reviewed and are **not** counted, because they are not financial calculations:
- `lenCls` (font size chosen from text length)
- section-filter amount matching (display only; it reuses `fmt` and `round2`)
- `statusSlug`

| ID | Calculation | Source (baseline) | Definition as implemented | Register? | Tests (v2 file) | Result |
|---|---|---|---|---|---|---|
| F-01 to F-04 | Income received / pending / delayed / expected | `computeTotals` | Σ paise by status. Status matching ignores case and spaces. Expected = Paid + Pending + Delayed | yes | hand month (duplicates, `PAID`, `' paid '`, `₹1,234.50`, `0.005`, `abc`, blank, unknown status) | PASS |
| F-05, F-06 | Expenses by section and status, plus totals | `computeTotals` | Σ per section, then Σ across sections | yes | hand month, per-section object | PASS |
| F-07 | Net savings | `computeTotals` | Saved − Withdrawn | yes | hand month; negative case | PASS |
| F-08 | Net balance | `computeTotals` | Received − Expenses paid − Net saved | yes | hand month + BigInt identity | PASS |
| F-09 | Projected month-end | `computeTotals` | Expected − all expenses − Net saved − Savings pending | yes | hand month + identity | PASS |
| F-10 | Spent + saved vs income % | `computeTotals`, `renderDashboard` | (Expenses paid + Net saved) ÷ Received × 100; null when Received ≤ 0 | yes | value, guard, over-spend | value PASS; **display: DEFECT-02, DEFECT-03** |
| F-11 | Savings target % | `computeTotals` | max(0, Net saved) ÷ Σ target (all rows) × 100 | yes | 16.9984% → "17.0%"; negative → 0 | PASS |
| F-12 | Still to pay | `renderDashboard` | Expenses pending + delayed | yes | rendered text ₹2,599.99 | PASS |
| F-13 | Month comparison change | `comparisonHtml` | diff = cur − prev in paise; % = \|diff ÷ prev\|, omitted when prev = 0; colour depends on whether up is good | yes | 6 rendered rows: zero base, negative base, Dec→Jan labels | PASS |
| F-14 to F-17 | Lent / borrowed / to receive / to pay; open and settled counts | `computeTotals`, `isLendOpen` | type and status matching ignore case; open = not Fully Paid **and** balance > 0 | yes | 5-row hand vector | PASS |
| F-18 to F-20 | Loan count, EMI, principal remaining, % repaid | `computeTotals` | loan = has a loan number or total > ₹0.00; repaid % clamped to 0–100; null when total = 0 | yes | hand values, clamp, ₹0.004 total | PASS |
| F-21 | EMI burden and the 40% flag | `computeTotals`, `loansHtml` | EMI ÷ Expected × 100; flag only when > 40 (owner decision A-2, 2026-12-28; README rule of thumb, not statutory) | yes | exactly 40% → Within; 40.001% → "40.0%" but Above; 39.999% → Within | PASS (see OBS-4) |
| F-22 | Weighted average interest | `computeTotals` | Σ(rate × pending) ÷ Σ pending; rate read by `parseFloat` | yes | 8.8333…; prefixed text | PASS; **DEFECT-07** |
| F-23 | Spending by category | `computeTotals` | group Paid rows by trimmed, lower-cased category; drop ≤ 0; sort descending | yes | 5 groups, subcategory merge, Σ = Expenses paid | PASS (OPEN-03 reconfirmed) |
| F-24 | Due-date parsing | `parseDueDate`, `calendarDate` | ISO / dd-mm-yyyy / day of month clamped to the month end | yes | leap 2028, non-leap 2027, 0, 32 | PASS |
| F-25 | Due-soon alerts | `computeDueAlerts` | unpaid fixed and semi-fixed rows plus open lending; days = round(Δ ÷ 1 day); keep ≤ 3; sort | yes | Dec→Jan boundary, Paid case variants, DST in 4 time zones | PASS |
| F-26 | Next-month carry-over and staged total | `migrateFromPreviousMonth`, `renderDashboard` | Staged rows move to the target section as Pending with the amount copied verbatim; staged total = Σ | yes | total ₹1,234.51; carry to Fixed and Semi Fixed | PASS; **DEFECT-06** |
| F-27 | Lending balance | `lendBalance` | Amount − Returned in paise | yes | via F-15, F-34, export | PASS |
| F-28 | Parse, round and sum | `toPaise`, `round2`, `sum`, `addMoney` | decimal-string rounding half away from zero | yes | 24 string + 8 non-string vectors, 3,000 random BigInt checks, large totals | PASS; **DEFECT-01, DEFECT-04** |
| F-29 | Display `fmt` | `fmt` | ₹, en-IN grouping, 2 dp, −₹, never −₹0.00 | yes | 13 vectors + 2,000 random values vs BigInt formatter | PASS |
| F-30 | Excel Dashboard sheet | `exportExcel` | same values as `computeTotals`; ₹ number format | yes | 18 cells + ₹ format vs hand values | PASS |
| F-31 | Savings rate | `computeTotals`, `pctText` | Net saved ÷ Received × 100, 1 dp, "—" when Received is 0, never "−0.0%" | yes | 8.1%, −25.0%, 1,999-value sweep | non-ties PASS; **ties DEFECT-02** |
| **F-32** | Amount input validation | `isMoneyText`, `MONEY_RE`, `validateEdit`, `MAX_AMOUNT` | grammar check; reject negatives, amounts > 0 but < ₹0.01, and amounts > ₹1,00,000 crore; lending Returned ≤ Amount | **no (new)** | accept/reject table | PASS; **DEFECT-05** |
| **F-33** | Stored amount normalisation | `normalizeValue` | number fields stored as `String(round2(v))` ("1,250.555" → "1250.56") | **no (new)** | 4 vectors | PASS |
| **F-34** | Persisted lending `balance` field | `loadDataFromObject`, `updateCell` | `balance = String(lendBalance(row))`; recalculated on load (a stale value is overwritten) | **no (new)** | "7499.5", "0" | PASS |
| **F-35** | Excel section-sheet cells | `exportExcel` | sno = position; number cells = `round2` (blank stays blank, junk → 0); balance column = `lendBalance`; ₹ format on everything except sno | **no (new)** | Income and Lending sheets | PASS |
| **F-36** | Calendar neighbours | `loadPreviousMonth`; dashboard next-month note | previous of January Y = December Y−1; next of December = January | **no (new)** | Drive query name; "move to January" | PASS |
| **F-37** | Category share % and bar width | `categoryChartHtml` | share = amount ÷ chart total, shown with 1 dp below 10% and 0 dp otherwise; bar = amount ÷ largest (minimum 1%); >8 groups → top 7 + "Other (n)" | partly (F-23 has grouping only) | 18%, 7.3%, Other 11%, width 60%, empty → no chart | PASS (OBS-3) |
| **F-38** | Serial-number renumbering | `buildPayload`, master delete | rows that have `sno` get position + 1 | **no (new)** | 4,9 → 1,3 (row without sno untouched) | PASS |
| **F-39** | Over-spend amount | `renderDashboard` | when used % > 100: "Over by" fmt(−Net balance). Consistent: used > 100 ⇔ Net < 0 | **no (new)** | ₹200.60 | PASS |

The register's line numbers are stale (for example, `computeTotals` is at L1231, not L968). Function names are correct.

## 3. Results

Command: `node --test tests/unit/v2-formula-audit.test.mjs`

| Run | Tests | Pass | Fail | Todo (confirmed defects) |
|---|---|---|---|---|
| Working tree (via `load-app.mjs`), TZ Asia/Kolkata | 100 | 90 | 0 | 10 |
| Same file against **baseline** `v1-stable-b8988e9` script.js | 100 | 90 | 0 | 10 (identical) |
| Working tree, TZ America/New_York, UTC, Pacific/Auckland | 100 each | 90 | 0 | 10 |
| Whole unit suite (`npm run test:unit`), including existing tests | 197 | 187 | 0 | 10 (all from this file) |

**Edge cases covered:**
- **Zero and empty months:** every ratio is null and every total is 0.
- **Negative values:**
  - −0.004 → 0, never −0
  - −1.005 → −1.01
  - negative net savings
  - a negative comparison base
- **Rounding at the third decimal (.005):** 0.005 → 0.01, 0.995 → 1.00, 1,234.505 → 1,234.51, and 1,500.005 inside a sum.
- **Large amounts:**
  - ₹99,99,99,999.99
  - ₹9,99,99,99,99,999.99, the per-entry cap
  - 70 and 71 entries at the cap
  - one value above 2^46 rupees
- **Missing, blank and non-numeric values:** blank, whitespace, `abc`, `.`, `-`, `Infinity`, `0x10`, null/undefined/NaN, and the lenient read of `12abc`.
- **Formatted text:** `₹1,234.50`, `₹ 12,34,567.8`, NBSP.
- **Minus signs:** `−` (U+2212) in amounts and in percentages.
- **Duplicate rows:** counted twice by design, because rows are not keys.
- **Status case variants:** `PAID`, `' paid '`, `DELAYED`, `withdrawn`, `STAGED `, `FULLY PAID`, `BORROWED `.
- **Month boundaries:** Jan↔Dec comparison and previous-file lookup; Dec→Jan alerts and next-month label; Feb 29 in 2028 vs 2027; day 31 clamped.
- **Division by zero:** used %, savings rate, target %, repaid %, EMI %, average rate, comparison % with prev = 0, and the empty category chart.

## 4. Defects

Severity uses the `BUG_REGISTER.md` scale. **No P0, P1 or P2 defects were found.** Every money total in normal use, meaning entries within the input cap and fewer than 71 of them at the cap, is correct to the paisa.

### DEFECT-01: P3. Paise exactness ends near ₹70.37 trillion, not ₹90 trillion as documented

Sums are returned as rupee floats (paise ÷ 100) and then re-parsed through their shortest decimal string.

At or above 2^46 rupees (₹70,368,744,177,664), one float step exceeds ₹0.01, so neighbouring paise values collapse into the same float. The register claims exactness up to 2^53 **paise** (≈ ₹90 trillion), which is wrong.

**Reproduction 1 (all inputs valid through the UI):** 71 income rows of `999999999999.99`, all Paid.
- Correct total: ₹7,09,99,99,99,99,999.29
- Shown on the dashboard: …999.30

**Reproduction 2:** a single hand-edited value of `70368744177664.01` is shown as …664.02.

**Impact:** off by one paisa only at amounts no salary tracker will meet in practice.

**Fix options:**
- correct the register to "₹70 trillion", or
- keep totals in integer paise end to end.

**Tests:** two `todo` tests.

### DEFECT-02: P3. Percentages that end exactly on a rounding tie round inconsistently — FIXED 2026-12-28 (owner decision A-1)

**Resolution:** every displayed percentage is now computed exactly from integer paise with BigInt and rounded half away from zero (`ratioText`/`pctText`). Both former `todo` tests are now real tests and pass; extra hand-checked cases are in `tests/unit/v2-analytics.test.mjs`. The original finding follows.

Every percentage display uses `Number.prototype.toFixed` on a binary float:
- savings rate (`pctText`)
- used %
- target %
- EMI %
- repaid %
- category share
- comparison %

When the exact percentage sits exactly halfway at the shown precision, the displayed digit depends on float noise.

**Reproduction:** income ₹4,000, Saved ₹6. The rate is exactly 0.15% but shows "0.1%"; ₹46 (1.15%) shows "1.1%", while other ties round up. In a sweep of 500 exact ties, 203 rounded down.

**Second reproduction:** income ₹1,000, paid ₹1,200.50. The exact figure is 120.05%, shown as "120.0%".

**Impact:** a display difference of 0.1 percentage point. Money is not affected.

This confirms the register's open item **A-1**.

**Fix:** compute the percentage from integer paise with BigInt, or use a decimal half-up rounding helper.

**Tests:** two `todo` tests.

### DEFECT-03: P3. The "Spent + Saved vs Income Received" percentage bypasses `pctText`

F-10 is rendered as `t.usedPct.toFixed(1)+'%'`. Both cases below can be reached from the UI with a Withdrawn savings row:

- **Reproduction A:** income ₹1,000 Paid, Withdrawn ₹0.01. Shows **"-0.0%"**, which the app avoids everywhere else.
- **Reproduction B:** income ₹100, Withdrawn ₹500. Shows **"-500.0%"** with a hyphen, not the app's "−". The bar is rendered with `style="width:-500%"`, an invalid CSS value.

**Fix:** use `pctText`, and clamp the bar to `Math.max(0, …)`.

**Tests:** two `todo` tests.

### DEFECT-04: P3. Amounts written with the U+2212 minus are silently read as ₹0

`toPaise('−500')` and `toPaise('−₹1,234.50')` both return 0, because `parseFloat` fails on "−". The app's own `fmt` produces this exact text. The UI rejects it ("Please enter a valid number"), so only hand-edited Drive JSON is affected.

**Fix:** normalise U+2212 to "-" in `toNum` and `toPaise`.

**Test:** one `todo` test.

### DEFECT-05: P3. Validation compares unrounded amounts while storage rounds them

`validateEdit` checks limits with `toNum`, but the value is stored with `round2`.

**Reproduction:**
- Lending, Amount 100, Returned `100.004`. This is rejected with the contradictory message "Returned (₹100.00) can't be more than Amount (₹100.00)", although it would be stored as 100.00.
- `1000000000000.004` is rejected as "too large (max ₹10,00,00,00,00,000.00)", although it rounds to exactly that maximum.

**Impact:** a confusing message only. No wrong number is ever stored.

**Test:** one `todo` test.

### DEFECT-06: P3. The carry-over target section is case-sensitive

`NEXTMONTH_TARGET_MAP[src.targetSection]` is an exact-key lookup. Status matching, by contrast, ignores case.

**Reproduction:** a hand-edited staged row with `targetSection: "fixed"` is carried into **Variable** Expenses, without any warning.

**Impact:** the total amount is preserved, but the section split (fixed vs variable) and the loan and due-alert logic for that row are wrong.

**Fix:** match with `sameText`.

**Test:** one `todo` test.

### DEFECT-07: P3. Interest rates with leading text are silently left out of the average interest

`toNum(r.interestRate)` uses `parseFloat`, so a rate typed as "@ 9%" or "p.a. 9%" reads as 0 and that loan is dropped from the weighted average. This can be reached from the UI, because the field is free text.

**Reproduction:** a ₹1,00,000 loan at "@ 9%" and a ₹50,000 loan at "8.5%".
- Shown: 8.50%
- Correct: 8.83%

**Fix:** extract the first number in the text, or validate the field.

**Test:** one `todo` test.

### Observations (behaviour as designed or cosmetic, not counted as defects)

- **OBS-1.** A lending row whose type is neither Lent nor Borrowed (hand-edited) is counted as "Open" but is in neither To receive nor To pay.
- **OBS-2.** A non-zero comparison change below 0.05% shows "(0.0%)", for example ₹0.01 on ₹1,000.
- **OBS-3.** A category share of 9.96% chooses 1 dp before rounding and shows "10.0%". Other categories at 10% or more show no decimal.
- **OBS-4.** The flag uses the exact value, not the rounded display: 39.999% shows "40.0%" and Within; exactly 40% is Within (decision A-2); 40.001% shows "40.0%" but Above, because it is more than 40%.
- **OPEN-03** (already registered) is reconfirmed: a negative hand-edited category is left out of the chart, so the chart total can differ from Expenses paid. The UI blocks negative input.

## 5. NOT VERIFIED

- **Real `.xlsx` output.** The SheetJS library was stubbed, so cell values and formats were verified as passed to SheetJS, not as rendered in Excel. The existing browser test J-01 covers parsing a real export; it was not re-run here.
- **Browser `Intl` formatting.** `fmt` was verified with Node 25's ICU `toLocaleString('en-IN')`. The behaviour of mobile Safari and Chrome was not checked in this audit.
- **Drive-backed paths.**
  - `loadPreviousMonth` was checked only for the file name it queries.
  - The clean-state carry-over path, which saves to Drive and then marks the source rows Migrated, was not executed; only the unsaved-edits path was.
  - No real account or real financial file was accessed.
- **Very old or very far dates** (years before 1970 or after 9999) and time zones other than the four listed.
- **Statutory payroll and tax** (PF, ESI, TDS, professional tax): not implemented in the app, so there is nothing to verify. No rates or thresholds were invented. The 40% EMI figure is a README rule of thumb.
