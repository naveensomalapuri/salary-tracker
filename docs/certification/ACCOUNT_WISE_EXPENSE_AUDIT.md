# Account-wise Expense audit — certification report (CERT-REC)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-REC-1 and CERT-REC-2 are fixed in `88b4101`. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Audited commit `e2a2bd5`, 2026-12-29. The intended behaviour comes from `docs/engineering/V2_ACCOUNTS_SPEC.md`, and the code (`script.js` `accountTotals`, `rowAccount`, `accountMonthSummary`, `resolveMonthSummary`, `renderAccounts`, `accountTrendHtml`, `saveAccounts`) was checked against it. All data is invented. Only the fake Drive was used.

Tests: `tests/unit/cert-reconciliation.test.mjs` (node:test + fast-check) and `tests/e2e/cert-reconciliation.spec.mjs` (Playwright).

## The owner's example
**SBI = Fixed EMI 12,000 + Semi Fixed Electricity 3,000 + Unexpected Shopping 2,000 = 17,000.00.** This was verified in the unit test (`:91`) and in the browser card on all 5 projects (E1 step 2). The same month also has:
- RBL CC = 1,999.99 (stored as "rbl  cc ") + 4,250.50 + 750 = **7,000.49**, with 599 still to pay under the earlier name "RBL Card".
- ICICI CC = 899 (linked mode "ICICI Credit Card") + 2,100.25 = **2,999.25**, with 1,500 delayed.
- HDFC (archived) = **300**.
- Unassigned = 450 (generic "UPI - PhonePe") + 120 = **570**.
- Card bill SBI → RBL CC = 6,000. It appears in no account and shows as "Bill payments to this account" on the RBL card.

## Certification matrix
| Requirement (spec) | Result | Evidence |
|---|---|---|
| Rows from several tables add into one account | PASS | unit `:91`; E1 step 2 |
| One table holds several accounts | PASS | E1 (Fixed: SBI, RBL CC, transfer) |
| Name matching: trimmed, spaces collapsed, case ignored | PASS | unit `:91` ("rbl  cc "); property `:219` (" SBI ", "rbl  cc") |
| Precedence: legacy `paymentAccount` > `accountUsed` > owner-linked non-generic `paymentMode` > Unassigned | PASS | unit `:135`; property `:219`; E1 (Feb "Books" row counted to ICICI CC, not SBI) |
| Generic modes are never linked, even if a hand-edited plan lists them | PASS | unit `:145`; property (plan links "UPI") |
| Card modes that are not linked are never guessed (Unassigned) | PASS | unit `:135` ("HDFC Credit Card") |
| Account Used beats a linked mode on the same row | PASS | E1 ("Repair" 750 → RBL CC) |
| Card bill / transfer (`transferTo`) never double-counted; reconciles | PASS | unit `:91`, `:206`; E1 recon "+ card bills & transfers ₹6,000.00" |
| Income / savings / lending / next month never counted | PASS | unit `:169`, `:242`; E1 (SBI income/RD/lending/next-month rows ignored) |
| Pending / Delayed = to pay; blank or other status = not an expense | PASS | unit `:91` ("Draft" 9,999 with no status); property `:206` |
| Reassignment, amount edit, status change, delete are shown at once | PASS | unit `:154`; E2 |
| Unassigned card | PASS | E1, E2 |
| Rename keeps earlier names (aliases) in this month and earlier months; no month file rewritten | PASS | E3 (plan `aliases: ['SBI']`, month-by-month "SBI Savings" Jan/Feb/Mar, Drive month files byte-identical, no month-file writes) |
| Archive: still shown with its total when it has expenses; dropdown labels "(archived)" / "(now …)" | PASS | E1 (HDFC), E3 (ICICI CC archived, 2,999.25 incl. linked mode) |
| Month switching | PASS | E2 (April) |
| Persistence: Save → Drive JSON → reload | PASS | E2 |
| Reconciliation panel: "Matches the Dashboard" | PASS | E1, E2, E3 |
| Month-by-month table (open month + earlier months, list applied to every month) | PASS | E1 step 3, E2, E3; property `:230` |
| Invariant Σ account paid (incl. Unassigned) + transfers paid = `computeTotals().expPaid` | PASS (600 random months; amounts with 3 decimals, ₹/commas, negatives, blanks; random plan with aliases, links, archive) | unit `:206` |

## Defects
| ID | Sev | Title | Status | Repro |
|---|---|---|---|---|
| CERT-REC-1 | P3 | In the month-by-month table, a row whose Account Used is literally "Unassigned" gets a second row also labelled "Unassigned". The two rows cannot be told apart. The card view at least adds "Not in your list". | confirmed-by-test (todo) | unit `:257` `CERT-REC-1 …` |
| CERT-REC-2 | P3 | In a plan file edited outside the app, one account's earlier name (alias) can equal another account's current name. When that happens, the second account disappears from the Accounts tab and its rows count for the first account. There is no warning. `saveAccounts` refuses this, but `planShapeError`/`normalisePlan` do not detect it. | confirmed-by-test (todo) | unit `:268` `CERT-REC-2 …` |

In both cases the totals still reconcile exactly (unit `:273`). Both need data that the UI does not produce: a hand-edited or restored month file or plan file, or a plan written by an older tab.
- **CERT-REC-1 fix:** treat the key `unassigned` as reserved in `accountTotals`/`resolveMonthSummary`, or label it, for example "Unassigned (named)".
- **CERT-REC-2 fix:** detect name/alias collisions in `planShapeError` (refuse) or `normalisePlan` (drop the conflicting alias), and show a note.

## Observations (documented or intended behaviour, flagged as risky)
- The Account Used dropdown also offers the built-in bank names (`DEFAULT_ACCOUNTS`: "SBI", "ICICI Bank", "RBL Bank" …) after the owner's own accounts (`accountOptionList(col.opts)`). If the owner picks "RBL Bank" while the list has "RBL CC", the spending is split onto a separate "Not in your list" card. This is the intended "never merged" rule, but it makes mis-picks likely. Checked by inspection only.
- A row counted through a linked Payment Mode shows "—" in its Account Used cell and exports an empty cell to Excel. This is a documented known limit; it was verified in E1 step 1 and unit `:123`.

## NOT VERIFIED
- Real Google Drive / OAuth behaviour.
- Link/unlink of Payment Modes through the Manage accounts UI. This audit used plan files with links already present; the UI flow is covered by the existing ACC-13 test, which was not re-run here.
- Concurrent edits of the plan file from two devices (outside this council's scope).
