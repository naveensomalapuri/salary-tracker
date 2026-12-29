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
    assert.equal(app.planShapeError({ accounts: 'SBI' }), '"accounts" must be a list of { name, kind }');
    assert.equal(app.planShapeError({ accounts: [{ kind: 'Bank account' }] }), '"accounts" must be a list of { name, kind }');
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
