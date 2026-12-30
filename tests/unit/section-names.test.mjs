// RN: "Semi Fixed" → "Bills & Utilities" and "Next Month" → "Carry to Next Month" (names only).
// The JSON keys (semifixed, nextmonth) are unchanged on purpose, so files saved by any version
// keep opening. The one stored name — a Next Month row's "Apply To" — still reads the old value,
// and is written with the new one on the month's next save. Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

const month = (extra = {}) => ({ income: [], savings: [], fixed: [], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [], ...extra });

describe('RN section rename', () => {
  test('RN-U1 the old and the new "Apply To" name both go to the same table (semifixed); others unchanged', () => {
    const app = loadApp();
    for (const t of ['Bills & Utilities', 'Semi Fixed', ' semi fixed ', 'BILLS & UTILITIES']) assert.equal(app.nextmonthTargetKey({ targetSection: t }), 'semifixed', t);
    assert.equal(app.nextmonthTargetKey({ targetSection: 'Fixed' }), 'fixed');
    assert.equal(app.nextmonthTargetKey({ targetSection: 'Unexpected' }), 'unexpected');
    assert.equal(app.nextmonthTargetKey({ targetSection: 'Variable' }), 'variable');
    const target = month();
    app.mergeStagedInto(target, [
      { _id: 'a', source: 'Rent', amount: '9000', targetSection: 'Semi Fixed', status: 'Staged' },
      { _id: 'b', source: 'Power', amount: '1200', targetSection: 'Bills & Utilities', status: 'Staged' }], 'December 2026', 0);
    assert.deepEqual(target.semifixed.map(r => [r.source, r.amount, r.status]), [['Rent', '9000', 'Pending'], ['Power', '1200', 'Pending']]);
    assert.equal(target.variable.length, 0);
  });

  test('RN-U2 opening a file: "Semi Fixed" shows as "Bills & Utilities"; ids, other values and other tables are unchanged', () => {
    const app = loadApp();
    const raw = month({
      semifixed: [{ _id: 's1', source: 'Rent', amount: '9000', status: 'Paid' }],
      nextmonth: [
        { source: 'Rent', amount: '9000', date: '2027-01-05', targetSection: 'Semi Fixed', status: 'Staged' },   // no _id: id comes from content
        { _id: 'n2', source: 'Gym', amount: '1500', targetSection: ' semi FIXED', status: 'Migrated' },
        { _id: 'n3', source: 'Fuel', amount: '800', targetSection: 'Variable', status: 'Staged' },
        { _id: 'n4', source: 'Odd', amount: '1', targetSection: 'Something else', status: 'Staged' }],
    });
    // the id the sync / carry-over reads from Drive (raw file) must equal the id the page uses
    const driveIds = app.canonicalNextmonthIds(JSON.parse(JSON.stringify(raw.nextmonth))).map(r => r._id);
    const d = app.monthDataFrom(JSON.parse(JSON.stringify(raw)));
    assert.deepEqual(d.nextmonth.map(r => r._id), driveIds);
    assert.deepEqual(d.nextmonth.map(r => r.targetSection), ['Bills & Utilities', 'Bills & Utilities', 'Variable', 'Something else']);
    assert.deepEqual(d.nextmonth.map(r => [r.source, r.amount, r.status]), raw.nextmonth.map(r => [r.source, r.amount, r.status]));
    assert.equal(JSON.stringify(d.semifixed), JSON.stringify(raw.semifixed));
  });

  test('RN-U3 the next save writes the new name; the JSON keys stay semifixed / nextmonth', () => {
    const app = loadApp();
    app.__set('currentMonth', { month: 11, year: 2026 });
    app.loadDataFromObject(month({
      semifixed: [{ _id: 's1', source: 'Rent', amount: '9000', status: 'Paid' }],
      nextmonth: [{ _id: 'n1', source: 'Gym', amount: '1500', targetSection: 'Semi Fixed', status: 'Staged' }] }));
    const out = JSON.parse(JSON.stringify(app.buildPayload()));
    assert.equal(out.nextmonth[0].targetSection, 'Bills & Utilities');
    assert.equal(out.semifixed[0].source, 'Rent');
    assert.ok(!('billsUtilities' in out) && !('carryToNextMonth' in out));
  });

  test('RN-U4 a row is not reported as "changed during sync" just because its Apply To name was renamed', () => {
    const app = loadApp();
    const base = { source: 'Gym', amount: '1500', date: '', category: '', paymentMode: 'UPI', description: '', remarks: '', accountUsed: 'SBI' };
    assert.equal(app.syncedContent({ ...base, targetSection: 'Semi Fixed' }), app.syncedContent({ ...base, targetSection: 'Bills & Utilities' }));
    assert.notEqual(app.syncedContent({ ...base, targetSection: 'Fixed' }), app.syncedContent({ ...base, targetSection: 'Bills & Utilities' }));
  });

  test('RN-U5 the "Apply To" list offers the new name only (A→Z)', () => {
    const app = loadApp();
    app.buildSchemasFromData(month({ nextmonth: [{ _id: 'n1', source: 'Gym', amount: '1', targetSection: 'Semi Fixed', status: 'Staged' }] }));
    const col = app.__get('SCHEMAS').nextmonth.find(c => c.key === 'targetSection');
    assert.deepEqual([...col.opts], ['Bills & Utilities', 'Fixed', 'Unexpected', 'Variable']);
  });
});
