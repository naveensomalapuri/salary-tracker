// V2 analytics formulas (docs/engineering/V2_ANALYTICS_SPEC.md). Every expected value below is
// worked out by hand in the comment next to it — never with the app's own functions.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

const row = (amount, status, category = '') => ({ amount, status, category });

describe('V2-01…04 budget vs actual', () => {
  function withBudgets(d, sections = {}, categories = []) {
    const app = loadApp();
    app.__set('data', d);
    app.__set('plan', { _schema: 1, budgets: { sections, categories }, goals: [] });
    return app.budgetRows();
  }
  test('section: spent = Paid only; committed adds Pending + Delayed; remaining and % used', () => {
    // variable: paid 1,000.10 + 2,000.20 = 3,000.30; pending 500; delayed 99.70; cancelled/blank ignored
    const [b] = withBudgets({ variable: [row('1000.10', 'Paid'), row('2000.20', 'paid '), row('500', 'Pending'), row('99.70', 'Delayed'), row('9999', '')] }, { variable: '5000' });
    assert.equal(b.spent, 3000.30);
    assert.equal(b.committed, 3600);            // 3,000.30 + 500 + 99.70
    assert.equal(b.remaining, 1999.70);         // 5,000 − 3,000.30
    assert.equal(b.pct.toFixed(3), '60.006');   // 3,000.30 / 5,000 = 60.006 %
    assert.equal(b.state, 'within');
  });
  test('states: over (spent > limit), near (≥ 80 % spent, or committed > limit), within', () => {
    const st = (paid, pending, limit) => withBudgets({ fixed: [row(paid, 'Paid'), row(pending, 'Pending')] }, { fixed: limit })[0].state;
    assert.equal(st('1000.01', '0', '1000'), 'over');
    assert.equal(st('1000', '0', '1000'), 'near');      // exactly at the limit is not over
    assert.equal(st('800', '0', '1000'), 'near');       // exactly 80 %
    assert.equal(st('799.99', '0', '1000'), 'within');
    assert.equal(st('100', '900.01', '1000'), 'near');  // committed 1,000.01 > limit
    assert.equal(st('100', '900', '1000'), 'within');   // committed exactly at the limit
  });
  test('category budget spans all expense sections, matches case-insensitively, ignores income/savings', () => {
    const [b] = withBudgets({
      fixed: [row('100', 'Paid', 'Food')], variable: [row('250.50', 'Paid', 'food '), row('49.50', 'Pending', 'FOOD')],
      unexpected: [row('10', 'Paid', 'Medical')], income: [row('5000', 'Paid', 'Food')], savings: [row('7', 'Saved', 'Food')],
    }, {}, [{ name: 'Food', limit: '300' }]);
    assert.equal(b.spent, 350.50);              // 100 + 250.50
    assert.equal(b.committed, 400);             // + 49.50
    assert.equal(b.remaining, -50.50);
    assert.equal(b.state, 'over');
  });
  test('empty / zero / invalid limits create no row; exact paise for decimals', () => {
    assert.equal(withBudgets({ variable: [row('5', 'Paid')] }, { variable: '' }).length, 0);
    assert.equal(withBudgets({ variable: [row('5', 'Paid')] }, { variable: '0' }).length, 0);
    const [b] = withBudgets({ variable: [row('0.1', 'Paid'), row('0.2', 'Paid')] }, { variable: '0.3' });
    assert.equal(b.spent, 0.3); assert.equal(b.remaining, 0); assert.equal(b.state, 'near');   // 100 % used, not over
  });
});

describe('V2-05…08 savings goals', () => {
  const app = loadApp();
  const cur = { month: 2, year: 2026 };   // March 2026
  const g = (o) => app.goalStatus({ name: 'x', target: '120000', saved: '30000', ...o }, cur);
  test('remaining, progress, months left (inclusive), needed per month', () => {
    const s = g({ targetDate: '2026-12' });
    assert.equal(s.remaining, 90000);
    assert.equal(s.pct, 25);
    assert.equal(s.monthsLeft, 10);             // Mar..Dec 2026 inclusive
    assert.equal(s.perMonth, 9000);
    assert.equal(s.state, 'no-plan');
  });
  test('needed per month rounds UP to the paisa so the plan always reaches the target', () => {
    const s = g({ target: '100', saved: '0', targetDate: '2026-05' });   // 3 months: 100 / 3 = 33.333… → 33.34
    assert.equal(s.perMonth, 33.34);
    assert.ok(s.perMonth * 3 >= 100);
  });
  test('on track / behind compare the planned monthly amount with what is needed', () => {
    assert.equal(g({ targetDate: '2026-12', monthly: '9000' }).state, 'on-track');
    assert.equal(g({ targetDate: '2026-12', monthly: '8999.99' }).state, 'behind');
    assert.equal(g({ targetDate: '2026-12', monthly: '' }).state, 'no-plan');
  });
  test('target this month = 1 month left; past target month = overdue; saved ≥ target = complete', () => {
    assert.equal(g({ targetDate: '2026-03' }).monthsLeft, 1);
    assert.equal(g({ targetDate: '2026-03' }).perMonth, 90000);
    assert.equal(g({ targetDate: '2026-02' }).state, 'overdue');
    assert.equal(g({ targetDate: '2025-12', saved: '120000' }).state, 'complete');
    assert.equal(g({ saved: '150000' }).remaining, 0);
    assert.equal(g({ saved: '150000' }).pct, 125);
  });
  test('year boundary: Dec 2026 → Jan 2027 is 2 months; negative saved counts as 0', () => {
    assert.equal(app.goalStatus({ name: 'x', target: '10', saved: '0', targetDate: '2027-01' }, { month: 11, year: 2026 }).monthsLeft, 2);
    assert.equal(g({ saved: '-500' }).saved, 0);
  });
});

describe('V2-09 trend month files', () => {
  const app = loadApp();
  test('only exact month-file names are recognised', () => {
    assert.deepEqual({ ...app.monthFileInfo('February-2026_Salary_Tracker.json') }, { month: 1, year: 2026 });
    assert.equal(app.monthFileInfo('Feb-2026_Salary_Tracker.json'), null);
    assert.equal(app.monthFileInfo('February-2026_Salary_Tracker.json.bak'), null);
    assert.equal(app.monthFileInfo('Salary_Tracker_Plan.json'), null);
  });
});

describe('V2-10 insights (fixed rules and thresholds)', () => {
  function insights(cur, prev, budgets = [], past = []) {
    const app = loadApp();
    app.__set('data', cur);
    const t = app.computeTotals(cur);
    const p = prev ? { label: 'February 2026', totals: app.computeTotals(prev), rows: { fixed: prev.fixed || [], semifixed: prev.semifixed || [] } } : null;
    return app.buildInsights(t, p, budgets, past).map(i => i.html.replace(/<[^>]+>/g, ''));
  }
  const inc = a => ({ income: [row(a, 'Paid')] });
  test('expense change needs ≥ 10 % AND ≥ ₹500', () => {
    // 5,000 → 5,600: +600 (12 %) → mentioned
    assert.match(insights({ ...inc('50000'), variable: [row('5600', 'Paid')] }, { ...inc('50000'), variable: [row('5000', 'Paid')] }).join('|'), /up 12\.0% \(₹600\.00\)/);
    // 5,000 → 5,450: +450 (9 %) → not mentioned
    assert.doesNotMatch(insights({ ...inc('50000'), variable: [row('5450', 'Paid')] }, { ...inc('50000'), variable: [row('5000', 'Paid')] }).join('|'), /Paid expenses/);
    // 1,000 → 1,400: +40 % but only ₹400 → not mentioned
    assert.doesNotMatch(insights({ ...inc('50000'), variable: [row('1400', 'Paid')] }, { ...inc('50000'), variable: [row('1000', 'Paid')] }).join('|'), /Paid expenses/);
  });
  test('savings rate change of ≥ 2 points, with both rates shown', () => {
    // prev 5,000/50,000 = 10.0 %; now 6,000/50,000 = 12.0 %
    const out = insights({ ...inc('50000'), savings: [row('6000', 'Saved')] }, { ...inc('50000'), savings: [row('5000', 'Saved')] }).join('|');
    assert.match(out, /Savings rate improved from 10\.0% in February 2026 to 12\.0%/);
    // 10.0 % → 11.9 % : below threshold
    assert.doesNotMatch(insights({ ...inc('50000'), savings: [row('5950', 'Saved')] }, { ...inc('50000'), savings: [row('5000', 'Saved')] }).join('|'), /Savings rate/);
  });
  test('a recurring fixed/semi-fixed amount that changed is named with both amounts', () => {
    const out = insights({ semifixed: [{ source: 'Rent', amount: '25000', status: 'Paid' }] }, { semifixed: [{ source: 'rent ', amount: '24000', status: 'Paid' }] }).join('|');
    assert.match(out, /Recurring Rent \(Bills & Utilities\) changed from ₹24,000\.00 to ₹25,000\.00/);
  });
  test('category up needs ≥ 25 % AND ≥ ₹1,000; at most 3 are listed', () => {
    const cats = n => Array.from({ length: 5 }, (_, i) => row(String(n * (i + 1)), 'Paid', 'C' + i));
    const out = insights({ variable: cats(3000) }, { variable: cats(1000) });   // each category ×3
    assert.equal(out.filter(s => /spending is up/.test(s)).length, 3);
    assert.doesNotMatch(insights({ variable: [row('1240', 'Paid', 'Food')] }, { variable: [row('1000', 'Paid', 'Food')] }).join('|'), /spending is up/);
  });
  test('budget over / close insights state exact amounts', () => {
    const out = insights({}, null, [{ label: 'Variable', state: 'over', remaining: -250.5, pct: 105.01, limit: 5000, spent: 5250.5, committed: 5250.5 }]);
    assert.match(out[0], /Variable is over budget by ₹250\.50 \(105\.0% of ₹5,000\.00 used\)/);
  });
  test('3-month average rule: ≥ 15 % AND ≥ ₹1,000 above the average of the last 3 months', () => {
    const past = ['9000', '10000', '11000'].map(e => ({ totals: { expPaid: Number(e) } }));   // average 10,000
    assert.match(insights({ variable: [row('11500', 'Paid')] }, null, [], past).join('|'), /15\.0% above your 3-month average of ₹10,000\.00/);
    assert.doesNotMatch(insights({ variable: [row('11499', 'Paid')] }, null, [], past).join('|'), /3-month average/);
  });
  test('no previous month and nothing notable → no insights (nothing invented)', () => {
    assert.equal(insights({ ...inc('1000') }, null).length, 0);
  });
});

describe('Plan file validation', () => {
  const app = loadApp();
  test('accepts a missing / minimal plan, rejects wrong shapes', () => {
    assert.equal(app.planShapeError({}), '');
    assert.equal(app.planShapeError({ budgets: { sections: { variable: '5000' }, categories: [{ name: 'Food', limit: '100' }] }, goals: [{ name: 'G', target: '1' }], _future: 1 }), '');
    assert.match(app.planShapeError([]), /JSON object/);
    assert.match(app.planShapeError({ budgets: [] }), /budgets/);
    assert.match(app.planShapeError({ budgets: { categories: [{ limit: 1 }] } }), /categories/);
    assert.match(app.planShapeError({ goals: {} }), /goals/);
  });
  test('money field validation for budgets/goals', () => {
    assert.equal(app.moneyFieldError(''), '');
    assert.equal(app.moneyFieldError('', { required: true }), 'Required');
    assert.equal(app.moneyFieldError('25,000.50'), '');
    assert.match(app.moneyFieldError('-5'), /negative/);
    assert.match(app.moneyFieldError('0', { allowZero: false }), /more than zero/);
    assert.match(app.moneyFieldError('12abc'), /amount like/);
  });
});

describe('Security review fixes (SEC-V2-03/05/06/08)', () => {
  const app = loadApp();
  test('Drive query literals escape quote and backslash; IDs are validated', () => {
    assert.equal(app.qStr("x' in parents or name contains '"), "x\\' in parents or name contains \\'");
    assert.equal(app.qStr('a\\b'), 'a\\\\b');
    assert.equal(app.__get('DRIVE_ID_RE').test('1HNzAmH7cP7CRMtQyb8XkkyB0ttkNKicw'), true);
    for (const bad of ["x' or '1", '../files', 'abc', 'id?alt=media']) assert.equal(app.__get('DRIVE_ID_RE').test(bad), false, bad);
  });
  test('restore refuses nested values and oversized sections; plain rows pass', () => {
    assert.equal(app.backupValuesError({ income: [{ a: '1', b: 2, c: null, d: true }] }), '');
    assert.match(app.backupValuesError({ income: [{ a: { deep: [1] } }] }), /row 1 contains a nested value/);
    assert.match(app.backupValuesError({ variable: Array.from({ length: 5001 }, () => ({})) }), /more than 5000 rows/);
  });
  test('a goal month outside 01–12 is treated as "no date" and never crashes', () => {
    const s = app.goalStatus({ name: 'x', target: '100', saved: '0', targetDate: '2026-13' }, { month: 2, year: 2026 });
    assert.equal(s.monthsLeft, null); assert.equal(s.state, 'no-plan');
    assert.equal(app.fmtGoalDate('2026-00'), '2026-00');
    assert.equal(app.fmtGoalDate('2026-12'), 'Dec 2026');
  });
  test('unknown month-file keys are kept, but never __proto__ / constructor / prototype', () => {
    const extras = app.extrasOf(JSON.parse('{"income":[],"_month":"March","_keep":1,"__proto__":{"x":1},"constructor":{"y":1}}'));
    assert.deepEqual(Object.keys(extras), ['_keep']);
  });
});

describe('Re-audit fixes (plan writes and goal ids)', () => {
  test('REAUD-3 a plan write queued before sign-out never runs against the next account', async () => {
    const app = loadApp();
    const calls = [];
    app.driveList = async () => { calls.push('list'); return []; };
    app.driveCreateJson = async () => { calls.push('create'); return { id: 'x' }; };
    app.__set('planFile', null); app.__set('planState', 'ready');
    const base = { gen: app.__get('planGen'), epoch: app.__get('planEpoch'), loading: false };
    app.resetPlanState();                       // sign-out happened while the write waited
    await assert.rejects(app.savePlanNow({ budgets: { sections: {}, categories: [] }, goals: [{ name: 'A' }] }, base), /Signed out/);
    assert.equal(calls.length, 0);
  });
  test('REAUD-3b a write made against an older plan (re-read or saved meanwhile) is refused before any request', async () => {
    const app = loadApp();
    const calls = [];
    app.driveGetFileMeta = async () => { calls.push('meta'); return {}; };
    app.__set('planFile', { id: 'p', rev: { headRevisionId: 'r1' }, modified: null }); app.__set('planState', 'ready');
    const base = { gen: app.__get('planGen') - 1, epoch: app.__get('planEpoch'), loading: false };
    await assert.rejects(app.savePlanNow({ budgets: { sections: {}, categories: [] }, goals: [] }, base), /make your change again/);
    assert.equal(calls.length, 0);
  });
  test('REAUD-4 goals without an id get the same id on every read; duplicate ids are made unique and stay valid', () => {
    const app = loadApp();
    const raw = { goals: [{ name: 'Emergency Fund' }, { name: 'Car' }, { id: 'g1', name: 'A' }, { id: 'g1', name: 'B' }] };
    const a = app.normalisePlan(JSON.parse(JSON.stringify(raw))).goals.map(g => g.id);
    const b = app.normalisePlan(JSON.parse(JSON.stringify(raw))).goals.map(g => g.id);
    assert.equal(a.join(), b.join());
    assert.equal(new Set(a).size, 4);
    assert.equal(a[0], 'g_n_emergency-fund');
    // a saved plan re-read keeps every id unchanged
    const again = app.normalisePlan({ goals: a.map((id, i) => ({ id, name: String(i) })) }).goals.map(g => g.id);
    assert.equal(again.join(), a.join());
  });
});

test('REAUD-6 a goal added by hand above a saved one never takes the saved goal\'s id', () => {
  const app = loadApp();
  const ids = app.normalisePlan({ goals: [{ name: 'Car' }, { id: 'g_n_car', name: 'Car', saved: '700' }] }).goals.map(g => g.id);
  assert.equal(ids[1], 'g_n_car');            // the saved goal keeps its id
  assert.notEqual(ids[0], 'g_n_car');
  assert.equal(new Set(ids).size, 2);
});

describe('Decision A-1 (2026-12-28): exact percentages, ties half away from zero', () => {
  const app = loadApp();
  test('hand-checked ties and non-ties at 1 dp', () => {
    assert.equal(app.pctText([6, 4000]), '0.2%');        // 0.15 % exactly → up
    assert.equal(app.pctText([-6, 4000]), '−0.2%');      // −0.15 % → away from zero
    assert.equal(app.pctText([46, 4000]), '1.2%');       // 1.15 %
    assert.equal(app.pctText([5, 4000]), '0.1%');        // 0.125 % → 0.1 (not a tie at 1 dp)
    assert.equal(app.pctText([-1, 4000]), '0.0%');       // −0.025 % rounds to zero: no "−0.0%"
    assert.equal(app.pctText([40000, 100000]), '40.0%'); // 0.4 × 100 is 40.00000000000001 as a float
    assert.equal(app.pctText([120050, 100000]), '120.1%');
    assert.equal(app.pctText([1, 0]), '—');
    assert.equal(app.pctText(null), '—');
  });
  test('other precisions: 0 dp category shares and 2 dp weighted interest', () => {
    assert.equal(app.pctText([1, 8], 0), '13%');          // 12.5 % → 13
    assert.equal(app.pctText([3, 8], 0), '38%');          // 37.5 % → 38
    // (9 × 1,00,000 + 8.5 × 50,000) ÷ 1,50,000 = 8.8333… → "8.83%"; 8.125 → "8.13%"
    const t = app.computeTotals({ fixed: [
      { amount: '1', loanNumber: 'A', pendingAmount: '100000', interestRate: '9%' },
      { amount: '1', loanNumber: 'B', pendingAmount: '50000', interestRate: '8.5 % p.a.' }] });
    assert.equal(app.pctText(t.q.loanRate, 2), '8.83%');
    const u = app.computeTotals({ fixed: [
      { amount: '1', loanNumber: 'A', pendingAmount: '100', interestRate: '8.25%' },
      { amount: '1', loanNumber: 'B', pendingAmount: '100', interestRate: '8%' }] });
    assert.equal(app.pctText(u.q.loanRate, 2), '8.13%'); // (8.25 + 8) ÷ 2 = 8.125 exactly → up
  });
});
