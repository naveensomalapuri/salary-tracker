// V2-20 account-wise consolidated expense totals. Every expected value is worked out by hand in
// the comment next to it, or by the independent BigInt oracle below — never with the app's own
// functions. Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

const r = (amount, status, paymentAccount, extra = {}) => ({ source: extra.source || 'x', amount, status, paymentAccount, ...extra });
const byName = res => Object.fromEntries(res.accounts.map(g => [g.name, { paid: g.paidP, open: g.openP, n: g.count }]));

describe('V2-20 account totals', () => {
  const LIST = [{ name: 'SBI CC', kind: 'Credit card' }, { name: 'ICICI CC', kind: 'Credit card' }, { name: 'SBI Savings', kind: 'Bank account' }, { name: 'HDFC Savings', kind: 'Bank account' }];
  const month = () => ({
    fixed:      [r('5000', 'Paid', 'SBI CC'), r('21450', 'Paid', 'SBI Savings', { source: 'Home loan EMI' })],
    semifixed:  [r('8000', 'Paid', 'sbi cc '), r('700', 'Pending', 'SBI CC')],
    variable:   [r('5500', 'Paid', 'SBI CC'), r('300.50', 'Paid', 'ICICI CC'), r('999.99', 'Paid', ''), r('250', 'Delayed', 'ICICI CC'), r('9999', '', 'SBI CC'), r('77', 'Cancelled', 'SBI CC')],
    unexpected: [r('1200', 'paid', 'ICICI  CC'), r('45.45', 'Paid', undefined)],
    income:     [r('100000', 'Paid', 'SBI Savings')],      // not an expense
    savings:    [r('5000', 'Saved', 'SBI Savings')],       // not an expense
    lending:    [r('3000', 'Partially Paid', 'SBI CC')],    // not an expense
    nextmonth:  [r('600', 'Staged', 'SBI CC')],            // not an expense
  });

  test("the owner's example: SBI CC = Fixed 5,000 + Semi Fixed 8,000 + Variable 5,500 = 18,500", () => {
    const app = loadApp();
    const t = byName(app.accountTotals(month(), LIST));
    assert.deepEqual(t['SBI CC'], { paid: 1850000, open: 70000, n: 4 });      // 5,000 + 8,000 + 5,500 paid; 700 pending; blank/Cancelled not expenses
    assert.deepEqual(t['ICICI CC'], { paid: 150050, open: 25000, n: 3 });     // 300.50 + 1,200 paid ("ICICI  CC" = same account); 250 delayed
    assert.deepEqual(t['SBI Savings'], { paid: 2145000, open: 0, n: 1 });     // EMI 21,450; income / savings rows ignored
    assert.deepEqual(t['HDFC Savings'], { paid: 0, open: 0, n: 0 });          // listed account shows at ₹0
    assert.deepEqual(t['Unassigned'], { paid: 104544, open: 0, n: 2 });       // 999.99 + 45.45
  });
  test('sum of all account totals incl. Unassigned = expenses paid on the Dashboard (and still-to-pay likewise)', () => {
    const app = loadApp();
    const res = app.accountTotals(month(), LIST);
    const t = app.computeTotals(month());
    // by hand: 18,500 + 1,500.50 + 21,450 + 1,045.44 = 42,495.94 paid; 700 + 250 = 950 open
    assert.equal(res.accounts.reduce((s, g) => s + g.paidP, 0), 4249594);
    assert.equal(Math.round(t.expPaid * 100), 4249594);
    assert.equal(res.accounts.reduce((s, g) => s + g.openP, 0), 95000);
    assert.equal(Math.round((t.expPending + t.expDelayed) * 100), 95000);
  });
  test('ordering: highest paid first, Unassigned last; Unassigned hidden when every expense has an account', () => {
    const app = loadApp();
    assert.deepEqual([...app.accountTotals(month(), LIST).accounts.map(g => g.name)], ['SBI Savings', 'SBI CC', 'ICICI CC', 'HDFC Savings', 'Unassigned']);
    const none = app.accountTotals({ variable: [r('10', 'Paid', 'SBI CC')] }, LIST).accounts.map(g => g.name);
    assert.equal(none.includes('Unassigned'), false);
  });
  test('a name not in the list still gets its own total (never dropped into another account)', () => {
    const app = loadApp();
    const res = app.accountTotals({ fixed: [r('100', 'Paid', 'Old Axis Card')] }, LIST);
    const g = res.accounts.find(x => x.name === 'Old Axis Card');
    assert.equal(g.paidP, 10000); assert.equal(g.listed, false);
  });
  test('card bill / transfer rows are not spending: kept out of every account, shown separately, reconcile', () => {
    const app = loadApp();
    const d = { fixed: [r('18500', 'Paid', 'SBI Savings', { source: 'SBI CC bill', transferTo: 'SBI CC' }), r('21450', 'Paid', 'SBI Savings')],
                variable: [r('5500', 'Paid', 'SBI CC'), r('1000', 'Pending', 'HDFC Savings', { transferTo: 'ICICI CC' })] };
    const res = app.accountTotals(d, LIST);
    const t = byName(res);
    assert.equal(t['SBI Savings'].paid, 2145000);          // the EMI only — not the 18,500 bill
    assert.equal(t['SBI CC'].paid, 550000);                // purchases only
    assert.equal(res.accounts.find(g => g.name === 'SBI CC').receivedP, 1850000);
    assert.equal(res.transfers.paidP, 1850000); assert.equal(res.transfers.openP, 100000);
    // accounts 21,450 + 5,500 = 26,950 + transfers 18,500 = 45,450 = expenses paid
    assert.equal(res.accounts.reduce((s, g) => s + g.paidP, 0) + res.transfers.paidP, 4545000);
    assert.equal(Math.round(app.computeTotals(d).expPaid * 100), 4545000);
  });
  test('reconciliation holds for 300 random months (independent BigInt oracle from integer paise)', () => {
    const app = loadApp();
    let seed = 20261229;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const names = ['SBI CC', 'sbi cc', 'ICICI CC', 'SBI Savings', '', 'Cash'];
    const statuses = ['Paid', 'Pending', 'Delayed', 'paid', '', 'Cancelled'];
    for (let m = 0; m < 300; m++) {
      const d = {}; let paid = 0n, open = 0n, transfers = 0n;
      for (const k of ['fixed', 'semifixed', 'variable', 'unexpected']) {
        d[k] = [];
        for (let i = rnd(6); i > 0; i--) {
          const p = BigInt(rnd(5000000));                       // up to ₹50,000 in whole paise
          const amount = `${p / 100n}.${String(p % 100n).padStart(2, '0')}`;
          const status = statuses[rnd(statuses.length)], transfer = rnd(8) === 0 ? 'SBI CC' : '';
          d[k].push({ amount, status, paymentAccount: names[rnd(names.length)], transferTo: transfer });
          const s = status.toLowerCase();
          if (s === 'paid') { paid += p; if (transfer) transfers += p; }
          else if (s === 'pending' || s === 'delayed') open += p;
        }
      }
      const res = app.accountTotals(d, []);
      assert.equal(BigInt(res.accounts.reduce((s, g) => s + g.paidP, 0)) + BigInt(res.transfers.paidP), paid, `month ${m}`);
      assert.equal(BigInt(res.transfers.paidP), transfers, `month ${m} transfers`);
      assert.equal(BigInt(res.paidP), paid); assert.equal(BigInt(res.openP), open);
      assert.equal(BigInt(Math.round(app.computeTotals(d).expPaid * 100)), paid, `month ${m} vs Dashboard`);
    }
  });
  test('month summary for the trend table: paid per account, transfers and the total', () => {
    const app = loadApp();
    const s = app.accountMonthSummary({ variable: [r('10.10', 'Paid', 'SBI CC'), r('5', 'Paid', ''), r('7', 'Paid', 'SBI Savings', { transferTo: 'SBI CC' })] });
    assert.equal(s.byKey['sbi cc'], 1010); assert.equal(s.byKey[''], 500); assert.equal(s.transfersP, 700); assert.equal(s.paidP, 2210);
  });
});

describe('V2-20 account list (plan file) and dropdowns', () => {
  test('plan file: accounts must be a list of { name }; kept as written by normalisePlan', () => {
    const app = loadApp();
    assert.equal(app.planShapeError({ accounts: 'SBI' }), '"accounts" must be a list of { name, kind, archived?, aliases? }');
    assert.equal(app.planShapeError({ accounts: [{ kind: 'Bank account' }] }), '"accounts" must be a list of { name, kind, archived?, aliases? }');
    assert.equal(app.planShapeError({ accounts: [{ name: 'SBI CC', kind: 'Credit card' }] }), '');
    assert.equal(app.planShapeError({}), '');                           // older plan files have no accounts
    assert.equal(app.normalisePlan({ accounts: [{ name: 'SBI CC', kind: 'Credit card' }] }).accounts[0].name, 'SBI CC');
    assert.equal(app.normalisePlan({}).accounts.length, 0);
  });
  test('Payment Account options: your list first, then names already used (case-insensitive, no duplicates)', () => {
    const app = loadApp();
    app.__set('plan', { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [{ name: 'SBI CC' }, { name: 'SBI Savings' }] });
    app.__set('data', { variable: [{ paymentAccount: 'sbi cc' }, { paymentAccount: 'Old Card' }], fixed: [{ transferTo: 'ICICI CC' }] });
    // then names used this month, table by table (Fixed before Variable), then master.json's
    assert.deepEqual([...app.colOpts({ key: 'paymentAccount', opts: ['From Master', 'old card'] })], ['SBI CC', 'SBI Savings', 'ICICI CC', 'Old Card', 'From Master']);
    assert.deepEqual([...app.colOpts({ key: 'paymentMode', opts: ['UPI'] })], ['UPI']);    // other dropdowns unchanged
  });
  test('the four expense tables and Next Month have the optional Payment Account column; other tables do not', () => {
    const app = loadApp();
    const S = app.__get('CANONICAL_SCHEMAS');
    const has = k => S[k].some(c => c.key === 'paymentAccount');
    assert.deepEqual(['fixed', 'semifixed', 'variable', 'unexpected', 'nextmonth'].map(has), [true, true, true, true, true]);
    assert.deepEqual(['income', 'savings', 'lending'].map(has), [false, false, false]);
  });
});

describe('V2-21 rename and archive (owner requirement 3)', () => {
  const PLAN = accounts => ({ _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts });
  test("the owner's example: SBI Account = EMI 12,000 + Electricity 3,000 + Groceries 5,000 = 20,000", () => {
    const app = loadApp();
    const d = { fixed: [r('12000', 'Paid', 'SBI Account', { source: 'EMI' })], semifixed: [r('3000', 'Paid', 'SBI Account', { source: 'Electricity' })],
                variable: [r('5000', 'Paid', 'SBI Account', { source: 'Groceries' }), r('2500', 'Paid', 'SBI Credit Card')] };
    const t = byName(app.accountTotals(d, [{ name: 'SBI Account' }, { name: 'SBI Credit Card' }]));
    assert.deepEqual(t['SBI Account'], { paid: 2000000, open: 0, n: 3 });     // 12,000 + 3,000 + 5,000
    assert.deepEqual(t['SBI Credit Card'], { paid: 250000, open: 0, n: 1 });  // same bank, separate account
  });
  test('a renamed account keeps counting rows saved under its earlier names; no row is rewritten', () => {
    const app = loadApp();
    const d = { fixed: [r('100', 'Paid', 'SBI CC')], variable: [r('50.25', 'Paid', 'sbi  credit card'), r('10', 'Pending', 'SBI Card')] };
    const before = JSON.stringify(d);
    const res = app.accountTotals(d, [{ name: 'SBI Card', kind: 'Credit card', aliases: ['SBI CC', 'SBI Credit Card'] }]);
    assert.deepEqual(byName(res), { 'SBI Card': { paid: 15025, open: 1000, n: 3 } });   // 100 + 50.25 paid; 10 pending
    assert.equal(JSON.stringify(d), before);
    // transfers to an old name are credited to the renamed account too
    const tr = app.accountTotals({ fixed: [r('40', 'Paid', 'Savings', { transferTo: 'SBI CC' })] }, [{ name: 'SBI Card', aliases: ['SBI CC'] }]);
    assert.equal(tr.accounts.find(g => g.name === 'SBI Card').receivedP, 4000);
  });
  test('an archived account is hidden at ₹0 but still shows (marked) when it has expenses; totals unchanged', () => {
    const app = loadApp();
    const L = [{ name: 'Old Axis', archived: true }, { name: 'HDFC Savings' }];
    assert.deepEqual([...app.accountTotals({ fixed: [r('5', 'Paid', 'HDFC Savings')] }, L).accounts.map(g => g.name)], ['HDFC Savings']);
    const res = app.accountTotals({ fixed: [r('70', 'Paid', 'Old Axis'), r('5', 'Paid', 'HDFC Savings')] }, L);
    const g = res.accounts.find(x => x.name === 'Old Axis');
    assert.equal(g.paidP, 7000); assert.equal(g.archived, true); assert.equal(g.listed, true);
    assert.equal(res.paidP, 7500);                                                       // 70 + 5
  });
  test('an account literally named "Unassigned" never absorbs rows without an account', () => {
    const app = loadApp();
    const res = app.accountTotals({ fixed: [r('1', 'Paid', ''), r('2', 'Paid', 'Unassigned')] }, [{ name: 'Unassigned' }]);
    assert.deepEqual([...res.accounts.map(g => [g.name, g.unassigned, g.paidP])], [['Unassigned', false, 200], ['Unassigned', true, 100]]);
  });
  test('dropdown: archived accounts and earlier names are not offered; a row still using one shows it, labelled', () => {
    const app = loadApp();
    app.__set('plan', PLAN([{ name: 'SBI Card', aliases: ['SBI CC'] }, { name: 'Old Axis', archived: true }, { name: 'HDFC Savings' }]));
    app.__set('data', { fixed: [{ paymentAccount: 'SBI CC' }, { paymentAccount: 'old axis' }, { paymentAccount: 'Cash' }] });
    assert.deepEqual([...app.colOpts({ key: 'paymentAccount', opts: [] })], ['SBI Card', 'HDFC Savings', 'Cash']);
    const col = { key: 'paymentAccount', opts: [] };
    assert.match(app.selectOptions(col, 'SBI CC'), /<option value="SBI CC" selected>SBI CC \(now SBI Card\)<\/option>/);
    assert.match(app.selectOptions(col, 'old axis'), /<option value="old axis" selected>old axis \(archived\)<\/option>/);
    assert.match(app.selectOptions(col, 'Cash'), /<option value="Cash" selected>Cash<\/option>/);
  });
  test('plan file: archived must be true/false and aliases a list of text; normalisePlan copies aliases', () => {
    const app = loadApp();
    const E = '"accounts" must be a list of { name, kind, archived?, aliases? }';
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', archived: 'yes' }] }), E);
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', aliases: 'B' }] }), E);
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', aliases: [1] }] }), E);
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', archived: true, aliases: ['B'] }] }), '');
    const src = { accounts: [{ name: 'A', aliases: ['B'] }] };
    const n = app.normalisePlan(src);
    n.accounts[0].aliases.push('C');
    assert.deepEqual(src.accounts[0].aliases, ['B']);
  });
});
