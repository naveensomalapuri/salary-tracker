# Automatic Next Month Sync: test matrix

**Where the tests are**
- Unit and property tests: `tests/unit/next-month-sync.test.mjs`. The real `script.js` runs in a vm, with an in-memory Drive and injected faults, including "applied but response lost".
- Browser tests: `tests/e2e/next-month-sync.spec.mjs`. They drive the real UI against the fake Google Drive in Chromium, Firefox and WebKit, on desktop and mobile.
- None of these tests prove real Google Drive behaviour.

**Statuses**
- ✅ covered directly
- ◐ covered indirectly (the reason is given)
- ✗ not covered

| Area | Scenario | Test(s) | Status |
|---|---|---|---|
| Normal | Existing target month (with its records), never opened | SYNC-01, SYNC-U5 | ✅ |
| Normal | Missing target month: created from master.json, one file | SYNC-02, SYNC-U6 | ✅ |
| Normal | Empty target month | SYNC-03, SYNC-06 (template-only April) | ✅ |
| Normal | Multiple entries, multiple sections | SYNC-03 (Variable / Unexpected / Semi Fixed), SYNC-U1 (Fixed) | ✅ |
| Normal | Cross-year Dec 2026 → Jan 2027 | SYNC-05, SYNC-U13, SYNC-U14 | ✅ |
| Normal | Leap-year boundary (Feb 2028 → Mar 2028) | SYNC-U13, SYNC-U14 | ✅ |
| Duplicates | Repeated Save; double-click Save | SYNC-03 | ✅ |
| Duplicates | Refresh and Save | SYNC-10 | ✅ |
| Duplicates | Reopen target month (pull after push) | SYNC-02, SYNC-08 | ✅ |
| Duplicates | Previously received / deleted in target | SYNC-U2 | ✅ |
| Duplicates | Same description and amount, different ids → both kept | SYNC-04, SYNC-U3 | ✅ |
| Duplicates | Idempotent merge (property, 300 runs) | SYNC-U4 | ✅ |
| Failure | Source save fails | SYNC-07 | ✅ |
| Failure | Target read fails: 403 / 404 / 429 / 503 | SYNC-09 | ✅ |
| Failure | Target upload fails | SYNC-06 | ✅ |
| Failure | Target upload applied, response lost | SYNC-U9 ("after" faults) | ✅ |
| Failure | Create applied, response lost | SYNC-U10, SYNC-U9 | ✅ |
| Failure | Source status update fails | SYNC-08 | ✅ |
| Failure | Browser reload or close during sync | SYNC-10 | ✅ |
| Failure | Authentication expires (401) | SYNC-11 | ✅ |
| Failure | Sign-out or account switch mid-sync | SYNC-U15 | ✅ |
| Failure | Any fault sequence, retried until done: no loss, no duplicate, `Migrated` only after the target holds the row (400 runs) | SYNC-U9 | ✅ |
| Concurrency | Target changed during sync (re-read and merge) | SYNC-13, SYNC-U7 | ✅ |
| Concurrency | Target keeps changing → conflict, nothing written | SYNC-U8 | ✅ |
| Concurrency | Source changed elsewhere during sync | SYNC-U12 | ✅ |
| Concurrency | Stale tab of target saves with "replace" | SYNC-12, SYNC-U18 | ✅ |
| Concurrency | Opening target while the sync writes it (same tab) | SYNC-15 | ✅ |
| Concurrency | Month switched during the source upload | SYNC-16 | ✅ |
| Concurrency | Row edited while it is being synced | SYNC-U17 | ✅ |
| Concurrency | Two devices syncing the same entries | SYNC-U7 / SYNC-U8 (version check), SYNC-U2 (dedupe) | ◐ simulated as "another writer", not two browsers |
| Concurrency | Conflicting account assignments | The synced row copies `accountUsedOf(src)` verbatim (SYNC-01, SYNC-05, SYNC-U1); there is no merging of account fields | ◐ |
| Financial | Amount copied exactly; account, payment mode and section kept | SYNC-01, SYNC-02, SYNC-05, SYNC-U1, SYNC-U4 | ✅ |
| Financial | Status Pending, never Paid | SYNC-01, SYNC-05, SYNC-U1 | ✅ |
| Financial | No double counting in target; source totals unchanged | SYNC-05 (both dashboards), CERT-REC-E1 (March accounts oracle) | ✅ |
| Financial | Accounts tab / Insights / Excel of the target month | The synced rows are ordinary rows of the month. CERT-REC-E1 and the existing reconciliation suites cover those surfaces for any rows; nothing reconciles them specifically after a sync | ◐ |
| Financial | No unrelated month created or changed | SYNC-14, SYNC-U11 | ✅ |

## Results

The full detail is in AUTO_NEXT_MONTH_SYNC_FINAL_REPORT.md.

- **Unit tests:** 375 tests, 372 pass, 0 fail, 3 todo (the known DEFECT-01).
- **Browser tests at `6c103a3`** (all 5 setups, 1,490 tests): 1,407 passed, 82 skipped by design, and 1 "expected to fail, but passed" from the known-slow marker CERT-FUNC-05. The same marker result appears on `main`.
- **Primary behaviour against the old code:** 13 of the 14 original SYNC browser tests fail on `main` `c6afc1e`, including SYNC-01.
- **Review fixes:** SYNC-15 fails on `d9cc101`; SYNC-17 and SYNC-18 fail on `39be5aa`.
- **Later additions to the matrix:**
  - SYNC-17: a sync lands while the stale tab's question is open.
  - SYNC-18 and SYNC-U21: a stale-tab read failure saves nothing.
  - SYNC-U19: a row edited on another device after it was synced is reported.
  - SYNC-U20: a month switch during the stale-tab read changes nothing.
  - SYNC-U22: a damaged Drive copy can still be replaced.
