// V2-20 account-wise consolidated expense totals. Every expected value is worked out by hand in
// the comment next to it, or by the independent BigInt oracle below — never with the app's own
// functions. Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

const r = (amount, status, accountUsed, extra = {}) => ({ source: extra.source || 'x', amount, status, accountUsed, ...extra });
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
    const s = app.accountMonthSummary({ variable: [r('10.10', 'Paid', 'SBI CC'), r('5', 'Paid', ''), r('7', 'Paid', 'SBI Savings', { transferTo: 'SBI CC' }),
      r('3', 'Paid', '', { paymentMode: 'RBL Credit Card' }), r('2', 'Paid', '', { paymentMode: 'UPI' }), r('9', 'Pending', 'SBI CC')] });
    assert.deepEqual({ ...s.byName }, { 'SBI CC': 1010 });
    assert.deepEqual({ ...s.byMode }, { 'RBL Credit Card': 300 });           // a specific card: kept by mode until you link it
    assert.equal(s.unassignedP, 700);                                          // 5 (no account) + 2 (UPI is generic)
    assert.equal(s.transfersP, 700); assert.equal(s.paidP, 2710);              // 10.10 + 5 + 7 + 3 + 2 = 27.10; Pending not paid
    // resolved under the current list: unlinked → Unassigned; linked → that account (earlier months follow the link)
    assert.deepEqual({ ...app.resolveMonthSummary(s, []).byKey }, { 'sbi cc': 1010, '': 1000 });
    assert.deepEqual({ ...app.resolveMonthSummary(s, [{ name: 'RBL CC', modes: ['rbl credit card'] }]).byKey }, { 'sbi cc': 1010, 'rbl cc': 300, '': 700 });
  });
});

describe('V2-20 account list (plan file) and dropdowns', () => {
  test('plan file: accounts must be a list of { name }; kept as written by normalisePlan', () => {
    const app = loadApp();
    assert.equal(app.planShapeError({ accounts: 'SBI' }), '"accounts" must be a list of { name, kind, archived?, aliases?, modes? }');
    assert.equal(app.planShapeError({ accounts: [{ kind: 'Bank account' }] }), '"accounts" must be a list of { name, kind, archived?, aliases?, modes? }');
    assert.equal(app.planShapeError({ accounts: [{ name: 'SBI CC', kind: 'Credit card' }] }), '');
    assert.equal(app.planShapeError({}), '');                           // older plan files have no accounts
    assert.equal(app.normalisePlan({ accounts: [{ name: 'SBI CC', kind: 'Credit card' }] }).accounts[0].name, 'SBI CC');
    assert.equal(app.normalisePlan({}).accounts.length, 0);
  });
  test('Account Used options: your list first, then names already used (case-insensitive, no duplicates)', () => {
    const app = loadApp();
    app.__set('plan', { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [{ name: 'SBI CC' }, { name: 'SBI Savings' }] });
    app.__set('data', { variable: [{ accountUsed: 'sbi cc' }, { paymentAccount: 'Old Card' }], fixed: [{ transferTo: 'ICICI CC' }] });
    // your accounts A→Z, then every other name A→Z
    assert.deepEqual([...app.colOpts({ key: 'accountUsed', opts: ['From Master', 'old card'] })], ['SBI CC', 'SBI Savings', 'From Master', 'ICICI CC', 'Old Card']);
    assert.deepEqual([...app.colOpts({ key: 'paymentMode', opts: ['UPI'] })], ['UPI']);    // other dropdowns unchanged
  });
  test('one account column: every expense table and Next Month have "Account Used"; the duplicate "Payment Account" column is gone', () => {
    const app = loadApp();
    const S = app.__get('CANONICAL_SCHEMAS');
    const count = (k, key) => S[k].filter(c => c.key === key).length;
    assert.deepEqual(['fixed', 'semifixed', 'variable', 'unexpected', 'nextmonth'].map(k => count(k, 'accountUsed')), [1, 1, 1, 1, 1]);
    assert.deepEqual(Object.keys(S).map(k => count(k, 'paymentAccount')), Object.keys(S).map(() => 0));
    assert.deepEqual(['fixed', 'semifixed', 'variable', 'unexpected'].map(k => count(k, 'transferTo')), [1, 1, 1, 1]);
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
    app.__set('data', { fixed: [{ accountUsed: 'SBI CC' }, { accountUsed: 'old axis' }, { accountUsed: 'Cash' }] });
    assert.deepEqual([...app.colOpts({ key: 'accountUsed', opts: [] })], ['HDFC Savings', 'SBI Card', 'Cash']);
    const col = { key: 'accountUsed', opts: [] };
    assert.match(app.selectOptions(col, 'SBI CC'), /<option value="SBI CC" selected>SBI CC \(now SBI Card\)<\/option>/);
    assert.match(app.selectOptions(col, 'old axis'), /<option value="old axis" selected>old axis \(archived\)<\/option>/);
    assert.match(app.selectOptions(col, 'Cash'), /<option value="Cash" selected>Cash<\/option>/);
  });
  test('plan file: archived must be true/false and aliases a list of text; normalisePlan copies aliases', () => {
    const app = loadApp();
    const E = '"accounts" must be a list of { name, kind, archived?, aliases?, modes? }';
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

describe('V2-22 one account model: Account Used, linked Payment Modes, no double entry', () => {
  const T = res => Object.fromEntries(res.accounts.map(g => [g.name, g.paidP]));
  test("the owner's example: SBI 17,000 · RBL 6,000 · ICICI 4,000 from Account Used in every table", () => {
    const app = loadApp();
    const d = {
      fixed:      [r('12000', 'Paid', 'SBI', { source: 'EMI' }), r('5000', 'Paid', 'RBL', { source: 'Insurance' })],
      semifixed:  [r('3000', 'Paid', 'SBI', { source: 'Electricity' })],
      variable:   [r('4000', 'Paid', 'ICICI', { source: 'Groceries' })],
      unexpected: [r('2000', 'Paid', 'SBI', { source: 'Shopping' }), r('1000', 'Paid', 'RBL', { source: 'Movie' })],
    };
    const res = app.accountTotals(d, []);                       // works with no account list configured
    assert.deepEqual(T(res), { SBI: 1700000, RBL: 600000, ICICI: 400000 });   // 12,000+3,000+2,000 · 5,000+1,000 · 4,000
    assert.equal(res.accounts.some(g => g.unassigned), false);
    assert.equal(res.paidP, 2700000);                           // = 17,000 + 6,000 + 4,000
  });
  test('editing amount, moving to another account, changing status and deleting are reflected on the next calculation', () => {
    const app = loadApp();
    const emi = r('12000', 'Paid', 'SBI'), d = { fixed: [emi], semifixed: [r('3000', 'Paid', 'SBI')] };
    const L = [{ name: 'SBI' }, { name: 'RBL' }];
    assert.deepEqual(T(app.accountTotals(d, L)), { SBI: 1500000, RBL: 0 });
    emi.amount = '15000';  assert.deepEqual(T(app.accountTotals(d, L)), { SBI: 1800000, RBL: 0 });          // +3,000
    emi.accountUsed = 'RBL'; assert.deepEqual(T(app.accountTotals(d, L)), { RBL: 1500000, SBI: 300000 });  // 15,000 moves
    emi.status = 'Pending'; const res = app.accountTotals(d, L);
    assert.equal(res.accounts.find(g => g.name === 'RBL').paidP, 0); assert.equal(res.accounts.find(g => g.name === 'RBL').openP, 1500000);
    d.fixed.splice(0, 1);  assert.deepEqual(T(app.accountTotals(d, L)), { SBI: 300000, RBL: 0 });
  });
  test('a Payment Mode naming a card counts only after you link it; generic methods never do', () => {
    const app = loadApp();
    const d = { fixed: [r('5000', 'Paid', '', { paymentMode: 'RBL Credit Card' }), r('700', 'Paid', '', { paymentMode: 'Auto Debit' })],
                variable: [r('300', 'Paid', '', { paymentMode: 'rbl credit card' }), r('80', 'Paid', '', { paymentMode: 'UPI - PhonePe' }), r('20', 'Paid', '', { paymentMode: 'Cash' })] };
    const unlinked = app.accountTotals(d, [{ name: 'RBL CC' }]);
    assert.deepEqual(T(unlinked), { 'RBL CC': 0, Unassigned: 610000 });                  // nothing guessed
    const ug = unlinked.accounts.find(g => g.unassigned);
    assert.deepEqual([...ug.modes.values()].map(m => [m.mode, m.count, m.p]), [['RBL Credit Card', 2, 530000]]);   // offered for linking; generic ones not
    const linked = app.accountTotals(d, [{ name: 'RBL CC', modes: ['RBL Credit Card', 'Auto Debit', 'UPI - PhonePe', 'Cash'] }]);
    assert.deepEqual(T(linked), { 'RBL CC': 530000, Unassigned: 80000 });              // 5,000 + 300; Auto Debit/UPI/Cash links ignored
    assert.equal(linked.accounts[0].rows.every(e => e.via === 'mode'), true);
    for (const m of ['Cash', 'UPI', 'UPI - Google Pay', 'PhonePe', 'NEFT', 'IMPS', 'RTGS', 'Net Banking', 'Auto Debit', 'EMI', 'Cheque', 'Bank Transfer', ' upi '])
      assert.equal(app.isGenericMode(m), true, m);
    for (const m of ['RBL Credit Card', 'SBI Debit Card', 'ICICI Credit Card', 'American Express', 'Amazon Pay ICICI Credit Card']) assert.equal(app.isGenericMode(m), false, m);
    for (const m of ['Amazon Pay', 'CRED', 'Credit Card', 'Debit Card']) assert.equal(app.isGenericMode(m), true, m);   // don't say which bank
  });
  test('precedence: an account picked in the old duplicate column, then Account Used, then a linked mode', () => {
    const app = loadApp();
    const L = [{ name: 'SBI' }, { name: 'RBL CC', modes: ['RBL Credit Card'] }, { name: 'HDFC' }];
    const d = { variable: [
      r('1', 'Paid', 'SBI', { paymentMode: 'RBL Credit Card', paymentAccount: 'HDFC' }),   // chosen for the Accounts tab: wins
      r('2', 'Paid', 'SBI', { paymentMode: 'RBL Credit Card' }),                           // Account Used next
      r('4', 'Paid', '', { paymentMode: 'RBL Credit Card' }),                              // linked mode last
    ] };
    assert.deepEqual(T(app.accountTotals(d, L)), { 'RBL CC': 400, SBI: 200, HDFC: 100 });
    // the cell shows exactly what counts
    assert.equal(app.fieldValue(d.variable[0], 'accountUsed'), 'HDFC');
    assert.equal(app.fieldValue(d.variable[1], 'accountUsed'), 'SBI');
  });
  test('an account chosen in the old "Payment Account" column is shown and carried as Account Used, without rewriting the row', () => {
    const app = loadApp();
    const row = { accountUsed: '', paymentAccount: 'SBI CC' };
    assert.equal(app.fieldValue(row, 'accountUsed'), 'SBI CC');
    assert.equal(app.fieldValue({ accountUsed: 'RBL', paymentAccount: 'SBI CC' }, 'accountUsed'), 'SBI CC');   // the newer, explicit choice
    assert.equal(app.fieldValue({ paymentMode: 'UPI' }, 'paymentMode'), 'UPI');
    assert.equal(app.accountUsedOf(row), 'SBI CC');
    assert.deepEqual(row, { accountUsed: '', paymentAccount: 'SBI CC' });          // read only
  });
  test('reconciliation with links, renames, transfers and generic modes: 300 random months (independent BigInt oracle)', () => {
    const app = loadApp();
    let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const ACC = ['SBI', 'RBL', 'ICICI', 'Old SBI', ''], MODES = ['UPI', 'Cash', 'RBL Credit Card', 'ICICI Debit Card', 'Auto Debit', ''];
    const ST = ['Paid', 'paid', 'Pending', 'Delayed', '', 'Cancelled'];
    const L = [{ name: 'SBI', aliases: ['Old SBI'] }, { name: 'RBL', modes: ['RBL Credit Card'] }, { name: 'ICICI', archived: true }];
    for (let i = 0; i < 300; i++) {
      const d = {}; let paid = 0n, transfers = 0n;
      for (const sec of ['fixed', 'semifixed', 'variable', 'unexpected']) d[sec] = Array.from({ length: rnd(6) }, () => {
        const paise = BigInt(rnd(5000000)), row = r(`${paise / 100n}.${String(paise % 100n).padStart(2, '0')}`, ST[rnd(6)], ACC[rnd(5)], { paymentMode: MODES[rnd(6)] });
        if (!rnd(8)) row.transferTo = 'RBL';
        if (/^paid$/i.test(row.status)) { paid += paise; if (row.transferTo) transfers += paise; }
        return row;
      });
      const res = app.accountTotals(d, L);
      const sum = res.accounts.reduce((s, g) => s + BigInt(g.paidP), 0n);
      assert.equal(sum + BigInt(res.transfers.paidP), paid, `month ${i}`);
      assert.equal(BigInt(res.transfers.paidP), transfers, `month ${i}`);
      assert.equal(BigInt(Math.round(app.computeTotals(d).expPaid * 100)), paid, `month ${i}`);
      // the trend table gives the same per-account totals for the same month
      const tr = app.resolveMonthSummary(app.accountMonthSummary(d), L).byKey;
      for (const g of res.accounts) assert.equal(tr[g.key] || 0, g.paidP, `month ${i} ${g.name}`);
    }
  });
  test('plan file accepts optional id and modes; normalisePlan copies modes', () => {
    const app = loadApp();
    const E = '"accounts" must be a list of { name, kind, archived?, aliases?, modes? }';
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', modes: 'RBL Credit Card' }] }), E);
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', id: 5 }] }), E);
    assert.equal(app.planShapeError({ accounts: [{ name: 'A', id: 'acc_1', modes: ['RBL Credit Card'] }] }), '');
    const src = { accounts: [{ name: 'A', modes: ['X'] }] }, n = app.normalisePlan(src);
    n.accounts[0].modes.push('Y'); assert.deepEqual(src.accounts[0].modes, ['X']);
  });
});

describe('dropdowns: A→Z, and each value in the list its definition says', () => {
  const sorted = list => list.every((v, i) => !i || list[i - 1].localeCompare(v, 'en', { sensitivity: 'base', numeric: true }) <= 0);
  const MASTER = { income: [], savings: [], fixed: [{ paymentMode: 'Zeta Pay', accountUsed: 'Zed Bank' }], semifixed: [], variable: [{ paymentMode: 'RBL Credit Card' }], unexpected: [], lending: [], nextmonth: [] };
  test('Payment Mode lists only how you paid (A→Z); a specific card is not a payment mode by default', () => {
    const app = loadApp();
    const M = [...app.__get('DEFAULT_PAYMENT_MODES')];
    assert.equal(sorted(M), true);
    assert.deepEqual(M.filter(m => /\b(hdfc|icici|sbi|axis|kotak|idfc|yes bank|indusind|rbl)\b|american express/i.test(m)), []);
    assert.ok(M.includes('Credit Card') && M.includes('Debit Card') && M.includes('UPI - PhonePe'));
    assert.deepEqual(M.filter(m => !app.isGenericMode(m)), []);                       // every default is a method
  });
  test('Account Used lists banks and credit cards (A→Z); debit cards are the bank itself', () => {
    const app = loadApp();
    const cards = [...app.__get('DEFAULT_CREDIT_CARDS')], banks = [...app.__get('DEFAULT_ACCOUNTS')];
    assert.equal(sorted(cards), true);
    assert.deepEqual(cards.filter(c => app.isGenericMode(c)), []);                     // each names a specific card
    assert.deepEqual([...cards, ...banks].filter(x => /debit card/i.test(x)), []);
  });
  test('built dropdowns are A→Z and keep values you already used; cards only where you spend', () => {
    const app = loadApp();
    app.buildSchemasFromData(MASTER);
    const S = app.__get('SCHEMAS'), opts = (sec, key) => [...S[sec].find(c => c.key === key).opts];
    for (const sec of ['income', 'savings', 'fixed', 'semifixed', 'variable', 'unexpected', 'lending', 'nextmonth'])
      for (const c of S[sec].filter(c => c.type === 'select'))          // every dropdown, incl. Status, Type, Apply To
        assert.equal(sorted([...c.opts].map(o => c.key === 'targetSection' ? app.targetLabel(o) : o)), true, `${sec}.${c.key}`);   // as shown on screen
    assert.ok(opts('fixed', 'paymentMode').includes('Zeta Pay'));                     // your own value kept
    assert.ok(opts('variable', 'paymentMode').includes('RBL Credit Card'));           // used before: still offered, nothing lost
    assert.ok(!opts('fixed', 'paymentMode').includes('HDFC Credit Card'));
    for (const sec of ['fixed', 'semifixed', 'variable', 'unexpected', 'nextmonth']) assert.ok(opts(sec, 'accountUsed').includes('RBL Credit Card'), sec);
    assert.ok(opts('fixed', 'accountUsed').includes('Zed Bank'));
    assert.ok(!opts('income', 'accountReceived').includes('RBL Credit Card'));        // salary doesn't land on a credit card
    assert.ok(!opts('savings', 'accountUsed').includes('RBL Credit Card'));
    assert.deepEqual([...S.fixed.find(c => c.key === 'status').opts], ['Delayed', 'Paid', 'Pending']);   // status A→Z too
  });
  test('Account Type: A→Z with Other last; account dropdowns group your accounts first', () => {
    const app = loadApp();
    assert.deepEqual([...app.__get('ACCOUNT_KINDS')], ['Bank account', 'Cash / wallet', 'Credit card', 'Other']);
    app.__set('plan', { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [{ name: 'SBI' }, { name: 'Axis CC' }] });
    app.__set('data', {});
    const html = app.selectOptions({ key: 'accountUsed', opts: ['HDFC Bank', 'Canara Bank'] }, '');
    assert.equal(html, '<option value="">—</option><optgroup label="Your accounts"><option value="Axis CC">Axis CC</option><option value="SBI">SBI</option></optgroup>'
      + '<optgroup label="Other banks &amp; cards"><option value="Canara Bank">Canara Bank</option><option value="HDFC Bank">HDFC Bank</option></optgroup>');
    assert.equal(app.selectOptions({ key: 'paymentMode', opts: ['Cash', 'UPI'] }, 'UPI'), '<option value="">—</option><option value="Cash">Cash</option><option value="UPI" selected>UPI</option>');
  });
});
