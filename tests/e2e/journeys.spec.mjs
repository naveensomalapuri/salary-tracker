// Real user journeys in a real browser against the fake Drive. Data is synthetic.
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
const FEB = 'February-2026_Salary_Tracker.json';
// Screenshots go to test-results/ unless EVIDENCE_DIR is set (so test runs don't dirty tracked files)
const EVIDENCE = process.env.EVIDENCE_DIR || 'test-results/screenshots';

async function addEntry(page, app, tab, fields, { master = false } = {}) {
  await app.tab(tab);
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  for (const [name, value] of Object.entries(fields)) {
    const el = form.locator(`[name="${name}"]`);
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(value); else await el.fill(value);
  }
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await app.confirm(master, 'Also add to Master?');
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
}

async function save(page, drive) {
  const before = drive.log.filter(l => l.kind === 'update').length;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'update').length).toBeGreaterThan(before);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
}

test('J-01 month lifecycle: add income/expenses/savings/lending → dashboard → save → reload → export reconciles', async ({ page, drive, app }, info) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();

  await addEntry(page, app, 'Income', { source: 'Salary', amount: '85000.50', status: 'Paid' });
  await addEntry(page, app, 'Income', { source: 'Freelance', amount: '12000', status: 'Pending' });
  await addEntry(page, app, 'Variable', { source: 'Groceries', category: 'Food', amount: '4200.25', status: 'Paid' });
  await addEntry(page, app, 'Variable', { source: 'Cafe', category: 'food', amount: '0.10', status: 'Paid' });
  await addEntry(page, app, 'Variable', { source: 'Snacks', category: 'Food', amount: '0.20', status: 'Paid' });
  await addEntry(page, app, 'Unexpected', { source: 'Doctor', category: 'Medical', amount: '1500', status: 'Delayed' });
  await addEntry(page, app, 'Savings', { source: 'SIP', amount: '10000', status: 'Saved', targetAmount: '20000' });
  await addEntry(page, app, 'Lending', { personName: 'Friend', type: 'Lent', amount: '3000', returned: '1000', status: 'Partially Paid' });

  // Inline edit of a master row: Home Loan EMI paid (fixed, from master), Rent paid (semifixed)
  await app.tab('Fixed Exp');
  const mobile = await app.isMobile();
  // Desktop: DataTables is set up 50 ms after render and re-parents the table — wait for it
  // before typing, as a person would (avoids a timing flake seen under full-suite load)
  if (!mobile) await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  const first = mobile ? page.locator('.row-card').first() : page.locator('#dataTable tbody tr').first();
  if (mobile) await first.locator('summary').click();
  // Fixed money columns in order: Total Loan Amount(0), Amount(1), Pending Amount(2)
  const amountInput = first.locator('.money-input').nth(1);
  await amountInput.click(); await amountInput.fill('25,000'); await amountInput.press('Tab');
  await first.locator('select').last().selectOption('Paid');

  await app.tab('Dashboard');
  const text = await app.dashText();
  // Income 85000.50; expenses paid 25000 + 4200.25 + 0.30 = 29200.55; saved 10000
  // Net = 85000.50 − 29200.55 − 10000 = 45799.95
  // Projected = 97000.50 − (29200.55 + 1500) − (10000 + 0) = 56299.95
  expect(text).toContain('₹85,000.50');
  expect(text).toContain('₹29,200.55');
  expect(text).toContain('₹45,799.95');
  expect(text).toContain('₹56,299.95');
  expect(text).toMatch(/To Receive\s*₹2,000\.00/i);
  expect(text).toMatch(/Food[\s\S]*₹4,200\.55/i);   // Food + food merged
  await page.screenshot({ path: `${EVIDENCE}/J-01-dashboard-${info.project.name}.png`, fullPage: true });

  await save(page, drive);
  const stored = drive.content(MARCH);
  expect(stored.income.map(r => [r.source, r.amount, r.status])).toEqual([
    ['Employer Ltd', '', 'Pending'], ['Salary', '85000.5', 'Paid'], ['Freelance', '12000', 'Pending']]);
  expect(stored.fixed[0].amount).toBe('25000');
  expect(stored.lending[0].balance).toBe('2000');

  // Reload the page: everything comes back from "Drive"
  await page.reload(); await app.signIn(); await app.waitLoaded();
  expect(await app.dashText()).toContain('₹45,799.95');

  // Export reconciles with the dashboard
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export Excel/ }).click();
  const file = await (await dl).path();
  const b64 = fs.readFileSync(file).toString('base64');
  const sheet = await page.evaluate(b64 => {
    const wb = XLSX.read(b64, { type: 'base64' });
    return XLSX.utils.sheet_to_json(wb.Sheets.Dashboard, { header: 1, defval: '' });
  }, b64);
  const find = label => { for (const r of sheet) { const i = r.indexOf(label); if (i >= 0) return r[i + 1]; } };
  expect(find('Income Received (Paid)')).toBe(85000.5);
  expect(find('Total Expenses (Paid)')).toBe(29200.55);
  expect(find('Net Balance')).toBe(45799.95);
  expect(find('Projected Month-End')).toBe(56299.95);
  expect(find('To Receive')).toBe(2000);
  expect(app.consoleErrors).toEqual([]);
});

test('J-02 delete a row (month only) and the dashboard + stored file follow', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), variable: [
    { _id: 'v1', sno: 1, source: 'Groceries', amount: '500', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'Fuel', amount: '300', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  expect(await app.dashText()).toContain('₹800.00');
  await app.tab('Variable');
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row');
  await app.confirm(false, 'Also delete from Master?');
  await app.tab('Dashboard');
  expect(await app.dashText()).toMatch(/Total Expenses \(Paid\)\s*₹300\.00/i);
  await save(page, drive);
  expect(drive.content(MARCH).variable.map(r => [r.sno, r.source])).toEqual([[1, 'Fuel']]);
  expect(drive.content('master.json')).toEqual(masterTemplate());   // master untouched
});

test('J-03 add to master too: month-only fields are blanked in master', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await addEntry(page, app, 'Lending', { personName: 'Ravi', type: 'Borrowed', amount: '700', status: 'Delayed' }, { master: true });
  await expect.poll(() => drive.content('master.json').lending.length).toBe(1);
  const row = drive.content('master.json').lending[0];
  expect(row.personName).toBe('Ravi'); expect(row.amount).toBe(''); expect(row._id).toBe('');
  expect(row.status).toBe('');   // BUG-012: lending has no "Pending" status
});

test('J-04 save conflict: file changed on another device → warn; "No" keeps local edits unsaved', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => markDirty());
  drive.touch(MARCH, c => { c.income[0].amount = '999'; });
  await page.locator('#saveBtn').click();
  await app.confirm(false, 'File changed on Drive');
  expect(drive.content(MARCH).income[0].amount).toBe('999');
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await page.locator('#saveBtn').click();
  await app.confirm(true, 'File changed on Drive');
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('100');
});

test('J-05 save failure is reported and edits stay unsaved for retry', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, masterTemplate());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => markDirty());
  drive.failNext = { kind: 'upload', status: 503, times: Infinity };   // Drive stays down through the retries
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/, { timeout: 10_000 });
  expect(drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);   // saves are never retried
  drive.failNext = null;
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await expect(page.locator('#saveBtn')).toBeEnabled();
  await save(page, drive);
});

test('J-06 next-month carry-over: staged in Feb → appears in March as Pending; Feb marked Migrated', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), income: [{ _id: 'f1', source: 'Pay', amount: '1000', status: 'Paid' }],
    nextmonth: [{ _id: 'n1', source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged', date: '2026-02-27' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  const march = drive.content(MARCH);
  expect(march.variable).toHaveLength(1);
  expect(march.variable[0]).toMatchObject({ source: 'Late bill', amount: '450', status: 'Pending', _carriedFromId: 'n1' });
  // comparison panel shows last month
  await expect(page.locator('#content')).toContainText('Compared to February 2026');
  // reload: no duplicate
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(500);
  expect(drive.content(MARCH).variable).toHaveLength(1);
});

test('J-07 due-soon alerts on the dashboard', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  // today is fixed at 4 March 2026; master Home Loan is due on the 5th, Rent on the 1st
  await app.open(); await app.signIn(); await app.waitLoaded();
  const due = page.locator('.due-list');
  await expect(due).toContainText('Home Loan');
  await expect(due).toContainText('Due in 1 day');
  await expect(due).toContainText('Rent');
  await expect(due).toContainText('Overdue by 3 days');
});

test('J-08 invalid inline edit is rejected and the old value restored', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), lending: [{ _id: 'l1', sno: 1, personName: 'A', type: 'Lent', amount: '1000', returned: '0', status: 'Partially Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Lending');
  if (await app.isMobile()) await page.locator('.row-card[data-id="l1"] summary').click();
  const returned = app.row('l1').locator('.money-input').nth(1);
  await returned.click(); await returned.fill('0x10'); await returned.press('Tab');
  await expect(page.locator('#toast')).toContainText('valid number');
  await returned.click(); await returned.fill('1500'); await returned.press('Tab');
  await expect(page.locator('#toast')).toContainText("can't be more than Amount");
  await returned.click(); await returned.fill('250'); await returned.press('Tab');
  await expect(app.row('l1')).toContainText('₹750.00');
  expect(await page.evaluate(() => data.lending[0].returned)).toBe('250');
});

test('J-09 add-entry form validation', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const addBtn = page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true });
  await addBtn.click();
  await expect(page.locator('#toast')).toContainText('name / source');
  await page.locator('#addRowForm [name="source"]').fill('X');
  await page.locator('#addRowForm [name="amount"]').fill('0');
  await addBtn.click();
  await expect(page.locator('#toast')).toContainText('greater than 0');
  await expect(page.locator('#addRowModal')).toHaveClass(/open/);
  expect(await page.evaluate(() => data.variable.length)).toBe(0);
});

test('J-10 sign-out with unsaved changes asks first; "No" keeps the session', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => markDirty());
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.locator('#confirmModalBody')).toContainText('unsaved changes');
  await app.confirm(false);
  await expect(page.locator('#app')).toHaveClass(/visible/);
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await app.confirm(true);
  await expect(page.locator('#splash')).toBeVisible();
});

test('J-11 every tab renders without errors; screenshots for UX evidence', async ({ page, drive, app }, info) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open();
  await page.screenshot({ path: `${EVIDENCE}/J-11-splash-${info.project.name}.png` });
  await app.signIn(); await app.waitLoaded();
  for (const t of ['Income', 'Savings', 'Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected', 'Carry to Next Month', 'Lending', 'Dashboard']) {
    await app.tab(t);
    await expect(page.locator('#content')).not.toBeEmpty();
  }
  await app.tab('Fixed Exp');
  await page.screenshot({ path: `${EVIDENCE}/J-11-fixed-${info.project.name}.png`, fullPage: true });
  // Theme toggle persists
  await page.getByRole('button', { name: /Toggle day/ }).click();
  expect(await page.evaluate(() => localStorage.getItem('st_theme'))).toBe('night');
  await app.tab('Dashboard');
  await page.screenshot({ path: `${EVIDENCE}/J-11-dashboard-dark-${info.project.name}.png`, fullPage: true });
  // no horizontal overflow of the page itself
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(app.consoleErrors).toEqual([]);
});

test('J-12 delete also from master: unique match removed; ambiguous duplicates left alone', async ({ page, drive, app }) => {
  const master = masterTemplate();
  master.variable = [
    { sno: 1, source: 'Milk', category: 'Food', amount: '', status: 'Pending' },
    { sno: 2, source: 'Fuel', category: 'Car', amount: '', status: 'Pending' },
    { sno: 3, source: 'Fuel', category: 'Bike', amount: '', status: 'Pending' }];
  drive.put('master.json', master, { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), variable: [
    { _id: 'v1', sno: 1, source: 'Milk', category: 'Food', amount: '60', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'Fuel', category: 'Truck', amount: '500', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect.poll(() => drive.content('master.json').variable.map(r => [r.sno, r.source])).toEqual([[1, 'Fuel'], [2, 'Fuel']]);
  await app.deleteRow('v2');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect(page.locator('#toast')).toContainText("couldn't tell which one");
  expect(drive.content('master.json').variable).toHaveLength(2);
});

test('J-13 discard reloads the saved copy from Drive', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '5000'));
  expect(await app.dashText()).toContain('₹5,000.00');
  await page.getByRole('button', { name: /Discard/ }).click();
  await app.confirm(true, 'Discard Changes?');
  await expect(page.locator('#content')).toContainText('₹100.00');
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
});

test('J-14 master JSON editor refuses a malformed structure and saves a valid one', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, masterTemplate());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  const ed = page.locator('#masterJsonEditor');
  await expect(ed).not.toHaveValue('');
  await ed.fill('{"income": {"oops": 1}}');
  await page.getByRole('button', { name: /Save to Drive/ }).click();
  await expect(page.locator('#toast')).toContainText('"income" must be a list');
  expect(drive.content('master.json')).toEqual(masterTemplate());
  await ed.fill(JSON.stringify({ ...masterTemplate(), variable: [{ sno: 1, source: 'New', status: 'Pending' }] }));
  await page.getByRole('button', { name: /Save to Drive/ }).click();
  await expect.poll(() => drive.content('master.json').variable.length).toBe(1);
});

test('J-15 staged next-month entries and >7 categories: panels reconcile with the totals', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const variable = Array.from({ length: 10 }, (_, i) => ({ _id: 'v' + i, sno: i + 1, source: 'S' + i, category: 'Cat' + i, amount: String((i + 1) * 100 + 0.01), status: 'Paid' }));
  drive.put(MARCH, { ...masterTemplate(), variable,
    nextmonth: [{ _id: 'n1', source: 'Later', amount: '250.50', targetSection: 'Variable', status: 'Staged' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const text = await app.dashText();
  // Σ (i+1)*100 + 0.01 for i=0..9 = 5500.10 ; "Other" = Cat0+Cat1+Cat2 = 100.01+200.01+300.01 = 600.03
  expect(text).toMatch(/Total Expenses \(Paid\)\s*₹5,500\.10/i);
  expect(text).toContain('paid expenses, ₹5,500.10');
  expect(text).toMatch(/Other \(3\)\s*₹600\.03/);
  expect(text).toMatch(/Staged Entries\s*1\s*Total Amount\s*₹250\.50/i);
  expect(text).not.toContain('₹5,750.60');   // next month never added in
});
