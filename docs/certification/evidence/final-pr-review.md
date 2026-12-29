# Final independent review — PR #11 (`audit/certification-2026-12-29`)

Reviewed: `git diff origin/main...HEAD` (base `e2a2bd5`, head `d832f72`; app code identical to `0c05b33`, verified `git diff 0c05b33 HEAD -- script.js index.html styles.css` is empty).
`fix/dropdown-order` (`ba4f0ee`) is NOT an ancestor of HEAD; the 8 PR commits are all certification commits.

Local checks run: `npm run -s lint` ok (44 handlers). `node --test tests/unit/**` -> 348 tests, 345 pass, 0 fail, 3 todo (DEFECT-01). Probes in `/tmp/final-review/probe-*.mjs`. No browser tests run (per instructions).

## Decision: MERGE WITH NOTES

No P0, P1 or P2 found. Three P3 items and some doc corrections.

## Findings

### F-1 (P3) Carry-over can still duplicate a row when the previous month is re-saved in the app between runs — ids from `monthDataFrom` differ from the ids `migrateFromPreviousMonth` derives
- `script.js:831`, `:840` (migration on the raw file: hash id for id-less rows; staged copy of a settled id gets `_1`)
- `script.js:1038-1051` (`monthDataFrom`: id-less rows get `nextmonth_<i>_<Date.now()>`; duplicates get `_2` in file order, whichever row comes second)
- Scenario: previous month hand-edited (staged row with no `_id`, or a staged row listed before a Migrated row that has the same `_id`). Carry-over runs, the current month saves, but marking the previous month Migrated fails (e.g. it was "changed elsewhere"). The user then opens the previous month in the app and saves it: the staged row gets a new id. On the next visit to the current month the row is not recognised (`_carriedFromId`/`_carriedSourceIds` hold the old id) and is carried again -> a duplicate Pending row.
- Probe `/tmp/final-review/probe-ids.mjs`: case A (staged `x` + Migrated `x`): run 1 carries `x_1`; re-saved file has `x:Staged, x_2:Migrated`; run 2 carries `x` -> 2 rows. Case B (no `_id`): `nextmonth_hr0vi58` then `nextmonth_0_<now>` -> 2 rows.
- Impact: a visible duplicate. Nothing is lost and the user can delete it. It needs a hand-edited file plus a failed source mark plus a save of the previous month. Case B already duplicated on every retry on `e2a2bd5`, so it is still better than the baseline. Case A is a narrow new path: the baseline kept `x` and recognised it.
- Suggested follow-up: give `nextmonth` rows the same ids in `monthDataFrom` as in migration (content hash for id-less rows; staged-vs-settled-aware suffix).

### F-2 (P3) The CERT-FIN-3 warning shown when a month loads is never visible
- `script.js:1019` shows the 12 s error toast inside `loadDataFromObject`. The same synchronous step then calls `showToast('Data loaded!')` (`script.js:995`, `loadJsonData`) or `showToast(name + ' created from master!')` (`:963`). There is one toast element, so the warning is replaced at once.
- Probe `/tmp/final-review/probe-toast.mjs`: the toast order is `error "1 row ... too large"` then `success "Data loaded!"`. The last toast, the one left on screen, is "Data loaded!".
- No test checks that this toast is visible: the unit loader records every toast. The restore-preview warning (`:1414`) does work.
- Related: in the same way, the duplicate-file warning (CERT-DRIVE-2) is replaced by any carry-over toast that follows it in `loadOrCreateMonth`, or by the previous-month duplicate warning.
- Impact: amounts above ₹1,00,000 crore only. No financial value changes. But `DEFECT_REGISTER.md` says the warning is shown, and that claim is not true in practice.

### F-3 (P3, docs) The certification docs are stale or inconsistent now that the branch is pushed
- `FINAL_CERTIFICATION_REPORT.md:9` and `:118`, and `DEFECT_REGISTER.md:6`, say the branch is "not pushed / local only". It is now pushed (PR #11).
- `FINAL_CERTIFICATION_REPORT.md:17` says "Six specialist councils" but lists seven.
- The register totals say "5 test or tooling issues (B-1 to B-5) ... All of them are fixed in `8c296db`". The report says 6 (B-1…B-6), and B-3 is only partly fixed (the register itself says so further down).
- `DEFECT_REGISTER.md` CERT-FIN-3 says the toast "shows when such a month loads" (see F-2).
- The report says "no third review of `0c05b33`". That is now outdated by this review.
- Counts are accurate as stated: unit tests 345/0/3 todo, matching my run. Browser tests 1,297 passed, 1 failed, 82 skipped at `0c05b33`, matching `evidence/final-regression-0c05b33.txt`. The CERT-DRIVE-3 race fix is test-only (`expect` changed to `expect.poll`) and the explanation fits the code: the row is pushed before the failing `uploadCurrentMonth` returns. Mutation 20/20 matches the evidence. The NOT VERIFIED statements for real Google OAuth and Drive are present and prominent.
- Caveat: no full browser regression is recorded at the pushed HEAD `d832f72`. It has the same app code; the change is one test line plus docs. The run in progress on this machine should be recorded as the evidence for the pushed commit.

## Checked and found sound (no finding)
- **401 in `driveFetch`:** a 401 is returned without retry and the reconnect bar is shown. Callers already treat non-ok responses as errors, unsaved edits are kept, and writes are still never retried. (Upload and create do not go through `driveFetch`, but Save checks the file metadata first, so a 401 is still caught there. Informational only.)
- **`newestFirst`:** RFC 3339 `modifiedTime` strings sort correctly as text, and `modifiedTime` is requested in both `driveList` and `driveListAll`. Month, previous month, history and plan all pick the same copy. No write goes to an unchosen copy.
- **Carry-over guards:**
  - `_carriedSourceIds` is updated only for rows actually added.
  - When the automatic save fails, the month is now marked unsaved and `pendingCarrySource` is kept.
  - A failure to mark the source never writes blind: it checks the version first.
  - The suffix loop skips ids that are already taken.
  - The hash is deterministic.
- **Backward compatibility:** `e2a2bd5` already keeps unknown top-level keys (`extrasOf`), so older tabs keep `_carriedSourceIds`. No existing key changed meaning.
- **`changeAtLeast` / `rateDiffAtLeast`:** these are equivalent to the old float rules, minus the float error. `paiseOf` gives integers, so `BigInt` cannot throw. Denominators are > 0 whenever a rate exists, and the float fallback is guarded by the null checks.
- **`budgetRows` "Uncategorized"** now matches the dashboard definition.
- **`accountResolver`:** current names are registered before earlier names. The null-prototype maps are only read through `in`, `Object.entries` and `Object.keys`.
- **`clearSessionDom`:**
  - Every assigned binding is declared with `let` (no TypeError on a `const`).
  - The Settings fields are filled again when the dialog opens.
  - No confirm can be pending at sign-out, because the page is inert while a dialog is open.
- **Modal stack:**
  - The dialogs are siblings of `#app`, so making the page inert never makes the dialog in front inert.
  - Escape still closes.
  - With no focusable control, Tab is not trapped.
  - The floating session bar (z-index 400) sits above the overlays (300) and is reachable by Tab.
  - No state was found that leaves no way out.
- **Tests:** the only file changed that already existed on `origin/main` is `tests/support/mutate.py`. Its changes make it stricter (JSON verdicts, `--retries=0`, timeouts counted as inconclusive). Its mutant patterns were updated to the new code. No assertion was weakened. Everything else is new `cert-*` files.
