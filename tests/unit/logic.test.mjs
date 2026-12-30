// Non-arithmetic business logic: due dates, validation, persistence shape, carry-over.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

const plain = v => JSON.parse(JSON.stringify(v));
const ymd = d => d && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function appInMonth(month, year) {
  const app = loadApp();
  app.__set('currentMonth', { month, year });
  app.buildSchemasFromData({});
  return app;
}

describe('F-24 Due date parsing (BUG-009)', () => {
  const app = appInMonth(1, 2026);   // viewing February 2026
  test('ISO and dd/mm/yyyy dates', () => {
    assert.equal(ymd(app.parseDueDate('2026-10-05')), '2026-10-05');
    assert.equal(ymd(app.parseDueDate('05/10/2026')), '2026-10-05');
    assert.equal(ymd(app.parseDueDate('5.10.2026')), '2026-10-05');
  });
  test('impossible dates are rejected, not rolled over', () => {
    for (const s of ['31/02/2026', '2026-02-30', '2026-13-01', '00/01/2026', '2026-00-10', '29/02/2026'])
      assert.equal(app.parseDueDate(s), null, s);
    assert.equal(ymd(app.parseDueDate('29/02/2028')), '2028-02-29');   // leap year is fine
  });
  test('day-of-month forms fall in the viewed month, clamped to its last day', () => {
    assert.equal(ymd(app.parseDueDate('5')), '2026-02-05');
    assert.equal(ymd(app.parseDueDate('5th')), '2026-02-05');
    assert.equal(ymd(app.parseDueDate('every 21st')), '2026-02-21');
    assert.equal(ymd(app.parseDueDate('on 3rd of every month')), '2026-02-03');
    assert.equal(ymd(app.parseDueDate('31')), '2026-02-28');
    assert.equal(app.parseDueDate('0'), null); assert.equal(app.parseDueDate('32'), null);
    assert.equal(app.parseDueDate(''), null); assert.equal(app.parseDueDate('soon'), null);
  });
  test('leap-year February clamps to the 29th', () => {
    const leap = appInMonth(1, 2028);
    assert.equal(ymd(leap.parseDueDate('31')), '2028-02-29');
  });
});

describe('F-25 Due-soon alerts', () => {
  const app = appInMonth(2, 2026);   // March 2026
  const today = new Date(2026, 2, 4);
  const d = {
    fixed: [
      { source: 'EMI', dateToPay: '5', amount: '1000', status: 'Pending' },    // in 1 day
      { source: 'Paid EMI', dateToPay: '5', amount: '1000', status: 'Paid' },  // paid → no alert
      { source: 'Late', dateToPay: '1', amount: '200', status: 'Delayed' },    // 3 days overdue
      { source: 'Later', dateToPay: '20', amount: '50', status: 'Pending' },   // too far
      { source: 'Bad date', dateToPay: '31/02/2026', amount: '9', status: 'Pending' },
    ],
    semifixed: [{ source: 'Rent', dateToPay: '7th', amount: '9000', status: '' }],   // exactly 3 days
    lending: [
      { personName: 'A', type: 'Lent', amount: '500', returned: '100', dueDate: '2026-03-04', status: 'Partially Paid' },
      { personName: 'B', type: 'Borrowed', amount: '500', returned: '500', dueDate: '2026-03-04', status: '' },  // nothing left
      { personName: 'C', type: 'Borrowed', amount: '800', returned: '0', dueDate: '2026-03-02', status: 'Fully Paid' },
    ],
  };
  const alerts = plain(app.computeDueAlerts(d, today)).map(a => [a.name, a.what, a.amount, a.days]);
  test('sorted by urgency, paid/settled/far/invalid excluded', () => {
    assert.deepEqual(alerts, [
      ['Late', 'Fixed', 200, -3],
      ['A', 'To receive', 400, 0],
      ['EMI', 'Fixed', 1000, 1],
      ['Rent', 'Bills & Utilities', 9000, 3],
    ]);
  });
});

describe('Edit validation & normalisation (BUG-008, BUG-011)', () => {
  const app = appInMonth(2, 2026);
  test('rejects non-numbers that parseFloat would silently mangle', () => {
    for (const v of ['12abc', '0x10', '1e3', 'Infinity', 'abc'])
      assert.equal(app.validateEdit('income', {}, 'amount', v), 'Please enter a valid number', v);
  });
  test('rejects amounts above the per-entry maximum', () => {
    assert.match(app.validateEdit('income', {}, 'amount', '1000000000001'), /too large/);
    assert.equal(app.validateEdit('income', {}, 'amount', '1000000000000'), '');
  });
  test('rejects negatives, allows blank and formatted values', () => {
    assert.match(app.validateEdit('income', {}, 'amount', '-5'), /can't be negative/);
    assert.equal(app.validateEdit('income', {}, 'amount', ''), '');
    assert.equal(app.validateEdit('income', {}, 'amount', '₹1,250.50'), '');
    assert.equal(app.validateEdit('income', {}, 'source', '12abc'), '');   // text field: anything goes
  });
  test('lending: returned may not exceed amount, from either side', () => {
    assert.match(app.validateEdit('lending', { amount: '100' }, 'returned', '150'), /can't be more than Amount/);
    assert.match(app.validateEdit('lending', { returned: '100' }, 'amount', '50'), /can't be more than Amount/);
    assert.equal(app.validateEdit('lending', { amount: '100' }, 'returned', '100'), '');
  });
  test('amounts are stored as plain rupees rounded to paise', () => {
    assert.equal(app.normalizeValue('income', 'amount', '₹1,250.555'), '1250.56');
    assert.equal(app.normalizeValue('income', 'amount', ''), '');
    assert.equal(app.normalizeValue('income', 'source', ' x '), ' x ');
  });
  test('updateCell applies the rule and recomputes the lending balance', () => {
    app.__set('data', { lending: [{ _id: 'l1', amount: '1000', returned: '0', balance: '1000' }] });
    app.updateCell('lending', 'l1', 'returned', '250.5');
    const row = plain(app.__get('data')).lending[0];
    assert.equal(row.returned, '250.5'); assert.equal(row.balance, '749.5');
    app.updateCell('lending', 'l1', 'returned', '5000');   // rejected
    assert.equal(plain(app.__get('data')).lending[0].returned, '250.5');
  });
});

describe('Persistence shape', () => {
  const app = appInMonth(2, 2026);
  test('masterShapeError accepts tracker files and rejects malformed sections', () => {
    assert.equal(app.masterShapeError({ income: [], savings: [{ a: 1 }] }), '');
    assert.equal(app.masterShapeError({}), '');
    assert.match(app.masterShapeError([]), /object/);
    assert.match(app.masterShapeError({ income: {} }), /"income" must be a list/);
    assert.match(app.masterShapeError({ fixed: [1] }), /"fixed" row 1/);
    assert.match(app.masterShapeError(null), /object/);
    assert.equal(app.masterShapeError({ lending: null }), '');   // null section = empty, as before (audit F4)
  });
  test('loadDataFromObject: unsafe _ids are regenerated, lending balance derived', () => {
    app.loadDataFromObject({
      income: [{ _id: "x');alert(1);//", amount: '1' }, { _id: 'ok_1', amount: '2' }],
      lending: [{ amount: '100', returned: '30', balance: '999' }],
    });
    const d = plain(app.__get('data'));
    assert.match(d.income[0]._id, /^[\w-]+$/); assert.equal(d.income[1]._id, 'ok_1');
    assert.equal(d.lending[0].balance, '70');
    assert.deepEqual(d.variable, []);
  });
  test('buildPayload renumbers sno and keeps every section', () => {
    app.__set('data', { income: [{ sno: 4, amount: '1' }, { sno: 9, amount: '2' }] });
    const p = plain(app.buildPayload());
    assert.deepEqual(p.income.map(r => r.sno), [1, 2]);
    assert.equal(p._month, 'March'); assert.equal(p._year, 2026);
    for (const k of ['income', 'savings', 'fixed', 'semifixed', 'variable', 'unexpected', 'lending', 'nextmonth']) assert.ok(Array.isArray(p[k]), k);
  });
});

describe('F-26 Next-month carry-over', () => {
  function setup() {
    const app = appInMonth(3, 2026);   // April
    const uploads = [];
    app.uploadCurrentMonth = async () => { uploads.push({ kind: 'current', data: plain(app.buildPayload()) }); };
    app.driveUploadJson = async (id, obj, name) => { uploads.push({ kind: 'prev', id, name, data: plain(obj) }); return {}; };
    app.switchTab = () => {};
    // nobody else saved either file since it was read: Drive reports the versions we hold
    app.driveGetFileMeta = async () => ({ headRevisionId: 'r1', modifiedTime: 't1' });
    app.__set('currentFileId', 'cur'); app.__set('currentFileRev', { headRevisionId: 'r1', md5Checksum: null });
    app.__set('data', { variable: [], unexpected: [], fixed: [], semifixed: [] });
    return { app, uploads };
  }
  const prev = () => ({ id: 'p', name: 'March-2026_Salary_Tracker.json', label: 'March 2026', rev: { headRevisionId: 'r1' }, modified: 't1', data: { nextmonth: [
    { _id: 'n1', source: 'Gift', amount: '500', date: '2026-03-30', targetSection: 'Unexpected', status: 'Staged' },
    { _id: 'n2', source: 'Card bill', amount: '1200', date: '2026-03-28', targetSection: 'Fixed', status: 'staged ' },
    { _id: 'n3', source: 'Done', amount: '1', targetSection: 'Variable', status: 'Migrated' },
  ] } });

  test('staged rows land in their sections as Pending; current month saved BEFORE the source is marked', async () => {
    const { app, uploads } = setup();
    await app.migrateFromPreviousMonth(prev());
    const d = plain(app.__get('data'));
    assert.equal(d.unexpected.length, 1); assert.equal(d.fixed.length, 1); assert.equal(d.variable.length, 0);
    assert.equal(d.unexpected[0].status, 'Pending'); assert.equal(d.unexpected[0].month, 'April');
    assert.equal(d.fixed[0].datePaid, '2026-03-28');
    assert.deepEqual(uploads.map(u => u.kind), ['current', 'prev']);
    assert.deepEqual(uploads[1].data.nextmonth.map(r => r.status), ['Migrated', 'Migrated', 'Migrated']);
  });
  test('retry after a partial failure does not duplicate carried rows', async () => {
    const { app } = setup();
    await app.migrateFromPreviousMonth(prev());
    await app.migrateFromPreviousMonth(prev());   // previous file still says Staged (its upload "failed")
    const d = plain(app.__get('data'));
    assert.equal(d.unexpected.length, 1); assert.equal(d.fixed.length, 1);
  });
  test('V2 audit #1: with no known version of the previous month, it is never written (no blind overwrite)', async () => {
    const { app, uploads } = setup();
    await app.migrateFromPreviousMonth({ ...prev(), rev: null, modified: null });
    assert.deepEqual(uploads.map(u => u.kind), ['current']);
  });
  test('V2 audit #4: this month saved elsewhere since it was loaded → carried rows stay unsaved, nothing uploaded', async () => {
    const { app, uploads } = setup();
    app.driveGetFileMeta = async () => ({ headRevisionId: 'r2', modifiedTime: 't2' });
    await app.migrateFromPreviousMonth(prev());
    assert.equal(uploads.length, 0);
    assert.equal(app.__get('hasChanges'), true);
    assert.equal(plain(app.__get('data')).unexpected.length, 1);
  });
  test('REAUD-5 if this month\'s version cannot be checked, no row is added and nothing is uploaded', async () => {
    const { app, uploads } = setup();
    app.driveGetFileMeta = async () => { throw new Error('offline'); };
    await app.migrateFromPreviousMonth(prev());
    const d = plain(app.__get('data'));
    assert.equal(d.unexpected.length + d.fixed.length + d.variable.length, 0);
    assert.equal(uploads.length, 0);
  });
  test('if saving the current month fails, the source rows are NOT marked Migrated', async () => {
    const { app, uploads } = setup();
    app.uploadCurrentMonth = async () => { throw new Error('offline'); };
    await app.migrateFromPreviousMonth(prev());
    assert.equal(uploads.filter(u => u.kind === 'prev').length, 0);
  });
});

describe('Rendering safety', () => {
  const app = appInMonth(2, 2026);
  test('escHtml / escAttr escape markup and entities', () => {
    assert.equal(app.escHtml('<img src=x onerror=alert(1)> & "q"'), '&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;');
    assert.equal(app.escAttr('a &amp; b'), 'a &amp;amp; b');
  });
  test('selectOptions keeps an out-of-list stored value selected (BUG-013)', () => {
    const html = app.selectOptions({ opts: ['Paid', 'Pending'] }, 'paid');
    assert.match(html, /<option value="paid" selected>paid<\/option>/);
    assert.match(app.selectOptions({ opts: ['Paid'] }, 'Paid'), /<option value="Paid" selected>/);
    assert.doesNotMatch(app.selectOptions({ opts: ['Paid'] }, ''), /selected/);
  });
});

describe('F-12 / F-13 dashboard display formulas', () => {
  test('F-13 month comparison: exact difference, % of previous, direction colouring', () => {
    const app = appInMonth(2, 2026);
    app.__set('currentFileId', 'f');
    const prev = app.computeTotals({ income: [{ amount: '50000', status: 'Paid' }], variable: [{ amount: '1000', status: 'Paid' }] });
    app.__set('prevMonth', { label: 'February 2026', totals: prev });
    const cur = app.computeTotals({ income: [{ amount: '55000.10', status: 'Paid' }], variable: [{ amount: '1000', status: 'Paid' }] });
    const html = app.comparisonHtml(cur);
    // income +5000.10 on 50000 = 10.0002% → "10%" (0 decimals when ≥ 10%), shown as good (--paid)
    assert.match(html, /--paid\)"><svg[^]*?<\/svg>₹5,000\.10 \(10%\)/);
    // expenses unchanged
    assert.match(html, /Expenses Paid[^]*?No change/);
    // net balance rises by the same 5000.10
    assert.match(html, /Net Balance[^]*?₹5,000\.10/);
  });
  test('F-13 expenses going up are shown as bad; prev = 0 shows no %', () => {
    const app = appInMonth(2, 2026);
    app.__set('currentFileId', 'f');
    app.__set('prevMonth', { label: 'February 2026', totals: app.computeTotals({}) });
    const html = app.comparisonHtml(app.computeTotals({ fixed: [{ amount: '300', status: 'Paid' }] }));
    assert.match(html, /Expenses Paid[^]*?--delayed\)"><svg[^]*?<\/svg>₹300\.00<\/span>/);
  });
  test('UI-01 negative Net Balance has a text cue, not colour alone (redesign)', () => {
    const app = appInMonth(2, 2026);
    const c = { innerHTML: '' };
    app.__set('data', { income: [{ amount: '100', status: 'Paid' }], variable: [{ amount: '250.50', status: 'Paid' }] });
    app.renderDashboard(c);
    assert.match(c.innerHTML, /Net Balance<\/div><span class="hero-tag neg">[^]*?Below zero/);
    assert.match(c.innerHTML, /balance-neg">−₹150\.50</);
    app.__set('data', { income: [{ amount: '1000', status: 'Paid' }] });
    app.renderDashboard(c);
    assert.doesNotMatch(c.innerHTML, /Below zero/);
  });
  // Post-redesign financial audit findings (pre-existing defects). Expected values are
  // stated from the documented rule: decimal digits as written, half away from zero at
  // the 3rd decimal, no binary floating-point step.
  test('AUD-04 typed amounts round from the decimal digits as written', () => {
    const app = appInMonth(2, 2026);
    assert.equal(app.normalizeValue('variable', 'amount', '1.0049999999999999'), '1');   // ₹1.00, was ₹1.01
    assert.equal(app.normalizeValue('variable', 'amount', '2.675'), '2.68');
    assert.equal(app.normalizeValue('variable', 'amount', '1.005'), '1.01');
    assert.equal(app.normalizeValue('variable', 'amount', '0.0049999999999999999'), '0');
    assert.equal(app.fmt('1.0049999999999999'), '₹1.00');
    assert.equal(app.fmt('-1.005'), '−₹1.01');
    assert.equal(app.fmt('-0.004'), '₹0.00');
  });
  test('AUD-01 breakdown shows negative section and savings values (with − sign), not "-"', () => {
    const app = appInMonth(2, 2026);
    app.__set('data', { savings: [{ amount: '1000', status: 'Saved' }, { amount: '2500.50', status: 'Withdrawn' }],
                        variable: [{ amount: '-500', status: 'Paid' }, { amount: '300', status: 'Paid' }] });
    const c = { innerHTML: '' }; app.renderDashboard(c);
    assert.match(c.innerHTML, /<td>Variable<\/td>\s*<td class="num is-neg">−₹200\.00<\/td>/);
    assert.match(c.innerHTML, /Savings <span class="td-note">[^<]*<\/span><\/td>\s*<td class="num is-neg">−₹1,500\.50<\/td>/);
    assert.match(c.innerHTML, /<td>Fixed<\/td>\s*<td class="num is-empty">-<\/td>/);
  });
  test('AUD-02/03 Excel: Savings row is net (as on screen); section cells are paise-rounded', () => {
    const app = appInMonth(2, 2026);
    let sheets = {};
    app.__set('XLSX', {
      utils: { book_new: () => ({}), aoa_to_sheet: aoa => ({ aoa }), decode_cell: () => ({ c: 0 }),
               book_append_sheet: (wb, ws, name) => { sheets[name] = ws.aoa; } },
      writeFile: () => {} });
    app.__set('data', { income: [{ amount: '1.005', status: 'Paid' }, { amount: '123459.465', status: 'Paid' }],
                        savings: [{ amount: '1000', status: 'Saved' }, { amount: '250', status: 'Withdrawn' }] });
    app.exportExcel();
    const row = sheets.Dashboard.find(r => /^Savings/.test(r[0]));
    assert.equal(JSON.stringify(row.slice(0, 2)), JSON.stringify(['Savings (Saved − Withdrawn)', 750]));
    const amounts = sheets.Income.slice(2).map(r => r[sheets.Income[1].findIndex(h => /^Amount/.test(h))]);
    assert.equal(JSON.stringify(amounts), '[1.01,123459.47]');                    // Σ = 123460.48 = dashboard
    assert.equal(sheets.Dashboard.find(r => r[0] === 'Income Received (Paid)')[1], 123460.48);
  });
  test('F-12 "Still to pay" = Pending + Delayed expenses', () => {
    const app = appInMonth(2, 2026);
    app.__set('data', { fixed: [{ amount: '0.10', status: 'Pending' }], variable: [{ amount: '0.20', status: 'Delayed' }] });
    const c = { innerHTML: '' };
    app.renderDashboard(c);
    assert.match(c.innerHTML, /Still to pay: <span[^>]*>₹0\.30</);
  });
});

describe('Save guards (audit: guards not covered by any test)', () => {
  function saveApp() {
    const app = appInMonth(2, 2026);
    app.__set('currentFileId', 'f-march');
    app.__set('currentFileModified', 't0');
    app.__set('data', { income: [{ _id: 'i1', amount: '1' }] });
    app.switchTab = () => {};
    return app;
  }
  test('edits made during an upload stay unsaved (changeSeq)', async () => {
    const app = saveApp();
    app.__set('hasChanges', true);
    app.driveUploadJson = async () => { app.markDirty(); return { modifiedTime: 't1' }; };
    await app.uploadCurrentMonth();
    assert.equal(app.__get('hasChanges'), true);
    assert.equal(app.__get('currentFileModified'), 't1');
  });
  test('an upload that finishes after a month switch does not touch the new month state', async () => {
    const app = saveApp();
    app.__set('hasChanges', true);
    app.driveUploadJson = async () => { app.__set('loadSeq', app.__get('loadSeq') + 1); app.__set('currentFileModified', null); return { modifiedTime: 't1' }; };
    await app.uploadCurrentMonth();
    assert.equal(app.__get('currentFileModified'), null);
    assert.equal(app.__get('hasChanges'), true);
  });
  test('uploads go to the file and name captured at the start', async () => {
    const app = saveApp();
    const calls = [];
    app.driveUploadJson = async (id, obj, name) => { calls.push([id, name, obj.income.length]); return {}; };
    const p = app.uploadCurrentMonth();
    app.__set('currentFileId', 'f-april'); app.__set('currentMonth', { month: 3, year: 2026 }); app.__set('data', {});
    await p;
    assert.deepEqual(calls, [['f-march', 'March-2026_Salary_Tracker.json', 1]]);
  });
  test('save aborts if the month changed while the conflict check was running', async () => {
    const app = saveApp();
    let uploaded = false;
    app.driveGetFileMeta = async () => { app.__set('loadSeq', app.__get('loadSeq') + 1); return { modifiedTime: 't0' }; };
    app.driveUploadJson = async () => { uploaded = true; return {}; };
    await app.saveToGDrive();
    assert.equal(uploaded, false);
    assert.ok(app.__toasts.some(t => /nothing was saved/.test(t.msg)));
  });
  test('carry-over with unsaved edits adds rows as unsaved and uploads nothing', async () => {
    const app = saveApp();
    app.__set('hasChanges', true);
    const uploads = [];
    app.uploadCurrentMonth = async () => uploads.push('current');
    app.driveUploadJson = async () => { uploads.push('prev'); return {}; };
    await app.migrateFromPreviousMonth({ id: 'p', name: 'Feb', label: 'February 2026', data: { nextmonth: [
      { _id: 'n1', source: 'X', amount: '5', targetSection: 'Variable', status: 'Staged' }] } });
    assert.deepEqual(uploads, []);
    assert.equal(plain(app.__get('data')).variable.length, 1);
    assert.equal(app.__get('hasChanges'), true);
  });
});

describe('Round-3 fixes', () => {
  test('inline amount that rounds to ₹0.00 is rejected', () => {
    const app = appInMonth(2, 2026);
    assert.match(app.validateEdit('income', {}, 'amount', '0.001'), /less than ₹0\.01/);
    assert.equal(app.validateEdit('income', {}, 'amount', '0'), '');
    assert.equal(app.validateEdit('income', {}, 'amount', '0.005'), '');   // rounds to ₹0.01
  });
  test('deferred carry-over: source marked Migrated only after the month is saved', async () => {
    const app = appInMonth(2, 2026);
    app.__set('currentFileId', 'f'); app.__set('hasChanges', true);
    app.__set('data', { variable: [] }); app.switchTab = () => {};
    const uploads = [];
    app.driveUploadJson = async (id, obj) => { uploads.push([id, plain(obj).nextmonth?.map(r => [r.status, !!r._id])]); return {}; };
    app.driveGetFileMeta = async () => ({ headRevisionId: 'r1' });   // February unchanged since read
    await app.migrateFromPreviousMonth({ id: 'feb', name: 'F', label: 'February 2026', rev: { headRevisionId: 'r1' }, data: { nextmonth: [
      { source: 'X', amount: '5', targetSection: 'Variable', status: 'Staged' }] } });
    assert.deepEqual(uploads, []);
    await app.uploadCurrentMonth();
    assert.deepEqual(uploads.map(u => u[0]), ['f', 'feb']);
    assert.deepEqual(uploads[1][1], [['Migrated', true]]);   // id-less row got a stable _id
  });
});

describe('pctText: percentage display (F-31 and future percentages)', () => {
  const app = loadApp();
  test('one decimal, typographic minus, no "−0.0%", dash for missing', () => {
    assert.equal(app.pctText(7.450118), '7.5%');
    assert.equal(app.pctText(-25), '−25.0%');
    assert.equal(app.pctText(-0.04), '0.0%');
    assert.equal(app.pctText(0), '0.0%');
    assert.equal(app.pctText(null), '—');
    assert.equal(app.pctText(Infinity), '—');
  });
});
