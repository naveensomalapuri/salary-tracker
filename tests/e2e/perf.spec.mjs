// Performance measurements with generous regression budgets (desktop Chromium only, fake Drive,
// synthetic data). Results go to $PERF_OUT (default test-results/perf.json) for the report.
// Budgets catch regressions; they are not targets.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const OUT = process.env.PERF_OUT || 'test-results/perf.json';
// Budgets were set on a developer laptop. Shared CI runners (2 vCPU) measured ~2–5× slower — the
// first GitHub run took 10.1 s for the 1,500-row stress sheet that renders in ~2.1 s locally — so
// on CI every budget is scaled (default 3×). The budgets only catch gross regressions there; the
// numbers in docs/engineering/evidence/ come from local runs.
const SCALE = Number(process.env.PERF_BUDGET_SCALE || (process.env.CI ? 3 : 1));
const budget = ms => ms * SCALE;
const results = {};
const record = (k, v) => { results[k] = Math.round(v * 10) / 10; };
test.afterAll(() => { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(results, null, 2)); });

function bigMonth(m, y, n) {
  const cats = ['Food', 'Transport', 'Shopping', 'Health', 'Bills', 'Fun', 'Education', 'Travel'];
  const variable = Array.from({ length: n }, (_, i) => ({ _id: `v${i}`, sno: i + 1, source: `Item ${i}`, date: '2026-03-02', category: cats[i % 8], subcategory: '',
    paymentMode: 'UPI', accountUsed: 'Bank', description: `Synthetic row ${i}`, amount: String((i % 97) * 13 + 0.25), month: m, status: i % 5 ? 'Paid' : 'Pending', remarks: '' }));
  return { ...masterTemplate(), _month: m, _year: y, income: [{ _id: 'i1', source: 'Salary', amount: '150000', status: 'Paid' }], variable,
    fixed: Array.from({ length: 20 }, (_, i) => ({ _id: `f${i}`, source: `Bill ${i}`, amount: '1500', status: 'Paid', category: 'Bills' })) };
}
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

test.describe.configure({ mode: 'serial' });
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop-chromium', 'measured on desktop Chromium only'); });

test('PERF-01 load, sign-in and dashboard with a 1,500-row month', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', bigMonth('March', 2026, 1500));
  const t0 = Date.now();
  await app.open();
  await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
  record('splash_ready_ms', Date.now() - t0);
  await page.waitForLoadState('load');
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    if (n) return { dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd };
    const t = performance.timing;   // fallback where Navigation Timing L2 has no entry
    return { dcl: t.domContentLoadedEventEnd - t.navigationStart, load: t.loadEventEnd - t.navigationStart };
  });
  if (nav.dcl > 0) record('dom_content_loaded_ms', nav.dcl);
  if (nav.load > 0) record('load_event_ms', nav.load);
  const t1 = Date.now();
  await app.signIn(); await app.waitLoaded();
  record('signin_to_month_loaded_ms', Date.now() - t1);
  const dash = await page.evaluate(() => { const s = performance.now(); for (let i = 0; i < 10; i++) switchTab('dashboard'); return (performance.now() - s) / 10; });
  record('dashboard_render_1500_rows_ms', dash);
  expect(dash).toBeLessThan(budget(500));
  const heap = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null);
  if (heap !== null) record('js_heap_mb_1500_rows', heap);
});

test('PERF-02 1,500-row Variable sheet render, filter, and month switch', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', bigMonth('March', 2026, 1500));
  drive.put('April-2026_Salary_Tracker.json', bigMonth('April', 2026, 200));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const t0 = Date.now();
  await app.tab('Variable');
  record('variable_sheet_1500_rows_ms', Date.now() - t0);
  expect(Date.now() - t0).toBeLessThan(budget(5000));
  const f0 = Date.now();
  await page.locator('#sectionFilter').fill('transport');
  await expect(page.locator('#content')).toContainText(/of 1,?500|188|187/);
  record('filter_1500_rows_ms', Date.now() - f0);
  const m0 = Date.now();
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: 'Apr' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('#monthDisplay')).toContainText('April');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();   // switching never auto-loads (by design)
  await app.waitLoaded();
  record('month_switch_ms', Date.now() - m0);
});

test('PERF-03 Insights with 11 earlier months of 300 rows each', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  for (let i = 0; i < 12; i++) {
    const idx = 2026 * 12 + 2 - 11 + i;
    const m = MONTHS[idx % 12], y = Math.floor(idx / 12);
    drive.put(`${m}-${y}_Salary_Tracker.json`, bigMonth(m, y, 300));
  }
  drive.put('Salary_Tracker_Plan.json', { _schema: 1, budgets: { sections: { variable: '40000' }, categories: [{ name: 'Food', limit: '5000' }] }, goals: [] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const t0 = Date.now();
  await app.tab('Insights');
  await page.locator('.seg-btn', { hasText: '12 months' }).click();
  await expect(page.locator('.trend-chart svg rect.bar')).toHaveCount(36);
  record('insights_first_open_12_months_ms', Date.now() - t0);
  const again = await page.evaluate(() => { const s = performance.now(); for (let i = 0; i < 10; i++) switchTab('insights'); return (performance.now() - s) / 10; });
  record('insights_rerender_cached_ms', again);
  expect(again).toBeLessThan(budget(300));
  record('insights_drive_downloads', drive.log.filter(l => l.kind === 'download').length);
});

test('PERF-04 realistic month (150 variable rows): sheet render incl. DataTables', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', bigMonth('March', 2026, 150));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const t0 = Date.now();
  await app.tab('Variable');
  await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  record('variable_sheet_150_rows_ms', Date.now() - t0);
  expect(Date.now() - t0).toBeLessThan(budget(1500));
  const sync = await page.evaluate(() => { const s = performance.now(); renderSheet(document.getElementById('content'), 'variable', 'Variable Expenses'); return performance.now() - s; });
  record('variable_sheet_150_rows_html_ms', sync);
});
