// SYNC: automatic Next Month sync (save month M → entries reach month M+1 without opening it).
// The real script.js runs in a vm; only the Drive transport (list/meta/download/upload/create) is
// replaced by an in-memory model, with injected failures — including writes that land on Drive
// but whose response is lost (the "unclear" case). Invented data only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';

const clone = o => JSON.parse(JSON.stringify(o));
const DEC = 'December-2026_Salary_Tracker.json';
const JAN = 'January-2027_Salary_Tracker.json';

// ── In-memory Drive with failure injection ─────────────────────────────────
function fakeDrive(app, { fail = () => null } = {}) {
  const files = new Map(); let seq = 0, rev = 0;
  const d = { files, ops: [] };
  d.put = (name, obj) => { const id = 'f' + (++seq); files.set(id, { id, name, obj: clone(obj), rev: 'r' + (++rev), mod: String(rev) }); return id; };
  d.byName = name => [...files.values()].filter(f => f.name === name);
  d.content = name => clone(d.byName(name)[0]?.obj ?? null);
  const meta = f => ({ id: f.id, name: f.name, headRevisionId: f.rev, modifiedTime: f.mod });
  // fail(kind, name) → null | 'before' (request fails, nothing changes) | 'after' (change lands, response lost)
  const step = (kind, name) => { d.ops.push(kind + ':' + name); return fail(kind, name); };
  const boom = kind => { const e = new Error(kind + ' failed (simulated 503)'); e.status = 503; return e; };
  app.ensureFreshToken = async () => {};
  app.driveList = async q => {
    const name = /name='([^']+)'/.exec(q)[1];
    if (step('list', name)) throw boom('list');
    return d.byName(name).map(f => ({ id: f.id, name: f.name, modifiedTime: f.mod }));
  };
  app.driveGetFileMeta = async (id, label) => {
    const f = files.get(id); if (step('meta', f?.name)) throw boom('meta');
    if (!f) throw new Error('404 ' + label);
    return meta(f);
  };
  app.driveDownloadText = async (id, label) => {
    if (id === 'master-id') { if (step('download', 'master.json')) throw boom('download'); return JSON.stringify(d.master); }
    const f = files.get(id); if (step('download', f?.name)) throw boom('download');
    if (!f) throw new Error('404 ' + label);
    return JSON.stringify(f.obj);
  };
  app.driveUploadJson = async (id, obj, name) => {
    const f = files.get(id); const how = step('upload', f?.name);
    if (how === 'before') throw boom('upload');
    f.obj = clone(obj); f.rev = 'r' + (++rev); f.mod = String(rev);
    if (how === 'after') throw boom('upload');
    return meta(f);
  };
  app.driveCreateJson = async (name, obj) => {
    const how = step('create', name);
    if (how === 'before') throw boom('create');
    const id = d.put(name, obj);
    if (how === 'after') throw boom('create');
    return meta(files.get(id));
  };
  // another device saving a file between our read and our write
  d.touch = (name, fn) => { const f = d.byName(name)[0]; fn(f.obj); f.rev = 'r' + (++rev); f.mod = String(rev); };
  d.master = { income: [], savings: [], fixed: [{ sno: 1, source: 'Home Loan', amount: '', status: 'Pending' }], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [] };
  app.__set('signedIn', true); app.__set('accessToken', 'test-token'); app.__set('signedInEmail', 'owner@example.com');
  app.__set('MASTER_FILE_ID', 'master-id');
  app.__set('DEST_FOLDER_ID', '');
  return d;
}
const month = (extra = {}) => ({ income: [], savings: [], fixed: [], semifixed: [], variable: [], unexpected: [], lending: [], nextmonth: [], ...extra });
const staged = (id, amount, extra = {}) => ({ _id: id, source: 'Bill ' + id, amount: String(amount), targetSection: 'Variable', status: 'Staged', ...extra });
const decSrc = id => ({ month: { month: 11, year: 2026 }, fileId: id, name: DEC, seq: -1, who: 'owner@example.com' });

describe('SYNC merge rules (mergeStagedInto)', () => {
  test('SYNC-U1 existing rows are untouched; each new entry is added once as Pending in its section, with its account', () => {
    const app = loadApp();
    const target = month({ variable: [{ _id: 'v1', source: 'Groceries', amount: '1200', status: 'Paid' }] });
    const before = clone(target.variable[0]);
    const rows = [staged('n1', 5000, { accountUsed: 'SBI', paymentMode: 'UPI' }), staged('n2', 3000, { targetSection: 'Fixed', date: '2026-12-30' })];
    const r = app.mergeStagedInto(target, rows, 'December 2026', 0);
    assert.deepEqual(Array.from(r.added), ['n1', 'n2']);
    assert.deepEqual(target.variable[0], before);
    assert.equal(target.variable.length, 2);
    assert.deepEqual({ ...target.variable[1], _id: 'x' }, { _id: 'x', source: 'Bill n1', category: '', paymentMode: 'UPI', accountUsed: 'SBI', amount: '5000', status: 'Pending', remarks: '', _carriedFrom: 'December 2026', _carriedFromId: 'n1', date: '', description: '', month: 'January' });
    assert.equal(target.fixed[0].datePaid, '2026-12-30');
    assert.equal(target.fixed[0].status, 'Pending');
    assert.deepEqual(Array.from(target._carriedSourceIds), ['n1', 'n2']);
  });
  test('SYNC-U2 an entry received earlier — even if then deleted in the target — is not added again', () => {
    const app = loadApp();
    const target = month({ _carriedSourceIds: ['n1'], variable: [{ _id: 'c', _carriedFromId: 'n2', amount: '1', status: 'Pending' }] });
    const r = app.mergeStagedInto(target, [staged('n1', 1), staged('n2', 2), staged('n3', 3)], 'December 2026', 0);
    assert.deepEqual(Array.from(r.added), ['n3']);
    assert.deepEqual(Array.from(r.already), ['n1', 'n2']);
    assert.equal(target.variable.length, 2);
  });
  test('SYNC-U3 two genuine entries with the same description and amount but different ids are both added', () => {
    const app = loadApp();
    const target = month();
    app.mergeStagedInto(target, [staged('a', 500, { source: 'Electricity' }), staged('b', 500, { source: 'Electricity' })], 'December 2026', 0);
    assert.equal(target.variable.length, 2);
  });
  test('SYNC-U4 merging is idempotent and never changes existing rows (property)', () => {
    const app = loadApp();
    const amount = fc.integer({ min: 1, max: 10_000_000 }).map(p => (p / 100).toFixed(2));
    const row = fc.record({ id: fc.stringMatching(/^[a-z0-9]{1,6}$/), amount, sec: fc.constantFrom('Variable', 'Fixed', 'Semi Fixed', 'Unexpected', 'variable', ' fixed ', 'Other') });
    fc.assert(fc.property(fc.uniqueArray(row, { selector: r => r.id, maxLength: 8 }), fc.array(fc.record({ amount }), { maxLength: 5 }), fc.integer({ min: 1, max: 4 }), (rows, existing, times) => {
      const target = month({ variable: existing.map((e, i) => ({ _id: 'e' + i, source: 'x', amount: e.amount, status: 'Paid' })) });
      const orig = clone(target.variable);
      const src = rows.map(r => staged('n' + r.id, r.amount, { targetSection: r.sec }));
      for (let i = 0; i < times; i++) app.mergeStagedInto(target, clone(src), 'December 2026', 0);
      // existing rows first and unchanged
      assert.deepEqual(target.variable.slice(0, orig.length), orig);
      // each entry exactly once overall, with its amount
      const carried = ['fixed', 'semifixed', 'variable', 'unexpected'].flatMap(k => target[k] || []).filter(r => r._carriedFromId);
      assert.deepEqual(carried.map(r => r._carriedFromId).sort(), src.map(r => r._id).sort());
      src.forEach(s => assert.equal(carried.find(c => c._carriedFromId === s._id).amount, s.amount));
    }), { numRuns: 300 });
  });
});

describe('SYNC protocol (syncNextMonthOnce) against an in-memory Drive', () => {
  test('SYNC-U5 existing January (with its own records) gets the entry without being opened; December marked Migrated after', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 5000, { accountUsed: 'SBI' })] }));
    d.put(JAN, month({ variable: [{ _id: 'j1', source: 'Rent top-up', amount: '700', status: 'Paid' }] }));
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    const jan = d.content(JAN);
    assert.equal(jan.variable.length, 2);
    assert.deepEqual(jan.variable[0], { _id: 'j1', source: 'Rent top-up', amount: '700', status: 'Paid' });
    assert.equal(jan.variable[1].amount, '5000'); assert.equal(jan.variable[1].accountUsed, 'SBI'); assert.equal(jan.variable[1].status, 'Pending');
    assert.equal(d.content(DEC).nextmonth[0].status, 'Migrated');
    // order: January written and re-read before December is written
    const ops = d.ops.join(' ');
    assert.ok(ops.lastIndexOf('upload:' + JAN) < ops.lastIndexOf('download:' + JAN) && ops.lastIndexOf('download:' + JAN) < ops.lastIndexOf('upload:' + DEC), ops);
  });
  test('SYNC-U6 missing January is created from master.json with the entries in it (one create), December → January year rollover', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 99.99)] }));
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done'); assert.equal(r.created, true);
    assert.equal(d.byName(JAN).length, 1);
    const jan = d.content(JAN);
    assert.equal(jan._month, 'January'); assert.equal(jan._year, 2027);
    assert.equal(jan.fixed[0].source, 'Home Loan');                       // master template kept
    assert.equal(jan.variable[0].month, 'January');
    assert.equal(d.ops.filter(o => o.startsWith('create:')).length, 1);
  });
  test('SYNC-U7 January changed by another device between our read and write → re-read and merged on the newest version', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
    d.put(JAN, month());
    let once = true;
    const orig = app.driveGetFileMeta;
    app.driveGetFileMeta = async (id, label) => {
      // the version check right before our first write of January: the other device saves first
      if (once && label === JAN && d.ops.filter(o => o === 'download:' + JAN).length === 1) { once = false; d.touch(JAN, o => o.variable.push({ _id: 'other', source: 'Phone entry', amount: '42', status: 'Paid' })); }
      return orig(id, label);
    };
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    const jan = d.content(JAN);
    assert.deepEqual(jan.variable.map(v => v.source).sort(), ['Bill n1', 'Phone entry']);   // both kept
  });
  test('SYNC-U8 January that keeps changing → "conflict": nothing overwritten, December stays Staged', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
    d.put(JAN, month());
    const orig = app.driveGetFileMeta;
    let k = 0;
    app.driveGetFileMeta = async (id, label) => {
      if (label === JAN && d.ops.filter(o => o === 'download:' + JAN).length > k) { k++; d.touch(JAN, o => o.variable.push({ _id: 'o' + k, source: 'Other ' + k, amount: '1', status: 'Paid' })); }
      return orig(id, label);
    };
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'conflict');
    assert.equal(d.content(JAN).variable.filter(v => v._carriedFromId).length, 0);
    assert.equal(d.content(DEC).nextmonth[0].status, 'Staged');
    assert.equal(d.ops.filter(o => o === 'upload:' + JAN).length, 0);
  });
  test('SYNC-U9 under ANY single or repeated Drive failure (incl. lost responses), retrying until done never loses or duplicates an entry (property)', async () => {
    const kinds = ['list', 'meta', 'download', 'upload', 'create'];
    await fc.assert(fc.asyncProperty(
      fc.boolean(),                                                       // January exists?
      fc.uniqueArray(fc.integer({ min: 1, max: 999999 }), { minLength: 1, maxLength: 4 }),
      fc.array(fc.record({ kind: fc.constantFrom(...kinds), file: fc.constantFrom(DEC, JAN, 'master.json'), how: fc.constantFrom('before', 'after') }), { maxLength: 6 }),
      async (janExists, amounts, faults) => {
        const app = loadApp();
        const queue = [...faults];
        const d = fakeDrive(app, { fail: (kind, name) => {
          const i = queue.findIndex(f => f.kind === kind && f.file === name);
          if (i < 0) return null;
          const f = queue.splice(i, 1)[0];
          return (kind === 'upload' || kind === 'create') ? f.how : 'before';
        } });
        const rows = amounts.map((a, i) => staged('n' + i, (a / 100).toFixed(2)));
        const dec = d.put(DEC, month({ nextmonth: rows }));
        if (janExists) d.put(JAN, month({ variable: [{ _id: 'j1', source: 'Kept', amount: '1.00', status: 'Paid' }] }));
        let r = { state: 'x' };
        for (let i = 0; i < 12 && r.state !== 'done' && r.state !== 'none'; i++) {
          try { r = await app.syncNextMonthOnce(decSrc(dec)); } catch (_) { r = { state: 'error' }; }
          // invariant at EVERY step: a December row is Migrated only if January holds it
          const janNow = d.byName(JAN);
          const decRows = d.content(DEC).nextmonth;
          decRows.filter(x => x.status === 'Migrated').forEach(x => {
            assert.ok(janNow.some(f => f.obj.variable.some(v => v._carriedFromId === x._id)), 'Migrated before January had it: ' + x._id);
          });
        }
        // 'none' = an earlier attempt finished the work but its last response was lost
        assert.ok(r.state === 'done' || r.state === 'none', r.state);
        const jans = d.byName(JAN);
        assert.equal(jans.length, 1, 'exactly one January file');
        const v = jans[0].obj.variable;
        if (janExists) assert.deepEqual(v[0], { _id: 'j1', source: 'Kept', amount: '1.00', status: 'Paid' });
        const carried = v.filter(x => x._carriedFromId);
        assert.deepEqual(carried.map(x => x._carriedFromId).sort(), rows.map(x => x._id).sort(), 'each entry exactly once');
        rows.forEach(s => assert.equal(carried.find(c => c._carriedFromId === s._id).amount, s.amount));
        assert.ok(d.content(DEC).nextmonth.every(x => x.status === 'Migrated'));
      }), { numRuns: 400 });
  });
  test('SYNC-U10 a create whose response is lost is never repeated: the file is found by listing again', async () => {
    const app = loadApp(); let first = true;
    const d = fakeDrive(app, { fail: kind => (kind === 'create' && first ? (first = false, 'after') : null) });
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    assert.equal(d.byName(JAN).length, 1);
    assert.equal(d.ops.filter(o => o.startsWith('create:')).length, 1);
    assert.equal(d.content(JAN).variable.length, 1);
  });
  test('SYNC-U11 nothing Staged → no Drive writes at all', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [{ ...staged('n1', 10), status: 'Migrated' }] }));
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'none');
    assert.equal(d.ops.filter(o => /^(upload|create)/.test(o)).length, 0);
    assert.equal(d.byName(JAN).length, 0);                                // no unrelated future file
  });
  test('SYNC-U12 December changed elsewhere while syncing → January done, December re-read and marked on its newest version', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
    d.put(JAN, month());
    let done = false; const orig = app.driveUploadJson;
    app.driveUploadJson = async (id, obj, name) => {
      const r = await orig(id, obj, name);
      if (!done && name === JAN) { done = true; d.touch(DEC, o => o.income = [{ _id: 'i1', source: 'Bonus', amount: '9', status: 'Paid' }]); }
      return r;
    };
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    const decNow = d.content(DEC);
    assert.equal(decNow.income[0].source, 'Bonus');                       // the other device's edit kept
    assert.equal(decNow.nextmonth[0].status, 'Migrated');
  });
});

describe('SYNC month boundaries', () => {
  test('SYNC-U13 next month of every month, incl. December → January and leap-year February', () => {
    const app = loadApp();
    const next = (month, year) => { const m = app.monthAfter({ month, year }); return app.monthFileNameOf(m); };
    assert.equal(next(11, 2026), 'January-2027_Salary_Tracker.json');
    assert.equal(next(0, 2028), 'February-2028_Salary_Tracker.json');
    assert.equal(next(1, 2028), 'March-2028_Salary_Tracker.json');      // leap year: no day arithmetic involved
    assert.equal(next(1, 2027), 'March-2027_Salary_Tracker.json');
    for (let m = 0; m < 11; m++) assert.equal(app.monthAfter({ month: m, year: 2030 }).month, m + 1);
    assert.equal(app.monthLabel(app.monthAfter({ month: 11, year: 2099 })), 'January 2100');
  });
  test('SYNC-U14 a synced row is named for the TARGET month (Dec 2026 → "January", Feb 2028 → "March")', async () => {
    for (const [m, y, name, label, want] of [[11, 2026, DEC, 'December 2026', 'January'], [1, 2028, 'February-2028_Salary_Tracker.json', 'February 2028', 'March']]) {
      const app = loadApp(); const d = fakeDrive(app);
      const id = d.put(name, month({ nextmonth: [staged('n1', 1)] }));
      const r = await app.syncNextMonthOnce({ month: { month: m, year: y }, fileId: id, name, seq: -1 });
      assert.equal(r.state, 'done');
      const target = d.content(app.monthFileNameOf(app.monthAfter({ month: m, year: y })));
      assert.equal(target.variable[0].month, want);
      assert.equal(target.variable[0]._carriedFrom, label);
    }
  });
});

describe('SYNC review fixes', () => {
  test('SYNC-U15 signing out or switching account mid-sync stops it before any write', async () => {
    for (const change of [app => app.__set('signedIn', false), app => app.__set('signedInEmail', 'someone.else@example.com')]) {
      const app = loadApp(); const d = fakeDrive(app);
      const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
      d.put(JAN, month());
      const orig = app.driveDownloadText;
      app.driveDownloadText = async (id, label) => { const t = await orig(id, label); if (label === JAN) change(app); return t; };
      await assert.rejects(app.syncNextMonthOnce(decSrc(dec)), /signed out or changed Google account/);
      assert.equal(d.ops.filter(o => /^(upload|create)/.test(o)).length, 0);
      assert.equal(d.content(DEC).nextmonth[0].status, 'Staged');
    }
  });
  test('SYNC-U16 a master.json carrying _carriedSourceIds (copied from a month) does not block a new month\'s entries', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    d.master._carriedSourceIds = ['n1'];
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 10)] }));
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    assert.equal(d.content(JAN).variable.length, 1);
  });
  test('SYNC-U17 a row edited on screen while it was being synced is reported (next month has the saved values)', () => {
    const app = loadApp();
    const row = staged('n1', 5000);
    app.__set('currentFileId', 'dec'); app.__set('currentFileRev', { headRevisionId: 'r1' });
    app.__set('data', { nextmonth: [{ ...row, amount: '6000' }, staged('n2', 7)] });
    const src = { fileId: 'dec', seq: app.__get('loadSeq') };
    const mark = { base: { meta: { headRevisionId: 'r1' } }, meta: { headRevisionId: 'r2', modifiedTime: 't' } };
    const synced = new Map([['n1', app.syncedContent(row)], ['n2', app.syncedContent(staged('n2', 7))]]);
    const edited = app.applySourceMigrated(src, mark, new Set(['n1', 'n2']), synced);
    assert.deepEqual(Array.from(edited), ['Bill n1']);
    assert.ok(app.__get('data').nextmonth.every(r => r.status === 'Migrated'));
  });
  test('SYNC-U18 Drive version of a stale month: a carried row deleted here (old file without _carriedSourceIds) is not brought back', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const loaded = month({ variable: [{ _id: 'v1', source: 'Carried', amount: '999', status: 'Pending', _carriedFromId: 'nextmonth_old' }] });   // pre-_carriedSourceIds file
    const id = d.put(JAN, loaded);
    app.__set('currentFileId', id);                                       // January is the open month
    app.loadDataFromObject(clone(loaded));
    app.__set('data', { ...app.__get('data'), variable: [] });             // the user deletes the carried row here
    d.touch(JAN, o => o.income.push({ _id: 'i9', source: 'Other device', amount: '1', status: 'Paid' }));
    const { kept } = await app.keepCarriedFromDrive(id, JAN);
    assert.equal(kept, 0);
    assert.equal(app.__get('data').variable.length, 0);
    // …but a row synced into January on Drive since it was loaded IS kept
    d.touch(JAN, o => { o.variable.push({ _id: 'v2', source: 'New sync', amount: '5', status: 'Pending', _carriedFromId: 'nextmonth_new' }); o._carriedSourceIds = ['nextmonth_new']; });
    assert.equal((await app.keepCarriedFromDrive(id, JAN)).kept, 1);
    assert.deepEqual(app.__get('data').variable.map(r => r.source), ['New sync']);
  });
});

describe('SYNC second review fixes', () => {
  test('SYNC-U19 a Staged row edited on another device after its values were synced: still marked (it is in January) but reported', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const dec = d.put(DEC, month({ nextmonth: [staged('n1', 100)] }));
    d.put(JAN, month());
    const orig = app.driveUploadJson; let once = true;
    app.driveUploadJson = async (id, obj, name) => {
      const r = await orig(id, obj, name);
      if (once && name === JAN) { once = false; d.touch(DEC, o => { o.nextmonth[0].amount = '150'; }); }   // the other device edits it
      return r;
    };
    const r = await app.syncNextMonthOnce(decSrc(dec));
    assert.equal(r.state, 'done');
    assert.deepEqual(Array.from(r.mark.changed), ['Bill n1']);
    assert.equal(d.content(JAN).variable[0].amount, '100');
    assert.equal(d.content(DEC).nextmonth[0].status, 'Migrated');
  });
  test('SYNC-U20 the stale-tab protection changes nothing if the month was switched while it read Drive', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const id = d.put(JAN, month({ variable: [{ _id: 'v2', source: 'Synced', amount: '5', status: 'Pending', _carriedFromId: 'nextmonth_new' }], _carriedSourceIds: ['nextmonth_new'] }));
    app.__set('currentFileId', id);
    app.loadDataFromObject(month());
    const seq = app.__get('loadSeq');
    const orig = app.driveDownloadText;
    app.driveDownloadText = async (fid, label) => { const t = await orig(fid, label); app.__set('loadSeq', seq + 1); app.loadDataFromObject(month()); return t; };   // switched to February meanwhile
    const r = await app.keepCarriedFromDrive(id, JAN, seq);
    assert.equal(r.kept, 0);
    assert.equal(app.__get('data').variable.length, 0);
    assert.equal(app.__get('monthExtras')._carriedSourceIds, undefined);
  });
  test('SYNC-U21 the stale-tab protection fails loudly (throws) when the Drive version cannot be read', async () => {
    const app = loadApp(); const d = fakeDrive(app, { fail: kind => (kind === 'download' ? 'before' : null) });
    const id = d.put(JAN, month());
    app.__set('currentFileId', id);
    await assert.rejects(app.keepCarriedFromDrive(id, JAN));
  });
});

describe('SYNC third review note', () => {
  test('SYNC-U22 a damaged Drive copy does not block saving: nothing to keep, flagged as damaged', async () => {
    const app = loadApp(); const d = fakeDrive(app);
    const id = d.put(JAN, { variable: 'garbage' });
    app.__set('currentFileId', id);
    app.loadDataFromObject(month());
    const r = await app.keepCarriedFromDrive(id, JAN);
    assert.equal(r.kept, 0); assert.equal(r.damaged, true);
    assert.equal(app.__get('data').variable.length, 0);
  });
});

