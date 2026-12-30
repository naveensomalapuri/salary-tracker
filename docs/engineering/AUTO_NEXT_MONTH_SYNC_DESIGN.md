# Automatic Next Month Sync: design

Branch: `feature/auto-next-month-sync`. Base: `main` `c6afc1e`.

## 1. Requirement

When the user saves month M and it has Next Month rows with status `Staged`, those rows go into the Drive file of month M+1 **without the user opening M+1**.

- Existing M+1 records stay unchanged.
- Each entry arrives exactly once.
- M's rows become `Migrated` only once M+1 is confirmed to hold them.
- This also works from December to January, across the year change.

## 2. What existed before

The app already had a *pull* model, `migrateFromPreviousMonth`. Opening M+1 read M and copied M's `Staged` rows into M+1. It saved M+1 first and then marked M's rows `Migrated`, without duplicates:

- `_carriedFromId` is stored on each carried row.
- `_carriedSourceIds` is stored at the top of the month file.

Saving M never touched M+1. This change keeps the pull model unchanged, as a second way to recover, and adds a *push* on Save.

## 3. Constraints that drive the design

- **No transaction across two files.** Drive cannot update M and M+1 together.
- **No conditional write.** Drive v3 `files.update` documents no `If-Match` or ETag precondition, and the v3 File resource has no `etag` field. See `docs/research/V2_RESEARCH.md` §1.1 and `docs/research/TECHNICAL_AND_COMPLIANCE_RESEARCH.md`. The best available guard is read, then compare the content version (`headRevisionId`, then `md5Checksum`, then `modifiedTime`), then write. A write by someone else that lands between our compare and our write cannot be detected.
- **Creating a file is not idempotent.** Drive allows two files with the same name. A create whose response is lost may still have created the file.
- **Uploads and creates are made once** (`driveUploadJson`, `driveCreateJson`); they are never retried automatically. Reads (`driveFetch`) retry transient 429 and 5xx errors with backoff.

## 4. Protocol

`saveToGDrive` → `uploadCurrentMonth` → `runNextMonthSync(true)` → `syncNextMonthOnce`:

| Step | Action | Guard |
|---|---|---|
| 0 | **M is saved** (the existing Save, unchanged). | The `Staged` rows in M's saved file are the durable record of what still has to go to M+1. No new status is persisted. |
| 1 | **Read M from Drive**, version first and then content, and take its `Staged` rows. Ids come from `canonicalNextmonthIds`, the same ids the page uses. | Only entries saved on Drive are synced, never unsaved ones on screen. |
| 2a | **M+1 exists.** Read it, version first and then content. `mergeStagedInto` appends only the entries whose id is not already in `_carriedSourceIds` or in any row's `_carriedFromId`. Existing rows are never changed. | `writeIfUnchanged`: fetch M+1's version again and upload only if it equals the version read. If it changed, re-read and merge again, up to 3 times; after that, report a **conflict** and write nothing. |
| 2b | **M+1 has no file.** Download `master.json`, set `_month`/`_year`, merge the entries in, and create the file **in one request**. | If the create fails or the result is unclear, **list again** and never create again blindly. If the file now exists, continue with 2a, where dedupe by id stops a second copy. A create already in progress in this tab (`creatingFiles`) is waited for and reused. |
| 3 | **Confirm.** Read M+1 back and check that every synced id is present. | If any is missing, the sync is **pending** and M is not touched. |
| 4 | **Mark M.** `markSourceMigrated`: read M, set the confirmed rows to `Migrated`, and write with `writeIfUnchanged`, re-reading up to 3 times. | If this fails, M+1 already holds the entries, and the next attempt recognises them by id, adds nothing, and only marks M. |
| 5 | **Update the open tab.** `applySourceMigrated` flips the same rows on screen and adopts the new version of M. | This only happens if the version of M that we changed was exactly the version this tab had. Otherwise the tab's next Save asks as usual. |
| 6 | **Report the result.** | `done` means the full success message. `source` means the entries are in M+1 but M couldn't be marked. `pending` and `conflict` give a clear error that names the cause, and the **Sync now** action. |

## 5. States

Persisted statuses are unchanged: `Staged` and `Migrated`. Old files need no migration.

The other states live only on screen (`nextSyncStatus`) and are not persisted:

```
Staged ──Save──▶ syncing ──▶ done (Migrated persisted)
                    │
                    ├──▶ pending   (read/write/create/confirm failed; rows stay Staged on Drive)
                    ├──▶ conflict  (M+1 kept changing; nothing written)
                    └──▶ source    (entries confirmed in M+1; marking M failed → next sync only marks)
pending/conflict ──Sync now / next Save / opening M+1──▶ syncing
```

Because the "sync pending" state is simply "still `Staged` on Drive", it survives a reload, a crash or a closed browser. Nothing else has to be stored.

## 6. Duplicate prevention

- **Identity.** Each entry is identified by its stable `_id`, not by its position, row number, description or amount. Rows without an `_id` get a content-hash id that doesn't depend on position (`canonicalNextmonthIds`, CERT-DRIVE-4/5).
- **Same-looking entries.** Two genuine entries with the same name and amount have different ids, so both are synced (SYNC-04, SYNC-U3).
- **Received record.** M+1 remembers received ids in `_carriedSourceIds`. An entry the user deleted in M+1 is therefore not added again.
- **Repeats.** Repeated Saves, double clicks, retries after lost responses, and opening M+1 later (the pull) all dedupe by these ids. Property test SYNC-U9 covers this: 400 random fault sequences, each retried until done, leave each entry exactly once.
- **One sync at a time.** A tab runs one sync at a time (`nextSyncChain`). Opening a month waits for that tab's in-flight sync before it pulls (`await nextSyncChain` in `loadOrCreateMonth`).

## 7. Other tabs and devices

| Situation | Handling |
|---|---|
| M+1 changes on another device between our read and our write | The version check fails, so the sync re-reads and merges on the newest version. Both sets of records are kept (SYNC-13, SYNC-U7). |
| M+1 keeps changing | After 3 tries the sync reports a conflict and writes nothing (SYNC-U8). |
| M+1 is open in a stale tab that later saves | The existing Save already asks "File changed on Drive — replace?". Before asking, `keepCarriedFromDrive` reads that Drive version (version first, then content) and adds to the stale tab any rows that reached M+1 meanwhile, together with their received ids (SYNC-12). Rows that version already held are never brought back if the tab deleted them (`loadedCarriedIds`, SYNC-U18). After the user answers, the version is checked again. If it changed while the question was open, for example because a sync landed, it is read, merged and asked about again (SYNC-17). If that version can't be read, **nothing is saved** and the user is told (SYNC-18). If the month is switched during the read, nothing is changed (SYNC-U20). Other differences still follow the existing replace / download-a-copy choice. |
| M changes on another device during a sync | Marking re-reads M and keeps the other device's change (SYNC-U12). The open tab does not adopt the new version, so its next Save asks. |
| Two devices sync the same entries at once | Each checks M+1's version right before writing. The second one re-reads, finds the entries already there, and adds nothing. |

## 7a. Hardening after independent review

| Finding | Fix | Test |
|---|---|---|
| **P1.** A Staged row edited on screen *during* its sync became `Migrated` silently, while M+1 had the earlier values. | The row is still marked `Migrated`, because the entry is in M+1 and a re-sync would be deduped by id. A sticky error now names the row and says M+1 has the values as saved, so the user can update M+1. | SYNC-U17 |
| **P2.** Opening M+1 while a sync was writing it showed M+1 without the entry. | Opening a month waits for any sync from this tab that is running *or about to start*. A Save with Staged rows sets `saveSyncGate` before its upload. Saving also waits for a running Sync now. | SYNC-15 |
| **P2.** In files saved before `_carriedSourceIds` existed, a stale-tab "replace" could bring back a carried row the user had deleted. | The ids of carried entries in the version that was loaded are remembered (`loadedCarriedIds`) and never treated as new. | SYNC-U18 |
| **P2.** A lost create response followed by a slow file list could lead to a second create. | List again up to 3 times, 1.5 s and 3 s apart, before reporting pending. This is still a residual risk (§8). | SYNC-U10 |
| **P3.** Switching month during the upload skipped the sync. | The sync uses the file captured before the upload. | SYNC-16 |
| **P3.** Smaller issues. | Accurate "already received" wording; Sync now is ignored while a Save runs; a `master.json` carrying `_carriedSourceIds` can't block entries; signing out or switching account mid-sync stops it before any write (`syncSessionCheck`). | SYNC-U15, SYNC-U16 |

## 7b. Hardening after the second independent review (PR #14)

| Finding | Fix | Test |
|---|---|---|
| **P1.** A sync landing while the stale tab's "replace?" question was open was overwritten by answering Yes. The window was the user's think time, not milliseconds. | The version is re-checked after the answer; a newer one is read, merged and asked about again. | SYNC-17 |
| **P2.** If the stale tab couldn't read the Drive version, it still offered "replace", silently. | Nothing is saved, and a clear error is shown. | SYNC-18, SYNC-U21 |
| **P2.** A month switch during that read could put the old month's synced row into the new month. | The read result is ignored if the month changed. | SYNC-U20 |
| **P2.** A Staged row edited on another device after its values were synced was marked `Migrated` silently. | It is still marked, because it is in M+1, but the user is told which row has different values in M+1. | SYNC-U19 |
| **P3.** No duplicate warning right after the sync created M+1. Misleading "add it by hand" wording. | After creating, the app lists again and warns about duplicates. The wording now says to add by hand only if the user had deleted the entry there on purpose. | — |

## 8. Residual risks (Drive cannot prevent these)

1. **Write between check and upload.** Another device's write to M+1 (or M) that lands in the short gap between our last version check and our upload is overwritten. That gap is milliseconds, or one network round trip. It also includes the stale-tab "replace" path, because its version is re-checked after the user answers. This is the same for every Save in the app. Drive keeps the earlier version under *File → Manage versions*. A sync's own write is additive: it only adds entries to the newest version it read.
2. **Two files with the same name.** Two devices creating M+1 at the same moment can produce two files with the same name. So can a create whose response was lost, if Drive's file list doesn't show the new file within the app's retries, because Drive doesn't guarantee that a list sees a just-created file. The app warns whenever it sees duplicates (`warnDuplicateFiles`) and always uses the most recently changed copy.
3. **Editing during a sync.** If a Staged row is edited between Save and the end of its sync, the next month gets the version that was saved. The edit stays on the source row, now `Migrated`. **The user is told:** a sticky message names the row and asks them to update the next month. This is the same as editing any already-migrated row.
7. **Opening a month waits for a running sync from this tab**, so it never shows a month the sync is about to change. The app shows "Finishing the Next Month sync first…". A sync is a handful of Drive requests: up to 3 re-reads, and up to about 4.5 s of re-listing after an unclear create. Drive requests have no client-side timeout (this is true app-wide), so a hung request delays month switching until the browser gives up. This can delay switching months, but it doesn't put data at risk.
4. **Old cached copies of the app** on another device don't have `keepCarriedFromDrive`. A "replace" Save from such a copy can drop entries synced meanwhile. Reloading the app there removes the risk, and the cache tag is bumped in `index.html`.
5. **No transaction across the two files.** M+1 can hold an entry while M still shows it `Staged` (the *pending* or *source* states). This is safe because retries are idempotent, but it is visible to the user until the next sync.
6. **Real Google Drive is NOT VERIFIED.** All tests use a fake Drive.

## 9. Financial rules (unchanged)

- Next Month rows are not counted in M's totals (`computeTotals`).
- A synced row in M+1 has status **`Pending`**, never `Paid`. It keeps its amount exactly as written, plus `accountUsed`, `paymentMode`, `category`, `remarks`, date and description where its section has those fields, and `month` set to M+1.
- Account-wise and category totals of M+1 count it once, under the existing status rules: it counts as Pending until it is marked Paid.
- One row builder, `carriedRowFrom`, is shared by the push and the pull, so both produce identical rows.
