# Adversarial verification: Google Drive Integration & Data Integrity Council (CERT-DRIVE)

Verifier: independent adversarial verifier, port 5351. Audited commit e2a2bd5. No repo file was changed apart from this one.
All runs used the fake Google/Drive (tests/e2e/fake-google.mjs). Real Google OAuth and Drive behaviour is NOT VERIFIED.
Raw logs are scratch files under /tmp and are quoted below. The only file I was allowed to create is this one.

## 1. Re-run of the council's spec

Command: `BROWSERS=all PORT=5351 npx playwright test tests/e2e/cert-drive.spec.mjs --workers=3 --output=/tmp/pw-verify-DRIVE --reporter=line` (log: /tmp/verify-drive-run.txt)

```
  3 failed
    [desktop-firefox] › cert-drive.spec.mjs:34:1 › D-01 ...   (Test timeout 30000ms; #sessionBar never shown)
    [desktop-firefox] › cert-drive.spec.mjs:57:1 › D-02 ...   (timeout in app.waitLoaded, #fileStatus not linked)
    [desktop-firefox] › cert-drive.spec.mjs:68:6 › CERT-DRIVE-1 ... (timeout in app.waitLoaded: timedOut is not the expected "failed")
  232 passed (7.8m)
```
- Load average at the start was about 49 to 93.
- All 3 failures were the first three desktop-firefox tests, and each hit a startup or load timeout.
- Re-running them alone (`--project=desktop-firefox --workers=1 -g "D-01 |D-02 |CERT-DRIVE-1 "`, log /tmp/verify-drive-ff-rerun.txt) gave `3 passed (44.0s)`.

**How this compares with the council's claim** (231 passed / 4 failed, all Firefox timeouts that passed on re-run): the numbers differ (232/3 here), but the pattern is the same. Every failure was a Firefox timeout under load, and every one passed when re-run. The total of 235 = 47 x 5 matches. Desktop-firefox stability under full load is therefore not certified. This is a harness or flakiness issue, not an app defect.

## 2. Findings: does each test fail for the stated reason?

I copied the spec to /tmp/drive-verify/certdrive-unfailed.spec.mjs and changed `test.fail(` to `test(` so the real assertion errors would show. Log: /tmp/verify-drive-scratch.txt. Each one failed at its intended assertion:

| Id | Actual failure (desktop-chromium) | Code read | Verdict |
|---|---|---|---|
| CERT-DRIVE-1 | `#sessionBar` expected visible, received hidden (spec :76) | script.js:571-580 `driveFetch` returns a 401 as final. `driveGetFileMeta` :640 throws `Metadata fetch failed: 401`. Nothing in script.js handles a 401. `showSessionExpired` is only reached through `tokenExpiresAt` (:484-494) or GIS errors (:439). | Confirmed. **Downgraded P2 to P3**: (a) the trigger is rare: a token revoked or invalidated before its about-55-minute local expiry (manual revoke, password change); (b) no data is lost: edits are kept (D-02), and the user can download a JSON backup or wait for the session timer (:454), which then offers Continue; (c) Sign out asks for confirmation before it discards edits (:530-534). It is a usability dead end with workarounds, not partial loss of core functionality. |
| CERT-DRIVE-2 (a, b) | 2a: body lacks /more than one\|duplicate/; 2b: `files===1 \|\| warned` is false | script.js:717-724 uses `files[0]` with no `orderBy` and no check of `files.length`. Same pattern at :753-760 (previous month) and :2713 (plan). Also, history at :3010-3016 picks the first of each name through `driveListAll`. | Confirmed, **P2 kept**. The rows in the other copy silently disappear from totals. It needs a concurrent create on two devices, or a manual copy. Drive allows files with the same name, so this is real. |
| CERT-DRIVE-3 | variable length expected 0, received 1: the carried row `_carriedFromId:"n1"` came back | script.js:848-865 `uploadCurrentMonth()` throws, and the outer catch (:862) only shows a toast. `pendingCarrySource` is unset and `hasChanges` stays false, so the later user Save (:1009) never marks February Migrated. | Confirmed, **P2 kept**. A row the user deleted comes back and is auto-saved. It needs a failed auto-save first. The same thing happens when `uploadCarrySource` returns false or throws after a user save (:1010-1015; source "changed elsewhere"). The council mentioned that in its root cause. |
| CERT-DRIVE-4 | expected length 1, received 2: two rows with different `_carriedFromId nextmonth_<ts>_<rand>` | script.js:805 gives a random `_id` in memory only. It survives only if the source write succeeds. | Confirmed, **P3 kept**. It needs a hand-edited or legacy staged row with no `_id` and a failed source write. The duplicated ₹450 is visible to the user. |
| CERT-DRIVE-5 | March variable is `["Late bill"]`; "School fee" is missing but marked Migrated in February | script.js:803 sets `status='Migrated'` before the duplicate check at :808, and that check matches the row pushed earlier in the same loop. | Confirmed, **P3 kept**. It is real silent loss, but needs hand-copied duplicate `_id`s. I found no app feature that copies `_id` (no `...row` copy apart from normalisation at :961). |

## 3. Spot-checks of the council's "verified" claims

1. **D-11 (BUG-019)** spec:251 is a strong test. `beforeUpdate` makes a real edit while the PATCH is in flight. The test checks that Drive has the pre-edit value '250', that memory has '300' with hasChanges=true, and that the next Save writes '300'. The expected values are literals.
2. **D-06/\*** spec:136 is strong. It checks exactly one `failed-upload` log entry, that Drive is unchanged, that the sync bar shows, and that the second save gives exactly 1 update. It matches script.js:661-672, where the upload uses plain `fetch` and is never retried.
3. **D-04/\*** spec:105 is strong. The attempt counts (4 for 429/500/503, 1 otherwise) match `DRIVE_RETRIES=3` and `isTransientDriveError`. The 403 case counts 1 only because the fake's 403 body has no rateLimitExceeded reason. A real Drive 403 rate-limit is NOT VERIFIED.
4. **D-19** spec:472 is strong. The expected rows are literal objects, not computed by the app.
5. **D-12** spec:279 is strong. It uses two real pages on one fake Drive, the stale tab is asked, and "No" keeps B's '900'.
6. **D-14** spec:316 is **WEAK in its second half**. After the reload it accepts either '100' or '250' in memory. The "next Save cannot silently replace" step passes whether or not the conflict dialog appears (`if (asked) ...`), and the final '400' is reached either way. It only proves that the discarded '300' is never written.
7. **D-03** spec:79: the claim that nothing is written in the other account rests entirely on the fake's ownership model (`visible = f.owner === account`). Real Drive permissions for a second account (for example a shared folder) are NOT VERIFIED. The council lists this as OBS-DRIVE-2.
8. **D-16** spec:402: `toContainText('50,000')` is a substring match on all of #content and could match a larger number (e.g. 150,000). It is weak but adequate here. The field-preservation assertions compare literals and are strong.

The expected values in all the tests I spot-checked are literals or hand-computed (for example lending balance 1000 - 250 = 750). None of them call the function under test to get the expected value.

## 4. Gap probing

- **G1 (refuted):** can an edit made while the carry-over auto-save is checking the month version be uploaded without the user pressing Save? I held the second metadata GET with a page.route gate, then edited (scratch /tmp/drive-verify/gap.spec.mjs). Result: no auto-save happened (variable length stayed 0). script.js:841 re-checks `hasChanges` after the rows are pushed and takes the deferred path. **Not a defect.**
- **Previous-month source "changed elsewhere" after a carry, followed by deleting the carried row:** the same resurrection as CERT-DRIVE-3 (script.js:1018-1021 returns false and the next load re-carries). Found by inspection only. The council already named this path in CERT-DRIVE-3's root cause, so it is not a new finding.
- **Duplicate-file selection is inconsistent across views:** load (`files[0]`, :724), previous month (:757) and history (first per name, :3016) can each pick a different copy when duplicates exist, so the trend chart can disagree with the open month. Inspection only, P3. It shares the root cause with CERT-DRIVE-2.
- I found no missed P0 or P1 in the Drive and integrity scope in the time available. Writes are not retried, a failed load unlinks the file (:933-935), Discard unlinks before reloading (:2487-2489), and Restore checks seq and fileId (:1360).

## NOT VERIFIED
- Real Google OAuth and Drive: list ordering, real 401 and 403 bodies, permissions for other accounts, headRevisionId semantics.
- Desktop-firefox stability under full parallel load.
- The council's existing-regression and unit counts (114+24 e2e, 63+29 unit): I only checked that their evidence files contain those numbers (drive-existing-regressions.txt shows `114 passed` and `24 passed`). I did not re-run them.
