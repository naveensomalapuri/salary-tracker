# Automatic Next Month Sync: failure recovery

In every failure below, the app's own steps keep these guarantees. The only exceptions are the residual Drive races at the end of this document.

- **An entry stays `Staged` in month M on Drive until M+1 is confirmed to hold it** (as a row, or its id as received). Up to that point, a failure can't lose it.
- **After that, it lives in M+1** like any other row, protected by the version checks. That includes the stale-tab "replace" path (F13). If its values changed in M after they were synced, the user is told (SYNC-U17, SYNC-U19).
- **No entry is duplicated.** Every retry recognises entries by id.
- **Nothing is reported as synced** before it has been read back from M+1.

Retries happen three ways:
- the next **Save** of M;
- **Sync now** (in the Next Month tab or on the Dashboard);
- opening M+1 with **Load / Create Month File** (the existing pull).

| # | Failure point | What is on Drive afterwards | What the user sees | Recovery | Test |
|---|---|---|---|---|---|
| F1 | Saving M fails | M unchanged; M+1 unchanged | "Save error …"; the changes stay unsaved on screen | Save again | SYNC-07 |
| F2 | Listing or reading M+1 fails (403 / 404 / 429 / 5xx; reads retry transient errors first) | M saved, rows `Staged`; M+1 unchanged | "M saved. M+1 sync is pending (reason). Your entries are safe (still Staged in M) — tap Sync now…" | Sync now or the next Save | SYNC-09, SYNC-U9 |
| F3 | Writing M+1 fails before it is applied | Same as F2 | Same as F2 | Same as F2 | SYNC-06, SYNC-U9 |
| F4 | Writing M+1 is applied but the response is lost | M+1 has the entries; M still `Staged` | Pending message | The next attempt finds the ids in M+1, adds nothing, and marks M | SYNC-U9 ("after" faults) |
| F5 | Creating M+1 fails, or its result is unclear | M+1 either missing or created once | Pending message if the file can't be found | The app lists again and never creates blindly; if the file is found it continues there | SYNC-U10, SYNC-U9 |
| F6 | Reading M+1 back (confirmation) fails, or an entry is missing | M+1 may hold the entries; M `Staged` | Pending message | Next attempt: dedupe, then mark | SYNC-U9 |
| F7 | Marking M `Migrated` fails | M+1 holds the entries; M `Staged` | "N entries synced to M+1 … M changed elsewhere / couldn't be updated, so they still show Staged — the next sync marks them without adding them twice" | Next Save or Sync now marks only | SYNC-08 |
| F8 | M+1 changes on another device during the sync | M+1 = the other device's version plus our entries (merged on re-read) | Success | No action needed | SYNC-13, SYNC-U7 |
| F9 | M+1 keeps changing (3 tries) | M+1 has only the other device's changes; M `Staged` | "M+1 changed on another device, so sync was paused to avoid overwriting newer data…" | Sync now later | SYNC-U8 |
| F10 | The Google session expires (401) | M saved; rows `Staged` | The session-expired "Continue" prompt and a pending message | Continue signing in, then Sync now | SYNC-11 |
| F11 | Reload, closed tab or crash during the sync | Any point in F2–F7, all recoverable | The browser's "leave page?" prompt appears while a sync is writing | Next Save or Sync now | SYNC-10 |
| F12 | The user switches month during the sync | The sync finishes on its own captured file ids; the newly opened month is never touched | Result message | None needed | Design §4, step 5 (`src.seq`) |
| F13 | A stale tab of M+1 saves with "replace" | Entries synced meanwhile are added to the stale tab first, so they survive. This includes entries that land while the question is open: the version is re-checked and the user is asked again. | "N Next Month entries synced into this month from another device were added here" | None needed | SYNC-12, SYNC-17 |
| F14 | The stale tab can't read the changed Drive version | Nothing is written | "…its new version couldn't be read…, so nothing was saved" | Save again | SYNC-18, SYNC-U21 |

The invariant checked at **every** step in SYNC-U9 (400 random runs): a row of M is `Migrated` on Drive only if M+1 on Drive holds it.

## Residual risks

All of these are in the design document, §8.

1. **No conditional write on Drive v3.** Another device's save of M or M+1 that lands between our version check and our upload is overwritten. Drive keeps the earlier version under *Manage versions*.
2. **Duplicate M+1 after an unclear create.** A just-created file may not appear in Drive's list within about 4.5 s of re-listing, so a duplicate M+1 is possible. The app warns about duplicates and uses the newest copy.
3. **Old cached copies of the app** on other devices lack the stale-tab protection (F13). Reloading there fixes it.
4. **No transaction across two files.** M+1 can hold an entry while M still shows `Staged`. This heals itself on the next sync.
5. **A Staged row edited during its sync** leaves M and M+1 with different values until the user updates M+1. The user is told.
6. **Opening a month waits for a running sync** from the same tab ("Finishing the Next Month sync first…").
7. **Real Google Drive behaviour is NOT VERIFIED.** All tests use a simulated Drive.
