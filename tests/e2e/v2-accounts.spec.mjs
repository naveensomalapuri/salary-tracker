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
  fixed:      [{ _id: 'f1', sno: 1, source: 'Car EMI', amount: '5000', status: 'Paid', accountUsed: 'SBI CC' }],
  semifixed:  [{ _id: 's1', sno: 1, source: 'Internet', amount: '8000', status: 'Paid', accountUsed: 'SBI CC' }],
  variable:   [{ _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', date: '2026-03-02', amount: '5500', status: 'Paid', accountUsed: 'SBI CC' },
               { _id: 'v2', sno: 2, source: 'Fuel', category: 'Travel', amount: '1200', status: 'Paid', accountUsed: 'ICICI CC' },
               { _id: 'v3', sno: 3, source: 'Old entry', amount: '300', status: 'Paid' }],
  unexpected: [{ _id: 'u1', sno: 1, source: 'Doctor', amount: '800', status: 'Pending', accountUsed: 'SBI Savings' },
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
  await expect(body.locator('.acct-group-head')).toHaveText([/Fixed Expenses\s*₹5,000\.00/, /Bills & Utilities\s*₹8,000\.00/, /Variable Expenses\s*₹5,500\.00/]);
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
  await (await rowCtl(page, app, 'v2', `select[onchange*="'accountUsed'"]`)).selectOption('SBI CC');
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
  drive.put(APRIL, month('April', { variable: [{ _id: 'a1', sno: 1, source: 'Rent deposit', amount: '7777', status: 'Paid', accountUsed: 'ICICI CC' }] }));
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
  await (await rowCtl(page, app, 'v3', `select[onchange*="'accountUsed'"]`)).selectOption('ICICI CC');
  const before = drive.log.filter(l => l.kind === 'update').length;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'update').length).toBeGreaterThan(before);
  const stored = drive.content(MARCH);
  expect(stored.variable.map(r => [r.source, r.accountUsed])).toEqual([['Groceries', 'SBI CC'], ['Fuel', 'ICICI CC'], ['Old entry', 'ICICI CC']]);
  expect('accountUsed' in stored.unexpected[1]).toBe(false);   // untouched old rows are written exactly as they were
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
  await rows.nth(2).locator('input').fill('Unassigned');                                         // reserved name
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsError')).toContainText('reserved');
  await rows.nth(2).locator('.icon-btn').click();
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts).toEqual([{ id: expect.stringMatching(/^acc_[a-z0-9]+$/), name: 'SBI CC', kind: 'Credit card' }, { id: expect.stringMatching(/^acc_[a-z0-9]+$/), name: 'SBI Savings', kind: 'Bank account' }]);
  await expect(card(page, 'SBI CC')).toContainText('Credit card');
  for (const tab of ['Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected']) {
    await app.tab(tab);
    await page.getByRole('button', { name: /Add Entry/ }).click();
    await expect(page.locator('#addRowForm [name="accountUsed"] option')).toContainText(['Select...', 'SBI CC', 'SBI Savings']);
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
  await form.locator('[name="accountUsed"]').selectOption('SBI Savings');
  await form.locator('[name="status"]').selectOption('Paid');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await app.confirm(true, 'Also add to Master?');
  await expect.poll(() => (drive.content('master.json').fixed || []).map(r => [r.source, r.accountUsed, r.amount]))
    .toContainEqual(['Gym membership', 'SBI Savings', '']);                                        // amount is month-only, account is kept
  await openAccounts(page, app);
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('₹1,500.00');
  const before = drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length;
  await page.locator('#saveBtn').click();                                                        // save before changing month
  await expect.poll(() => drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length).toBeGreaterThan(before);
  await pickMonth(page, 'May');                                                                   // no May file: created from master
  await expect.poll(() => drive.byName('May-2026_Salary_Tracker.json').length).toBe(1);
  expect(drive.content('May-2026_Salary_Tracker.json').fixed.find(r => r.source === 'Gym membership').accountUsed).toBe('SBI Savings');
  await openAccounts(page, app);
  await expect(card(page, 'SBI Savings').locator('.acct-total')).toContainText('1 entry');
});

test('ACC-07 a credit-card bill paid from a bank account is not counted twice', async ({ page, drive, app }) => {
  seed(drive, { m: month('March', {
    fixed:    [{ _id: 'f1', sno: 1, source: 'SBI CC bill', amount: '18500', status: 'Paid', accountUsed: 'SBI Savings', transferTo: 'SBI CC' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', amount: '5500', status: 'Paid', accountUsed: 'SBI CC' }] }) });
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
  drive.put(FEB, month('February', { nextmonth: [{ _id: 'n1', sno: 1, source: 'Flight', amount: '4321', targetSection: 'Variable', status: 'Staged', accountUsed: 'ICICI CC' }] }));
  drive.put(MARCH, month('March', {}));
  drive.put(PLAN, planWith());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => (drive.content(MARCH).variable || []).map(r => [r.source, r.accountUsed, r.status])).toEqual([['Flight', 'ICICI CC', 'Pending']]);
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
  expect(drive.content(PLAN).accounts[0]).toEqual({ id: expect.stringMatching(/^acc_[a-z0-9]+$/), name: 'SBI Card', kind: 'Credit card', aliases: ['SBI CC'] });
  const sbiId = drive.content(PLAN).accounts[0].id;
  await expect(card(page, 'SBI Card').locator('.acct-total')).toContainText('₹18,500.00');     // 5,000 + 8,000 + 5,500, still
  await expect(card(page, 'SBI CC')).toHaveCount(0);
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && l.name === MARCH)).toEqual([]);
  // the row still holds the old name and says so; the dropdown offers only the new one
  await app.tab('Fixed Exp');
  const sel = await rowCtl(page, app, 'f1', `select[onchange*="'accountUsed'"]`);
  await expect(sel.locator('option:checked')).toHaveText('SBI CC (now SBI Card)');
  const opts = await sel.locator('option').allTextContents();
  expect(opts.slice(0, 5)).toEqual(['—', 'SBI CC (now SBI Card)', 'ICICI CC', 'SBI Card', 'SBI Savings']);   // your accounts first, A→Z
  await expect(sel.locator('optgroup')).toHaveCount(2);
  expect(opts.filter(o => /^SBI CC$/i.test(o))).toEqual([]);                                                  // the old name is not offered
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
  // renaming again keeps the same stable id and both earlier names
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await page.locator('#accountRows .account-row').nth(0).locator('input').fill('SBI Platinum');
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts[0]).toEqual({ id: sbiId, name: 'SBI Platinum', kind: 'Credit card', aliases: ['SBI CC', 'SBI Card'] });
  await expect(card(page, 'SBI Platinum').locator('.acct-total')).toContainText('₹18,500.00');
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
  const iciciId = drive.content(PLAN).accounts.find(a => a.name === 'ICICI CC').id;
  await expect(card(page, 'HDFC Savings')).toHaveCount(0);                                        // archived, nothing this month
  await expect(card(page, 'ICICI CC')).toContainText('Archived');                                 // archived but has Fuel 1,200
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹1,200.00');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await app.tab('Variable');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const offered = await page.locator('#addRowForm [name="accountUsed"] option').allTextContents();
  expect(offered.slice(0, 3)).toEqual(['Select...', 'SBI CC', 'SBI Savings']);
  expect(offered.filter(o => /icici cc|hdfc savings/i.test(o))).toEqual([]);                                // archived ones are not offered
  await page.keyboard.press('Escape');
  await expect((await rowCtl(page, app, 'v2', `select[onchange*="'accountUsed'"]`)).locator('option:checked')).toHaveText('ICICI CC (archived)');
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await row('ICICI CC').getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts.find(a => a.name === 'ICICI CC')).toEqual({ id: iciciId, name: 'ICICI CC', kind: 'Credit card' });
  await expect(card(page, 'ICICI CC')).not.toContainText('Archived');
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && l.name === MARCH)).toEqual([]);
});

// The owner's own example (V2-22): the account picked in each table's "Account Used" column
const owner = () => month('March', {
  income:     [{ _id: 'i1', sno: 1, source: 'Salary', amount: '90000', status: 'Paid' }],
  fixed:      [{ _id: 'f1', sno: 1, source: 'EMI', amount: '12000', status: 'Paid', paymentMode: 'Auto Debit', accountUsed: 'SBI' },
               { _id: 'f2', sno: 2, source: 'Insurance', amount: '5000', status: 'Paid', paymentMode: 'NEFT', accountUsed: 'RBL' }],
  semifixed:  [{ _id: 's1', sno: 1, source: 'Electricity', amount: '3000', status: 'Paid', paymentMode: 'UPI', accountUsed: 'SBI' }],
  variable:   [{ _id: 'v1', sno: 1, source: 'Groceries', amount: '4000', status: 'Paid', paymentMode: 'UPI - PhonePe', accountUsed: 'ICICI' }],
  unexpected: [{ _id: 'u1', sno: 1, source: 'Shopping', amount: '2000', status: 'Paid', accountUsed: 'SBI' },
               { _id: 'u2', sno: 2, source: 'Movie', amount: '1000', status: 'Paid', accountUsed: 'RBL' }],
});

test('ACC-12 the owner\'s example: SBI ₹17,000 · RBL ₹6,000 · ICICI ₹4,000 straight from Account Used — then edits move money between accounts', async ({ page, drive, app }) => {
  seed(drive, { plan: planWith([{ name: 'SBI', kind: 'Bank account' }, { name: 'RBL', kind: 'Credit card' }, { name: 'ICICI', kind: 'Bank account' }]), m: owner() });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'SBI').locator('.acct-total')).toContainText('₹17,000.00');     // 12,000 + 3,000 + 2,000
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('₹6,000.00');      // 5,000 + 1,000
  await expect(card(page, 'ICICI').locator('.acct-total')).toContainText('₹4,000.00');
  await expect(card(page, 'Unassigned')).toHaveCount(0);                                   // nothing is unassigned
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await card(page, 'SBI').locator('summary').click();
  const body = card(page, 'SBI').locator('.acct-body');
  await expect(body.locator('.acct-group-head')).toHaveText([/Fixed Expenses\s*₹12,000\.00/, /Bills & Utilities\s*₹3,000\.00/, /Unexpected Expenses\s*₹2,000\.00/]);
  await expect(body).toContainText('Auto Debit');                                          // payment mode shown with each entry
  // EMI 12,000 → 15,000: SBI +3,000
  await app.tab('Fixed Exp');
  const amt = await rowCtl(page, app, 'f1', `.money-input[onchange*="'amount'"]`);
  await amt.click(); await amt.fill('15000'); await amt.press('Tab');
  await openAccounts(page, app);
  await expect(card(page, 'SBI').locator('.acct-total')).toContainText('₹20,000.00');
  // move the EMI from SBI to RBL: 15,000 leaves SBI and joins RBL
  await app.tab('Fixed Exp');
  await (await rowCtl(page, app, 'f1', `select[onchange*="'accountUsed'"]`)).selectOption('RBL');
  await openAccounts(page, app);
  await expect(card(page, 'SBI').locator('.acct-total')).toContainText('₹5,000.00');      // 3,000 + 2,000
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('₹21,000.00');     // 15,000 + 5,000 + 1,000
  // status Paid → Pending: out of the paid total, shown as still to pay
  await app.tab('Fixed Exp');
  await (await rowCtl(page, app, 'f1', `select[onchange*="'status'"]`)).selectOption('Pending');
  await openAccounts(page, app);
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('₹6,000.00');
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('+ ₹15,000.00 to pay');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  // save and reload: the same totals come back from the file
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).fixed[0]).toMatchObject({ amount: '15000', accountUsed: 'RBL', status: 'Pending' });
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('+ ₹15,000.00 to pay');
  await expect(card(page, 'SBI').locator('.acct-total')).toContainText('₹5,000.00');
  expect(app.consoleErrors).toEqual([]);
});

test('ACC-13 Payment Mode "RBL Credit Card" counts for RBL only after you link it — this month and earlier months — and unlinking undoes it; no month file changes', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, month('February', { fixed: [{ _id: 'pf', sno: 1, source: 'Insurance', amount: '700', status: 'Paid', paymentMode: 'RBL Credit Card' }] }));
  drive.put(MARCH, month('March', {
    fixed:    [{ _id: 'f1', sno: 1, source: 'Insurance', amount: '5000', status: 'Paid', paymentMode: 'RBL Credit Card' },
               { _id: 'f2', sno: 2, source: 'Rent', amount: '9000', status: 'Paid', paymentMode: 'UPI' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Movie', amount: '1000', status: 'Paid', paymentMode: 'rbl credit card' }] }));
  drive.put(PLAN, planWith([{ name: 'RBL', kind: 'Credit card' }]));
  const febBefore = JSON.stringify(drive.content(FEB)), marBefore = JSON.stringify(drive.content(MARCH));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹15,000.00');   // nothing guessed
  await card(page, 'Unassigned').locator('summary').click();
  const hint = card(page, 'Unassigned').locator('.acct-modes');
  await expect(hint).toContainText('RBL Credit Card — 2 entries, ₹6,000.00');
  await expect(hint).not.toContainText('UPI');                                                  // generic: never offered
  await hint.getByRole('button', { name: 'Link Payment Modes' }).click();
  await expect(page.locator('#modeLinks')).toContainText('2 entries this month · ₹6,000.00 paid'); // preview before you confirm
  await expect(page.locator('#modeLinks .mode-link-row')).toHaveCount(1);
  await page.getByLabel('Account for RBL Credit Card').selectOption({ label: 'RBL' });
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts[0]).toMatchObject({ name: 'RBL', modes: ['RBL Credit Card'] });
  await expect(card(page, 'RBL').locator('.acct-total')).toContainText('₹6,000.00');           // 5,000 + 1,000
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹9,000.00');    // the UPI rent stays unassigned
  await card(page, 'RBL').locator('summary').click();
  await expect(card(page, 'RBL').locator('.acct-body')).toContainText('linked from Payment Mode');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  const trendRow = page.locator('.acct-trend tbody tr', { has: page.locator('td', { hasText: /^RBL$/ }) });
  await expect(trendRow).toContainText('₹700.00');                                              // February follows the link
  await expect(trendRow).toContainText('₹6,000.00');
  // unlink: back to Unassigned at once
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await page.getByLabel('Account for RBL Credit Card').selectOption('');
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).accounts[0].modes).toBeUndefined();
  await expect(card(page, 'Unassigned').locator('.acct-total')).toContainText('₹15,000.00');
  expect(JSON.stringify(drive.content(FEB))).toBe(febBefore);
  expect(JSON.stringify(drive.content(MARCH))).toBe(marBefore);
});

test('ACC-14 an account picked in the old "Payment Account" column still counts and shows as Account Used; choosing a new one replaces it on that row only', async ({ page, drive, app }) => {
  seed(drive, { m: month('March', {
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', amount: '500', status: 'Paid', accountUsed: '', paymentAccount: 'SBI CC' },
               { _id: 'v2', sno: 2, source: 'Fuel', amount: '200', status: 'Paid', accountUsed: 'HDFC Bank', paymentAccount: 'SBI CC' }] }) });   // older Account Used + newer explicit choice
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹700.00');
  await app.tab('Variable');
  const sel = await rowCtl(page, app, 'v1', `select[onchange*="'accountUsed'"]`);
  await expect(sel.locator('option:checked')).toHaveText('SBI CC');
  await sel.selectOption('ICICI CC');
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable[0]).toEqual({ _id: 'v1', sno: 1, source: 'Groceries', amount: '500', status: 'Paid', accountUsed: 'ICICI CC' });
  expect(drive.content(MARCH).variable[1]).toEqual({ _id: 'v2', sno: 2, source: 'Fuel', amount: '200', status: 'Paid', accountUsed: 'HDFC Bank', paymentAccount: 'SBI CC' });   // untouched
  await openAccounts(page, app);
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹200.00');
  await expect(card(page, 'ICICI CC').locator('.acct-total')).toContainText('₹500.00');
  await expect(card(page, 'HDFC Bank')).toHaveCount(0);                                   // the Fuel row shows and counts as SBI CC
  await app.tab('Variable');
  await expect((await rowCtl(page, app, 'v2', `select[onchange*="'accountUsed'"]`)).locator('option:checked')).toHaveText('SBI CC');
});

test('ACC-15 Drive failure while saving accounts: nothing changes, nothing is retried, your input stays', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  const before = JSON.stringify(drive.content(PLAN));
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await page.locator('#accountRows .account-row').nth(0).locator('input').fill('SBI Card');
  drive.failNext = { kind: 'upload', status: 503 };
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('.toast').last()).toContainText('Plan not saved');
  await expect(page.locator('#accountsModal')).toHaveClass(/open/);                      // your input is still there
  await expect(page.locator('#accountRows .account-row').nth(0).locator('input')).toHaveValue('SBI Card');
  await page.waitForTimeout(1500);
  expect(JSON.stringify(drive.content(PLAN))).toBe(before);
  expect(drive.log.filter(l => l.kind === 'failed-upload')).toHaveLength(1);
  expect(drive.log.filter(l => l.kind === 'upload' && l.name === PLAN)).toHaveLength(0);  // not retried behind your back
  await page.keyboard.press('Escape');
  await expect(card(page, 'SBI CC').locator('.acct-total')).toContainText('₹18,500.00');   // totals unchanged
});

test('ACC-16 dropdowns: Payment Mode is how you paid, Account Used is which account; every list A→Z', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Fixed Exp');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  const modes = (await form.locator('[name="paymentMode"] option').allTextContents()).slice(1);
  const accts = (await form.locator('[name="accountUsed"] optgroup[label="Other banks & cards"] option').allTextContents());
  const mine = (await form.locator('[name="accountUsed"] optgroup[label="Your accounts"] option').allTextContents());
  const az = l => [...l].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }));
  expect(modes).toEqual(az(modes));
  expect(modes).toEqual(expect.arrayContaining(['Cash', 'Credit Card', 'Debit Card', 'UPI', 'Auto Debit']));
  expect(modes.filter(m => /RBL|HDFC|SBI|ICICI/.test(m))).toEqual([]);            // a specific card is an account, not a mode
  expect(mine).toEqual(['ICICI CC', 'SBI CC', 'SBI Savings']);
  expect(accts).toEqual(az(accts));
  expect(accts).toEqual(expect.arrayContaining(['SBI', 'HDFC Bank', 'RBL Credit Card', 'American Express']));
  await expect(form.locator('[name="status"] option')).toHaveText(['Select...', 'Delayed', 'Paid', 'Pending']);
  await page.keyboard.press('Escape');
  // every other fixed list is A→Z as well
  await app.tab('Lending');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  await expect(form.locator('[name="type"] option')).toHaveText(['Select...', 'Borrowed', 'Lent']);
  await expect(form.locator('[name="status"] option')).toHaveText(['Select...', 'Delayed', 'Fully Paid', 'Partially Paid']);
  await page.keyboard.press('Escape');
  await app.tab('Next Month');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  await expect(form.locator('[name="targetSection"] option')).toHaveText(['Select...', 'Bills & Utilities', 'Fixed', 'Unexpected', 'Variable']);
  await expect(form.locator('[name="targetSection"]')).toHaveValue('Variable');               // default unchanged
  await expect(form.locator('[name="status"]')).toHaveValue('Staged');
  await page.keyboard.press('Escape');
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  await expect(page.locator('#accountRows .account-row').first().locator('select option')).toHaveText(['Type…', 'Bank account', 'Cash / wallet', 'Credit card', 'Other']);
});

for (const width of [320, 390]) {
  test(`ACC-09 Accounts tab fits a ${width}px phone: no sideways scrolling, long names wrap`, async ({ page, drive, app }, info) => {
    await page.setViewportSize({ width, height: 800 });
    const m = march();
    m.fixed.push({ _id: 'f9', sno: 2, source: 'Card insurance', amount: '1234', status: 'Paid', paymentMode: 'IndusInd Credit Card' });
    m.variable.push({ _id: 'v9', sno: 4, source: 'A very long expense description that keeps going', amount: '99999999.99', status: 'Paid', accountUsed: 'Standard Chartered Ultimate Platinum Card' });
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
    await expect(page.locator('#modeLinks .mode-link-row')).toHaveCount(1);
    for (const r of await page.locator('#modeLinks .mode-link-row').all()) {
      const box = await r.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await page.screenshot({ path: `test-results/ACC-09-editor-${width}-${info.project.name}.png` });
  });
}
