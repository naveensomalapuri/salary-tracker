# V2-20/21/22: Account-wise consolidated expense totals

> **V2-22 correction (2026-12-29).** The first version added a new "Payment Account" column and read only that, so expenses whose account was already in the existing **Account Used** column — or only in Payment Mode — showed as *Unassigned*, and the owner was asked for the same account twice. The model is now: **Account Used is the one account column in every expense table** (added to Fixed and Semi Fixed, which had none); the duplicate column is gone; values saved in it are still read; Payment Modes that name a specific card count only through links the owner confirms. See "Account model" below — it replaces the "Data" table where they differ.

## Account model (V2-22)
| Step | Source | Notes |
|---|---|---|
| 1 | row `paymentAccount` | only rows saved with the removed V2-20/21 column (live for one day). It was chosen for the Accounts tab, so it wins over an older Account Used on the same row; the Account Used cell shows it; choosing an account on that row replaces it (that row only) |
| 2 | row `accountUsed` ("Account Used") | the column you fill in; shown in every expense table and Next Month |
| 3 | row `paymentMode`, if linked | `accounts[].modes` in the plan file; chosen in Manage accounts → Link Payment Modes with a per-mode preview (entries, paid, to pay); generic methods are refused; unlinking is the rollback; no month file is changed |
| 4 | — | Unassigned; its card lists Payment Modes that name a specific card, with a Link button |

Accounts in the plan file now carry a stable `id` (`acc_…`), assigned when the list is first saved and kept across rename/archive/restore. Rows store account **names** (readable in Excel and master.json; earlier names resolve through `aliases`).

## Historical records
No month file is migrated. Rows with Account Used count immediately. Rows with only a card-specific Payment Mode count after the owner links that mode (preview first). Rows with a generic mode or nothing stay Unassigned until the owner picks an account on the row.


**Owner requirement (2026-12-29):** for each bank account or credit card, one total that combines the expenses from all existing expense tables.

## Expense records
The app's existing expense rule (`computeTotals`, F-07…F-09) uses four sections: **Fixed, Semi Fixed, Variable and Unexpected**.
- **Paid** counts as spent.
- **Pending** and **Delayed** count as still to pay.
- Any other status is not an expense.

Income, Savings, Lending and Next Month are not expenses. Next Month rows only become expenses when carried into a section, and they keep their account when carried.

## Data (backward compatible)
| Where | Change |
|---|---|
| Month file rows (4 expense sections + Next Month) | **Optional** `paymentAccount` (string). Expense sections also get an optional `transferTo` (string). Missing = Unassigned / not a transfer. Rows the user doesn't edit are written back exactly as they were, with no new keys. |
| `Salary_Tracker_Plan.json` | **Optional** `accounts: [{ name, kind }]`. `kind` is one of Credit card, Bank account, Cash / wallet, Other. Older plan files have none. Saved through the existing plan-file path: queued, revision-checked, never retried, refused if changed elsewhere. |
| `master.json` | No format change. "Also add to Master" already copies structural fields, so a recurring row keeps its account in future months. |

## Rules
- **Account matching:** an account's rows are matched by name, trimmed, with spaces collapsed and case ignored. So `SBI CC`, `sbi cc ` and `SBI  CC` are the same account.
- **Names not in your list:** a name that isn't in your account list still gets its own total, labelled "Not in your list". It is never merged into another account.
- **Card bills and transfers:** a row with **Card Bill / Transfer To** pays off another account, for example the SBI CC bill paid from SBI Savings. That row is listed separately and excluded from every account total, so card purchases are not counted twice. The Dashboard is unchanged.
- **Reconciliation, shown on the tab:**
  - Σ accounts (incl. Unassigned) + card bills/transfers = Expenses Paid. This is exact, in paise.
  - If it ever didn't match, the tab would say so.
- **Derived, never stored:** totals are recomputed from the rows on every render, so edits, account changes, deletes and month switches are reflected immediately.
- **Multi-month:** the open month plus up to 5 earlier months, read-only from the month files. This reuses the Insights history read, which needs no extra permission and never writes.

## Rename and archive (V2-21, owner requirement 2026-12-29)
- **Rename:** edit the name in *Manage accounts*. The plan file keeps each earlier name in `aliases`, so rows saved under an old name still count towards the renamed account in this month, in earlier months and in rows coming from master.json. **No month file or master.json is rewritten.**
  - A row that still holds an old name shows it honestly in its dropdown as "SBI CC (now SBI Card)". Picking the new name updates that row on the next Save.
  - No other account may use a current or earlier name.
- **Archive:** the account gets `archived: true`. It is no longer offered in the dropdowns.
  - If it has expenses in the month, its card still shows, marked *Archived*, with its total, so nothing is lost and the totals still reconcile. At ₹0 it is hidden.
  - A row using it shows "(archived)" in its dropdown.
  - **Restore** removes the flag.
- **Remove (×):** drops the account from the list, including its earlier names. Its rows then show under their stored name as "Not in your list". Rows are never changed.

## Not in scope (by the owner's direction)
Bank balances, statement reconciliation, interest or credit limits.

## Independent review (V2-22)
An independent review of the change found no blocker; reconciliation exact on all its experiments. Fixed after review: a row with both an older Account Used and a newer Payment Account choice now counts and shows the newer choice; "Unassigned" is a reserved account name; card names containing "credit card"/"debit card" (e.g. "Amazon Pay ICICI Credit Card") are never treated as generic; stored mode spelling is kept on save; repeated ids in a hand-edited plan are made unique; card modes seen only in earlier months can be linked. Known limits: a row counted through a linked Payment Mode shows "—" in its Account Used cell (the Accounts tab says "linked from Payment Mode"); an older browser tab still running the previous version would save the account list without ids and links — reload open tabs after an update.
