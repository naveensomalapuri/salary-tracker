// Certification audit 2026-12-29 — Frontend Functional & Adversarial Council (CERT-FUNC-*).
// Real browser against the fake Google/Drive (tests/e2e/fake-google.mjs). Not proof of real
// Google OAuth / Drive behaviour. All names and amounts are invented; every expected value is
// worked out by hand in the comments (never by calling the function under test).
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json', APRIL = 'April-2026_Salary_Tracker.json';
const PLAN = 'Salary_Tracker_Plan.json';
const T0 = Date.parse('2026-03-04T10:00:00+05:30');
const month = (m, rows) => ({ ...masterTemplate(), _month: m, _year: 2026, income: [], savings: [], fixed: [], semifixed: [], ...rows });
const planWith = (extra = {}) => ({ _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [], ...extra });

// The fixture freezes Date.now(); rows added through the UI take their _id from Date.now(), so a
// test that adds several rows to one section moves the clock 1 s per add (a person can't add two
// rows in the same millisecond).
let tick = 0;
async function nextTick(page) { tick++; await page.clock.setFixedTime(new Date(T0 + tick * 1000)); }

async function openAdd(page, app, tab) {
  if (tab) await app.tab(tab);
  await page.locator('.add-entry-btn').click();
  await expect(page.locator('#addRowModal')).toHaveClass(/open/);
}
async function fillAdd(page, fields) {
  const form = page.locator('#addRowForm');
  for (const [name, value] of Object.entries(fields)) {
    const el = form.locator(`[name="${name}"]`);
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(value); else await el.fill(value);
  }
}
const addBtn = page => page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true });
async function save(page, drive, name = MARCH) {
  const before = drive.log.filter(l => l.kind === 'update' && l.name === name).length;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'update' && l.name === name).length).toBeGreaterThan(before);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
}
// A control of a data row in the desktop table or the (expanded) mobile card
async function rowCtl(page, app, id, css) {
  if (await app.isMobile()) {
    const c = page.locator(`.row-card[data-id="${id}"]`);
    if (!(await c.evaluate(e => e.open))) await c.locator('summary').click();
    return c.locator(css).first();
  }
  await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  return page.locator(`tr[data-id="${id}"]`).locator(css).first();
}
async function amountInput(page, app, id) {
  // money inputs in row order; Variable has a single money column (Amount)
  return rowCtl(page, app, id, '.money-input');
}
const stateOf = (page, expr) => page.evaluate(expr);

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 1. Add Entry: malformed / boundary amounts
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-01 add-entry amount matrix: Indian/Western grouping, ₹, spaces accepted; 1e5, -0, -5, 12abc, 1,5, 0x10, Infinity, 0.004, Arabic digits, > max refused', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  tick = 0;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  // [typed, expected stored string] — worked out by hand:
  const accepted = [
    ['1,00,000', '100000'],              // Indian grouping
    ['  12 ', '12'],                      // surrounding spaces
    ['₹50', '50'],                        // rupee sign
    ['₹ 1,234,567.891', '1234567.89'],    // Western grouping, 3rd decimal 1 → rounds down
    ['0.005', '0.01'],                    // half-up on the 3rd decimal: 0.005 → 1 paisa
    ['.5', '0.5'],
    ['5.', '5'],
    ['1000000000000', '1000000000000'],   // exactly MAX_AMOUNT (₹1,00,000 crore)
  ];
  const refused = [
    ['1e5', 'valid number'],              // exponent form
    ['-0', 'greater than 0'],
    ['-5', 'greater than 0'],
    ['12abc', 'valid number'],
    ['1,5', 'valid number'],
    ['0x10', 'greater than 0'],         // hex prefix: parseFloat reads 0 → caught by the >0 check
    ['Infinity', 'greater than 0'],       // toPaise(Infinity text) is 0 → caught by the >0 check first
    ['0.004', 'greater than 0'],          // rounds to 0 paise
    ['١٢٣', 'greater than 0'],             // Arabic-Indic digits are not read as a number
    ['1000000000000.01', 'too large'],
    ['', 'greater than 0'],
  ];
  for (const [typed, stored] of accepted) {
    await nextTick(page);
    await openAdd(page, app);
    await fillAdd(page, { source: `ok ${typed}`, amount: typed, status: 'Paid' });
    await addBtn(page).click();
    await app.confirm(false, 'Also add to Master?');
    await expect.poll(() => stateOf(page, () => data.variable.at(-1).amount)).toBe(stored);
  }
  for (const [typed, msg] of refused) {
    await openAdd(page, app);
    await fillAdd(page, { source: `bad ${typed}`, amount: typed, status: 'Paid' });
    await addBtn(page).click();
    await expect(page.locator('#toast'), `typed ${JSON.stringify(typed)}`).toContainText(msg);
    await expect(page.locator('#addRowModal')).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#addRowModal')).not.toHaveClass(/open/);
  }
  expect(await stateOf(page, () => data.variable.map(r => r.amount))).toEqual(accepted.map(a => a[1]));
  await save(page, drive);
  expect(drive.content(MARCH).variable.map(r => [r.source, r.amount])).toEqual(accepted.map(([t, s]) => [`ok ${t}`, s]));
  // Dashboard sums the stored values: 100000 + 12 + 50 + 1234567.89 + 0.01 + 0.5 + 5 + 1000000000000
  //   = 1,000,001,334,635.40  (all Paid → Expenses Paid)
  await app.tab('Dashboard');
  await expect(page.locator('#content')).toContainText('₹10,00,00,13,34,635.40');
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 2. Inline edit: malformed amounts (table on desktop, card on phones)
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-02 inline amount edit matrix: valid forms are normalised, invalid ones refused and the old value restored', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Tea', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const cases = [
    ['1,00,000', '100000', null],
    ['1e5', '100000', 'valid number'],      // refused → previous value kept
    ['  12 ', '12', null],
    ['₹50', '50', null],
    ['-5', '50', "can't be negative"],
    ['abc', '50', 'valid number'],
    ['0.001', '50', 'less than ₹0.01'],
    ['99999999999999', '50', 'too large'],
    ['-0', '0', null],                      // "-0" is a valid way to write zero → stored "0", never "-0"
    ['', '', null],                         // clearing an amount is allowed
  ];
  for (const [typed, expected, err] of cases) {
    const input = await amountInput(page, app, 'v1');
    await input.click(); await input.fill(typed); await input.press('Tab');
    if (err) await expect(page.locator('#toast')).toContainText(err);
    await expect.poll(() => stateOf(page, () => data.variable[0].amount)).toBe(expected);
    if (err) await expect(input).toHaveValue(expected === '' ? '' : `₹${Number(expected).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
  }
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 3. Adversarial text: HTML/script payloads, quotes, emoji, RTL, very long text
// ─────────────────────────────────────────────────────────────────────────────────────────────
const XSS = [
  '<img src=x onerror="window.__xss=1">',
  '"><svg onload=window.__xss=2>',
  "'-(window.__xss=3)-'",
  '</textarea><script>window.__xss=4</script>',
  '${window.__xss=5}{{7*7}}',
];
test('CF-03 HTML/script payloads in a hand-edited month and plan file are shown as text on every screen and never run', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const evilRow = (i, extra = {}) => ({ _id: `v${i}`, sno: i + 1, source: XSS[i % XSS.length], category: XSS[(i + 1) % XSS.length], subcategory: XSS[(i + 2) % XSS.length],
    paymentMode: XSS[(i + 3) % XSS.length], accountUsed: XSS[(i + 4) % XSS.length], description: XSS[i % XSS.length], amount: String(100 * (i + 1)), status: 'Paid', remarks: XSS[(i + 1) % XSS.length], ...extra });
  drive.put(MARCH, month('March', {
    income: [{ _id: 'i1', sno: 1, source: XSS[0], category: XSS[1], amount: '50000', status: 'Paid', remarks: XSS[3] }],
    variable: [evilRow(0), evilRow(1), evilRow(2), evilRow(3),
      // an _id crafted to break out of the inline onclick handler: must be regenerated on load
      evilRow(4, { _id: "x');window.__xss=6;('" })],
    unexpected: [evilRow(0, { _id: 'u1', status: XSS[2] })],
    lending: [{ _id: 'l1', sno: 1, personName: XSS[0], type: 'Lent', mode: XSS[1], amount: '1000', returned: '0', status: XSS[3], contactRelation: XSS[4] }],
    nextmonth: [{ _id: 'n1', sno: 1, source: XSS[1], category: XSS[0], amount: '10', targetSection: 'Variable', status: 'Staged' }],
    fixed: [{ _id: 'f1', sno: 1, source: XSS[2], loanNumber: XSS[0], amount: '5000', status: 'Paid', pendingAmount: '100000', interestRate: XSS[1], dateToPay: '5', transferTo: XSS[3] }],
  }));
  drive.put(PLAN, planWith({
    accounts: [{ id: 'a1', name: XSS[0], kind: 'Credit card', modes: [XSS[3]], aliases: [XSS[1]] }],
    budgets: { sections: { variable: '10' }, categories: [{ name: XSS[2], limit: '1' }] },
    goals: [{ id: 'g1', name: XSS[1], target: '1000', saved: '10', targetDate: '2027-01', monthly: '10' }],
  }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  for (const tab of ['Dashboard', 'Insights', 'Accounts', 'Income', 'Savings', 'Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected', 'Carry to Next Month', 'Lending']) {
    await app.tab(tab);
    if (await app.isMobile()) for (const s of await page.locator('.row-card summary').all()) await s.click();
    else await page.locator('#content details summary').evaluateAll(els => els.forEach(e => e.click()));
  }
  await app.tab('Variable');
  await page.getByRole('searchbox').fill('<img');                     // filter with markup
  await page.getByRole('searchbox').fill('');
  await app.tab('Insights');
  await expect(page.locator('#content')).toContainText(XSS[2]);         // budget category name shown as text
  await expect(page.locator('#content')).toContainText(XSS[1]);         // goal name shown as text
  await page.getByRole('button', { name: /Edit budgets/ }).click();
  await expect(page.locator('#budgetCatRows input').first()).toHaveValue(XSS[2]);
  await page.keyboard.press('Escape');
  await page.locator('.goal-card').getByRole('button', { name: /Update/ }).click();
  await expect(page.locator('#goalName')).toHaveValue(XSS[1]);
  await page.keyboard.press('Escape');
  await app.tab('Accounts');
  await expect(page.locator('#content')).not.toContainText('Reading your account list');
  await page.getByRole('button', { name: /Manage accounts/ }).first().click();
  await expect(page.locator('#accountRows input').first()).toHaveValue(XSS[0]);
  await page.keyboard.press('Escape');
  // delete confirm dialog shows the label as text
  await app.tab('Variable');
  const badId = await stateOf(page, () => data.variable[4]._id);
  expect(badId).toMatch(/^[\w-]+$/);                                    // regenerated
  await app.deleteRow(badId);
  await expect(page.locator('#confirmModalBody strong')).toHaveText(XSS[4]);
  await app.confirm(false);
  expect(await stateOf(page, () => window.__xss)).toBeUndefined();
  expect(await page.locator('img[src="x"], #content script, svg[onload]').count()).toBe(0);
  expect(app.consoleErrors).toEqual([]);
});

const LONG = 'Ω'.repeat(3000) + ' end';
const UNI = ['😀👨‍👩‍👧‍👦 Café ₹ naïve', 'مرحبا بالعالم ١٢٣', '\u202Eevil RTL override', 'Tab\tand  double  spaces', 'Zero\u200Bwidth', LONG];
test('CF-04 emoji, Arabic RTL, bidi override, zero-width and 3,000-char text added via the UI round-trip unchanged through Save + reload', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  tick = 100;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  for (const s of UNI) {
    await nextTick(page);
    await openAdd(page, app);
    await fillAdd(page, { source: s, category: s.slice(0, 20), remarks: s, amount: '1', status: 'Paid' });
    await addBtn(page).click();
    await app.confirm(false, 'Also add to Master?');
  }
  await save(page, drive);
  // stored text is exactly what was typed
  const stored = drive.content(MARCH).variable;
  expect(stored.map(r => r.source)).toEqual(UNI);
  expect(stored.map(r => r.remarks)).toEqual(UNI);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const ids = await stateOf(page, () => data.variable.map(r => r._id));
  expect(ids.length).toBe(UNI.length);
  expect(new Set(ids).size).toBe(UNI.length);
  const src = await rowCtl(page, app, ids[5], 'input[type="text"]');
  await expect(src).toHaveValue(LONG);
  // Dashboard category chart lists the long category (first 20 chars) without breaking the page
  await app.tab('Dashboard');
  await expect(page.locator('#content')).toContainText('Ω'.repeat(20));
  // phones: a 3,000-char name must not make the whole page scroll sideways
  await app.tab('Variable');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 4. Duplicate actions / rapid double clicks
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-05 double-clicks: Add adds one row; a double-click on a row Delete button deletes nothing (2nd click dismisses); Save uploads once; Apply + Load/Create creates one file', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  tick = 200;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [
    { _id: 'v1', sno: 1, source: 'A', amount: '10', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'B', amount: '20', status: 'Paid' },
    { _id: 'v3', sno: 3, source: 'C', amount: '30', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  // Add — double-click: exactly one month row (the master question is covered by CERT-FUNC-03)
  await nextTick(page);
  await openAdd(page, app, 'Variable');
  await fillAdd(page, { source: 'Double', amount: '5', status: 'Paid' });
  await addBtn(page).dblclick();
  await page.waitForTimeout(500);
  if (await page.locator('#confirmModal.open').count()) await app.confirm(false);
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['A', 'B', 'C', 'Double']);
  // Delete — double-click on the row's button: the 2nd click lands on the dialog backdrop and
  // answers "No" (safe: nothing deleted, nothing written)
  await app.tab('Variable');
  if (await app.isMobile()) {
    await page.locator('.row-card[data-id="v2"] summary').click();
    await page.locator('.row-card[data-id="v2"] .delete-btn-card').dblclick();
  } else {
    await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
    await page.locator('tr[data-id="v2"] .delete-btn').dblclick();
  }
  await page.waitForTimeout(500);
  if (await page.locator('#confirmModal.open').count()) await app.confirm(false);
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['A', 'B', 'C', 'Double']);
  // single click delete works
  await app.tab('Variable');
  await app.deleteRow('v2');
  await app.confirm(true, 'Delete Row');
  await app.confirm(false, 'Also delete from Master?');
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['A', 'C', 'Double']);
  // Save — double-click: one upload
  const updates = () => drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length;
  await page.locator('#saveBtn').dblclick();
  await expect.poll(updates).toBe(1);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  await page.waitForTimeout(300);
  expect(updates()).toBe(1);
  expect(drive.content(MARCH).variable.map(r => [r.sno, r.source])).toEqual([[1, 'A'], [2, 'C'], [3, 'Double']]);
  // Month: double-click Apply, then double-click Load / Create → exactly one April file
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: 'Apr' }).click();
  await page.getByRole('button', { name: 'Apply' }).dblclick();
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).dblclick();
  await app.waitLoaded();
  await page.waitForTimeout(300);
  expect(drive.byName(APRIL).length).toBe(1);
  expect(app.consoleErrors).toEqual([]);
});

test('CERT-FUNC-02 double-clicking "Yes" on "Delete Row" also answers "Also delete from Master?" with Yes — the row is removed from master.json without being asked', async ({ page, drive, app }) => {
  const m = masterTemplate(); m.variable = [{ sno: 1, source: 'Gym', category: 'Health', amount: '', status: 'Pending' }];
  drive.put('master.json', m, { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Gym', category: 'Health', amount: '1500', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await app.deleteRow('v1');
  await expect(page.locator('#confirmModalTitle')).toHaveText('Delete Row');
  await page.locator('#confirmModalYes').dblclick();
  await page.waitForTimeout(1500);
  expect(await stateOf(page, () => data.variable.length)).toBe(0);        // month delete: intended
  // Expected: the master question is still waiting for an explicit answer and master.json is untouched
  expect(drive.content('master.json').variable.map(r => r.source)).toEqual(['Gym']);
  await expect(page.locator('#confirmModal')).toHaveClass(/open/);
  await expect(page.locator('#confirmModalTitle')).toHaveText('Also delete from Master?');
});

test('CERT-FUNC-03 double-clicking "Add" in the Add Entry dialog answers "Also add to Master?" by itself (No on desktop/iPhone; YES on Pixel 7 → row written to master.json)', async ({ page, drive, app }) => {
  tick = 250;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await nextTick(page);
  await openAdd(page, app, 'Variable');
  await fillAdd(page, { source: 'Coffee', amount: '50', status: 'Paid' });
  await addBtn(page).dblclick();
  await page.waitForTimeout(1500);
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['Coffee']);
  const masterRows = drive.content('master.json').variable.map(r => r.source);
  console.log(`[CERT-FUNC-03 ${test.info().project.name}] master.json variable after double-click Add: ${JSON.stringify(masterRows)}`);
  // Expected: nothing written to master, and the question is still open for the user to answer
  expect(masterRows).toEqual([]);
  await expect(page.locator('#confirmModal')).toHaveClass(/open/);
  await expect(page.locator('#confirmModalTitle')).toHaveText('Also add to Master?');
});

test('CF-06 rapid tab switching (all 11 tabs, twice, no waits) and rapid theme toggling leave no errors and a consistent screen', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: Array.from({ length: 25 }, (_, i) => ({ _id: `v${i}`, sno: i + 1, source: `Item ${i}`, category: 'Food', amount: '10', status: 'Paid' })) }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const names = ['Dashboard', 'Insights', 'Accounts', 'Income', 'Savings', 'Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected', 'Carry to Next Month', 'Lending'];
  for (let k = 0; k < 2; k++) for (const n of names) await page.locator('.tab-btn', { hasText: n }).first().click({ noWaitAfter: true });
  await app.tab('Variable');
  await expect(page.locator('#content')).toContainText('Variable Expenses');
  await expect(page.locator('.tab-btn.active')).toHaveText('Variable');
  const toggle = page.getByRole('button', { name: /Toggle day/ });
  for (let i = 0; i < 7; i++) await toggle.click();
  // 7 toggles from day (default) → night
  expect(await page.evaluate(() => [document.body.classList.contains('day'), localStorage.getItem('st_theme')])).toEqual([false, 'night']);
  await page.waitForTimeout(200);
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 5. Save + reload, edit + delete, repeated deletion
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-07 edit one row, delete another, rename a third → Save → reload: Drive and screen match, sno renumbered, totals exact', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', {
    income: [{ _id: 'i1', sno: 1, source: 'Salary', amount: '50000', status: 'Paid' }],
    variable: [
      { _id: 'v1', sno: 1, source: 'Rice', category: 'Food', amount: '1000.10', status: 'Paid' },
      { _id: 'v2', sno: 2, source: 'Bus', category: 'Travel', amount: '200.20', status: 'Paid' },
      { _id: 'v3', sno: 3, source: 'Milk', category: 'Food', amount: '300.30', status: 'Pending' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const amt = await amountInput(page, app, 'v2');
  await amt.click(); await amt.fill('250.55'); await amt.press('Tab');
  await expect.poll(() => stateOf(page, () => data.variable[1].amount)).toBe('250.55');
  const st = await rowCtl(page, app, 'v3', 'select[onchange*="status"]');
  await st.selectOption('Paid');
  const src = await rowCtl(page, app, 'v3', 'input[type="text"]');
  await src.fill('Milk & Curd'); await src.press('Tab');
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row');
  await app.confirm(false, 'Also delete from Master?');
  // Expenses paid = 250.55 + 300.30 = 550.85; Net = 50000 − 550.85 = 49,449.15
  await app.tab('Dashboard');
  await expect(page.locator('#content')).toContainText('₹550.85');
  await expect(page.locator('#content')).toContainText('₹49,449.15');
  await save(page, drive);
  expect(drive.content(MARCH).variable.map(r => [r.sno, r._id, r.source, r.amount, r.status]))
    .toEqual([[1, 'v2', 'Bus', '250.55', 'Paid'], [2, 'v3', 'Milk & Curd', '300.30', 'Paid']]);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#content')).toContainText('₹49,449.15');
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['Bus', 'Milk & Curd']);
  expect(app.consoleErrors).toEqual([]);
});

test('CF-08 repeated deletion: delete every row of a section one by one, then add one → headers kept, sno 1, stored correctly', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  tick = 300;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { unexpected: Array.from({ length: 5 }, (_, i) => ({ _id: `u${i}`, sno: i + 1, source: `U${i}`, amount: '1', status: 'Paid' })) }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Unexpected');
  for (let i = 0; i < 5; i++) {
    await app.tab('Unexpected');
    await app.deleteRow(`u${i}`);
    await app.confirm(true, 'Delete Row');
    await app.confirm(false, 'Also delete from Master?');
    await expect(app.row(`u${i}`)).toHaveCount(0);
  }
  await expect(page.locator('#content')).toContainText('No entries yet');
  if (!(await app.isMobile())) await expect(page.locator('#dataTable th')).toContainText(['#', 'Source', 'Date', 'Category']);
  await nextTick(page);
  await openAdd(page, app);
  await fillAdd(page, { source: 'After wipe', amount: '7', status: 'Paid' });
  await addBtn(page).click();
  await app.confirm(false, 'Also add to Master?');
  await save(page, drive);
  expect(drive.content(MARCH).unexpected.map(r => [r.sno, r.source, r.amount])).toEqual([[1, 'After wipe', '7']]);
  expect(app.consoleErrors).toEqual([]);
});

test('CERT-FUNC-01 two rows sharing an _id (hand-edited / copied file): deleting or editing the SECOND row acts on the FIRST', async ({ page, drive, app }) => {
  // the second row is picked by position (after the fix it carries its own id, dup_2)
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [
    { _id: 'dup', sno: 1, source: 'First', amount: '100', status: 'Paid' },
    { _id: 'dup', sno: 2, source: 'Second', amount: '200', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  // Delete the second row (its own button)
  if (await app.isMobile()) {
    await page.locator('.row-card[data-id^="dup"]').nth(1).locator('summary').click();
    await page.locator('.row-card[data-id^="dup"]').nth(1).locator('.delete-btn-card').click();
  } else {
    await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
    await page.locator('tr[data-id^="dup"]').nth(1).locator('.delete-btn').click();
  }
  await expect(page.locator('#confirmModalBody strong')).toHaveText('Second');   // actual: "First"
  await app.confirm(true, 'Delete Row');
  await app.confirm(false);
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['First']);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 6. Month switching, refresh with unsaved changes, error recovery
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-09 month round trip: saved March edits survive a switch to April and back; "No" on the unsaved prompt keeps April edits', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  tick = 400;
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await nextTick(page);
  await openAdd(page, app, 'Variable');
  await fillAdd(page, { source: 'March only', amount: '111', status: 'Paid' });
  await addBtn(page).click(); await app.confirm(false, 'Also add to Master?');
  await save(page, drive);
  const pick = async (short, load = true) => {
    await page.locator('[title="Change Month"]').click();
    await page.locator('.month-chip', { hasText: short }).click();
    await page.getByRole('button', { name: 'Apply' }).click();
    if (load) { await page.getByRole('button', { name: /Load \/ Create Month File/ }).click(); await app.waitLoaded(); }
  };
  await pick('Apr');
  expect(await stateOf(page, () => data.variable.length)).toBe(0);
  expect(drive.content(APRIL).variable).toEqual([]);                    // created from master
  await nextTick(page);
  await openAdd(page, app, 'Variable');
  await fillAdd(page, { source: 'April unsaved', amount: '5', status: 'Paid' });
  await addBtn(page).click(); await app.confirm(false, 'Also add to Master?');
  await pick('Mar', false);
  await app.confirm(false, 'Unsaved Changes');
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['April unsaved']);
  await pick('Mar', false);
  await app.confirm(true, 'Unsaved Changes');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click(); await app.waitLoaded();
  expect(await stateOf(page, () => data.variable.map(r => r.source))).toEqual(['March only']);
  expect(drive.content(APRIL).variable).toEqual([]);                    // discarded April edit never written
  expect(app.consoleErrors).toEqual([]);
});

test('CF-10 closing / reloading the tab with unsaved changes triggers the browser "leave page?" prompt; without changes it does not', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Tea', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.type()); d.dismiss().catch(() => {}); });
  // no unsaved changes → reload without prompt
  await page.reload(); await app.signIn(); await app.waitLoaded();
  expect(dialogs).toEqual([]);
  await app.tab('Variable');
  const input = await amountInput(page, app, 'v1');
  await input.click(); await input.fill('150'); await input.press('Tab');
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => dialogs).toEqual(['beforeunload']);
});

test('CF-11 error recovery: a failed initial load can be retried (no duplicate file); Save fails (503) → edits kept, the retry saves once', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Tea', amount: '100', status: 'Paid' }] }));
  drive.failNext = { kind: 'list', status: 500, times: 4 };              // initial load fails (1 try + 3 retries)
  await app.open(); await app.signIn();
  await expect(page.locator('#toast')).toContainText('List failed: 500', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: /Load \/ Create Month File/ })).toBeVisible();
  await expect(page.locator('#fileStatus')).not.toHaveClass(/linked/);
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
  await app.waitLoaded();
  expect(drive.byName(MARCH).length).toBe(1);                           // never created a duplicate
  await app.tab('Variable');
  const input = await amountInput(page, app, 'v1');
  await input.click(); await input.fill('175'); await input.press('Tab');
  drive.failNext = { kind: 'upload', status: 503 };
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText('Save error');
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await expect(page.locator('#saveBtn')).toBeEnabled();
  expect(drive.content(MARCH).variable[0].amount).toBe('100');
  await save(page, drive);
  expect(drive.content(MARCH).variable[0].amount).toBe('175');
  expect(drive.log.filter(l => l.kind === 'update').length).toBe(1);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 7. Accounts: rapid changes and adversarial names
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-12 rapid Account Used changes (10 in a row) end on the last choice; Accounts tab reconciles with the Dashboard', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [
    { _id: 'v1', sno: 1, source: 'Fuel', amount: '1200', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'Food', amount: '800', status: 'Paid', accountUsed: 'SBI CC' }] }));
  drive.put(PLAN, planWith({ accounts: [{ id: 'a1', name: 'SBI CC', kind: 'Credit card' }, { id: 'a2', name: 'ICICI CC', kind: 'Credit card' }, { id: 'a3', name: 'HDFC Bank', kind: 'Bank account' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Accounts');
  await expect(page.locator('#content')).not.toContainText('Reading your account list');
  await app.tab('Variable');
  const sel = await rowCtl(page, app, 'v1', 'select[onchange*="accountUsed"]');
  const seq = ['SBI CC', 'ICICI CC', 'HDFC Bank', '', 'SBI CC', 'HDFC Bank', 'ICICI CC', '', 'SBI CC', 'ICICI CC'];
  for (const v of seq) await sel.selectOption(v);
  expect(await stateOf(page, () => data.variable[0].accountUsed)).toBe('ICICI CC');
  await app.tab('Accounts');
  const card = name => page.locator('.acct-card', { has: page.locator('.acct-name', { hasText: new RegExp(`^${name}$`) }) });
  // ICICI CC = 1200 (Fuel); SBI CC = 800 (Food); total paid 2000 matches the dashboard
  await expect(card('ICICI CC')).toContainText('₹1,200.00');
  await expect(card('SBI CC')).toContainText('₹800.00');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await expect(page.locator('.acct-recon')).toContainText('₹2,000.00');
  expect(app.consoleErrors).toEqual([]);
});

test('CF-13 account manager: markup refused, 40-char limit, whitespace-collapsed duplicates refused, emoji/RTL accepted, archive + rename round-trip', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Fuel', amount: '1200', status: 'Paid', accountUsed: 'Old Name' }] }));
  drive.put(PLAN, planWith({ accounts: [{ id: 'a1', name: 'Old Name', kind: 'Bank account' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Accounts');
  await expect(page.locator('#content')).not.toContainText('Reading your account list');
  await page.getByRole('button', { name: /Manage accounts/ }).first().click();
  const rows = page.locator('#accountRows .account-row');
  const err = page.locator('#accountsError');
  const saveBtn = page.getByRole('button', { name: 'Save accounts' });
  await page.getByRole('button', { name: 'Add account' }).click();
  await rows.nth(1).locator('input').fill('<b>Bold</b>');
  await saveBtn.click();
  await expect(err).toContainText('simple punctuation');
  await rows.nth(1).locator('input').fill('X'.repeat(60));
  await expect(rows.nth(1).locator('input')).toHaveValue('X'.repeat(40));   // maxlength
  await rows.nth(1).locator('input').fill('  old   name ');                // same as "Old Name" after trim/collapse/case
  await saveBtn.click();
  await expect(err).toContainText('listed twice');
  await rows.nth(1).locator('input').fill('💳 بطاقة Card');
  await rows.nth(0).locator('input').fill('New Name');                      // rename a1
  await rows.nth(0).getByRole('button', { name: 'Archive' }).click();
  await saveBtn.click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  const accts = drive.content(PLAN).accounts;
  expect(accts.map(a => [a.name, a.aliases || [], !!a.archived])).toEqual([['New Name', ['Old Name'], true], ['💳 بطاقة Card', [], false]]);
  // the Fuel expense saved under "Old Name" keeps counting for the renamed account
  await expect(page.locator('.acct-card', { has: page.locator('.acct-name', { hasText: /^New Name$/ }) })).toContainText('₹1,200.00');
  expect(drive.log.filter(l => l.kind === 'update' && l.name === MARCH)).toEqual([]);   // no month file rewritten
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 8. Budgets / goals editors with malformed amounts
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-14 budget and goal editors: 1e5, -5, abc refused with a reason; ₹ / Indian grouping accepted and shown exactly', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Rice', category: 'Food', amount: '1500', status: 'Paid' }] }));
  drive.put(PLAN, planWith());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await page.getByRole('button', { name: /Set budgets/ }).click();
  const err = page.locator('#budgetError');
  for (const [v, msg] of [['1e5', 'Enter an amount'], ['-5', 'Enter an amount|negative'], ['abc', 'Enter an amount'], ['99999999999999', 'Too large']]) {
    await page.locator('#bud-variable').fill(v);
    await page.getByRole('button', { name: 'Save budgets' }).click();
    await expect(err).toContainText(new RegExp(msg));
  }
  expect(drive.byName(PLAN)[0].version).toBe(1);                         // nothing written
  await page.locator('#bud-variable').fill('₹ 1,00,000');
  await page.locator('#budgetCatRows input').nth(0).fill('Food');
  await page.locator('#budgetCatRows input').nth(1).fill('1,000');
  await page.getByRole('button', { name: 'Save budgets' }).click();
  await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  // Variable: spent 1,500 of 1,00,000 → within; Food: spent 1,500 of 1,000 → over by 500
  await expect(page.locator('#content')).toContainText('Spent ₹1,500.00 of ₹1,00,000.00');
  await expect(page.locator('#content')).toContainText('Over by ₹500.00');
  // goal editor
  await page.getByRole('button', { name: /Add goal/ }).click();
  await page.locator('#goalName').fill('Trip 🏖️');
  for (const [target, saved, msg] of [['0', '', 'Target: Must be more than zero'], ['1e5', '', 'Target: Enter an amount'], ['5000', '-1', 'Saved so far: Enter an amount|negative']]) {
    await page.locator('#goalTarget').fill(target); await page.locator('#goalSaved').fill(saved);
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.locator('#goalError')).toContainText(new RegExp(msg));
  }
  await page.locator('#goalTarget').fill('₹50,000'); await page.locator('#goalSaved').fill('12,500.50');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#goalModal')).not.toHaveClass(/open/);
  // 12,500.50 of 50,000 → remaining 37,499.50
  await expect(page.locator('.goal-card')).toContainText('₹12,500.50');
  await expect(page.locator('.goal-card')).toContainText('₹37,499.50');
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 9. Section filter with unusual input
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-15 section filter treats regex / markup / emoji / RTL literally and never changes data', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [
    { _id: 'v1', sno: 1, source: 'Cafe (☕) [x]', amount: '10', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'مطعم', amount: '20', status: 'Paid' },
    { _id: 'v3', sno: 3, source: 'Plain', amount: '4200.55', status: 'Paid' },
    { _id: 'v4', sno: 4, source: 'a.*b', amount: '1', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const before = await stateOf(page, () => JSON.stringify(data));
  const f = page.getByRole('searchbox');
  const count = page.locator('#filterCount');
  for (const [q, n] of [['(☕)', 1], ['[x]', 1], ['.*', 1], ['مطعم', 1], ['<script>', 0], ['\\', 0], ['₹4,200.55', 1], ['4200.55', 1], ['CAFE', 1]]) {
    await f.fill(q);
    await expect(count).toHaveText(`Showing ${n} of 4`);
  }
  await f.fill('');
  expect(await stateOf(page, () => [JSON.stringify(data), hasChanges])).toEqual([before, false]);
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 10. Thousands of rows: responsiveness (desktop Chromium + Pixel 7 emulation)
// ─────────────────────────────────────────────────────────────────────────────────────────────
// amounts: row i = (i % 100) + 0.01. For N a multiple of 100: Σ = (N/100) × (0+1+…+99) + N × 0.01
//   = (N/100) × 4950 + N/100.  N=1000 → 49,510.00 · N=2000 → 99,020.00 · N=5000 → 2,47,550.00
// The last row (i = N−1, amount 99.01) is edited to 199.01 (+100) and then deleted (−199.01):
//   final = Σ − 99.01.  N=1000 → 49,410.99 · N=2000 → 98,920.99 · N=5000 → 2,47,450.99
const BIG = { 1000: ['₹49,510.00', '₹49,410.99'], 2000: ['₹99,020.00', '₹98,920.99'], 5000: ['₹2,47,550.00', '₹2,47,450.99'] };
async function bigSheet(page, drive, app, info, N) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: Array.from({ length: N }, (_, i) => ({ _id: `v${i}`, sno: i + 1, source: `Item-${i}-x`, category: `C${i % 10}`, amount: String((i % 100) + 0.01), status: 'Paid' })) }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#content')).toContainText(BIG[N][0]);
  const last = N - 1;
  let t = Date.now();
  await app.tab('Variable');
  await expect(app.row('v0')).toBeVisible();
  const renderMs = Date.now() - t;
  t = Date.now();
  await page.getByRole('searchbox').fill(`Item-${last}-x`);
  await expect(page.locator('#filterCount')).toHaveText(`Showing 1 of ${N}`);
  const filterMs = Date.now() - t;
  const input = await amountInput(page, app, `v${last}`);
  t = Date.now();
  await input.click(); await input.fill('199.01'); await input.press('Tab');
  await expect.poll(() => page.evaluate(i => data.variable[i].amount, last)).toBe('199.01');
  const editMs = Date.now() - t;
  t = Date.now();
  (await rowCtl(page, app, `v${last}`, '.delete-btn, .delete-btn-card')).click();   // card already open on phones
  await app.confirm(true, 'Delete Row'); await app.confirm(false);
  await expect(app.row(`v${last}`)).toHaveCount(0);
  await expect(page.locator('#filterCount')).toHaveText(`Showing 0 of ${N - 1}`);   // the filter stays applied
  const deleteMs = Date.now() - t;
  await app.tab('Dashboard');
  await expect(page.locator('#content')).toContainText(BIG[N][1]);
  const line = `[CF-PERF ${info.project.name}] rows=${N} renderMs=${renderMs} filterMs=${filterMs} editMs=${editMs} deleteMs=${deleteMs}`;
  console.log(line);
  info.annotations.push({ type: 'perf', description: line });
  return { renderMs, filterMs, editMs, deleteMs };
}
for (const N of [1000, 2000]) {
  test(`CF-16 ${N}-row Variable sheet: renders, filters, edits and deletes; totals stay exact (gross-slowness budgets)`, async ({ page, drive, app }, info) => {
    test.setTimeout(180_000);
    const r = await bigSheet(page, drive, app, info, N);
    // generous budgets — they only catch gross slowness (recorded numbers are in the evidence file)
    expect(r.filterMs).toBeLessThan(15_000);
    expect(r.editMs).toBeLessThan(15_000);
    expect(app.consoleErrors).toEqual([]);
  });
}
test('CERT-FUNC-05 a 5,000-row section (the restore limit) takes > 10 s to open and > 10 s per delete on desktop Chromium', async ({ page, drive, app }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'measured on desktop Chromium only (Pixel 7 emulation exceeds 120 s)');
  test.fail(true, 'CERT-FUNC-05: every row renders ~5 <select>s with ~25-30 options each and every delete re-renders the whole sheet + DataTables');
  test.setTimeout(240_000);
  const r = await bigSheet(page, drive, app, info, 5000);
  expect(r.renderMs).toBeLessThan(10_000);
  expect(r.deleteMs).toBeLessThan(10_000);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 11. Mobile card view specifics
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-17 mobile cards: editing amount/status/name updates the collapsed summary at once; lending balance recalculates', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', {
    variable: [{ _id: 'v1', sno: 1, source: 'Tea', category: 'Food', amount: '100', status: 'Pending' }],
    lending: [{ _id: 'l1', sno: 1, personName: 'Friend', type: 'Lent', amount: '1000', returned: '0', status: 'Partially Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  test.skip(!(await app.isMobile()), 'card view only on phones');
  await app.tab('Variable');
  const card = page.locator('.row-card[data-id="v1"]');
  await card.locator('summary').click();
  const amt = card.locator('.money-input');
  await amt.click(); await amt.fill('1,234.5'); await amt.press('Tab');
  await expect(card.locator('.row-card-amount')).toHaveText('₹1,234.50');
  await card.locator('select[onchange*="status"]').selectOption('Paid');
  await expect(card.locator('.row-card-status')).toHaveText('Paid');
  await card.locator('input[type="text"]').first().fill('Green tea');
  await card.locator('input[type="text"]').first().press('Tab');
  await expect(card.locator('.row-card-title')).toHaveText('Green tea');
  await app.tab('Lending');
  const lc = page.locator('.row-card[data-id="l1"]');
  await lc.locator('summary').click();
  const ret = lc.locator('.money-input').nth(1);
  await ret.click(); await ret.fill('250.25'); await ret.press('Tab');
  // balance = 1000 − 250.25 = 749.75
  await expect(lc.locator('.form-readonly')).toHaveText('₹749.75');
  expect(app.consoleErrors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 12. Confirm dialogs, toasts, settings, master editor edge cases
// ─────────────────────────────────────────────────────────────────────────────────────────────
test('CF-18 Discard: "No" keeps edits; a double-click discards nothing; "Yes" restores the Drive copy with one download', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { variable: [{ _id: 'v1', sno: 1, source: 'Tea', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const input = await amountInput(page, app, 'v1');
  await input.click(); await input.fill('999'); await input.press('Tab');
  const discard = page.locator('#syncBar').getByRole('button', { name: /Discard/ });
  await discard.click();
  await app.confirm(false, 'Discard Changes?');
  expect(await stateOf(page, () => data.variable[0].amount)).toBe('999');
  const downloads = () => drive.log.filter(l => l.kind === 'download' && l.name === MARCH).length;
  const d0 = downloads();
  // a double-click on Discard: the 2nd click lands on the dialog backdrop = "No" (safe)
  await discard.dblclick();
  await page.waitForTimeout(400);
  if (await page.locator('#confirmModal.open').count()) await app.confirm(false);
  expect(await stateOf(page, () => data.variable[0].amount)).toBe('999');
  await discard.click();
  await app.confirm(true, 'Discard Changes?');
  await app.waitLoaded();
  await expect.poll(() => stateOf(page, () => data.variable?.[0]?.amount)).toBe('100');
  await page.waitForTimeout(300);
  expect(downloads() - d0).toBe(1);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  expect(app.consoleErrors).toEqual([]);
});

test('CF-19 Master JSON editor: invalid JSON / wrong shape refused (nothing written); Cancel discards edits; a valid edit is saved once', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', {}));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  const ed = page.locator('#masterJsonEditor');
  await expect(ed).not.toHaveValue('');
  const original = await ed.inputValue();
  const saveBtn = page.getByRole('button', { name: /Save to Drive/ });
  for (const bad of ['{', '[]', '"text"', 'null', '{"income": "not an array"}', '{"income":[1,2]}']) {
    await ed.fill(bad);
    await saveBtn.click();
    await expect(page.locator('#toast')).toHaveClass(/error/);
    await expect(page.locator('#masterJsonModal')).toHaveClass(/open/);
  }
  expect(drive.log.filter(l => l.kind === 'update' && l.name === 'master.json')).toEqual([]);
  await page.locator('#masterJsonModal').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  await expect(ed).toHaveValue(original);
  const obj = JSON.parse(original); obj.variable = [{ sno: 1, source: 'Netflix 🎬', category: 'Fun', amount: '', status: 'Pending' }];
  await ed.fill(JSON.stringify(obj));
  await saveBtn.click();
  await expect(page.locator('#masterJsonModal')).not.toHaveClass(/open/);
  await page.waitForTimeout(300);
  expect(drive.log.filter(l => l.kind === 'update' && l.name === 'master.json').length).toBe(1);
  expect(drive.content('master.json').variable[0].source).toBe('Netflix 🎬');
});

test('CERT-FUNC-04 double-clicking "Save to Drive" in the Master JSON editor uploads master.json twice', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', {}));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  const ed = page.locator('#masterJsonEditor');
  await expect(ed).not.toHaveValue('');
  const obj = JSON.parse(await ed.inputValue()); obj.variable = [{ sno: 1, source: 'Gym', amount: '', status: 'Pending' }];
  await ed.fill(JSON.stringify(obj));
  await page.getByRole('button', { name: /Save to Drive/ }).dblclick();
  await expect(page.locator('#masterJsonModal')).not.toHaveClass(/open/);
  await page.waitForTimeout(800);
  const writes = drive.log.filter(l => l.kind === 'update' && l.name === 'master.json').length;
  console.log(`[CERT-FUNC-04 ${test.info().project.name}] master.json uploads after one double-click: ${writes}`);
  expect(writes).toBe(1);
});

test('CF-20 Settings: malformed IDs (quotes, URL, spaces, markup) refused and nothing stored; Escape closes without saving', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const ls = () => page.evaluate(() => [localStorage.getItem('st_master_id'), localStorage.getItem('st_folder_id')]);
  const before = await ls();
  await page.getByRole('button', { name: 'Settings' }).click();
  for (const bad of ["abc' or name contains '", 'https://drive.google.com/file/d/abcdefgh/view', 'has space1234', '<img>']) {
    await page.locator('#cfgMasterId').fill(bad);
    await page.locator('#settingsModal').getByRole('button', { name: /Save/ }).click();
    await expect(page.locator('#toast')).toContainText('Not saved');
    expect(await ls()).toEqual(before);
  }
  await page.locator('#cfgMasterId').fill('validID_123456');
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsModal')).not.toHaveClass(/open/);
  expect(await ls()).toEqual(before);
});

// FA-41 (F-26): the dashboard's Next Month panel counts and sums only Staged rows (hand-computed)
test('CERT-FA-41 Next Month panel: 3 Staged rows ₹100.50 + ₹200.25 + ₹0.05 = ₹300.80; Migrated rows are left out', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { nextmonth: [
    { _id: 'n1', sno: 1, source: 'A', amount: '100.50', targetSection: 'Variable', status: 'Staged' },
    { _id: 'n2', sno: 2, source: 'B', amount: '200.25', targetSection: 'Variable', status: 'staged ' },
    { _id: 'n3', sno: 3, source: 'C', amount: '0.05', targetSection: 'Fixed', status: 'Staged' },
    { _id: 'n4', sno: 4, source: 'D', amount: '999', targetSection: 'Variable', status: 'Migrated' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const panel = page.locator('.mini-grid', { hasText: 'Staged Entries' });
  await expect(panel.locator('.mini-stat', { hasText: 'Staged Entries' }).locator('.mini-value')).toHaveText('3');
  await expect(panel.locator('.mini-stat', { hasText: 'Total Amount' }).locator('.mini-value')).toHaveText('₹300.80');
});
