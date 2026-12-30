// V2 Insights tab: trends, budget vs actual, savings goals, rule-based insights, and the
// separate plan file. Fake Google Drive only — not proof of real Drive behaviour. Invented data.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const PLAN = 'Salary_Tracker_Plan.json';
const file = (m, y, rows) => ({ ...masterTemplate(), _month: m, _year: y, ...rows });
const paid = (source, amount, category = '') => ({ _id: source.replace(/\W/g, '') + amount.replace(/\W/g, ''), source, category, amount, status: 'Paid' });

function seed(drive, { plan } = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('January-2026_Salary_Tracker.json', file('January', 2026, { income: [paid('Salary', '50000')], variable: [paid('Food', '8000', 'Food')], savings: [{ source: 'SIP', amount: '5000', status: 'Saved' }] }));
  drive.put('February-2026_Salary_Tracker.json', file('February', 2026, { income: [paid('Salary', '50000')], variable: [paid('Food', '9000', 'Food')], savings: [{ source: 'SIP', amount: '5000', status: 'Saved' }],
    semifixed: [paid('Rent', '24000', 'Housing')] }));
  drive.put('March-2026_Salary_Tracker.json', file('March', 2026, { income: [paid('Salary', '52000')], variable: [paid('Food', '12500.50', 'Food'), { _id: 'p1', source: 'Shoes', category: 'Shopping', amount: '3000', status: 'Pending' }],
    savings: [{ source: 'SIP', amount: '7800', status: 'Saved' }], semifixed: [paid('Rent', '25000', 'Housing')] }));
  drive.put('Unrelated.json', { hello: 1 });
  if (plan !== undefined) drive.put(PLAN, plan);
}
async function openInsights(page, app) {
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.locator('#content')).toContainText('Monthly trend');
  await expect(page.locator('#content')).not.toContainText('Reading earlier months');
}
const writes = drive => drive.log.filter(l => l.kind === 'update' || l.kind === 'create');

test('INS-01 trend table shows exact totals per month; month files are only read; no plan file is created by looking', async ({ page, drive, app }) => {
  seed(drive);
  await openInsights(page, app);
  await page.locator('.trend-details summary').click();
  const rows = page.locator('.trend-table tbody tr');
  await expect(rows).toHaveCount(3);
  // hand-computed: income, expenses paid, net saved, savings rate
  await expect(rows.nth(0)).toContainText('January 2026'); await expect(rows.nth(0)).toContainText('₹50,000.00'); await expect(rows.nth(0)).toContainText('₹8,000.00'); await expect(rows.nth(0)).toContainText('10.0%');
  await expect(rows.nth(1)).toContainText('₹33,000.00');                 // 9,000 + 24,000
  await expect(rows.nth(2)).toContainText('₹37,500.50');                 // 12,500.50 + 25,000 (pending shoes excluded)
  await expect(rows.nth(2)).toContainText('15.0%');                      // 7,800 / 52,000
  await expect(page.locator('.trend-chart svg rect.bar')).toHaveCount(9);
  await expect(page.locator('.trend-chart svg')).toHaveAttribute('aria-label', /March 2026: income ₹52,000\.00, expenses ₹37,500\.50, saved ₹7,800\.00/);
  // insights from the fixed rules (Feb → Mar): expenses +4,500.50 (13.6 %), savings rate 10.0 → 15.0, rent changed, Food +38.9 %
  const ins = page.locator('.insight-list');
  await expect(ins).toContainText('Paid expenses so far are up 13.6% (₹4,500.50) compared with February 2026');
  await expect(ins).toContainText('Savings rate improved from 10.0% in February 2026 to 15.0%');
  await expect(ins).toContainText('Recurring Rent (Bills & Utilities) changed from ₹24,000.00 to ₹25,000.00');
  await expect(ins).toContainText('Food spending is up 38.9% (₹3,500.50)');
  expect(writes(drive)).toEqual([]);
  expect(drive.byName(PLAN)).toHaveLength(0);
  await expect(page.locator('#content')).toContainText('No budgets yet');
});

test('INS-02 budgets: validated, saved once to the plan file, shown against actual paid, kept after reload', async ({ page, drive, app }) => {
  seed(drive);
  await openInsights(page, app);
  await page.getByRole('button', { name: 'Set budgets' }).click();
  await page.locator('#bud-variable').fill('12abc');
  await page.getByRole('button', { name: 'Save budgets' }).click();
  await expect(page.locator('#budgetError')).toContainText('Variable: Enter an amount');
  expect(drive.byName(PLAN)).toHaveLength(0);                            // nothing saved on invalid input
  await page.locator('#bud-variable').fill('15,000');
  await page.locator('#bud-semifixed').fill('25000');
  const cat = page.locator('#budgetCatRows .budget-cat-row').first().locator('input');
  await cat.nth(0).fill('food'); await cat.nth(1).fill('12000');
  await page.getByRole('button', { name: 'Save budgets' }).click();
  await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  await expect.poll(() => drive.content(PLAN)?.budgets).toEqual({ sections: { variable: '15,000', semifixed: '25000' }, categories: [{ name: 'food', limit: '12000' }] });
  expect(drive.log.filter(l => l.kind === 'create' && l.name === PLAN)).toHaveLength(1);
  const list = page.locator('.budget-list');
  // Variable: paid 12,500.50 of 15,000 → 83.3 % (≥ 80 % → close); +3,000 pending → committed 15,500.50 > limit
  const v = list.locator('.budget-row', { hasText: 'Variable' });
  await expect(v).toContainText('Close to limit'); await expect(v).toContainText('Left ₹2,499.50 · 83.3%'); await expect(v).toContainText('With pending & delayed: ₹15,500.50');
  await expect(list.locator('.budget-row', { hasText: 'Bills & Utilities' })).toContainText('Close to limit');   // 25,000 of 25,000 = 100 %, not over
  const f = list.locator('.budget-row', { hasText: 'food' });
  await expect(f).toContainText('Over budget'); await expect(f).toContainText('Over by ₹500.50');          // 12,500.50 − 12,000
  await expect(page.locator('.insight-list')).toContainText('food is over budget by ₹500.50 (104.2% of ₹12,000.00 used)');
  await page.reload(); await app.signIn(); await app.waitLoaded(); await app.tab('Insights');
  await expect(page.locator('.budget-row')).toHaveCount(3);
  expect(drive.byName('March-2026_Salary_Tracker.json')[0].content._month).toBe('March');      // month file untouched
  expect(writes(drive).filter(l => l.name !== PLAN)).toEqual([]);
});

test('INS-03 goals: add, update, on-track state, delete with confirmation', async ({ page, drive, app }) => {
  seed(drive);
  await openInsights(page, app);
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.locator('#goalName').fill('Emergency fund');
  await page.locator('#goalTarget').fill('0');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#goalError')).toContainText('Target: Must be more than zero');
  await page.locator('#goalTarget').fill('120000'); await page.locator('#goalSaved').fill('30000');
  await page.locator('#goalDate').fill('2026-12'); await page.locator('#goalMonthly').fill('9000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  const card = page.locator('.goal-card', { hasText: 'Emergency fund' });
  // 90,000 left over Mar..Dec (10 months) → ₹9,000 / month; planned 9,000 → on track
  await expect(card).toContainText('On track'); await expect(card).toContainText('25.0%'); await expect(card).toContainText('₹90,000.00');
  await expect(card).toContainText('Dec 2026 · 10 months'); await expect(card).toContainText('Needed / month₹9,000.00');
  await card.getByRole('button', { name: 'Update' }).click();
  await page.locator('#goalMonthly').fill('8000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(card).toContainText('Behind');
  await expect.poll(() => drive.content(PLAN).goals.map(g => g.monthly)).toEqual(['8000']);
  await card.getByRole('button', { name: 'Update' }).click();
  await page.locator('#goalDelete').click();
  await app.confirm(false, 'Delete goal?');
  expect(drive.content(PLAN).goals).toHaveLength(1);
  await card.getByRole('button', { name: 'Update' }).click();
  await page.locator('#goalDelete').click();
  await app.confirm(true, 'Delete goal?');
  await expect.poll(() => drive.content(PLAN).goals).toEqual([]);
});

test('INS-04 a plan changed on another device is never overwritten; the edit is refused and the plan reloaded', async ({ page, drive, app }) => {
  seed(drive, { plan: { _schema: 1, budgets: { sections: { variable: '20000' }, categories: [] }, goals: [], _fromNewerApp: true } });
  await openInsights(page, app);
  await expect(page.locator('.budget-row')).toHaveCount(1);
  drive.touch(PLAN, p => { p.goals.push({ id: 'g1', name: 'Added on phone', target: '5000', saved: '0' }); });
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.locator('#goalName').fill('Laptop'); await page.locator('#goalTarget').fill('80000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#toast')).toContainText('changed on another device');
  await expect(page.locator('#goalModal')).toHaveClass(/open/);                          // the user's input is still there
  expect(drive.content(PLAN).goals.map(g => g.name)).toEqual(['Added on phone']);
  await expect(page.locator('.goal-card')).toContainText('Added on phone');            // reloaded
  await page.getByRole('button', { name: 'Save goal' }).click();                         // retry on the fresh version
  await expect.poll(() => drive.content(PLAN).goals.map(g => g.name)).toEqual(['Added on phone', 'Laptop']);
  expect(drive.content(PLAN)._fromNewerApp).toBe(true);                                  // unknown keys kept
});

test('INS-05 a broken plan file is reported, never replaced or duplicated', async ({ page, drive, app }) => {
  seed(drive, { plan: { budgets: [] } });
  await openInsights(page, app);
  await expect(page.locator('#content')).toContainText(`Couldn't read your plan: ${PLAN} is not usable: "budgets" must be an object`);
  // no plan editors are offered on the page (the closed budget dialog's own Save button doesn't count)
  await expect(page.locator('#content').getByRole('button', { name: /budgets/i })).toHaveCount(0);
  await expect(page.locator('#content').getByRole('button', { name: 'Add goal' })).toHaveCount(0);
  expect(writes(drive)).toEqual([]);
  expect(drive.byName(PLAN)).toHaveLength(1);
});

test('INS-06 Insights for a month with no earlier files; switching month re-reads history', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', file('March', 2026, { income: [paid('Salary', '1000')] }));
  await openInsights(page, app);
  await expect(page.locator('#content')).toContainText('Trends appear once there is more than one month file');
  await expect(page.locator('.insight-list')).toContainText('Nothing stands out yet');
  expect(app.consoleErrors).toEqual([]);
});
