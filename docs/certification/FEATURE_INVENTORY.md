# Feature Inventory — Salary Tracker (certification audit 2026-12-29)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-FUNC-01..04 are fixed in `fa7b408` and `88b4101`. CERT-FUNC-05 (large sections) is open as a known limitation. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Council: Frontend Functional & Adversarial (CERT-FUNC). Audited commit `e2a2bd5` (= origin/main).
Built from the code (`index.html`, `script.js`), not from earlier docs. Line numbers refer to `script.js`
unless marked `index.html`. Every control is an inline `onclick`/`onchange`/`oninput` handler calling a global
function; the full handler list was taken with
`grep -oE 'on(click|change|input)="[a-zA-Z]+\(' script.js index.html | sort | uniq -c`.

Legend for "Tested by": see `TEST_COVERAGE_MATRIX.md` (this file lists *what exists*; the matrix lists *what is tested*).

## 0. Global shell

| ID | Feature | Controls | Code |
|---|---|---|---|
| G-01 | Splash / sign-in | "Continue with Google" (`handleGoogleSignIn`), "Configure settings →" link (`openSetupFromSplash`) | index.html splash; `handleGoogleSignIn` 372, GIS preload `loadGIS` 380 |
| G-02 | Header | Change Month (`showMonthPicker`), theme toggle (`toggleTheme`), Settings (`openSettingsModal`), Sign Out (`signOut`) | index.html header; 3579, 3639, 3617, 528 |
| G-03 | Month bar | month label `#monthDisplay`, file status `#fileStatus` (dot + file name / "No file") | `updateMonthDisplay`, `setFileStatus` |
| G-04 | Tab strip (11 tabs) | Dashboard, Insights, Accounts, Income, Savings, Fixed Exp, Semi Fixed, Variable, Unexpected, Next Month, Lending (`switchTab`) — strip scrolls the active tab into view on phones (`revealActiveTab` 1492) | 1503 |
| G-05 | Session-expired bar | "Continue" (`reconnectGoogle`) | 504–518 |
| G-06 | Remote-change bar | "Drive copy" (`downloadDriveCopy`), "Load latest" (`loadLatest`); shown when the tab regains visibility and the month changed on Drive (`visibilitychange` → `checkRemoteChange`) | 1031–1061 |
| G-07 | Unsaved-changes bar `#syncBar` | Discard (`discardChanges`), Save (`saveToGDrive`, disabled + spinner while saving), Excel (`exportExcel`) | 2469 `markDirty`, 2481, 1063, 1356 |
| G-08 | Leave-page guard | `beforeunload` prompt when `hasChanges` or a carry-over write is in flight | 549 |
| G-09 | Confirm dialog `#confirmModal` | Yes / No; backdrop click and Escape = No; a newer question answers the pending one with No; red Yes for destructive questions | 2451–2467, 3673, 3718 |
| G-10 | Toasts `#toast` | `showToast(msg, type)` info/success/error, auto-hide 3.5 s, text escaped | 3676 |
| G-11 | Modals (generic) | backdrop click / Escape close (`dismissModal`); closed modals are `inert` | 3668–3673 |
| G-12 | Responsive views | ≤ 767 px: section rows as expandable cards; resize across the breakpoint re-renders the open sheet | `isMobileView` 2029, resize 2263 |

## 1. Dashboard (`renderDashboard` 1679)

| ID | Feature | Controls |
|---|---|---|
| D-01 | No-file card | "Load / Create Month File" (`loadOrCreateCurrentMonth`, de-duplicated double taps) |
| D-02 | KPI tiles (income received, expenses paid, savings, net balance, projected …) | none (read-only) |
| D-03 | Due-soon alerts | none (`dueAlertsHtml` 1857) |
| D-04 | Breakdown, previous-month comparison | none (`comparisonHtml` 1945) |
| D-05 | Spending by category (≤ 8 bars, rest in "Other (n)", expandable subcategories) | `<details>` expand (`categoryChartHtml` 1883) |
| D-06 | Loans panel, lending panel, next-month staged panel | none (`loansHtml` 1918) |
| D-07 | Export Excel button (only with a file loaded) | `exportExcel` |

## 2. Insights (`renderInsights` 3131)

| ID | Feature | Controls |
|---|---|---|
| IN-01 | Rule-based insights list | none (`buildInsights` 3044) |
| IN-02 | Monthly trend chart + table | "6 months" / "12 months" (`setTrendRange`), "Refresh" (`loadHistory(true)`), "Monthly figures" `<details>`; Retry on read error |
| IN-03 | Budget vs actual | "Set budgets" / "Edit budgets" (`openBudgetModal`) |
| IN-04 | Savings goals | "Add goal" (`openGoalModal(-1)`), per goal "Update" (`openGoalModal(i)`) |
| IN-05 | Budget editor modal | 4 section limits `#bud-*`, category rows (name with datalist + limit), "Add category" (`addBudgetCatRow`), remove row (x), Cancel, "Save budgets" (`saveBudgets` 3477 → plan file) |
| IN-06 | Goal editor modal | name (maxlength 60), target, saved so far, target month (`type=month`), monthly plan; Delete (`deleteGoal`, asks to confirm), Cancel, "Save goal" (`saveGoal` 3521) |

## 3. Accounts (`renderAccounts` 3236)

| ID | Feature | Controls |
|---|---|---|
| AC-01 | Reconciliation strip (Σ accounts + transfers = Dashboard expenses paid) | none |
| AC-02 | Account cards (paid, to pay, entries by section; Unassigned card; "Not in your list") | `<details>` expand |
| AC-03 | Card bills & transfers panel | none |
| AC-04 | Account month-by-month trend | none (`accountTrendHtml` 3288) |
| AC-05 | Account manager modal | per account: name (maxlength 40), type select, Archive/Restore (`toggleAccountArchived`), remove (x); "Add account" (`addAccountRow`); "Already used in your entries" chips (add one click); **Link Payment Modes** select per non-generic mode; Cancel; "Save accounts" (`saveAccounts` 3385 → plan file). Rename = edit the name (old name kept as alias) |
| AC-06 | "Link Payment Modes" shortcut on the Unassigned card | `openAccountsModal` |

## 4. Section sheets — Income, Savings, Fixed Exp, Semi Fixed, Variable, Unexpected, Next Month, Lending

Common to all 8 (`renderSheet` 2112, table `renderSheetTable` 2125, cards `renderSheetCards` 2209). Columns per section
come from `CANONICAL_SCHEMAS` (56–178); select options are merged from data + defaults (`buildSchemasFromData` 312).

| ID | Feature | Controls |
|---|---|---|
| S-01 | Add Entry | "Add Entry" (`showAddRow`), modal form (text / select / date / amount / textarea per schema; `*` required: source / personName / amount), Cancel, Add (`submitAddRow` 2523, double-tap guard). Next Month presets Status = Staged, Apply To = Variable |
| S-02 | Also add to Master? | confirm after Add (not for Next Month) → `syncAddToMaster` 2600 (month-only fields blanked, status reset) |
| S-03 | Inline edit (desktop table) | text inputs, selects, date inputs, money inputs (`₹` formatted at rest, raw while focused) → `updateCell` 2296 with `validateEdit` 2272 / `normalizeValue` 2289 |
| S-04 | Mobile card view | collapsed summary (title, meta, amount, status, date · mode · account chips); expand → same fields as table; "Delete entry" |
| S-05 | Delete row | x button / "Delete entry" (`deleteRow` 2359) → confirm "Delete Row" → confirm "Also delete from Master?" (not for Next Month) → `syncDeleteToMaster` 2396 (exact-name match, ambiguous duplicates refused) |
| S-06 | Section filter | search box (`applySectionFilter` 2071; matches values incl. formatted amounts; DataTables search hook 2099); "Showing n of m"; "No entries match" |
| S-07 | DataTables paging | page size select, pager (10 rows/page default), horizontal scroll, fixed header (desktop only, rows > 0) |
| S-08 | Lending specifics | balance = amount − returned recomputed live; Returned > Amount refused |
| S-09 | Fixed / Semi Fixed specifics | loan fields (total, pending, interest rate, date to pay), "Card Bill / Transfer To" |
| S-10 | Next Month carry-over | staged rows are copied into the next month on first open, source rows marked Migrated (`migrateFromPreviousMonth` 777) |

## 5. Month picker (`showMonthPicker` 3579)

| ID | Feature | Controls |
|---|---|---|
| M-01 | Month grid + year | 12 month chips (`selMonth`), previous/next year (`changeYear` 3591), Apply (`applyMonth` 3595: re-pick of the open month keeps the file; unsaved changes → confirm "Unsaved Changes") |

## 6. Settings modal (`openSettingsModal` 3617)

| ID | Feature | Controls |
|---|---|---|
| ST-01 | Drive connection | Client ID, Master JSON file ID, destination folder ID inputs; Cancel; Save (`saveSettings` 3624, ID format validation) |
| ST-02 | Master JSON editor | "Edit Master JSON" (`editMasterJson` 1145; may offer another `master.json` if the ID is unreadable, `offerOtherMaster` 1119) → textarea, Format, Validate, Cancel, "Save to Drive" (`saveMasterJson` 1206; conflict check) |
| ST-03 | JSON backup | "Download this month (JSON backup)" (`downloadMonthJson` 1249) |
| ST-04 | Restore from backup | "Restore from a backup file…" (`startRestore` → hidden file input → `onRestoreFile` 1265 → preview modal: Cancel / "Restore as unsaved changes" `applyRestore` 1341) |

## 7. Other flows

| ID | Feature | Controls |
|---|---|---|
| X-01 | Save | `saveToGDrive` 1063: conflict question "File changed on Drive" with "Download the Drive version" button; writes never retried |
| X-02 | Discard | `discardChanges` 2481: confirm → unlink + reload from Drive |
| X-03 | Excel export | `exportExcel` 1356: Dashboard sheet + 8 section sheets, ₹ number format |
| X-04 | Theme | `toggleTheme` (day default; `st_theme` in localStorage) |
| X-05 | Sign-out | `signOut` 528: confirm (mentions unsaved changes), revoke token, reset state |
| X-06 | Keyboard | Escape closes the top modal; focus kept clear of sticky header/bar (`keepFocusClear`) |
