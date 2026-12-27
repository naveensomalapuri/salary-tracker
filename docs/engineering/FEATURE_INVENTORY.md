# Feature Inventory

Only features present in the code are listed. Notably **absent** (verified by reading all source): payroll computation, tax / TDS / income-tax regimes, PF, ESI, professional tax, overtime, arrears, salary revisions, financial-year logic, multi-user accounts, search, import. Amounts are entered by the user; the app aggregates them.

| ID | Feature | Location (script.js unless noted) | Depends on | Expected behaviour | Verified by |
|---|---|---|---|---|---|
| FT-01 | Google sign-in (token client) | `handleGoogleSignIn`, `loadGIS`, `onTokenResponse` | GIS | Popup sign-in; first token triggers auto-load of current month; silent refreshes don't reload | E2E smoke, J-10 (fake GIS) |
| FT-02 | Token refresh before each Drive call | `ensureFreshToken` | GIS | Refreshes 5 min before expiry; 8 s timeout | **Not verified** (needs real GIS) |
| FT-03 | Sign out | `signOut` | — | Confirms if unsaved; revokes token; clears state | J-10 |
| FT-04 | Month picker | `showMonthPicker`, `applyMonth` | — | Any month/year; warns when discarding unsaved edits | BUG-004, BUG-007, J-* |
| FT-05 | Load existing month file | `loadOrCreateMonth`, `loadJsonData` | Drive | Finds file by name in folder; loads; rejects malformed files | J-01, J-02, BUG-004 |
| FT-06 | Create month from master.json | `createFromMaster` | Drive | Copies master into a new file in the folder | smoke, BUG-003 |
| FT-07 | Save to Drive with conflict warning | `saveToGDrive`, `uploadCurrentMonth` | Drive | Warns if `modifiedTime` changed elsewhere | J-01, J-04, J-05 |
| FT-08 | Discard changes | `discardChanges` | Drive | Reloads the saved copy | J-13 |
| FT-09 | Unsaved-changes guard on close | `beforeunload` listener | — | Browser prompt if dirty | Code review only |
| FT-10 | 8 data sections (Income, Savings, Fixed, Semi Fixed, Variable, Unexpected, Next Month, Lending) | `CANONICAL_SCHEMAS`, `renderSheet*` | — | Table (desktop) / cards (mobile) | J-11 both viewports |
| FT-11 | Inline cell editing with validation | `updateCell`, `validateEdit`, `normalizeValue` | — | Rejects non-numbers, negatives, Returned > Amount; restores old value | J-08, unit |
| FT-12 | Add entry form | `showAddRow`, `submitAddRow` | — | Requires name and amount > 0; blocked when no file loaded | J-01, J-09, BUG-005 |
| FT-13 | Also add to master.json | `syncAddToMaster` | Drive | Copies row with month-only fields blanked | J-03 |
| FT-14 | Delete row (+ optional master delete) | `deleteRow`, `syncDeleteToMaster` | Drive | Confirms; master delete only on unique match | J-02, J-12, BUG-002 |
| FT-15 | Lending balance | `lendBalance`, `updateCell` | — | Balance = Amount − Returned, live | J-08, unit |
| FT-16 | Dashboard cards | `renderDashboard`, `computeTotals` | — | Income, Expenses, Savings, Net, Pending, Projected | J-01, unit F-01…F-12 |
| FT-17 | Expense breakdown table | `renderDashboard` | computeTotals | Paid/Pending/Delayed per category; totals match cards | unit identities, J-01 |
| FT-18 | Spending by category chart | `categoryChartHtml` | computeTotals | Top 7 + "Other"; tap for subcategories | J-01, J-15, unit F-23 |
| FT-19 | Loans & EMIs panel | `loansHtml` | computeTotals | EMI, principal, % repaid, weighted rate, EMI burden vs 40% | unit F-18…F-22 |
| FT-20 | Compared to last month | `loadPreviousMonth`, `comparisonHtml` | Drive | Side-by-side with change and % | J-06, unit F-13 |
| FT-21 | Due-soon alerts | `parseDueDate`, `computeDueAlerts`, `dueAlertsHtml` | — | Unpaid fixed/semi-fixed and open lending ≤ 3 days or overdue | J-07, unit F-24/F-25 |
| FT-22 | Next-month carry-over | `migrateFromPreviousMonth` | Drive | Staged rows copied into target section as Pending; source marked Migrated after current month saved; idempotent | J-06, unit F-26 |
| FT-23 | Lending summary | `renderDashboard` | computeTotals | Lent/Borrowed/To Receive/To Pay, settled/open counts | J-01, unit |
| FT-24 | Excel export | `exportExcel` | SheetJS | Dashboard sheet + one per section; numeric cells | J-01 (parsed & reconciled), BUG-006 |
| FT-25 | Master JSON editor (load / format / validate / save) | `editMasterJson`, `formatMasterJson`, `validateMasterJson`, `saveMasterJson` | Drive | Structure-checked before save | BUG-001, J-14 |
| FT-26 | Settings (client id, master id, folder id) | `openSettingsModal`, `saveSettings` | localStorage | Persist ids | fixture uses it; no dedicated test |
| FT-27 | Day/Night theme | `toggleTheme`, `applyStoredTheme` | localStorage | Remembered | J-11 |
| FT-28 | Responsive table ↔ card switch on resize | `resize` listener | — | Re-render at 768 px breakpoint | Both viewports run the full suite; live resize not tested |
| FT-29 | Gesture-safe Google sign-in (added 2026-12-27) | `handleGoogleSignIn`, `loadGIS`, `ensureTokenClient`, `onTokenError` | GIS | GIS preloaded on page open; the token is requested synchronously in the tap; blocked/closed popup shows a clear message | unit `signin.test.mjs` (fails on the old code); every E2E sign-in; **real phone NOT VERIFIED** |
| FT-30 | Session-expired bar (replaces untapped refresh popup) | `ensureFreshToken`, `showSessionExpired`, `reconnectGoogle`, `#sessionBar` | GIS | After ~55 min Drive calls are refused, a "Continue" bar asks for a tap; unsaved edits are kept; reconnect doesn't reload the month | unit; FEAT-A; **real token expiry NOT VERIFIED** |
| FT-31 | Section filter | `sectionFilterHtml`, `applySectionFilter`, `rowMatchesFilter`, `registerTableFilter` | DataTables | View-only filter by any text field or displayed amount; all words must match; works across table pages and on cards; count announced | FEAT-C |
| FT-32 | JSON backup download | `downloadMonthJson` (Settings) | — | Downloads exactly what Save writes (incl. unsaved edits); uploads nothing | FEAT-D |
| FT-33 | Savings rate | `computeTotals`, `renderDashboard`, `exportExcel` | F-31 | See F-31 | FEAT-B, recon |
| FT-34 | Privacy statement and EMI-guideline wording | `index.html` splash; `loansHtml` | — | States data stays in the user's Drive; 40% EMI flag labelled a lender rule of thumb, not an RBI rule | FEAT-G/H |
| FT-35 | Focus not obscured (WCAG 2.2 2.4.11) | `styles.css` `scroll-padding` | — | Keyboard focus is scrolled clear of the sticky header and unsaved bar | FEAT-E (fails without the fix) |
