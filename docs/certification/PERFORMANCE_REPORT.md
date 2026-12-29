# Performance & Reliability Report: certification audit, 2026-12-29

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-ARCH-1 (the leak), CERT-ARCH-2 and CERT-ARCH-3 are fixed in `88b4101`. CERT-ARCH-4 and CERT-FUNC-05 (sections of 1,000+ rows) remain open as known limitations. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Council: Technical Integrity, Performance & Release (IDs `CERT-ARCH-*`). Audited commit `e2a2bd5` (= `origin/main`), on branch `audit/certification-2026-12-29`. Nothing in `script.js`, `index.html`, `styles.css`, CI, existing tests or existing docs was changed.

Test file: `tests/e2e/cert-performance.spec.mjs` (new). All data is synthetic, and Drive is the in-test fake (`tests/e2e/fake-google.mjs`). **Real Google Drive latency and real OAuth were NOT measured.**

## 1. Environment and method

| Item | Value (evidence `docs/certification/evidence/arch-env.txt`) |
|---|---|
| Machine | Apple M4, 10 cores, 24 GiB RAM, macOS (Darwin 25.6.0, arm64) |
| Node | v25.8.1 (CI uses Node 22) |
| Playwright | 1.66.1. Browser builds chromium-1260 / firefox-1589 / webkit-2413. Exact versions are in the `browser` key of each results file |
| Load | **The machine was heavily shared.** Other certification councils' Playwright suites and `mutate.py` ran at the same time. Load averages ranged from 25 to 266 (`arch-allbrowsers.txt`, `arch-run3.txt`), so absolute wall-clock numbers are pessimistic and noisy. Counts (heap MB, handler counts, look-up counts) are not affected by load. |

How the measurements were taken:

- Every timing is taken **inside the page** with `performance.now()`. Each value is the median of 3 to 5 samples within one run, and the headline number is the median of **3 independent runs** (`arch-perf-summary-desktop-chromium.txt`).
- **Real clock.** The shared `app` fixture calls `page.clock.setFixedTime()`. Playwright then *replaces* `window.performance`: `performance.now` becomes 1 ms-resolution fake time, there is no navigation entry, and `Performance.prototype.now.call(performance)` throws "Illegal invocation" (`arch-clock-probe.txt`). The timing tests therefore use `openReal()`, which uses the same fake Google/Drive and settings but no fake clock. Files are named after the machine's current month.
- Heap is read through CDP (`HeapProfiler.collectGarbage` ×3, then `Runtime.getHeapUsage`), on Chromium only.
- Synthetic month: N Variable rows spread over 8 categories, 5 accounts and Paid/Pending/Delayed, plus 20 Fixed rows and 1 income row. The plan has 5 accounts and budgets.

## 2. Results (desktop Chromium, median of 3 runs)

Source: `docs/certification/evidence/arch-perf-summary-desktop-chromium.txt` (raw per-run files `arch-cert-perf-run{1,2,3}-desktop-chromium.json.txt`).

| Measurement | 1,500 rows | 5,000 rows | Test |
|---|---|---|---|
| Initial load (splash), DOMContentLoaded / load event / FCP | 229 / 439 / 248 ms (run 1, least loaded: 101 / 128 / 148) | n/a | CPERF-01 |
| Sign-in → month file loaded (`#fileStatus.linked`) | 262 ms | n/a | CPERF-02 |
| Dashboard render (`switchTab('dashboard')`) | 2.9 ms | 4.2 ms | CPERF-03 |
| `computeTotals()` | 0.6 ms | 2.4 ms | CPERF-03 |
| `accountTotals()` (Accounts aggregation) | 0.6 ms | 3.2 ms | CPERF-03 |
| Accounts screen render | 24.4 ms | 90.3 ms | CPERF-03 |
| Variable sheet, synchronous HTML render | **1,266 ms** | **10,474 ms** | CPERF-03 (see CERT-ARCH-3) |
| Variable sheet ready (render + DataTables), per visit | 5,335 ms | 40,584 ms | CPERF-03 (inflated by CERT-ARCH-1, see §4) |
| Section filter, one keystroke | 101 ms | **869 ms** | CPERF-03 (see CERT-ARCH-2) |
| Excel export build + download start | 30 ms | 113 ms | CPERF-03 |
| JS heap after the screens above (GC'd) | 132 MB | 244 MB | CPERF-03 (inflated by CERT-ARCH-1) |
| Month switch + load, → 1,500-row / → 5,000-row month | 94 ms / 243 ms | n/a | CPERF-05 |
| Insights, first open, 11 earlier months × 300 rows | 145 ms (14 Drive downloads) | n/a | CPERF-04 |
| Insights, cached re-render | 2.8 ms (0 further downloads) | n/a | CPERF-04 |

Other engines, one run each under load (`arch-cert-perf-allbrowsers-run.json.txt`), 1,500 rows:

| | mobile-chromium | desktop-firefox | desktop-webkit | mobile-webkit |
|---|---|---|---|---|
| Dashboard render | 4.5 ms | 15 ms | 9 ms | 5 ms |
| Accounts render | 29 ms | 89 ms | 110 ms | 74 ms |
| Sheet HTML render | 2,124 ms (cards) | 2,290 ms | 2,329 ms | 1,539 ms (cards) |
| Filter keystroke | 96 ms | 390 ms | 171 ms | 121 ms |
| Excel export | 38 ms | 95 ms | 34 ms | 43 ms |
| Month switch → 5,000 rows | 364 ms | 83 ms | 477 ms | 1,102 ms |

### Interpretation (what is a real problem vs noise)

- **Totals, Dashboard, Accounts aggregation, Insights, Excel export and month loading are fast and scale linearly.** 5,000 rows cost about 1.5× to 4× the 1,500-row figure, and all stay well under 100 ms except the Accounts render (90 ms). The variation between runs (for example load event 128 to 716 ms) comes from machine load: the same code was measured on the same commit.
- **Sheet rendering and filtering are quadratic, not merely slow.** The cost grows about 4× when rows double (`arch-render-profile.txt`: string build 19 ms at 150 rows, 319 ms at 750, 1,186 ms at 1,500). The root causes are CERT-ARCH-3 and CERT-ARCH-2. Proof is by operation count, which machine load cannot affect: 180,300 look-ups for one keystroke on 600 rows; 600 full-row scans to render 300 rows.
- **For a realistic month (about 150 Variable rows), these costs do not matter:** the 150-row HTML build is about 19 ms (`arch-render-profile.txt`; the existing `perf-v2.json` also records 15 ms). They only matter above about 1,000 rows in one section.
- **Regression check against the existing budgets.** The existing `tests/e2e/perf.spec.mjs` was run unmodified on this commit (`arch-perfspec-run.txt`), concurrently with the mutation run. All 4 tests passed within their unscaled budgets: dashboard 3.6 ms (budget 500), 1,500-row sheet 3,883 ms (5,000), 150-row sheet 506 ms (1,500), cached insights 2.8 ms (300). Compared with the committed `perf-v2.json` (2,104 ms, 264 ms), the sheet numbers are about 1.8× slower. That is consistent with CPU contention, not a code regression, because `script.js` matches `e2a2bd5`. **Budgets were not loosened.**

## 3. Memory, listeners, caches and timers

| Check | Result | Evidence |
|---|---|---|
| Heap after 30 month switches on the Dashboard (1,500-row months) | Flat: 7.8 → 7.9 → 7.9 → 7.9 MB (desktop) | CPERF-06; `heap_dashboard_month_switch_mb` in run files |
| Heap / window handlers after repeated **desktop sheet** visits | **Leak.** At 150 rows: 13.8 → 66.6 → 118.7 MB after 1/11/21 visits, with jQuery window handlers going from resize 2 / scroll 1 to resize 42 / scroll 21. At 1,500 rows: about 50 MB per visit (110.9 → 871.8 MB over 15 visits) | CERT-ARCH-1; `arch-leak-probe.txt`; `leak_150_rows_*` in run 2/3 files |
| Same leak through editing (Delete row re-renders the sheet) | 5 deletes: resize 2 → 12, scroll 1 → 6 | CERT-ARCH-1 (delete); `leak_delete_5_rows_window_jquery_handlers` in run 3 |
| Mobile (cards, no DataTables) | No DataTables, so this leak does not apply. CPERF-06 passes on mobile-chromium | `arch-run3.txt` |
| `historyCache` | Re-renders reuse it (size stays 3). Sign-out empties it, along with `history` and `data` | CPERF-07 (all 5 projects) |
| `historyCache` growth inside one session | Keyed `fileId|modifiedTime`, cleared only on sign-out (script.js:2651), so each edited past-month version adds an entry. Entries are small totals objects. **Observation only**, not a measurable leak | inspection script.js:2993–3028 |
| Timers | `sessionTimer` and `refreshWaiter.timer` are cleared on sign-out / refresh (script.js:453, 501, 538). `toastTimer` is reset per toast. DataTables init `setTimeout(50)` is bound to its element (BUG-017). There are no `setInterval` calls | inspection |
| Global DOM listeners | All 11 `addEventListener` call sites run once at script load or `DOMContentLoaded`: window `resize`/`beforeunload` (script.js:549, 2263), document `visibilitychange` (1061), modal backdrops and confirm buttons, and the pointer/keyboard/focus helpers (3686–3717). None is added per render. The per-render growth comes from DataTables' own jQuery handlers (CERT-ARCH-1) | inspection (`grep -n addEventListener script.js`) |
| Console errors / unhandled rejections during all CPERF journeys | None. Every CPERF test asserts the `pageerror` + `console.error` list is empty | CPERF-02…07 |

## 4. Findings

| ID | Sev | Title | Test |
|---|---|---|---|
| CERT-ARCH-1 | P2 | A desktop sheet's DataTables instance (with its FixedHeader/scrollX window handlers) is never destroyed when the sheet is replaced. Every tab visit, add/delete re-render and month load leaks the detached table: about 5 MB per visit at 150 rows and about 50 MB at 1,500 rows. Window resize/scroll handlers pile up the same way. | `test.fail('CERT-ARCH-1 leaving a desktop sheet …')`, `test.fail('CERT-ARCH-1 deleting rows …')` |
| CERT-ARCH-2 | P3 | Section filter: one keystroke does O(n²) `data[key].find` look-ups (desktop DataTables search callback script.js:2107; mobile card loop script.js:2089). 600 rows: 180,300 predicate calls. 5,000 rows: about 0.9 s per keystroke, and there is no debounce. | `test.fail('CERT-ARCH-2 …')` (desktop + mobile) |
| CERT-ARCH-3 | P3 | Sheet render is O(n²): `accountOptionList()` (script.js:2829) rescans every expense and Next Month row for **each** Account Used / Transfer To cell. 300 rows: 600 full scans. 1,500 rows: 1.2 s of string building. 5,000 rows: 10.5 s with the main thread blocked. | `test.fail('CERT-ARCH-3 …')` |
| CERT-ARCH-4 | P3 | Measurement gap in the existing perf evidence. Under the fixed fake clock, `perf.spec.mjs` PERF-01 never records DCL/load, `js_heap_mb_1500_rows` is always `null`, and its `performance.now` timings have 1 ms resolution. The committed `perf-v1-baseline.json` / `perf-v2.json` have the same gaps. | `arch-clock-probe.txt`, `arch-perfspec-run.txt` (inspection; existing test not modified) |

CERT-ARCH-5 (`mutate.py` counts expected failures as kills) is a test-infrastructure finding described in `ARCHITECTURE_CODE_QUALITY.md`. Suggested fixes: see `ARCHITECTURE_CODE_QUALITY.md` §5.

Why CERT-ARCH-1 is P2 and not P1: there is no data loss and no wrong numbers. Memory only grows on desktop and only with repeated sheet renders. However, a normal editing session revisits sheets many times. For example, 100 sheet renders of a 150-row month is about 500 MB, which risks tab slowdown or out-of-memory over long sessions.

## 5. NOT VERIFIED

- Real Google Drive / OAuth latency and throughput. Only the in-process fake Drive (zero network latency) was measured.
- Numbers on an idle machine. Load average was never below 25 during measurement, so the absolute timings are upper bounds.
- Real low-end mobile hardware. "mobile-*" projects are device emulation on an M4.
- Heap on Firefox/WebKit. CDP is Chromium-only, so CERT-ARCH-1 is measured on desktop Chromium only. The cause (the jQuery/DataTables handler pattern) is engine-independent but was not measured there.
- The 5,000-row screens run on desktop Chromium only (minutes per run).
