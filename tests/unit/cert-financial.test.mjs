// Certification audit 2026-12-29 — Financial Accuracy Council (CERT-FIN-*).
// docs/certification/FINANCIAL_FORMULA_AUDIT.md maps every formula in script.js to the tests here.
//
// Rules of this file:
//  * Every expected value is worked out by hand (working in a comment) or by the BigInt
//    oracles defined below. No expectation is produced by calling the function under test.
//  * A confirmed app defect is kept as a test marked { todo: 'CERT-FIN-n' } so the suite
//    stays green while the defect stays visible (node:test reports it as "todo").
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';

// ── Independent oracles (BigInt only, no app code) ───────────────────────────────
// Plain decimal string → BigInt paise, half away from zero on the 3rd decimal digit
function P(s) {
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[2] === '' && !m[3])) throw new Error('bad oracle literal ' + s);
  const frac = (m[3] || '').padEnd(3, '0');
  const p = BigInt(m[2] || '0') * 100n + BigInt(frac.slice(0, 2)) + (frac[2] >= '5' ? 1n : 0n);
  return m[1] ? -p : p;
}
const abs = x => (x < 0n ? -x : x);
// BigInt paise → plain "1234.56" string (the canonical decimal the app must equal)
const dec = p => (p < 0n ? '-' : '') + (abs(p) / 100n) + '.' + String(abs(p) % 100n).padStart(2, '0');
const R = p => Number(dec(p));   // nearest double of that decimal
// Indian digit grouping, written by hand: 1234567 → "12,34,567"
function indian(intStr) {
  if (intStr.length <= 3) return intStr;
  let rest = intStr.slice(0, -3); const parts = [];
  while (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
  if (rest) parts.unshift(rest);
  return parts.join(',') + ',' + intStr.slice(-3);
}
const western = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const inr = p => (p < 0n ? '−₹' : '₹') + indian(String(abs(p) / 100n)) + '.' + String(abs(p) % 100n).padStart(2, '0');
// num/den × mult rounded half away from zero to dp decimals; "−" for negatives; never "−0.0"
function pctOracle(num, den, dp = 1, mult = 100n) {
  num = BigInt(num); den = BigInt(den);
  if (den === 0n) return '—';
  const neg = (num < 0n) !== (den < 0n);
  const n = abs(num) * mult * 10n ** BigInt(dp), d = abs(den);
  let q = n / d; if ((n % d) * 2n >= d) q += 1n;
  const s = q.toString().padStart(dp + 1, '0');
  const txt = dp ? s.slice(0, -dp) + '.' + s.slice(-dp) : s;
  return (neg && q !== 0n ? '−' : '') + txt + '%';
}
const D = o => ({ income: [], savings: [], fixed: [], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [], ...o });
const plain = v => JSON.parse(JSON.stringify(v));   // cross-realm → this realm

const app = loadApp();   // shared instance for pure functions (no state is mutated through it)

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN M: money parsing (toPaise / round2 / isMoneyText / MAX_AMOUNT)', () => {
  test('M-01 hand vectors: rounding half away from zero on the written decimal', () => {
    const cases = [
      ['1.005', 101], ['-1.005', -101], ['1.0049999', 100], ['0.015', 2], ['-0.015', -2],
      ['₹ 1,250.50', 125050], ['12,34,567.89', 123456789], ['1,234,567.89', 123456789],
      ['5.', 500], ['.5', 50], ['−500', -50000] /* U+2212 */, ['  300  ', 30000],
      ['', 0], [null, 0], [undefined, 0], ['abc', 0], ['-', 0], ['.', 0], ['Infinity', 0],
      [NaN, 0], [Infinity, 0], [1.005, 101] /* number → shortest string "1.005" */, [0.1 + 0.2, 30],
      ['999999999999.99', 99999999999999], ['1000000000000', 100000000000000],
    ];
    for (const [v, want] of cases) assert.equal(app.toPaise(v), want, `toPaise(${JSON.stringify(v)})`);
    assert.ok(Object.is(app.toPaise('-0.004'), 0), '-0.004 → +0, never −0');
  });
  test('M-02 property: toPaise(decimal string) equals BigInt oracle (≤ 13 integer digits, any fraction)', () => {
    fc.assert(fc.property(
      fc.boolean(), fc.stringMatching(/^[0-9]{1,13}$/), fc.stringMatching(/^[0-9]{0,8}$/),
      (neg, i, f) => {
        const s = (neg ? '-' : '') + i + (f ? '.' + f : '');
        const want = Number(P(s)) || 0;
        return app.toPaise(s) === want;
      }), { numRuns: 3000 });
  });
  test('M-03 property: Indian and Western grouping, ₹ and spaces parse to the same paise and pass isMoneyText', () => {
    fc.assert(fc.property(fc.bigInt({ min: 0n, max: 100000000000000n }), p => {
      const [i, f] = dec(p).split('.');
      const forms = [i + '.' + f, indian(i) + '.' + f, western(i) + '.' + f, '₹ ' + indian(i) + '.' + f, ' ' + western(i) + '.' + f + ' '];
      return forms.every(s => app.isMoneyText(s) && app.toPaise(s) === Number(p));
    }), { numRuns: 1500 });
  });
  test('M-04 isMoneyText rejects text that would be mis-read', () => {
    for (const s of ['12abc', '0x10', '1e3', 'Infinity', '1,2,3', '1,5', '', '-', '.', '1,23,4567', '12,3456', '1.2.3', '--5', '(500)'])
      assert.equal(app.isMoneyText(s), false, s);
    for (const s of ['0', '-5', '.5', '5.', '1,00,000', '100,000', '₹ 1,250.50']) assert.equal(app.isMoneyText(s), true, s);
  });
  test('M-05 lenient legacy reads of hand-edited files (documented): "12abc" → ₹12, "1e3" → ₹1000', () => {
    assert.equal(app.toPaise('12abc'), 1200);
    assert.equal(app.toPaise('1e3'), 100000);
    assert.equal(app.toPaise('1,5'), 1500);   // commas are stripped before parsing
  });
  test('M-06 property: round2(p/100) is the identity on whole paise; round2 of 3-dp values = oracle', () => {
    fc.assert(fc.property(fc.bigInt({ min: -100000000000000n, max: 100000000000000n }), p => app.round2(R(p)) === R(p)), { numRuns: 2000 });
    fc.assert(fc.property(fc.bigInt({ min: -10000000000000n, max: 10000000000000n }), m => {
      const s = (m < 0n ? '-' : '') + (abs(m) / 1000n) + '.' + String(abs(m) % 1000n).padStart(3, '0');
      return app.round2(s) === R(P(s));
    }), { numRuns: 2000 });
  });
  test('M-07 MAX_AMOUNT = ₹1,00,000 crore enforced by validateEdit and moneyFieldError; negatives and < ₹0.01 rejected', () => {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    const v = x => a.validateEdit('variable', {}, 'amount', x);
    assert.equal(a.__get('MAX_AMOUNT'), 1e12);
    assert.equal(v('1000000000000'), '');
    assert.equal(v('1,00,00,00,00,000.004'), '');                  // rounds to exactly the max
    assert.match(v('1000000000000.005'), /too large/);             // rounds to max + 1 paisa
    assert.match(v('-1'), /can't be negative/);
    assert.match(v('0.004'), /less than ₹0.01/);
    assert.match(v('12abc'), /valid number/);
    assert.equal(a.moneyFieldError('1000000000000'), '');
    assert.equal(a.moneyFieldError('1000000000000.01'), 'Too large');
    assert.equal(a.moneyFieldError('-0.01'), 'Must not be negative');
    assert.equal(a.moneyFieldError('0', { allowZero: false }), 'Must be more than zero');
    assert.equal(a.moneyFieldError('1e3'), 'Enter an amount like 25000 or 25,000.50');
  });
  test('M-08 normalizeValue stores amounts as plain rupee strings rounded to paise', () => {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    assert.equal(a.normalizeValue('variable', 'amount', '1,250.555'), '1250.56');
    assert.equal(a.normalizeValue('variable', 'amount', '999999999999.99'), '999999999999.99');
    assert.equal(a.normalizeValue('variable', 'amount', '1.0049999999999999'), '1');
    assert.equal(a.normalizeValue('variable', 'amount', ''), '');
    assert.equal(a.normalizeValue('variable', 'source', '1.005'), '1.005');   // text fields untouched
  });
  test('M-09 lending: Returned > Amount rejected after rounding to paise', () => {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    assert.match(a.validateEdit('lending', { amount: '100' }, 'returned', '100.005'), /can't be more than Amount/);
    assert.equal(a.validateEdit('lending', { amount: '100' }, 'returned', '100.004'), '');   // 100.00 = 100.00
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN D: display formatting (fmt, pctText)', () => {
  test('D-01 property: fmt(p/100) = "₹" + Indian grouping + 2 dp, "−₹" for negatives', () => {
    fc.assert(fc.property(fc.bigInt({ min: -100000000000000n, max: 100000000000000n }), p => app.fmt(R(p)) === inr(p)), { numRuns: 3000 });
  });
  test('D-02 fmt hand vectors: no "−₹0.00", ties away from zero, ₹1,00,000 crore', () => {
    assert.equal(app.fmt(-0.004), '₹0.00');
    assert.equal(app.fmt(-0.005), '−₹0.01');
    assert.equal(app.fmt('1.005'), '₹1.01');
    assert.equal(app.fmt(1e12), '₹10,00,00,00,00,000.00');   // 1,00,000 crore = 10 followed by five ",00" groups + ",000"
    assert.equal(app.fmt(''), '₹0.00');
    assert.equal(app.moneyText(''), '');
  });
  test('D-03 property: pctText([n, d], dp) = exact ratio × 100, half away from zero (BigInt oracle)', () => {
    fc.assert(fc.property(
      fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }), fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }), fc.integer({ min: 0, max: 3 }),
      (n, d, dp) => app.pctText([Number(n), Number(d)], dp) === pctOracle(n, d, dp)), { numRuns: 3000 });
  });
  test('D-04 pctText ties, null, zero divisor, string ratios, mult = 1 (interest)', () => {
    assert.equal(app.pctText([15, 10000]), '0.2%');          // 0.15 % → 0.2 (tie up)
    assert.equal(app.pctText([-15, 10000]), '−0.2%');
    assert.equal(app.pctText([-1, 100000]), '0.0%');         // −0.001 % → never "−0.0%"
    assert.equal(app.pctText([1, 0]), '—');
    assert.equal(app.pctText(null), '—');
    assert.equal(app.pctText(NaN), '—');
    assert.equal(app.pctText(['825', '100', 1], 2), '8.25%');
    assert.equal(app.pctText([2, 3], 0), '67%');
  });
});

// ════════════════════════════════════════════════════════════════════════════════
// Random month generator + oracle for computeTotals
const STATUS_FORMS = { Paid: ['Paid', 'paid', ' PAID '], Pending: ['Pending', 'pending '], Delayed: ['Delayed', ' delayed'],
  Saved: ['Saved', 'saved'], Withdrawn: ['Withdrawn', 'WITHDRAWN'], Other: ['', 'Cancelled', 'Paid?'] };
const amountForm = (p, k) => { const [i, f] = dec(p).split('.'); return [i + '.' + f, indian(i) + '.' + f, '₹' + western(i) + '.' + f, i + '.' + f + '0'][k]; };
const rowArb = statuses => fc.record({
  p: fc.bigInt({ min: 0n, max: 10000000000000n }),          // up to ₹1,000 crore per row
  st: fc.constantFrom(...statuses), form: fc.nat(3), sform: fc.nat(2), cat: fc.constantFrom('Food', 'food ', 'Rent', '', 'Travel'),
});
const toRows = rs => rs.map(r => ({ amount: amountForm(r.p, r.form), status: STATUS_FORMS[r.st][r.sform % STATUS_FORMS[r.st].length], category: r.cat, _st: r.st, _p: r.p }));
const monthArb = fc.record({
  income: fc.array(rowArb(['Paid', 'Pending', 'Delayed', 'Other']), { maxLength: 6 }),
  savings: fc.array(rowArb(['Saved', 'Withdrawn', 'Pending', 'Other']), { maxLength: 6 }),
  fixed: fc.array(rowArb(['Paid', 'Pending', 'Delayed', 'Other']), { maxLength: 5 }),
  semifixed: fc.array(rowArb(['Paid', 'Pending', 'Delayed', 'Other']), { maxLength: 5 }),
  variable: fc.array(rowArb(['Paid', 'Pending', 'Delayed', 'Other']), { maxLength: 8 }),
  unexpected: fc.array(rowArb(['Paid', 'Pending', 'Delayed', 'Other']), { maxLength: 5 }),
}).map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, toRows(v)])));
const S = (rows, st) => rows.filter(r => r._st === st).reduce((s, r) => s + r._p, 0n);
function oracleTotals(m) {
  const o = { incomePaid: S(m.income, 'Paid'), incomePending: S(m.income, 'Pending'), incomeDelayed: S(m.income, 'Delayed'),
    saved: S(m.savings, 'Saved'), withdrawn: S(m.savings, 'Withdrawn'), savingsPending: S(m.savings, 'Pending') };
  const E = ['fixed', 'semifixed', 'variable', 'unexpected'];
  o.expPaid = E.reduce((s, k) => s + S(m[k], 'Paid'), 0n);
  o.expPending = E.reduce((s, k) => s + S(m[k], 'Pending'), 0n);
  o.expDelayed = E.reduce((s, k) => s + S(m[k], 'Delayed'), 0n);
  o.incomeExpected = o.incomePaid + o.incomePending + o.incomeDelayed;
  o.netSaved = o.saved - o.withdrawn;
  o.net = o.incomePaid - o.expPaid - o.netSaved;
  o.expAll = o.expPaid + o.expPending + o.expDelayed;
  o.projected = o.incomeExpected - o.expAll - o.netSaved - o.savingsPending;
  return o;
}

describe('CERT-FIN T: computeTotals', () => {
  test('T-01 hand vector: every headline figure', () => {
    const t = app.computeTotals(D({
      income: [{ amount: '50,000.50', status: 'Paid' }, { amount: '1000', status: 'paid ' }, { amount: '2500', status: 'Pending' }, { amount: '700.25', status: 'Delayed' }, { amount: '999', status: 'Received' }],
      savings: [{ amount: '5000', status: 'Saved', targetAmount: '10000' }, { amount: '1200.40', status: 'Withdrawn' }, { amount: '300', status: 'Pending', targetAmount: '2000' }],
      fixed: [{ amount: '20000', status: 'Paid', category: 'Rent' }, { amount: '1500', status: 'Pending' }],
      semifixed: [{ amount: '3000.30', status: 'PAID', category: 'Bills', subcategory: 'Power' }],
      variable: [{ amount: '6999.995', status: 'Paid', category: 'food' }, { amount: '499.99', status: 'Delayed' }],
      unexpected: [{ amount: '1000', status: 'Paid', category: ' Food ', subcategory: 'Party' }, { amount: '2000', status: 'Pending' }],
    }));
    // incomePaid = 50000.50 + 1000 = 51000.50 ; pending 2500 ; delayed 700.25 ; "Received" ignored
    // expected = 51000.50 + 2500 + 700.25 = 54200.75
    // expPaid = 20000 + 3000.30 + 7000.00 (6999.995 → 7000.00) + 1000 = 31000.30
    // expPending = 1500 + 2000 = 3500 ; expDelayed = 499.99
    // netSaved = 5000 − 1200.40 = 3799.60 ; net = 51000.50 − 31000.30 − 3799.60 = 16200.60
    // expAll = 31000.30 + 3500 + 499.99 = 35000.29
    // projected = 54200.75 − 35000.29 − 3799.60 − 300 = 15100.86
    // usedPct exact = (31000.30 + 3799.60) / 51000.50 = 3479990 / 5100050 → 68.234... → "68.2%"
    // savingsRate = 379960 / 5100050 = 7.4501... % → "7.5%" ; savingsPct = 3799.60 / 12000 = 31.663 → "31.7%"
    const want = { incomePaid: 51000.5, incomePending: 2500, incomeDelayed: 700.25, incomeExpected: 54200.75, expPaid: 31000.3,
      expPending: 3500, expDelayed: 499.99, saved: 5000, withdrawn: 1200.4, savingsPending: 300, savingsTarget: 12000,
      netSaved: 3799.6, net: 16200.6, expAll: 35000.29, projected: 15100.86 };
    for (const [k, v] of Object.entries(want)) assert.equal(t[k], v, k);
    assert.equal(app.pctText(t.q.usedPct), '68.2%');
    assert.equal(app.pctText(t.q.savingsRate), '7.5%');
    assert.equal(app.pctText(t.q.savingsPct), '31.7%');
    assert.deepEqual(plain(t.cat.variable), { paid: 7000, pending: 0, delayed: 499.99 });
    // categories: Rent 20000 ; Food (food + " Food ") 7000 + 1000 = 8000 ; Bills 3000.30 — sorted by amount
    assert.deepEqual(plain(t.categories).map(c => [c.name, c.amount]), [['Rent', 20000], ['food', 8000], ['Bills', 3000.3]]);
    assert.deepEqual(plain(t.categories[1].subs), [{ name: 'Party', amount: 1000 }]);
  });
  test('T-02 property: every total equals the BigInt oracle (status case/space-insensitive, grouped amounts)', () => {
    fc.assert(fc.property(monthArb, m => {
      const t = app.computeTotals(D(m)), o = oracleTotals(m);
      for (const k of Object.keys(o)) if (t[k] !== R(o[k])) throw new Error(`${k}: app ${t[k]} vs oracle ${dec(o[k])}`);
      return true;
    }), { numRuns: 400 });
  });
  test('T-03 property: per section Paid + Pending + Delayed = committed rows; sections sum to totals', () => {
    fc.assert(fc.property(monthArb, m => {
      const t = app.computeTotals(D(m));
      for (const k of ['fixed', 'semifixed', 'variable', 'unexpected']) {
        const committed = m[k].filter(r => r._st !== 'Other').reduce((s, r) => s + r._p, 0n);
        const c = t.cat[k];
        if (app.toPaise(c.paid) + app.toPaise(c.pending) + app.toPaise(c.delayed) !== Number(committed)) return false;
      }
      return app.toPaise(t.expAll) === ['fixed', 'semifixed', 'variable', 'unexpected'].reduce((s, k) => s + Number(m[k].filter(r => r._st !== 'Other').reduce((a, r) => a + r._p, 0n)), 0);
    }), { numRuns: 300 });
  });
  test('T-04 property: totals invariant under row order (reversal and rotation)', () => {
    fc.assert(fc.property(monthArb, fc.nat(10), (m, rot) => {
      const shuffle = rows => { const r = [...rows].reverse(); const n = r.length ? rot % r.length : 0; return [...r.slice(n), ...r.slice(0, n)]; };
      const m2 = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, shuffle(v)]));
      const a = plain(app.computeTotals(D(m))), b = plain(app.computeTotals(D(m2)));
      // category display name is the first-seen spelling, so compare categories by lower-case key
      const keyed = t => ({ ...t, categories: t.categories.map(c => [c.name.toLowerCase(), c.amount,
        c.subs.map(x => [x.name.toLowerCase(), x.amount]).sort()]).sort() });
      return JSON.stringify(keyed(a)) === JSON.stringify(keyed(b));
    }), { numRuns: 300 });
  });
  test('T-05 property: Σ categories = expPaid when amounts are positive; category totals order-independent', () => {
    fc.assert(fc.property(monthArb, m => {
      const t = app.computeTotals(D(m));
      const sumCat = t.categories.reduce((s, c) => s + app.toPaise(c.amount), 0);
      // categories drop ₹0 groups, so compare with paid rows whose amount > 0
      return sumCat === app.toPaise(t.expPaid);
    }), { numRuns: 300 });
  });
  test('T-06 empty / missing sections and missing amounts → zeros and null percentages', () => {
    const t = app.computeTotals({});
    for (const k of ['incomePaid', 'expPaid', 'netSaved', 'net', 'projected', 'lent', 'toReceive', 'emi', 'loanRemaining']) assert.equal(t[k], 0, k);
    assert.equal(t.usedPct, null); assert.equal(t.savingsRate, null); assert.equal(t.savingsPct, null); assert.equal(t.emiPct, null);
    assert.equal(t.loanRepaidPct, null); assert.equal(t.loanRate, null);
    const t2 = app.computeTotals(D({ income: [{ status: 'Paid' }, { amount: null, status: 'Paid' }, { amount: '100', status: 'Paid' }] }));
    assert.equal(t2.incomePaid, 100);
  });
  test('T-07 negative net savings (withdrawn > saved) gives negative savings rate and larger net balance', () => {
    const t = app.computeTotals(D({ income: [{ amount: '10000', status: 'Paid' }], savings: [{ amount: '500', status: 'Saved' }, { amount: '2000', status: 'Withdrawn' }] }));
    // netSaved = 500 − 2000 = −1500 ; net = 10000 − 0 − (−1500) = 11500 ; rate = −1500/10000 = −15.0 %
    assert.equal(t.netSaved, -1500); assert.equal(t.net, 11500);
    assert.equal(app.pctText(t.q.savingsRate), '−15.0%');
    assert.equal(t.savingsPct, null);   // no target
  });
  test('T-08 duplicate rows are each counted (no de-duplication by content)', () => {
    const r = { amount: '100', status: 'Paid', category: 'Food' };
    const t = app.computeTotals(D({ variable: [r, { ...r }, { ...r }] }));
    assert.equal(t.expPaid, 300);
    assert.deepEqual(plain(t.categories).map(c => c.amount), [300]);
  });
  test('T-09 DEFECT-01 boundary still exact: 70 rows × ₹9,99,99,99,99,999.99 = ₹6,99,99,99,99,99,999.30 (paise below 2^46)', () => {
    const t = app.computeTotals(D({ variable: Array.from({ length: 70 }, () => ({ amount: '999999999999.99', status: 'Paid' })) }));
    // 70 × 99,999,999,999,999 paise = 6,999,999,999,999,930 paise
    assert.equal(app.toPaise(t.expPaid), 6999999999999930);
  });
  test('T-10 CERT-FIN-3 (known DEFECT-01): 71 rows at the per-row max → expPaid off by one paisa', { todo: 'CERT-FIN-3 (= DEFECT-01, open)' }, () => {
    const t = app.computeTotals(D({ variable: Array.from({ length: 71 }, () => ({ amount: '999999999999.99', status: 'Paid' })) }));
    // 71 × 99,999,999,999,999 = 7,099,999,999,999,929 paise = ₹7,09,99,99,99,99,999.29
    // (a double cannot hold that many paise as rupees: the nearest value prints as …999.30)
    assert.equal(app.fmt(t.expPaid), '₹7,09,99,99,99,99,999.29');
  });
  test('T-11 CERT-FIN-3: MAX_AMOUNT is not applied to restored / hand-edited files — one row of ₹9,00,71,99,25,47,409.93 is silently mis-summed (fixed: now warned)', () => {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    a.__set('currentMonth', { month: 2, year: 2026 });
    a.__set('data', D({}));
    // 9,007,199,254,740,993 paise = 2^53 + 1 — not representable as a double
    const backup = { _month: 'March', _year: 2026, income: [{ _id: 'i1', amount: '90071992547409.93', status: 'Paid' }] };
    const html = a.restorePreviewHtml(backup, 'b.json');
    const warned = /can't be read as money|too large|limit/i.test(html);
    const t = a.computeTotals(a.monthDataFrom(backup));
    assert.ok(warned || app.fmt(t.incomePaid) === '₹9,00,71,99,25,47,409.93', 'neither warned nor exact: ' + app.fmt(t.incomePaid));
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN L: loans / EMI', () => {
  test('L-01 hand vector: EMI, principal remaining, % repaid, weighted interest, EMI burden', () => {
    const t = app.computeTotals(D({
      income: [{ amount: '100000', status: 'Paid' }, { amount: '20000', status: 'Pending' }],
      fixed: [{ loanNumber: 'HL-1', amount: '30000', status: 'Paid', totalLoanAmount: '3000000', pendingAmount: '2400000', interestRate: '8.5%' }],
      semifixed: [{ loanNumber: '', amount: '12000', status: 'Pending', totalLoanAmount: '600,000', pendingAmount: '300000', interestRate: '10.25 % p.a.' },
                  { amount: '999', status: 'Paid' } /* not a loan */],
    }));
    // loans: 2 ; EMI = 30000 + 12000 = 42000 ; remaining = 2,700,000 ; total = 3,600,000
    // repaid = (3,600,000 − 2,700,000) / 3,600,000 = 25.0 %
    // weighted rate = (8.5 × 2,400,000 + 10.25 × 300,000) / 2,700,000 = (20,400,000 + 3,075,000) / 2,700,000 = 8.69444… → "8.69%"
    // EMI burden = 42000 / (100000 + 20000) = 35.0 % → within the 40 % guideline
    assert.equal(t.loanCount, 2); assert.equal(t.emi, 42000); assert.equal(t.loanRemaining, 2700000); assert.equal(t.loanTotal, 3600000);
    assert.equal(app.pctText(t.q.loanRepaidPct), '25.0%');
    assert.equal(app.pctText(t.q.loanRate, 2), '8.69%');
    assert.equal(app.pctText(t.q.emiPct), '35.0%');
    assert.equal(app.emiAboveGuideline(t), false);
  });
  test('L-02 property: emiAboveGuideline ⇔ EMI × 100 > expected income × 40 (exact, BigInt oracle)', () => {
    fc.assert(fc.property(fc.bigInt({ min: 1n, max: 10000000000n }), fc.bigInt({ min: 0n, max: 10000000000n }), (inc, emi) => {
      const t = app.computeTotals(D({ income: [{ amount: dec(inc), status: 'Paid' }], fixed: [{ loanNumber: 'L', amount: dec(emi), status: 'Paid' }] }));
      return app.emiAboveGuideline(t) === (emi * 100n > inc * 40n);
    }), { numRuns: 1000 });
    // exactly 40 % is Within (decision A-2); one paisa more is Above
    const at = e => app.emiAboveGuideline(app.computeTotals(D({ income: [{ amount: '1000', status: 'Paid' }], fixed: [{ loanNumber: 'L', amount: e, status: 'Paid' }] })));
    assert.equal(at('400'), false); assert.equal(at('400.01'), true);
  });
  test('L-03 property: weighted average rate = Σ rate × pending ÷ Σ pending (BigInt oracle, 2 dp)', () => {
    fc.assert(fc.property(fc.array(fc.record({ rate: fc.integer({ min: 1, max: 3000 }), pend: fc.bigInt({ min: 1n, max: 10000000000n }) }), { minLength: 1, maxLength: 5 }), ls => {
      const rows = ls.map((l, i) => ({ loanNumber: 'L' + i, amount: '1', status: 'Paid', pendingAmount: dec(l.pend), interestRate: (l.rate / 100).toFixed(2) + '%' }));
      const t = app.computeTotals(D({ fixed: rows }));
      const n = ls.reduce((s, l) => s + BigInt(l.rate) * l.pend, 0n), d = ls.reduce((s, l) => s + l.pend, 0n) * 100n;
      return app.pctText(t.q.loanRate, 2) === pctOracle(n, d, 2, 1n);
    }), { numRuns: 500 });
  });
  test('L-04 observation (documented F-22): a loan with an explicit "0%" rate is left out of the average', () => {
    const t = app.computeTotals(D({ fixed: [{ loanNumber: 'A', amount: '1', pendingAmount: '100000', interestRate: '0%' },
                                            { loanNumber: 'B', amount: '1', pendingAmount: '100000', interestRate: '10%' }] }));
    // documented rule: only loans with rate > 0 → average 10.00 % (an outstanding-weighted mean incl. 0 % would be 5.00 %)
    assert.equal(app.pctText(t.q.loanRate, 2), '10.00%');
  });
  test('L-05 repaid % clamps to 0 when pending exceeds total; loan detection uses paise (0.001 is not a loan)', () => {
    const t = app.computeTotals(D({ fixed: [{ amount: '1', totalLoanAmount: '1000', pendingAmount: '1500' }, { amount: '5', totalLoanAmount: '0.004' }] }));
    assert.equal(t.loanCount, 1);
    assert.equal(app.pctText(t.q.loanRepaidPct), '0.0%');
    assert.equal(t.loanRepaidPct, 0);
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN B: lending', () => {
  test('B-01 hand vector: lent / borrowed / to receive / to pay / open / settled', () => {
    const t = app.computeTotals(D({ lending: [
      { type: 'Lent', amount: '10000', returned: '2500', status: 'Partially Paid' },   // open 7500
      { type: 'lent ', amount: '4000', returned: '1000', status: 'Fully Paid' },        // settled by status
      { type: 'Borrowed', amount: '9000', returned: '4000', status: '' },               // open 5000
      { type: 'BORROWED', amount: '300', returned: '300', status: 'Pending' },           // settled: balance 0
      { type: 'Lent', amount: '100', returned: '150', status: '' },                      // over-returned (hand-edit): balance −50, not open
    ] }));
    // lent = 10000 + 4000 + 100 = 14100 ; borrowed = 9000 + 300 = 9300 ; toReceive = 7500 ; toPay = 5000
    assert.equal(t.lent, 14100); assert.equal(t.borrowed, 9300); assert.equal(t.toReceive, 7500); assert.equal(t.toPay, 5000);
    assert.equal(t.lendOpen, 2); assert.equal(t.lendSettled, 3);
    assert.equal(app.lendBalance({ amount: '100.005', returned: '0.004' }), 100.01);
  });
  test('B-02 property: toReceive = Σ (amount − returned) over open Lent rows (BigInt oracle)', () => {
    fc.assert(fc.property(fc.array(fc.record({ a: fc.bigInt({ min: 0n, max: 10000000000n }), r: fc.bigInt({ min: 0n, max: 10000000000n }),
      lent: fc.boolean(), full: fc.boolean() }), { maxLength: 10 }), ls => {
      const rows = ls.map(l => ({ type: l.lent ? 'Lent' : 'Borrowed', amount: dec(l.a), returned: dec(l.r), status: l.full ? 'fully paid' : 'Pending' }));
      const t = app.computeTotals(D({ lending: rows }));
      const open = l => !l.full && l.a - l.r > 0n;
      const rec = ls.filter(l => l.lent && open(l)).reduce((s, l) => s + l.a - l.r, 0n);
      const pay = ls.filter(l => !l.lent && open(l)).reduce((s, l) => s + l.a - l.r, 0n);
      return t.toReceive === R(rec) && t.toPay === R(pay) && t.lendOpen === ls.filter(open).length;
    }), { numRuns: 500 });
  });
  test('B-03 monthDataFrom recomputes a stale stored balance from amount − returned', () => {
    const md = app.monthDataFrom({ lending: [{ _id: 'l1', amount: '1000', returned: '250.50', balance: '999999' }] });
    assert.equal(md.lending[0].balance, '749.5');
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN G: budgets (budgetState / budgetRows)', () => {
  test('G-01 property: budgetState vs oracle (over: spent > limit; near: committed > limit or spent ≥ 80 %)', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 1e14 }), fc.integer({ min: 0, max: 2e14 }), fc.integer({ min: 0, max: 2e14 }), (L, s, extra) => {
      const c = s + extra;
      const want = BigInt(s) > BigInt(L) ? 'over' : (BigInt(c) > BigInt(L) || BigInt(s) * 100n >= BigInt(L) * 80n) ? 'near' : 'within';
      return app.budgetState(L, s, c) === want;
    }), { numRuns: 3000 });
  });
  test('G-02 hand vectors: sections and categories; 80 % boundary exact', () => {
    const plan = { budgets: { sections: { variable: '10000', fixed: '', semifixed: '0', unexpected: '5000' },
      categories: [{ name: 'Food', limit: '2,000' }, { name: ' rent ', limit: '15000' }, { name: '', limit: '5' }] } };
    const d = D({
      variable: [{ amount: '7999.99', status: 'Paid', category: 'food' }, { amount: '1000', status: 'Pending', category: 'Fun' }],
      unexpected: [{ amount: '4000', status: 'Paid' }],
      fixed: [{ amount: '15000.01', status: 'Paid', category: 'Rent' }],
    });
    const rows = plain(app.budgetRows(d, plan));
    // variable: spent 7999.99 (79.9999 %), committed 8999.99 ≤ 10000 → within ; unexpected 4000/5000 = 80 % → near
    // fixed '' and semifixed '0' → no rows ; Food: spent 7999.99 > 2000 → over, remaining −5999.99
    // rent (matched case/space-insensitively): 15000.01 > 15000 → over ; blank name ignored
    assert.deepEqual(rows.map(r => [r.key, r.state, r.spent, r.remaining]), [
      ['variable', 'within', 7999.99, 2000.01], ['unexpected', 'near', 4000, 1000],
      ['food', 'over', 7999.99, -5999.99], ['rent', 'over', 15000.01, -0.01]]);
    assert.equal(app.pctText(rows[1].q), '80.0%');
  });
  test('G-03 CERT-FIN-4: a budget for "Uncategorized" never matches the rows the dashboard shows as "Uncategorized"', () => {
    const d = D({ variable: [{ amount: '500', status: 'Paid', category: '' }, { amount: '700', status: 'Paid' }] });
    const t = app.computeTotals(d);
    assert.deepEqual(plain(t.categories).map(c => [c.name, c.amount]), [['Uncategorized', 1200]]);   // dashboard: ₹1,200 Uncategorized
    const rows = plain(app.budgetRows(d, { budgets: { sections: {}, categories: [{ name: 'Uncategorized', limit: '1000' }] } }));
    assert.equal(rows[0].spent, 1200);   // app: 0 → "Within budget" while the dashboard shows ₹1,200 Uncategorized
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN S: savings goals (goalStatus)', () => {
  const MAR26 = { year: 2026, month: 2 };
  test('S-01 hand vectors: months left, per-month needed (rounded up), progress, states', () => {
    // target 1,00,000, saved 25,000.50 → remaining 74,999.50 ; Mar 2026 → Dec 2026 = 10 months (incl. both)
    // perMonth = ceil(7,499,950 / 10) paise = 749,995 → ₹7,499.95 ; planned 7,499.95 → on-track
    let s = app.goalStatus({ target: '100000', saved: '25000.50', targetDate: '2026-12', monthly: '7499.95' }, MAR26);
    assert.deepEqual([s.monthsLeft, s.perMonth, s.remaining, s.state], [10, 7499.95, 74999.5, 'on-track']);
    assert.equal(app.pctText(s.q), '25.0%');
    // remaining ₹1,000 over 3 months → 33,333.33 paise → ceil 33,334 → ₹333.34 ; planned 333.33 → behind
    s = app.goalStatus({ target: '1000', saved: '0', targetDate: '2026-05', monthly: '333.33' }, MAR26);
    assert.deepEqual([s.monthsLeft, s.perMonth, s.state], [3, 333.34, 'behind']);
    s = app.goalStatus({ target: '1000', saved: '0', targetDate: '2026-03' }, MAR26);           // this month → 1
    assert.deepEqual([s.monthsLeft, s.perMonth, s.state], [1, 1000, 'no-plan']);
    s = app.goalStatus({ target: '1000', saved: '0', targetDate: '2026-02', monthly: '5000' }, MAR26);
    assert.deepEqual([s.monthsLeft, s.perMonth, s.state], [0, null, 'overdue']);
    s = app.goalStatus({ target: '1000', saved: '1500', targetDate: '2020-01' }, MAR26);
    assert.deepEqual([s.state, s.remaining], ['complete', 0]);
    assert.equal(app.pctText(s.q), '150.0%');
    s = app.goalStatus({ target: '1000', saved: '-200' }, MAR26);                               // negative saved clamps to 0
    assert.deepEqual([s.saved, s.remaining, s.monthsLeft, s.state], [0, 1000, null, 'no-plan']);
  });
  test('S-02 year boundary and leap-year / invalid target dates', () => {
    const DEC26 = { year: 2026, month: 11 };
    assert.equal(app.goalStatus({ target: '1', targetDate: '2027-01' }, DEC26).monthsLeft, 2);   // Dec + Jan
    assert.equal(app.goalStatus({ target: '1', targetDate: '2028-02-29' }, MAR26).monthsLeft, 24); // Mar 2026 … Feb 2028
    for (const bad of ['2026-13', '2026-00', 'March 2027', '', '27-2026'])
      assert.equal(app.goalStatus({ target: '1', targetDate: bad }, MAR26).monthsLeft, null, bad);
  });
  test('S-03 property: perMonth × monthsLeft ≥ remaining > (perMonth − ₹0.01) × monthsLeft; monthsLeft oracle', () => {
    fc.assert(fc.property(fc.bigInt({ min: 1n, max: 100000000000000n }), fc.bigInt({ min: 0n, max: 100000000000000n }),
      fc.integer({ min: 2000, max: 2100 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 2000, max: 2100 }), fc.integer({ min: 0, max: 11 }),
      (tg, sv, ty, tm, cy, cm) => {
        const g = { target: dec(tg), saved: dec(sv), targetDate: `${ty}-${String(tm).padStart(2, '0')}` };
        const s = app.goalStatus(g, { year: cy, month: cm });
        const ml = (ty * 12 + tm - 1) - (cy * 12 + cm) + 1;
        if (s.monthsLeft !== ml) return false;
        const rem = tg > sv ? tg - sv : 0n;
        if (rem === 0n) return s.state === 'complete';
        if (ml < 1) return s.state === 'overdue' && s.perMonth === null;
        const want = (rem + BigInt(ml) - 1n) / BigInt(ml);   // ceil in paise
        return s.perMonth === R(want);
      }), { numRuns: 2000 });
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN I: insights thresholds (V2_ANALYTICS_SPEC rules 3, 4, 6, 8)', () => {
  const V = (p, cat = 'Food') => D({ variable: [{ amount: dec(p), status: 'Paid', category: cat }] });
  const ins = (cur, prev, past = []) => plain(app.buildInsights(app.computeTotals(cur), prev ? { label: 'February 2026', totals: app.computeTotals(prev) } : null, [], past)).map(i => i.html);
  test('I-01 rule 3 (paid expenses ±10 % and ±₹500) fires for clear cases and not for 9.99 %', () => {
    assert.ok(ins(V(1100000n), V(1000000n)).some(h => /up 10\.0%/.test(h)));        // 10000 → 11000
    assert.ok(!ins(V(1099900n), V(1000000n)).some(h => /Paid expenses so far/.test(h)));  // +9.99 %
    assert.ok(!ins(V(1049000n), V(1000000n)).some(h => /Paid expenses so far/.test(h)));  // +4.9 %
  });
  test('I-02 CERT-FIN-1: an exactly-10 % change in paid expenses is not reported for some amounts (float pctOf)', () => {
    // ₹3,21,306.00 → ₹2,89,175.40: Δ = −₹32,130.60 = exactly −10.0 % and ≥ ₹500 → rule 3 must fire ("down 10.0%")
    assert.ok(ins(V(28917540n), V(32130600n)).some(h => /down 10\.0%/.test(h)), 'exact −10 % not reported');
    // ₹1,65,210.90 → ₹1,81,731.99: exactly +10.0 %
    assert.ok(ins(V(18173199n), V(16521090n)).some(h => /up 10\.0%/.test(h)), 'exact +10 % not reported');
  });
  test('I-03 CERT-FIN-1: an exactly-25 % category rise (≥ ₹1,000) is not reported for some amounts', () => {
    // Food ₹4,50,761.88 → ₹5,63,452.35 = +25.0 % exactly, +₹1,12,690.47
    assert.ok(ins(V(56345235n), V(45076188n)).some(h => /Food<\/strong> spending is up 25\.0%/.test(h)));
  });
  test('I-04 CERT-FIN-2: savings rate up exactly 2.0 points (7.0 % → 9.0 %) is not reported', () => {
    const m = saved => D({ income: [{ amount: '1000', status: 'Paid' }], savings: [{ amount: saved, status: 'Saved' }] });
    // 70/1000 = 7.0 %, 90/1000 = 9.0 % → change of exactly 2 percentage points → rule 4 must fire
    assert.ok(ins(m('90'), m('70')).some(h => /Savings rate improved/.test(h)));
  });
  test('I-05 savings rate +2 points fires when the float happens to be exact (12 % → 14 %); +1.9 does not', () => {
    const m = saved => D({ income: [{ amount: '1000', status: 'Paid' }], savings: [{ amount: saved, status: 'Saved' }] });
    assert.ok(ins(m('140'), m('120')).some(h => /improved from <strong>12\.0%<\/strong>.*14\.0%/.test(h)));
    assert.ok(!ins(m('139'), m('120')).some(h => /Savings rate/.test(h)));
  });
  test('I-06 rule 8 (3-month average, exact integer test): +15 % and ≥ ₹1,000 fires at exactly 15 %, not at 14.99 %', () => {
    const past = p => [1, 2, 3].map(() => ({ totals: app.computeTotals(V(p)) }));
    // avg 10,000 → 11,500 = +15.0 % (+₹1,500)
    assert.ok(ins(V(1150000n), null, past(1000000n)).some(h => /15\.0%<\/strong> above your 3-month average of ₹10,000\.00/.test(h)));
    assert.ok(!ins(V(1149900n), null, past(1000000n)).some(h => /3-month average/.test(h)));
    // uneven months: (9,000 + 10,000 + 11,000.01) / 3 = 10,000.0033 → avg rounded to ₹10,000.00
    const uneven = [900000n, 1000000n, 1100001n].map(p => ({ totals: app.computeTotals(V(p)) }));
    assert.ok(ins(V(1150000n), null, uneven).some(h => /average of ₹10,000\.00/.test(h)));
  });
  test('I-07 rule 5 income lower by ≥ ₹500 and rule 7 recurring change', () => {
    const inc = a => D({ income: [{ amount: a, status: 'Paid' }] });
    assert.ok(ins(inc('49500'), inc('50000')).some(h => /₹500\.00<\/strong> lower/.test(h)));
    assert.ok(!ins(inc('49500.01'), inc('50000')).some(h => /lower than/.test(h)));
    // rule 7 reads the open month's rows from the global `data` and last month's from prev.rows
    const a = loadApp();
    const cur = D({ fixed: [{ source: 'Rent ', amount: '15500', status: 'Paid' }, { source: 'Gym', amount: '999.995', status: 'Paid' }] });
    a.__set('data', cur);
    const prev = { label: 'February 2026', totals: a.computeTotals(D({})),
      rows: { fixed: [{ source: 'rent', amount: '15000' }, { source: 'GYM', amount: '1000' }] } };
    const out = plain(a.buildInsights(a.computeTotals(cur), prev, [], [])).map(i => i.html);
    // Rent 15000 → 15500 changed ; Gym 1000 → 999.995 rounds to 1000.00 → unchanged, not mentioned
    assert.deepEqual(out.filter(h => /Recurring/.test(h)), ['Recurring <strong>Rent </strong> (Fixed) changed from ₹15,000.00 to <strong>₹15,500.00</strong>.']);
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN C: other dashboard figures', () => {
  test('C-01 category chart: >8 categories → 7 + "Other (n)" whose amount is the exact sum', () => {
    const a = loadApp();
    const rows = Array.from({ length: 10 }, (_, i) => ({ amount: String(1000 - i * 10) + '.01', status: 'Paid', category: 'C' + i }));
    const html = a.categoryChartHtml(a.computeTotals(D({ variable: rows })));
    // C7..C9 = 930.01 + 920.01 + 910.01 = 2760.03 ; total = Σ (1000 − 10i) + 0.10 = 9550 + 0.10 = 9550.10
    assert.match(html, /Other \(3\)/);
    assert.match(html, /₹2,760\.03/);
    assert.match(html, /paid expenses, ₹9,550\.10/);
    // C0 share = 1000.01 / 9550.10 = 10.4712 % → ≥ 10 % shown with 0 dp → "10%"
    assert.match(html, /₹1,000\.01<span class="cat-pct">10%<\/span>/);
  });
  test('C-02 month comparison: exact change and %, "No change" at zero', () => {
    const a = loadApp();
    a.__set('currentFileId', 'f'); a.__set('currentMonth', { month: 2, year: 2026 });
    a.__set('prevMonth', { label: 'February 2026', totals: a.computeTotals(D({ income: [{ amount: '50000', status: 'Paid' }] })) });
    const html = a.comparisonHtml(a.computeTotals(D({ income: [{ amount: '55000.10', status: 'Paid' }] })));
    // Δ = 5000.10 ; 5000.10 / 50000 = 10.0002 % → "10%" (≥ 10 % → 0 dp)
    assert.match(html, /₹5,000\.10 \(10%\)/);
    assert.match(html, /No change/);   // expenses 0 → 0
  });
  test('C-03 accounts reconciliation property: Σ account paid + transfers = expPaid (paise)', () => {
    fc.assert(fc.property(fc.array(fc.record({ p: fc.bigInt({ min: 0n, max: 10000000000n }), acc: fc.constantFrom('', 'SBI CC', 'sbi  cc', 'Cash'),
      mode: fc.constantFrom('', 'UPI', 'RBL Credit Card'), tr: fc.constantFrom('', '', 'SBI CC'), st: fc.constantFrom('Paid', 'pending', 'Delayed', 'x') }), { maxLength: 12 }), rs => {
      const rows = rs.map(r => ({ amount: dec(r.p), accountUsed: r.acc, paymentMode: r.mode, transferTo: r.tr, status: r.st }));
      const d = D({ variable: rows });
      const r = app.accountTotals(d, [{ name: 'SBI CC', modes: ['RBL Credit Card'] }]);
      const paid = rs.filter(x => x.st === 'Paid').reduce((s, x) => s + x.p, 0n);
      const sumAcc = r.accounts.reduce((s, g) => s + g.paidP, 0);
      return sumAcc + r.transfers.paidP === Number(paid) && r.paidP === app.toPaise(app.computeTotals(d).expPaid);
    }), { numRuns: 500 });
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN E: Excel export and JSON backup values', () => {
  function exportApp(d) {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    a.__set('currentMonth', { month: 2, year: 2026 });
    a.__set('data', d);
    const sheets = {};
    a.__set('XLSX', { utils: { book_new: () => ({}), aoa_to_sheet: aoa => ({ aoa }), decode_cell: () => ({ c: 0 }),
      book_append_sheet: (wb, ws, name) => { sheets[name] = ws.aoa; } }, writeFile: () => {} });
    a.exportExcel();
    return { a, sheets };
  }
  test('E-01 Dashboard sheet figures match the hand-computed totals (T-01 month)', () => {
    const { sheets } = exportApp(D({
      income: [{ amount: '50000.50', status: 'Paid' }, { amount: '2500', status: 'Pending' }],
      savings: [{ amount: '5000', status: 'Saved' }, { amount: '1200.40', status: 'Withdrawn' }],
      fixed: [{ loanNumber: 'L1', amount: '10000', status: 'Paid', pendingAmount: '500000' }],
      variable: [{ amount: '6999.995', status: 'Paid', category: 'Food', subcategory: 'Dining' }],
      lending: [{ type: 'Lent', amount: '1000', returned: '400' }],
    }));
    const find = label => plain(sheets.Dashboard).find(r => r.includes(label));
    // incomePaid 50000.50 ; expPaid 10000 + 7000.00 = 17000 ; netSaved 3799.60 ; net = 50000.50 − 17000 − 3799.60 = 29200.90
    // projected = (50000.50 + 2500) − 17000 − 3799.60 − 0 = 31700.90 ; savings rate 379960/5000050 = 7.599 % → "7.6%"
    // EMI % = 10000 / 52500.50 = 19.047 % → "19.0%"
    let r = find('Income Received (Paid)'); assert.deepEqual([r[1], r[4], r[7]], [50000.5, 2500, 0]);
    r = find('Total Expenses (Paid)'); assert.deepEqual([r[1], r[4], r[7]], [17000, 5000, 29200.9]);
    r = find('Withdrawn from Savings'); assert.deepEqual([r[1], r[4], r[7], r[10]], [1200.4, 3799.6, 31700.9, '7.6%']);
    r = find('Variable Expenses'); assert.deepEqual(r.slice(1), [7000, 0, 0]);
    r = find('Lending'); assert.deepEqual(r.slice(1), ['Total Lent', 1000, 'Total Borrowed', 0, 'To Receive', 600, 'To Pay', 0]);
    r = find('Loans'); assert.deepEqual(r.slice(1), ['EMIs This Month', 10000, 'Principal Remaining', 500000, 'EMI % of Expected Income', '19.0%']);
    r = find('Food'); assert.deepEqual(r, ['Food', 17000 - 10000, 'Dining: ₹7,000.00']);
  });
  test('E-02 section sheets: amounts paise-rounded numbers, blank stays blank, lending balance computed', () => {
    const { sheets } = exportApp(D({ variable: [{ amount: '1.005', status: 'Paid' }, { amount: '', status: 'Pending' }],
      lending: [{ type: 'Lent', amount: '100.10', returned: '0.05', balance: 'stale' }] }));
    const v = plain(sheets['Variable Exp']), amt = v[1].findIndex(h => /^Amount/.test(h));
    assert.deepEqual(v.slice(2).map(r => r[amt]), [1.01, '']);
    const l = plain(sheets['Lending & Borrowing']), bal = l[1].findIndex(h => /^Balance/.test(h));
    assert.equal(l[2][bal], 100.05);
  });
  test('E-03 JSON backup keeps amount strings verbatim and round-trips to identical totals', () => {
    fc.assert(fc.property(monthArb, m => {
      const a = loadApp();
      a.__set('currentMonth', { month: 1, year: 2028 });
      const rows = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.map(r => ({ amount: r.amount, status: r.status, category: r.category }))]));
      a.__set('data', a.monthDataFrom(rows));
      const payload = JSON.parse(JSON.stringify(a.buildPayload()));
      if (payload.income.some((r, i) => r.amount !== m.income[i].amount)) return false;
      const before = plain(a.computeTotals()), after = plain(a.computeTotals(a.monthDataFrom(payload)));
      return JSON.stringify(before) === JSON.stringify(after) && payload._month === 'February' && payload._year === 2028;
    }), { numRuns: 100 });
  });
});

// ════════════════════════════════════════════════════════════════════════════════
describe('CERT-FIN H: dates — due alerts, leap years, history months', () => {
  test('H-01 parseDueDate: Feb 29 valid only in leap years; "31st" clamps to the month end', () => {
    const a = loadApp();
    a.__set('currentMonth', { month: 1, year: 2028 });
    const ymd = d => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    assert.equal(ymd(a.parseDueDate('2028-02-29')), '2028-2-29');
    assert.equal(a.parseDueDate('2026-02-29'), null);
    assert.equal(ymd(a.parseDueDate('29/02/2028')), '2028-2-29');
    assert.equal(a.parseDueDate('29/02/2026'), null);
    assert.equal(a.parseDueDate('31/04/2026'), null);
    assert.equal(ymd(a.parseDueDate('31st')), '2028-2-29');
    a.__set('currentMonth', { month: 1, year: 2026 });
    assert.equal(ymd(a.parseDueDate('every 31st')), '2026-2-28');
    assert.equal(a.parseDueDate('32'), null);
    assert.equal(a.parseDueDate('0'), null);
    assert.equal(a.parseDueDate('2026-13-01'), null);
  });
  test('H-02 computeDueAlerts: day counts across Feb end in leap / non-leap years; amounts', () => {
    const a = loadApp();
    a.__set('currentMonth', { month: 1, year: 2028 });
    const d = D({ fixed: [{ source: 'Rent', amount: '15000.50', status: 'Pending', dateToPay: '2028-03-01' },
                          { source: 'Paid bill', amount: '1', status: 'paid', dateToPay: '2028-02-28' }],
      lending: [{ personName: 'A', type: 'Borrowed', amount: '1000', returned: '250', dueDate: '27/02/2028' }] });
    const al = plain(a.computeDueAlerts(d, new Date(2028, 1, 28)));
    // 28 Feb 2028 → 1 Mar 2028 = 2 days (29 Feb exists) ; 27 Feb = −1 day ; paid bill excluded
    assert.deepEqual(al.map(x => [x.name, x.days, x.amount, x.what]), [['A', -1, 750, 'To pay back'], ['Rent', 2, 15000.5, 'Fixed']]);
    const al2 = plain(a.computeDueAlerts(D({ fixed: [{ source: 'R', amount: '1', status: '', dateToPay: '2026-03-01' }] }), new Date(2026, 1, 28)));
    assert.equal(al2[0].days, 1);   // 2026 has no 29 Feb
  });
  test('H-03 loadHistory: the 11 earlier months cross the year boundary; totals per month; bad files skipped', async () => {
    const a = loadApp();
    a.__set('currentMonth', { month: 1, year: 2027 });   // February 2027 → March 2026 … January 2027
    a.__set('DEST_FOLDER_ID', 'folder123');
    let q = '';
    const files = { 'March-2026_Salary_Tracker.json': { income: [{ amount: '100', status: 'Paid' }] },
      'December-2026_Salary_Tracker.json': { variable: [{ amount: '250.255', status: 'Paid' }] },
      'January-2027_Salary_Tracker.json': { income: 'broken' },
      'February-2026_Salary_Tracker.json': { income: [{ amount: '1', status: 'Paid' }] } };   // 12 months back: not wanted
    a.driveListAll = async query => { q = query; return Object.keys(files).map((n, i) => ({ id: 'id' + i, name: n, modifiedTime: 't' })); };
    a.driveDownloadText = async id => JSON.stringify(Object.values(files)[Number(id.slice(2))]);
    await a.loadHistory(true);
    const h = a.__get('history');
    assert.equal(h.state, 'ready');
    const names = [...q.matchAll(/name='([^']+)'/g)].map(m => m[1]);
    assert.equal(names.length, 11);
    assert.equal(names[0], 'March-2026_Salary_Tracker.json');
    assert.equal(names[10], 'January-2027_Salary_Tracker.json');
    assert.deepEqual(plain(h.months.map(m => [m.label, m.totals.incomePaid, m.totals.expPaid])), [['March 2026', 100, 0], ['December 2026', 0, 250.26]]);
  });
});

describe('CERT-FIN-3 fix: amounts above the app limit are pointed out', () => {
  test('oversizedAmountRows counts rows with a money value above ₹1,00,000 crore (boundary: exactly the limit is fine)', () => {
    const a = loadApp();
    // MAX_AMOUNT = ₹1,000,000,000,000 (1e12 rupees) — hand-picked values either side of it
    const d = { income: [{ amount: '1000000000000', status: 'Paid' }, { amount: '1000000000000.01', status: 'Paid' }],
      fixed: [{ amount: '5', totalLoanAmount: '2000000000000' }], variable: [{ amount: 'abc' }, { amount: '' }] };
    assert.equal(a.oversizedAmountRows(d), 2);
    assert.equal(a.oversizedAmountRows({ variable: [{ amount: '999999999999.99' }] }), 0);
    assert.equal(a.oversizedAmountRows({ lending: [{ amount: '-1000000000000.01' }] }), 1);   // audit A-10: negative too
  });
});

describe('FA-44 restore preview totals (hand-computed, not via computeTotals)', () => {
  test('Now / Backup / Difference rows for income received and expenses paid', () => {
    const a = loadApp();
    a.__set('SCHEMAS', plain(a.__get('CANONICAL_SCHEMAS')));
    a.__set('currentMonth', { month: 2, year: 2026 });
    a.__set('data', a.monthDataFrom(D({ income: [{ _id: 'i1', amount: '50000', status: 'Paid' }],
      variable: [{ _id: 'v1', amount: '1234.56', status: 'Paid' }] })));
    const backup = { _month: 'March', _year: 2026, ...D({ income: [{ _id: 'i1', amount: '52500.50', status: 'Paid' }, { _id: 'i2', amount: '999', status: 'Pending' }],
      variable: [{ _id: 'v1', amount: '1000.25', status: 'Paid' }, { _id: 'v2', amount: '300', status: 'Pending' }] }) };
    const text = a.restorePreviewHtml(backup, 'b.json').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
    // by hand: income received 50,000.00 → 52,500.50 (+2,500.50; the Pending ₹999 does not count)
    assert.match(text, /Income received\|₹50,000\.00\|₹52,500\.50\|[+]?₹2,500\.50\|/);
    // expenses paid 1,234.56 → 1,000.25 (difference −234.31; the Pending ₹300 does not count)
    assert.match(text, /Expenses paid\|₹1,234\.56\|₹1,000\.25\|[-−]₹234\.31\|/);
  });
});
