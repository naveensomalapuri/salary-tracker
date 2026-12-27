# Architecture — Salary Tracker

Baseline commit: `1d58e81` (main). Working branch: `engineering/qa-recovery`.

## Stack (verified from source)

| Layer | Technology | Notes |
|---|---|---|
| UI | `index.html` + `styles.css` + one global script `script.js` (~2,000 lines) | No framework, no build step, no module system. Inline `onclick` handlers call global functions. |
| Tables | jQuery 3.7.1 + DataTables 1.13.6 (+FixedHeader 3.4.0) from CDN | Desktop table view only (≥ 768 px). Mobile (< 768 px) renders `<details>` cards. |
| Export | SheetJS `xlsx` 0.18.5 from cdnjs | Write-only (generates `.xlsx`). |
| Auth | Google Identity Services token client (loaded on demand) | Scope `https://www.googleapis.com/auth/drive`. Access token kept in memory only. |
| Persistence | Google Drive REST v3, called directly with `fetch` | One JSON file per month (`<Month>-<Year>_Salary_Tracker.json`) + `master.json` template. |
| Local storage | `localStorage` | Only OAuth client id, master file id, folder id and theme. **No financial data.** |
| Hosting | GitHub Pages (static) | There is no backend, no database and no server code. |

There is **no backend** in this repository: "API endpoints", "database models" and "transactions" in the mission brief map to the Drive REST calls and the JSON document shape described below.

## Runtime structure of `script.js`

```
CONFIG / CANONICAL_SCHEMAS ── column definitions for the 8 sections
SIGN IN ─ handleGoogleSignIn → loadGIS → initTokenClient → onTokenResponse → onSignedIn
DRIVE REST ─ driveList / driveDownloadText / driveGetModifiedTime / driveUploadJson / driveCreateJson
LOAD ─ loadOrCreateCurrentMonth (single-flight) → loadOrCreateMonth(seq)
        ├─ loadJsonData(fileId, seq)          existing month file
        ├─ createFromMaster(name, seq)        new month from master.json
        └─ loadPreviousMonth(seq) → migrateFromPreviousMonth   comparison + Next-Month carry-over
SAVE ─ saveToGDrive (conflict check on modifiedTime) → uploadCurrentMonth
MASTER ─ downloadMaster / editMasterJson / formatMasterJson / validateMasterJson / saveMasterJson
         syncAddToMaster / syncDeleteToMaster
MATH ─ toNum, toPaise, round2, sum, addMoney, sumIf, fmt, lendBalance, isMoneyText
TOTALS ─ computeTotals(d)  ← single source for dashboard, comparison and Excel export
ALERTS ─ parseDueDate, calendarDate, computeDueAlerts
VIEWS ─ renderDashboard (+ categoryChartHtml, loansHtml, comparisonHtml, dueAlertsHtml)
        renderSheet → renderSheetTable (desktop) | renderSheetCards (mobile)
EDIT ─ validateEdit, normalizeValue, updateCell, deleteRow, showAddRow, submitAddRow
UI ─ showConfirmModal/answerConfirm, month picker, settings, theme, toast
```

### State

Global mutable state: `data` (8 section arrays), `SCHEMAS`/`SCHEMAS_MASTER`, `currentMonth`, `currentFileId`, `currentFileModified`, `hasChanges`, `prevMonth`, plus (added) `loadSeq`, `loadInFlight`, `changeSeq`, `confirmResolve`.

`data` is the single source of truth; every render reads it; every edit mutates it and calls `markDirty()`; Save serialises it with `buildPayload()`.

### Document shape (month file and master.json)

```json
{ "_version":1, "_month":"March", "_year":2026, "_saved":"ISO",
  "income":[...], "savings":[...], "fixed":[...], "semifixed":[...],
  "variable":[...], "unexpected":[...], "lending":[...], "nextmonth":[...] }
```
Rows are flat objects; amounts are **strings** (`"1250.5"`), rows carry `_id` and `sno`. Column structure is fixed by `CANONICAL_SCHEMAS`; master.json only feeds dropdown options.

## Concurrency model (after fixes)

All Drive I/O is async and the user can act while it runs. Three mechanisms keep results bound to the right month:

1. **`loadSeq` generation counter** — bumped by month switch and sign-out. Every load step captures `seq` and discards its result if `isStale(seq)`. (BUG-004)
2. **`loadInFlight` single-flight** — repeated Load/Create taps for the same generation share one promise. (BUG-003)
3. **Save captures `fileId`, `name` and payload up front**, aborts if the month changed during the conflict prompt, and only clears "unsaved" if `changeSeq` didn't move during the upload.

## Fragile areas / recommendations (not changed — would be redesigns)

- Inline HTML string templates + inline handlers everywhere: XSS safety depends on every interpolation being escaped. Currently escaped; covered by tests for the known paths. A move to DOM APIs or a templating helper would remove the class of risk.
- Global mutable state; no module boundaries. Tests load the real script into a `vm` sandbox (`tests/support/load-app.mjs`) instead.
- Whole-file overwrite on Save with an optimistic `modifiedTime` check (no merge). Concurrent edits on two devices are detected, not merged.
- DataTables is used only for paging/scroll; it re-initialises on every render.
