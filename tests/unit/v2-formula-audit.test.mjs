// V2 independent financial-formula audit (docs/engineering/V2_FINANCIAL_VERIFICATION.md).
// Every expected value below is either written out by hand (with the working in a comment)
// or computed in THIS file with BigInt paise arithmetic. No expectation is produced by
// calling the app's own functions — the app is only ever the thing being checked.
// Tests that reproduce a confirmed app defect are kept and marked { todo: 'DEFECT-xx' }
// so the suite stays green while the defect stays visible.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

// ── independent helpers (BigInt only) ────────────────────────────────────────
// Parse a plain decimal string ("-1234.505") to BigInt paise, half away from zero.
function P(s) {
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new Error('bad test literal ' + s);
  const frac = (m[3] || '').padEnd(3, '0');
  let p = BigInt(m[2]) * 100n + BigInt(frac.slice(0, 2)) + (frac[2] >= '5' ? 1n : 0n);
  return m[1] ? -p : p;
}
// BigInt paise → plain decimal string → the nearest double (what an exact app value must equal)
const dec = p => (p < 0n ? '-' : '') + ((p < 0n ? -p : p) / 100n) + '.' + String((p < 0n ? -p : p) % 100n).padStart(2, '0');
const R = p => Number(dec(p));
// BigInt paise → "₹12,34,567.89" / "−₹1,234.50" (Indian digit grouping), written by hand
function inr(p) {
  const neg = p < 0n, a = neg ? -p : p;
  let s = String(a / 100n);
  if (s.length > 3) {
    const last = s.slice(-3); let rest = s.slice(0, -3); const parts = [];
    while (rest.length > 2) { parts.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) parts.unshift(rest);
    s = parts.join(',') + ',' + last;
  }
  return (neg && a !== 0n ? '−₹' : '₹') + s + '.' + String(a % 100n).padStart(2, '0');
}
// Exact num/den × 100 rounded half away from zero to `dp` decimals, as text (no float step)
function pctExact(num, den, dp = 1, minus = '−') {
  const neg = (num < 0n) !== (den < 0n) && num !== 0n;
  const n = num < 0n ? -num : num, d = den < 0n ? -den : den;
  const scale = 10n ** BigInt(dp);
  let q = n * 100n * scale / d; const rem = n * 100n * scale % d;
  if (rem * 2n >= d) q += 1n;
  const body = dp ? `${q / scale}.${String(q % scale).padStart(dp, '0')}` : String(q);
  return (neg && q !== 0n ? minus : '') + body + '%';
}
// Exact ratio as a float for tolerance checks (num, den are BigInt paise)
const ratio = (num, den) => Number(num * 10n ** 12n / den) / 1e12 * 100;
const close = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${msg}: ${actual} vs ${expected}`);
// Deterministic PRNG (mulberry32) so property-style loops are reproducible
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const app = loadApp();
const plain = v => JSON.parse(JSON.stringify(v));
const totals = d => app.computeTotals(d);
const stripSvg = h => String(h).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/\s+/g, ' ');

// ── F-28 money parsing / rounding ────────────────────────────────────────────
describe('F-28 toPaise / round2 — hand vectors', () => {
  const cases = [
    ['₹1,234.50', 123450], ['1,234.505', 123451], ['1,234.504999', 123450], ['-1.005', -101],
    ['0.995', 100], ['-0.004', 0], [' 300 ', 30000], ['\u00a0500', 50000], ['₹ 12,34,567.8', 123456780],
    ['.5', 50], ['5.', 500], ['0', 0], ['-0', 0], ['', 0], ['   ', 0], ['abc', 0], ['.', 0], ['-', 0],
    ['Infinity', 0], ['0x10', 0], ['12abc', 1200 /* documented lenient legacy read */],
    ['₹99,99,99,999.99', 99999999999], ['999999999999.99', 99999999999999], ['1000000000000', 100000000000000],
  ];
  for (const [v, p] of cases) test(`toPaise(${JSON.stringify(v)}) = ${p}`, () => {
    const got = app.toPaise(v);
    assert.equal(got, p);
    assert.ok(!Object.is(got, -0), 'never −0');
  });
  test('non-string inputs: null / undefined / NaN / ±Infinity → 0; numbers use shortest decimal', () => {
    for (const v of [null, undefined, NaN, Infinity, -Infinity]) assert.equal(app.toPaise(v), 0);
    assert.equal(app.toPaise(0.1 + 0.2), 30);      // "0.30000000000000004"
    assert.equal(app.toPaise(1.005), 101);         // "1.005" as written, half away
    assert.equal(app.toPaise(-2.675), -268);
  });
  test('round2 equals paise ÷ 100 for 3,000 random 3-dp strings (BigInt oracle)', () => {
    const r = rng(42);
    for (let i = 0; i < 3000; i++) {
      const whole = String(Math.floor(r() * 1e12)), frac = String(Math.floor(r() * 1000)).padStart(3, '0');
      const s = (r() < 0.3 ? '-' : '') + whole + '.' + frac;
      assert.equal(app.round2(s), R(P(s)), s);
    }
  });
  test('U+2212 minus ("−500", as shown by fmt) is read as −500, not silently 0', () => {
      assert.equal(app.toPaise('−500'), -50000);
      assert.equal(app.toPaise('−₹1,234.50'), -123450);
    });
});

// ── F-29 display formatting ─────────────────────────────────────────────────
describe('F-29 fmt — en-IN grouping, 2 dp, −₹', () => {
  test('hand vectors', () => {
    assert.equal(app.fmt('99999999.99'), '₹9,99,99,999.99');
    assert.equal(app.fmt('999999999.99'), '₹99,99,99,999.99');
    assert.equal(app.fmt(1e12), '₹10,00,00,00,00,000.00');
    assert.equal(app.fmt(-1234.5), '−₹1,234.50');
    assert.equal(app.fmt(-0.004), '₹0.00');
    assert.equal(app.fmt(-0.005), '−₹0.01');
    assert.equal(app.fmt(0.005), '₹0.01');
    assert.equal(app.fmt('abc'), '₹0.00');
    assert.equal(app.fmt(NaN), '₹0.00');
    assert.equal(app.fmt('₹1,234.50'), '₹1,234.50');
    assert.equal(app.fmt(100), '₹100.00');
    assert.equal(app.fmt(1000), '₹1,000.00');
    assert.equal(app.fmt(100000), '₹1,00,000.00');
  });
  test('2,000 random amounts up to ₹1,00,000 crore match the BigInt formatter', () => {
    const r = rng(7);
    for (let i = 0; i < 2000; i++) {
      const p = BigInt(Math.floor(r() * 1e14)) * (r() < 0.25 ? -1n : 1n);
      assert.equal(app.fmt(dec(p)), inr(p), dec(p));
    }
  });
});

// ── F-01..F-12, F-31 dashboard totals on a hand-built month ──────────────────
// Every expectation is worked out in the comments; P() only converts the literal.
const MONTH = {
  income: [
    { amount: '₹1,234.50', status: 'Paid' },
    { amount: '₹1,234.50', status: 'PAID' },      // exact duplicate row: counted twice (rows are not deduplicated)
    { amount: '50,000', status: ' paid ' },
    { amount: '0.005', status: 'Paid' },           // → 0.01
    { amount: 'abc', status: 'Paid' },             // → 0
    { amount: '', status: 'Paid' },                // → 0
    { amount: '2,000', status: 'Pending' },
    { amount: '300.25', status: 'DELAYED' },
    { amount: '999', status: 'Received' },         // unknown status → nowhere
  ],
  savings: [
    { amount: '5000', status: 'Saved', targetAmount: '20000' },
    { amount: '1000.40', status: 'withdrawn', targetAmount: '' },
    { amount: '700', status: 'Pending', targetAmount: '5000' },
    { amount: '250', status: 'saved', targetAmount: '' },
  ],
  fixed: [
    { amount: '15000', status: 'Paid', loanNumber: 'HL-1', totalLoanAmount: '1000000', pendingAmount: '750000', interestRate: '8.5%', category: 'Loan' },
    { amount: '2000', status: 'Pending', category: 'Insurance' },
  ],
  semifixed: [
    { amount: '12000.10', status: 'Paid', category: 'Housing' },
    { amount: '499.99', status: 'Delayed', category: 'Phone' },
  ],
  variable: [
    { amount: '0.10', status: 'Paid', category: 'food', subcategory: 'Tea' },
    { amount: '0.20', status: 'Paid', category: 'Food ', subcategory: 'tea' },
    { amount: '3000', status: 'paid', category: '' },
  ],
  unexpected: [
    { amount: '1,500.005', status: 'Paid', category: 'Medical' },   // → 1500.01
    { amount: '100', status: 'Pending', category: 'Medical' },
  ],
  lending: [
    { type: 'Lent', amount: '10,000', returned: '2,500.50', status: 'Partially Paid' },   // open 7,499.50
    { type: 'lent', amount: '5000', returned: '5000', status: 'Pending' },                // balance 0 → settled
    { type: 'Lent', amount: '3000', returned: '', status: 'FULLY PAID' },                 // settled
    { type: 'Borrowed', amount: '8000', returned: '1000', status: 'Pending' },            // open 7,000
    { type: 'BORROWED ', amount: '1000', returned: '', status: ' fully paid' },           // settled
  ],
  nextmonth: [{ amount: '9999', status: 'Staged' }],   // never part of this month
};
// incomePaid   = 1234.50 + 1234.50 + 50000 + 0.01            = 52,469.01
// expected     = 52,469.01 + 2,000 + 300.25                  = 54,769.26
// saved 5,250; withdrawn 1,000.40; netSaved                  = 4,249.60
// expPaid      = 15000 + 12000.10 + 3000.30 + 1500.01         = 31,500.41
// expPending   = 2000 + 100 = 2,100; expDelayed = 499.99
// net          = 52,469.01 − 31,500.41 − 4,249.60             = 16,719.00
// projected    = 54,769.26 − (31,500.41 + 2,100 + 499.99) − 4,249.60 − 700 = 15,719.26
const X = {
  incomePaid: P('52469.01'), incomePending: P('2000'), incomeDelayed: P('300.25'), incomeExpected: P('54769.26'),
  saved: P('5250'), withdrawn: P('1000.40'), netSaved: P('4249.60'), savingsPending: P('700'), savingsTarget: P('25000'),
  expPaid: P('31500.41'), expPending: P('2100'), expDelayed: P('499.99'), net: P('16719.00'), projected: P('15719.26'),
};

describe('F-01..F-12, F-31 computeTotals — hand-built month', () => {
  const t = totals(MONTH);
  for (const [k, p] of Object.entries(X)) test(`${k} = ${dec(p)}`, () => assert.equal(t[k], R(p)));
  test('F-05/F-06 per-section paid / pending / delayed', () => {
    assert.deepEqual(plain(t.cat), {
      fixed: { paid: 15000, pending: 2000, delayed: 0 },
      semifixed: { paid: 12000.1, pending: 0, delayed: 499.99 },
      variable: { paid: 3000.3, pending: 0, delayed: 0 },
      unexpected: { paid: 1500.01, pending: 100, delayed: 0 },
    });
  });
  test('identity: Net Balance = Received − Paid − Net Saved, Projected identity (BigInt)', () => {
    assert.equal(X.incomePaid - X.expPaid - X.netSaved, X.net);
    assert.equal(X.incomeExpected - (X.expPaid + X.expPending + X.expDelayed) - X.netSaved - X.savingsPending, X.projected);
  });
  test('F-10 used % = (31,500.41 + 4,249.60) ÷ 52,469.01', () => {
    close(t.usedPct, ratio(X.expPaid + X.netSaved, X.incomePaid), 'usedPct');
    assert.equal(t.usedPct.toFixed(1) + '%', pctExact(X.expPaid + X.netSaved, X.incomePaid));   // 68.1%
  });
  test('F-31 savings rate = 4,249.60 ÷ 52,469.01 → "8.1%"', () => {
    close(t.savingsRate, ratio(X.netSaved, X.incomePaid), 'savingsRate');
    assert.equal(app.pctText(t.savingsRate), pctExact(X.netSaved, X.incomePaid));
    assert.equal(pctExact(X.netSaved, X.incomePaid), '8.1%');
  });
  test('F-11 savings target % = max(0, 4,249.60) ÷ 25,000 = 16.9984 → "17.0%"', () => {
    close(t.savingsPct, 16.9984, 'savingsPct');
    assert.equal(t.savingsPct.toFixed(1), '17.0');
  });
  test('F-12 still to pay = 2,100 + 499.99 = 2,599.99 (dashboard text)', () => {
    app.__set('data', plain(MONTH)); app.__set('currentFileId', 'f');
    const el = { innerHTML: '' }; app.renderDashboard(el);
    assert.match(stripSvg(el.innerHTML), /Still to pay: <span class="is-pending">₹2,599\.99<\/span>/);
  });
  test('F-14..F-17 lending: lent 18,000, borrowed 9,000, to receive 7,499.50, to pay 7,000, 2 open / 3 settled', () => {
    assert.equal(t.lent, 18000); assert.equal(t.borrowed, 9000);
    assert.equal(t.toReceive, 7499.5); assert.equal(t.toPay, 7000);
    assert.equal(t.lendOpen, 2); assert.equal(t.lendSettled, 3);
  });
  test('F-18..F-22 loans: 1 loan, EMI 15,000, remaining 7,50,000, repaid 25%, EMI 27.4% of 54,769.26, rate 8.5', () => {
    assert.equal(t.loanCount, 1); assert.equal(t.emi, 15000); assert.equal(t.loanRemaining, 750000);
    close(t.loanRepaidPct, 25, 'repaid');
    close(t.emiPct, ratio(P('15000'), X.incomeExpected), 'emiPct');
    assert.equal(t.emiPct.toFixed(1) + '%', pctExact(P('15000'), X.incomeExpected));
    close(t.loanRate, 8.5, 'loanRate');
  });
  test('F-23 categories: Loan 15,000 · Housing 12,000.10 · Uncategorized 3,000 · Medical 1,500.01 · food 0.30 (Tea 0.30)', () => {
    assert.deepEqual(plain(t.categories).map(c => [c.name, c.amount]),
      [['Loan', 15000], ['Housing', 12000.1], ['Uncategorized', 3000], ['Medical', 1500.01], ['food', 0.3]]);
    assert.deepEqual(plain(t.categories[4].subs), [{ name: 'Tea', amount: 0.3 }]);
    // Σ categories = Expenses Paid (31,500.41)
    assert.equal(P('15000') + P('12000.10') + P('3000') + P('1500.01') + P('0.30'), X.expPaid);
  });
});

// ── division by zero / empty months ─────────────────────────────────────────
describe('percentage guards (division by zero)', () => {
  test('empty month: every ratio is null, every amount 0', () => {
    const t = totals({});
    for (const k of ['usedPct', 'savingsRate', 'savingsPct', 'loanRepaidPct', 'emiPct', 'loanRate']) assert.equal(t[k], null, k);
    for (const k of ['incomePaid', 'expPaid', 'netSaved', 'net', 'projected', 'lent', 'toPay']) assert.equal(t[k], 0, k);
    assert.equal(app.pctText(t.savingsRate), '—');
  });
  test('income 0 but expenses paid: used % and savings rate null, Net Balance negative', () => {
    const t = totals({ variable: [{ amount: '500', status: 'Paid' }] });
    assert.equal(t.usedPct, null); assert.equal(t.savingsRate, null); assert.equal(t.net, -500);
  });
  test('loan with Total Loan Amount 0 and Loan Number set: repaid % null; pending > total clamps to 0%', () => {
    assert.equal(totals({ fixed: [{ amount: '100', loanNumber: 'X', totalLoanAmount: '0' }] }).loanRepaidPct, null);
    assert.equal(totals({ fixed: [{ amount: '100', totalLoanAmount: '1000', pendingAmount: '1500' }] }).loanRepaidPct, 0);
    assert.equal(totals({ fixed: [{ amount: '100', totalLoanAmount: '0.004', pendingAmount: '1' }] }).loanCount, 0);   // ₹0.00 is not a loan
  });
  test('negative net savings: target progress floors at 0%, savings rate negative', () => {
    const t = totals({ income: [{ amount: '1000', status: 'Paid' }], savings: [{ amount: '250', status: 'Withdrawn', targetAmount: '500' }] });
    assert.equal(t.savingsPct, 0);
    assert.equal(app.pctText(t.savingsRate), '−25.0%');
  });
  test('pctText guards and sign', () => {
    assert.equal(app.pctText(null), '—'); assert.equal(app.pctText(undefined), '—');
    assert.equal(app.pctText(NaN), '—'); assert.equal(app.pctText(Infinity), '—');
    assert.equal(app.pctText(-0.04), '0.0%');   // never "−0.0%"
    assert.equal(app.pctText(-12.34), '−12.3%');
  });
});

// ── F-10 display (DEFECT-03) and F-39 over-spend note ───────────────────────
describe('F-10 / F-39 dashboard usage line', () => {
  const dash = d => { app.__set('data', d); app.__set('currentFileId', 'f'); const el = { innerHTML: '' }; app.renderDashboard(el); return stripSvg(el.innerHTML); };
  const used = h => (h.match(/Spent \+ Saved vs Income Received<\/span> <strong>([^<]*)<\/strong>/) || [])[1];
  test('F-39 over-spend: income 1,000, paid 1,200.60 → "120.1%" (120.06) and "Over by ₹200.60"', () => {
    const h = dash({ income: [{ amount: '1000', status: 'Paid' }], variable: [{ amount: '1200.60', status: 'Paid' }] });
    assert.equal(used(h), '120.1%');
    assert.match(h, /Over by ₹200\.60/);
  });
  test('F-10 exact tie 1,200.50 ÷ 1,000 = 120.05% → "120.1%" (half away from zero, decision A-1)', () => {
    const h = dash({ income: [{ amount: '1000', status: 'Paid' }], variable: [{ amount: '1200.50', status: 'Paid' }] });
    assert.equal(used(h), '120.1%');
    assert.match(h, /Over by ₹200\.50/);
  });
  test('F-10 a ₹0.01 withdrawal against ₹1,000 income shows "0.0%", not "-0.0%"', () => {
    const h = dash({ income: [{ amount: '1000', status: 'Paid' }], savings: [{ amount: '0.01', status: 'Withdrawn' }] });
    assert.equal(used(h), '0.0%');   // (0 − 0.01) ÷ 1,000 = −0.001%
  });
  test('F-10 negative usage uses the app\'s "−" sign like every other negative figure', () => {
    const h = dash({ income: [{ amount: '100', status: 'Paid' }], savings: [{ amount: '500', status: 'Withdrawn' }] });
    assert.equal(used(h), '−500.0%');       // (expPaid 0 + netSaved −500) ÷ 100 = −500%
  });
});

// ── DEFECT-02: 1-dp percentage ties ─────────────────────────────────────────
describe('F-31 savings rate display — exact decimal rounding', () => {
  // income ₹4,000, saved ₹s → rate = s/40 % exactly. s ≡ 2 (mod 4) gives an exact .x5 tie.
  // what the app displays: pctText of the exact ratio kept with the totals (decision A-1)
  const shown = s => app.pctText(totals({ income: [{ amount: '4000', status: 'Paid' }], savings: [{ amount: String(s), status: 'Saved' }] }).q.savingsRate);
  test('non-tie values (s mod 4 ≠ 2, s = 1..1999) match exact rounding', () => {
    for (let s = 1; s < 2000; s++) if (s % 4 !== 2) assert.equal(shown(s), pctExact(BigInt(s) * 100n, 400000n), `saved ${s}`);
  });
  test('exact ties round half away from zero (₹6 of ₹4,000 = 0.15% → "0.2%"; ₹46 → 1.15% → "1.2%") — decision A-1', () => {
    const bad = [];
    for (let s = 2; s < 2000; s += 4) if (shown(s) !== pctExact(BigInt(s) * 100n, 400000n)) bad.push(s);
    assert.deepEqual(bad, []);
  });
});

// ── DEFECT-01: magnitude limit of paise exactness ───────────────────────────
describe('F-28 large totals', () => {
  const rows = n => Array.from({ length: n }, () => ({ amount: '999999999999.99', status: 'Paid' }));   // each ≤ MAX_AMOUNT
  test('70 entries at ₹9,99,99,99,99,999.99 sum exactly (₹6,99,99,99,99,99,999.30)', () => {
    const p = 70n * P('999999999999.99');
    assert.equal(app.fmt(totals({ income: rows(70) }).incomePaid), inr(p));
  });
  test('71 valid entries (₹70.99 trillion) still sum to the paisa', { todo: 'DEFECT-01' }, () => {
    const p = 71n * P('999999999999.99');   // 7,099,999,999,999,929 paise
    const t = totals({ income: rows(71) });
    assert.equal(app.fmt(t.incomePaid), inr(p));
    assert.equal(app.fmt(t.net), inr(p));
  });
  test('a hand-edited single amount of ₹70,368,744,177,664.01 (< 2^53 paise) is kept to the paisa', { todo: 'DEFECT-01' }, () => {
    assert.equal(app.fmt(totals({ income: [{ amount: '70368744177664.01', status: 'Paid' }] }).incomePaid), inr(P('70368744177664.01')));
  });
});

// ── F-13 month comparison ───────────────────────────────────────────────────
describe('F-13 / F-36 comparison with the previous month (Jan 2027 vs Dec 2026)', () => {
  const cmp = (cur, prev) => {
    app.__set('currentFileId', 'f'); app.__set('currentMonth', { month: 0, year: 2027 });
    app.__set('prevMonth', { label: 'December 2026', totals: totals(prev) });
    return stripSvg(app.comparisonHtml(totals(cur)));
  };
  const h = cmp(
    { income: [{ amount: '55000.10', status: 'Paid' }], variable: [{ amount: '1000.01', status: 'Paid' }], fixed: [{ amount: '500', status: 'Paid' }],
      savings: [{ amount: '1500', status: 'Withdrawn' }] },
    { income: [{ amount: '50000', status: 'Paid' }], variable: [{ amount: '1000', status: 'Paid' }], savings: [{ amount: '1000', status: 'Saved' }] });
  test('header shows Dec / Jan', () => { assert.match(h, /<th class="num">Dec<\/th>/); assert.match(h, /<th class="num">Jan /); });
  test('income +5,000.10 = 10.0002% → "(10%)", shown as good', () =>
    assert.match(h, /--paid\)">₹5,000\.10 \(10%\)/));
  test('variable +0.01 on 1,000 → "(0.0%)", expense up shown as bad', () =>
    assert.match(h, /--delayed\)">₹0\.01 \(0\.0%\)/));
  test('fixed from ₹0 → +₹500 with no % (division by zero guarded)', () =>
    assert.match(h, /--delayed\)">₹500\.00<\/span>/));
  // net savings 1,000 → −1,500: diff −2,500 = 250% of 1,000, down is bad
  test('net savings 1,000 → −1,500: ₹2,500 (250%) down, bad', () =>
    assert.match(h, /--delayed\)">₹2,500\.00 \(250%\)/));
  // net balance prev 50,000 − 1,000 − 1,000 = 48,000; cur 55,000.10 − 1,500.01 + 1,500 = 55,000.09 → +7,000.09 = 14.58% → "(15%)"
  test('net balance 48,000 → 55,000.09: ₹7,000.09 (15%) up, good', () =>
    assert.match(h, /--paid\)">₹7,000\.09 \(15%\)/));
  test('negative previous base: Net Balance −1,000 → +500 is +₹1,500 (150%), good', () => {
    const h2 = cmp({ income: [{ amount: '500', status: 'Paid' }] }, { variable: [{ amount: '1000', status: 'Paid' }] });
    assert.match(h2, /--paid\)">₹1,500\.00 \(150%\)/);
  });
  test('F-36 previous file for January 2027 is December-2026 (year rolls back)', async () => {
    const queries = [];
    const a2 = loadApp();
    a2.__set('currentMonth', { month: 0, year: 2027 });
    a2.driveList = async q => { queries.push(q); return []; };
    assert.equal(await a2.loadPreviousMonth(a2.__get('loadSeq')), null);
    assert.match(queries[0], /name='December-2026_Salary_Tracker\.json'/);
  });
});

// ── F-24/F-25 due dates and alerts ──────────────────────────────────────────
describe('F-24 / F-25 due dates, month and leap-year boundaries', () => {
  const at = (month, year) => app.__set('currentMonth', { month, year });
  const ymd = d => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  test('leap year Feb 2028: "29" and "31st" → 29 Feb; 29/02/2028 valid', () => {
    at(1, 2028);
    assert.equal(ymd(app.parseDueDate('29')), '2028-2-29');
    assert.equal(ymd(app.parseDueDate('31st')), '2028-2-29');
    assert.equal(ymd(app.parseDueDate('29/02/2028')), '2028-2-29');
    assert.equal(ymd(app.parseDueDate('2028-02-29')), '2028-2-29');
  });
  test('non-leap Feb 2027: "29" → 28 Feb; 2027-02-29 and 29/02/2027 → none', () => {
    at(1, 2027);
    assert.equal(ymd(app.parseDueDate('29')), '2027-2-28');
    assert.equal(app.parseDueDate('2027-02-29'), null);
    assert.equal(app.parseDueDate('29/02/2027'), null);
    assert.equal(app.parseDueDate('0'), null);
    assert.equal(app.parseDueDate('32'), null);
  });
  test('Dec → Jan: alerts across the year boundary, ≤ 3 days kept, sorted, Paid (any case) skipped', () => {
    at(11, 2026);
    const today = new Date(2026, 11, 30);
    const d = {
      fixed: [
        { source: 'Rent', amount: '₹1,234.50', status: 'PENDING', dateToPay: '2027-01-02' },   // +3
        { source: 'Late', amount: '10', status: '', dateToPay: '2027-01-03' },                // +4 → dropped
        { source: 'Done', amount: '5', status: ' paid ', dateToPay: '2027-01-01' },           // Paid → skipped
      ],
      semifixed: [{ source: 'Phone', amount: '499', status: 'Delayed', dateToPay: '1' }],     // 1 Dec 2026 → −29
      lending: [
        { personName: 'A', type: 'borrowed', amount: '1000', returned: '250.50', status: 'Partially Paid', dueDate: '31' },   // +1, 749.50
        { personName: 'B', type: 'Lent', amount: '1000', returned: '1000', status: 'Pending', dueDate: '30' },              // settled → skipped
      ],
    };
    assert.deepEqual(plain(app.computeDueAlerts(d, today).map(a => [a.name, a.what, a.amount, a.days])),
      [['Phone', 'Bills & Utilities', 499, -29], ['A', 'To pay back', 749.5, 1], ['Rent', 'Fixed', 1234.5, 3]]);
  });
  test('day count is whole calendar days even across a DST change (US 14 Mar 2027)', () => {
    at(2, 2027);
    const a = app.computeDueAlerts({ fixed: [{ source: 'X', amount: '1', status: 'Pending', dateToPay: '2027-03-15' }] }, new Date(2027, 2, 13, 23, 59));
    assert.equal(a[0].days, 2);
  });
});

// ── F-21 EMI guideline boundary ──────────────────────────────────────────────
describe('F-21 EMI burden flag at exactly 40%', () => {
  const html = (emi, inc) => stripSvg(app.loansHtml(totals({ income: [{ amount: inc, status: 'Pending' }], fixed: [{ amount: emi, loanNumber: 'L' }] })));
  // decision A-2 (owner, 2026-12-28): exactly 40 % is "Within"; only more than 40 % is "Above"
  test('400 / 1,000 = exactly 40% → "40.0%" Within (A-2)', () => assert.match(html('400', '1000'), /40\.0%<\/strong>[\s\S]*Within the 40%/));
  test('400.01 / 1,000 = 40.001% → "40.0%" shown but Above (flag uses the exact value)', () =>
    assert.match(html('400.01', '1000'), /40\.0%<\/strong>[\s\S]*Above the 40%/));
  test('399.99 / 1,000 = 39.999% → "40.0%" shown and Within', () =>
    assert.match(html('399.99', '1000'), /40\.0%<\/strong>[\s\S]*Within the 40%/));
  test('exactly 40% of a large income (₹2,50,00,000.10 × 0.4 = ₹1,00,00,000.04) is Within; one paisa more is Above', () => {
    assert.match(html('10000000.04', '25000000.10'), /Within the 40%/);
    assert.match(html('10000000.05', '25000000.10'), /Above the 40%/);
  });
});

// ── F-22 average interest ───────────────────────────────────────────────────
describe('F-22 weighted average interest', () => {
  test('(9 × 1,00,000 + 8.5 × 50,000) ÷ 1,50,000 = 8.8333…', () => {
    const t = totals({ fixed: [
      { amount: '1000', loanNumber: 'L', pendingAmount: '1,00,000', interestRate: '9% p.a.' },
      { amount: '500', loanNumber: 'M', pendingAmount: '50000', interestRate: '8.5 %' },
    ] });
    close(t.loanRate, (9 * 100000 + 8.5 * 50000) / 150000, 'loanRate');
  });
  test('a rate written with a prefix ("@ 9%", "p.a. 9%") is not silently dropped from the average', () => {
    const t = totals({ fixed: [
      { amount: '1000', loanNumber: 'L', pendingAmount: '100000', interestRate: '@ 9%' },
      { amount: '500', loanNumber: 'M', pendingAmount: '50000', interestRate: '8.5%' },
    ] });
    close(t.loanRate, (9 * 100000 + 8.5 * 50000) / 150000, 'loanRate');
  });
});

// ── F-37 category share % and Other ─────────────────────────────────────────
describe('F-37 category chart shares', () => {
  // 10 categories C0..C9 = 100, 200, … 1,000 (total 5,500). Top 7 + "Other (3)" = 100+200+300 = 600.
  const t = totals({ variable: Array.from({ length: 10 }, (_, i) => ({ amount: String(100 * (i + 1)), status: 'Paid', category: 'C' + i })) });
  const h = stripSvg(app.categoryChartHtml(t));
  test('header total ₹5,500.00', () => assert.match(h, /paid expenses, ₹5,500\.00/));
  test('shares: 1,000 → 18% (18.18), 400 → 7.3% (7.27), Other 600 → 11% (10.9)', () => {
    assert.match(h, /₹1,000\.00<span class="cat-pct">18%/);
    assert.match(h, /₹400\.00<span class="cat-pct">7\.3%/);
    assert.match(h, /Other \(3\)[\s\S]*?₹600\.00<span class="cat-pct">11%/);
  });
  test('bar width scaled to the largest: 600 / 1,000 → 60%', () => assert.match(h, /Other \(3\)[\s\S]*?width:60%/));
  test('no paid expenses → no chart (no ÷ 0)', () => assert.equal(app.categoryChartHtml(totals({})), ''));
});

// ── F-26 next month staged total and F-36 next-month label ──────────────────
describe('F-26 / F-36 next month', () => {
  test('staged total 1,234.50 + 0.005 → ₹1,234.51; excluded from Net Balance; December → "January"', () => {
    app.__set('currentMonth', { month: 11, year: 2026 }); app.__set('currentFileId', 'f');
    app.__set('data', { nextmonth: [{ amount: '₹1,234.50', status: 'Staged' }, { amount: '0.005', status: 'staged ' }, { amount: '50', status: 'Migrated' }] });
    const el = { innerHTML: '' }; app.renderDashboard(el);
    const h = stripSvg(el.innerHTML);
    assert.match(h, /Total Amount<\/div><div class="mini-value[^"]*">₹1,234\.51/);
    assert.match(h, /2 Staged entries go to January 2027 automatically when you save this month/);   // Dec 2026 → Jan 2027
    assert.equal(totals(app.__get('data')).net, 0);
  });
  test('carry-over: staged rows go to their target section as Pending, amount verbatim', async () => {
    const a2 = loadApp();
    a2.__set('hasChanges', true); a2.__set('data', {});
    await a2.migrateFromPreviousMonth({ id: 'p', name: 'n', label: 'December 2026', data: { nextmonth: [
      { _id: 's1', status: 'STAGED', targetSection: 'Fixed', amount: '₹1,000' },
      { _id: 's2', status: 'Staged', targetSection: 'Semi Fixed', amount: '250.50' }] } });
    const d = plain(a2.__get('data'));
    assert.deepEqual(d.fixed.map(r => [r.amount, r.status]), [['₹1,000', 'Pending']]);
    assert.deepEqual(d.semifixed.map(r => [r.amount, r.status]), [['250.50', 'Pending']]);
  });
  test('carry-over target section matches case-insensitively like status does ("fixed" → Fixed)', async () => {
    const a2 = loadApp();
    a2.__set('hasChanges', true); a2.__set('data', {});
    await a2.migrateFromPreviousMonth({ id: 'p', name: 'n', label: 'December 2026', data: { nextmonth: [
      { _id: 's1', status: 'Staged', targetSection: 'fixed', amount: '1000' }] } });
    assert.equal((a2.__get('data').fixed || []).length, 1);
  });
});

// ── F-32 / F-33 input validation and normalisation ──────────────────────────
describe('F-32 / F-33 amount validation and stored form', () => {
  app.__set('SCHEMAS', app.__get('CANONICAL_SCHEMAS'));
  const v = (val, key = 'income', row = {}, field = 'amount') => app.validateEdit(key, row, field, val);
  test('accepted: ₹1,234.50, 12,34,567.89, 999999999999.99 (just under the ₹1,00,000 crore cap), 1000000000000', () => {
    for (const s of ['₹1,234.50', '12,34,567.89', '999999999999.99', '1000000000000', '0.01', '']) assert.equal(v(s), '', s);
  });
  test('rejected: −5 / -5 / 12abc / 1e3 / 1,5 / 0.004 / 1000000000000.01', () => {
    assert.equal(v('−5'), 'Please enter a valid number');
    assert.match(v('-5'), /can't be negative/);
    for (const s of ['12abc', '1e3', '1,5', 'Infinity']) assert.equal(v(s), 'Please enter a valid number', s);
    assert.match(v('0.004'), /less than ₹0\.01/);
    assert.match(v('1000000000000.01'), /too large/);
  });
  test('lending: returned 100.01 > amount 100 rejected; returned = amount accepted', () => {
    assert.match(v('100.01', 'lending', { amount: '100' }, 'returned'), /can't be more than Amount/);
    assert.equal(v('100', 'lending', { amount: '100' }, 'returned'), '');
  });
  test('validation judges amounts after rounding to paise, like storage does', () => {
    // "100.004" is stored as 100.00 = Amount, yet is rejected with "Returned (₹100.00) can't be more than Amount (₹100.00)"
    assert.equal(v('100.004', 'lending', { amount: '100' }, 'returned'), '');
    // "1000000000000.004" is stored as exactly the ₹1,00,000 crore cap, yet is rejected as too large
    assert.equal(v('1000000000000.004'), '');
  });
  test('F-33 stored text: "1,250.555" → "1250.56", "₹ 0.005" → "0.01", "999999999999.99" kept', () => {
    assert.equal(app.normalizeValue('income', 'amount', '1,250.555'), '1250.56');
    assert.equal(app.normalizeValue('income', 'amount', '₹ 0.005'), '0.01');
    assert.equal(app.normalizeValue('income', 'amount', '999999999999.99'), '999999999999.99');
    assert.equal(app.normalizeValue('income', 'source', '1,250.555'), '1,250.555');   // text fields untouched
  });
});

// ── F-34 persisted lending balance, F-38 sno ────────────────────────────────
describe('F-34 / F-38 derived stored fields', () => {
  test('F-34 loaded lending rows get balance = amount − returned (10,000 − 2,500.50 = "7499.5")', () => {
    app.loadDataFromObject({ lending: [{ _id: 'l1', amount: '10,000', returned: '2,500.50', balance: 'stale' }, { _id: 'l2', amount: '', returned: '' }] });
    assert.deepEqual(plain(app.__get('data').lending.map(r => r.balance)), ['7499.5', '0']);
  });
  test('F-38 saved sno follows display order (4, 9 → 1, 2); rows without sno untouched', () => {
    app.__set('data', { income: [{ sno: 4, amount: '1' }, { amount: '3' }, { sno: 9, amount: '2' }] });
    const p = plain(app.buildPayload());
    assert.deepEqual(p.income.map(r => r.sno), [1, undefined, 3]);
  });
});

// ── F-30 / F-35 Excel export values (XLSX stubbed; no file written) ─────────
describe('F-30 / F-35 Excel export values', () => {
  const col = ref => [...ref.match(/^[A-Z]+/)[0]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const name = c => { let s = ''; c++; while (c) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  const books = [];
  app.XLSX = {
    utils: {
      book_new: () => ({ sheets: [] }),
      aoa_to_sheet: aoa => { const ws = {}; aoa.forEach((row, r) => row.forEach((v, c) => { ws[name(c) + (r + 1)] = { t: typeof v === 'number' ? 'n' : 's', v }; })); return ws; },
      decode_cell: ref => ({ c: col(ref) }),
      book_append_sheet: (wb, ws, n) => wb.sheets.push([n, ws]),
    },
    writeFile: (wb, file) => books.push({ wb, file }),
  };
  app.__set('SCHEMAS', app.__get('CANONICAL_SCHEMAS'));
  app.__set('currentMonth', { month: 0, year: 2027 });
  app.__set('data', plain(MONTH));
  app.__toasts.length = 0;
  app.exportExcel();
  const out = books[0];
  const sheet = n => out.wb.sheets.find(([s]) => s === n)[1];
  const cell = (ws, ref) => ws[ref] && ws[ref].v;
  test('no export error, file name January-2027', () => {
    assert.ok(!app.__toasts.some(t => t.type === 'error'), JSON.stringify(app.__toasts));
    assert.equal(out.file, 'January-2027_Salary_Tracker.xlsx');
  });
  test('Dashboard sheet equals the hand-computed month', () => {
    const d = sheet('Dashboard');
    assert.equal(cell(d, 'B3'), R(X.incomePaid)); assert.equal(cell(d, 'E3'), R(X.incomePending)); assert.equal(cell(d, 'H3'), R(X.incomeDelayed));
    assert.equal(cell(d, 'B5'), R(X.expPaid)); assert.equal(cell(d, 'E5'), R(X.saved)); assert.equal(cell(d, 'H5'), R(X.net));
    assert.equal(cell(d, 'B6'), R(X.withdrawn)); assert.equal(cell(d, 'E6'), R(X.netSaved)); assert.equal(cell(d, 'H6'), R(X.projected));
    assert.equal(cell(d, 'K6'), pctExact(X.netSaved, X.incomePaid));
    assert.equal(cell(d, 'B13'), R(X.expPaid)); assert.equal(cell(d, 'C13'), R(X.expPending)); assert.equal(cell(d, 'D13'), R(X.expDelayed));
    assert.equal(cell(d, 'C16'), 18000); assert.equal(cell(d, 'G16'), 7499.5); assert.equal(cell(d, 'I16'), 7000);
    assert.equal(cell(d, 'C18'), 15000); assert.equal(cell(d, 'G18'), pctExact(P('15000'), X.incomeExpected));
    assert.equal(d.B3.z, '"₹"#,##0.00;-"₹"#,##0.00');
  });
  test('Income sheet: sno 1..9, amounts rounded to paise, blank stays blank, sno not ₹-formatted', () => {
    const s = sheet('Income');
    const amountCol = name(app.__get('CANONICAL_SCHEMAS').income.findIndex(c => c.key === 'amount'));
    assert.deepEqual([3, 4, 5, 6, 7, 8].map(r => cell(s, 'A' + r)), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual([3, 4, 5, 6, 7, 8].map(r => cell(s, amountCol + r)), [1234.5, 1234.5, 50000, 0.01, 0, '']);
    assert.equal(s.A3.z, undefined);
    assert.equal(s[amountCol + '3'].z, '"₹"#,##0.00;-"₹"#,##0.00');
  });
  test('Lending sheet balance column = amount − returned', () => {
    const s = sheet('Lending & Borrowing');
    const bc = name(app.__get('CANONICAL_SCHEMAS').lending.findIndex(c => c.key === 'balance'));
    assert.deepEqual([3, 4, 5, 6, 7].map(r => cell(s, bc + r)), [7499.5, 0, 3000, 7000, 1000]);
  });
});
