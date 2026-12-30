// CERT-REC: cross-surface financial reconciliation and account-wise certification (independent
// audit, 2026-12-29), in a real browser against the FAKE Google Drive (tests/e2e/fake-google.mjs).
// Not proof of real Google Drive behaviour. Every amount is invented. Expected values are worked
// out by hand in the comments, or by the small in-test oracle `oracleAccounts` (its own parser and
// precedence rules) — never by calling the app's functions.
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const JAN = 'January-2026_Salary_Tracker.json', FEB = 'February-2026_Salary_Tracker.json';
const MARCH = 'March-2026_Salary_Tracker.json', APRIL = 'April-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';
const ACCOUNTS = [
  { id: 'acc_sbi', name: 'SBI', kind: 'Bank account' },
  { id: 'acc_rbl', name: 'RBL CC', kind: 'Credit card', aliases: ['RBL Card'] },
  { id: 'acc_icici', name: 'ICICI CC', kind: 'Credit card', modes: ['ICICI Credit Card'] },
  { id: 'acc_hdfc', name: 'HDFC', kind: 'Bank account', archived: true },
];
const planFile = () => ({ _schema: 1, budgets: { sections: { fixed: '25000' }, categories: [] }, goals: [], accounts: ACCOUNTS });
const month = (m, rows) => ({ ...masterTemplate(), _month: m, _year: 2026, income: [], savings: [], fixed: [], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [],
  ...Object.fromEntries(Object.entries(rows).map(([k, list]) => [k, list.map((x, i) => ({ _id: x._id, sno: i + 1, ...x }))])) });
const r = (sec, source, amount, status, extra = {}) => ({ _id: `${sec}_${source.replace(/\W/g, '')}`, source, amount, status, ...extra });

// January: SBI 12,000 · ICICI CC 1,000 → paid 13,000
const jan = () => month('January', {
  fixed:    [r('fixed', 'Home loan EMI', '12000', 'Paid', { accountUsed: 'SBI' })],
  variable: [r('variable', 'Fuel', '1000', 'Paid', { accountUsed: 'ICICI CC' })],
});
// February: SBI 12,000 · RBL CC 3,000 (earlier name "RBL Card") · ICICI CC 899 (linked mode) + 100 (legacy
// paymentAccount beats Account Used "SBI") = 999 · Unassigned 200 · card bill 5,000 → paid 21,199
const feb = () => month('February', {
  fixed:     [r('fixed', 'Home loan EMI', '12000', 'Paid', { accountUsed: 'SBI' }),
              r('fixed', 'RBL bill', '5000', 'Paid', { accountUsed: 'SBI', transferTo: 'RBL CC' })],
  semifixed: [r('semifixed', 'Broadband', '899', 'Paid', { paymentMode: 'ICICI Credit Card' })],
  variable:  [r('variable', 'Groceries', '3000', 'Paid', { accountUsed: 'RBL Card' }),
              r('variable', 'Snacks', '200', 'Paid', { paymentMode: 'UPI' }),
              r('variable', 'Books', '100', 'Paid', { accountUsed: 'SBI', paymentAccount: 'ICICI CC' })],
});
// March (open month, clock 2026-03-04). By hand:
//   SBI      = Fixed EMI 12,000 + Semi Fixed Electricity 3,000 + Unexpected Shopping 2,000 = 17,000.00
//   RBL CC   = 1,999.99 + 4,250.50 + 750 = 7,000.49 paid; Phone 599 pending (earlier name "RBL Card"); bill received 6,000
//   ICICI CC = Broadband 899 (linked Payment Mode) + Fuel 2,100.25 = 2,999.25 paid; Movie 1,500 delayed
//   HDFC     = 300 (archived account, still shown because it has spending)
//   Unassigned = Tea 450 (generic UPI mode) + Old entry 120 = 570.00
//   Card bills & transfers = 6,000 (SBI → RBL CC), not in any account
//   Expenses paid = 17,000 + 7,000.49 + 2,999.25 + 300 + 570 + 6,000 = 33,869.74 ; still to pay 599 + 1,500 = 2,099
//   Fixed paid 12,000 + 1,999.99 + 6,000 = 19,999.99 · Semi Fixed 3,000 + 899 = 3,899 (pending 599)
//   Variable 4,250.50 + 2,100.25 + 450 + 120 = 6,920.75 (delayed 1,500) · Unexpected 2,000 + 750 + 300 = 3,050
const march = () => month('March', {
  income:     [r('income', 'Salary', '120000', 'Paid', { accountReceived: 'SBI' })],
  savings:    [r('savings', 'RD', '10000', 'Saved', { accountUsed: 'SBI' })],
  fixed:      [r('fixed', 'Home loan EMI', '12000', 'Paid', { accountUsed: 'SBI', paymentMode: 'Auto Debit' }),
               r('fixed', 'Insurance', '1999.99', 'Paid', { accountUsed: 'RBL CC' }),
               r('fixed', 'RBL bill', '6000', 'Paid', { accountUsed: 'SBI', transferTo: 'RBL CC' })],
  semifixed:  [r('semifixed', 'Electricity', '3000', 'Paid', { accountUsed: 'SBI', paymentMode: 'UPI' }),
               r('semifixed', 'Broadband', '899', 'Paid', { paymentMode: 'ICICI Credit Card' }),
               r('semifixed', 'Phone', '599', 'Pending', { accountUsed: 'RBL Card' })],
  variable:   [r('variable', 'Groceries', '4250.50', 'Paid', { accountUsed: 'RBL CC' }),
               r('variable', 'Fuel', '2100.25', 'Paid', { accountUsed: 'ICICI CC' }),
               r('variable', 'Tea', '450', 'Paid', { paymentMode: 'UPI - PhonePe' }),
               r('variable', 'Old entry', '120', 'Paid'),
               r('variable', 'Movie', '1500', 'Delayed', { accountUsed: 'ICICI CC' })],
  unexpected: [r('unexpected', 'Shopping', '2000', 'Paid', { accountUsed: 'SBI' }),
               r('unexpected', 'Repair', '750', 'Paid', { accountUsed: 'RBL CC', paymentMode: 'ICICI Credit Card' }),
               r('unexpected', 'Old HDFC', '300', 'Paid', { accountUsed: 'HDFC' })],
  lending:    [r('lending', 'Friend', '5000', 'Partially Paid', { personName: 'Friend', type: 'Lent', returned: '1000', accountUsed: 'SBI' })],
  nextmonth:  [r('nextmonth', 'Advance', '700', 'Staged', { accountUsed: 'SBI', targetSection: 'Variable' })],
});
function seed(drive) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(JAN, jan()); drive.put(FEB, feb()); drive.put(MARCH, march());
  drive.put(APRIL, month('April', {}));
  drive.put(PLAN, planFile());
}

// ── independent oracle (BigInt paise; precedence per V2_ACCOUNTS_SPEC "Account model") ──
const paise = v => {
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(String(v ?? '').replace(/[₹,\s]/g, ''));
  if (!m || (m[2] === '' && !m[3])) return 0n;
  const f = (m[3] || '').padEnd(3, '0');
  const p = BigInt(m[2] || '0') * 100n + BigInt(f.slice(0, 2)) + (Number(f[2]) >= 5 ? 1n : 0n);
  return m[1] ? -p : p;
};
const key = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const GENERIC = new Set(['upi', 'cash', 'auto debit', 'upi - phonepe', 'neft']);
function oracleAccounts(sections, accounts = ACCOUNTS) {
  const names = new Map(), links = new Map();
  accounts.forEach(a => [a.name, ...(a.aliases || [])].forEach(x => names.set(key(x), a.name)));
  accounts.forEach(a => (a.modes || []).forEach(x => { if (!GENERIC.has(key(x))) links.set(key(x), a.name); }));
  const out = { Unassigned: 0n }, add = (k, p) => { out[k] = (out[k] || 0n) + p; };
  let paid = 0n, open = 0n, transfers = 0n;
  for (const s of ['fixed', 'semifixed', 'variable', 'unexpected']) for (const row of sections[s] || []) {
    const st = key(row.status);
    if (st === 'pending' || st === 'delayed') { open += paise(row.amount); continue; }
    if (st !== 'paid') continue;
    const p = paise(row.amount); paid += p;
    if (key(row.transferTo)) { transfers += p; continue; }
    const own = String(row.paymentAccount ?? '').trim() || String(row.accountUsed ?? '').trim();
    if (own) add(names.get(key(own)) || own, p);
    else if (links.has(key(row.paymentMode))) add(links.get(key(row.paymentMode)), p);
    else add('Unassigned', p);
  }
  return { byAccount: out, paid, open, transfers };
}
const inr = p => { const neg = p < 0n; if (neg) p = -p; const s = (p / 100n).toString(), last3 = s.slice(-3), rest = s.slice(0, -3);
  return (neg ? '−' : '') + '₹' + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3 + '.' + String(p % 100n).padStart(2, '0'); };

// ── page helpers ──
const card = (page, name) => page.locator('.acct-card', { has: page.locator('.acct-name', { hasText: new RegExp(`^${name}$`) }) });
async function openAccounts(page, app) {
  await app.tab('Accounts');
  await expect(page.locator('#content')).toContainText('Expenses by account');
  await expect(page.locator('#content')).not.toContainText('Reading your account list');
  await expect(page.locator('#content')).not.toContainText('Reading earlier months');
}
async function cardTotals(page) {
  return page.locator('.acct-card').evaluateAll(cs => Object.fromEntries(cs.map(c => [c.querySelector('.acct-name').textContent.trim(),
    { paid: c.querySelector('.acct-total strong').textContent.trim(), sub: c.querySelector('.acct-total .acct-sub:last-child').textContent.trim(), archived: c.textContent.includes('Archived') }])));
}
async function trendTable(page, css) {
  return page.locator(css).evaluate(t => ({
    head: [...t.querySelectorAll('thead th')].map(th => th.textContent.trim()),
    rows: Object.fromEntries([...t.querySelectorAll('tbody tr')].map(tr => [tr.cells[0].textContent.trim().replace(/\s+/g, ' '), [...tr.cells].slice(1).map(td => td.textContent.trim())])) }));
}
// Rows of the open expense table, read from the DOM (desktop table or mobile cards) — what the user sees
async function tableRows(page, app) {
  const mobile = await app.isMobile();
  return page.evaluate(mobile => {
    const val = el => !el ? '' : el.dataset && el.dataset.raw !== undefined ? el.dataset.raw : el.value;
    if (!mobile) {
      const head = [...document.querySelectorAll('#dataTable thead th')].map(th => th.textContent.trim());
      return [...document.querySelectorAll('#dataTable tbody tr[data-id]')].map(tr => Object.fromEntries(head.map((h, i) => [h, val(tr.cells[i]?.querySelector('input,select'))])));
    }
    return [...document.querySelectorAll('.row-card[data-id]')].map(c => Object.fromEntries([...c.querySelectorAll('.form-group')].map(g =>
      [g.querySelector('.form-label').textContent.trim(), val(g.querySelector('input,select,textarea'))])));
  }, mobile);
}
const fromTable = rows => rows.map(x => ({ amount: x['Amount (₹)'], status: x['Status'], accountUsed: x['Account Used'], paymentMode: x['Payment Mode'], transferTo: x['Card Bill / Transfer To'] }));
async function pickMonth(page, short) {
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: short }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
}
async function rowCtl(page, app, id, css) {
  if (await app.isMobile()) {
    const c = page.locator(`.row-card[data-id="${id}"]`);
    if (!(await c.evaluate(e => e.open))) await c.locator('summary').click();
    return c.locator(css).first();
  }
  await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  return page.locator(`tr[data-id="${id}"]`).locator(css).first();
}
async function download(page, trigger) {
  const dl = page.waitForEvent('download');
  await trigger();
  const f = await dl;
  return { name: f.suggestedFilename(), buf: fs.readFileSync(await f.path()) };
}
async function readXlsx(page, buf) {
  return page.evaluate(b64 => {
    const w = XLSX.read(b64, { type: 'base64' });
    return Object.fromEntries(w.SheetNames.map(s => [s, XLSX.utils.sheet_to_json(w.Sheets[s], { header: 1, defval: '' })]));
  }, buf.toString('base64'));
}
const MARCH_EXPECTED = { SBI: 1700000n, 'RBL CC': 700049n, 'ICICI CC': 299925n, HDFC: 30000n, Unassigned: 57000n };

test('CERT-REC-E1 one month, every surface: tables → Accounts cards/recon/month-by-month → Dashboard → Insights → Drive JSON → Excel → JSON backup', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();

  // 0. sanity: the oracle reproduces the hand-worked numbers from the seeded file
  const o = oracleAccounts(march());
  expect(o.byAccount).toEqual(MARCH_EXPECTED);
  expect([o.paid, o.open, o.transfers]).toEqual([3386974n, 209900n, 600000n]);

  // 1. the expense tables as displayed (Account Used shown in every table) reconcile to the same account totals
  const shown = {};
  for (const [tab, k] of [['Fixed Exp', 'fixed'], ['Bills & Utilities', 'semifixed'], ['Variable', 'variable'], ['Unexpected', 'unexpected']]) {
    await app.tab(tab);
    shown[k] = fromTable(await tableRows(page, app));
    expect(shown[k].length, `${tab} rows`).toBe(march()[k].length);
  }
  // Legacy-free month: what the tables show = what is counted (linked-mode rows show "" in Account Used: documented)
  expect(oracleAccounts(shown).byAccount).toEqual(MARCH_EXPECTED);
  expect(shown.semifixed.find(x => x.paymentMode === 'ICICI Credit Card').accountUsed).toBe('');

  // 2. Accounts tab: cards, transfers, reconciliation panel
  await openAccounts(page, app);
  const cards = await cardTotals(page);
  expect(Object.keys(cards)).toEqual(['SBI', 'RBL CC', 'ICICI CC', 'HDFC', 'Unassigned']);    // highest paid first, Unassigned last
  for (const [name, p] of Object.entries(MARCH_EXPECTED)) expect(cards[name].paid, name).toBe(inr(p));
  expect(cards['RBL CC'].sub).toContain('+ ₹599.00 to pay');
  expect(cards['ICICI CC'].sub).toContain('+ ₹1,500.00 to pay');
  expect(cards['HDFC'].archived).toBe(true);
  await expect(page.locator('.acct-recon')).toContainText('₹33,869.74');
  await expect(page.locator('.acct-recon')).toContainText('= accounts ₹27,869.74 + card bills & transfers ₹6,000.00');   // 33,869.74 − 6,000
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await expect(page.locator('.acct-recon')).toContainText('₹2,099.00');
  await card(page, 'RBL CC').locator('summary').click();
  await expect(card(page, 'RBL CC')).toContainText('Bill payments to this account this month: ₹6,000.00');
  await card(page, 'ICICI CC').locator('summary').click();
  await expect(card(page, 'ICICI CC')).toContainText('ICICI CC · linked from Payment Mode');

  // 3. month by month: Jan/Feb read from Drive (renamed alias, linked mode and legacy column applied), March live
  const tr = await trendTable(page, '.acct-trend');
  expect(tr.head).toEqual(['Account', 'Jan 26', 'Feb 26', 'Mar 26*']);
  expect(tr.rows).toEqual({
    SBI: ['₹12,000.00', '₹12,000.00', '₹17,000.00'],
    'RBL CC': ['—', '₹3,000.00', '₹7,000.49'],
    'ICICI CC': ['₹1,000.00', '₹999.00', '₹2,999.25'],      // Feb: 899 linked mode + 100 legacy Payment Account
    HDFC: ['—', '—', '₹300.00'],
    Unassigned: ['—', '₹200.00', '₹570.00'],
    'Card bills & transfers': ['—', '₹5,000.00', '₹6,000.00'],
    'Expenses paid': ['₹13,000.00', '₹21,199.00', '₹33,869.74'],
  });
  expect(oracleAccounts(feb()).paid).toBe(2119900n);

  // 4. Dashboard: Expenses Paid card, still to pay, breakdown by section
  await app.tab('Dashboard');
  await expect(page.locator('.stat-card.expenses .stat-value')).toHaveText('₹33,869.74');
  await expect(page.locator('.stat-card.expenses')).toContainText('Still to pay: ₹2,099.00');
  const bd = await page.locator('.bd-table tbody tr').evaluateAll(trs => trs.map(t => [...t.cells].map(c => c.textContent.trim())));
  expect(bd.slice(0, 5)).toEqual([
    ['Fixed', '₹19,999.99', '-', '-'], ['Bills & Utilities', '₹3,899.00', '₹599.00', '-'],
    ['Variable', '₹6,920.75', '-', '₹1,500.00'], ['Unexpected', '₹3,050.00', '-', '-'],
    ['Total Expenses', '₹33,869.74', '₹599.00', '₹1,500.00']]);

  // 5. Insights: monthly figures and the Fixed budget (25,000 limit; 19,999.99 spent → 5,000.01 left)
  await app.tab('Insights');
  await expect(page.locator('#content')).not.toContainText('Reading earlier months');
  const it = await trendTable(page, '.trend-details .trend-table');
  expect(Object.entries(it.rows).map(([k, v]) => [k, v[1]])).toEqual([
    ['January 2026', '₹13,000.00'], ['February 2026', '₹21,199.00'], ['March 2026 (open month)', '₹33,869.74']]);
  await expect(page.locator('.budget-row')).toContainText('Spent ₹19,999.99 of ₹25,000.00');
  await expect(page.locator('.budget-row')).toContainText('Left ₹5,000.01');

  // 6. Save → the JSON in (fake) Drive: rows unchanged, and the oracle on the stored file gives the same totals
  const before = drive.log.filter(l => l.kind === 'update').length;
  await page.evaluate(() => saveToGDrive());
  await expect.poll(() => drive.log.filter(l => l.kind === 'update').length).toBeGreaterThan(before);
  // Saving also syncs the Staged Next Month row into April's file (automatic Next Month sync):
  // it is then marked Migrated in March — the only change to the stored rows
  await expect.poll(() => drive.content(MARCH).nextmonth[0].status).toBe('Migrated');
  const stored = drive.content(MARCH);
  const expected = { ...march(), nextmonth: march().nextmonth.map(r => ({ ...r, status: 'Migrated' })) };
  for (const k of ['income', 'savings', 'fixed', 'semifixed', 'variable', 'unexpected', 'lending', 'nextmonth'])
    expect(stored[k].map(({ balance, ...x }) => x), `stored ${k}`).toEqual(expected[k]);   // lending balance is derived
  expect(oracleAccounts(stored)).toEqual(o);                                // Next Month never counted in March's totals
  const aprilCarried = drive.content(APRIL).variable.filter(r => r._carriedFromId === 'nextmonth_Advance');
  expect(aprilCarried).toHaveLength(1);
  expect(aprilCarried[0]).toMatchObject({ source: 'Advance', amount: '700', accountUsed: 'SBI', status: 'Pending', month: 'April' });

  // 7. Excel export: Dashboard sheet + section sheets (Account Used / Transfer To / Payment Mode columns) reconcile
  await app.tab('Dashboard');
  const xl = await download(page, () => page.getByRole('button', { name: /Export Excel/ }).click());
  expect(xl.name).toBe('March-2026_Salary_Tracker.xlsx');
  const wb = await readXlsx(page, xl.buf);
  const find = label => { for (const row of wb.Dashboard) { const i = row.indexOf(label); if (i >= 0) return row[i + 1]; } };
  expect(find('Total Expenses (Paid)')).toBe(33869.74);
  const xlRows = {};
  for (const [k, s] of Object.entries({ fixed: 'Fixed Expenses', semifixed: 'Bills & Utilities', variable: 'Variable Exp', unexpected: 'Unexpected Exp' })) {
    const [, headers, ...rows] = wb[s];
    xlRows[k] = rows.map(x => Object.fromEntries(headers.map((h, i) => [h, x[i]]))).map(x => ({ amount: String(x['Amount (₹)']), status: x['Status'],
      accountUsed: x['Account Used'], paymentMode: x['Payment Mode'], transferTo: x['Card Bill / Transfer To'] }));
  }
  expect(oracleAccounts(xlRows)).toEqual(o);              // with the plan's aliases/links applied, the export reproduces every account total
  expect(Object.keys(wb).some(s => /account/i.test(s))).toBe(false);   // observation: no account-wise sheet in the export

  // 8. JSON backup download = what Save wrote (apart from the save timestamp)
  const bk = await download(page, () => page.evaluate(() => downloadMonthJson()));
  expect(bk.name).toBe(MARCH);
  const backup = JSON.parse(bk.buf.toString('utf8'));
  const { _saved: s1, ...b1 } = backup, { _saved: s2, ...b2 } = stored;
  expect(b1).toEqual(b2);
  expect(oracleAccounts(backup)).toEqual(o);
  expect(app.consoleErrors).toEqual([]);
});

test('CERT-REC-E2 edits, reassignment, status change and delete before and after Save; reload; the saved month in the next month\'s history', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  // amount edit: Groceries 4,250.50 → 5,000 (RBL CC +749.50)
  await app.tab('Variable');
  const amt = await rowCtl(page, app, 'variable_Groceries', '.money-input');
  await amt.click(); await amt.fill('5000'); await amt.press('Tab');
  // delete Old entry 120 (Unassigned)
  await app.deleteRow('variable_Oldentry');
  await app.confirm(true, 'Delete Row');
  if (await page.locator('#confirmModal.open').count()) await app.confirm(false, 'Also delete from Master?');
  // reassignment: Shopping 2,000 SBI → ICICI CC
  await app.tab('Unexpected');
  await (await rowCtl(page, app, 'unexpected_Shopping', `select[onchange*="'accountUsed'"]`)).selectOption('ICICI CC');
  // status change: Phone 599 Pending → Paid (counts for RBL CC via its earlier name)
  await app.tab('Bills & Utilities');
  await (await rowCtl(page, app, 'semifixed_Phone', `select[onchange*="'status'"]`)).selectOption('Paid');
  // By hand: SBI 12,000 + 3,000 = 15,000 · RBL 1,999.99 + 5,000 + 750 + 599 = 8,348.99 · ICICI 899 + 2,100.25 + 2,000 = 4,999.25
  //          HDFC 300 · Unassigned 450 · transfers 6,000 → 35,098.24 ; still to pay 1,500
  const after = { SBI: '₹15,000.00', 'RBL CC': '₹8,348.99', 'ICICI CC': '₹4,999.25', HDFC: '₹300.00', Unassigned: '₹450.00' };
  await openAccounts(page, app);
  let c = await cardTotals(page);
  for (const [k, v] of Object.entries(after)) expect(c[k].paid, k).toBe(v);
  await expect(page.locator('.acct-recon')).toContainText('₹35,098.24');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  await expect(page.locator('.acct-recon')).toContainText('₹1,500.00');
  let tr = await trendTable(page, '.acct-trend');
  expect(tr.rows['RBL CC'][2]).toBe('₹8,348.99');
  expect(tr.rows['Expenses paid'][2]).toBe('₹35,098.24');
  await app.tab('Dashboard');
  await expect(page.locator('.stat-card.expenses .stat-value')).toHaveText('₹35,098.24');

  // Save → stored JSON carries exactly these edits
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).unexpected[0].accountUsed).toBe('ICICI CC');
  const stored = drive.content(MARCH);
  expect(stored.variable.map(x => [x.source, x.amount])).toEqual([['Groceries', '5000'], ['Fuel', '2100.25'], ['Tea', '450'], ['Movie', '1500']]);
  expect(stored.semifixed.find(x => x.source === 'Phone').status).toBe('Paid');
  const o = oracleAccounts(stored);
  expect(o.byAccount).toEqual({ SBI: 1500000n, 'RBL CC': 834899n, 'ICICI CC': 499925n, HDFC: 30000n, Unassigned: 45000n });
  expect(o.paid).toBe(3509824n);

  // after Save: an unsaved edit (Fuel → Pending) shows at once …
  await app.tab('Variable');
  await (await rowCtl(page, app, 'variable_Fuel', `select[onchange*="'status'"]`)).selectOption('Pending');
  await openAccounts(page, app);
  c = await cardTotals(page);
  expect(c['ICICI CC'].paid).toBe('₹2,899.00');                                     // 4,999.25 − 2,100.25
  expect(c['ICICI CC'].sub).toContain('+ ₹3,600.25 to pay');                       // Movie 1,500 delayed + Fuel 2,100.25
  await expect(page.locator('.acct-recon')).toContainText('₹32,997.99');            // 35,098.24 − 2,100.25
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  // … and a reload without saving brings back exactly the saved state
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  c = await cardTotals(page);
  for (const [k, v] of Object.entries(after)) expect(c[k].paid, `reloaded ${k}`).toBe(v);

  // month switch: in April the saved March is read back from Drive into the month-by-month table
  await pickMonth(page, 'Apr');
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  await openAccounts(page, app);
  await expect(page.locator('.acct-recon')).toContainText('₹0.00');
  tr = await trendTable(page, '.acct-trend');
  expect(tr.head).toEqual(['Account', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26*']);
  expect(tr.rows['SBI']).toEqual(['₹12,000.00', '₹12,000.00', '₹15,000.00', '—']);
  expect(tr.rows['RBL CC']).toEqual(['—', '₹3,000.00', '₹8,348.99', '—']);
  expect(tr.rows['ICICI CC']).toEqual(['₹1,000.00', '₹999.00', '₹4,999.25', '—']);
  expect(tr.rows['Expenses paid']).toEqual(['₹13,000.00', '₹21,199.00', '₹35,098.24', '—']);
  // March's staged Next Month row (700, Account Used SBI) was never counted in March; carried into April it
  // becomes a Pending Variable expense that keeps its account
  expect((await cardTotals(page))['SBI'].sub).toContain('+ ₹700.00 to pay');
  await expect(page.locator('.acct-recon')).toContainText('₹700.00');
  expect(app.consoleErrors).toEqual([]);
});

test('CERT-REC-E3 rename (alias) applies to every month, archive keeps totals, month files never rewritten', async ({ page, drive, app }) => {
  seed(drive);
  const monthsBefore = [JAN, FEB, MARCH].map(f => JSON.stringify(drive.content(f)));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await openAccounts(page, app);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  const rows = page.locator('#accountRows .account-row');
  await rows.nth(0).locator('input').fill('SBI Savings');               // rename SBI
  await rows.nth(2).locator('.acct-archive-btn').click();              // archive ICICI CC
  await page.getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsModal')).not.toHaveClass(/open/);
  const saved = drive.content(PLAN).accounts;
  expect(saved.map(a => [a.id, a.name, a.aliases || [], !!a.archived, a.modes || []])).toEqual([
    ['acc_sbi', 'SBI Savings', ['SBI'], false, []], ['acc_rbl', 'RBL CC', ['RBL Card'], false, []],
    ['acc_icici', 'ICICI CC', [], true, ['ICICI Credit Card']], ['acc_hdfc', 'HDFC', [], true, []]]);
  const c = await cardTotals(page);
  expect(c['SBI Savings'].paid).toBe('₹17,000.00');
  expect(c['SBI']).toBeUndefined();
  expect([c['ICICI CC'].paid, c['ICICI CC'].archived]).toEqual(['₹2,999.25', true]);   // archived, still counted (incl. linked mode)
  await expect(page.locator('.acct-recon')).toContainText('₹33,869.74');
  await expect(page.locator('.acct-recon')).toContainText('Matches the Dashboard');
  const tr = await trendTable(page, '.acct-trend');
  expect(tr.rows['SBI Savings']).toEqual(['₹12,000.00', '₹12,000.00', '₹17,000.00']);
  expect(tr.rows['ICICI CC']).toEqual(['₹1,000.00', '₹999.00', '₹2,999.25']);
  expect(tr.rows['SBI']).toBeUndefined();
  expect([JAN, FEB, MARCH].map(f => JSON.stringify(drive.content(f)))).toEqual(monthsBefore);
  expect(drive.log.filter(l => (l.kind === 'update' || l.kind === 'create') && /_Salary_Tracker\.json$/.test(l.name || ''))).toEqual([]);
  // the old name still shows honestly in the row, the archived account in its dropdown
  await app.tab('Fixed Exp');
  await expect((await rowCtl(page, app, 'fixed_HomeloanEMI', `select[onchange*="'accountUsed'"]`)).locator('option:checked')).toHaveText('SBI (now SBI Savings)');
  await app.tab('Variable');
  await expect((await rowCtl(page, app, 'variable_Fuel', `select[onchange*="'accountUsed'"]`)).locator('option:checked')).toHaveText('ICICI CC (archived)');
  expect(app.consoleErrors).toEqual([]);
});
