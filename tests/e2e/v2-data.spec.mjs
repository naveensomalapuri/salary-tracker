// V2 data protection: restore from a backup file, forward-compatible month files.
// Fake Google Drive only — not proof of real Drive behaviour. All data is invented.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';
import { readFileSync } from 'node:fs';
const require_text = p => readFileSync(p, 'utf8');

const MARCH = 'March-2026_Salary_Tracker.json';
const month = (rows = {}, extra = {}) => ({ ...masterTemplate(), _month: 'March', _year: 2026, ...extra, ...rows });
const INCOME = [{ _id: 'i1', sno: 1, source: 'Employer', category: 'Salary', amount: '50000', status: 'Paid' }];
const VAR = [
  { _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', amount: '3000', status: 'Paid' },
  { _id: 'v2', sno: 2, source: 'Fuel', category: 'Transport', amount: '2000', status: 'Paid' }];

async function setup(drive, app, extra = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month({ income: INCOME, variable: VAR }, extra));
  await app.open(); await app.signIn(); await app.waitLoaded();
}
async function chooseBackup(page, obj, name = 'March-2026_Salary_Tracker.json') {
  await page.getByRole('button', { name: 'Settings' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Restore from a backup file/ }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)) });
}

test('RST-01 restore previews exact changes, applies only as unsaved changes, and Discard brings Drive data back', async ({ page, drive, app }) => {
  await setup(drive, app);
  const backup = month({ income: INCOME, variable: [
    { ...VAR[0], amount: '3500' },                                                     // changed
    { _id: 'v9', sno: 2, source: 'Pharmacy', category: 'Health', amount: '450.50', status: 'Paid' }] }); // added; v2 removed
  const before = JSON.stringify(drive.content(MARCH));
  await chooseBackup(page, backup);
  const modal = page.locator('#restoreModal');
  await expect(modal).toHaveClass(/open/);
  const varRow = modal.locator('tr', { hasText: 'Variable' });
  await expect(varRow).toContainText('+1 new'); await expect(varRow).toContainText('−1 removed'); await expect(varRow).toContainText('1 changed');
  // expenses paid now 5,000.00 → backup 3,950.50 (3,500 + 450.50): difference −1,049.50 (computed by hand)
  const exp = modal.locator('tr', { hasText: 'Expenses paid' });
  await expect(exp).toContainText('₹5,000.00'); await expect(exp).toContainText('₹3,950.50'); await expect(exp).toContainText('−₹1,049.50');
  await page.locator('#restoreConfirm').click();
  expect(await page.evaluate(() => [hasChanges, data.variable.map(r => r._id + ':' + r.amount)])).toEqual([true, ['v1:3500', 'v9:450.50']]);
  expect(JSON.stringify(drive.content(MARCH))).toBe(before);                           // Drive untouched
  await page.locator('#syncBar').getByRole('button', { name: 'Discard' }).click();
  await app.confirm(true);
  await expect.poll(() => page.evaluate(() => data.variable && data.variable.map(r => r._id + ':' + r.amount))).toEqual(['v1:3000', 'v2:2000']);
});

test('RST-02 invalid files are refused with a reason and change nothing', async ({ page, drive, app }) => {
  await setup(drive, app);
  for (const [content, reason] of [
    ['{ not json', /not valid JSON/],
    [{ hello: 'world' }, /no Salary Tracker sections/],
    [{ income: 'oops' }, /"income" must be a list/],
    [[1, 2, 3], /top level must be a JSON object/],
    [{ income: [{ source: 'x', amount: { nested: { deeper: [1] } } }] }, /row 1 contains a nested value/]]) {
    await chooseBackup(page, content, 'x.json');
    await expect(page.locator('#toast')).toContainText(reason);
    await expect(page.locator('#restoreModal')).not.toHaveClass(/open/);
    await page.evaluate(() => closeModal('settingsModal'));
  }
  expect(await page.evaluate(() => [hasChanges, data.variable.length])).toEqual([false, 2]);
});

test('RST-03 a backup from another month or with unreadable amounts is flagged; Cancel keeps everything', async ({ page, drive, app }) => {
  await setup(drive, app);
  await page.evaluate(() => { data.variable[0].amount = '3100'; markDirty(); });          // an unsaved edit
  const feb = { ...month({ variable: [{ _id: 'x', source: 'Odd', amount: '12abc', status: 'Paid' }] }), _month: 'February' };
  await chooseBackup(page, feb, 'February-2026_Salary_Tracker.json');
  const body = page.locator('#restoreBody');
  await expect(body).toContainText('from February 2026, but the open month is March 2026');
  await expect(body).toContainText("1 row has an amount that can't be read as money");
  await expect(body).toContainText('unsaved changes will be replaced');
  await page.locator('#restoreModal').getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => [hasChanges, data.variable.map(r => r.amount)])).toEqual([true, ['3100', '2000']]);
});

test('RST-04 restore then Save writes the backup rows; unknown top-level keys survive load → edit → save', async ({ page, drive, app }) => {
  await setup(drive, app, { _futureFeature: { keep: [1, 2] }, _created: '2026-03-01T00:00:00Z' });
  await page.evaluate(() => { data.variable[1].amount = '2100'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable[1].amount).toBe('2100');
  expect(drive.content(MARCH)._futureFeature).toEqual({ keep: [1, 2] });
  expect(drive.content(MARCH)._created).toBe('2026-03-01T00:00:00Z');
  // a restored backup's own extra keys replace the old ones, like its rows do
  await chooseBackup(page, month({ income: INCOME, variable: [VAR[0]] }, { _futureFeature: { keep: [3] } }));
  await page.locator('#restoreConfirm').click();
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r._id)).toEqual(['v1']);
  expect(drive.content(MARCH)._futureFeature).toEqual({ keep: [3] });
  expect(drive.content(MARCH)._month).toBe('March');
});

test('RST-05 switching month while the preview is open restores nothing', async ({ page, drive, app }) => {
  await setup(drive, app);
  await chooseBackup(page, month({ variable: [] }));
  await expect(page.locator('#restoreModal')).toHaveClass(/open/);
  await page.evaluate(() => { loadSeq++; });                                               // what a month switch does first
  await page.locator('#restoreConfirm').click();
  await expect(page.locator('#toast')).toContainText('nothing was restored');
  expect(await page.evaluate(() => [hasChanges, data.variable.length])).toEqual([false, 2]);
});

// ── Cross-device conflict protection (Drive v3 has no conditional write: check → ask) ──
const otherDeviceSaves = (drive, amount = '9999') => drive.touch(MARCH, c => { c.variable[0].amount = amount; });

test('CNF-01 a version saved from another device is never silently replaced: Save asks, No keeps it, the Drive copy can be downloaded', async ({ page, drive, app }) => {
  await setup(drive, app);
  otherDeviceSaves(drive);
  await page.evaluate(() => { data.variable[1].amount = '2100'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#confirmModalTitle')).toHaveText('File changed on Drive');
  const dl = page.waitForEvent('download');
  await page.locator('#confirmModal .conflict-download').click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^March-2026_Salary_Tracker_Drive-copy_\d{12}\.json$/);
  expect(JSON.parse(require_text(await file.path())).variable[0].amount).toBe('9999');
  await app.confirm(false);
  expect(drive.content(MARCH).variable.map(r => r.amount)).toEqual(['9999', '2000']);   // other device's version kept
  expect(await page.evaluate(() => hasChanges)).toBe(true);                             // our edit still unsaved
  // Yes = the user's explicit choice to replace it
  await page.locator('#saveBtn').click();
  await app.confirm(true, 'File changed on Drive');
  await expect.poll(() => drive.content(MARCH).variable.map(r => r.amount)).toEqual(['3000', '2100']);
});

test('CNF-02 no false alarms: our own consecutive saves and a metadata-only change (rename/share) do not ask', async ({ page, drive, app }) => {
  await setup(drive, app);
  for (const amt of ['2100', '2200']) {
    await page.evaluate(a => { data.variable[1].amount = a; markDirty(); }, amt);
    await page.locator('#saveBtn').click();
    await expect.poll(() => drive.content(MARCH).variable[1].amount).toBe(amt);
  }
  const f = drive.byName(MARCH)[0]; f.version += 1; f.modifiedTime = drive.tick();      // metadata-only: no new head revision
  await page.evaluate(() => { data.variable[1].amount = '2300'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable[1].amount).toBe('2300');
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
});

test('CNF-03 a save from another device landing while this month loads is detected (version read before content)', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month({ income: INCOME, variable: VAR }));
  await app.open();
  const release = drive.hold('download');
  await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'download' && l.name === MARCH)).toBe(true);
  otherDeviceSaves(drive, '7777');                                      // lands between our version read and our download
  release();
  await app.waitLoaded();
  await page.evaluate(() => { data.income[0].amount = '51000'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#confirmModalTitle')).toHaveText('File changed on Drive');
  await app.confirm(false);
});

test('CNF-04 coming back to the tab: an outside change is reported; Load latest only without unsaved edits', async ({ page, drive, app }) => {
  await setup(drive, app);
  otherDeviceSaves(drive, '4444');
  await page.evaluate(() => checkRemoteChange());
  const bar = page.locator('#remoteBar');
  await expect(bar).toBeVisible(); await expect(bar).toContainText('Updated on another device');
  await bar.getByRole('button', { name: 'Load latest' }).click();
  await expect.poll(() => page.evaluate(() => data.variable && data.variable[0].amount)).toBe('4444');
  await expect(bar).toBeHidden();
  // with unsaved edits: told, never reloaded
  otherDeviceSaves(drive, '5555');
  await page.evaluate(() => { data.variable[1].amount = '2500'; markDirty(); });
  await page.evaluate(() => checkRemoteChange());
  await expect(bar).toContainText('Your unsaved changes are still here');
  await expect(bar.getByRole('button', { name: 'Load latest' })).toBeHidden();
  expect(await page.evaluate(() => data.variable.map(r => r.amount))).toEqual(['4444', '2500']);
  // nothing changed elsewhere → no bar
  await page.locator('#saveBtn').click(); await app.confirm(true, 'File changed on Drive');
  await expect.poll(() => drive.content(MARCH).variable[1].amount).toBe('2500');
  await page.evaluate(() => checkRemoteChange());
  await expect(bar).toBeHidden();
});

test('CNF-05 carry-over never overwrites a previous month that was saved elsewhere meanwhile', async ({ page, drive, app }) => {
  const FEB = 'February-2026_Salary_Tracker.json';
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), _month: 'February', _year: 2026,
    nextmonth: [{ _id: 'n1', sno: 1, source: 'Gym fee', amount: '600', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(MARCH, month({ income: INCOME }));
  drive.beforeUpdate = f => { if (f.name === MARCH) drive.touch(FEB, c => { c.nextmonth.push({ _id: 'n2', source: 'Added on phone', amount: '50', status: 'Staged' }); }); };
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r.source)).toEqual(['Gym fee']);   // carried in and saved
  await expect(page.locator('#toast')).toContainText('nothing was overwritten');
  expect(drive.content(FEB).nextmonth.map(r => r.source)).toEqual(['Gym fee', 'Added on phone']);  // phone's change kept
  expect(drive.log.filter(l => l.kind === 'update' && l.name === FEB)).toEqual([]);
  // next load does not carry the same row twice
  drive.beforeUpdate = null;
  await page.reload(); await app.signIn(); await app.waitLoaded();
  expect(await page.evaluate(() => data.variable.filter(r => r.source === 'Gym fee').length)).toBe(1);
});

test('SET-01 Settings refuse IDs that are not Drive IDs (no query/URL injection); valid ones save', async ({ page, drive, app }) => {
  await setup(drive, app);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#cfgFolderId').fill("x' in parents or name contains '");
  await page.locator('#settingsModal').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText("Not saved — Destination Folder ID doesn't look right");
  const before = 'folder-id';                                                     // the fixture's configured folder
  expect(await page.evaluate(() => [DEST_FOLDER_ID, localStorage.getItem('st_folder_id')])).toEqual([before, before]);
  await page.locator('#cfgFolderId').fill('1AbCdEfGhIjKlMnOp_q-r');
  await page.locator('#settingsModal').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('Settings saved');
  expect(await page.evaluate(() => localStorage.getItem('st_folder_id'))).toBe('1AbCdEfGhIjKlMnOp_q-r');
});
