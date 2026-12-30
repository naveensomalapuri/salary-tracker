# Automatic Next Month Sync: certification report

| | |
|---|---|
| **Date** | 2026-12-30 |
| **Branch** | `feature/auto-next-month-sync`, based on `main` `c6afc1e` (the deployed version) |
| **Commit tested** | `5235473`. The commit that adds this report changes documentation only. |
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
| 5 | No silent data loss found | **PASS, with documented Drive limits** | Independent review: P1 fixed, no open P0 or P1. Residual races are listed below. |
| 6 | Account assignments stay correct | **PASS** | SYNC-05 (Electricity ₹3,000 on SBI), SYNC-U1, CERT-REC-E1 (April row keeps SBI) |
| 7 | Financial reconciliation passes | **PASS** | SYNC-05 dashboards. CERT-REC-E1 March account oracle and the full reconciliation suites pass. Next Month is never counted in M, and the row counts once in M+1 as `Pending`. |
| 8 | No open P0 or P1 defects | **PASS** | Review of the final fixes: all P1 and P2 fixed or documented residual |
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

**371 tests: 368 pass, 0 fail, 3 todo.** The todos are the known DEFECT-01 (1-paisa rounding above ₹70 lakh crore). 18 of the tests are new sync tests:
- SYNC-U9 runs 400 property-based failure sequences;
- SYNC-U4 runs 300 merge-property runs.

Lint passes.

### Browser tests

Chromium, Firefox and WebKit, each on desktop and mobile (Pixel 7, iPhone 13), against the fake Drive.

| Commit | Run | Result |
|---|---|---|
| `5235473` (final) | Full suite, 3 workers, 1,480 tests | **1,397 passed, 82 skipped by design, 1 "failed"**. The one is CERT-FUNC-05, a `test.fail` marker for the known slowness of a 5,000-row section. It ran *faster* than its 10 s threshold on the idle machine, so Playwright reported "expected to fail, but passed". This is not caused by this change, which doesn't touch table rendering. |
| `5235473` | Sync, carry-over, Drive, reconciliation and accounts suites, all 5 setups, 5 workers | 791 passed, 7 failed, 2 skipped. The 7 failures were mobile-WebKit timeouts under machine load (load average about 26; 6 of the 7 were timeouts). |
| `5235473` | Those WebKit specs plus delete-master, ×3, 2 workers | **162 of 162 passed** |
| `a1f6a8a` | Full suite, 5 workers | 1,389 passed, 9 failed, 82 skipped. All 9 were WebKit delete-master timeouts under load; rerun on `5235473` they passed, 9 of 9. |
| `d9cc101` | Full suite (before the review fixes) | 1,388 passed, 0 failed, 82 skipped |
| `5235473` | SYNC-15 and SYNC-16 ×3, desktop and mobile Chromium | 12 of 12 passed. SYNC-15 fails on the pre-fix `d9cc101`. |

### Existing tests changed (stricter, not weaker)

- **`v2-formula-audit` F-26.** The dashboard wording changed from "move to January when you open it" to "2 Staged entries go to January 2027 automatically when you save this month". The check now also checks the year.
- **`cert-reconciliation` CERT-REC-E1.** After Save, the stored March row is now expected to be `Migrated`, because it was synced. The test also checks that April received it once, with amount 700, account SBI, status Pending, month April. March's account oracle is unchanged.

## Independent review

An adversarial auditor ran two passes with its own probe tests.

**First pass: APPROVE WITH CONDITIONS.**
- **P1.** A row edited during its sync was marked `Migrated` silently, while the next month had the old values.
- **P2.**
  - The next month opened during a sync showed stale data.
  - An older-format file could resurrect a deleted carried row.
  - A duplicate create was possible after a lost response with a slow list.
  - A same-tab save could race the sync.
- **P3:** five smaller issues.

**Second pass, at `a1f6a8a`: APPROVE WITH CONDITIONS.**
- P1 and every P2 except one: **FIXED**, with probe evidence.
- The duplicate-create P2: **PARTIAL**, now a documented residual risk.
- All P3s: FIXED.
- No deadlocks.
- One new P3: opening a month waits for a running sync. It is now made visible ("Finishing the Next Month sync first…") and documented.

**Conditions:**
- full regression passes: met;
- residual risks documented: met;
- the wait documented or bounded: documented and made visible.

## Remaining risks

These are Drive limitations; details are in the design doc, §8.

1. **No conditional write on Drive v3.** Another device's save that lands between the version check and the write is overwritten. This is the same for every Save in the app. Drive keeps the earlier version.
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
- **Safe to merge: CONDITIONAL.** Yes for the code, after the owner accepts the documented residual Drive risks and, ideally, after one manual check on the live app with real Drive. For example: create January, stage a ₹1 entry in December, Save, and open January in Drive.
- **Deployment approval required: YES.**
