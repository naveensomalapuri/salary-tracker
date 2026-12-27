# Product Opportunities: scored and decided

- **Date:** 2026-12-27.
- **Inputs:**
  - [FINTECH_MARKET_RESEARCH.md](FINTECH_MARKET_RESEARCH.md) (43 sources)
  - [COMPETITOR_ANALYSIS.md](COMPETITOR_ANALYSIS.md) (48 sources)
  - [TECHNICAL_AND_COMPLIANCE_RESEARCH.md](TECHNICAL_AND_COMPLIANCE_RESEARCH.md) (48 sources)
  - the current code and `docs/engineering/FEATURE_INVENTORY.md`
- **Research method:** three independent research agents worked in parallel without seeing each other's conclusions. I then checked their key factual claims about this app against the code:
  - **No `scroll-padding` with a sticky header and fixed sync bar:** confirmed in `styles.css`.
  - **First sign-in requests the token only after the GIS script loads, not inside the tap:** confirmed in `loadGIS`/`initTokenClient`.
  - **`ensureFreshToken` opens the popup with no user gesture:** confirmed.
  - **No search, no savings-rate KPI, comparison covers only the previous month:** confirmed.

---

## 1. What the research agrees on

1. **Reliability comes before features.** In 1,586 negative budgeting-app reviews, bugs and data loss were 18% of complaints and disruptive redesigns 12%, while "too much upkeep" was 1% (market research §1, CashJot). The Drive data-integrity safeguards are the product's most valuable feature. Nothing below may weaken them.
2. **Data ownership is a real differentiator, but the app doesn't mention it.** The data is plain JSON in the user's own Drive: no SMS reading, no bank access, no server (market §2, competitor §5).
3. **The gaps compared with competitors are:**
   - no search
   - no budget versus actual for expenses (only savings has a target)
   - comparison covers only the previous month
   - no JSON backup separate from Excel
4. **The app's strengths that competitors mostly lack:** lending/IOU tracking, the EMI-burden panel, the recurring master template, and due-soon alerts that match India's UPI AutoPay / EMI cycle.
5. **A tax or payroll calculator should not be built.** The statute changed on 1 Apr 2026 (Income-tax Act, 2025), the Labour Codes changed the definition of "wages", and professional tax differs by state. Wrong figures would be harmful and upkeep is yearly (technical §7).

## 2. Disagreements and how they were resolved

| Topic | Positions | Resolution (evidence, not votes) |
|---|---|---|
| What comes first | Competitor analyst: per-category budgets. Technical researcher: fix the sign-in gesture path. Market researcher: savings-rate KPI and section limits. | **Sign-in first.** The owner is currently blocked on their phone. Reliability outranks features in the review data. Budgets also change the stored file format, so they need owner approval (gate G1 below). |
| Budgets: per category or per section | Competitor analyst: per category, as in Wallet and Money Manager. Market researcher: per section, as in Monarch's Fixed/Flex. | **Defer, and propose per section first.** Categories are free text in this app (case-insensitive grouping, OPEN-03). Section limits map 1:1 onto existing sections and have far fewer edge cases. Either way it's a schema change, so it needs approval. |
| Local draft backup | Technical researcher: useful against mobile tab kills, but ASVS 14.3.3 warns against financial data in browser storage on a shared `github.io` origin. | **Not built without an explicit owner decision** (privacy trade-off). |
| Multi-month trends | High user value. It costs N extra Drive reads per dashboard view, and missing months must appear as gaps, not zeros. | **For approval.** It is a larger feature with its own reconciliation testing. |
| Percent rounding (open item A-1) | Technical researcher: use `Intl.NumberFormat` with an explicit rounding mode. | **Still waiting on the owner's decision** (already asked). It is display-only. |

## 3. Scoring model

Each candidate is rated from 1 to 5 on:
- **V** — user value
- **E** — strength of evidence
- **C** — complexity
- **R** — risk to correctness, data or privacy
- **M** — maintenance burden

**Score = 3V + 2E − 2C − 2R − M.** The range is −20 to +20.

Gates override the score:
- **G1:** changes the format of data written to the user's Drive → owner approval.
- **G2:** new permissions, new storage of financial data, or a privacy trade-off → owner approval.
- **G3:** can't be fully verified without real Google or a real phone → implement only if it's testable against the fake Drive and GIS, and flag it for manual verification.

A candidate is **implemented now** if its score is ≥ 9, R ≤ 2, and neither G1 nor G2 applies.

| # | Candidate | V | E | C | R | M | Score | Gate | Decision |
|---|---|---|---|---|---|---|---|---|---|
| A | **Sign-in gesture fix:** preload GIS, request the token in the same tap, add `error_callback`, show a "Session expired — tap to continue" button instead of a popup with no gesture | 5 | 4 | 2 | 2 | 1 | **14** | G3 | **Implement** |
| B | **Savings-rate KPI** (Net Saved ÷ Income Received), from existing totals | 3 | 4 | 1 | 1 | 1 | **12** | — | **Implement** |
| C | **Search/filter rows in the open section** (read-only, table and card views) | 4 | 4 | 2 | 1 | 2 | **12** | — | **Implement** |
| E | **WCAG 2.4.11:** `scroll-padding` so the sticky header and sync bar never hide keyboard focus | 2 | 5 | 1 | 1 | 1 | **11** | — | **Implement** |
| T | Percent rounding with an explicit rounding mode (A-1) | 2 | 5 | 1 | 1 | 1 | 11 | Owner decision | Waiting for the owner |
| D | **Download this month as JSON** (backup copy; read-only) | 3 | 3 | 1 | 1 | 1 | **10** | — | **Implement** |
| L | Optional monthly limit per expense section (budget vs actual) | 5 | 5 | 3 | 3 | 3 | 10 | **G1** | For approval |
| G | **Relabel the 40% EMI flag** as "a common lender guideline, not an RBI rule" (text only) | 2 | 4 | 1 | 1 | 1 | **9** | — | **Implement** |
| I | Retry Drive calls with backoff and jitter on 429/5xx | 3 | 5 | 2 | 2 | 2 | 9 | — | **Implemented in round 2** (`product/drive-retry`) for **reads only**. Writes are never retried: review of PR #4 showed a delayed save retry could overwrite a newer save. |
| H | Privacy note in the UI ("stored only in your Google Drive; no server, no SMS, no bank access") | 2 | 3 | 1 | 1 | 1 | 7 | — | **Implement** (text only; the statement was checked against the code) |
| J | Conflict check on `headRevisionId` instead of `modifiedTime` | 3 | 4 | 2 | 2 | 2 | 7 | — | Next round (persistence change; needs its own race tests) |
| S | Savings goals with a target date and an "on track" status | 4 | 4 | 3 | 3 | 2 | 6 | **G1** | For approval |
| M | 6–12 month trend chart (income / spent / saved, with a table alternative) | 4 | 4 | 4 | 2 | 3 | 5 | scope | For approval |
| K | Content-Security-Policy meta tag | 3 | 5 | 2 | 4 | 2 | 5 | G3 | Next round. It could break real Google sign-in, which can't be tested here. |
| P | Upgrade SheetJS 0.18.5 | 2 | 4 | 2 | 2 | 1 | 5 | — | Next round. The cited CVE is for *reading* crafted files, and the app only writes them. Lower priority. |
| R | "Mark all fixed bills Paid" bulk action | 3 | 2 | 2 | 3 | 1 | 2 | — | Not now (a bulk edit to financial data) |
| N | Opt-in local draft backup | 3 | 3 | 3 | 4 | 3 | −2 | **G2** | For approval (privacy) |
| O | Narrow the Drive scope to `drive.file`, using the Picker | 3 | 5 | 5 | 5 | 3 | −4 | **G2** | For approval. Existing files would become invisible until they are picked. |
| Q | Tax / payroll calculator | 3 | 2 | 5 | 5 | 5 | −12 | — | **Rejected** (statutory risk, yearly upkeep) |
| — | Bank sync, SMS parsing, ML categorisation, paid AI APIs, multi-user, a backend | — | — | — | — | — | — | — | **Rejected** (privacy model, cost, and explicitly out of scope) |

## 4. Definitions for the items being implemented

- **B. Savings rate**
  - Formula: `netSaved ÷ incomePaid × 100`, where `netSaved = Saved − Withdrawn` (F-07) and `incomePaid` = Income Received (F-01).
  - Shown with 1 decimal place.
  - Shows "—" when Income Received is 0.
  - Can be negative, which means net withdrawals.
  - This is the standard definition of household savings rate (saving ÷ income). No new data is stored.
  - Registered as **F-31**. Tested against the independent BigInt reference model.
- **C. Filter**
  - Case-insensitive substring match on the row's text fields and its displayed amount.
  - Purely a view; it never changes `data`. Edit and Delete still address rows by `_id`.
  - Dashboard totals are not filtered.
  - The count of visible rows is announced to screen readers.
- **D. JSON download**
  - Downloads exactly what Save would write (`buildPayload()`), named like the Drive file.
  - Nothing is uploaded.
  - Restoring from a file was **not** built: it would overwrite real data, so it needs its own approval and design.
- **G, H.** Wording only. No thresholds or rules are changed (open item A-2 is still with the owner).
- **A. Sign-in**
  - Same client ID, scope and callback.
  - Only *when* the popup is requested changes.
  - Plus an error callback, and an explicit "tap to continue" when the token has expired.
  - Unsaved edits are never discarded by an expiry.

## 5. For the owner's approval (not built)
1. **L:** optional monthly limit per expense section. This adds an optional `limits` object to the month/master JSON. Old files stay valid.
2. **M:** a 6–12 month trend chart.
3. **S:** savings goals with a target date.
4. **N:** an opt-in local draft backup (privacy trade-off on a shared device or origin).
5. **O:** a narrower `drive.file` scope.
6. **Restore from JSON file**, which would overwrite a month.
7. **Open items:** A-1 (percent ties) and A-2 (EMI exactly 40%).
