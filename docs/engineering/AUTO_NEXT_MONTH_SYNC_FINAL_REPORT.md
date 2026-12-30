# Automatic Next Month Sync: certification report

| | |
|---|---|
| **Date** | 2026-12-30 |
| **Branch** | `feature/auto-next-month-sync`, based on `main` `c6afc1e` (the deployed version) |
| **Commit tested** | `6c103a3` (application code), in PR #14. The commit that updates this report changes documentation only. |
| **Status** | Implemented. Not pushed, merged or deployed. |

## Requirement

Saving month M that has `Staged` Next Month entries updates month M+1's Drive file automatically, **without opening M+1**:
- existing M+1 records stay unchanged;
- each entry is added exactly once;
- this also works for December → January.

## Results by release gate

All Drive behaviour below was tested against a **simulated Google Drive** only. **Real Google Drive is NOT VERIFIED.**

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | Existing next-month file updates when this month is saved | **PASS** | SYNC-01 and SYNC-U5. 13 of the 14 SYNC browser tests fail on `main`, including SYNC-01. SYNC-14 ("no other month changed") passes on both, as it should. |
| 2 | Existing next-month records remain intact | **PASS** | SYNC-01, SYNC-U5, SYNC-U4 (property test, 300 runs), SYNC-U9 |
| 3 | Repeated saves create no duplicates | **PASS** | SYNC-03, SYNC-04, SYNC-08, SYNC-10, SYNC-U2, SYNC-U4, SYNC-U9 |
| 4 | Partial failures are recoverable | **PASS** | Failure-recovery doc F1–F13. SYNC-U9: 400 random fault sequences, including "applied but response lost". |
| 5 | No silent data loss found | **PASS, with documented Drive limits** | Two independent reviews. The second found a P1: a synced entry was lost when a stale tab answered "replace" while a sync landed. It is now fixed and tested (SYNC-17). Re-review: "can existing or synced January records be silently lost in a scenario the code controls? **No**". The only exception is the Drive v3 race (§ Remaining risks). |
| 6 | Account assignments stay correct | **PASS** | SYNC-05 (Electricity ₹3,000 on SBI), SYNC-U1, CERT-REC-E1 (April row keeps SBI) |
| 7 | Financial reconciliation passes | **PASS** | SYNC-05 dashboards. CERT-REC-E1 March account oracle and the full reconciliation suites pass. Next Month is never counted in M, and the row counts once in M+1 as `Pending`. |
| 8 | No open P0 or P1 defects | **PASS** | Both reviews: every P1 and P2 is fixed, or is a documented residual risk |
| 9 | Full regression passes | **PASS** (see the note) | Below |
| 10 | Independent review approves | **APPROVE WITH CONDITIONS**, conditions met | Below |

## Behaviour

| Situation | What happens |
|---|---|
| **Existing target month** | Read, merge by entry id, version-checked write, read back, then the source is marked `Migrated`. The success message is "December saved. 3 Next Month entries synced to January." |
| **Missing target month** | Created from `master.json` with the entries already in it, in one request. An unclear create is never repeated: the app lists again, up to 3 times. |
| **Duplicate prevention** | Stable entry ids. The target's received-ids list (`_carriedSourceIds`) is checked, and so are the carried rows' `_carriedFromId`. Same-looking entries with different ids are both kept. |
| **Other tab or device** | The target is re-read and merged if it changed before our write. After 3 changes in a row, the sync reports a conflict and writes nothing. A stale tab's "replace" Save keeps entries synced meanwhile. Two devices syncing the same entries add each entry once. |
| **Partial failure** | Entries stay `Staged` on Drive, which is the durable intent. The app says so clearly and offers **Sync now**. The next Save, Sync now, or opening the next month completes it without adding anything twice. |

## Tests

### Unit and financial tests (`node --test`)

**375 tests: 372 pass, 0 fail, 3 todo.** The todos are the known DEFECT-01 (1-paisa rounding above ₹70 lakh crore). 22 of the tests are new sync tests:
- SYNC-U9 runs 400 property-based failure sequences;
- SYNC-U4 runs 300 merge-property runs.

Lint passes.

### Browser tests

Chromium, Firefox and WebKit, each on desktop and mobile (Pixel 7, iPhone 13), against the fake Drive.

| Commit | Run | Result |
|---|---|---|
| **`6c103a3` (final)** | Full suite, 3 workers, 1,490 tests | **1,407 passed, 82 skipped by design, 0 genuine failures.** One entry is reported as "failed": CERT-FUNC-05, a `test.fail` marker for the known slowness of a 5,000-row section. It reports "expected to fail, but passed" because the idle machine was faster than its 10 s threshold. |
| `39be5aa` (first push) | Full suite, 3 workers, 1,480 tests | 1,397 passed, 82 skipped, the same single CERT-FUNC-05 marker |
| `5235473` | Full suite, 3 workers | 1,397 passed, 82 skipped, the same single marker |
| `5235473` | WebKit sync and delete-master suites ×3, 2 workers | 162 of 162 passed. Earlier WebKit failures at 5 workers were timeouts under load (load average about 26) and passed on rerun. |

### CERT-FUNC-05 (the 5,000-row performance test)

**No regression.** Measured alone on desktop Chromium:

| Version | Open the section | Delete a row |
|---|---|---|
| `main` (`c6afc1e`), two runs | 7,337 ms / 7,079 ms | 7,629 ms / 7,687 ms |
| PR (`39be5aa`), two runs | 7,037 ms / 7,066 ms | 7,684 ms / 7,665 ms |
| `main`, third run | 7,463 ms | 7,839 ms (also "expected to fail, but passed") |

The marker asserts the known defect, more than 10 s on a loaded machine. It is unchanged, because it isn't part of this feature. The known limitation (sections with 1,000+ rows are slow) is unaffected, since this change doesn't touch table rendering.

### Tests that fail on old code and pass now

- 13 of the 14 original SYNC browser tests fail on `main`, including SYNC-01, the primary requirement.
- SYNC-15 fails on `d9cc101`.
- SYNC-17 and SYNC-18 fail on `39be5aa`.

### Existing tests changed (stricter, not weaker)

- **`v2-formula-audit` F-26.** The dashboard wording changed from "move to January when you open it" to "2 Staged entries go to January 2027 automatically when you save this month". The check now also checks the year.
- **`cert-reconciliation` CERT-REC-E1.** After Save, the stored March row is now expected to be `Migrated`, because it was synced. The test also checks that April received it once, with amount 700, account SBI, status Pending, month April. March's account oracle is unchanged.

## Independent review

### Review 1: first reviewer, two passes

**Result: APPROVE WITH CONDITIONS.** All conditions are met.

Fixed after this review:
- **P1:** a row edited during its sync became Migrated silently. The user is now warned.
- **P2:** January opened during a sync showed stale data.
- **P2:** an older-format file could bring back a deleted carried row.
- **P2:** a same-tab save could race the sync.

Partly fixed and documented as a residual risk:
- **P2:** a duplicate create after a lost response.

### Review 2: fresh reviewer on PR #14, focused on concurrent writes, stale tabs and duplicate files

**First pass: DO NOT MERGE.**
- **P1:** a sync landing while a stale tab's "File changed on Drive" question was open was lost by answering Yes.
- **P2:** if the protection couldn't read Drive, it was skipped silently.
- **P2:** a month switch during that read could put a row into the wrong month.
- **P2:** a row edited on another device after its values were synced was marked Migrated silently.
- **Docs:** some statements overclaimed.

**Re-review at `b051a6a`: MERGE WITH NOTES.**
- All findings: FIXED.
- No infinite loop: each round needs the user's Yes.
- No deadlock.
- January records can't be silently lost in any scenario the code controls.

**New P3: a damaged Drive copy blocked Save.** Fixed in `6c103a3`: the damaged copy can be replaced, with a note about *Manage versions* (SYNC-U22).

## Remaining risks

These are Drive limitations; details are in the design doc, §8.

1. **No conditional write on Drive v3.** Another device's save that lands in the short gap, about one network round trip, between the last version check and the write is overwritten. This is the same for every Save in the app. Drive keeps the earlier version. If such a save of M+1 lands after a sync's confirming read, a synced entry can be lost while M already shows it Migrated.
2. **Possible duplicate next-month file.** If a lost create response is followed by Drive not listing the new file within about 4.5 s, a duplicate can be created. The app warns about duplicates and uses the newest copy.
3. **Old cached copies of the app** on other devices don't protect synced entries on a "replace" Save until they are reloaded.
4. **Visible half-state.** Between the two file writes, M+1 can hold an entry while M still shows `Staged`. Retries heal this without duplicates.
5. **Edits during a sync.** A Staged row edited during its sync leaves M and M+1 with different values. The user is told which row.
6. **Waiting on hung requests.** Opening a month waits for a running sync, and Drive requests have no client-side timeout.
7. **Real Google Drive sign-in and Drive behaviour are NOT VERIFIED.** All tests use a simulated Drive.

## Assessment

- **Final assessment: CONDITIONAL PASS.**
  - Every release gate passes in simulation.
  - Concurrency safety is limited by Google Drive's missing conditional write, as documented. It can't be fully verified.
  - Real Google Drive is not verified.
- **Safe to merge: CONDITIONAL.** Yes for the code, once the owner accepts the documented residual Drive risks. After deployment, run the manual real-Drive procedure (`AUTO_NEXT_MONTH_SYNC_MANUAL_TEST.md`). It uses test months in a year with no files, never real months.
- **Deployment approval required: YES.**
