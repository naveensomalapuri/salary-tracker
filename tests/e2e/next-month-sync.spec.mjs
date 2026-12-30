// Automatic Next Month sync: saving month M puts its Staged Next Month entries into month M+1's
// Drive file WITHOUT opening M+1. Real UI against the fake Drive (synthetic data; this is NOT
// proof of real Google Drive behaviour). "Today" is 4 March 2026, so M = March, M+1 = April.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MAR = 'March-2026_Salary_Tracker.json';
const APR = 'April-2026_Salary_Tracker.json';
const DEC = 'December-2026_Salary_Tracker.json';
const JAN = 'January-2027_Salary_Tracker.json';

async function pick(page, short, yearDelta = 0) {
  await page.locator('[title="Change Month"]').click();
  for (let i = 0; i < Math.abs(yearDelta); i++) await page.locator(`.year-btn[title="${yearDelta > 0 ? 'Next' : 'Previous'} year"]`).click();
  await page.locator('.month-chip', { hasText: short }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
}
async function loadMonth(page, app) {
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
  await app.waitLoaded();
}
async function addRow(page, app, tab, fields, { master } = {}) {
  await app.tab(tab);
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  for (const [name, value] of Object.entries(fields)) {
    const el = form.locator(`[name="${name}"]`);
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(value); else await el.fill(value);
  }
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  if (master !== undefined) await app.confirm(master, 'Also add to Master?');
  await expect(page.locator('#addRowModal')).not.toHaveClass(/open/);
}
const addNext = (page, app, source, amount, target = 'Variable') => addRow(page, app, 'Next Month', { source, amount, targetSection: target });
const toast = page => page.locator('#toast');
// Save, then wait until the whole save (and any sync it starts) has finished
async function save(page) {
  await page.locator('#saveBtn').click();
  await expect(page.locator('#saveBtn')).toBeEnabled();
  await expect(page.locator('#saveBtn .spinner')).toHaveCount(0);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
}
const carriedIn = (f, source) => ['fixed', 'semifixed', 'variable', 'unexpected'].flatMap(k => f?.[k] || []).filter(r => r.source === source && r._carriedFromId);
const opened = (drive, name) => drive.log.filter(l => l.kind === 'download' && l.name === name).length;

async function start(page, drive, app, { april } = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  if (april) drive.put(APR, april);
  await app.open(); await app.signIn(); await app.waitLoaded();
}

// ── Primary user requirement ──────────────────────────────────────────────
test('SYNC-01 April already exists: saving March updates April\'s file without opening April; April\'s records kept; March marked Migrated', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: { ...masterTemplate(), variable: [{ _id: 'a1', source: 'April groceries', amount: '1200', status: 'Paid' }] } });
  await addNext(page, app, 'Electricity', '5000');
  await save(page);
  await expect(toast(page)).toContainText('March saved. 1 Next Month entry synced to April.');
  const apr = drive.content(APR);
  expect(carriedIn(apr, 'Electricity')).toHaveLength(1);
  expect(carriedIn(apr, 'Electricity')[0]).toMatchObject({ amount: '5000', status: 'Pending', _carriedFrom: 'March 2026' });
  expect(apr.variable[0]).toEqual({ _id: 'a1', source: 'April groceries', amount: '1200', status: 'Paid' });
  expect(drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  expect(drive.byName(APR)).toHaveLength(1);
  await expect(page.locator('#monthDisplay')).toHaveText('March 2026');   // April was never opened
  // the open March shows them Migrated, and the next Save asks nothing (its version is known)
  await app.tab('Next Month');
  await expect(page.locator('#content select.status-migrated, #content .status-migrated').first()).toBeVisible();
  await addRow(page, app, 'Variable', { source: 'Tea', amount: '20' }, { master: false });
  await save(page);
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
  expect(carriedIn(drive.content(APR), 'Electricity')).toHaveLength(1);
});

test('SYNC-02 April has no file: saving March creates it from master.json with the entry (one file); opening April later adds nothing twice', async ({ page, drive, app }) => {
  await start(page, drive, app);
  await addNext(page, app, 'Insurance', '2500.50', 'Fixed');
  await save(page);
  await expect(toast(page)).toContainText('synced to April (its file was created)');
  expect(drive.byName(APR)).toHaveLength(1);
  const apr = drive.content(APR);
  expect(apr._month).toBe('April'); expect(apr._year).toBe(2026);
  expect(apr.fixed.map(r => r.source)).toEqual(['Home Loan', 'Insurance']);     // master template + entry
  expect(apr.fixed[1]).toMatchObject({ amount: drive.content(MAR).nextmonth[0].amount, status: 'Pending' });   // amount exactly as saved in March
  await pick(page, 'Apr'); await loadMonth(page, app);
  await page.waitForTimeout(400);
  expect(carriedIn(drive.content(APR), 'Insurance')).toHaveLength(1);
  expect(drive.byName(APR)).toHaveLength(1);
});

test('SYNC-03 several entries to several sections, saved twice and double-clicked: each appears exactly once', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Phone bill', '799', 'Variable');
  await addNext(page, app, 'Car repair', '4500', 'Unexpected');
  await addNext(page, app, 'Gym', '1500', 'Bills & Utilities');
  await page.locator('#saveBtn').dblclick();
  await expect(page.locator('#saveBtn')).toBeEnabled();
  await expect.poll(() => drive.content(MAR).nextmonth.every(r => r.status === 'Migrated')).toBe(true);
  for (const n of ['20', '30']) {                                       // two more Saves (Save shows only with changes)
    await addRow(page, app, 'Variable', { source: 'Tea ' + n, amount: n }, { master: false });
    await save(page);
  }
  const apr = drive.content(APR);
  expect(carriedIn(apr, 'Phone bill')).toHaveLength(1);
  expect(carriedIn(apr, 'Car repair')).toHaveLength(1);
  expect(carriedIn(apr, 'Gym')).toHaveLength(1);
  expect(apr.unexpected.map(r => r.source)).toEqual(['Car repair']);
  expect(apr.semifixed.map(r => r.source)).toEqual(['Rent', 'Gym']);
});

test('SYNC-04 two genuine entries with the same name and amount are both synced (not merged as duplicates)', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Electricity', '3000');
  await addNext(page, app, 'Electricity', '3000');
  await save(page);
  await expect(toast(page)).toContainText('2 Next Month entries synced to April');
  expect(carriedIn(drive.content(APR), 'Electricity')).toHaveLength(2);
});

test('SYNC-05 December 2026 → January 2027: Electricity ₹3,000 on SBI keeps its account; January counts it once as Pending; December totals unchanged', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(DEC, { ...masterTemplate(), variable: [{ _id: 'd1', source: 'Dec shopping', amount: '1000', status: 'Paid', accountUsed: 'SBI' }],
    nextmonth: [{ _id: 'nextmonth_e1', source: 'Electricity', amount: '3000', targetSection: 'Variable', status: 'Staged', accountUsed: 'SBI', paymentMode: 'UPI' }] });
  drive.put(JAN, { ...masterTemplate(), variable: [{ _id: 'j1', source: 'Jan fuel', amount: '2000', status: 'Paid', accountUsed: 'SBI' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await pick(page, 'Dec'); await loadMonth(page, app);
  const decBefore = await app.dashText();
  await addRow(page, app, 'Variable', { source: 'Snacks', amount: '50', status: 'Paid' }, { master: false });
  await save(page);
  await expect(toast(page)).toContainText('December saved. 1 Next Month entry synced to January.');
  const e = carriedIn(drive.content(JAN), 'Electricity');
  expect(e).toHaveLength(1);
  expect(e[0]).toMatchObject({ amount: '3000', accountUsed: 'SBI', paymentMode: 'UPI', status: 'Pending', month: 'January' });
  // December: Next Month is excluded from its totals before and after
  await app.tab('Dashboard');
  expect(decBefore).toMatch(/Total Expenses \(Paid\)\s*₹1,000\.00/);
  await expect(page.locator('#content')).toContainText(/Total Expenses \(Paid\)\s*₹1,050\.00/);
  // January: the entry counts once, as Pending (not Paid); SBI paid stays ₹2,000
  await pick(page, 'Jan', 1); await loadMonth(page, app);
  await page.waitForTimeout(300);
  const jan = await app.dashText();
  expect(jan).toMatch(/Total Expenses \(Paid\)\s*₹2,000\.00/);
  expect(jan).toMatch(/Total Expenses\s*₹2,000\.00\s*₹3,000\.00/);   // breakdown total row: Paid, Pending
  expect(carriedIn(drive.content(JAN), 'Electricity')).toHaveLength(1);
});

// ── Failures and recovery ─────────────────────────────────────────────────
test('SYNC-06 writing April fails: March is saved, the entry stays Staged and safe, "Sync now" finishes it once', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  drive.beforeUpdate = f => { if (f && f.name === MAR) { drive.beforeUpdate = null; drive.failNext = { kind: 'upload', status: 500 }; } };   // the upload after March's save = April's
  await save(page);
  await expect(toast(page)).toContainText('April 2026 sync is pending');
  await expect(toast(page)).toContainText('Your entries are safe (still Staged in March)');
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(0);
  expect(drive.content(MAR).nextmonth[0].status).toBe('Staged');
  await app.tab('Next Month');
  const banner = page.locator('#content .next-sync');
  await expect(banner).toContainText('April 2026 sync is pending');
  await banner.getByRole('button', { name: 'Sync now' }).click();
  await expect(toast(page)).toContainText('1 Next Month entry synced to April');
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(1);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
});

test('SYNC-07 saving March itself fails: nothing is synced and the entry stays unsaved on screen', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  drive.failNext = { kind: 'upload', status: 500 };
  await page.locator('#saveBtn').click();
  await expect(toast(page)).toContainText('Save error');
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(0);
  expect(drive.content(MAR).nextmonth || []).toHaveLength(0);
  await save(page);
  await expect.poll(() => carriedIn(drive.content(APR), 'Late bill').length).toBe(1);
});

test('SYNC-08 marking March Migrated fails after April was written: April keeps one copy; the next Save finishes without a duplicate', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  // uploads in order: March (save), April (sync), March (mark) — fail the third
  drive.beforeUpdate = f => { if (f && f.name === APR) { drive.beforeUpdate = null; drive.failNext = { kind: 'upload', status: 500 }; } };
  await save(page);
  await expect(toast(page)).toContainText(/sync is pending|still show Staged/);
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(1);
  expect(drive.content(MAR).nextmonth[0].status).toBe('Staged');
  await addRow(page, app, 'Variable', { source: 'Tea', amount: '20' }, { master: false });
  await save(page);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(1);
  // and opening April adds nothing either
  await pick(page, 'Apr'); await loadMonth(page, app); await page.waitForTimeout(400);
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(1);
});

test('SYNC-09 Drive errors 403 / 404 / 429 / 503 while reading April: sync pending, nothing lost or duplicated; retry completes', async ({ page, drive, app }) => {
  test.setTimeout(90000);
  await start(page, drive, app, { april: masterTemplate() });
  for (const [i, status] of [403, 404, 429, 503].entries()) {
    await addNext(page, app, 'Bill ' + status, String(100 + i));
    const before = opened(drive, APR);
    drive.failNext = { kind: 'download', status, times: Infinity };
    await save(page);
    await expect(toast(page)).toContainText('sync is pending');
    drive.failNext = null;
    expect(opened(drive, APR)).toBe(before);
    expect(carriedIn(drive.content(APR), 'Bill ' + status)).toHaveLength(0);
  }
  await app.tab('Next Month');
  await page.locator('#content .next-sync').getByRole('button', { name: 'Sync now' }).click();
  await expect(toast(page)).toContainText('4 Next Month entries synced to April');
  for (const status of [403, 404, 429, 503]) expect(carriedIn(drive.content(APR), 'Bill ' + status)).toHaveLength(1);
});

test('SYNC-10 page reloaded while the sync is waiting on April: nothing is lost; the next Save finishes exactly once', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  const release = drive.hold('download');
  // hold only once March is saved (its own save doesn't download)
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MAR).nextmonth?.length || 0).toBe(1);
  page.once('dialog', d => d.accept());                                      // "leave page?" while syncing
  await page.reload({ waitUntil: 'commit' }).catch(() => {});
  release();
  await app.signIn(); await app.waitLoaded();
  expect(['Staged', 'Migrated']).toContain(drive.content(MAR).nextmonth[0].status);
  expect(carriedIn(drive.content(APR), 'Late bill').length).toBeLessThanOrEqual(1);
  await app.tab('Next Month');
  const banner = page.locator('#content .next-sync');
  if (await banner.count()) { await banner.getByRole('button', { name: 'Sync now' }).click(); await expect(toast(page)).toContainText('synced to April'); }
  await expect.poll(() => carriedIn(drive.content(APR), 'Late bill').length).toBe(1);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
});

test('SYNC-11 the Google session expires (401) during the sync: March is saved, the entry stays Staged, nothing is written to April', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  drive.beforeUpdate = f => { if (f && f.name === MAR) { drive.beforeUpdate = null; drive.failNext = { kind: 'list', status: 401 }; } };
  await save(page);
  await expect(toast(page)).toContainText(/sync is pending|session/i);
  expect(drive.content(MAR).nextmonth[0].status).toBe('Staged');
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(0);
});

// ── Other tabs / devices ──────────────────────────────────────────────────
test('SYNC-12 April open in another tab: its later Save (even "replace") keeps the entry synced in meanwhile', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: { ...masterTemplate(), variable: [{ _id: 'a1', source: 'April groceries', amount: '1200', status: 'Paid' }] } });
  await pick(page, 'Apr'); await loadMonth(page, app);                     // this tab = the stale April
  // meanwhile another device saves March and its sync adds an entry to April
  drive.touch(APR, o => { o.variable.push({ _id: 'variable_x', source: 'Synced elsewhere', amount: '777', status: 'Pending', _carriedFrom: 'March 2026', _carriedFromId: 'nextmonth_9' }); o._carriedSourceIds = ['nextmonth_9']; });
  await addRow(page, app, 'Variable', { source: 'Local edit', amount: '10' }, { master: false });
  await page.locator('#saveBtn').click();
  await expect(toast(page)).toContainText('1 Next Month entry synced into this month from another device was added here');
  await app.confirm(true, 'File changed on Drive');                          // the user chooses "replace"
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  const apr = drive.content(APR);
  expect(apr.variable.map(r => r.source).sort()).toEqual(['April groceries', 'Local edit', 'Synced elsewhere']);
  expect(apr._carriedSourceIds).toContain('nextmonth_9');
  // reloading: the entry is still there, once
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await pick(page, 'Apr'); await loadMonth(page, app); await page.waitForTimeout(300);
  expect(carriedIn(drive.content(APR), 'Synced elsewhere')).toHaveLength(1);
});

test('SYNC-13 April changed on another device between the sync\'s read and write: both the other device\'s entry and the synced one are kept', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  let armed = true;
  // the first April upload attempt finds April changed (the other device saved it just before)
  const origLog = drive.log.push.bind(drive.log);
  drive.log.push = entry => {
    // synchronously, before this download is answered: the sync's version (read just before) is
    // now older than April → its version check must refuse the write and re-read. (A save landing
    // AFTER that check and before the write is the residual Drive race — see the design doc.)
    if (armed && entry.kind === 'download' && entry.name === APR) { armed = false; drive.touch(APR, o => o.variable.push({ _id: 'p1', source: 'Phone entry', amount: '42', status: 'Paid' })); }
    return origLog(entry);
  };
  await save(page);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  const apr = drive.content(APR);
  expect(carriedIn(apr, 'Late bill')).toHaveLength(1);
  expect(apr.variable.filter(r => r.source === 'Phone entry')).toHaveLength(1);
  expect(opened(drive, APR)).toBeGreaterThanOrEqual(3);                     // read, re-read after the change, confirm
});

test('SYNC-14 a month with no Staged entries creates or changes no other month', async ({ page, drive, app }) => {
  await start(page, drive, app);
  await addRow(page, app, 'Variable', { source: 'Tea', amount: '20' }, { master: false });
  await save(page);
  await expect(toast(page)).toContainText('Saved to Google Drive!');
  expect(drive.byName(APR)).toHaveLength(0);
  expect(drive.log.filter(l => l.kind === 'update' && l.name !== MAR)).toHaveLength(0);
});

// ── Review fixes ──────────────────────────────────────────────────────────
test('SYNC-15 opening April while the sync is still writing it: April is read after the sync, so the entry shows at once', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  const release = drive.hold('download');                                    // the sync's read of March/April waits
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MAR).nextmonth?.length || 0).toBe(1);   // March saved, sync started
  await pick(page, 'Apr');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
  release();
  await app.waitLoaded();
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  await app.tab('Variable');
  await expect(page.locator('#content tr[data-id], #content .row-card[data-id]')).toHaveCount(1);   // the synced row, on screen
  expect(carriedIn(drive.content(APR), 'Late bill')).toHaveLength(1);
  await expect(app.row(carriedIn(drive.content(APR), 'Late bill')[0]._id)).toHaveCount(1);   // exactly the synced row
});

test('SYNC-16 switching month while March is still uploading: the sync still runs for March → April', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await addNext(page, app, 'Late bill', '450');
  let go; const gate = new Promise(r => { go = r; });
  drive.beforeUpdate = async f => { if (f && f.name === MAR) { drive.beforeUpdate = null; await gate; } };
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'meta').length).toBeGreaterThan(0);
  await page.waitForTimeout(200);
  await pick(page, 'Feb');                                                   // leaves March mid-upload
  go();
  await expect.poll(() => carriedIn(drive.content(APR), 'Late bill').length).toBe(1);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
});

// ── Second review fixes ───────────────────────────────────────────────────
test('SYNC-17 a sync landing while the stale tab\'s "File changed on Drive" question is open is not lost by answering Yes', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: { ...masterTemplate(), variable: [{ _id: 'a1', source: 'April groceries', amount: '1200', status: 'Paid' }] } });
  await pick(page, 'Apr'); await loadMonth(page, app);                     // this tab = the stale April
  drive.touch(APR, o => o.income = [{ _id: 'i1', source: 'Phone income', amount: '10', status: 'Paid' }]);   // other device saves April
  await addRow(page, app, 'Variable', { source: 'Local edit', amount: '10' }, { master: false });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#confirmModal')).toHaveClass(/open/);
  // while the question is open, another tab's sync adds an entry to April
  drive.touch(APR, o => { o.variable.push({ _id: 'variable_s', source: 'Synced meanwhile', amount: '777', status: 'Pending', _carriedFrom: 'March 2026', _carriedFromId: 'nextmonth_s' }); o._carriedSourceIds = ['nextmonth_s']; });
  await app.confirm(true, 'File changed on Drive');
  // asked again about the newer version, and the synced entry was added here first
  await expect(page.locator('#confirmModal')).toContainText('changed on Drive again');
  await app.confirm(true, 'File changed on Drive');
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  const apr = drive.content(APR);
  expect(apr.variable.map(r => r.source).sort()).toEqual(['April groceries', 'Local edit', 'Synced meanwhile']);
  expect(apr._carriedSourceIds).toContain('nextmonth_s');
});

test('SYNC-18 the stale tab cannot read the changed Drive version: nothing is saved and the user is told (synced entries never dropped blindly)', async ({ page, drive, app }) => {
  await start(page, drive, app, { april: masterTemplate() });
  await pick(page, 'Apr'); await loadMonth(page, app);
  drive.touch(APR, o => { o.variable.push({ _id: 'variable_s', source: 'Synced elsewhere', amount: '777', status: 'Pending', _carriedFromId: 'nextmonth_s' }); o._carriedSourceIds = ['nextmonth_s']; });
  await addRow(page, app, 'Variable', { source: 'Local edit', amount: '10' }, { master: false });
  drive.failNext = { kind: 'download', status: 500, times: Infinity };
  await page.locator('#saveBtn').click();
  await expect(toast(page)).toContainText('nothing was saved');
  drive.failNext = null;
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);           // the edit is still unsaved on screen
  expect(carriedIn(drive.content(APR), 'Synced elsewhere')).toHaveLength(1);
  expect(drive.content(APR).variable.map(r => r.source)).not.toContain('Local edit');
});
