// Financial formula tests. Expected values come from hand-computed vectors or from the
// independent BigInt reference model (tests/support/reference-model.mjs) — never from
// the code under test. Formula IDs refer to docs/engineering/FINANCIAL_FORMULA_REGISTER.md.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';
import { referenceTotals, paise, rupees } from '../support/reference-model.mjs';

const app = loadApp();
// JSON round-trip: values created inside the vm sandbox have foreign prototypes
const plain = v => JSON.parse(JSON.stringify(v));
const totals = d => plain(app.computeTotals(d));

// Synthetic month with hand-computed expectations (see comments)
const MONTH = {
  income: [
    { amount: '50,000.50', status: 'Paid' },
    { amount: '₹1,000', status: 'paid ' },      // case/space-insensitive
    { amount: '2500', status: 'Pending' },
    { amount: '700.25', status: 'Delayed' },
    { amount: '999', status: '' },              // no status → counted nowhere
  ],
  savings: [
    { amount: '5000', status: 'Saved', targetAmount: '10000' },
    { amount: '1200.40', status: 'Withdrawn', targetAmount: '' },
    { amount: '800', status: 'Pending', targetAmount: '2000' },
  ],
  fixed: [
    { amount: '15000', status: 'Paid', loanNumber: 'HL-1', totalLoanAmount: '1000000', pendingAmount: '750000', interestRate: '8.5%', category: 'Loan' },
    { amount: '2000', status: 'Pending', loanNumber: '', totalLoanAmount: '', pendingAmount: '', category: 'Insurance' },
  ],
  semifixed: [
    { amount: '12000', status: 'Paid', category: 'Housing' },
    { amount: '499.99', status: 'Delayed', category: 'Phone' },
  ],
  variable: [
    { amount: '0.10', status: 'Paid', category: 'food', subcategory: 'Tea' },
    { amount: '0.20', status: 'Paid', category: 'Food ', subcategory: 'tea' },
    { amount: '3000', status: 'Paid', category: '' },
  ],
  unexpected: [{ amount: '1500', status: 'Pending', category: 'Medical' }],
  lending: [
    { type: 'Lent', amount: '10000', returned: '2500', status: 'Partially Paid' },
    { type: 'Lent', amount: '4000', returned: '4000', status: '' },            // nothing left → settled
    { type: 'Borrowed', amount: '6000', returned: '1000', status: 'Delayed' },
    { type: 'Borrowed', amount: '3000', returned: '0', status: 'Fully Paid' },  // marked settled
  ],
  nextmonth: [{ amount: '99999', status: 'Staged' }],                          // excluded from totals
};

describe('F-01..F-12 dashboard totals — hand-computed vector', () => {
  const t = totals(MONTH);
  test('F-01 Income Received = Σ Paid income', () => assert.equal(t.incomePaid, 51000.50));
  test('F-02/F-03 Pending and Delayed income', () => { assert.equal(t.incomePending, 2500); assert.equal(t.incomeDelayed, 700.25); });
  test('F-04 Expected income = Paid + Pending + Delayed', () => assert.equal(t.incomeExpected, 54200.75));
  test('F-05 Expenses paid per category and total', () => {
    assert.equal(t.cat.fixed.paid, 15000); assert.equal(t.cat.semifixed.paid, 12000);
    assert.equal(t.cat.variable.paid, 3000.30); assert.equal(t.cat.unexpected.paid, 0);
    assert.equal(t.expPaid, 30000.30);
  });
  test('F-06 Expenses pending / delayed', () => { assert.equal(t.expPending, 3500); assert.equal(t.expDelayed, 499.99); });
  test('F-07 Net savings = Saved − Withdrawn', () => assert.equal(t.netSaved, 3799.60));
  test('F-08 Net balance = Received − Paid expenses − Net saved', () => assert.equal(t.net, 17200.60));   // 51000.50 − 30000.30 − 3799.60
  test('F-09 Projected = Expected − all expenses − (Net saved + Pending savings)', () =>
    // 54200.75 − (30000.30 + 3500 + 499.99) − (3799.60 + 800) = 15600.86
    assert.equal(t.projected, 15600.86));
  test('F-10 Spent + Saved vs income %', () => assert.ok(Math.abs(t.usedPct - (33799.90 / 51000.50 * 100)) < 1e-9));
  test('F-11 Savings target progress uses net savings over Σ targets', () => {
    assert.equal(t.savingsTarget, 12000); assert.ok(Math.abs(t.savingsPct - 3799.60 / 12000 * 100) < 1e-9);
  });
  test('F-31 Savings rate = Net savings ÷ Income received', () => {
    // 3799.60 / 51000.50 = 7.4500...% → shown as 7.5%
    assert.ok(Math.abs(t.savingsRate - 3799.60 / 51000.50 * 100) < 1e-9);
  });
  test('F-14..F-17 Lending totals', () => {
    assert.equal(t.lent, 14000); assert.equal(t.borrowed, 9000);
    assert.equal(t.toReceive, 7500); assert.equal(t.toPay, 5000);
    assert.equal(t.lendOpen, 2); assert.equal(t.lendSettled, 2);
  });
  test('F-18..F-22 Loans', () => {
    assert.equal(t.loanCount, 1); assert.equal(t.emi, 15000); assert.equal(t.loanRemaining, 750000);
    assert.equal(t.loanRepaidPct, 25); assert.equal(t.loanRate, 8.5);
    assert.ok(Math.abs(t.emiPct - 15000 / 54200.75 * 100) < 1e-9);
  });
  test('F-23 Spending by category: case-insensitive merge, blank → Uncategorized, largest first', () => {
    assert.deepEqual(t.categories.map(c => [c.name, c.amount]), [['Loan', 15000], ['Housing', 12000], ['Uncategorized', 3000], ['food', 0.3]]);
    assert.deepEqual(t.categories[3].subs.map(s => [s.name, s.amount]), [['Tea', 0.3]]);
  });
  test('Next Month rows never enter totals', () => {
    const without = totals({ ...MONTH, nextmonth: [] });
    assert.deepEqual(JSON.parse(JSON.stringify(without)), JSON.parse(JSON.stringify(t)));
  });
});

describe('Edge cases', () => {
  test('empty month: everything zero, percentages null', () => {
    const t = totals({});
    for (const k of ['incomePaid', 'expPaid', 'netSaved', 'net', 'projected', 'lent', 'toPay', 'emi']) assert.equal(t[k], 0, k);
    assert.equal(t.usedPct, null); assert.equal(t.savingsPct, null); assert.equal(t.emiPct, null);
    assert.equal(t.loanRepaidPct, null); assert.equal(t.loanRate, null);
  });
  test('F-31 savings rate: null without income, negative after net withdrawals', () => {
    assert.equal(totals({ savings: [{ amount: '500', status: 'Saved' }] }).savingsRate, null);
    const t = totals({ income: [{ amount: '1000', status: 'Paid' }],
                       savings: [{ amount: '100', status: 'Saved' }, { amount: '350', status: 'Withdrawn' }] });
    assert.equal(t.savingsRate, -25);
  });
  test('float drift: 1000 × ₹0.10 is exactly ₹100', () => {
    assert.equal(totals({ income: Array.from({ length: 1000 }, () => ({ amount: '0.10', status: 'Paid' })) }).incomePaid, 100);
  });
  test('0.1 + 0.2 expenses = 0.30 exactly', () => {
    assert.equal(totals({ variable: [{ amount: '0.1', status: 'Paid' }, { amount: '0.2', status: 'Paid' }] }).expPaid, 0.3);
  });
  test('large values stay exact (₹9,99,99,99,99,999.99 × 9)', () => {
    const t = totals({ income: Array.from({ length: 9 }, () => ({ amount: '999999999999.99', status: 'Paid' })) });
    assert.equal(t.incomePaid, 8999999999999.91);
  });
  test('missing / null / garbage amounts count as zero', () => {
    const t = totals({ income: [{ status: 'Paid' }, { amount: null, status: 'Paid' }, { amount: 'abc', status: 'Paid' }, { amount: '5', status: 'Paid' }] });
    assert.equal(t.incomePaid, 5);
  });
  test('division by zero guarded: loan with zero total, savings target zero', () => {
    const t = totals({ fixed: [{ loanNumber: 'L', amount: '100', totalLoanAmount: '0', status: 'Paid' }], savings: [{ amount: '5', status: 'Saved', targetAmount: '0' }] });
    assert.equal(t.loanRepaidPct, null); assert.equal(t.savingsPct, null); assert.equal(t.loanCount, 1);
  });
  test('withdrawals larger than savings give negative net savings and raise net balance', () => {
    const t = totals({ income: [{ amount: '100', status: 'Paid' }], savings: [{ amount: '50', status: 'Withdrawn' }] });
    assert.equal(t.netSaved, -50); assert.equal(t.net, 150);
  });
  test('lending: over-returned balance never makes To Receive negative', () => {
    const t = totals({ lending: [{ type: 'Lent', amount: '100', returned: '150', status: 'Partially Paid' }] });
    assert.equal(t.toReceive, 0); assert.equal(t.lendOpen, 0);
  });
});

describe('Exactness of paise conversion (audit F5)', () => {
  test('decimal strings are rounded on their written digits, not via binary floats', () => {
    for (const [v, p] of [['1.0049999999', 100], ['1.005', 101], ['76676795.195', 7667679520], ['41175982038714.88', 4117598203871488],
                          ['-1.005', -101], ['0.005', 1], ['-0.004', 0], ['₹1,00,000.505', 10000051], ['5.', 500], ['.5', 50]])
      assert.equal(app.toPaise(v), p, v);
  });
  test('numbers use their shortest decimal form', () => {
    assert.equal(app.toPaise(0.1 + 0.2), 30); assert.equal(app.toPaise(1.005), 101); assert.equal(app.toPaise(-0), 0);
    assert.equal(app.toPaise(1e21), 1e23); assert.equal(app.toPaise(NaN), 0);
  });
  test('normalised large amount keeps its paise', () => {
    assert.equal(app.normalizeValue('income', 'amount', '999999999999.99'), '999999999999.99');
  });
});

describe('Rounding & parsing helpers', () => {
  test('round2 rounds half away from zero, symmetrically', () => {
    assert.equal(app.round2(1.005), 1.01); assert.equal(app.round2(-1.005), -1.01);
    assert.equal(app.round2(0.125), 0.13); assert.equal(app.round2(-0.125), -0.13);
    assert.equal(app.round2(2.675), 2.68); assert.equal(app.round2(0), 0);
  });
  test('toNum reads hand-edited amounts', () => {
    assert.equal(app.toNum('₹1,250'), 1250); assert.equal(app.toNum(' 300 '), 300);
    assert.equal(app.toNum('1,00,000.50'), 100000.5); assert.equal(app.toNum(''), 0); assert.equal(app.toNum(undefined), 0);
    assert.equal(app.toNum(Infinity), 0); assert.equal(app.toNum(NaN), 0);
  });
  test('fmt: Indian grouping, two decimals, no "−₹0.00"', () => {
    assert.equal(app.fmt(1234567.891), '₹12,34,567.89'); assert.equal(app.fmt(-0.004), '₹0.00');
    assert.equal(app.fmt(-1500), '−₹1,500.00'); assert.equal(app.fmt('abc'), '₹0.00');
  });
  test('isMoneyText accepts real amounts and rejects what parseFloat would mangle', () => {
    for (const ok of ['1250', '1,250', '₹ 1,250.50', '0.5', '.5', '5.', '-10', '1,00,000', '12,34,567', '1,234,567.89'])
      assert.ok(app.isMoneyText(ok), ok);
    for (const bad of ['12abc', '0x10', '1e3', 'Infinity', 'NaN', '', '1.2.3', '--1', 'abc', '1,2,3', '1,,2', '5,', ',5', '1,5', '.', '-'])
      assert.ok(!app.isMoneyText(bad), bad);
  });
  test('lendBalance = amount − returned, exact', () => {
    assert.equal(app.lendBalance({ amount: '1000.10', returned: '0.20' }), 999.9);
    assert.equal(app.lendBalance({ amount: '0.3', returned: '0.1' }), 0.2);
  });
});

describe('Property-based: implementation agrees with the independent reference model', () => {
  // milli-rupee strings exercise the third-decimal rounding; bigint keeps them exact
  const milli = (min, max) => fc.bigInt({ min: BigInt(min), max: BigInt(max) }).map(m =>
    (m < 0n ? '-' : '') + (m < 0n ? -m : m) / 1000n + '.' + String((m < 0n ? -m : m) % 1000n).padStart(3, '0'));
  const amount = fc.oneof(
    fc.integer({ min: 0, max: 10_000_000_00 }).map(p => (p / 100).toFixed(2)),
    milli(0, 1e13),                     // up to ₹1,000 crore, 3 decimals
    milli(-1e9, 1e9),                   // negatives (hand-edited files)
    fc.integer({ min: 0, max: 1_000_000 }).map(String),
    fc.integer({ min: 0, max: 99_999_999 }).map(p => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })),
    fc.constantFrom('', '0', '0.01', '0.10', '0.20', '999999999.99'),
  );
  const status = fc.constantFrom('Paid', 'Pending', 'Delayed', 'paid', ' Paid ', 'Saved', 'Withdrawn', '', 'Other');
  const cat = fc.constantFrom('', 'Food', 'food', 'Fuel', 'Rent', 'Medical');
  const row = fc.record({ amount, status, category: cat });
  const lendRow = fc.record({ type: fc.constantFrom('Lent', 'Borrowed', 'lent'), amount, returned: amount,
                              status: fc.constantFrom('Fully Paid', 'Partially Paid', 'Delayed', '') });
  const loanRow = fc.record({ amount, status, category: cat, loanNumber: fc.constantFrom('', 'L1'),
                              totalLoanAmount: amount, pendingAmount: amount, interestRate: fc.constantFrom('', '8.5%', '10') });
  const month = fc.record({
    income: fc.array(row, { maxLength: 8 }), savings: fc.array(fc.record({ amount, status, targetAmount: amount }), { maxLength: 6 }),
    fixed: fc.array(loanRow, { maxLength: 6 }), semifixed: fc.array(loanRow, { maxLength: 6 }),
    variable: fc.array(row, { maxLength: 12 }), unexpected: fc.array(row, { maxLength: 6 }),
    lending: fc.array(lendRow, { maxLength: 6 }), nextmonth: fc.array(row, { maxLength: 3 }),
  });
  const FIELDS = ['incomePaid', 'incomePending', 'incomeDelayed', 'incomeExpected', 'saved', 'withdrawn', 'savingsPending',
                  'netSaved', 'expPaid', 'expPending', 'expDelayed', 'net', 'projected', 'lent', 'borrowed',
                  'toReceive', 'toPay', 'loanCount', 'emi', 'loanRemaining'];

  test('every dashboard total matches the reference (1,000 random months)', () => {
    fc.assert(fc.property(month, d => {
      const got = totals(d), want = referenceTotals(d);
      for (const f of FIELDS) assert.equal(got[f], want[f], f);
      for (const k of ['fixed', 'semifixed', 'variable', 'unexpected'])
        assert.deepEqual({ ...got.cat[k] }, want.cat[k], k);
      const cats = Object.fromEntries(got.categories.map(c => [c.name.toLowerCase(), c.amount]));
      assert.deepEqual(cats, want.categoryTotalsLower);
    }), { numRuns: 1000 });
  });

  // Non-negative amounts only: that is all the UI can produce. With hand-edited negative
  // amounts the category chart drops net-negative groups (documented OPEN-03).
  const nonNegMonth = month.map(d => Object.fromEntries(Object.entries(d).map(([k, rows]) =>
    [k, rows.map(r => ({ ...r, amount: String(r.amount).replace(/^-/, '') }))])));
  test('identities: net = paid − exp − netSaved; Σcategory = expPaid; breakdown rows sum to totals', () => {
    fc.assert(fc.property(nonNegMonth, d => {
      const t = totals(d);
      assert.equal(paise(t.net), paise(t.incomePaid) - paise(t.expPaid) - paise(t.netSaved));
      assert.equal(t.categories.reduce((s, c) => s + paise(c.amount), 0n), paise(t.expPaid));
      for (const f of ['paid', 'pending', 'delayed'])
        assert.equal(['fixed', 'semifixed', 'variable', 'unexpected'].reduce((s, k) => s + paise(t.cat[k][f]), 0n),
                     paise(t['exp' + f[0].toUpperCase() + f.slice(1)]));
    }), { numRuns: 500 });
  });

  test('metamorphic: row order does not change any total', () => {
    fc.assert(fc.property(month, d => {
      const rev = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, [...v].reverse()]));
      const a = totals(d), b = totals(rev);
      for (const f of FIELDS) assert.equal(a[f], b[f], f);
    }), { numRuns: 300 });
  });

  test('metamorphic: adding a Paid income row of x raises income and net balance by exactly x', () => {
    fc.assert(fc.property(month, fc.integer({ min: 1, max: 1e9 }), (d, p) => {
      const x = (p / 100).toFixed(2);
      const a = totals(d), b = totals({ ...d, income: [...d.income, { amount: x, status: 'Paid' }] });
      assert.equal(paise(b.incomePaid) - paise(a.incomePaid), BigInt(p));
      assert.equal(paise(b.net) - paise(a.net), BigInt(p));
    }), { numRuns: 300 });
  });

  test('round2 agrees with string-based half-away-from-zero rounding', () => {
    fc.assert(fc.property(fc.integer({ min: -1e9, max: 1e9 }), milli => {
      const s = (milli < 0 ? '-' : '') + (Math.abs(milli) / 1000).toFixed(3);
      assert.equal(app.round2(Number(s)), rupees(paise(s)));
    }), { numRuns: 2000 });
  });
});
