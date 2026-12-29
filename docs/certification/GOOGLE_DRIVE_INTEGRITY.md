# Google Drive Integration & Data Integrity: certification audit

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-DRIVE-1..5 are fixed in `fa7b408`. Real Google OAuth and Drive behaviour are still **NOT VERIFIED**: every result here comes from the fake Drive. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

**Council:** Google Drive Integration & Data Integrity (CERT-DRIVE). **Date:** 2026-12-29. **Audited commit:** `e2a2bd5` (branch `audit/certification-2026-12-29`, same as `origin/main`).
**Method:** I read `script.js` (sign-in, Drive REST, load/create, save, carry-over, master sync, plan file, restore). Then I wrote `tests/e2e/cert-drive.spec.mjs` (47 tests per browser project) and re-ran the existing specs that cover the data-loss defects fixed earlier.

**Limits of this evidence.** Every Drive and Google Identity interaction ran against the in-memory fake in `tests/e2e/fake-google.mjs`. Real Google OAuth, the real account picker, `login_hint`, real Drive list ordering, the real `about` endpoint, real 401/403 bodies and real parent-folder permissions are **NOT VERIFIED**.

## 1. Summary

| ID | Sev | Title | Status | Test |
|---|---|---|---|---|
| CERT-DRIVE-1 | P2 | A 401 (token revoked or invalid before its expiry time) is not treated as a session problem. There is no "Continue" bar. The user only sees `Save error: Metadata fetch failed: 401`. The way out is to wait up to about 55 minutes for the session timer, or Sign out, which drops unsaved edits. | confirmed-by-test | `cert-drive.spec.mjs:68` |
| CERT-DRIVE-2 | P2 | Month files with duplicate names are never detected. The app loads `files[0]` from an unordered list, with no warning. Two devices creating the same new month at once produce two files. | confirmed-by-test | `:205` (2a), `:215` (2b) |
| CERT-DRIVE-3 | P2 | When the automatic carry-over save fails, the carried rows stay on screen but are not marked unsaved and are not tracked as a pending carry. If the user deletes a carried row and saves, the row comes back on the next load and is auto-saved. This is a residual path of the BUG-028 class. | confirmed-by-test | `:358` |
| CERT-DRIVE-4 | P3 | A staged row without an `_id` (a hand-edited file) is carried **twice** if marking the source month Migrated fails. The random id it was given was never saved. | confirmed-by-test | `:376` |
| CERT-DRIVE-5 | P3 | Two staged rows with the same `_id` (hand-copied) going to the same section: the second one is marked Migrated but not carried, so it disappears from both months. | confirmed-by-test | `:390` |

There are no P0 or P1 findings in this scope. All previously fixed data-loss defects re-tested still pass (§4).

## 2. Scenario matrix: scenario → test → result

The final runs are listed in §5. "Pass" means the test passed on desktop-chromium and mobile-chromium (`evidence/drive-chromium-run.txt`), and also on Firefox and WebKit (§5). "Expected fail" means a `test.fail` that failed at its intended assertion (`evidence/drive-expected-failures.txt`).

### 2.1 Sign-in, token expiry and renewal

| Scenario | Test | Result |
|---|---|---|
| Renewal inside a Save tap comes back for a different Google account | D-01 `:34` | Pass. The token is not adopted, nothing is written, the edit is kept and the Continue bar shows. "Continue" with the other account is refused again. With the right account, Save writes. No file is created for the other account. |
| Same, during "Also delete from master?" | DEL-01 (existing) | Pass (`evidence/drive-existing-regressions.txt`) |
| Expired session with no user tap: no popup, edits kept, Continue reconnects | FEAT-A (existing) | Pass |
| Expired session inside a tap renews in place | FEAT-A2 (existing) | Pass |
| Unit tests for renewal: login_hint, other account refused, stale check, account check unavailable | `tests/unit/signin.test.mjs` | Pass, 63/63 in the run of 3 files (`evidence/drive-unit-rerun.txt`) |
| 401 on Save (revoked token): one attempt, nothing written, edits kept | D-02 `:57` | Pass |
| 401 offers reconnect | CERT-DRIVE-1 `:68` | **Expected fail.** `#sessionBar` stays hidden. |
| Renewal while the `about` account check fails: token of the other account adopted | D-03 `:79` | Pass (observation OBS-DRIVE-2). The app says "Reconnected" and quietly holds the other account's token. Save gets a 404 and writes nothing. Opening a new month creates nothing because the other account can't read `master.json`. |
| Sign out, then sign in as another account: no data of the first account shown | AUD-V2-03, REAUD-2 (existing), REAUD-3 (unit) | Pass |

### 2.2 HTTP error matrix (401, 403, 404, 429, 500, 503)

Each status is a separate test. They are generated at `:104–164`, so there are 24 tests per browser.

| Operation | Test | Result for every status |
|---|---|---|
| **list**, persistent failure, opening a month with no file | D-04/<status> `:105` | Pass. **No file is created** and nothing is bound. A transient code (429/500/503) is tried 4 times; 401/403/404 are tried once. A later "Load / Create" creates exactly one file. |
| **download** of an existing month file, persistent failure | D-05/<status> `:120` | Pass. The file is unlinked (`currentFileId = null`, so a later Save can't write empty data). No duplicate is created and the Drive copy is unchanged. A later Load recovers. |
| **upload** (Save), single failure | D-06/<status> `:136` | Pass. Exactly **one** attempt (never retried), Drive unchanged, edit kept and the unsaved bar visible. Save again writes once, with no false "conflict" question. |
| **create** of a month file, single failure | D-07/<status> `:153` | Pass. One attempt, no file, nothing bound. Load later creates exactly one file. |
| Network drop (fetch rejects) on Save and on list | D-08 `:166` | Pass. Save gets one attempt and the edit is kept. List gets 4 attempts, then an error, and no create. |
| Month file deleted on Drive while open (404) | D-09 `:188` | Pass. The error names the 404. Nothing is created. The edit is kept and the JSON backup still contains it. |
| Retry policy (reads retried, writes never) | `tests/unit/drive-retry.test.mjs`, FEAT-I, FEAT-I2 (existing) | Pass |
| 403 vs 404 vs rate-limit wording on master.json | DEL-03, DEL-05, DEL-06, DEL-11 (existing) | Pass |

### 2.3 master.json lookup

| Scenario | Test | Result |
|---|---|---|
| Configured ID unreadable and another `master.json` exists: never switched to or written silently | DEL-02 | Pass |
| Editor with an unreadable ID offers the other file, used only after "Yes" (only files the account owns) | DEL-09 | Pass |
| master.json genuinely missing: clear message, nothing created | DEL-07 | Pass |
| Rapid deletes synced to master: no lost update (queued) | DEL-04 | Pass |
| Editor's stale save after a sync | DEL-10 | Pass |
| Renamed master.json | none | **NOT VERIFIED.** By inspection the app addresses master.json by ID, so a rename doesn't break the lookup. But `driveUploadJson` sends `{name:'master.json'}` with every sync, so a renamed master.json is renamed back (observation OBS-DRIVE-4, `script.js:661-665`). |

### 2.4 Month file creation, duplicates, concurrency

| Scenario | Test | Result |
|---|---|---|
| Double-tap Load, concurrent loads, and bouncing Apr→Mar→Apr while the create is in flight | D-10 `:229`; BUG-003, RACE-03, UX-01 (existing) | Pass. One file. |
| Month switch during a load or create (BUG-004 class) | BUG-004, RACE-01, RACE-02, RACE-04, MUT-after-search, MUT-signOut (existing) | Pass |
| Two month files with the same name already exist | CERT-DRIVE-2a `:205` | **Expected fail.** One is picked silently. |
| Another device creates the month while this one creates it | CERT-DRIVE-2b `:215` | **Expected fail.** Two files, no warning. |

### 2.5 Save, Discard, month switching, cross-device and stale tabs

| Scenario | Test | Result |
|---|---|---|
| Edit made while the upload is in flight stays unsaved. BUG-019 was previously checked by code review only. | D-11 `:251` | Pass. Drive gets the payload value, the later edit stays unsaved, and the next Save writes it without a false conflict. |
| Two real tabs on one Drive: B saves; stale A sees the remote bar and Save asks; "No" keeps B's version | D-12 `:279` | Pass |
| A version saved from another device is never silently replaced; no false alarms; change during load is detected | CNF-01…04, J-04 (existing) | Pass |
| Save during the sub-second window between the version check and the PATCH | OBS-DRIVE-1 `:267` | Pass, but it records the **documented limitation**: the other device's save is overwritten without a question (Drive v3 has no conditional write; `docs/engineering/V2_TRANSFORMATION_REPORT.md:67,96`). |
| Month switch with unsaved changes: No keeps everything; Yes drops edits, writes nothing, creates nothing | D-13 `:301`; BUG-007 (existing) | Pass |
| Discard during an in-flight Save: the started save lands once and the discarded later edit is never written | D-14 `:316` | Pass (see OBS-DRIVE-3 for the earlier window) |
| Discard while a load is in flight, or whose reload fails | RACE-06, RACE-09, J-13 (existing) | Pass |
| Save failure leaves edits unsaved for retry | J-05, D-06 | Pass |

### 2.6 Next Month carry-over

| Scenario | Test | Result |
|---|---|---|
| Basic carry, Feb marked Migrated, no duplicate on reload | J-06 (existing) | Pass |
| Interrupted after March was saved, before Feb was marked: reload completes it without a duplicate | D-15 `:343` | Pass |
| Carried rows deleted, or kept and saved, with unsaved edits (BUG-028) | RACE-07, RACE-08 (existing) | Pass |
| Carry arriving during an upload (BUG-031) | RACE-10 (existing) | Pass |
| Previous month changed elsewhere: never overwritten | CNF-05, AUD-V2-01, AUD-V2-01b (existing); unit "V2 audit #1/#4", REAUD-5 | Pass |
| Failed carry-over auto-save is not retried over a newer save | FEAT-I2 (existing) | Pass |
| Failed carry-over auto-save, then the user deletes the carried row | CERT-DRIVE-3 `:358` | **Expected fail.** The row comes back. |
| Id-less staged row and a failed source write | CERT-DRIVE-4 `:376` | **Expected fail.** Carried twice (₹450 counted twice). |
| Duplicate staged `_id` | CERT-DRIVE-5 `:390` | **Expected fail.** "School fee" lost from both months. |

### 2.7 Plan file (Salary_Tracker_Plan.json)

| Scenario | Test | Result |
|---|---|---|
| Create fails, then update fails: never retried, Drive and memory unchanged, a second attempt works, still one plan file | D-17 `:431` | Pass |
| Changed on another device: save refused, that version kept; unknown plan keys survive | D-18 `:455` | Pass |
| Goal/budget conflicts, re-save while reloading, plan created elsewhere, load order, sign-out queue | AUD-V2-02/02b, REAUD-1, MUT-plan-create, MUT-plan-load-order (e2e); REAUD-3/3b/4/6 (unit) | Pass |
| Plan re-read while "Delete goal?" is open (REAUD-7, which had no named test) | D-20 `:495` | Pass |
| Duplicate plan files | none (inspection) | Same root cause as CERT-DRIVE-2: `loadPlan` uses `files[0]` (`script.js:2713`) |

### 2.8 Backup and restore, historical files

| Scenario | Test | Result |
|---|---|---|
| JSON backup → later saves → restore → Save writes back exactly the backed-up rows | D-19 `:472` | Pass |
| Restore preview, invalid files, wrong month, unknown keys, month switch while open | RST-01…05, FEAT-D (existing) | Pass |
| Old or hand-made file (no `_id`, missing sections, numeric amount, nested/unknown row fields, unknown top-level keys): loads; editing one row keeps every field of the untouched rows, same types | D-16 `:402` | Pass. Documented normalisation: `_id` added, `sno` renumbered, lending `balance` rewritten as the derived value (1000 − 250 = 750). |

## 3. Findings in detail

**CERT-DRIVE-1 (P2): a 401 is a dead end.**
- **Where:** `script.js:571-580` (`driveFetch` treats 401 as final), `:640`, `:589`, `:672`. Nothing in `script.js` handles a 401.
- **What happens:** `accessToken` is still trusted until `tokenExpiresAt`. If Google invalidates the token earlier (access revoked, password change, server-side expiry), every call fails with a raw message (`Metadata fetch failed: 401`, `List failed: 401`) and `#sessionBar` never shows.
- **Repro:** `cert-drive.spec.mjs` "CERT-DRIVE-1 …". D-02 shows that no data is lost.
- **Fix:** treat 401 like an expired token. Set `tokenExpiresAt = 0` and call `showSessionExpired()`, so the user can reconnect while keeping the edits.
- **Caveat:** real Google 401 behaviour is NOT VERIFIED.

**CERT-DRIVE-2 (P2): duplicate month files are not detected.**
- **Where:** `script.js:717-724` (`loadOrCreateMonth`: `files[0]`, and the list has no `orderBy`), `:753-757` (previous month), `:2713` (plan).
- **What happens:** the create lock (`creatingFiles`) works only inside one tab. Two devices opening a new month at the same moment each find nothing and each create a file (2b). From then on each load uses whichever copy the list returns first. The other copy's rows silently drop out of totals and carry-over.
- **Fix:** request `orderBy=createdTime` so the choice is deterministic, warn when `files.length > 1`, and re-list after a create to detect a lost race.

**CERT-DRIVE-3 (P2): residual BUG-028 path.**
- **Where:** `script.js:848-865`. If `uploadCurrentMonth()` at `:851` throws, the `catch` at `:860` only shows a toast. `pendingCarrySource` is not set and `markDirty()` is not called.
- **What happens:** the carried rows are in `data` with `hasChanges=false`. If the user deletes one and saves, the source is never marked Migrated, so the next load carries it again and auto-saves it. The same thing happens when `uploadCarrySource` fails after a user save (`:1006` only logs to the console).
- **Fix:** on failure, set `pendingCarrySource` and `markDirty()`, as the deferred path does.

**CERT-DRIVE-4 (P3).**
- **Where:** `script.js:804-807`. A random `_id` is given to an id-less staged row in memory, but it is saved to the source only if the source write succeeds.
- **What happens:** the next load generates a different id, the `_carriedFromId` check misses, and the row is carried again.
- **Fix:** derive the id deterministically, for example from the row's index and content, or skip id-less rows already matched by content.

**CERT-DRIVE-5 (P3).**
- **Where:** `script.js:801-807`. `src.status = 'Migrated'` is set **before** the "already carried" check, and that check runs against rows carried in the same run.
- **Fix:** de-duplicate ids first, or check only against rows that existed before this run.

## 4. Re-test of previously fixed data-loss defects

Sources: `BUG_REGISTER.md` and `P1_DELETE_MASTER_REPORT.md`. The re-run is in `evidence/drive-existing-regressions.txt` (114/114 and 24/24 pass on desktop and mobile Chromium) and `evidence/drive-unit-rerun.txt`.

| Defect | Covering test(s) | Result now |
|---|---|---|
| BUG-002 dismissed confirm later confirmed | BUG-002, BUG-002b | Pass |
| BUG-003 duplicate month files on double tap | BUG-003, D-10 | Pass |
| BUG-004 (P0) month switch binds the old file | BUG-004, RACE-01/02/04 | Pass |
| BUG-005 rows added without a file are lost | BUG-005 | Pass |
| BUG-007 discard via month switch | BUG-007, D-13 | Pass |
| BUG-019 edit during upload marked saved | D-11 (**new**: was code review only), BUG-004 | Pass |
| BUG-021 duplicate on re-pick during create | RACE-03, UX-01, D-10 | Pass |
| BUG-022 carry-over uploaded unsaved edits | RACE-05, RACE-06, unit "carry-over with unsaved edits" | Pass |
| BUG-028 deleted carried row returns | RACE-07, RACE-08, unit "deferred carry-over" | Pass. A residual path is **CERT-DRIVE-3**. |
| BUG-029 failed Discard reload keeps discarded data | RACE-09 | Pass |
| BUG-031 carried rows lost during an in-flight Save | RACE-10 | Pass |
| V2-BUG-01 save during load undetected | CNF-03 | Pass |
| V2-BUG-02, AUD-V2-01/01b carry-source overwrite | CNF-05, AUD-V2-01, AUD-V2-01b, unit "V2 audit #1" | Pass |
| AUD-V2-02/02b goal and budget re-save after a conflict | AUD-V2-02, AUD-V2-02b | Pass |
| AUD-V2-03, REAUD-2/3 cross-account leakage | AUD-V2-03, REAUD-2 (e2e), REAUD-3 (unit) | Pass |
| AUD-V2-04 carry auto-save without a version check | unit "V2 audit #4" | Pass |
| REAUD-1 plan re-save during the conflict reload | REAUD-1 | Pass |
| REAUD-5 version check failure during carry | unit REAUD-5 | Pass |
| REAUD-7 goal delete while the plan reloads | D-20 (**new**: no named test existed) | Pass |
| MUT-plan-create / plan duplicated | MUT-plan-create | Pass |
| P1 D1 renewal into another account | DEL-01, D-01, unit signin | Pass |
| P1 D2 silent master switch | DEL-02, DEL-09 | Pass |
| P1 D3 generic 404 message | DEL-03, D-09 | Pass |
| P1 D4 lost update on rapid master deletes | DEL-04 | Pass |
| P1 D5 editor stale save | DEL-10 | Pass |
| FEAT-I2 failed carry save retried later | FEAT-I2 | Pass |

## 5. Test runs

| Run | Command | Result | Evidence |
|---|---|---|---|
| Own spec, Chromium (46 tests at the time, before D-20) | `PORT=5301 npx playwright test tests/e2e/cert-drive.spec.mjs --project=desktop-chromium --project=mobile-chromium --workers=4 --output=/tmp/pw-drive` | 92 passed (incl. 12 expected failures) | `evidence/drive-chromium-run.txt`, `evidence/drive-expected-failures.txt` |
| D-20 added | `PORT=5311 … -g "D-20"` desktop+mobile Chromium | 2 passed | (console) |
| Own spec, all 5 browsers, first run (under load: 4 workers while another run used port 5311) | `BROWSERS=all PORT=5301 … --workers=4` | 224 passed, 6 failed, all on desktop-firefox and all test timeouts (clicks or teardown under load) | `evidence/drive-allbrowsers-run1-and-firefox-rerun.txt` |
| Firefox re-run alone | `BROWSERS=all PORT=5301 … --project=desktop-firefox --workers=2` | 47 passed | same file |
| Final all-browser run (47 tests × 5 projects) | `BROWSERS=all PORT=5301 npx playwright test tests/e2e/cert-drive.spec.mjs --workers=3 --output=/tmp/pw-drive-final` | **231 passed (incl. 30 expected failures, each failing at its intended assertion on all 5 projects), 4 failed.** All 4 are desktop-firefox timeouts (D-04/404, D-04/500, D-05/429, D-05/500); the machine's load average was about 135 from concurrent runs. Re-run alone with `--project=desktop-firefox --workers=1 -g …`: **4 passed**. | `evidence/drive-final-run.txt` |
| Existing specs | see §4 | 114 + 24 passed | `evidence/drive-existing-regressions.txt` |
| Unit | `node --test tests/unit/drive-retry.test.mjs tests/unit/signin.test.mjs tests/unit/logic.test.mjs`; `node --test tests/unit/v2-analytics.test.mjs` | 63/63; 29/29 | `evidence/drive-unit-rerun.txt` |

## 6. Observations (not counted as defects)

- **OBS-DRIVE-1: Save is check-then-write with no atomic step.** A save from another device that lands between the version check and the PATCH is overwritten without a question (test `:267`). This is documented as "remaining by design" (Drive v3 has no compare-and-swap). The risk is real for two devices saving within about a second.
- **OBS-DRIVE-2: account check can be bypassed by an `about` failure.** If `drive/v3/about` fails at renewal, the token for another account is adopted with a "Reconnected" toast (D-03). Nothing was written in the fake. However, in real Drive, creating a plan file in a folder shared with that account could succeed. **NOT VERIFIED.** This is a documented trade-off ("no lock-out") in the P1 report.
- **OBS-DRIVE-3: edits made during the version check are included in that save.** An edit made after tapping Save but before the payload is built (while the version check runs) goes into that save. A Discard afterwards does not cancel it; the first D-14 run wrote the discarded value 300 to Drive (`evidence/drive-d14-first-run-observation.txt`). The window is short (one metadata round trip), and the user started the save before editing.
- **OBS-DRIVE-4: master.json is renamed back on every sync.** Every master or month upload sends the file name, so a user-renamed `master.json` is renamed back on the next sync (`script.js:661-666`). Inspection only.
- Restore replaces the open file's unknown top-level keys with the backup's own keys. This is intended and tested (RST-04).

## 7. NOT VERIFIED

- Real Google OAuth: account picker, `login_hint`, token lifetime, revocation and 401 bodies. Only the fake Google Identity Services and fake Drive were tested.
- Real Drive: list ordering, `trashed`, parent-folder write permission for another account, `headRevisionId`/`md5Checksum` semantics on real JSON uploads, and quota/rate-limit bodies.
- Real two-device timing. Concurrency was simulated with the fake's hold/beforeUpdate hooks and two tabs in one browser context.
- Behaviour on real mobile networks (captive portals, partial responses). Only `route.abort('internetdisconnected')` was simulated.
- Renamed master.json (inspection only, OBS-DRIVE-4) and duplicate plan files (inspection only).
