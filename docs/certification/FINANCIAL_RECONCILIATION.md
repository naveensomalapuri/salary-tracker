# Financial Reconciliation — certification report (CERT-REC)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-REC-1 and CERT-REC-2 are fixed in `88b4101`. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Council: Financial Reconciliation & Account-wise Council. Audited commit `e2a2bd5` (branch `audit/certification-2026-12-29`), 2026-12-29.
Scope: do the same figures agree across every surface of the app for one realistic invented month, its history months, and edits before/after Save?
All data is invented. Only the **fake** Google Drive (`tests/e2e/fake-google.mjs`) was used; real Google OAuth/Drive behaviour is NOT VERIFIED.

## Method
- Expected values were worked out by hand (comments in the tests) and by an independent BigInt oracle written for this audit (`oPaise`/`oracle` in `tests/unit/cert-reconciliation.test.mjs`, `paise`/`oracleAccounts` in `tests/e2e/cert-reconciliation.spec.mjs`). The oracle has its own amount parser, status rules and account precedence; it never calls app code.
- Surfaces compared in one browser test (`CERT-REC-E1`, `tests/e2e/cert-reconciliation.spec.mjs:166`): expense tables (values read from the DOM, desktop table and mobile cards), Accounts tab (cards, reconciliation panel, card-bills section, month-by-month table), Dashboard (Expenses Paid card, still-to-pay, Expense Breakdown), Insights (monthly figures, budget), JSON stored in the fake Drive after Save, Excel export (downloaded, parsed with the app's own SheetJS build inside the page), JSON backup download.
- Edits before and after Save, reload, month switch and history (`CERT-REC-E2`, `:271`); rename/archive across months (`CERT-REC-E3`, `:346`).

## Test month (March 2026, open month) — hand totals
| Item | Value |
|---|---|
| Fixed paid | 12,000 + 1,999.99 + 6,000 (card bill) = **19,999.99** |
| Semi Fixed paid / pending | 3,000 + 899 = **3,899.00** / 599 |
| Variable paid / delayed | 4,250.50 + 2,100.25 + 450 + 120 = **6,920.75** / 1,500 |
| Unexpected paid | 2,000 + 750 + 300 = **3,050.00** |
| **Expenses paid** | **33,869.74** = accounts 27,869.74 + card bills 6,000 |
| Still to pay | 599 + 1,500 = **2,099.00** |
| History | Jan 13,000.00 · Feb 21,199.00 (incl. 5,000 card bill, 100 legacy Payment Account row) |

## Results
| # | Check | Result | Evidence |
|---|---|---|---|
| R1 | Expense table rows (as displayed) → per-account totals = hand values | PASS | E1 step 1 |
| R2 | Accounts cards, recon panel "= accounts ₹27,869.74 + card bills & transfers ₹6,000.00", "Matches the Dashboard", still-to-pay ₹2,099.00 | PASS | E1 step 2 |
| R3 | Month-by-month table Jan/Feb (read from Drive) + Mar* (live), incl. "Card bills & transfers" and "Expenses paid" rows | PASS | E1 step 3 |
| R4 | Dashboard Expenses Paid ₹33,869.74, Expense Breakdown per section and totals | PASS | E1 step 4 |
| R5 | Insights monthly figures (13,000 / 21,199 / 33,869.74) = Accounts month-by-month "Expenses paid"; Fixed budget spent ₹19,999.99 of ₹25,000, left ₹5,000.01 | PASS | E1 step 5 |
| R6 | Save → stored JSON rows identical to seeded rows (only derived lending `balance` added); oracle on stored JSON = same totals | PASS | E1 step 6 |
| R7 | Excel: `Total Expenses (Paid)` = 33869.74; section sheets (Amount, Status, Account Used, Payment Mode, Card Bill / Transfer To) reproduce every account total when the plan's aliases and mode links are applied | PASS | E1 step 7 |
| R8 | JSON backup download = stored JSON (except `_saved`) | PASS | E1 step 8 |
| R9 | Amount edit, delete, reassignment, status change → cards, recon, live month-by-month column, Dashboard all show 35,098.24 at once; Save stores exactly those edits; an unsaved post-save edit shows at once (32,997.99, recon still matches); reload without saving restores the saved state | PASS | E2 |
| R10 | Switch to April: saved March read back from Drive into month-by-month (SBI 15,000; RBL 8,348.99; ICICI 4,999.25; total 35,098.24); March's staged Next Month row (700, SBI) is carried into April as Pending, keeping its account | PASS | E2 |
| R11 | Σ accounts (incl. Unassigned) + transfers = `computeTotals().expPaid` = oracle, exactly in paise; same for pending+delayed | PASS, 600 random months | unit `:206` |
| R12 | Month-by-month summary (`accountMonthSummary`→`resolveMonthSummary`) = account cards, per account; Σ = Expenses paid | PASS, 600 random months | unit `:230` |
| R13 | Income, savings, lending, next month never change any account total | PASS, 300 random months | unit `:242`, `:169` |

The property tests were checked for sensitivity: three injected faults in a /tmp copy of `script.js` (precedence swapped, generic-mode filter removed, transfers mis-counted in the month summary) were each detected (`docs/certification/evidence/rec-mutation-check.txt`).

Run evidence: `docs/certification/evidence/rec-unit-run.txt` (13 pass, 2 todo, 0 fail), `docs/certification/evidence/rec-e2e-all-browsers.txt` (all 5 browser projects; desktop-firefox needed a solo re-run after fixture-level load timeouts under concurrent load — see the file).

## Findings
No P0/P1/P2 defect was found in reconciliation. Two P3 edge defects concern account labelling/merging (see `ACCOUNT_WISE_EXPENSE_AUDIT.md`, CERT-REC-1 and CERT-REC-2). In both cases the totals still reconcile and no money is lost (unit `:273`).

## Observations (not defects)
- O-1 **Excel has no account-wise sheet**, and a row counted through a linked Payment Mode has an empty Account Used cell (documented known limit in V2_ACCOUNTS_SPEC). The exported rows *can* reproduce every account total, but only if the reader applies the plan's aliases and mode links by hand (E1 step 7). This is risky for an owner who uses Excel as the record of account-wise spending.
- O-2 **The Accounts tab has no "Refresh" for earlier months.** By inspection (`renderAccounts` → `loadHistory()` only when the history key changes or is idle, `script.js` ~3240), a change to an earlier month saved from another device appears only after a month switch, a reload, or Refresh on the Insights tab. Not tested.

## NOT VERIFIED
- Real Google OAuth / Drive behaviour (only the fake Drive was used).
- The Excel file was read with the SheetJS build the app loads, inside the page; no independent spreadsheet application was used (no xlsx package in node_modules).
- Restore-from-backup into a month and its effect on the account totals (not in the time budget).
- Months more than 5 back in the Accounts month-by-month table (only 2 earlier months were seeded).
