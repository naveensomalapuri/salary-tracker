// RN: tables renamed ON SCREEN — "Semi Fixed" → "Bills & Utilities", "Next Month" → "Carry to Next Month".
// What is stored does not change: the JSON keys stay semifixed / nextmonth, and a Next Month row's
// "Apply To" is still saved as "Semi Fixed" — the value every earlier version reads. So a file saved
// by either version is read the same way by the other (no entry is carried into the wrong table).
// "OLD" below is the real script.js of the version live before this change (frozen in
// tests/fixtures/live-29e01f3), run side by side with the new one. Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';

const OLD_SOURCE = fs.readFileSync(new URL('../fixtures/live-29e01f3/script.js.txt', import.meta.url), 'utf8');
const oldApp = () => loadApp({ source: OLD_SOURCE });
const j = o => JSON.parse(JSON.stringify(o));
const month = (extra = {}) => ({ income: [], savings: [], fixed: [], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [], ...extra });
const DEC = { month: 11, year: 2026 };

// A month as the NEW app saves it (load → buildPayload)
function savedBy(app, obj) {
  app.__set('currentMonth', DEC);
  app.loadDataFromObject(j(obj));
  return j(app.buildPayload());
}
const carriedKeys = target => ['fixed', 'semifixed', 'variable', 'unexpected'].flatMap(k => (target[k] || []).filter(r => r._carriedFromId).map(r => [k, r._carriedFromId, r.amount, r.accountUsed]));

const FILE = month({
  income: [{ _id: 'i1', source: 'Salary', amount: '90000', status: 'Received' }],
  fixed: [{ _id: 'f1', source: 'Home Loan EMI', amount: '25000', status: 'Paid', accountUsed: 'SBI' }],
  semifixed: [{ _id: 's1', source: 'Rent', amount: '15000.50', status: 'Paid', accountUsed: 'HDFC' }, { _id: 's2', source: 'Power', amount: '1800', status: 'Pending', accountUsed: 'SBI' }],
  variable: [{ _id: 'v1', source: 'Groceries', amount: '6200.25', status: 'Paid', paymentMode: 'UPI', accountUsed: 'ICICI' }],
  unexpected: [{ _id: 'u1', source: 'Repair', amount: '3000', status: 'Delayed' }],
  nextmonth: [
    { _id: 'n1', source: 'Gym', amount: '1500', targetSection: 'Semi Fixed', status: 'Staged', accountUsed: 'SBI' },
    { _id: 'n2', source: 'Internet', amount: '999', targetSection: 'Bills & Utilities', status: 'Staged', accountUsed: 'HDFC' },
    { source: 'Water', amount: '450', date: '2027-01-03', targetSection: ' semi FIXED ', status: 'Staged' },      // no _id: id from content
    { _id: 'n4', source: 'Fuel', amount: '800', targetSection: 'Variable', status: 'Staged', accountUsed: 'ICICI' },
    { _id: 'n5', source: 'Insurance', amount: '2100', targetSection: 'Fixed', status: 'Migrated' }],
});

describe('RN stored value unchanged, new name shown', () => {
  test('RN-U1 the new app saves "Apply To" as "Semi Fixed" (also when a file held the new name); keys stay semifixed / nextmonth', () => {
    const out = savedBy(loadApp(), FILE);
    assert.deepEqual(out.nextmonth.map(r => r.targetSection), ['Semi Fixed', 'Semi Fixed', ' semi FIXED ', 'Variable', 'Fixed']);
    assert.ok('semifixed' in out && 'nextmonth' in out);
    assert.equal(JSON.stringify(out.semifixed), JSON.stringify(FILE.semifixed));
    assert.ok(!JSON.stringify(out).includes('Bills & Utilities'));
  });

  test('RN-U2 the screen shows "Bills & Utilities"; the list is A→Z as shown; the stored value is "Semi Fixed"', () => {
    const app = loadApp();
    assert.equal(app.targetLabel('Semi Fixed'), 'Bills & Utilities');
    assert.equal(app.targetLabel(' semi fixed '), 'Bills & Utilities');
    assert.equal(app.targetLabel('Bills & Utilities'), 'Bills & Utilities');
    assert.equal(app.targetLabel('Fixed'), 'Fixed');
    app.buildSchemasFromData(month());
    const col = app.__get('SCHEMAS').nextmonth.find(c => c.key === 'targetSection');
    assert.deepEqual([...col.opts], ['Semi Fixed', 'Fixed', 'Unexpected', 'Variable']);
    assert.deepEqual([...col.opts].map(app.targetLabel), ['Bills & Utilities', 'Fixed', 'Unexpected', 'Variable']);
    const html = app.selectOptions(col, 'Semi Fixed');
    assert.match(html, /<option value="Semi Fixed" selected>Bills &amp; Utilities<\/option>/);
    assert.ok(!/>Semi Fixed</.test(html));
    // " semi FIXED " (same section, other spelling) selects that one option — no second "Bills & Utilities"
    const odd = app.selectOptions(col, ' semi FIXED ');
    assert.equal(odd.match(/Bills &amp; Utilities/g).length, 1);
    assert.match(odd, /<option value="Semi Fixed" selected>Bills &amp; Utilities<\/option>/);
    // the table search finds it by the name shown (and still by the stored one)
    const schema = app.__get('SCHEMAS').nextmonth, row = { source: 'Gym', targetSection: 'Semi Fixed' };
    assert.equal(app.rowMatchesFilter(row, app.filterTokens('bills utilities'), schema), true);
    assert.equal(app.rowMatchesFilter(row, app.filterTokens('semi'), schema), true);
    assert.equal(app.rowMatchesFilter({ source: 'Gym', targetSection: 'Fixed' }, app.filterTokens('bills'), schema), false);
  });
});

describe('RN old ↔ new versions (real old code)', () => {
  test('RN-U3 OLD app reads a file saved by the NEW app: same rows, same ids, every entry carried into the same table', () => {
    const NEW = loadApp(), OLD = oldApp();
    const file = savedBy(NEW, FILE);
    const oldView = OLD.monthDataFrom(j(file)), newView = NEW.monthDataFrom(j(file));
    assert.deepEqual(oldView.nextmonth.map(r => r._id), newView.nextmonth.map(r => r._id));
    assert.deepEqual(file.nextmonth.map(OLD.nextmonthTargetKey), ['semifixed', 'semifixed', 'semifixed', 'variable', 'fixed']);
    assert.deepEqual(file.nextmonth.map(OLD.nextmonthTargetKey), file.nextmonth.map(NEW.nextmonthTargetKey));
    // carry-over by each version (sync and open-the-month paths share mergeStagedInto / carriedRowFrom)
    const staged = rows => j(rows).filter(r => /staged/i.test(r.status));
    const viaOld = month(), viaNew = month();
    OLD.mergeStagedInto(viaOld, staged(oldView.nextmonth), 'December 2026', 0);
    NEW.mergeStagedInto(viaNew, staged(newView.nextmonth), 'December 2026', 0);
    assert.deepEqual(carriedKeys(viaOld), carriedKeys(viaNew));
    assert.deepEqual(carriedKeys(viaNew).map(r => r[0]), ['semifixed', 'semifixed', 'semifixed', 'variable']);
  });

  test('RN-U4 NEW app reads a file saved by the OLD app: same ids, same tables, and saving it changes no entry', () => {
    const NEW = loadApp(), OLD = oldApp();
    OLD.__set('currentMonth', DEC);
    OLD.loadDataFromObject(j(FILE));
    const oldFile = j(OLD.buildPayload());
    const newView = NEW.monthDataFrom(j(oldFile));
    assert.deepEqual(newView.nextmonth.map(r => r._id), OLD.monthDataFrom(j(oldFile)).nextmonth.map(r => r._id));
    // every value an app version writes is read the same by both. n2 holds the new name as if typed
    // into the file by hand: the old app would put it in Variable (that is why the new app never
    // writes it), the new one reads it as Bills & Utilities and saves it back as "Semi Fixed".
    const keys = app => oldFile.nextmonth.map(app.nextmonthTargetKey);
    assert.deepEqual(keys(NEW), ['semifixed', 'semifixed', 'semifixed', 'variable', 'fixed']);
    assert.deepEqual(keys(OLD), ['semifixed', 'variable', 'semifixed', 'variable', 'fixed']);
    const resaved = savedBy(NEW, oldFile);
    const strip = f => j({ ...f, _saved: '' });
    // only the (never-written-by-old) "Bills & Utilities" alias is read back to the stored name
    const expected = strip(oldFile); expected.nextmonth[1].targetSection = 'Semi Fixed';
    assert.deepEqual(strip(resaved), expected);
  });

  test('RN-U5 two tabs, old and new, saving the same month in turn: nothing duplicated, ids and tables stable', () => {
    const NEW = loadApp(), OLD = oldApp();
    let file = j(FILE);
    for (const app of [NEW, OLD, NEW, OLD, NEW]) {
      app.__set('currentMonth', DEC);
      app.loadDataFromObject(j(file));
      file = j(app.buildPayload());
    }
    assert.equal(file.nextmonth.length, FILE.nextmonth.length);
    assert.deepEqual(file.nextmonth.map(NEW.nextmonthTargetKey), ['semifixed', 'semifixed', 'semifixed', 'variable', 'fixed']);
    // January synced by the old tab, then by the new tab (and the reverse): each entry once
    for (const [a, b] of [[OLD, NEW], [NEW, OLD]]) {
      const jan = month({ semifixed: [{ _id: 'j1', source: 'January rent', amount: '15000', status: 'Pending' }] });
      const staged = () => a.monthDataFrom(j(file)).nextmonth.filter(r => /staged/i.test(r.status));
      a.mergeStagedInto(jan, j(staged()), 'December 2026', 0);
      const second = b.mergeStagedInto(jan, j(staged()), 'December 2026', 0);
      assert.equal(second.added.length, 0);
      assert.equal(jan.semifixed.length, 1 + 3);
      assert.equal(jan.variable.length, 1);
    }
  });

  test('RN-U6 dashboard totals and account-wise totals are the same in both versions, to the paisa', () => {
    const NEW = loadApp(), OLD = oldApp();
    const jan = month({ semifixed: [{ _id: 'j1', source: 'January rent', amount: '15000', status: 'Paid', accountUsed: 'HDFC' }] });
    NEW.mergeStagedInto(jan, j(FILE.nextmonth.filter(r => /staged/i.test(r.status)).map((r, i) => ({ _id: 'x' + i, ...r }))), 'December 2026', 0);
    for (const obj of [FILE, savedBy(NEW, FILE), jan]) {
      const dn = NEW.monthDataFrom(j(obj)), dold = OLD.monthDataFrom(j(obj));
      assert.equal(JSON.stringify(NEW.computeTotals(dn)), JSON.stringify(OLD.computeTotals(dold)));
      const accts = [{ name: 'SBI', kind: 'Bank' }, { name: 'HDFC', kind: 'Bank' }, { name: 'ICICI', kind: 'Bank' }];
      assert.equal(JSON.stringify(NEW.accountTotals(dn, accts)), JSON.stringify(OLD.accountTotals(dold, accts)));
    }
    // Bills & Utilities (semifixed) total in January: 15,000 rent + the 3 carried bills, all Pending
    const t = NEW.computeTotals(NEW.monthDataFrom(j(jan)));
    assert.equal(NEW.fmt(t.cat.semifixed.paid), '₹15,000.00');
    assert.equal(NEW.fmt(t.cat.semifixed.pending), '₹2,949.00');   // 1,500 + 999 + 450
  });

  test('RN-U7 any mix of saves by the two versions keeps each entry\'s table (property)', () => {
    const NEW = loadApp(), OLD = oldApp();
    // values a version can have written (the new name is never written — see RN-U1 / RN-U10)
    const sec = fc.constantFrom('Semi Fixed', ' semi fixed ', 'SEMI FIXED', 'Fixed', 'Variable', 'Unexpected', '');
    fc.assert(fc.property(fc.array(sec, { minLength: 1, maxLength: 6 }), fc.array(fc.boolean(), { minLength: 1, maxLength: 4 }), (targets, order) => {
      let file = month({ nextmonth: targets.map((t, i) => ({ _id: 'n' + i, source: 'E' + i, amount: String(100 + i), targetSection: t, status: 'Staged' })) });
      const want = file.nextmonth.map(NEW.nextmonthTargetKey);
      for (const useOld of order) {
        const app = useOld ? OLD : NEW;
        app.__set('currentMonth', DEC); app.loadDataFromObject(j(file)); file = j(app.buildPayload());
      }
      assert.deepEqual(file.nextmonth.map(OLD.nextmonthTargetKey), want);
      assert.deepEqual(file.nextmonth.map(NEW.nextmonthTargetKey), want);
      assert.deepEqual(file.nextmonth.map(r => r._id), targets.map((_, i) => 'n' + i));
    }), { numRuns: 300 });
  });
});

describe('RN never silently in the wrong table', () => {
  test('RN-U10 a file holding the new name (typed in by hand): the first save by the new app makes it readable by the old one', () => {
    const NEW = loadApp(), OLD = oldApp();
    const file = month({ nextmonth: [{ _id: 'n1', source: 'Wifi', amount: '999', targetSection: 'BILLS & utilities ', status: 'Staged' }] });
    assert.equal(OLD.nextmonthTargetKey(file.nextmonth[0]), 'variable');          // the risk, in the old code
    const saved = savedBy(NEW, file);
    assert.equal(saved.nextmonth[0].targetSection, 'Semi Fixed');
    assert.equal(OLD.nextmonthTargetKey(saved.nextmonth[0]), 'semifixed');
  });

  test('RN-U8 an Apply To the app does not recognise is named in the message (it still goes to Variable, as before)', () => {
    const app = loadApp();
    const note = app.unknownTargetNote([
      { source: 'Gym', targetSection: 'Semi Fixed' }, { source: 'Wifi', targetSection: 'Bills & Utilities' },
      { source: 'Snacks', targetSection: '' }, { source: 'Odd one', targetSection: 'Utilities' }, { source: 'Other', targetSection: 'Misc' }]);
    assert.equal(note, ' "Odd one", "Other" had an Apply To the app doesn\'t recognise ("Utilities", "Misc"), so they were added to Variable — move them if that\'s wrong.');
    assert.equal(app.unknownTargetNote([{ source: 'Gym', targetSection: ' semi fixed ' }, { source: 'x', targetSection: 'Fixed' }]), '');
  });

  test('RN-U9 a row is not reported as "changed during sync" just because of how its Apply To is written', () => {
    const app = loadApp();
    const base = { source: 'Gym', amount: '1500', date: '', category: '', paymentMode: 'UPI', description: '', remarks: '', accountUsed: 'SBI' };
    assert.equal(app.syncedContent({ ...base, targetSection: 'Semi Fixed' }), app.syncedContent({ ...base, targetSection: 'Bills & Utilities' }));
    assert.notEqual(app.syncedContent({ ...base, targetSection: 'Fixed' }), app.syncedContent({ ...base, targetSection: 'Semi Fixed' }));
  });
});
