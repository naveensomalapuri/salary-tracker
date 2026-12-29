# Security & Privacy Audit (Certification 2026-12-29)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-SEC-1 and CERT-SEC-2 are fixed in `88b4101`. Before/after evidence: `evidence/sec-cert-sec-{1,2}-*.before-fix.txt` and `evidence/sec-cert-sec-{1,2}-*.txt`. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Council: Security & Privacy (Application Security Auditor, Financial Data Privacy Auditor). ID prefix: `CERT-SEC-`.
Audited commit: `e2a2bd5` (branch `audit/certification-2026-12-29`, same as `origin/main`). No app code, existing test or existing doc was changed.

**Scope limit:** every browser result comes from the **fake** Google Identity Services and **fake** Drive in `tests/e2e/fake-google.mjs`. Real Google OAuth and real Drive behaviour are **not verified**. All data is invented.

## Result

| | |
|---|---|
| Critical (P0) / High (P1) | **None found** |
| New defects | **CERT-SEC-1 (P3)**, **CERT-SEC-2 (P3)**. Both are confirmed by tests and marked as expected failures. |
| Open risks carried forward (already documented, not new defects) | Full `drive` scope; CSP has no `script-src`/`connect-src` (SEC-V2-01). SheetJS 0.18.5 (SEC-V2-13). |
| Tests added | 23 unit tests (`tests/unit/cert-security.test.mjs`) and 11 browser tests × 5 browser projects (`tests/e2e/cert-security.spec.mjs`) |
| Final runs | Unit: 21 pass, 0 fail, 2 todo (`evidence/sec-unit-run.txt`). E2E with `BROWSERS=all`: 55 passed, 0 failed. Of those, 10 are expected failures (`evidence/sec-e2e-run.txt`). |

## Defects

### CERT-SEC-1 (P3): an account named `constructor`, `__proto__`, `toString` and similar disappears from the "Month by month" account table
- **Where:** `script.js:2885-2896` (`accountMonthSummary`, `out.byName[own] = (out.byName[own] || 0) + p`) and `script.js:2900-2905` (`resolveMonthSummary`, plain `{}` maps `byKey`/`names`, `!(k in names)`).
- **What happens:** both functions key plain objects by a name the user or Drive controls. For `constructor`, the stored value becomes the string `"function Object() { [native code] }50000"`, and `'constructor' in names` is already true because the key is inherited. The row is therefore never added. For `__proto__`, the assignment is silently ignored and the amount is lost.
- **Evidence:**
  - Unit todo tests `CERT-SEC-1 account named "constructor" …` and `CERT-SEC-1 (variant) account named "__proto__" …` (`tests/unit/cert-security.test.mjs:100,112`). Actual vs. expected values are in `evidence/sec-unit-run.txt`.
  - Browser test `test.fail('CERT-SEC-1 …')` (`tests/e2e/cert-security.spec.mjs:374`). The table shows `Plain Bank — ₹50.00` and `Expenses paid ₹100.00 ₹550.00` but has no `constructor` row, so the account rows do not add up to the total (`evidence/sec-cert-sec-1-trend-rows.txt`).
- **Impact:** this is a display and reconciliation error in one Insights table only. The Accounts cards use a `Map` and are unaffected. The app is not polluted; this is not a security exploit. The trigger requires an unusual account name. That is why it is rated P3.
- **Fix:** use `new Map()` or `Object.create(null)` for `byName`/`byMode`/`byKey`/`names`, and use `Object.hasOwn` instead of `in`.

### CERT-SEC-2 (P3): after Sign Out, the previous session's financial data is still in the page DOM
- **Where:** `signOut()` (`script.js:528-546`) clears the in-memory data (`resetData`, `resetPlanState`), but it does not clear `#content`, the master-JSON editor `<textarea>`, or the account, budget and goal form markup. The splash screen only covers them.
- **Evidence:** `test.fail('CERT-SEC-2 …')` (`tests/e2e/cert-security.spec.mjs:328`). After sign-out: `{"content":11449,"secretInDom":true,"amountInDom":true,"masterInEditor":true}` (`evidence/sec-cert-sec-2-signout-residue.txt`). This was reproduced in all 5 browser projects (`evidence/sec-e2e-run.txt`).
- **Impact:** on a shared device, anyone who opens DevTools (or uses an accessibility tool) on the same tab after sign-out can still read the last month's names and amounts and the master template. Reloading the page clears everything. Nothing is persisted.
- **Fix:** in `signOut()`, set `#content`, `#masterJsonEditor`, `#accountsForm`, `#budgetForm`, `#goalForm`, `#addRowForm`, `#restoreBody` and `#confirmModalBody` to empty, and set `masterEditor = null`. Alternatively, call `location.reload()` after revoking.

## Verified (with evidence)

### OAuth / session
- **Token client and scope:** GIS `initTokenClient` requests `https://www.googleapis.com/auth/drive` (`script.js:10,398`). Unit test `requested scope is the full Drive scope` and `SEC-AUTH-01` check this. It is recorded as an **open risk** (SEC-V2-01; the owner prefers `drive.file` after a real-device check), not as a new defect.
- **Token stays in memory:** `adoptToken` writes nothing to storage (unit test `access token lives only in memory`). In the browser, localStorage holds only `st_client_id`, `st_master_id` and `st_folder_id`. sessionStorage and cookies are empty, and no token appears anywhere (`SEC-PRIV-01`, `evidence/sec-priv-01-hosts-console.txt`).
- **Expiry:** the token is treated as expired 300 s early (unit test `token is treated as expired 5 minutes early`). An expired token is never sent: Drive calls are refused with the session-expired message and `fetch` is not called (unit test `an expired token is never used`).
- **Revocation:** Sign Out calls `google.accounts.oauth2.revoke(token)` and nulls `accessToken`, `signedIn` and `signedInEmail`. Afterwards, Drive calls fail with "Not signed in" and send no request (unit test `sign-out revokes the token…`; `SEC-AUTH-01` in 5 browsers).
- **Account switch on renewal:** a renewed token that belongs to a different e-mail is not adopted, and the user is told why (unit test `a renewal for a different Google account is not adopted`).
- **CSRF:** not applicable. The app has no cookies and no server session; every Drive call carries a bearer token from JS memory (unit test `localStorage only ever holds…` confirms there is no `document.cookie` use; `SEC-PRIV-01` confirms there are no cookies).

### XSS (all marker payloads: `<img onerror>`, `"><svg onload>`, `');…//` JS-string breakout, `</textarea></title><script>`)
- **Drive-controlled text** in every text field of all 8 sections, `_id`, status, amount, date, account/mode/transfer fields, the previous month, `master.json`, and the plan (account names, kinds, aliases, modes, budget categories, goal name, target date and monthly amount). I visited all 11 tabs, opened every `<details>`, focused money inputs, and opened the Manage accounts, Budget, Goal, Delete-row confirm and Edit Master JSON dialogs. Nothing executed or was injected (`SEC-XSS-01`, 5 browsers).
- **Typed into forms:** Add Entry (source, category, subcategory, description, remarks), the "Also add to Master?" confirm, inline cell edit, goal name and budget category. Account names containing `<`/`>` are refused with a text error and nothing is written. The data was then saved, reloaded and every tab revisited. Nothing executed (`SEC-XSS-02`, 5 browsers).
- **Restore file:** a hostile file name and payload values were shown in the preview, applied, rendered on every tab and saved. Nothing executed (`SEC-XSS-03`).
- **Toasts and error messages:** a hostile HTTP 500 body in the "Upload failed" toast and a malformed-JSON load error are shown as text (`SEC-XSS-04`).
- **Static guarantees:** `escHtml` encodes `& < > "` (fast-check property, 500 runs). Inline `on*="…"` handlers interpolate only internal identifiers (`key`, `id`, `col.key`, `title`, `n`, `i`). No escaped value is placed in a single-quoted context, even though `escHtml` does not encode `'`. Row `_id` values from Drive are always reduced to `^[\w-]+$` (fast-check). Unit tests are at `tests/unit/cert-security.test.mjs:18-60`.

### JSON import safety
- **Prototype pollution:** `__proto__`, `constructor` and `prototype` at the top level of a month file or the plan cause no pollution and are dropped (unit tests at lines 63 and 80; browser test `SEC-XSS-03` saves a file with no such keys). A row-level `__proto__` object is refused as a "nested value" (`SEC-XSS-03`).
- **Size and shape limits:** restore files over 2 MB are refused before parsing (`SEC-IMP-01`). More than 5,000 rows and nested values are refused (unit test `restore file limits`).

### Excel export
- **No formula injection:** cells starting with `=`, `+`, `-`, `@`, a tab followed by `=`, `=HYPERLINK(…)` or a DDE-style `=cmd|…` are written as plain string cells (`t:'s'`). No cell in any sheet has a formula (`SEC-XLS-01`, 5 browsers; read back with SheetJS `cellFormula:true`). The risk would only arise if the user re-saved the file as CSV, and that was not tested.

### Third-party code, CSP and network
- **SRI:** all 6 CDN assets (SheetJS 0.18.5, jQuery 3.7.1, DataTables 1.13.6, FixedHeader 3.4.0 and 2 CSS files) use versioned URLs with `sha384` SRI and `crossorigin="anonymous"` (unit test `every third-party script…`). In the browser, the libraries load, so the SRI hashes matched (`SEC-CSP-01`). The Google GIS client (`accounts.google.com/gsi/client`) is loaded at runtime **without SRI**; Google serves it unversioned. This is an inherent trust in Google.
- **CSP:** the meta CSP is exactly `object-src 'none'; base-uri 'none'; form-action 'none'`. An injected `<base>` is ignored. There is no `script-src`, so injected inline script would run (`SEC-CSP-01`). This is the open risk SEC-V2-01. Inline `onclick` handlers make a strict `script-src` impossible without refactoring.
- **Hosts contacted in a full session:** only `127.0.0.1`, `accounts.google.com`, `www.googleapis.com`, `cdnjs.cloudflare.com`, `code.jquery.com` and `cdn.datatables.net` (`SEC-PRIV-01`, `evidence/sec-priv-01-hosts-console.txt`).

### Privacy: logging and errors
- **Console:** the only console calls are `console.error(e)` and `console.error('label:', e)` on caught errors (static unit test). In a full session that included a forced load failure, the console contained no payee names, amounts or token (`SEC-PRIV-01`).
- **Error messages include the signed-in e-mail** (`driveAccessError`). This was already accepted as SEC-V2-09.
- **Observation (not a defect):** V8's `JSON.parse` error text can quote about 10 characters of the malformed file. For example: `Unexpected token 'S', "Salary Pay"... is not valid JSON` (`evidence/sec-v8-json-error-snippet.txt`). The app shows this in the "Load error" or "Invalid JSON" toast and in `console.error`, which means the user's own data, locally only.

### Input validation
- **Settings:** the Master and Folder IDs must match `^[A-Za-z0-9_-]{6,}$`, and the Client ID must end in `.apps.googleusercontent.com`. A query-breaking ID or a path-traversal ID is refused (unit test `Settings refuse IDs…`).
- **Drive queries:** literals are escaped with `qStr` (unit test).

### Dependencies (local read only; no `npm audit`, no network)
`package.json` has no runtime `dependencies`. Its devDependencies are `@playwright/test` ^1.66.1 (1.66.1 installed), `axe-core` ^4.14.1 (4.14.1 installed) and `fast-check` ^5.0.1 (5.0.1 installed, with `pure-rand` 8.4.2). There are 6 top-level packages in `node_modules`. The runtime CDN libraries are the 4 listed above. SheetJS 0.18.5 is the last cdnjs/npm build and has known *parser* advisories. The app only *writes* workbooks (it imports JSON, never XLSX), so those advisories are not reachable (SEC-V2-13 remains open).

## NOT VERIFIED
- **Real Google OAuth** (consent screen, actual scope grant, token lifetime, revocation effect at Google, popup behaviour on phones) and **real Drive** permission and sharing semantics. Only the fake was tested.
- **Whether `drive.file` would work** with existing files. This needs a real account and device (owner decision; SEC-V2-01).
- **Online vulnerability lookup** for the dev dependencies and the CDN libraries. No network commands were allowed (`npm audit` was not run).
- **Integrity of the CDN files beyond SRI:** the tests used the local cache `tests/.cache`. Whether the live CDNs still serve matching bytes was not checked.
- **CSV re-save formula behaviour** in Excel or LibreOffice; no spreadsheet application was run.
- **GitHub Pages response headers** (HSTS, a real CSP header, X-Frame-Options and clickjacking). No network access to the live site.
