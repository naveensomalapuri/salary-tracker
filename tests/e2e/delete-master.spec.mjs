// P1 investigation: "deleting a row sometimes says master.json was not found".
// Fake Drive with two Google accounts ('me' owns the data, 'other' doesn't). Like real Drive,
// a file the signed-in account can't read answers 404 — "not found" does not prove it's missing.
// These are mocked-Drive tests: they do not prove real Google Drive behaviour.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
const monthFile = (rows = {}) => ({ ...masterTemplate(), ...rows, _month: 'March', _year: 2026 });

function seed(drive, { masterOwner = 'me' } = {}) {
  const master = masterTemplate();
  master.variable = [
    { sno: 1, source: 'Milk',  category: 'Food', amount: '', status: 'Pending' },
    { sno: 2, source: 'Bread', category: 'Food', amount: '', status: 'Pending' },
    { sno: 3, source: 'Eggs',  category: 'Food', amount: '', status: 'Pending' }];
  drive.put('master.json', master, { id: MASTER_ID, owner: masterOwner });
  drive.put(MARCH, monthFile({ variable: [
    { _id: 'v1', sno: 1, source: 'Milk',  category: 'Food', amount: '60', status: 'Paid' },
    { _id: 'v2', sno: 2, source: 'Bread', category: 'Food', amount: '40', status: 'Paid' },
    { _id: 'v3', sno: 3, source: 'Eggs',  category: 'Food', amount: '90', status: 'Paid' }] }));
}
const masterNames = drive => drive.content('master.json').variable.map(r => r.source);

test('DEL-01 session renewed into a DIFFERENT Google account during "Also delete from master?": refused clearly, nothing written, edits kept', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  // an hour later the session has expired; in Google's window the user ends up in another account
  await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; window.__fakeAccount = 'other'; });
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect(page.locator('#toast')).toContainText(/different Google account|someone\.else@example\.com/i, { timeout: 10_000 });
  await expect(page.locator('#toast')).not.toContainText(/master\.json not found/i);
  expect(masterNames(drive)).toEqual(['Milk', 'Bread', 'Eggs']);           // master untouched
  expect(await page.evaluate(() => [hasChanges, data.variable.map(r => r._id)])).toEqual([true, ['v2', 'v3']]);
  expect(await page.evaluate(() => accessToken)).not.toBe('fake-token-other');   // the other account's token is not adopted
  // reconnecting with the right account finishes normally
  await page.evaluate(() => { window.__fakeAccount = 'me'; });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r._id)).toEqual(['v2', 'v3']);
});

test('DEL-02 master.json ID not readable and ANOTHER master.json exists: never switched to or written silently', async ({ page, drive, app }) => {
  seed(drive, { masterOwner: 'other' });                                    // configured ID: 404 for this account
  const decoy = masterTemplate(); decoy.variable = [{ sno: 1, source: 'Milk', category: 'Old copy', amount: '', status: 'Pending' }];
  const decoyId = drive.put('master.json', decoy);                          // an unrelated copy this account owns
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect(page.locator('#toast')).toContainText(/can't be opened|cannot be opened|not accessible|isn't visible/i, { timeout: 10_000 });
  expect(drive.files.get(decoyId).content.variable).toHaveLength(1);       // the copy was NOT modified
  expect(await page.evaluate(() => MASTER_FILE_ID)).toBe(MASTER_ID);      // the setting was NOT silently changed
  expect(await page.evaluate(() => localStorage.getItem('st_master_id'))).not.toBe(decoyId);
  expect(await page.evaluate(() => hasChanges)).toBe(true);                // the month deletion stays visible & unsaved
});

test('DEL-03 a month file that 404s is not reported as "master.json not found"', async ({ page, drive, app }) => {
  seed(drive);
  drive.failNext = { kind: 'download', status: 404 };                        // the March file read fails
  await app.open(); await app.signIn();
  await expect(page.locator('#toast')).toContainText(/404/, { timeout: 10_000 });
  await expect(page.locator('#toast')).not.toContainText(/master\.json/i);
  await expect(page.locator('#toast')).toContainText(/March-2026_Salary_Tracker\.json|month file/i);
});

test('DEL-04 rapid deletes with "also from master": both rows leave master.json (no lost update)', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const release = drive.hold('download');                                    // the master download is slow…
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await app.deleteRow('v2');                                                 // …so the second delete starts while the first sync is in flight
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await page.waitForTimeout(300);
  release();
  await expect.poll(() => masterNames(drive), { timeout: 10_000 }).toEqual(['Eggs']);
  await page.waitForTimeout(1500);
  expect(masterNames(drive)).toEqual(['Eggs']);
});

test('DEL-05 403 on master.json is reported as access denied, never as missing; nothing is searched or switched', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  await page.route(`https://www.googleapis.com/drive/v3/files/${MASTER_ID}?*`, r =>
    r.request().url().includes('alt=media')
      ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The user does not have sufficient permissions', errors: [{ reason: 'insufficientFilePermissions' }] } }) })
      : r.fallback());
  const listsBefore = drive.log.filter(l => l.kind === 'list').length;
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect(page.locator('#toast')).toContainText(/403|access denied|permission/i, { timeout: 10_000 });
  await expect(page.locator('#toast')).not.toContainText(/not found/i);
  expect(drive.log.filter(l => l.kind === 'list').length).toBe(listsBefore);
  expect(masterNames(drive)).toEqual(['Milk', 'Bread', 'Eggs']);
});

test('DEL-06 transient 429/503 on the master download recovers; the row leaves master once', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  drive.failNext = { kind: 'download', status: 503, times: 2 };
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect.poll(() => masterNames(drive), { timeout: 10_000 }).toEqual(['Bread', 'Eggs']);
  drive.failNext = { kind: 'download', status: 429 };
  await app.deleteRow('v2');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect.poll(() => masterNames(drive), { timeout: 10_000 }).toEqual(['Eggs']);
});

test('DEL-07 master.json genuinely missing: clear message with a recovery path; nothing is created', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  drive.files.delete(MASTER_ID);                                             // removed from Drive after loading
  const filesBefore = drive.files.size;
  await app.tab('Variable');
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  await expect(page.locator('#toast')).toContainText(/Settings/i, { timeout: 10_000 });
  expect(drive.files.size).toBe(filesBefore);                                // not recreated
  expect(drive.log.filter(l => l.kind.startsWith('create')).length).toBe(0);
  expect(await page.evaluate(() => [hasChanges, data.variable.length])).toEqual([true, 2]);
  await page.locator('#saveBtn').click();                                    // the month change still saves
  await expect.poll(() => drive.content(MARCH).variable.map(r => r._id)).toEqual(['v2', 'v3']);
});

test('DEL-08 delete matrix: month only / cancel / save / refresh / switch month keep month and master consistent', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  // cancel: nothing changes
  await app.deleteRow('v3'); await app.confirm(false, 'Delete Row');
  expect(await page.evaluate(() => [hasChanges, data.variable.length])).toEqual([false, 3]);
  await app.tab('Variable');                                                  // re-render (closes the expanded mobile card)
  // month only (No to master): master untouched
  await app.deleteRow('v3'); await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  expect(masterNames(drive)).toEqual(['Milk', 'Bread', 'Eggs']);
  // save, refresh: the deletion persisted
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r._id)).toEqual(['v1', 'v2']);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  expect(await page.evaluate(() => data.variable.map(r => r._id))).toEqual(['v1', 'v2']);
  // delete then switch month without saving: the switch asks, and "No" keeps the deletion on screen
  await app.tab('Variable');
  await app.deleteRow('v2'); await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: 'Apr' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await app.confirm(false);
  expect(await page.evaluate(() => [hasChanges, data.variable.map(r => r._id)])).toEqual([true, ['v1']]);
  expect(drive.content(MARCH).variable.map(r => r._id)).toEqual(['v1', 'v2']);   // unsaved, not written
  expect(app.consoleErrors).toEqual([]);
});

test('DEL-09 Edit Master JSON with an unreadable ID: another master.json is used only after the user says yes', async ({ page, drive, app }) => {
  seed(drive, { masterOwner: 'other' });
  const decoy = masterTemplate(); decoy.variable = [{ sno: 1, source: 'Milk', category: 'Copy', amount: '', status: 'Pending' }];
  const decoyId = drive.put('master.json', decoy);
  await app.open(); await app.signIn(); await app.waitLoaded();
  // No: nothing changes, the error explains why
  page.evaluate(() => editMasterJson());
  await app.confirm(false, 'Use a different master.json?');
  await expect(page.locator('#toast')).toContainText(/can't be opened \(404\)/);
  expect(await page.evaluate(() => [MASTER_FILE_ID, localStorage.getItem('st_master_id')])).toEqual([MASTER_ID, MASTER_ID]);
  await expect(page.locator('#masterJsonModal')).not.toHaveClass(/open/);
  // Yes: the editor opens that file and Save writes to exactly that file
  page.evaluate(() => editMasterJson());
  await app.confirm(true, 'Use a different master.json?');
  await expect(page.locator('#masterJsonModal')).toHaveClass(/open/);
  expect(await page.evaluate(() => localStorage.getItem('st_master_id'))).toBe(decoyId);
  await page.evaluate(() => { const ed = document.getElementById('masterJsonEditor'); const j = JSON.parse(ed.value); j.variable[0].category = 'Edited'; ed.value = JSON.stringify(j); });
  await page.evaluate(() => saveMasterJson());
  await expect.poll(() => drive.files.get(decoyId).content.variable[0].category).toBe('Edited');
  expect(drive.files.get(MASTER_ID).content.variable).toHaveLength(3);
  expect(drive.log.filter(l => l.kind.startsWith('create'))).toEqual([]);
});

test('DEL-10 a row deleted from master while the editor is open is not brought back by saving the editor', async ({ page, drive, app }) => {
  seed(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => editMasterJson());
  await expect(page.locator('#masterJsonModal')).toHaveClass(/open/);        // editor holds Milk, Bread, Eggs
  await page.evaluate(() => syncDeleteToMaster('variable', 'Milk', data.variable[0]));   // a delete sync lands meanwhile
  expect(masterNames(drive)).toEqual(['Bread', 'Eggs']);
  await page.evaluate(() => saveMasterJson());
  await expect(page.locator('#toast')).toContainText(/changed after you opened the editor.*Nothing was saved/);
  expect(masterNames(drive)).toEqual(['Bread', 'Eggs']);                     // the deletion is kept
  await expect(page.locator('#masterJsonModal')).toHaveClass(/open/);        // the user's edits stay in the editor
  // reopening gets the latest version, and saving then works
  await page.evaluate(() => { closeModal('masterJsonModal'); return editMasterJson(); });
  await page.evaluate(() => { const ed = document.getElementById('masterJsonEditor'); const j = JSON.parse(ed.value); j.variable[0].category = 'Bakery'; ed.value = JSON.stringify(j); });
  await page.evaluate(() => saveMasterJson());
  await expect.poll(() => drive.content('master.json').variable.map(r => r.source + ':' + r.category)).toEqual(['Bread:Bakery', 'Eggs:Food']);
});

test('DEL-11 Edit Master JSON on a 403 explains access and never offers or searches for another file', async ({ page, drive, app }) => {
  seed(drive);
  drive.put('master.json', masterTemplate());                                // another copy exists
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.route(`https://www.googleapis.com/drive/v3/files/${MASTER_ID}?*`, r =>
    r.request().url().includes('alt=media')
      ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { errors: [{ reason: 'insufficientFilePermissions' }] } }) })
      : r.fallback());
  const listsBefore = drive.log.filter(l => l.kind === 'list').length;
  await page.evaluate(() => editMasterJson());
  await expect(page.locator('#toast')).toContainText(/Access denied \(403\) to master\.json/);
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
  expect(drive.log.filter(l => l.kind === 'list').length).toBe(listsBefore);
  expect(await page.evaluate(() => MASTER_FILE_ID)).toBe(MASTER_ID);
});
