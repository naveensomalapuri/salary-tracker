# Independent certification audit of fix commits `fa7b408`, `88b4101`, `1ab51bd`

| | |
|---|---|
| Baseline | `e2a2bd5` |
| Branch / HEAD | `audit/certification-2026-12-29` @ `1ab51bd` |
| Auditor | independent; did not write any fix or test |
| Scope | `git diff e2a2bd5..HEAD -- script.js styles.css index.html tests/support/mutate.py`; test diffs `4131e27..HEAD -- tests/` |
| Not done (by instruction) | No Playwright / browser runs, so every E2E-only claim below comes from reading the code |

## Decision: **APPROVE WITH CONDITIONS**

I found no P0 or P1 defects. The 29 "FIXED" items do fix their stated root causes in the main path. The fixes do add several new P3 defects (A-1, A-2, A-4, A-6, A-7), and several fixes are incomplete (A-3, A-5, A-8). The mutation-testing claim in the register is overstated (B-1, B-2). Plain APPROVE is therefore not justified.

### Conditions
1. The full post-fix regression that is running now must be green on all projects. Every evidence file under `evidence/` was produced on `e2a2bd5`; for example, `ux-final-run.txt` says "Commit under test: e2a2bd5". No post-fix run is committed.
2. Run `MUT_ONLY=CERT- python3 tests/support/mutate.py` and commit the output. I expect `CERT-DRIVE-3 received` to survive (B-2). Add a test for that path, or record it as a surviving mutant.
3. Fix **A-1**: the session bar cannot be reached while a dialog is open. Either move `#sessionBar` out of `#app`, or close/lower the dialog when the bar is shown. Alternatively, accept A-1 explicitly as a known limitation.
4. Correct the register: (a) "for every fix there is also a mutant" is false (B-1); (b) CERT-ARCH-5 does not exclude failures caused by load (B-3); (c) the "open check in submitAddRow" for CERT-FUNC-03 was already in `e2a2bd5` (B-6); (d) list A-2 to A-5 as known residuals, or fix them.

### Checks run (all node only)
- `npm run -s lint`: ok.
- `npm run -s test:unit`: 347 tests, 344 pass, 0 fail, 3 todo (DEFECT-01).
- Mutant patterns: all 59 in `mutate.py` match `script.js` exactly once.
- Unit-only mutant run. Each mutant was applied to a temp copy, and `node --test tests/unit` was run on it. The real files were not touched.

| Mutant | unit fails | Notes |
|---|---|---|
| CERT-FIN-1, FIN-4, REC-2, FIN-3 | 1 each | killed by unit |
| CERT-SEC-1 | 2 | killed by unit |
| CERT-ARCH-1, SEC-2, DRIVE-1, DRIVE-3 received, FUNC-01, FUNC-02 | 0 | E2E only, not verifiable here |
| auditor: FIN-2 float, FIN-1 category 25 % float, REC-1 label, SEC-1 resolve maps | 1 each | the fixes are tested, but there is no mutant in `mutate.py` |
| auditor: DRIVE-4 random id, DRIVE-5 no suffix, DRIVE-3 catch-path dirty, FIN-3 load toast | 0 | E2E only; no mutant in `mutate.py` |

- Probes with `loadApp()`. The scripts are in `/tmp/ia/p1.mjs`, `p2.mjs`, `p3.mjs`; the results are quoted below.

---

## A. Defects in or caused by the fixes

### A-1 (P3, regression from CERT-UX-10 combined with CERT-DRIVE-1): with a dialog open, the reconnect bar can't be used or heard
- `index.html:82`: `#sessionBar` (role=alert, "Continue") is inside `#app` (lines 44–103).
- `script.js:3818` `syncModalInert`: `#app` is made `inert` while any dialog is open.
- `script.js:578`: a 401 now calls `showSessionExpired()`, which un-hides the bar and calls `btn.focus()`.
- Scenario: the token is revoked. The user is in Settings → Edit Master JSON → Save, or in the Accounts/Budget/Goal editor → Save. The Drive read returns 401, the bar appears behind the dialog, and:
  - focus() is ignored;
  - the alert is not announced, because inert content is outside the accessibility tree;
  - "Continue" cannot be clicked.
- The user only gets a generic error toast. To reconnect, they must close the dialog, which loses the unsaved draft in the plan editors, because the form is rebuilt when it reopens.
- Before the fix, `#app` was never inert, so the bar could be reached.

### A-2 (P3, regression from CERT-DRIVE-3): re-staging a carried row is now silently ignored
- `script.js:840`: `if (received.has(src._id) || …) return;`. The row's `src.status = 'Migrated'` has already been set on line 830.
- Scenario: a row from February was carried into March, and the user deleted it in March by mistake. They open February → Next Month and set the row back to "Staged" so it is carried again. On the next load of March, `_carriedSourceIds` contains its id, so:
  - the row is skipped;
  - February is written back with the row as "Migrated" again;
  - no toast is shown, because `migrated === 0`.
- At `e2a2bd5` the row was carried again.
- This is the intended trade-off of the fix, but it is silent. At minimum, show "N entries were already carried earlier and were not added again".

### A-3 (P3, incomplete CERT-DRIVE-5): a duplicate-id suffix can collide with an existing id, and the staged row is then dropped
- `script.js:835-837`: carry-over adds `_2`, `_3`, … without checking ids that already exist. `monthDataFrom` does check them (`taken`), so the two give different ids for the same input.
- Probe `/tmp/ia/p1.mjs`, February staged `[A "one", A_2 "two", A "three"]`:
  ```
  P1 carried sources: [ 'one', 'two' ]
  P1 prev file after: [ 'A:one:Migrated', 'A_2:two:Migrated', 'A_2:three:Migrated' ]
  ```
- "three" (₹300) is marked Migrated and never reaches March. This is the same loss as CERT-DRIVE-5. The fix also writes a **new duplicate id** (`A_2`) into February.
- How it happens: a hand-copied row `[A, A]` is loaded once in the app; `monthDataFrom` saves it as `[A, A_2]`; then `A` is hand-copied once more.
- Fix: share one id-uniquifier between `monthDataFrom` and carry-over, seeded with all ids in the staged list.

### A-4 (P3, CERT-DRIVE-4 design): the "stable" id depends on the row's position among the staged rows
- `script.js:833`: `stableRowHash([si, …])`, where `si` is the row's index among the staged rows.
- Scenario: two staged rows have no `_id`. The first carry-over cannot mark February. The user deletes carried row "y" in March and saves. Then another staged row in February is removed, so "y" moves to a different index and gets a new hash. "y" is carried again.
- Probe `/tmp/ia/p1.mjs` P2: `after re-run (y deleted by user): [ 'x', 'y' ]`.
- This needs hand-edited rows with no `_id` plus a failed source mark. Including the index is needed to tell identical rows apart, but it makes the id depend on order. Document this as a residual.

### A-5 (P3, incomplete CERT-SEC-2): dialog contents built from session data stay in the DOM after sign-out
- `script.js:3800` `clearSessionDom`: it clears `#content`, input and textarea *values*, and the master editor. It does not clear the markup that dialogs build with `innerHTML`:
  - `#restoreBody`: backup file name, income, expenses and net totals (`script.js:1349`);
  - `#accountsForm`: account names and "₹X paid" per Payment Mode (`:3476`);
  - `#budgetForm`: `value="…"` *attributes* holding limits and category names (`:3588`). Setting `.value=''` does not remove the attribute, so `document.body.innerHTML` still serialises the values;
  - `#goalForm` (`:3641`) and `#confirmModalBody` (row names, e.g. "Delete <strong>Payee</strong>?").
- `restoreCandidate` (the whole backup object) is also kept in memory.
- The test (`cert-security.spec.mjs:328`) passes because it only opens the master editor.
- Fix: also empty `restoreBody`, `accountsForm`, `budgetForm`, `goalForm`, `addRowForm` and `confirmModalBody`, and set `restoreCandidate = null`.

### A-6 (P3, CERT-UX-6): focus is not returned when a dialog is opened again, contrary to the code comment
- `script.js:3831`: `modalStack.push({ id, opener: at >= 0 ? null : document.activeElement })`. The comment says "re-opened: move it to the front, **keep its opener**", but the code drops the opener.
- Fix: `opener: at >= 0 ? removed.opener : …`.

### A-7 (P3, CERT-UX-6): after Add Entry → "Also add to Master?", focus ends on `<body>`
- `submitAddRow` → `closeModal('addRowModal')` puts focus back on "+ Add Entry". Then `switchTab(key)` re-renders `#content`, so that button no longer exists.
- `showConfirmModal` records `document.body` as the opener. On close, `script.js:3851` refuses `body`, and the stack is empty, so focus stays on `<body>`.
- Keyboard users start again from the top of the page after each added row.

### A-8 (P3, incomplete CERT-DRIVE-2): copy choice and warning
- (a) `script.js:742`, the race path where both devices create the month: the warning says "Showing the most recently changed one". In fact the app shows the file *it just created*, which may not be the newest. The next load may switch to the other copy.
- (b) `loadPreviousMonth` (`:770`) silently uses the newest copy of the previous month. Staged rows in the other copy are never carried, and there is no warning.
- (c) Similar unfixed path: the plan file. `loadPlan` (`:2818`) still uses `files[0]` from an unsorted `driveList`, with no warning. Budgets, accounts and goals could come from either copy when there are duplicates.

### A-9 (P3, CERT-DRIVE-1 side effect): a background read now opens the bar and moves focus
- `script.js:578` applies to every `driveFetch`, including `checkRemoteChange` and `loadHistory`. The comment on `checkRemoteChange` says "a background check never interrupts the user".
- A 401 there now shows the bar and moves focus to "Continue" while the user may be editing a cell. Nothing is lost, because the blur commits the edit, but it does interrupt.
- Writes use raw `fetch` (`:670`, `:685`), so a 401 on a write does not show the bar by itself. In practice every write is preceded by a `driveFetch` metadata read, so this is only defence in depth.

### A-10 (P3, CERT-FIN-3): large negative amounts are not flagged
- `script.js:1007` only checks `toPaise(v) > MAX`.
- `isMoneyText('-2000000000000')` is true, but `oversizedAmountRows` returns 0 for it (probe p2). The precision risk is the same in both directions. Use `Math.abs`.

### A-11 (info, CERT-ARCH-2): `rowIndexMemo` is not updated by changes made in the same synchronous pass
- Probe p2: after `rowById('variable')`, a `push` into the same array is not seen (`stale memo sees pushed row? false`). A deleted row stays in the map until the next microtask.
- I found no reachable path: every mutation followed by a filter goes through an `await` or a `setTimeout`, and both clear the memo first.
- The memo is safe today but fragile. Consider clearing `rowIndexMemo` in `markDirty`.
- `accountOptsMemo` is correctly reset in `finally` (`renderSheet`), and nothing renders it re-entrantly.

### Checked and found sound
- CERT-FIN-1/2: `changeAtLeast` and `rateDiffAtLeast` use integer paise and BigInt, and `moneyRatio` always gives integers, so `BigInt` cannot throw.
- Remaining threshold comparisons:
  - `budgetState` and the 3-month average (`:3219`) already compare integers;
  - `usedPct > 100` (`:1764`) is a float but exact at the boundary (x/x·100 = 100).
- CERT-SEC-1: both `accountMonthSummary` and `resolveMonthSummary` maps and the `names` map in `accountTrendHtml` use a null prototype. Category grouping (`groups`), `prevCat` and `accountTotals` use `Map`. I found no other plain-object map keyed by user text.
- CERT-ARCH-1: every path that writes `#content` goes through `switchTab` / `renderSheet`, or through `clearSessionDom`, which releases tables. `markDirty` re-renders only the dashboard, which has no DataTables.
- CERT-FUNC-01: `monthDataFrom` labels ids the same way every time for valid ids, so `restoreDiff` matches when both sides go through it. Ids that are not valid tokens get `Date.now()` ids, so the same file can show "+1 / −1". That behaviour already existed at baseline.
- Backward compatibility of `_carriedSourceIds`:
  - month files without it read as an empty set and fall back to `_carriedFromId`;
  - `extrasOf` keeps it, and older app versions write it back unchanged;
  - `applyRestore` replaces it with the backup's value, which matches restore semantics.
- `e.detail > 1` guards: Enter, Space and `el.click()` give `detail = 0`, so keyboard and AT activation still works.
- The backdrop guard only affects pointer input.
- `submitAddRow` has no native `<form>`, so the new `required` attributes do not trigger browser validation. No CSS rule uses `:invalid`.
- Nested dialogs: when a confirm opens over a dialog, the dialog behind becomes inert. On close, the dialog behind is un-inerted before focus goes back to its control.
- Escape picks the last `.modal-overlay.open` in DOM order rather than `modalStack`'s top. Today every stacked pair (settings→master/restore, any→confirm) is in increasing DOM order, so this works, but it is fragile.
- `clearSessionDom` → the settings fields are cleared, but `openSettingsModal` refills them from the variables, and `saveSettings` ignores blank fields. No settings are lost.
- A failed carry-over auto-save (catch path, `:905`) correctly marks the month unsaved and sets `pendingCarrySource`. Every source write is still version-checked (`uploadCarrySource`), so nothing is written blind.
  - When the source "was changed elsewhere", the retry after the next Save fails again and shows the "not marked Migrated" info toast a second time. That is noise only.

---

## B. Test and evidence integrity

### B-1 (P3): 11 mutants cover 29 fixes
- The register says "For every fix there is also a mutant". `mutate.py` adds 11.
- No mutant exists for: DRIVE-2, DRIVE-4, DRIVE-5, the DRIVE-3 catch path, UX-4/5/6/7/10 (focus trap, inert, focus return, names), ARCH-2, ARCH-3, FIN-2, the FIN-1 category branch, REC-1, FUNC-03, FUNC-04, or UX-1/2/3/8/9. The mutator only changes `script.js`, so CSS/HTML fixes cannot be mutated at all.
- None of the 11 CERT mutants has recorded run output. `arch-mutation.txt` is the 48-mutant run on `e2a2bd5`.

### B-2 (P3): the `CERT-DRIVE-3 received` mutant probably survives
- In `cert-drive.spec.mjs:361`, the user saves after deleting the row. Because the catch path now sets `pendingCarrySource`, that save marks February as Migrated. After reload there is nothing to carry, whether or not `received` exists.
- D-15 and CERT-DRIVE-4 keep the carried row, so `_carriedFromId` alone prevents the duplicate.
- Unit tests: 0 failures with the mutant.
- So the `_carriedSourceIds` mechanism, which the register gives as the fix, has no test that fails without it. Its effect only shows when February can never be marked, for example because it was changed elsewhere.
- I checked that it works with probe `/tmp/ia/p3.mjs`: `after reload (row deleted by user): 0`.
- Needed test: auto-save succeeds, February's version moves on, the user deletes the carried row and saves, reload → the row stays deleted.

### B-3 (P3): CERT-ARCH-5 is only partly fixed
- `mutate.py:112` counts `stats.unexpected`. This correctly stops counting expected failures, and `--retries=0` removes "flaky".
- A timeout caused by load is still `unexpected`, so it still counts as a kill. The register's claim that "a failure caused by load would count as a kill" was fixed is overstated.
- A non-JSON prefix that contains `{` also makes the run ERROR. That is the safe direction.

### B-4 (P3): the click step of CERT-UX-10 proves nothing
- `cert-ux.spec.mjs:586`: `.click({ force: true }).catch(() => {})` on a tab behind the dialog. The overlay covers the page, so a forced click lands on the overlay whether or not `inert` is set. If anything, it dismisses the dialog.
- The `focus()` part of the test does test `inert`.

### B-5 (P3): D-01 no longer clicks the Continue button
- `cert-drive.spec.mjs:52` calls `reconnectGoogle()` through `evaluate` instead of clicking "Continue". The new `signedInEmail` assertion makes the check stronger. The Continue button itself is still clicked in CERT-DRIVE-1.

### B-6 (info): the open check for CERT-FUNC-03 was already there
- The `addRowModal` open check in `submitAddRow` (`script.js:2624`) is already present in `e2a2bd5` (line 2524). The commits did not add it, so the register's "plus an open check" is inaccurate.

### Test diffs: no other weakening found
- Every other change turns `test.fail` / `todo` into a normal test, with the assertion bodies unchanged.
- In CERT-DRIVE-3, the `hasChanges false → true` change reverses an assertion that encoded the bug. The new poll on Drive's update log makes the test stronger.
- In CERT-FUNC-01, the selector moved from id to position; the assertions are unchanged.
- The body of T-11 is unchanged. Its `/limit/` regex is loose but cannot match the restore preview unless the warning is present.
