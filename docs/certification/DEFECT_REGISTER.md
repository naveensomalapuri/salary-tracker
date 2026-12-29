# Defect register — certification audit 2026-12-29

| | |
|---|---|
| Audited baseline | `e2a2bd5`, the `main` branch that is live on GitHub Pages |
| Fix branch | `audit/certification-2026-12-29`, PR #11. The owner merged it as `e84a75a`, and GitHub Pages deployed it. The deployed app code is `03ac404`. |
| Fix commits | `fa7b408`, `88b4101`, `1ab51bd`, `8c296db` (independent-audit follow-ups), and the re-review follow-ups commit that follows `83e1618` |

## Severity scale

| Severity | Meaning |
|---|---|
| **P0** | Data loss or a security breach |
| **P1** | Wrong core financial result, or a broken core workflow |
| **P2** | A feature partly broken, or a significant usability problem |
| **P3** | Minor |

## How each defect was handled

1. The responsible council reproduced it with a test that failed on `e2a2bd5`. That test was marked `test.fail(...)` in Playwright, or `{ todo }` in node:test.
2. The council's verifier, an agent that did not write the test, then re-ran it and challenged it. Verifier notes are in `evidence/*-verification.md`.
3. The fix turned the test into a normal test, so it now must pass.
4. 20 of the fixes also have a **mutant** in `tests/support/mutate.py` (`MUT_ONLY=CERT-`). A mutant reverts the fix in a temporary copy of the code, and at least one test must then fail. The other fixes are covered by their regression tests only. The recorded mutant runs are `evidence/mutation-cert-8c296db.txt` (18 mutants) and the final run at the certified commit (20 mutants).
5. An **independent auditor**, who did not write any fix, then reviewed every fix (`evidence/independent-audit.md`). Their findings are handled in the follow-up section below.

**Totals:**
- 0 P0 and 0 P1 found.
- 6 P2 found, all fixed.
- 26 P3 found: 23 fixed, 3 open and documented as known limitations.
- Total from the councils: 32 defects, 29 fixed, 3 open.
- The independent audit and its re-review then found 14 more app issues: A-1 to A-10 and N-1 to N-4. They also found 6 test or tooling items, B-1 to B-6. All are fixed, except the rest of B-3, which is documented.
- The final review of PR #11 found 2 more P3 app issues, FR-1 and FR-2, both fixed in `03ac404`, and stale docs (FR-3), corrected.
- **Overall: 48 app defects found and 45 fixed (mutation check: 22/22 caught at `03ac404`). 0 P0, 0 P1 and 0 P2 remain open.** 3 P3 items remain open as documented limitations: CERT-ARCH-4, CERT-FUNC-05 and DEFECT-01.

## Register

| ID | Sev | Area | Defect (repro) | Root cause | Fix | Regression test | Status |
|---|---|---|---|---|---|---|---|
| CERT-DRIVE-2 | P2 | Drive | When Drive held two files with the same month name, the app opened an arbitrary one and never said so. | `driveList` results were used unsorted, and duplicates were ignored. | `newestFirst()` sorts by `modifiedTime`, and `warnDuplicateFiles()` shows a 12 s error toast. The same copy is used for load, carry-over and history. | `tests/e2e/cert-drive.spec.mjs:208`, `:218` | FIXED `fa7b408` |
| CERT-DRIVE-3 | P2 | Carry-over | A carried-over row that you deleted came back on the next load. This happened when the automatic save after carry-over failed, or when marking the previous month as Migrated failed. A failed automatic save also showed the month as saved. | The month did not record which staged rows it had already received, and a failed auto-save cleared the unsaved state. | The month now records the rows it received in `_carriedSourceIds`, which is saved with the month. A failed auto-save keeps the rows marked unsaved, and a toast says so. | `cert-drive.spec.mjs:361` | FIXED `fa7b408` |
| CERT-FUNC-02 | P2 | Dialogs | Double-clicking Delete also answered the follow-up "Also delete from Master?" question with the second click. | Confirm buttons accepted the second click (`detail = 2`). | Yes, No and the backdrop ignore `e.detail > 1`. | `cert-functional.spec.mjs:307` | FIXED `fa7b408` |
| CERT-UX-4 / 5 | P2 | Accessibility | Opening a dialog left keyboard focus on the page behind it, and Tab escaped the dialog. | `openModal` only toggled a CSS class. | A modal stack: focus moves into the dialog, Tab is trapped inside it, and the page behind is `inert`. | `cert-ux.spec.mjs:344`, `:358` | FIXED `fa7b408` |
| CERT-UX gap → CERT-UX-10 | P2 | Accessibility | The page behind an open dialog could still be clicked and edited. | As above. | `#app` and `#splash` are `inert` while a dialog is open. | `cert-ux.spec.mjs:573` (new) | FIXED `fa7b408` |
| CERT-ARCH-1 | P2 | Performance | Each desktop sheet visit leaked about 2.5 MB of heap plus 2 window handlers. Over 21 visits the heap grew 13.9 → 118.4 MB and resize handlers 2 → 42. | DataTables instances were never destroyed when `#content` was replaced. | `releaseTables()` runs before every tab render, sheet render and sign-out. | `cert-performance.spec.mjs:312`, `:336` | FIXED `88b4101` |
| CERT-DRIVE-1 | P3 (raised from P2) | Session | A 401 from Drive in the middle of a session ended in an error toast, with no way to reconnect. | `driveFetch` handled only transient errors. | A 401 shows the reconnect bar (`showSessionExpired`). | `cert-drive.spec.mjs:71` | FIXED `fa7b408` |
| CERT-DRIVE-4 | P3 | Carry-over | A staged row without an `_id` was carried over twice when the carry-over was retried. | A random id was generated on each run. | `stableRowHash` gives a deterministic id. | `cert-drive.spec.mjs:381` | FIXED `fa7b408` |
| CERT-DRIVE-5 | P3 | Carry-over | When two staged rows shared an `_id`, only the first was carried over. | Rows were de-duplicated by id. | A repeated id gets a suffix: `id_2`, `id_3` … | `cert-drive.spec.mjs:395` | FIXED `fa7b408` |
| CERT-FUNC-03 | P3 | Dialogs | Double-clicking Add, then confirming, could add the row twice. | Same as FUNC-02. | Same guard. The open check in `submitAddRow` already existed in `e2a2bd5` (audit B-6). | `cert-functional.spec.mjs:324` | FIXED `fa7b408` |
| CERT-FUNC-04 | P3 | Settings | Double-clicking the master.json upload started two uploads. | No in-flight guard. | A `masterSaveBusy` guard. | `cert-functional.spec.mjs:806` | FIXED `fa7b408` |
| CERT-UX-6 / 7 | P3 | Accessibility | Closing a dialog did not return focus to the control that opened it, and 6 dialogs had no accessible name. | — | `closeModal` restores focus to the opener, and `aria-labelledby` points to `.modal-title`. | `cert-ux.spec.mjs:380`, `:396` | FIXED `fa7b408` |
| CERT-ARCH-2 | P3 | Performance | One filter keystroke on a 600-row sheet did 180,300 row look-ups. | `data[key].find(...)` ran once per row. | `rowById()` builds an id → row map once per synchronous pass. | `cert-performance.spec.mjs:362` | FIXED `88b4101` |
| CERT-ARCH-3 | P3 | Performance | Rendering a 300-row sheet scanned every row 600 times. | `accountOptionList()` was rebuilt for every cell. | The list is built once per sheet render (`accountOptsMemo`). | `cert-performance.spec.mjs:386` | FIXED `88b4101` |
| CERT-FIN-1 | P3 | Insights | An exact 10 % change in expenses, or an exact 25 % rise in a category, was sometimes not reported. Example: ₹3,21,306.00 → ₹2,89,175.40. | A floating-point percentage was compared with `>=`. | `changeAtLeast()` compares whole paise as integers. | `cert-financial.test.mjs:484`, `:490` | FIXED `88b4101` |
| CERT-FIN-2 | P3 | Insights | A savings-rate change of exactly 2.0 points (7 % → 9 %) was not reported. | A difference of two floats was compared with `>= 2`. | `rateDiffAtLeast()` cross-multiplies the exact ratios with BigInt. | `cert-financial.test.mjs:494` | FIXED `88b4101` |
| CERT-FIN-4 | P3 | Budgets | A budget for "Uncategorized" never matched the rows the dashboard shows as Uncategorized. | Blank categories were not mapped to "Uncategorized" in `budgetRows`. | `budgetRows` names a blank category "Uncategorized", the same way the dashboard does. | `cert-financial.test.mjs:420` | FIXED `88b4101` |
| CERT-REC-1 | P3 | Accounts | A row with Account Used literally set to "Unassigned" looked identical to genuinely unassigned rows in the Month-by-month table. | Both groups got the same label. | The typed name is labelled `“Unassigned” (not in your list)`. | `cert-reconciliation.test.mjs:257` | FIXED `88b4101` |
| CERT-REC-2 | P3 | Accounts | A hand-edited plan where one account's earlier name equals another account's current name merged the two accounts. | The resolver used whichever name or alias it saw first. | Current names are registered before any earlier names. | `cert-reconciliation.test.mjs:268` | FIXED `88b4101` |
| CERT-SEC-1 | P3 | Robustness | An account named `constructor`, `__proto__` or `toString` was dropped from the Month-by-month table, and its amount was lost there. Totals elsewhere were correct. | Maps were plain `{}` objects that inherit from `Object.prototype`. | The maps are created with `Object.create(null)`. | `cert-security.test.mjs:100`, `:111`; `cert-security.spec.mjs:374` | FIXED `88b4101` |
| CERT-SEC-2 | P3 | Privacy | After Sign Out, the previous month's figures and the master.json text stayed in the page's DOM. | Sign-out reset only the variables. | `clearSessionDom()` clears `#content`, dialog fields, the master editor, the cached columns and `historyCache`. | `cert-security.spec.mjs:328`. Evidence: `evidence/sec-cert-sec-2-signout-residue{.before-fix,}.txt` | FIXED `88b4101` |
| CERT-FUNC-01 | P3 | Editing | In a hand-edited file where two rows shared an `_id`, deleting or editing the second row changed the first. | Rows are addressed by `_id`. | `monthDataFrom` makes ids unique on load, using the same `_2`/`_3` suffix as carry-over. | `cert-functional.spec.mjs:423` | FIXED `88b4101` |
| CERT-UX-1 | P3 | Accessibility | The Insights "Refresh" button's accessible name did not contain its visible label (WCAG 2.5.3). | — | `aria-label` now starts with "Refresh:". | `cert-ux.spec.mjs:155` | FIXED `88b4101` |
| CERT-UX-2 | P3 | Layout | On a 390 px phone, row-card money fields cut off amounts of ₹1 crore or more. | The monospace font gives each `,` and `.` a full digit width. | Card money fields use the app font with tabular digits, at the same 16 px size. | `cert-ux.spec.mjs:295` (5 browser projects) | FIXED `88b4101` |
| CERT-UX-3 | P3 | Layout | In the desktop table, the Amount cell cut off ₹99,99,99,999.99. | The field was 124 px wide. | Money table fields are now 140 px. | `cert-ux.spec.mjs:313` | FIXED `88b4101` |
| CERT-UX-8 | P3 | Accessibility | Assistive technology could not tell which tab was selected. | — | `aria-current="page"` on the active tab. | `cert-ux.spec.mjs:424` | FIXED `88b4101` |
| CERT-UX-9 | P3 | Accessibility | Add Entry validation was announced only by a 3.5 s toast, and fields were not marked invalid or required. | — | `required`/`aria-required`, `aria-invalid`, and an `aria-describedby` link to a persistent `role=alert` message. | `cert-ux.spec.mjs:451` | FIXED `88b4101` |
| CERT-FIN-3 | P3 | Money | Amounts above MAX_AMOUNT (₹1,00,000 crore) in a restored or hand-edited file were summed silently, possibly off by a paisa. | MAX_AMOUNT was enforced only when typing. | `oversizedAmountRows()` adds a warning to the restore preview and shows a 12 s error toast when such a month loads. The toast only became visible with FR-2: before that, "Data loaded!" replaced it at once. | `cert-financial.test.mjs:298` plus the new boundary test at the end of that file | FIXED `1ab51bd` |
| CERT-ARCH-5 | P3 | Test tooling | `mutate.py` counted `✘` glyphs, so an expected failure, or a failure caused by load, would count as a kill. | — | It now uses the JSON reporter, with `--retries=0`. Only real failures count as kills: a mutant whose only failures are timeouts is reported INCONCLUSIVE and counted as missed (audit B-3). It prints the names of the failing tests. | Self-check: the patterns of all 59 mutants match exactly once | FIXED `1ab51bd` |
| CERT-ARCH-4 | P3 | Evidence | The performance evidence lacks load-time and heap values under the fake clock (`perf.spec.mjs` skips null metrics). | Test design. | Not fixed. The leak itself is now covered by heap and handler assertions in `cert-performance.spec.mjs:312`. | — | OPEN (documented) |
| CERT-FUNC-05 | P3 | Performance | Sections with 1,000–5,000 rows are slow: 5,000 rows took about 29 s at `e2a2bd5`. | Each row renders about 5 selects; a delete re-renders the whole sheet. | Partly improved by ARCH-2 and ARCH-3. Paging or virtualising rows would be a design change, so it was not made. | `cert-functional.spec.mjs:705` (`test.fail`, a timing threshold) | OPEN, known limitation |
| DEFECT-01 (= T-10) | P3 | Money | Totals above about ₹70 lakh crore (2^46 paise) can be off by one paisa when shown. | Totals are kept as rupee doubles. | Not fixed: the change is invasive, and a personal tracker cannot reach such totals. Single amounts are capped at ₹1,00,000 crore, and larger ones are now warned about (FIN-3). | `cert-financial.test.mjs:292`; `v2-formula-audit.test.mjs:306`, `:312` (`todo`) | OPEN, known limitation since V2 |

## Test-only corrections (not app defects)

| Test | Problem | Correction |
|---|---|---|
| `cert-drive.spec.mjs` D-01 | It failed on unmodified `e2a2bd5` as well: the fake sign-in answers an earlier "Continue" and hides the bar in the middle of a click. | It now accepts either order and still checks the final account. Verified 3 runs × 2 projects. |
| CERT-DRIVE-3 intermediate assertion | It encoded the buggy behaviour (`hasChanges` false). | Now `true`, and the test waits for the save's Drive update before reloading. |
| CERT-FUNC-01 | It picked the second row by its duplicated id, which no longer exists after the fix. | It picks the row by position (`[data-id^="dup"]` nth 1). The assertions are unchanged. |

## Follow-ups from the independent audit (`evidence/independent-audit.md`)

The auditor's decision was **APPROVE WITH CONDITIONS**, with no P0 or P1 defects. Every item below was handled in `8c296db`.

| ID | Sev | Finding | Fix | Test |
|---|---|---|---|---|
| A-1 | P3 (new) | When a dialog was open, the reconnect bar sat inside the inert page, so you could not reconnect without closing the dialog and losing what you had typed. | While a dialog is open, the bar is kept usable and floats above it. It can be reached with Tab from inside the dialog. | `cert-ux.spec.mjs` CERT-UX-11 |
| A-2 | P3 (new) | A row set back to Staged after it had been carried over, and then deleted here, was skipped without any message. | The skip is now announced in the carry-over toast. Carrying it twice would bring back the CERT-DRIVE-3 resurrection, so it is still skipped. | CERT-DRIVE-3b (checks the toast) |
| A-3 | P3 | A carry-over suffix could reuse an id that already existed (A, A_2, A). | The suffix skips ids that are already taken. | CERT-DRIVE-5b |
| A-4 | P3 | The "stable" id of a row without an `_id` included its position, so removing another row changed the id. | The id is now built from the row's content only. | CERT-DRIVE-4b |
| A-5 | P3 | After sign-out, the restore preview, the account, budget and goal forms, and the pending backup were still there. | `clearSessionDom` now clears all of them. | CERT-SEC-2 (extended) |
| A-6 | P3 | Opening a dialog that was already open lost the control that originally opened it. | The original opener is kept. | CERT-UX-6 |
| A-7 | P3 | After Add Entry → "Also add to Master?", focus ended up on `<body>`. | A follow-up dialog returns focus to where the first one did. If that control has been redrawn, focus goes to its replacement. | CERT-UX-12 |
| A-8 | P3 | The duplicate-file fix was incomplete:<br>• duplicate previous-month files were chosen without any warning;<br>• the plan file was taken as `files[0]` with no warning;<br>• the warning text was wrong when two devices created the same month at once. | Each case now uses the newest copy and shows a warning, with correct wording for the same-time case. | CERT-DRIVE-2c |
| A-9 | P3 | When a background check found the session expired, it pulled focus away from the field you were editing. | Focus moves to the bar only if nothing else has focus. | CERT-UX-13 |
| A-10 | P3 | Oversized negative amounts were not flagged. | The check now uses the absolute value. | `cert-financial.test.mjs` boundary test |
| A-11 | info | `rowIndexMemo` misses rows added during the same synchronous pass. | No code path depends on this. Not changed. | — |
| B-1 | P3 | The register claimed every fix had a mutant. | Corrected above: 18 fixes have mutants, with a recorded run. | `evidence/mutation-cert-8c296db.txt` |
| B-2 | P3 | The `CERT-DRIVE-3 received` mutant probably survived, because no test isolated that guard. | New test with the previous month permanently Staged. | CERT-DRIVE-3b |
| B-3 | P3 | `mutate.py` counted timeouts as kills. | Timeouts are now INCONCLUSIVE. | — |
| B-4 | P3 | CERT-UX-10 used a forced click, which proved nothing. | Replaced with inert and focus assertions. | CERT-UX-10 |
| B-5 | P3 | D-01 called `reconnectGoogle()` directly instead of clicking. | It now clicks the real Continue button. | D-01 |
| B-6 | info | The register credited CERT-FUNC-03 with a check that already existed. | Corrected above. | — |

## Follow-ups from the independent re-review (`evidence/independent-audit.md`, "Re-review")

The decision was **APPROVE WITH CONDITIONS**. All four original conditions were met, and every A and B item was fixed, except B-3, which was mostly fixed. The re-review found the items below. All of them were fixed in the commit that follows `83e1618`.

| ID | Sev | Finding | Fix | Test |
|---|---|---|---|---|
| N-1 | P3 (new) | The floating-bar rule also matched `#remoteBar` ("changed on another device"), which then covered an open dialog. | The rule now targets `#sessionBar` only. | CERT-UX-14 |
| N-2 | P3 (older) | A staged row hand-copied from an already-Migrated row, with the same id, was marked Migrated but never carried. No message was shown. | Ids of rows that are not Staged count as taken, so the copy gets its own id and is carried. | CERT-DRIVE-5c; mutant `CERT-N2` |
| N-3 | P3 (new) | `lastFocusReturn` was never cleared, so a much later dialog opened while focus was on `<body>` (common with mouse clicks in Safari) sent focus back to an old control. | It now serves only a dialog opened in the same step, and is cleared right after. | CERT-UX-15. Checked by reverting the fix: the test fails. Mutant `CERT-N3`. |
| N-4 | P3/info | The "focus the top dialog" fallback was attached to the wrong condition. | The original fallback is restored: it applies when the opener cannot take focus. | The existing dialog-focus tests (CERT-UX-4…7, 12, 15) |
| B-3 rest | P3 | A load timeout inside `expect.poll` still counts as a failure, not a timeout. | Not fixed; documented. The kill lists are printed, so each one can be checked by hand. CERT-FUNC-05 (timing) is now left out of mutation runs (`--grep-invert`). | — |
| FA-41 | gap | The FA-41 e2e test was added after the `8c296db` run. | It is included in the final regression at the certified commit. | `cert-functional.spec.mjs` CERT-FA-41 |

## Final review of PR #11 (`evidence/final-pr-review.md`)

A fresh reviewer, not involved in any earlier work, reviewed the pushed diff. Decision: **MERGE WITH NOTES**, with no P0, P1 or P2. Both app notes were fixed in `03ac404`.

| ID | Sev | Finding | Fix | Test |
|---|---|---|---|---|
| FR-1 | P3 | The page (`monthDataFrom`) and carry-over gave an id-less or copied staged row different ids. So with a hand-edited file, plus a failed "mark Migrated", plus re-saving the previous month in the app, the row was carried twice. It shows as a visible duplicate, and nothing is lost. | One rule, `canonicalNextmonthIds()`, is used by both. Settled rows keep their ids, id-less rows get a content hash, and a repeated id gets the first free `_2`/`_3`. | Property test (page ids == carry-over ids, unique, stable; 400 runs). CERT-DRIVE-4c fails on `0c05b33` (2 rows) and passes now. Mutant `CERT-FR1`. CERT-DRIVE-5d was added because mutant `CERT-N2` survived CERT-DRIVE-5c. |
| FR-2 | P3 | The oversized-amount warning on load (CERT-FIN-3) was replaced at once by "Data loaded!". A carry-over toast could replace the duplicate-file warning in the same way. | These warnings are "sticky": a routine message waits until the warning has gone. A new error still shows at once. | CERT-UX-16 fails on `0c05b33` ("Data loaded!") and passes now. Mutant `CERT-FR2`. |
| FR-3 | docs | The report and register said "local only / not pushed", "six councils" (there are seven), and "B-1 to B-5"; the CERT-FIN-3 load-warning claim was wrong. | Corrected here and in the report. | — |
