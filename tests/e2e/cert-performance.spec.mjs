// Certification audit (Technical Integrity, Performance & Release Council, CERT-ARCH-*).
// Performance measurements and memory/leak probes against the fake Google Drive (synthetic data
// only — not proof of real Drive latency). Every timing is taken INSIDE the page with
// performance.now(), repeated RUNS times, and the median is reported. Results are written to
// $CERT_PERF_DIR/cert-perf-<project>.json (default test-results/).
//
// The shared `app` fixture fixes the clock with page.clock.setFixedTime(), and Playwright's clock
// replaces window.performance with a fake (performance.now has 1 ms resolution and
// getEntriesByType('navigation') is empty — see evidence arch-clock-probe.txt). Timing tests here
// therefore use `openReal()`: the same fake Drive and settings, but the browser's REAL clock, and
// file names for the machine's current month.
//
// Budgets here are deliberately generous regression tripwires (×PERF_BUDGET_SCALE on CI, like
// tests/e2e/perf.spec.mjs); they are not targets. Defects are marked test.fail('CERT-ARCH-n ...').
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, masterTemplate, MASTER_ID, FOLDER_ID } from './fake-google.mjs';

const DIR = process.env.CERT_PERF_DIR || 'test-results';
const RUNS = Number(process.env.CERT_PERF_RUNS || 5);
const SCALE = Number(process.env.PERF_BUDGET_SCALE || (process.env.CI ? 3 : 1));
const budget = ms => ms * SCALE;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const results = {};
let projectName = 'unknown';
const record = (k, v) => { results[k] = typeof v === 'number' ? Math.round(v * 10) / 10 : v; };
test.afterAll(() => {
  if (!Object.keys(results).length) return;
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, `cert-perf-${projectName}.json`);
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
  fs.writeFileSync(file, JSON.stringify({ ...prev, ...results }, null, 2));
});
test.beforeEach(({}, info) => { projectName = info.project.name; });

// Real-clock app: fake Google + fake Drive, no page.clock (so performance.* is the browser's own)
const NOW = new Date();
const CUR = { month: NOW.getMonth(), year: NOW.getFullYear() };
const shift = (k) => { const idx = CUR.year * 12 + CUR.month + k; return { month: ((idx % 12) + 12) % 12, year: Math.floor(idx / 12) }; };
const NEXT = shift(1);
const fileOf = ({ month, year }) => `${MONTHS[month]}-${year}_Salary_Tracker.json`;
async function openReal(page, drive) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await drive.attach(page);
  await page.addInitScript(({ master, folder }) => {
    localStorage.setItem('st_master_id', master);
    localStorage.setItem('st_folder_id', folder);
    localStorage.setItem('st_client_id', 'test-client.apps.googleusercontent.com');
  }, { master: MASTER_ID, folder: FOLDER_ID });
  await page.goto('/');
  return errors;
}
async function signInReal(page) {
  await page.getByRole('button', { name: /Continue with Google/ }).click();
  await expect(page.locator('#app')).toHaveClass(/visible/);
  await expect(page.locator('#fileStatus')).toHaveClass(/linked/);
}

const ACCTS = ['SBI CC', 'ICICI CC', 'HDFC Savings', 'Axis Savings', 'Cash'];
// Synthetic month with n Variable rows spread over 8 categories, 5 accounts and 3 statuses.
function bigMonth(m, y, n) {
  const cats = ['Food', 'Transport', 'Shopping', 'Health', 'Bills', 'Fun', 'Education', 'Travel'];
  const variable = Array.from({ length: n }, (_, i) => ({ _id: `v${i}`, sno: i + 1, source: `Item ${i}`, date: `${y}-03-02`, category: cats[i % 8], subcategory: '',
    paymentMode: 'UPI', accountUsed: ACCTS[i % 5], description: `Synthetic row ${i}`, amount: String((i % 97) * 13 + 0.25), month: m,
    status: i % 5 ? 'Paid' : (i % 10 ? 'Pending' : 'Delayed'), remarks: '' }));
  return { ...masterTemplate(), _month: m, _year: y, income: [{ _id: 'i1', source: 'Salary', amount: '150000', status: 'Paid' }], variable,
    fixed: Array.from({ length: 20 }, (_, i) => ({ _id: `f${i}`, source: `Bill ${i}`, amount: '1500', status: 'Paid', category: 'Bills', accountUsed: ACCTS[i % 5] })) };
}
const PLAN = { _schema: 1, budgets: { sections: { variable: '40000' }, categories: [{ name: 'Food', limit: '5000' }] }, goals: [],
  accounts: ACCTS.map(name => ({ name, kind: /CC/.test(name) ? 'Credit card' : 'Bank account' })) };

// Median of RUNS synchronous calls, measured in the page
async function timeInPage(page, fnSrc, runs = RUNS) {
  return page.evaluate(({ src, runs }) => {
    const f = new Function(src), xs = [];
    for (let i = 0; i < runs; i++) { const s = performance.now(); f(); xs.push(performance.now() - s); }
    xs.sort((a, b) => a - b);
    return { median: xs[xs.length >> 1], min: xs[0], max: xs[xs.length - 1], runs: xs.length };
  }, { src: fnSrc, runs });
}
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
const chromiumOnly = info => test.skip(!/chromium/.test(info.project.name), 'CDP heap measurements need Chromium');
async function heapMB(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  await cdp.detach();
  return usedSize / 1048576;
}
// Programmatic month switch + load (same calls as the month picker's Apply and the Load button)
async function switchMonth(page, month, year) {
  return page.evaluate(async ({ month, year }) => {
    const s = performance.now();
    pickerMonth = { month, year };
    await applyMonth();
    await loadOrCreateCurrentMonth();
    return performance.now() - s;
  }, { month, year });
}
async function waitTableEnhanced(page) {
  await page.waitForFunction(() => {
    const t = document.querySelector('#content #dataTable');
    return !t || !t.querySelector('tr[data-id]') || !!t.closest('.dataTables_wrapper');
  });
}
// current month (real clock) with curRows Variable rows, next month with nextRows
function seedBig(drive, curRows = 1500, nextRows = 5000) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(fileOf(CUR), bigMonth(MONTHS[CUR.month], CUR.year, curRows));
  drive.put(fileOf(NEXT), bigMonth(MONTHS[NEXT.month], NEXT.year, nextRows));
  drive.put('Salary_Tracker_Plan.json', PLAN);
}

test.describe.configure({ mode: 'serial', timeout: 120_000 });   // shared machines: page start-up alone took >30 s under load

test('CPERF-01 initial page load (navigation timing, median of 3 loads)', async ({ page, drive }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const dcl = [], load = [], fcp = [];
  await openReal(page, drive);
  for (let i = 0; i < 3; i++) {
    if (i > 0) await page.reload();
    await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
    await page.waitForFunction(() => { const n = performance.getEntriesByType('navigation')[0]; return n && n.loadEventEnd > 0; });
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      const p = performance.getEntriesByName('first-contentful-paint')[0];
      return { dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, fcp: p ? p.startTime : null };
    });
    dcl.push(nav.dcl); load.push(nav.load); if (nav.fcp) fcp.push(nav.fcp);
  }
  record('browser', `${page.context().browser()?.browserType().name()} ${page.context().browser()?.version()}`);
  record('load_dcl_ms_median', median(dcl)); record('load_event_ms_median', median(load));
  record('load_samples', { dcl: dcl.map(Math.round), load: load.map(Math.round), fcp: fcp.map(Math.round) });
  if (fcp.length) record('first_contentful_paint_ms_median', median(fcp));
  expect(median(load)).toBeLessThan(budget(3000));
});

test('CPERF-02 sign-in to month loaded (in-page timing, 3 fresh sign-ins, 1,500 rows)', async ({ page, drive }) => {
  seedBig(drive, 1500, 10);
  const xs = [];
  const errors = await openReal(page, drive);
  for (let i = 0; i < 3; i++) {
    if (i > 0) await page.reload();
    await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
    await page.evaluate(() => {
      const el = document.getElementById('fileStatus');
      window.__linkedAt = null;
      new MutationObserver(() => { if (!window.__linkedAt && el.classList.contains('linked')) window.__linkedAt = performance.now(); })
        .observe(el, { attributes: true });
      window.__t0 = performance.now();
      [...document.querySelectorAll('button')].find(b => /Continue with Google/.test(b.textContent)).click();
    });
    await expect(page.locator('#fileStatus')).toHaveClass(/linked/);
    xs.push(await page.evaluate(() => window.__linkedAt - window.__t0));
  }
  record('signin_to_month_loaded_ms_median', median(xs));
  record('signin_samples', xs.map(Math.round));
  expect(median(xs)).toBeLessThan(budget(3000));
  expect(errors).toEqual([]);
});

for (const rows of [1500, 5000]) {
  test(`CPERF-03 core screens with a ${rows}-row month: Dashboard, Accounts, sheet, filter, export`, async ({ page, drive }, info) => {
    test.skip(rows > 2000 && info.project.name !== 'desktop-chromium', '5,000 rows: desktop Chromium only (minutes per run)');
    test.setTimeout(rows > 2000 ? 420_000 : 360_000);   // each sheet render leaks (CERT-ARCH-1): later samples slow down, most on Firefox
    seedBig(drive, rows, 10);
    const errors = await openReal(page, drive); await signInReal(page);
    // the plan (account list) is read lazily: open Accounts once so it is loaded before timing
    await page.locator('.tab-btn', { hasText: 'Accounts' }).first().click();
    await expect(page.locator('#content')).toContainText('Expenses by account');
    await expect(page.locator('#content')).not.toContainText('Reading your account list');
    const tag = `_${rows}`;
    const dash = await timeInPage(page, "switchTab('dashboard')");
    record('dashboard_render_ms' + tag, dash.median);
    const totals = await timeInPage(page, 'computeTotals()');
    record('computeTotals_ms' + tag, totals.median);
    const acctCalc = await timeInPage(page, 'accountTotals()');
    record('accountTotals_ms' + tag, acctCalc.median);
    const acct = await timeInPage(page, "switchTab('accounts')");
    record('accounts_render_ms' + tag, acct.median);
    expect(dash.median).toBeLessThan(budget(rows > 2000 ? 1500 : 500));
    expect(acct.median).toBeLessThan(budget(rows > 2000 ? 1500 : 500));

    const mobile = await page.evaluate(() => isMobileView());
    record('mobile_layout' + tag, mobile);
    // Sheet: synchronous HTML build, then (desktop) the deferred DataTables enhancement
    await page.evaluate(() => switchTab('variable'));
    await waitTableEnhanced(page);
    const sheetSync = await timeInPage(page, "renderSheet(document.getElementById('content'), 'variable', 'Variable Expenses')", 3);
    record('variable_sheet_html_ms' + tag, sheetSync.median);
    const full = [];
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => switchTab('dashboard'));
      full.push(await page.evaluate(() => new Promise(res => {
        const s = performance.now(); switchTab('variable');
        const done = () => { const tb = document.querySelector('#content #dataTable');
          if (isMobileView() || (tb && tb.closest('.dataTables_wrapper'))) res(performance.now() - s); else setTimeout(done, 5); };
        done();
      })));
    }
    record('variable_sheet_ready_ms' + tag, median(full));
    record('variable_sheet_ready_samples' + tag, full.map(Math.round));
    expect(median(full)).toBeLessThan(budget(rows > 2000 ? 60000 : 15000));   // tripwire only — see CERT-ARCH-2

    // Filter (view only): one applySectionFilter call = one keystroke in the filter box
    await waitTableEnhanced(page);
    const fx = [];
    for (let i = 0; i < 3; i++) {
      fx.push(await page.evaluate(() => { const s = performance.now(); applySectionFilter('variable', 'transport'); return performance.now() - s; }));
      await page.evaluate(() => applySectionFilter('variable', ''));
    }
    record('filter_one_keystroke_ms' + tag, median(fx));
    record('filter_samples' + tag, fx.map(Math.round));
    // Transport = rows with i % 8 === 1: 1,500 rows → floor(1498/8)+1 = 188; 5,000 → floor(4998/8)+1 = 625
    await page.evaluate(() => applySectionFilter('variable', 'transport'));
    await expect(page.locator('#filterCount')).toHaveText(`Showing ${rows === 1500 ? 188 : 625} of ${rows}`);
    await page.evaluate(() => applySectionFilter('variable', ''));

    // Excel export generation (SheetJS workbook build + writeFile → browser download)
    const dl = [];
    for (let i = 0; i < 3; i++) {
      const [download, ms] = await Promise.all([
        page.waitForEvent('download'),
        page.evaluate(() => { const s = performance.now(); exportExcel(); return performance.now() - s; }),
      ]);
      dl.push(ms);
      if (i === 0) record('export_filename' + tag, download.suggestedFilename());
    }
    record('excel_export_ms' + tag, median(dl));
    expect(median(dl)).toBeLessThan(budget(rows > 2000 ? 8000 : 3000));
    if (/chromium/.test(info.project.name)) record('js_heap_mb_after_screens' + tag, await heapMB(page));
    expect(errors).toEqual([]);
  });
}

test('CPERF-04 Insights with 11 earlier months (300 rows each): first open and cached re-render', async ({ page, drive }) => {
  test.setTimeout(120_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  for (let k = -11; k <= 0; k++) { const w = shift(k); drive.put(fileOf(w), bigMonth(MONTHS[w.month], w.year, 300)); }
  drive.put('Salary_Tracker_Plan.json', PLAN);
  const errors = await openReal(page, drive); await signInReal(page);
  const first = await page.evaluate(() => new Promise(res => {
    const s = performance.now(); switchTab('insights');
    const done = () => (history.state === 'ready' && document.querySelector('#content .trend-chart') ? res(performance.now() - s) : setTimeout(done, 5));
    done();
  }));
  record('insights_first_open_ms', first);
  await page.locator('.seg-btn', { hasText: '12 months' }).click();
  await expect(page.locator('.trend-chart svg rect.bar')).toHaveCount(36);
  const again = await timeInPage(page, "switchTab('insights')");
  record('insights_rerender_cached_ms', again.median);
  const acct = await timeInPage(page, "switchTab('accounts')");
  record('accounts_render_with_history_ms', acct.median);
  expect(again.median).toBeLessThan(budget(300));
  const downloads = drive.log.filter(l => l.kind === 'download').length;
  record('insights_drive_downloads', downloads);
  await page.evaluate(() => { for (let i = 0; i < 5; i++) switchTab('insights'); });
  expect(drive.log.filter(l => l.kind === 'download').length).toBe(downloads);   // cached re-renders read nothing
  expect(errors).toEqual([]);
});

test('CPERF-05 month switching 1,500-row month <-> 5,000-row month: median of 3 each way', async ({ page, drive }) => {
  test.setTimeout(180_000);
  seedBig(drive, 1500, 5000);
  const errors = await openReal(page, drive); await signInReal(page);
  const toBig = [], toSmall = [];
  for (let i = 0; i < 3; i++) {
    toBig.push(await switchMonth(page, NEXT.month, NEXT.year));
    await expect(page.locator('#monthDisplay')).toContainText(MONTHS[NEXT.month]);
    expect(await page.evaluate(() => data.variable.length)).toBe(5000);
    toSmall.push(await switchMonth(page, CUR.month, CUR.year));
    await expect(page.locator('#monthDisplay')).toContainText(MONTHS[CUR.month]);
    expect(await page.evaluate(() => data.variable.length)).toBe(1500);
  }
  record('month_switch_to_5000_ms_median', median(toBig));
  record('month_switch_to_1500_ms_median', median(toSmall));
  record('month_switch_samples', { to5000: toBig.map(Math.round), to1500: toSmall.map(Math.round) });
  expect(median(toBig)).toBeLessThan(budget(5000));
  expect(errors).toEqual([]);
});

// ── Memory / leak probes (Chromium: CDP forced GC + Runtime.getHeapUsage) ──

test('CPERF-06 heap after 30 month switches on the Dashboard stays bounded', async ({ page, drive }, info) => {
  chromiumOnly(info);
  test.setTimeout(240_000);
  seedBig(drive, 1500, 1500);
  const errors = await openReal(page, drive); await signInReal(page);
  await switchMonth(page, NEXT.month, NEXT.year); await switchMonth(page, CUR.month, CUR.year);   // warm-up
  const samples = [await heapMB(page)];
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 5; i++) { await switchMonth(page, NEXT.month, NEXT.year); await switchMonth(page, CUR.month, CUR.year); }
    samples.push(await heapMB(page));
  }
  record('heap_dashboard_month_switch_mb', samples.map(x => Math.round(x * 10) / 10));
  expect(samples[3] - samples[0]).toBeLessThan(5);   // a 1,500-row month is ~1–2 MB; 30 switches must not keep them
  expect(errors).toEqual([]);
});

// CERT-ARCH-1: renderSheetTable() replaces #content with a new table and DataTables is only
// destroyed when the SAME element is re-initialised, so every sheet render on desktop (tab visit,
// add/delete row, month load) leaves the old instance's FixedHeader/scrollX window handlers
// behind; they keep the detached table (all rows + inputs) alive.
const windowHandlers = page => page.evaluate(() => {
  const ev = (typeof $ !== 'undefined' && $._data(window, 'events')) || {};
  return { resize: (ev.resize || []).length, scroll: (ev.scroll || []).length };
});
test.fail('CERT-ARCH-1 leaving a desktop sheet never destroys its DataTables instance: window handlers and detached tables pile up', async ({ page, drive }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'desktop table view + CDP heap: desktop Chromium only');
  test.setTimeout(180_000);
  seedBig(drive, 150, 10);   // a realistic month (150 Variable rows)
  await openReal(page, drive); await signInReal(page);
  const visit = async () => { await page.evaluate(() => switchTab('variable')); await waitTableEnhanced(page);
    await page.evaluate(() => switchTab('dashboard')); };
  await visit();
  const h0 = await windowHandlers(page);
  const samples = [await heapMB(page)];
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 10; i++) await visit();
    samples.push(await heapMB(page));
  }
  const h1 = await windowHandlers(page);
  record('leak_150_rows_heap_mb_after_1_11_21_visits', samples.map(x => Math.round(x * 10) / 10));
  record('leak_150_rows_window_jquery_handlers', { after1: h0, after21: h1 });
  // Expected: the sheet is not on screen any more, so 20 more visits leave the number of window
  // handlers unchanged and the heap flat (< 5 MB growth after forced GC).
  expect.soft(h1).toEqual(h0);
  expect(samples[2] - samples[0]).toBeLessThan(5);
});

// Same leak through the edit workflow: each Delete re-renders the sheet (switchTab(currentTab)).
test.fail('CERT-ARCH-1 deleting rows on a desktop sheet adds window handlers on every re-render', async ({ page, drive }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'desktop table view only');
  seedBig(drive, 30, 10);
  await openReal(page, drive); await signInReal(page);
  await page.locator('.tab-btn', { hasText: 'Variable' }).first().click();
  await waitTableEnhanced(page);
  const h0 = await windowHandlers(page);
  for (const id of ['v0', 'v1', 'v2', 'v3', 'v4']) {
    await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
    await page.locator(`tr[data-id="${id}"] .delete-btn`).click();
    await page.locator('#confirmModal #confirmModalYes').click();               // delete from this month
    await expect(page.locator('#confirmModalTitle')).toHaveText('Also delete from Master?');
    await page.locator('#confirmModal #confirmModalNo').click();                // keep master.json
    await expect(page.locator(`tr[data-id="${id}"]`)).toHaveCount(0);
    await waitTableEnhanced(page);
  }
  expect(await page.evaluate(() => data.variable.length)).toBe(25);   // 30 − 5 deleted
  const h1 = await windowHandlers(page);
  record('leak_delete_5_rows_window_jquery_handlers', { before: h0, after: h1 });
  expect(h1).toEqual(h0);
});

// CERT-ARCH-2: the section filter looks each row up with data[key].find(...) — in the DataTables
// search callback (desktop, script.js registerTableFilter) and in the card loop (mobile,
// applySectionFilter) — one linear scan per row, so ONE keystroke costs O(n²) comparisons.
const FILTER_ROWS = 600;
test.fail('CERT-ARCH-2 one section-filter keystroke does O(n^2) row look-ups (600-row sheet)', async ({ page, drive }) => {
  test.setTimeout(120_000);
  seedBig(drive, FILTER_ROWS, 10);
  await openReal(page, drive); await signInReal(page);
  await page.evaluate(() => switchTab('variable')); await waitTableEnhanced(page);
  const r = await page.evaluate(() => {
    const arr = data.variable; let calls = 0;
    arr.find = function (fn, t) { return Array.prototype.find.call(this, (x, i, a) => { calls++; return fn.call(t, x, i, a); }); };
    const s = performance.now(); applySectionFilter('variable', 'transport'); const ms = performance.now() - s;
    delete arr.find;
    return { calls, ms, count: document.getElementById('filterCount').textContent };
  });
  record('filter_600_find_predicate_calls', r.calls);
  record('filter_600_keystroke_ms_instrumented', r.ms);
  // Transport = i % 8 === 1 → floor(598/8)+1 = 75 of 600 (the filter itself is correct)
  expect(r.count).toBe('Showing 75 of 600');
  // Expected (linear): a few passes over the rows — under 10 × 600 = 6,000 predicate calls.
  // Actual (quadratic): Σ(i+1) for i < 600 = 600 × 601 / 2 = 180,300.
  expect(r.calls).toBeLessThan(10 * FILTER_ROWS);
});

// CERT-ARCH-3: every "Account Used" <select> is built by accountOptionList(), which scans every
// row of Fixed/Semi Fixed/Variable/Unexpected/Next Month — once per CELL — so rendering a sheet
// is O(n²) (≈ 1.2 s of string building for 1,500 rows, ≈ 10 s for 5,000; see the report).
test.fail('CERT-ARCH-3 rendering a sheet re-scans every row once per Account Used cell (O(n^2) render)', async ({ page, drive }) => {
  test.setTimeout(120_000);
  seedBig(drive, 300, 10);
  await openReal(page, drive); await signInReal(page);
  await page.evaluate(() => switchTab('variable')); await waitTableEnhanced(page);
  const r = await page.evaluate(() => {
    const arr = data.variable; let scans = 0;
    arr.forEach = function (...a) { scans++; return Array.prototype.forEach.apply(this, a); };
    renderSheet(document.getElementById('content'), 'variable', 'Variable Expenses');
    delete arr.forEach;
    return { scans, rendered: document.querySelectorAll('#content [data-id]').length };
  });
  record('render_300_variable_full_scans', r.scans);
  expect(r.rendered).toBe(300);
  // Expected: the option list is built once per render (a handful of full scans at most).
  // Actual: one full scan of the 300 Variable rows per account cell (Account Used and Transfer To)
  // → 2 × 300 = 600 scans.
  expect(r.scans).toBeLessThan(10);
});

test('CPERF-07 historyCache, history and month data are released on sign-out', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  for (let i = 0; i < 4; i++) {
    const idx = 2026 * 12 + 2 - 3 + i;   // Dec 2025, Jan, Feb, Mar 2026 (fixed clock: 2026-03-04)
    drive.put(`${MONTHS[idx % 12]}-${Math.floor(idx / 12)}_Salary_Tracker.json`, bigMonth(MONTHS[idx % 12], Math.floor(idx / 12), 20));
  }
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect.poll(() => page.evaluate(() => historyCache.size)).toBe(3);   // Dec, Jan, Feb
  await page.evaluate(() => { for (let i = 0; i < 10; i++) switchTab('insights'); });
  expect(await page.evaluate(() => historyCache.size)).toBe(3);             // re-renders reuse the cache
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await app.confirm(true, 'Sign Out');
  await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
  expect(await page.evaluate(() => ({ cache: historyCache.size, data: Object.keys(data).length, hist: history.months.length })))
    .toEqual({ cache: 0, data: 0, hist: 0 });
  expect(app.consoleErrors).toEqual([]);
});
