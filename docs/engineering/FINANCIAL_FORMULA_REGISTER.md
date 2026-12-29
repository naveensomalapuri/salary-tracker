# Financial Formula Register

Business definitions come from README.md "Dashboard Logic" (the only stated requirements). Source references are to `script.js` on the working branch (line numbers are approximate after the round-2 fixes; function names are authoritative).

**Global precision / rounding policy (all F-IDs):** amounts are stored as strings. `toPaise` strips `₹`, commas and spaces and converts the **decimal digits as written** to integer paise, rounding **half away from zero** on the third decimal (no binary floating-point step; numbers go through their shortest round-trip decimal string). Sums and differences are integer paise (`sum`, `addMoney`), exact while totals stay below 2^53 paise (≈ ₹90 trillion); user input is capped at ₹1,00,000 crore per entry so month totals stay far inside that. Non-decimal legacy text in hand-edited files (e.g. `"12abc"`) falls back to the lenient `toNum` read. Percentages (decision A-1, 2026-12-28): every displayed percentage is computed **exactly** from integer paise with BigInt (`ratioText`/`pctText` on `[n, d]` ratios kept in `t.q`, budget/goal `q`) and rounded **half away from zero** at the shown precision; the float percentages remain only for bar widths, sorting and insight thresholds. Display: `fmt` → `₹` + en-IN grouping + 2 decimals; negatives as `−₹`.
Before the fix, totals used float addition with a final `round2` — correct for normal data but with asymmetric negative rounding (BUG-010).

Status: PASS = independently verified by hand vectors and/or the BigInt reference model (`tests/support/reference-model.mjs`, written from README, not from script.js).

| ID | Name | Source | Inputs | Business rule / formula | Deps | Reference | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| F-01 | Income Received | `computeTotals` L968 | income rows | Σ amount where status = Paid (case/space-insensitive) | — | hand vector 51,000.50; ref model | finance F-01, property, J-01 | PASS |
| F-02 | Pending Income | L969 | income | Σ status Pending | — | 2,500 | F-02 | PASS |
| F-03 | Delayed Income | L970 | income | Σ status Delayed | — | 700.25 | F-02/F-03 | PASS |
| F-04 | Expected Income | L977 | F-01..03 | Paid + Pending + Delayed | F-01..03 | 54,200.75 | F-04, J-01 | PASS |
| F-05 | Expenses Paid (per section & total) | L979-980 | fixed, semifixed, variable, unexpected | Σ Paid per section; total = Σ sections | — | 30,000.30 | F-05, identities, J-01, J-02 | PASS |
| F-06 | Expenses Pending / Delayed | L981-982 | same | Σ Pending / Σ Delayed | — | 3,500 / 499.99 | F-06 | PASS |
| F-07 | Net Savings | L986 | savings | Saved − Withdrawn (may be negative) | — | 3,799.60 | F-07, edge | PASS |
| F-08 | Net Balance | L989 | F-01, F-05, F-07 | Income Received − Expenses Paid − Net Saved | | 17,200.60 | F-08, identity, metamorphic, J-01 | PASS |
| F-09 | Projected Month-End | L992 | F-04, F-05, F-06, F-07, savings Pending | Expected − (Paid+Pending+Delayed expenses) − (Net Saved + Pending savings) | | 15,600.86 | F-09, J-01 | PASS |
| F-10 | Spent + Saved vs Income % | L994 | | (Expenses Paid + Net Saved) ÷ Income Received × 100; null if income 0; may exceed 100 | F-05, F-07 | float tolerance 1e-9 | F-10, empty-month | PASS |
| F-11 | Savings target progress | L995 | savings targetAmount | max(0, Net Saved) ÷ Σ targetAmount (all rows) × 100; null if target 0 | F-07 | | F-11 | PASS (rule: target summed over all savings rows incl. Withdrawn — as implemented; README doesn't specify) |
| F-12 | Still to pay | `renderDashboard` | | Expenses Pending + Delayed | F-06 | 0.30 | unit F-12 | PASS |
| F-13 | Month comparison change | `comparisonHtml` L1344 | totals of both months | diff = cur − prev (paise-exact); % = |diff ÷ prev| (omitted if prev = 0); up = good for income/savings/net, bad for expenses | F-01, F-05, F-07, F-08 | 5,000.10 (10%) | unit F-13, J-06 | PASS |
| F-14 | Total Lent / Borrowed | L1040-1041 | lending | Σ amount by type (case-insensitive) | — | 14,000 / 9,000 | F-14, property | PASS |
| F-15 | To Receive | L1042 | lending | Σ (Amount − Returned) over Lent rows that are open | F-27, F-17 | 7,500 | F-14..17 | PASS |
| F-16 | To Pay | L1043 | lending | same for Borrowed | | 5,000 | same | PASS |
| F-17 | Lending open / settled counts | `isLendOpen` L1050 | | open = status ≠ Fully Paid **and** balance > 0 (changed, BUG-015) | F-27 | 2 / 2 | unit | PASS |
| F-18 | Loans: count & EMIs this month | `computeTotals` | fixed, semifixed | loan = Loan Number set or Total Loan Amount > ₹0.00 (in paise, BUG-026); EMI = Σ amount of loans (any status) | — | 1 / 15,000 | F-18..22 | PASS |
| F-19 | Principal remaining | L1004 | | Σ pendingAmount of loans | | 750,000 | same | PASS |
| F-20 | % repaid | L1006 | loans with total > 0 | (Σ total − Σ pending) ÷ Σ total × 100, clamped 0–100 | | 25% | same, div-by-zero edge | PASS |
| F-21 | EMI burden | `computeTotals`, `emiAboveGuideline` | | EMI ÷ Expected Income × 100; flag only when **> 40%** (decision A-2, 2026-12-28: exactly 40% is Within), compared exactly as EMI × 100 > income × 40 in paise | F-04, F-18 | 27.67% | same | PASS (40% is a "common guideline" per README, not a statutory rule) |
| F-22 | Average interest | L1011 | loans with rate>0 and pending>0 | Σ(rate × pending) ÷ Σ pending; rate parsed from text ("8.5%") | | 8.5 | same | PASS |
| F-23 | Spending by category (+ Other) | L1014-1031, `categoryChartHtml` | Paid expense rows | Group by trimmed lower-case category (blank → Uncategorized), sub-group by subcategory, drop ≤ 0, sort desc; > 8 groups → top 7 + "Other (n)" | F-05 | Σ categories = Expenses Paid (property); Other = 600.03 | F-23, identity, J-01, J-15 | PASS (see OPEN-03 for negative inputs) |
| F-24 | Due date parsing | `parseDueDate` L1061 | Date To Pay / Due Date | yyyy-mm-dd, dd/mm/yyyy (also `.`/`-`), or day-of-month in viewed month clamped to month end; impossible dates → none | — | table in tests | F-24 | PASS |
| F-25 | Due-soon alerts | `computeDueAlerts` L1075 | | unpaid fixed/semifixed + open lending; days = round((due − today)/1 day); keep ≤ 3; sort | F-24, F-17 | hand vector | F-25, J-07 | PASS |
| F-26 | Next-month carry-over & staged total | `migrateFromPreviousMonth` L568; dashboard | prev month nextmonth | Staged rows → target section as Pending; amount copied verbatim; staged total = Σ staged amounts; excluded from all month totals | — | | F-26, J-06, J-15 | PASS |
| F-27 | Lending balance | `lendBalance` L945 | amount, returned | Amount − Returned (paise-exact) | — | | unit, J-08 | PASS |
| F-28 | Money parse / round / sum | `toNum`, `toPaise`, `round2`, `sum`, `addMoney` | | see policy above | — | string-based rounding (2,000 cases); audit vectors (`1.0049999999`, `76676795.195`, `41175982038714.88`) | exactness tests, property | PASS |
| F-29 | Display formatting | `fmt` L933 | | ₹ + en-IN grouping, 2 dp, `−₹` for negatives, no "−₹0.00" | F-28 | | unit | PASS |
| F-30 | Excel export figures | `exportExcel` L854 | `computeTotals` | Same values as dashboard; amounts as numeric cells with ₹ format | all | parsed export vs expected | J-01 | PASS |
| F-31 | Savings rate | `computeTotals` (`t.savingsRate`), `pctText`; Savings card and Excel Dashboard sheet | F-01, F-07 | Net Savings ÷ Income Received × 100, shown to 1 decimal place; "—" when Income Received is 0; may be negative (net withdrawals); never "−0.0%". Standard household savings-rate definition (saving ÷ income); added 2026-12-27 (docs/research/PRODUCT_OPPORTUNITIES.md, item B) | F-01, F-07 | exact BigInt fraction from paise, half away from zero (exact .x5 ties not asserted, open item A-1) | unit F-31 ×2, pctText; recon ×16 seeds (card + Excel); FEAT-B | PASS |

## Payroll & tax

Not implemented anywhere in the code (no basic/gross/net salary derivation, PF, ESI, professional tax, TDS, regimes, FY logic). Salary is a user-entered income amount. Nothing statutory to verify; no rules were invented.

## V2 additions (branch `product/salary-tracker-v2`)

- **F-32 … F-39.** These are baseline calculations that were not registered before. The independent audit found and verified them;
  the inventory, hand vectors and results are in [V2_FINANCIAL_VERIFICATION.md](V2_FINANCIAL_VERIFICATION.md).
  The audit counted 39 calculations in total. Some line numbers in this table are out of date, but the function names are correct.
- **Audit defects:**
  - **DEFECT-03 … 07 fixed.** Each now has a mandatory test that failed before the fix:
    - DEFECT-03: the usage % uses `pctText` and the bar stays between 0 and 100.
    - DEFECT-04: "−" (U+2212) is parsed as a minus sign.
    - DEFECT-05: validation runs after rounding to paise.
    - DEFECT-06: the carry-over target is matched case-insensitively.
    - DEFECT-07: the interest rate is the first number in the text, via `rateNum`. This affects F-22 for values like "@ 9%". Values like "8.5%" and "9% p.a." are unchanged.
  - **DEFECT-01 open.** Totals are exact up to about ₹70.37 trillion, not the ₹90 trillion stated above. This is documentation only: a single amount is capped at ₹1,00,000 crore.
  - **DEFECT-02 fixed (2026-12-28).** Owner decision A-1: deterministic decimal-safe rounding, ties half away from zero. All displayed percentages now use exact paise ratios; the former `todo` tests are real tests and pass. Owner decision A-2: exactly 40% EMI burden is Within.
- **V2-01 … V2-10:** budget vs actual, savings goals, trends and insights. The definitions are in [V2_ANALYTICS_SPEC.md](V2_ANALYTICS_SPEC.md),
  and they are tested by tests/unit/v2-analytics.test.mjs and tests/e2e/v2-insights.spec.mjs. All V2 formulas reuse F-01 … F-31.
  They change none of them.


## V2-20 Account-wise consolidated expense totals (added 2026-12-29, owner requirement)

| ID | Name | Code | Definition | Eligibility | Precision | Tests | Status |
|---|---|---|---|---|---|---|---|
| F-40 | Account total (paid) | `accountTotals` → `g.paidP` | Σ amount of rows in Fixed, Semi Fixed, Variable, Unexpected whose **resolved account** (F-46) matches the account (trimmed, spaces collapsed, case-insensitive) and whose Card Bill / Transfer To is blank | status Paid (case-insensitive), exactly as F-07 | integer paise (`toPaise`) | unit V2-20 ×7 incl. 300-month BigInt oracle; e2e ACC-01…07 | PASS |
| F-41 | Account still to pay | `g.openP` | same rows, status Pending or Delayed | as F-08/F-09 | integer paise | unit, ACC-01 | PASS |
| F-42 | Unassigned | rows whose resolved account (F-46) is blank | same as F-40 for rows with no account | as F-40 | integer paise | unit, ACC-01/02/04 | PASS |
| F-43 | Card bills & transfers | `transfers.paidP` | rows with a Card Bill / Transfer To; excluded from every account total, shown separately; credited to the target as "bill payments received" (informational) | Paid | integer paise | unit, ACC-07 | PASS |
| F-44 | Reconciliation | `renderAccounts` | Σ F-40 over all accounts incl. Unassigned + F-43 = F-07 Expenses Paid (exact, in paise); Σ F-41 + open transfers = Pending + Delayed expenses | — | exact | unit (hand vector + 300 random months), ACC-01/02/07 | PASS |

No existing definition changed: F-07 (Expenses Paid) and every Dashboard figure are computed exactly as before. Income, savings, lending and Next Month rows are not expenses and are never counted. Whether the Dashboard should also exclude card bills/transfers from Expenses Paid is a separate owner decision (it would change F-07).

| F-45 | Account identity (rename / archive) | `accountResolver` | a row belongs to the listed account whose name **or earlier name** (`aliases`) matches its resolved account (normalised as F-40); archived accounts still collect their rows (hidden only at ₹0) | as F-40 | integer paise | unit V2-21 ×6; e2e ACC-10, ACC-11 | PASS |

Rename/archive change only which card a row's amount is shown under. Every row is still counted exactly once, so F-44 reconciliation is unaffected.

| F-46 | Resolved account of a row (V2-22, 2026-12-29) | `rowAccount` | first non-blank of: the short-lived duplicate `paymentAccount` (rows saved by V2-20/21; the newer, explicit choice); **Account Used**; the **Payment Mode** only if the owner linked that exact mode to an account (`accounts[].modes`) and it is not a generic method (`isGenericMode`: Cash, UPI*, wallets, NEFT/IMPS/RTGS, Net Banking, Cheque, DD, Auto Debit, EMI, Bank Transfer…); else Unassigned | as F-40 | — | unit V2-22 ×7 incl. 300-month BigInt oracle with links, aliases, archive, transfers and generic modes; e2e ACC-12…15 | PASS |

V2-22 correction: V2-20 read only its own new `paymentAccount` column, so every expense whose account was already in **Account Used** (Variable, Unexpected, Next Month), or only in Payment Mode (Fixed, Semi Fixed), showed as Unassigned. F-46 is now the single resolution used by the account cards, the reconciliation and the month-by-month table (`accountMonthSummary` → `resolveMonthSummary`), which the oracle test checks agree for every account.
