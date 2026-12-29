// CERT-REC: Financial Reconciliation & Account-wise certification (independent audit, 2026-12-29).
// Every expected value is either worked out by hand in the comment next to it or produced by the
// independent BigInt oracle in this file (its own amount parser, status rules and account
// precedence) — never by calling the function under test. Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';

// ── Independent oracle ────────────────────────────────────────────────────
// Amount text → BigInt paise, rounded half away from zero on the third decimal as written.
function oPaise(v) {
  const s = String(v ?? '').replace(/[₹,\s]/g, '');
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[2] === '' && !m[3])) return 0n;           // generator never produces other forms
  const f = (m[3] || '').padEnd(3, '0');
  let p = BigInt(m[2] || '0') * 100n + BigInt(f.slice(0, 2)) + (Number(f[2]) >= 5 ? 1n : 0n);
  return m[1] ? -p : p;
}
const oKey = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const oStatus = s => String(s ?? '').trim().toLowerCase();
const EXP = ['fixed', 'semifixed', 'variable', 'unexpected'];
// Account precedence per V2_ACCOUNTS_SPEC "Account model": paymentAccount > accountUsed > linked mode > Unassigned.
// `genericModes` is the set of modes the generator knows are generic (so they must never link).
function oracle(d, list, genericModes) {
  const byName = new Map();                                // earlier entries win (first holder)
  list.forEach(a => [a.name, ...(a.aliases || [])].forEach(n => { const k = oKey(n); if (k && !byName.has(k)) byName.set(k, oKey(a.name)); }));
  const links = new Map();
  list.forEach(a => (a.modes || []).forEach(m => { const k = oKey(m); if (k && !genericModes.has(k) && !links.has(k)) links.set(k, oKey(a.name)); }));
  const canon = n => byName.get(oKey(n)) ?? oKey(n);
  const acc = new Map(), add = (k, f, p) => { const e = acc.get(k) || { paid: 0n, open: 0n }; e[f] += p; acc.set(k, e); };
  let paid = 0n, open = 0n, tPaid = 0n, tOpen = 0n;
  for (const s of EXP) for (const r of d[s] || []) {
    const st = oStatus(r.status);
    if (st !== 'paid' && st !== 'pending' && st !== 'delayed') continue;
    const p = oPaise(r.amount), f = st === 'paid' ? 'paid' : 'open';
    if (f === 'paid') paid += p; else open += p;
    if (oKey(r.transferTo)) { if (f === 'paid') tPaid += p; else tOpen += p; continue; }
    const own = String(r.paymentAccount ?? '').trim() || String(r.accountUsed ?? '').trim();
    let k = '';
    if (own) k = canon(own);
    else if (links.has(oKey(r.paymentMode))) k = links.get(oKey(r.paymentMode));
    add(k, f, p);
  }
  return { acc, paid, open, tPaid, tOpen };
}
const P = v => BigInt(Math.round(v * 100));   // a computeTotals rupee float → paise (values are exact paise/100)
const cards = res => Object.fromEntries([...res.accounts].map(g => [g.key, { name: g.name, paid: BigInt(g.paidP), open: BigInt(g.openP), n: g.count }]));

// ── The owner's realistic month (invented) ─────────────────────────────────
// Accounts: SBI (bank), RBL CC (credit card, earlier name "RBL Card"), ICICI CC (card, linked mode "ICICI Credit Card"), HDFC (archived)
const PLAN_LIST = () => [
  { id: 'acc_sbi', name: 'SBI', kind: 'Bank account' },
  { id: 'acc_rbl', name: 'RBL CC', kind: 'Credit card', aliases: ['RBL Card'] },
  { id: 'acc_icici', name: 'ICICI CC', kind: 'Credit card', modes: ['ICICI Credit Card'] },
  { id: 'acc_hdfc', name: 'HDFC', kind: 'Bank account', archived: true },
];
const row = (source, amount, status, extra = {}) => ({ source, amount, status, ...extra });
const OWNER_MONTH = () => ({
  income:     [row('Salary', '120000', 'Paid', { accountReceived: 'SBI' })],
  savings:    [row('RD', '10000', 'Saved', { accountUsed: 'SBI' })],
  fixed:      [row('Home loan EMI', '12000', 'Paid', { accountUsed: 'SBI', paymentMode: 'Auto Debit' }),
               row('Insurance', '1999.99', 'Paid', { accountUsed: 'rbl  cc ' }),                 // spacing/case variant of RBL CC
               row('RBL CC bill', '6000', 'Paid', { accountUsed: 'SBI', transferTo: 'RBL CC' })],  // card bill: never spending
  semifixed:  [row('Electricity', '3000', 'Paid', { accountUsed: 'SBI', paymentMode: 'UPI' }),
               row('Broadband', '899', 'Paid', { paymentMode: 'ICICI Credit Card' }),              // linked mode → ICICI CC
               row('Phone', '599', 'Pending', { accountUsed: 'RBL Card' })],                      // earlier name → RBL CC (to pay)
  variable:   [row('Groceries', '4250.50', 'Paid', { accountUsed: 'RBL CC' }),
               row('Fuel', '2100.25', 'paid ', { accountUsed: 'ICICI CC' }),                      // status case/space variant
               row('Tea stall', '450', 'Paid', { paymentMode: 'UPI - PhonePe' }),                  // generic → Unassigned
               row('Old entry', '120', 'Paid'),                                                    // nothing → Unassigned
               row('Movie', '1500', 'Delayed', { accountUsed: 'ICICI CC' }),
               row('Draft', '9999', '', { accountUsed: 'SBI' })],                                  // no status: not an expense
  unexpected: [row('Shopping', '2000', 'Paid', { accountUsed: 'SBI' }),
               row('Repair', '750', 'Paid', { accountUsed: 'RBL CC', paymentMode: 'ICICI Credit Card' }),   // Account Used beats linked mode
               row('Old HDFC', '300', 'Paid', { accountUsed: 'HDFC' })],                           // archived account still counts
  lending:    [row('Friend', '5000', 'Partially Paid', { accountUsed: 'SBI' })],
  nextmonth:  [row('Advance', '700', 'Staged', { accountUsed: 'SBI' })],
});
// By hand:
//   SBI      = 12,000 + 3,000 + 2,000                    = 17,000.00 paid (bill 6,000 excluded; Draft/RD/income/lending/next month excluded)
//   RBL CC   = 1,999.99 + 4,250.50 + 750                 =  7,000.49 paid; 599 to pay; received bill 6,000
//   ICICI CC = 899 (linked mode) + 2,100.25              =  2,999.25 paid; 1,500 to pay (delayed)
//   HDFC     = 300 (archived, shown because it has spending)
//   Unassigned = 450 + 120                               =    570.00
//   transfers = 6,000
//   Expenses paid = 17,000 + 7,000.49 + 2,999.25 + 300 + 570 + 6,000 = 33,869.74
//   Still to pay  = 599 + 1,500 = 2,099

describe('CERT-REC owner month: account totals, transfers, Dashboard and month-by-month agree', () => {
  test('SBI = Fixed EMI 12,000 + Semi Fixed Electricity 3,000 + Unexpected Shopping 2,000 = 17,000; RBL, ICICI, HDFC, Unassigned by hand', () => {
    const app = loadApp();
    const res = app.accountTotals(OWNER_MONTH(), PLAN_LIST());
    const c = cards(res);
    assert.deepEqual(c['sbi'], { name: 'SBI', paid: 1700000n, open: 0n, n: 3 });
    assert.deepEqual(c['rbl cc'], { name: 'RBL CC', paid: 700049n, open: 59900n, n: 4 });
    assert.deepEqual(c['icici cc'], { name: 'ICICI CC', paid: 299925n, open: 150000n, n: 3 });
    assert.deepEqual(c['hdfc'], { name: 'HDFC', paid: 30000n, open: 0n, n: 1 });
    assert.deepEqual(c[''], { name: 'Unassigned', paid: 57000n, open: 0n, n: 2 });
    assert.equal(res.transfers.paidP, 600000);
    assert.equal(res.accounts.find(g => g.key === 'rbl cc').receivedP, 600000);
    assert.equal(res.accounts.find(g => g.key === 'hdfc').archived, true);
  });
  test('Σ accounts (incl. Unassigned) + transfers = Dashboard Expenses Paid 33,869.74; to-pay 2,099', () => {
    const app = loadApp();
    const res = app.accountTotals(OWNER_MONTH(), PLAN_LIST());
    const t = app.computeTotals(OWNER_MONTH());
    const sumAcc = res.accounts.reduce((s, g) => s + g.paidP, 0);
    assert.equal(sumAcc + res.transfers.paidP, 3386974);
    assert.equal(P(t.expPaid), 3386974n);
    assert.equal(res.accounts.reduce((s, g) => s + g.openP, 0) + res.transfers.openP, 209900);
    assert.equal(P(t.expPending + t.expDelayed), 209900n);
    // income / savings untouched by the account feature: 120,000 received, 10,000 saved
    assert.equal(P(t.incomePaid), 12000000n); assert.equal(P(t.saved), 1000000n);
  });
  test('month-by-month (live column) = account cards for every account, under the same plan', () => {
    const app = loadApp();
    const s = app.accountMonthSummary(OWNER_MONTH());
    const r = app.resolveMonthSummary(s, PLAN_LIST());
    assert.deepEqual({ ...r.byKey }, { sbi: 1700000, 'rbl cc': 700049, 'icici cc': 299925, hdfc: 30000, '': 57000 });
    assert.equal(s.transfersP, 600000); assert.equal(s.paidP, 3386974);
  });
  test('Excel/Drive: the exported Account Used cell = the counted account for own-account rows (fieldValue)', () => {
    const app = loadApp();
    // legacy paymentAccount shows in the Account Used column of the export and the table
    assert.equal(app.fieldValue({ paymentAccount: 'RBL CC', accountUsed: 'SBI' }, 'accountUsed'), 'RBL CC');
    assert.equal(app.fieldValue({ accountUsed: 'SBI' }, 'accountUsed'), 'SBI');
    // documented known limit: a row counted through a linked Payment Mode has no Account Used value to export
    assert.equal(app.fieldValue({ paymentMode: 'ICICI Credit Card' }, 'accountUsed'), undefined);
  });
});

describe('CERT-REC account precedence (rowAccount) and generic modes', () => {
  const links = app => app.modeLinkMap([{ name: 'RBL CC', modes: ['RBL Credit Card', 'UPI', 'Cash'] }]);   // hand-edited plan also "links" generic modes
  test('legacy paymentAccount > accountUsed > owner-linked non-generic paymentMode > Unassigned', () => {
    const app = loadApp(), L = links(app);
    const ra = r => { const x = app.rowAccount(r, L); return [x.name, x.via]; };
    assert.deepEqual(ra({ paymentAccount: 'ICICI CC', accountUsed: 'SBI', paymentMode: 'RBL Credit Card' }), ['ICICI CC', 'account']);
    assert.deepEqual(ra({ paymentAccount: '  ', accountUsed: 'SBI', paymentMode: 'RBL Credit Card' }), ['SBI', 'account']);   // blank legacy value ignored
    assert.deepEqual(ra({ accountUsed: 'SBI', paymentMode: 'RBL Credit Card' }), ['SBI', 'account']);
    assert.deepEqual(ra({ accountUsed: ' ', paymentMode: 'rbl  credit card' }), ['RBL CC', 'mode']);
    assert.deepEqual(ra({ paymentMode: 'HDFC Credit Card' }), ['', '']);   // card-specific but not linked: never guessed
    assert.deepEqual(ra({}), ['', '']);
  });
  test('generic modes are never linked, even when a hand-edited plan lists them', () => {
    const app = loadApp(), L = links(app);
    for (const m of ['UPI', 'Cash', 'cash ', 'NEFT', 'Auto Debit', 'EMI', 'UPI - Google Pay', 'PhonePe', 'Credit Card', 'Debit Card', 'Net Banking'])
      assert.deepEqual([app.rowAccount({ paymentMode: m }, L).name], [''], m);
    assert.equal(L.has('upi'), false); assert.equal(L.has('cash'), false);
    // a mode that names a specific card is not generic
    for (const m of ['RBL Credit Card', 'Amazon Pay ICICI Credit Card', 'SBI Debit Card', 'American Express'])
      assert.equal(app.isGenericMode(m), false, m);
  });
  test('reassignment / amount edit / status change / delete are reflected (derived, never stored)', () => {
    const app = loadApp(), list = PLAN_LIST();
    const d = OWNER_MONTH();
    d.unexpected[0].accountUsed = 'RBL CC';               // Shopping 2,000 moves SBI → RBL CC
    d.fixed[0].amount = '12500';                         // EMI 12,000 → 12,500
    d.semifixed[2].status = 'Paid';                      // Phone 599 now paid (on RBL CC via earlier name)
    d.variable.splice(3, 1);                             // delete "Old entry" 120
    const c = cards(app.accountTotals(d, list));
    assert.equal(c['sbi'].paid, 1550000n);               // 12,500 + 3,000
    assert.equal(c["rbl cc"].paid, 959949n);             // 1,999.99 + 599 + 4,250.50 + 2,000 + 750 = 9,599.49
    assert.equal(c['rbl cc'].open, 0n);
    assert.equal(c[''].paid, 45000n);                    // only the Tea stall 450
    // 15,500 + 9,599.49 + 2,999.25 + 300 + 450 + 6,000 = 34,848.74
    assert.equal(P(app.computeTotals(d).expPaid), 3484874n);
  });
  test('income, savings, lending and next month rows are never counted, whatever account they name', () => {
    const app = loadApp();
    const res = app.accountTotals({ income: [row('a', '1', 'Paid', { accountUsed: 'SBI' })], savings: [row('b', '2', 'Saved', { accountUsed: 'SBI' })],
      lending: [row('c', '3', 'Paid', { accountUsed: 'SBI' })], nextmonth: [row('d', '4', 'Paid', { accountUsed: 'SBI' })] }, PLAN_LIST());
    assert.equal(res.paidP + res.openP, 0);
    assert.equal(cards(res)['sbi'].paid, 0n);
  });
});

describe('CERT-REC property-based reconciliation (fast-check, 600 random months each)', () => {
  const NAMES = ['SBI', 'sbi', ' SBI ', 'RBL CC', 'rbl  cc', 'RBL Card', 'ICICI CC', 'HDFC', 'Old Axis', 'Cash', ''];
  const GENERIC = ['UPI', 'Cash', 'NEFT', 'Auto Debit', 'UPI - PhonePe', 'Net Banking'];
  const CARD_MODES = ['ICICI Credit Card', 'icici credit card', 'RBL Credit Card', 'HDFC Debit Card'];
  const genericSet = new Set(GENERIC.map(oKey));
  const amountArb = fc.oneof(
    fc.integer({ min: 0, max: 5_000_000_00 }).map(p => (p / 100).toFixed(2)),                 // "1234.56"
    fc.integer({ min: 0, max: 99_999 }).map(r => r.toLocaleString('en-IN')),                    // "12,345"
    fc.integer({ min: 0, max: 9_999_999 }).map(t => `${Math.floor(t / 1000)}.${String(t % 1000).padStart(3, '0')}`),   // 3 decimals → rounding
    fc.integer({ min: 0, max: 1_000_000 }).map(r => `₹ ${r}`),
    fc.constant(''),
    fc.integer({ min: 1, max: 100_000 }).map(r => `-${r}`));                                   // refunds
  const rowArb = fc.record({
    amount: amountArb,
    status: fc.constantFrom('Paid', 'paid ', 'PAID', 'Pending', ' pending', 'Delayed', '', 'Cancelled', 'Staged'),
    accountUsed: fc.option(fc.constantFrom(...NAMES), { nil: undefined }),
    paymentAccount: fc.option(fc.constantFrom(...NAMES), { nil: undefined, freq: 4 }),
    paymentMode: fc.option(fc.constantFrom(...GENERIC, ...CARD_MODES), { nil: undefined }),
    transferTo: fc.option(fc.constantFrom('RBL CC', 'ICICI CC', ' ', ''), { nil: undefined, freq: 3 }),
  }, { requiredKeys: ['amount', 'status'] });
  const monthArb = fc.record(Object.fromEntries([...EXP, 'income', 'savings', 'lending', 'nextmonth'].map(k => [k, fc.array(rowArb, { maxLength: 8 })])));
  const listArb = fc.subarray([
    { name: 'SBI', kind: 'Bank account' },
    { name: 'RBL CC', kind: 'Credit card', aliases: ['RBL Card'], modes: ['RBL Credit Card'] },
    { name: 'ICICI CC', kind: 'Credit card', modes: ['ICICI Credit Card', 'UPI'] },
    { name: 'HDFC', archived: true, modes: ['HDFC Debit Card'] },
  ]);

  test('Σ account paid (incl. Unassigned) + transfers paid = computeTotals expPaid = oracle, exactly in paise', () => {
    const app = loadApp();
    fc.assert(fc.property(monthArb, listArb, (d, list) => {
      const o = oracle(d, list, genericSet);
      const res = app.accountTotals(d, list), t = app.computeTotals(d);
      const sumPaid = res.accounts.reduce((s, g) => s + BigInt(g.paidP), 0n), sumOpen = res.accounts.reduce((s, g) => s + BigInt(g.openP), 0n);
      assert.equal(sumPaid + BigInt(res.transfers.paidP), o.paid);
      assert.equal(P(t.expPaid), o.paid);
      assert.equal(sumOpen + BigInt(res.transfers.openP), o.open);
      assert.equal(P(t.expPending) + P(t.expDelayed), o.open);
      assert.equal(BigInt(res.transfers.paidP), o.tPaid); assert.equal(BigInt(res.transfers.openP), o.tOpen);
    }), { numRuns: 600, seed: 20261229 });
  });
  test('every account card (paid, to pay) = oracle per account (precedence, aliases, links, archive)', () => {
    const app = loadApp();
    fc.assert(fc.property(monthArb, listArb, (d, list) => {
      const o = oracle(d, list, genericSet), c = cards(app.accountTotals(d, list));
      for (const [k, e] of o.acc) {
        assert.ok(c[k], `card for "${k}"`);
        assert.equal(c[k].paid, e.paid, `paid ${k}`); assert.equal(c[k].open, e.open, `open ${k}`);
      }
      for (const [k, g] of Object.entries(c)) if (!o.acc.has(k)) assert.deepEqual([g.paid, g.open], [0n, 0n], `extra card ${k}`);
    }), { numRuns: 600, seed: 1229 });
  });
  test('month-by-month table (accountMonthSummary → resolveMonthSummary) = account cards, per account, and Σ = Expenses paid', () => {
    const app = loadApp();
    fc.assert(fc.property(monthArb, listArb, (d, list) => {
      const c = cards(app.accountTotals(d, list));
      const s = app.accountMonthSummary(d), r = app.resolveMonthSummary(s, list);
      for (const [k, g] of Object.entries(c)) assert.equal(BigInt(r.byKey[k] || 0), g.paid, `trend ${k}`);
      for (const [k, v] of Object.entries(r.byKey)) if (v) assert.ok(c[k], `trend-only key ${k}`);
      const sumTrend = Object.values(r.byKey).reduce((a, b) => a + BigInt(b), 0n) + BigInt(s.transfersP);
      assert.equal(sumTrend, BigInt(s.paidP));
      assert.equal(BigInt(s.paidP), P(app.computeTotals(d).expPaid));
    }), { numRuns: 600, seed: 42 });
  });
  test('non-expense sections never change any account total', () => {
    const app = loadApp();
    fc.assert(fc.property(monthArb, listArb, (d, list) => {
      const only = Object.fromEntries(EXP.map(k => [k, d[k]]));
      const a = app.accountTotals(d, list), b = app.accountTotals(only, list);
      assert.deepEqual(cards(a), cards(b));
      assert.equal(a.transfers.paidP, b.transfers.paidP);
    }), { numRuns: 300, seed: 7 });
  });
});

describe('CERT-REC defects and edge observations', () => {
  // CERT-REC-1 (P3): a hand-edited/restored row whose Account Used is literally "Unassigned" gets its own
  // group that is ALSO labelled "Unassigned" — in the month-by-month table the two rows are
  // indistinguishable (the card at least carries "Not in your list"). Expected: distinct labels.
  test('CERT-REC-1 month-by-month labels a row named "Unassigned" the same as real Unassigned rows', () => {
    const app = loadApp();
    const s = app.accountMonthSummary({ variable: [row('a', '100', 'Paid', { accountUsed: 'Unassigned' }), row('b', '50', 'Paid')] });
    const r = app.resolveMonthSummary(s, [{ name: 'SBI' }]);
    const labels = Object.values(r.names);
    assert.equal(new Set(labels).size, labels.length, `labels: ${JSON.stringify(labels)}`);   // fails: ["Unassigned","Unassigned"]
  });
  // CERT-REC-2 (P3): a plan file edited outside the app (or written by an older tab) where one account's
  // earlier name equals another account's current name: the second account disappears from the
  // Accounts tab and its rows are counted for the first account. The UI refuses this (saveAccounts),
  // but loadPlan/normalisePlan do not detect it, and the tab does not warn.
  test('CERT-REC-2 an alias that equals another listed account\'s name silently merges that account', () => {
    const app = loadApp();
    const list = [{ name: 'SBI Card', aliases: ['SBI CC'] }, { name: 'SBI CC' }];
    assert.equal(app.planShapeError({ accounts: list }) !== '' || app.accountTotals({}, list).accounts.some(g => g.name === 'SBI CC'), true);
  });
  test('observation: reconciliation still holds in both edge cases above (no money is lost)', () => {
    const app = loadApp();
    const d = { variable: [row('a', '100', 'Paid', { accountUsed: 'Unassigned' }), row('b', '50', 'Paid'), row('c', '10', 'Paid', { accountUsed: 'SBI CC' })] };
    for (const list of [[{ name: 'SBI' }], [{ name: 'SBI Card', aliases: ['SBI CC'] }, { name: 'SBI CC' }]]) {
      const res = app.accountTotals(d, list);
      assert.equal(res.accounts.reduce((s, g) => s + g.paidP, 0) + res.transfers.paidP, 16000);   // 100 + 50 + 10
    }
  });
});

describe('Final review: Next Month ids are the same on the page and in carry-over', () => {
  test('monthDataFrom and canonicalNextmonthIds give identical, unique ids for any hand-edited nextmonth list (property)', async () => {
    const fc = await import('fast-check');
    const app = loadApp();
    const rowArb = fc.record({
      _id: fc.oneof(fc.constant(undefined), fc.constantFrom('A', 'A_2', 'g1', 'n1', 'bad id!', '')),
      source: fc.constantFrom('Gym', 'Rent', 'Late bill'), amount: fc.constantFrom('900', '450', '1.50'),
      targetSection: fc.constant('Variable'), status: fc.constantFrom('Staged', 'Migrated', 'staged '),
    }, { requiredKeys: ['source', 'amount', 'targetSection', 'status'] });
    fc.assert(fc.property(fc.array(rowArb, { maxLength: 8 }), rows => {
      const page = app.monthDataFrom({ nextmonth: rows }).nextmonth.map(r => r._id);
      const carry = Array.from(app.canonicalNextmonthIds(JSON.parse(JSON.stringify(rows))), r => r._id);
      assert.deepEqual(Array.from(page), carry);
      assert.equal(new Set(carry).size, carry.length);
      // reading the result again changes nothing (stable after a save)
      const again = Array.from(app.canonicalNextmonthIds(carry.map((id, i) => ({ ...rows[i], _id: id }))), r => r._id);
      assert.deepEqual(again, carry);
    }), { numRuns: 400 });
  });
});
