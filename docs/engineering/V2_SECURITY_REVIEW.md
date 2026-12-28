# V2 Security & Privacy Review

- **Reviewer:** independent Security & Privacy Engineer (agent). The review was read-only and reviewed commit `15d29e0`.
- **Fixes:** applied in `01bad83` and `35de428` on `product/salary-tracker-v2`.
- **Scope:** OAuth and tokens, Drive scope and queries, XSS, import/restore, browser storage, supply chain, privacy, and CI.
- **Method:** code review plus payload tests that ran the real script.js through `tests/support/load-app.mjs`.
  No real Google account was used.

## Result: no Critical or High findings

| ID | Severity | Finding | Status |
|---|---|---|---|
| SEC-V2-01 | Medium | Full `drive` scope, no script/connect CSP, and a GitHub Pages origin shared with the owner's other repos. Any future XSS would reach the whole Drive. | **Open (accepted risk, needs owner decision).** A minimal CSP was added (`object-src 'none'; base-uri 'none'; form-action 'none'`). A full CSP with script-src/connect-src limits must first pass a real-device Google sign-in test. Moving to the `drive.file` scope needs a one-time Google Picker step for master.json; this is a product decision. **Owner decision (2026-12-28):** prefer least-privilege `drive.file`, but do not switch until existing-file compatibility and migration are verified with a real account; strengthen CSP only after a verified Google sign-in. Scope unchanged in this release. |
| SEC-V2-02 | Medium (correctness) | Trend history used `name contains '_Salary_Tracker.json'`. Drive's `contains` matches **prefixes** of name terms, so on real Drive it probably matched nothing, and trends would have stayed empty. | **Fixed.** The query now uses exact month names joined with OR. The fake Drive now matches prefixes, and INS-01 fails on the old query (1 row instead of 3). |
| SEC-V2-03 | Low | Drive `q` and URL-path injection through Settings IDs | **Fixed.** Settings IDs are validated (`DRIVE_ID_RE`), the client ID format is checked, query literals are escaped (`qStr`), and file IDs are URL-encoded. Tests: SET-01 and unit tests. |
| SEC-V2-04 | Low | "Use a different master.json?" could offer a master.json someone else shared with the user | **Fixed.** The query now includes `'me' in owners`. |
| SEC-V2-05 | Low | Deeply nested values in a restore file crashed rendering and Save | **Fixed.** Restore rejects nested values and sections over 5,000 rows (`backupValuesError`). Drive files keep the older, looser check so that no existing month stops loading. |
| SEC-V2-06 | Low | Plan `targetDate` `2026-13` crashed the Insights tab | **Fixed.** Months outside 01–12 are treated as "no date". |
| SEC-V2-07 | Info | Chart `<title>` and axis labels were not escaped. Their values come from constants, so this was not exploitable. | **Fixed** (defence in depth). |
| SEC-V2-08 | Info | `__proto__` / `constructor` keys round-tripped in month extras and the plan. There was no prototype pollution. | **Fixed.** These keys are now dropped. |
| SEC-V2-09 | Info | The signed-in email appears in on-screen errors and `console.error` (local only). It is never stored. | Accepted |
| SEC-V2-10 | Info | CI actions were pinned by tag | **Fixed.** They are now pinned to commit SHAs, and checkout runs with `persist-credentials: false`. |
| SEC-V2-11 | Info | Old evidence JSON contained local absolute paths, including the macOS username | **Fixed.** The paths were scrubbed. |
| SEC-V2-12 | Info | The owner's name, default Drive IDs and the OAuth client ID are public in the source | By design (owner's choice; none of these are credentials) |
| SEC-V2-13 | Info | SheetJS 0.18.5 has known parser CVEs. The app only writes workbooks, so they are not reachable. | Open (OPEN-02, pre-existing) |

## Verified safe

**XSS**
- A payload such as `"><img src=x onerror=…>` was placed in every row field, `_month`, extra keys, plan budgets, goals, category names and restore file names.
- It was escaped in every view: tables, cards, dashboard, restore preview, Insights, editors and toasts.
- `_id` values used in inline handlers are regenerated unless they match `^[\w-]+$`.

**Tokens**
- The token is kept in memory only and sent only in the `Authorization` header.
- It is revoked on sign-out.
- localStorage holds only `st_client_id`, `st_master_id`, `st_folder_id` and `st_theme`. V2 adds no keys and stores no financial data.

**Restore**
- A 2 MB limit is checked before the file is read.
- JSON parse errors are caught and the shape is validated.
- The preview is shown before anything is applied.
- The month and file are re-checked when the user confirms.
- Nothing is written to Drive until Save.

**Writes**
- Drive writes are never retried.
- Month, master and plan writes check the content version (`headRevisionId`) before writing.

**Tests and dependencies**
- Tests use synthetic data only.
- `npm audit`: 0 vulnerabilities (dev dependencies only; the runtime libraries come from the CDN with SRI).

## NOT VERIFIED
- Real Drive behaviour of the queries. This app's behaviour was tested only against the fake Drive, which now follows Google's documented prefix rule for `contains`.
- Real GIS renewal and revoke.
- Whether files created under the `drive` scope remain accessible after a move to `drive.file`.
- Whether other GitHub Pages sites share the `*.github.io` origin.
