# Architecture, Code Quality, Mutation and Release Review: certification audit, 2026-12-29

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-ARCH-1/2/3 are fixed in `88b4101`. CERT-ARCH-5 (mutation counting) is fixed in `1ab51bd`. CERT-ARCH-4 (missing load/heap metrics under the fake clock) is open and documented. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

**Council:** Technical Integrity, Performance & Release. Roles: Principal Software Architect, JavaScript Code Quality Auditor, Performance & Reliability Engineer, CI/CD & Release Engineer. Finding IDs use the `CERT-ARCH-*` prefix.

**What was audited:** commit `e2a2bd5` (= `origin/main` = live site), on branch `audit/certification-2026-12-29`. The code is the source of truth; the existing engineering docs were checked against it, not trusted. Nothing in the app, CI, existing tests or existing docs was changed.

**Companion files:**
- `PERFORMANCE_REPORT.md` (measurements)
- `tests/e2e/cert-performance.spec.mjs` (tests)
- `docs/certification/evidence/arch-*` (raw output)

## 1. Summary

The app is one global classic script with no build step. Concurrency and Drive safety are engineered with care: generation counters, single-flight loads, revision checks before writes, write queues, and no blind retries of writes. All of these are guarded by tests: the mutation check caught every one of the 48 guard reversions it ran (§6). Error handling is consistent and no unhandled rejections were observed.

The weak points are elsewhere:
- **Render-layer resource management.** DataTables instances are never destroyed: CERT-ARCH-1, P2 memory leak on desktop.
- **Two quadratic algorithms in sheet rendering and filtering:** CERT-ARCH-2 and CERT-ARCH-3, both P3. They only matter above about 1,000 rows in one section.
- **Test-infrastructure blind spots:** CERT-ARCH-4 (perf evidence gaps under the fake clock) and CERT-ARCH-5 (`mutate.py` will count expected failures as kills).

`npm run lint` passes (`arch-lint.txt`).

## 2. Structure and metrics (from `script.js` at e2a2bd5)

| Metric | Value | How measured |
|---|---|---|
| Size | `script.js` 3,722 lines, `index.html` 268, `styles.css` 1,453 | `wc -l` |
| Top-level functions | 219 (40 `async`) | regex over `^(async )?function` |
| Top-level mutable state | 56 `let` + 46 `const` at top level | `grep -cE '^let '` / `'^const '` |
| Largest functions | `renderDashboard` 150 lines, `computeTotals` 98, `migrateFromPreviousMonth` 91, `submitAddRow` 77, `renderInsights` 69 | line-span script |
| Inline handlers | 47 lines in `index.html` and 33 lines in `script.js` templates carry `on*=` handlers; lint resolves 44 distinct function names | `grep -c`, `arch-lint.txt` |
| `innerHTML` writes | 21 sites. Escaping relies on `escHtml`/`escAttr` at every interpolation (security is the Security council's scope) | grep |

**Module structure.** There are no modules. The file is ordered top-down: config/schemas → sign-in → Drive REST → load/save → master.json → math → totals → views → edit → plan/accounts/insights → UI. `docs/engineering/ARCHITECTURE.md` describes this correctly, but it is outdated in places. It still says "~2,000 lines" and does not cover the V2 plan/history/accounts state (`plan`, `planFile`, `planState`, `planLoadSeq`, `planEpoch`, `planGen`, `history`, `historySeq`, `historyCache`, `monthExtras`, `masterQueue`, `planQueue`). Tests load the real script into a `vm` sandbox (`tests/support/load-app.mjs`). That is the only seam the code offers.

## 3. State management (data / plan / history)

| State | Owner | Invalidation | Assessment |
|---|---|---|---|
| Month `data`, `SCHEMAS`, `monthExtras`, `prevMonth`, `sectionFilters` | `resetData()` (script.js:3666) | Month switch, discard, load latest and sign-out all call `resetData()` after bumping `loadSeq` | Sound. Stale async results are dropped by `isStale(seq)`. Mutation-tested (§6). |
| Plan (`plan`, `planFile`, `planState`, `planGen`, `planEpoch`) | `loadPlan`/`savePlan`/`resetPlanState` (2637–2760) | `planLoadSeq` makes the newest load win. `planEpoch` refuses writes queued before sign-out. `planGen` refuses an editor filled from an older plan | Sound and mutation-tested. Loaded lazily (switchTab:1515). |
| History (`history`, `historyCache`) | `loadHistory` (2994) | Key `folder|year-month`. Cache key `fileId|modifiedTime`. Cleared on sign-out (2651) | Correct. Cached re-renders read nothing from Drive (CPERF-04: 14 downloads, unchanged after 5 re-renders). The cache is unbounded within a session (old versions are never evicted). Each entry is a small totals object, so this is an observation, not a defect. CPERF-07 verifies the release on sign-out on all 5 projects. |

Coupling to note:
- `switchTab` maps active tabs by **index** to the `.tab-btn` order in `index.html` (script.js:1505–1507 vs index.html:67–77). Reordering the buttons would highlight the wrong tab, with no compile-time link between the two lists.
- The section list `['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth']` is repeated literally at script.js:313, 957, 972 and 1359, although `DATA_SECTIONS` exists (1171).
- Section titles are defined three times: `switchTab` `titles` (1509), `exportExcel` `sheetNames` (1360) and `SECTION_ORDER_LABELS` (3199).

## 4. Error handling and reliability

- **Drive I/O.** Reads retry transient failures with exponential backoff and jitter (`driveFetch`, script.js:571–583). Writes are deliberately never retried (comment at 556–561). Errors carry file-specific messages (`driveAccessError`, `driveBusyError`).
- **try/catch sites (23).** Every user-initiated async path ends in a `catch` that shows a toast, or returns `false`/`null` to a caller that does. The silent `catch (_)` sites are each intentional and commented:
  - 473: account e-mail lookup, which falls back to `''`
  - 569: transient-error sniffing
  - 628: error-body parse
  - 1041: background remote-change check ("never interrupts the user")
  - 1271: converts a parse error into "not valid JSON"

  `uploadCarrySource` (1006) logs with `console.error` and continues. This is a non-critical side write.
- **Queues.** `masterQueue` (1138) and `planQueue` (2737) use `run.catch(() => {})` only to keep the chain alive. The original promise is still returned to the caller, which handles it.
- **Unhandled rejections.** None were observed. Every CPERF journey asserts that the `pageerror` + `console.error` list is empty: sign-in, Dashboard/Accounts/sheet/filter/export at 1,500 and 5,000 rows, Insights, 30+ month switches and sign-out (CPERF-02…07, all projects; `arch-allbrowsers.txt`, `arch-run3.txt`). No global `unhandledrejection` handler exists. That is acceptable given the per-path catches, but such a handler would be a cheap safety net.
- **Timers and listeners.** See `PERFORMANCE_REPORT.md` §3. All of the app's own timers and listeners are bounded. The leak comes from DataTables' jQuery handlers (CERT-ARCH-1).

## 5. Findings (code quality / performance / test infrastructure)

### CERT-ARCH-1: P2: DataTables instances are never destroyed when a desktop sheet is replaced (memory and handler leak)

- **Where:** script.js:2148 (`c.innerHTML = …` replaces the table) and 2164–2178 (deferred init). `destroy()` runs only when the *same* element is already enhanced (2167), which never happens for a freshly rendered table. Every `switchTab` of a sheet therefore leaves the previous instance's FixedHeader/scrollX jQuery handlers bound to `window`, and they keep the detached `<table>` alive. Those re-renders come from tab visits, add/delete (2390), month loads and plan/history refreshes.
- **Evidence:**
  - 150-row month: heap 13.8 → 66.6 → 118.7 MB after 1/11/21 visits; window resize handlers 2 → 42 and scroll handlers 1 → 21.
  - 5 row deletions: resize 2 → 12, scroll 1 → 6.
  - 1,500 rows: about 50 MB per visit.
  - Sources: `arch-leak-probe.txt` and run-3 keys `leak_150_rows_*` / `leak_delete_5_rows_*`.
- **Tests:** `test.fail('CERT-ARCH-1 leaving a desktop sheet never destroys its DataTables instance: …')` and `test.fail('CERT-ARCH-1 deleting rows on a desktop sheet adds window handlers on every re-render')` in `tests/e2e/cert-performance.spec.mjs` (desktop Chromium).
- **Fix:** before replacing `#content` (at the top of `switchTab`/`renderSheet`), destroy any enhanced table inside it:

  ```js
  $('#content table.dataTable').each((_, t) => $.fn.DataTable.isDataTable(t) && $(t).DataTable().destroy())
  ```

  This also removes the FixedHeader handlers. Add a regression test that the window handler count stays flat.
- **Scope:** mobile (cards) is not affected.

### CERT-ARCH-2: P3: Section filter is O(n²) per keystroke

- **Where:**
  - script.js:2107 (DataTables `ext.search` callback: `data[currentTab].find(...)` for every row)
  - script.js:2089 (mobile card loop: `rows.find` per card)
  - script.js:2084 (plain-table branch)
  - The input has no debounce (`oninput`, script.js:2067).
- **Evidence:** 600 rows → 180,300 predicate calls for one keystroke. That equals Σ(i+1), the hand-computed quadratic count, and was seen on desktop and mobile Chromium. 1,500 rows → 1,125,750 calls, about 100 ms. 5,000 rows → about 0.9 s per keystroke. Sources: `PERFORMANCE_REPORT.md` §2 and `filter_*` keys.
- **Test:** `test.fail('CERT-ARCH-2 one section-filter keystroke does O(n^2) row look-ups (600-row sheet)')`.
- **Fix:** build `const byId = new Map(rows.map(r => [r._id, r]))` once per filter call. The ext.search callback can use a map cached per draw. Optionally debounce input by about 100 ms.

### CERT-ARCH-3: P3: Sheet render is O(n²) through `accountOptionList()`

- **Where:** `selectOptions` → `colOpts` → `accountOptionList` (script.js:2016, 2841, 2829). The option list scans every expense and Next Month row and is rebuilt for each Account Used **and** Transfer To cell.
- **Evidence:**
  - A 300-row render does 600 full scans of `data.variable`.
  - String building takes 19 / 319 / 1,186 ms at 150 / 750 / 1,500 rows (`arch-render-profile.txt`).
  - 5,000 rows take 10.5 s of synchronous main-thread time (`variable_sheet_html_ms_5000`).
  - Mobile cards are affected too (2.1 s at 1,500 rows on mobile-chromium).
- **Test:** `test.fail('CERT-ARCH-3 rendering a sheet re-scans every row once per Account Used cell (O(n^2) render)')`.
- **Fix:** compute `accountOptionList()` once per render and pass it down, or memoise it on a `changeSeq`/`planGen` key.
- **Realistic impact:** a 150-row month renders in about 40 ms, so this is P3.

### CERT-ARCH-4: P3: The existing performance evidence silently lacks load and heap numbers

- **Where:** `tests/e2e/fake-google.mjs` installs `page.clock.setFixedTime()`, which replaces `window.performance` (`arch-clock-probe.txt`). `tests/e2e/perf.spec.mjs` PERF-01 then:
  - never records `dom_content_loaded_ms` / `load_event_ms` (guarded by `> 0`);
  - always records `js_heap_mb_1500_rows: null`;
  - measures `performance.now()` deltas with 1 ms fake resolution.
- **Evidence:** `arch-perfspec-run.txt`. The committed `docs/engineering/evidence/perf-v1-baseline.json` / `perf-v2.json` have the same gaps.
- **Status:** confirmed by run output (no existing test changed).
- **Fix:** time PERF tests without the fixed clock, as `openReal()` in `cert-performance.spec.mjs` does, or read heap via CDP. Fail rather than skip when a metric is missing.

### CERT-ARCH-5: P3: `tests/support/mutate.py` counts expected failures as mutant kills

- **Where:** `mutate.py` decides `ef = sum('✘' in l for l in e.splitlines())`. Playwright's list reporter prints `✘` for a `test.fail` test that fails *as expected*, while the run passes with exit code 0.
- **Evidence:** run on the **unmutated** `script.js`, with one `test.fail` in scope: `ef = 1` → "CAUGHT" (`arch-mutate-expected-fail-miscount.txt`). The certification specs now add several `test.fail` tests, so running `mutate.py` from the working tree would report every mutant as CAUGHT and the check would become vacuous. It also copies whatever is in `tests/` at the time, including work in progress.
- **Status:** the mutation score in §6 was obtained on a clean `git archive e2a2bd5` export, so it is unaffected.
- **Fix:** read the JSON reporter's `stats.unexpected` (or the exit code plus `unexpected` count) instead of counting glyphs. For the unit leg, keep `ℹ fail`, which already excludes `todo`.

### Observations (not defects)

- `driveGetModifiedTime` (script.js:655) is dead code: it has no callers in the app or tests and was superseded by `driveGetFileMeta`.
- The duplicated section lists and titles and the index-coupled tab highlighting are described in §3.
- `historyCache` is unbounded within a session (§3).
- No global `unhandledrejection` safety net (§4).

## 6. Mutation testing

- **Command:** `MUT_PORT=5751 python3 tests/support/mutate.py`.
- **Copy under test:** a clean `git archive e2a2bd5` export in `/tmp/arch-mut` (node_modules symlinked). This avoided picking up other councils' in-progress specs (see CERT-ARCH-5).
- **How the script works:** it reverts each listed safety guard in a temp copy of `script.js` and runs all unit tests plus the desktop-chromium E2E suite.
- **Load:** the run was concurrent with other councils' suites.

**Result: 48 / 48 mutants CAUGHT (mutation score 100%). 0 MISSED, 0 STALE, 0 ERROR. Script exit code 0.** Wall time was 2 h 07 min (`docs/certification/evidence/arch-mutation.txt`).

- 24 mutants were caught only by E2E tests (unit-fail=0) and 16 only by unit tests (e2e-fail=0). The remaining 8 were caught by both.
- There are no survivors.
- **Limitation:** the mutant set is hand-written and targets known safety guards (staleness, locks, conflict checks, exact paise math). It is not a random operator-mutation sample, so 100% means "every documented guard is tested", not "all code is tested". The quadratic and leak defects above (CERT-ARCH-1..3) are outside its scope.
- Mind CERT-ARCH-5 before re-running this script on a tree that contains `test.fail` tests.

## 7. CI/CD and release review (`.github/workflows/ci.yml`, inspection only; CI not changed)

| Area | Finding |
|---|---|
| Triggers | Pushes to `main`, `product/**` and `fix/**`; PRs to `main`; manual dispatch. Other branch prefixes used in history (`feature/**`, `design/**`) only get CI through their PR. `concurrency: cancel-in-progress` is applied per ref. |
| Permissions / supply chain | `permissions: contents: read`, and `persist-credentials: false`. All three actions are **pinned by commit SHA** (checkout, setup-node, upload-artifact). Good. |
| Reproducibility | `npm ci` runs against the committed `package-lock.json` (Playwright pinned at 1.66.1 in the lock; `package.json` uses `^` ranges). The Node version is set only in CI (`22`). There is no `engines` field and no `.nvmrc`, and this audit ran on Node 25.8.1 locally. CDN libraries are SRI-pinned in `index.html`, but the E2E suite downloads them from the real CDN on a cold CI runner (`fake-google.mjs` caches them into `tests/.cache`, which is gitignored). A CDN outage can therefore fail CI. |
| Jobs | The `checks` job runs lint and unit tests. The `browser` job is a matrix (chromium / firefox / webkit) with 30 min timeouts and `BROWSERS=all`. The perf spec runs in CI with budgets ×3. `mutate.py` and `test:coverage` are **not** in CI (manual only). |
| Retries | 1 retry on CI only (`playwright.config.mjs`). Flaky passes are reported as "flaky", not hidden. Locally there are 0 retries. Reasonable. |
| Artifacts | `test-results/` is uploaded **only on failure** and kept 7 days. The successful-run JSON (`e2e-results.json`, `perf.json`) is not kept, so there is no performance trend history. |
| Deployment | No deploy job. GitHub Pages builds "Deploy from branch → main / (root)" (README.md:117–123). **CI does not gate deployment.** Any commit that reaches `main` is published whether or not CI passed, unless branch protection requires the checks (NOT VERIFIED, see §8). |
| Rollback | Every release in history is a PR merge commit on `main`. Rollback means `git revert -m 1 <merge>` (then Pages rebuilds) or a branch reset. Tags: only `pre-qa-recovery` and `v1-stable-b8988e9` exist. **The live V2 commit `e2a2bd5` and the previous merges are untagged.** Recommendation: tag each release (`vX.Y.Z` on the merge commit) and document the revert procedure. |

## 8. NOT VERIFIED

- GitHub repository settings: branch protection, required status checks, Pages source/environment and Actions run history. These need network access to github.com, which this audit did not have.
- Real Google OAuth/Drive behaviour. Everything used the in-test fake.
- Whether CI on `ubuntu-latest` reproduces these results. Everything was run locally on macOS only.
- Heap behaviour on Firefox/WebKit (CDP is Chromium-only).
