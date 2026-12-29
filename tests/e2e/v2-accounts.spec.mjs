// V2-20 account-wise consolidated expense totals, in a real browser against the fake Drive.
// Not proof of real Google Drive behaviour. Every amount is invented; expected totals are worked
// out by hand in the comments.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json', APRIL = 'April-2026_Salary_Tracker.json';
const FEB = 'February-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';
const ACCOUNTS = [{ name: 'SBI CC', kind: 'Credit card' }, { name: 'ICICI CC', kind: 'Credit card' }, { name: 'SBI Savings', kind: 'Bank account' }];
const planWith = (accounts = ACCOUNTS) => ({ _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts });
const month = (m, rows) => ({ ...masterTemplate(), _month: m, _year: 2026, fixed: [], semifixed: [], variable: [], unexpected: [], ...rows });
// The owner's example: SBI CC = Fixed 5,000 + Semi Fixed 8,000 + Variable 5,500 = 18,500
const march = () => month('March', {
  income:     [{ _id: 'i1', sno: 1, source: 'Salary', amount: '90000', status: 'Paid' }],
  fixed:      [{ _id: 'f1', sno: 1, source: 'Car EMI', amount: '5000', status: 'Paid', paymentAccount: 'SBI CC' }],
  semifixed:  [{ _id: 's1', sno: 1, source: 'Internet', amount: '8000', status: 'Paid', paymentAccount: 'SBI CC' }],
  variable:   [{ _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', date: '2026-03-02', amount: '5500', status: 'Paid', paymentAccount: 'SBI CC' },
               { _id: 'v2', sno: 2, source: 'Fuel', category: 'Travel', amount: '1200', status: 'Paid', paymentAccount: 'ICICI CC' },
               { _id: 'v3', sno: 3, source: 'Old entry', amount: '300', status: 'Paid' }],
  unexpected: [{ _id: 'u1', sno: 1, source: 'Doctor', amount: '800', status: 'Pending', paymentAccount: 'SBI Savings' },
               { _id: 'u2', sno: 2, source: 'Gift', amount: '0', status: 'Pending' }],
});
function seed(drive, { plan = planWith(), m = march() } = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, m);
  if (plan) drive.put(PLAN, plan);
}
const card = (page, name) => page.locator('.acct-card', { has: page.locator('.acct-name', { hasText: new RegExp(`^${name}$`) }) });
async function openAccounts(page, app) {
  await app.tab('Accounts');
  await expect(page.locator('#content')).toContainText('Expenses by account');
  await expect(page.locator('#content')).not.toContainText('Reading your account list');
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
async function pickMonth(page, short) {
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: short }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
}

test('ACC-01 one total per account across Fixed, Semi Fixed, Variable and Unexpected; reconciles with the Dashboard', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹18,500.00');     // 5,000 + 8,000 + 5,500
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('3 entries');
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹1,200.00');
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('₹0.00');
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('+ ₹800.00 to pay');
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹300.00');      // older entry with no account
  // 18,500 + 1,200 + 300 = 20,000 = Expenses Paid on the Dashboard
  await expect(page.locator('.acct-recon')).toContainText('₹20,000.00');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await app.tab('Dashboard');
  await expect(page.locator('#content')).toContainText('₹20,000.00');
  // the account's expenses, grouped by their original table, with each entry
  await openAccounts(page, app);
  await card(page, 'SBI CC').locator('summary').click();
  const body = card(page, 'SBI CC').locator('.acct-body');
  await expect(body.locator('.acct-group-head')).toHaveText([/Fixed Expenses\s*₹5,000\.00/, /Semi Fixed Expenses\s*₹8,000\.00/, /Variable Expenses\s*₹5,500\.00/]);
  await expect(body).toContainText('Groceries'); await expect(body).toContainText('2026-03-02 · Food');
  expect(app.consoleErrors).toEqual([]);
});

test('ACC-02 editing an amount, changing an account and deleting an expense update the totals at once', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const amount = await rowCtl(page, app, 'v1', '.money-input');
  await amount.click(); await amount.fill('6000'); await amount.press('Tab');
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹19,000.00');      // 5,000 + 8,000 + 6,000
  await app.tab('Variable');
  await (await rowCtl(page, app, 'v2', `select[onchange*="'paymentAccount'"]`)).selectOption('SBI CC');
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹20,200.00');      // + Fuel 1,200
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹0.00');
  await app.tab('Variable');
  await app.deleteRow('v3');
  await app.confirm(true, 'Delete Row');
  if (await page.locator('#confirmModal.open').count()) await app.confirm(false, 'Also delete from Master?');
  await openAccounts(page, app);
  // only the ₹0 pending "Gift" row is left without an account
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹0.00');
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('1 entry');
  await expect(page.locator('.acct-recon')).toContainText('₹20,200.00');                         // 19,000 + 1,200 + 0
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
});

test('ACC-03 totals follow the selected month', async ({ page, drive, app }) => {
  seed(drive);
  drive.put(APRIL, month('April', { variable: [{ _id: 'a1', sno: 1, source: 'Rent deposit', amount: '7777', status: 'Paid', paymentAccount: 'ICICI CC' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹1,200.00');
  await pickMonth(page, 'Apr');
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  await openAccounts(page, app);
  await expect(page.locator('#content')).toContainText('April 2026');
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹7,777.00');
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹0.00');
  await expect(page.locator('.acct-recon')).toContainText('₹7,777.00');
  // month by month: March's paid totals are read from Drive next to April's
  await expect(page.locator('.acct-trend')).toContainText('₹18,500.00');
});

test('ACC-04 assignments are saved to the month file in Drive (backward-compatible) and survive a reload', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await (await rowCtl(page, app, 'v3', `select[onchange*="'paymentAccount'"]`)).selectOption('ICICI CC');
  const before = drive.log.filter(l => l.kind === 'update').length;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'update').length).toBeGreaterThan(before);
  const stored = drive.content(MARCH);
  expect(stored.variable.map(r => [r.source, r.paymentAccount])).toEqual([['Groceries', 'SBI CC'], ['Fuel', 'ICICI CC'], ['Old entry', 'ICICI CC']]);
  expect('paymentAccount' in stored.unexpected[1]).toBe(false);   // untouched old rows are written exactly as they were
  expect(stored.unexpected[1]).toEqual({ _id: 'u2', sno: 2, source: 'Gift', amount: '0', status: 'Pending' });
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹1,500.00');      // 1,200 + 300
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹0.00');         // only the ₹0 "Gift" row
});

test('ACC-05 create accounts: saved to the plan file in Drive and offered in every expense table', async ({ page, drive, app }) => {
  seed(drive, { plan: null, m: month('March', { fixed: [{ _id: 'f1', sno: 1, source: 'Car EMI', amount: '5000', status: 'Paid' }] }) });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  const rows = page.locator('#accountRows .account-row');
  await rows.nth(0).locator('input').fill('SBI CC'); await rows.nth(0).locator('select').selectOption('Credit card');
  await page.getByRole('button', { name: 'Add account' }).click();
  await rows.nth(1).locator('input').fill('SBI Savings'); await rows.nth(1).locator('select').selectOption('Bank account');
  await page.getByRole('button', { name: 'Add account' }).click();
  await rows.nth(2).locator('input').fill('sbi cc');                                             // duplicate is refused
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsError')).toContainText('listed twice');
  await rows.nth(2).locator('.icon-btn').click();
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts).toEqual([{ name: 'SBI CC', kind: 'Credit card' }, { name: 'SBI Savings', kind: 'Bank account' }]);
  await expect(card(page, 'SBI CC')).toContainText('Credit card');
  for (const tab of ['Fixed Exp', 'Semi Fixed', 'Variable', 'Unexpected']) {
    await app.tab(tab);
    await page.getByRole('button', { name: /Add Entry/ }).click();
    await expect(page.locator('#addRowForm [name="paymentAccount"] option')).toContainText(['Select...', 'SBI CC', 'SBI Savings']);
    await page.keyboard.press('Escape');
  }
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && l.name === MARCH)).toEqual([]);   // month file untouched
});

test('ACC-06 master.json sync: an entry added to master keeps its account, and a new month created from master inherits it', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Fixed Exp');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  await form.locator('[name="source"]').fill('Gym membership');
  await form.locator('[name="amount"]').fill('1500');
  await form.locator('[name="paymentAccount"]').selectOption('SBI Savings');
  await form.locator('[name="status"]').selectOption('Paid');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await app.confirm(true, 'Also add to Master?');
  await expect.poll(() => (drive.content('master.json').fixed || []).map(r => [r.source, r.paymentAccount, r.amount]))
    .toContainEqual(['Gym membership', 'SBI Savings', '']);                                        // amount is month-only, account is kept
  await openAccounts(page, app);
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('₹1,500.00');
  const before = drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length;
  await page.locator('#saveBtn').click();                                                        // save before changing month
  await expect.poll(() => drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length).toBeGreaterThan(before);
  await pickMonth(page, 'May');                                                                   // no May file: created from master
  await expect.poll(() => drive.byName('May-2026_Salary_Tracker.json').length).toBe(1);
  expect(drive.content('May-2026_Salary_Tracker.json').fixed.find(r => r.source === 'Gym membership').paymentAccount).toBe('SBI Savings');
  await openAccounts(page, app);
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('1 entry');
});

test('ACC-07 a credit-card bill paid from a bank account is not counted twice', async ({ page, drive, app }) => {
  seed(drive, { m: month('March', {
    fixed:    [{ _id: 'f1', sno: 1, source: 'SBI CC bill', amount: '18500', status: 'Paid', paymentAccount: 'SBI Savings', transferTo: 'SBI CC' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', amount: '5500', status: 'Paid', paymentAccount: 'SBI CC' }] }) });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹5,500.00');
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('₹0.00');         // the bill is not spending
  await card(page, 'SBI CC').locator('summary').click();
  await expect(card(page, 'SBI CC').locator('.acct-body')).toContainText('Bill payments to this account this month: ₹18,500.00');
  await expect(page.locator('#content')).toContainText('Card bills & transfers');
  // 5,500 (accounts) + 18,500 (bill) = 24,000 = Expenses Paid on the Dashboard (its rules are unchanged)
  await expect(page.locator('.acct-recon')).toContainText('accounts ₹5,500.00 + card bills & transfers ₹18,500.00');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
});

test('ACC-08 Next Month entries keep their account when carried into the month', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, month('February', { nextmonth: [{ _id: 'n1', sno: 1, source: 'Flight', amount: '4321', targetSection: 'Variable', status: 'Staged', paymentAccount: 'ICICI CC' }] }));
  drive.put(MARCH, month('March', {}));
  drive.put(PLAN, planWith());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => (drive.content(MARCH).variable || []).map(r => [r.source, r.paymentAccount, r.status])).toEqual([['Flight', 'ICICI CC', 'Pending']]);
  await openAccounts(page, app);
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('+ ₹4,321.00 to pay');
});

test('ACC-10 rename an account: earlier expenses keep counting under the new name; no month file is rewritten', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  const rows = page.locator('#accountRows .account-row');
  await rows.nth(0).locator('input').fill('SBI Card');                                            // was "SBI CC"
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts[0]).toEqual({ name: 'SBI Card', kind: 'Credit card', aliases: ['SBI CC'] });
  await expect(card(page, 'SBI Card').locator('.acct-total')).toContainText('₹18,500.00');     // 5,000 + 8,000 + 5,500, still
  await expect(card(page, 'SBI CC')).toHaveCount(0);
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && l.name === MARCH)).toEqual([]);
  // the row still holds the old name and says so; the dropdown offers only the new one
  await app.tab('Fixed Exp');
  const sel = await rowCtl(page, app, 'f1', `select[onchange*="'paymentAccount'"]`);
  await expect(sel.locator('option:checked')).toHaveText('SBI CC (now SBI Card)');
  await expect(sel.locator('option')).toHaveText(['—', 'SBI CC (now SBI Card)', 'SBI Card', 'ICICI CC', 'SBI Savings']);
  // another account may not take an earlier name
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await expect(rows.nth(0)).toContainText('Earlier: SBI CC');
  await page.getByRole('button', { name: 'Add account' }).click();
  await rows.last().locator('input').fill('sbi cc');
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsError')).toContainText('"sbi cc" is already used by SBI Card');
  await rows.last().locator('.icon-btn').click();
  await page.keyboard.press('Escape');
  // survives a reload (read back from the plan file)
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'SBI Card').locator('.acct-total')).toContainText('₹18,500.00');
});

test('ACC-11 archive an account: hidden from the dropdowns, its expenses and totals kept; restore brings it back', async ({ page, drive, app }) => {
  seed(drive, { plan: planWith([...ACCOUNTS, { name: 'HDFC Savings', kind: 'Bank account' }]) });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'HDFC Savings')).toHaveCount(1);                                        // listed, ₹0
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  const row = name => page.locator('#accountRows .account-row', { has: page.locator(`input[value="${name}"]`) });
  await row('ICICI CC').getByRole('button', { name: 'Archive' }).click();
  await row('HDFC Savings').getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts.filter(a => a.archived).map(a => a.name)).toEqual(['ICICI CC', 'HDFC Savings']);
  await expect(card(page, 'HDFC Savings')).toHaveCount(0);                                        // archived, nothing this month
  await expect(card(page, 'ICICI CC')).toContainText('Archived');                                 // archived but has Fuel 1,200
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹1,200.00');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await app.tab('Variable');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  await expect(page.locator('#addRowForm [name="paymentAccount"] option')).toHaveText(['Select...', 'SBI CC', 'SBI Savings']);
  await page.keyboard.press('Escape');
  await expect((await rowCtl(page, app, 'v2', `select[onchange*="'paymentAccount'"]`)).locator('option:checked')).toHaveText('ICICI CC (archived)');
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await row('ICICI CC').getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts.find(a => a.name === 'ICICI CC')).toEqual({ name: 'ICICI CC', kind: 'Credit card' });
  await expect(card(page, 'ICICI CC')).not.toContainText('Archived');
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && l.name === MARCH)).toEqual([]);
});

for (const width of [320, 390]) {
  test(`ACC-09 Accounts tab fits a ${width}px phone: no sideways scrolling, long names wrap`, async ({ page, drive, app }, info) => {
    await page.setViewportSize({ width, height: 800 });
    const m = march();
    m.variable.push({ _id: 'v9', sno: 4, source: 'A very long expense description that keeps going', amount: '99999999.99', status: 'Paid', paymentAccount: 'Standard Chartered Ultimate Platinum Card' });
    seed(drive, { m });
    await app.open(); await app.signIn(); await app.waitLoaded();
    await openAccounts(page, app);
    for (const c of await page.locator('.acct-card summary').all()) await c.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.acct-total strong, .acct-entry-side strong')]
      .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
    expect(clipped).toEqual([]);
    await page.screenshot({ path: `test-results/ACC-09-${width}-${info.project.name}.png`, fullPage: true });
    // the account editor (with an archived, renamed account) also fits
    await page.evaluate(() => { plan.accounts[0] = { ...plan.accounts[0], archived: true, aliases: ['Old SBI Credit Card'] }; });
    await page.getByRole('button', { name: 'Manage accounts' }).click();
    const form = page.locator('#accountsForm');
    expect(await form.evaluate(f => f.scrollWidth - f.clientWidth)).toBeLessThanOrEqual(1);
    for (const r of await page.locator('#accountRows .account-row').all()) {
      const box = await r.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(page.locator('#accountRows .account-row').first()).toContainText('Earlier: Old SBI Credit Card');
    await page.screenshot({ path: `test-results/ACC-09-editor-${width}-${info.project.name}.png` });
  });
}
