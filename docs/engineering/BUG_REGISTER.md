# Bug Register

Workflow per bug: reproduce → root cause → failing test (run against baseline `1d58e81`) → fix → retest → independent review.
"Fails on baseline" was established by running the test suite against the original `script.js`/`index.html`/`styles.css` (see TEST_RESULTS.md §Backtest).

## Fixed

### BUG-004 — P0 — Month switch during a load binds the old month's file to the new month; Save renames it
- **Feature:** FT-04/05/07
- **Repro:** Sign in (auto-load of March starts) → while the Drive file search is in flight, pick April → Apply. Then Save.
- **Expected:** April shows April (or "No file"); March's file untouched.
- **Actual (baseline, captured):** header shows `April 2026 | April-2026_Salary_Tracker.json` with March's rows; after Save Drive contains `["file-1","April-2026_Salary_Tracker.json","March pay"]` — March's file renamed, March gone.
- **Root cause:** the load wrote `currentFileId` / `data` after its awaits without checking whether the month had changed; `uploadCurrentMonth` used `currentFileId` with `getFileName()` of the *current* month.
- **Fix:** `loadSeq` generation counter + `isStale(seq)` checks after every await in load/create/previous-month; `applyMonth`/`signOut` bump it; `uploadCurrentMonth` captures id/name up front; Save aborts if the month changed during the conflict prompt.
- **Files:** script.js. **Test:** `regressions.spec.mjs` BUG-004 (deterministic: fake Drive holds the search request). Fails 3/3 on baseline, passes on fix.
- **Regression risk:** Medium (core load path) — covered by all journeys. **Status:** Fixed, verified.

### BUG-002 — P1 — A dismissed confirm dialog is later confirmed by an unrelated "Yes"
- **Repro:** Variable tab → delete row A → tap outside the dialog → delete row B → Yes.
- **Actual:** row A's pending promise still had a listener on the Yes button; both A's and B's flows resolved true → A deleted too (and extra master prompts).
- **Root cause:** backdrop click closed the overlay without resolving/cleaning the promise.
- **Fix:** single `confirmResolve`; every non-Yes close (No, backdrop, Escape, newer dialog) answers `false`; buttons wired once.
- **Test:** BUG-002 (both viewports). **Status:** Fixed, verified.

### BUG-003 — P1 — Double-tapping Load / Create creates duplicate month files
- **Root cause:** no in-flight guard; two concurrent searches both found nothing and both created a file. Later loads pick `files[0]` arbitrarily.
- **Fix:** single-flight `loadInFlight` per generation. **Test:** BUG-003. **Status:** Fixed.

### BUG-005 — P1 — Entries added with no month file loaded are silently lost (and can pollute master.json)
- **Repro:** switch month (no file) → Variable → Add Entry (schema came from cache) → fill → Add → "Also add to Master?" Yes → Save.
- **Actual:** Save loads the month first, replacing `data`; the entered row vanishes. Master got the row.
- **Fix:** data tabs show the Load/Create card when no file is loaded; `showAddRow`/`submitAddRow` refuse; Save with no file only loads.
- **Test:** BUG-005. **Status:** Fixed.

### BUG-019 — P2 — Save could upload under a changed month or mark edits made during upload as saved
- **Root cause:** `uploadCurrentMonth` read globals after awaits and always cleared `hasChanges`.
- **Fix:** capture id/name/payload at start; `changeSeq` — only clear "unsaved" if no edits happened during the upload.
- **Test:** covered for the month-switch path by BUG-004; the "edit during upload" path is verified by code review only. **Status:** Fixed (partially test-covered).

### BUG-001 — P2 — "Format" and "Validate" buttons in the master editor throw `ReferenceError`
- **Root cause:** `formatMasterJson`/`validateMasterJson` referenced in index.html, never defined.
- **Fix:** implemented both, sharing a structural check. Lint now verifies every inline handler resolves.
- **Test:** BUG-001, lint. **Status:** Fixed.

### BUG-008 — P2 — Invalid amounts silently stored as different numbers
- **Repro:** type `0x10` into an amount → stored `0`; `12abc` → `12`; `1e3` → `1000`.
- **Root cause:** validation used `parseFloat`, which accepts prefixes.
- **Fix:** strict `MONEY_RE`/`isMoneyText` (digits, grouping commas, ₹, spaces, optional decimals).
- **Test:** unit "rejects non-numbers…", J-08. **Status:** Fixed.

### BUG-009 — P2 — Impossible due dates roll over (31/02/2026 → 3 March)
- **Fix:** `calendarDate` round-trip check. **Test:** unit F-24. **Status:** Fixed.

### BUG-006 — P2 — Excel export unreachable unless there are unsaved changes
- **Root cause:** the only Export button lives in the sync bar, hidden when clean (README promises "anytime").
- **Fix:** Export button on the dashboard when a file is loaded. **Test:** BUG-006, J-01. **Status:** Fixed.

### BUG-018 — P2 — Malformed JSON section (e.g. `"income": {}`) crashes rendering; master editor allowed saving it
- **Fix:** `masterShapeError` checked on load, create, format/validate and master save. **Test:** unit, J-14. **Status:** Fixed.

### BUG-007 — P3 — After confirming "discard" via month switch, the unsaved bar and `beforeunload` warning persist
- **Fix:** `applyMonth` resets `hasChanges`, sync bar, `currentFileModified`. **Test:** BUG-007. **Status:** Fixed.

### BUG-010 — P3 — Rounding asymmetric for negatives; `round2(-0.001)` = −0
- **Fix:** integer-paise `toPaise` (half away from zero, never −0); totals summed in paise. **Test:** unit + property test vs string-based rounding. **Status:** Fixed.

### BUG-011 — P3 — Amounts entered via Add Entry not normalised (stored `"1250.555"`) unlike inline edits
- **Fix:** `normalizeValue` used by both paths. **Test:** unit; J-01 checks stored `"85000.5"`. **Status:** Fixed.

### BUG-012 — P3 — "Also add to master" writes status `Pending` on lending rows (not a lending status)
- **Fix:** blank status for lending. **Test:** J-03. **Status:** Fixed.

### BUG-013 — P3 — A stored value not in a dropdown (e.g. `"paid"`) shows as blank "—"
- **Fix:** `selectOptions` keeps the stored value as an extra option. **Test:** BUG-013, unit. **Status:** Fixed.

### BUG-014 — P3 — Mobile card view decodes entities: `Tom &amp; Jerry` shown/saved as `Tom & Jerry`
- **Root cause:** `escAttr` escaped only `"`. **Fix:** `escAttr` = full `escHtml`. **Test:** BUG-014 (mobile fails on baseline). **Status:** Fixed.

### BUG-015 — P3 — Lending entry fully returned but not marked "Fully Paid" counted as Open (alerts treated it as closed)
- **Fix:** shared `isLendOpen` (not Fully Paid and balance > 0). README updated. **Test:** unit. **Status:** Fixed.

### BUG-016 — P3 — Header actions are `<div onclick>` (not keyboard-reachable); dialogs lack role / Escape
- **Fix:** real `<button>`s with `aria-label`; `role="dialog" aria-modal`; Escape closes the top dialog (confirm → "No"); focus-visible outlines. **Test:** BUG-016. **Status:** Fixed.

### BUG-017 — P3 — Deferred DataTables init attaches to another tab's table (`TypeError … _DT_CellIndex`)
- **Found by:** J-01 console-error assertion. **Fix:** bind init to the rendered element; skip if detached. **Test:** BUG-017. **Status:** Fixed.

### BUG-020 — P3 — Animations ignore `prefers-reduced-motion`
- **Fix:** CSS media query. **Test:** E2E runs with reduced motion; screenshots settled. **Status:** Fixed.

### SEC-01 — P3 — CDN scripts/styles loaded without Subresource Integrity
- **Fix:** sha384 `integrity` + `crossorigin` on all 6 assets; lint enforces. **Verified:** all E2E load the pinned bytes with SRI enforced by Chromium. **Status:** Fixed.

## Found by the independent audit (round 2) — fixed

The independent auditor reproduced two races of the class above that the first fix missed, and showed that most race guards were not protected by any test. All findings below were fixed; each guard was then mutation-tested (reverted one at a time) and is caught by at least one test (TEST_RESULTS.md §Mutation).

### BUG-021 — P2 — Duplicate month file still possible: re-pick the same month (or Mar→Apr→Mar) while its file is being created
- **Root cause:** single-flight was keyed by load generation only; the stale load's create and a fresh load's search interleaved.
- **Fix:** per-file-name create lock (`creatingFiles`) — loads wait for an in-progress create of the same name, then search again; re-picking the open month is a no-op.
- **Test:** RACE-03, UX-01. **Status:** Fixed.

### BUG-022 — P2 — Carry-over auto-save uploaded unsaved edits, including edits the user then discarded
- **Repro (auditor, executed):** month loads; previous-month download pending; user edits ₹100→₹5,000 and Discards; previous month lands; carry-over calls `uploadCurrentMonth()` → Drive holds ₹5,000.
- **Fix:** if there are unsaved edits when carried rows arrive, they're added as unsaved (user saves), nothing is uploaded and the source stays Staged (idempotency key prevents duplicates later). Discard bumps `loadSeq` and reloads through the normal path.
- **Test:** RACE-05, RACE-06, unit "carry-over with unsaved edits". **Status:** Fixed for the reported scenario — but the round-2 fix itself introduced BUG-028 and BUG-029 (found by the second audit, fixed in round 3).

### BUG-023 — P3 — Regression introduced in round 1: `"section": null` made a file unloadable
- **Fix:** null sections treated as empty again. **Test:** unit. **Status:** Fixed.

### BUG-024 — P3 — Money precision claims overstated: 3-decimal amounts above ~₹1 crore and 2-decimal amounts above ~₹10 lakh crore could misround; `"1.0049999999"` → 101 paise
- **Fix:** `toPaise` parses decimal strings digit-exactly (numbers via their shortest round-trip string); per-entry maximum ₹1,00,000 crore (`MAX_AMOUNT`). **Test:** exactness vectors, property tests with 3-decimal values up to ₹1,000 crore and negatives. **Status:** Fixed.

### BUG-025 — P3 — Amount validation accepted arbitrary commas (`1,2,3` → 123, European `1,5` → 15) and amounts that round to ₹0 (`0.001` stored as 0)
- **Fix:** grouping must be Western or Indian; Add Entry checks the paise value. **Test:** unit. **Status:** Fixed.

### BUG-026 — P3 — Loan detection used the raw float (`Total Loan Amount 0.001` made a row a loan) unlike every other money rule
- **Found by:** widened property test. **Fix:** judged in paise. **Status:** Fixed.

### BUG-027 — P3 — Stale toasts: previous-month error after a month switch; carry-over toast named the wrong month
- **Fix:** guarded / captured target month; the carry-over error toast was still unguarded after round 2 (second audit) and is now guarded too. **Status:** Fixed (code review).

## Found by the second independent audit (round 3) and third review (round 4) — fixed

The second auditor verified F1/F4/F5/F6 fixed by execution and reproduced the race-guard mutation results, then found two **regressions introduced by round 2**:

### BUG-028 — P2 — Regression: a carried row the user deleted came back and was auto-saved
- **Repro (auditor, executed):** edit while the previous month is still downloading → carried row arrives unsaved, February stays Staged → user deletes the carried row and saves → next load re-carries it and auto-saves (₹450 expense the user deleted reappears).
- **Root cause:** the unsaved carry-over path never marked the source Migrated after the user's own save.
- **Fix:** `pendingCarrySource` — after the user's next successful save of this month, the previous month's staged rows are marked Migrated. Hand-edited staged rows without an `_id` now get a stable one, so retries can always recognise rows already carried (also fixes the related id-less duplicate).
- **Test:** RACE-07, RACE-08 (both fail on round-2 code, pass now), unit "deferred carry-over". **Status:** Fixed.

### BUG-029 — P2 — Regression: if the Discard reload failed, discarded edits stayed on screen as "saved" and a later Save wrote them to Drive
- **Root cause:** round 2 routed Discard through `loadOrCreateCurrentMonth`, whose failure path only shows a toast; the edited data and file link survived.
- **Fix:** Discard unlinks the file and clears the data *before* reloading; a failed or slow reload shows the Load card and nothing discarded can be saved (also closes the "Save during Discard reload" window, audit-2 #3).
- **Test:** RACE-09 (fails on round-2 code), RACE-06. **Status:** Fixed.

### BUG-030 — P3 — Inline edits accepted amounts that round to ₹0.00 (`0.001`); Add Entry used `type=number`, which accepts `1e3` and then reported it as invalid
- **Fix:** inline validation rejects sub-paisa positives; Add Entry amount fields are text inputs (`inputmode="decimal"`) using the same validation. **Test:** unit. **Status:** Fixed.

### BUG-031 — P1 — Carried rows could be lost: a Save already uploading when the carry-over arrived marked the source Migrated without saving the rows
- **Found by:** third (narrow) independent review — executed; the same race was also identified in self-review while that review ran.
- **Repro:** edit March → tap Save (upload in flight, payload has no carried rows) → February's carry-over lands → upload completes → February marked Migrated, March on Drive has no carried row; the row exists only in memory and is lost on Discard / close / sign-out, and is never re-carried.
- **Root cause:** `uploadCurrentMonth` built its payload before the await but read `pendingCarrySource` after it.
- **Fix:** capture the pending carry before building the payload; complete it only if it is still the same pending carry and the same load generation.
- **Test:** RACE-10 (fails on `5bd84be`, passes now); the reviewer's own repro also passes now. Mutant "carry captured pre-upload" caught. **Status:** Fixed.

### TEST-02 — J-01 flake under full-suite load (audit-2)
Cause: the test typed into the desktop table during the 50 ms before DataTables re-parents it. A human can't act in that window, so this is a test-timing issue, not a product defect (not proven either way beyond that analysis). The test now waits for DataTables like a user would; a 3× stress run (228 executions) produced no failures.

### TEST-01 — Test-quality findings from the audit
BUG-002's test didn't isolate the backdrop fix → added BUG-002b. BUG-005's test had a conditional assertion → made unconditional. Property generators couldn't detect the precision fix → widened. E2E runs overwrote tracked screenshots → now written to `test-results/` unless `EVIDENCE_DIR` is set.

## Open (not fixed)

| ID | Sev | Issue | Reason not fixed / recommendation |
|---|---|---|---|
| OPEN-01 | P2 | OAuth scope is full `drive` (read/write every file in the user's Drive) | Narrowing to `drive.file` would stop the app reading a `master.json` uploaded manually — needs a product decision and migration. |
| OPEN-02 | P3 | SheetJS 0.18.5 has published advisories (prototype pollution / ReDoS when **parsing** files) | App only writes workbooks, so not reachable. Newer SheetJS is distributed from the SheetJS CDN, not cdnjs — upgrade when convenient. |
| OPEN-03 | P3 | Category chart omits categories whose net paid amount ≤ 0, so its total can differ from "Expenses Paid" if negative amounts were hand-edited into Drive | UI rejects negatives; documented. |
| OPEN-04 | P3 | Month chips, DataTables pager, `<details>` cards not fully audited for keyboard/screen reader; no automated axe run | Needs an a11y tool dependency; partial manual fixes only. |
| OPEN-05 | P3 | Owner's name and default Drive file/folder IDs hard-coded in HTML/JS/README | Not secrets (Drive enforces auth), but personal data in a public repo. Owner's choice. |
| OPEN-06 | — | Token refresh (`ensureFreshToken`) and real Google Drive behaviour not verified | Requires real OAuth client + account; all tests use a fake. **BLOCKED.** |
| OPEN-07 | P3 | No Content-Security-Policy | Inline handlers would require `unsafe-inline`; low value without refactor. |
| OPEN-08 | P3 | Toast overlaps the header on narrow screens | Cosmetic, transient. |
| OPEN-09 | P3 | Drive folder id / file ids from Settings are put into query strings / URL paths unescaped | Only the user's own input reaches them; low value. |
| OPEN-10 | P3 | `toNum` stays lenient when reading existing files (`"12abc"` in a hand-edited file reads as 12) | Deliberate, to keep old files loadable; new input is strict. |

## V2 (branch `product/salary-tracker-v2`)

Each bug was reproduced, then a test was written that **fails before the fix** and passes after it. Each fix was then reviewed independently.

| ID | Sev | Bug | Root cause | Fix · test | Status |
|---|---|---|---|---|---|
| V2-BUG-01 | P2 | A save from another device that landed *while this month was loading* was not detected, so the next Save replaced it silently. | Content was read before the version, so we held old content with the new version. | The version is read before the content (`driveGetFileMeta` first); the master editor does the same. CNF-03. | Fixed |
| V2-BUG-02 | P2 | Carry-over rewrote the previous month without checking whether it was saved elsewhere in the meantime. | There was no version check on the carry-source write. | `uploadCarrySource` checks `headRevisionId` and skips the write, saying so; `_carriedFromId` prevents duplicates. CNF-05. | Fixed |
| V2-BUG-03 | P3 | Buttons with a `hidden` attribute stayed visible ("Load latest" shown while there were unsaved edits). | `.btn{display:inline-flex}` overrode `[hidden]`. | Global `[hidden]{display:none!important}`. CNF-04. | Fixed |
| V2-BUG-04 | P2 (found in review) | The trend history query matched nothing on real Drive. | Drive's `contains` is prefix-only; the fake Drive did substring matching and hid it. | Exact-name query; the fake Drive now matches prefixes. INS-01 fails on the old query. | Fixed |
| V2-BUG-05 | P3 | A tapped tab could stay half-hidden under the phone strip's fade. | `scroll-snap` pulled the scroll position back to the nearest snap point. | The strip scrolls to the tab's own snap position; the page itself never scrolls. UI-V2-01. | Fixed |
| DEFECT-03 | P3 | The usage % showed "-0.0%" or "-500.0%" with a hyphen, and the bar width could be negative. | The standard formatter wasn't used. | `pctText`; bar kept between 0 and 100. | Fixed |
| DEFECT-04 | P3 | "−500" (U+2212, the app's own minus sign) in a hand-edited file was read as ₹0. | The parser didn't recognise U+2212. | U+2212 is normalised to "-". | Fixed |
| DEFECT-05 | P3 | Validation used the unrounded value, so "100.004" was rejected against 100. | Unrounded comparison. | Values are compared in paise. | Fixed |
| DEFECT-06 | P3 | A staged row with target "fixed" (lower case) was carried into Variable. | Case-sensitive lookup. | `sameText` lookup. | Fixed |
| DEFECT-07 | P3 | A rate written as "@ 9%" was read as 0, so the loan dropped out of the average interest. | `parseFloat` on the whole text. | `rateNum` takes the first number. | Fixed |
| DEFECT-01 | P3 | Totals are exact only up to about ₹70.37 trillion, not the ₹90 trillion documented. | Documentation. | A single amount is capped at ₹1,00,000 crore. | Open (doc) |
| DEFECT-02 | P3 | Exact .x5 ties in percentages round inconsistently. | Binary floating point in `toFixed`. | Owner decision A-1 (2026-12-28): all displayed percentages computed exactly from paise, ties half away from zero. A-2: exactly 40% EMI is Within. Former todo tests now pass. | Fixed |
| SEC-V2-03…08 | Low/Info | See V2_SECURITY_REVIEW.md | | | Fixed |
| SEC-V2-01 | Medium | Full `drive` scope with no full CSP | | | **Open — owner decision** |
| OPEN-07, OPEN-09 | — | Updated: a minimal CSP was added, and IDs are now validated and escaped (SEC-V2-03). | | | Partly fixed |

### Found by the independent V2 release audit (all fixed; tests in `tests/e2e/v2-audit.spec.mjs`)

Each test below was confirmed to fail on commit 56705b9 and to pass after the fix.

| ID | Sev | Bug | Fix · test |
|---|---|---|---|
| AUD-V2-01 | **Blocker** | Carry-over downloaded the previous month's content before reading its version. A save from another device landing in between was then treated as already seen and overwritten. If reading the version failed, the write went ahead with no check at all. | `loadPreviousMonth` reads the version first. `uploadCarrySource` never writes without a known version. Tests: AUD-V2-01 and 01b, plus unit "V2 audit #1". |
| AUD-V2-02 | High | Re-saving a goal after a conflict used its list position. If the other device had added a goal, the wrong goal was overwritten. The budget form likewise re-submitted values from before the reload. | Goals are found by id, and goals without one get an id when the plan is read. Editors record the plan version they opened on. If the plan was reloaded since, Save and Delete refuse and refill the form with the latest values. Tests: AUD-V2-02 and 02b. |
| AUD-V2-03 | High | After signing out and in with another account, Insights showed the first account's budgets, goals and earlier-month totals. | `resetPlanState()` runs on sign-out. Plan loads are sequenced so only the newest one applies, and a write that finishes after sign-out changes nothing. Test: AUD-V2-03. |
| AUD-V2-04 | Medium (existed before V2) | The carry-over auto-save wrote this month without checking whether it had been saved elsewhere since loading. | The version is checked first. If it changed, the carried rows stay unsaved and the normal Save, which asks before overwriting, takes over. Test: unit "V2 audit #4". |
| AUD-V2-05 | Low | Two plan loads could run at once and finish out of order. | Only the newest load (`planLoadSeq`) applies. |
| MUT-01/02 | Test gap | The mutation run showed two guards with no test: the stale-search guard and the `loadSeq++` on sign-out. They became partly redundant when V2 started reading the version first. | MUT-after-search and MUT-signOut, each confirmed to fail against its mutant. |
| V2-BUG-06 | P3 (WebKit only) | After the goal form was refilled with the latest values, Safari still showed the value the user had typed, while the attribute and Drive held the latest one. | `syncInputValues()` sets each input's value after rebuilding the form. Caught by AUD-V2-02 on desktop and mobile WebKit. |
| MUT-03/04 | Test gap | Mutation round 2 found two untested guards: "plan never duplicated" (a plan created on another device after we looked) and "newest plan load wins". | MUT-plan-create and MUT-plan-load-order, each confirmed to fail against its mutant. |

### Found by independent re-audits of the audit fixes (all fixed)

Each test was confirmed to fail on the code before its fix.

| ID | Sev | Bug | Fix · test |
|---|---|---|---|
| REAUD-1 | High | Pressing Save again while the conflict reload was still running overwrote the other device's plan. The check ran against the version the reload had just fetched. | A plan write records the plan version it was made against when it is queued. It is refused if the plan was re-read, saved, or still loading. Tests: REAUD-1 (e2e) and REAUD-3b (unit). |
| REAUD-2 | Medium | An earlier-months load of the previous account that finished after another account signed in showed its totals. | `historySeq`, bumped on sign-out, means only the newest load writes results. Test: REAUD-2. |
| REAUD-3 | Medium | A plan write still queued at sign-out could run against the next account's Drive. | The account epoch is captured when the write is queued. Test: REAUD-3 (unit). |
| REAUD-4/6 | Low–Medium | Ids for goals without one were random on each read, giving a wrong "deleted elsewhere" message. Duplicate ids weren't separated. A goal added by hand could take a saved goal's id. | Ids are now derived from the goal's name. Saved ids are claimed first, and duplicates get a valid `_dN` suffix. Tests: REAUD-4 and REAUD-6. |
| REAUD-5 | Low | If this month's version check failed during carry-over, carried rows stayed in memory without being marked unsaved. | The check now runs before any row is added. Test: REAUD-5 (unit). |
| REAUD-7 | Low | If the plan reloaded while the "Delete goal?" confirmation was open, the delete went ahead against data the user hadn't seen. | The delete is refused if the plan changed during the dialog. The refusal message no longer blames "Drive" when the change came from this device's own earlier save. |
