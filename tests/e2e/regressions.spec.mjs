// Reproductions for defects in docs/engineering/BUG_REGISTER.md. Each test is named
// after its bug ID and was written to FAIL against the original code (commit 1d58e81).
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
const APRIL = 'April-2026_Salary_Tracker.json';

function monthFile(rows = {}) {
  return { ...masterTemplate(), ...rows, _month: 'March', _year: 2026 };
}

async function pickMonth(page, monthShort) {
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: monthShort }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
}

test('BUG-001 Master JSON Format / Validate buttons work', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.locator('[title="Settings"]').click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  await expect(page.locator('#masterJsonModal')).toHaveClass(/open/);
  await page.locator('#masterJsonEditor').fill('{"income":[],"savings":[]}');
  await page.getByRole('button', { name: /Format/ }).click();
  await expect(page.locator('#masterJsonEditor')).toHaveValue('{\n  "income": [],\n  "savings": []\n}');
  await page.getByRole('button', { name: /Validate/ }).click();
  await expect(page.locator('#toast')).toContainText(/valid/i);
  await page.locator('#masterJsonEditor').fill('{bad json');
  await page.getByRole('button', { name: /Validate/ }).click();
  await expect(page.locator('#toast')).toContainText(/Invalid JSON/);
  expect(app.consoleErrors).toEqual([]);
});

test('BUG-002 dismissing a confirm by tapping outside must not let a later "Yes" confirm it', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({
    variable: [
      { _id: 'v1', sno: 1, source: 'Groceries', amount: '500', status: 'Paid' },
      { _id: 'v2', sno: 2, source: 'Fuel', amount: '300', status: 'Paid' },
    ],
  }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  // Start deleting Groceries, then change your mind by tapping the backdrop
  await app.deleteRow('v1');
  await expect(page.locator('#confirmModal')).toHaveClass(/open/);
  await page.locator('#confirmModal').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
  // Now delete Fuel and confirm — only Fuel may disappear
  await app.deleteRow('v2');
  await app.confirm(true, 'Delete Row');                  // "Delete Fuel?" → Yes
  await app.confirm(false, 'Also delete from Master?');   // → No
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
  await expect(app.row('v1')).toHaveCount(1);
  await expect(app.row('v2')).toHaveCount(0);
});

test('BUG-003 double-tapping Load / Create must not create duplicate month files', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await pickMonth(page, 'Apr');
  drive.delayMs = 300;
  const btn = page.getByRole('button', { name: /Load \/ Create Month File/ });
  await btn.click();
  await btn.click({ force: true }).catch(() => {});   // second tap while the first is in flight
  await app.waitLoaded();
  await page.waitForTimeout(1500);
  expect(drive.byName(APRIL)).toHaveLength(1);
});

test('BUG-004 switching month while a load is in flight must not bind the old file to the new month', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'March pay', amount: '1000', status: 'Paid' }] }));
  const release = drive.hold('list');    // the search for March's file is stuck in flight…
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'list' && l.q.includes(MARCH))).toBe(true);
  await pickMonth(page, 'Apr');         // …while the user moves to April
  release();                            // now March arrives
  await page.waitForTimeout(1500);
  // The UI must not show March's rows under April
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  const text = await app.dashText();
  expect(text).not.toContain('1,000.00');
  // and the March file must still exist under its own name
  expect(drive.byName(MARCH)).toHaveLength(1);
  // Saving (which loads April first if needed) must never rename March
  drive.delayMs = 0;
  await page.evaluate(() => { markDirty(); });
  await page.locator('#saveBtn').click();
  await page.waitForTimeout(1000);
  expect(drive.byName(MARCH)).toHaveLength(1);
  expect(drive.log.filter(l => l.kind === 'update' && l.prevName === MARCH && l.name !== MARCH)).toEqual([]);
});

test('BUG-005 entries cannot be added when no month file is loaded (they would be silently lost)', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await pickMonth(page, 'Apr');         // April: no file loaded yet
  await app.tab('Variable');
  await expect(page.getByRole('button', { name: /Add Entry/ })).toHaveCount(0);
  // Even if the add flow is reached another way, it must refuse
  await page.evaluate(() => showAddRow('variable', 'Variable Expenses'));
  await expect(page.locator('#addRowModal')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => (data.variable || []).length)).toBe(0);
  await expect(page.getByText(/Load \/ Create Month File/)).toBeVisible();
});

test('BUG-006 Excel export is available without unsaved changes', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '1000', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Excel/ }).filter({ visible: true }).first().click();
  expect((await dl).suggestedFilename()).toBe('March-2026_Salary_Tracker.xlsx');
});

test('BUG-007 switching month after confirming discard clears the unsaved-changes state', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => markDirty());
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: 'Apr' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await app.confirm(true, 'Unsaved Changes');
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  expect(await page.evaluate(() => hasChanges)).toBe(false);
});

test('BUG-013 a stored status outside the dropdown list is still shown, not blanked', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: [{ _id: 'v1', sno: 1, source: 'Groceries', amount: '500', status: 'paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  if (await app.isMobile()) await page.locator('.row-card[data-id="v1"] summary').click();
  const sel = app.row('v1').locator('select').last();
  await expect(sel).toHaveValue('paid');
});

test('BUG-014 text containing HTML entities round-trips unchanged (table and card views)', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: [{ _id: 'v1', sno: 1, source: 'Tom &amp; Jerry <b>', amount: '500', status: 'Paid', remarks: '' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Variable');
  const mobile = await page.evaluate(() => isMobileView());
  if (mobile) await page.locator('.row-card[data-id="v1"] summary').click();
  const input = mobile ? page.locator('.row-card[data-id="v1"] input.form-input').first()
                       : page.locator('tr[data-id="v1"] input').first();
  await expect(input).toHaveValue('Tom &amp; Jerry <b>');
});

test('BUG-016 header actions are keyboard-operable buttons and Escape closes dialogs', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile());
  await app.open(); await app.signIn(); await app.waitLoaded();
  for (const name of ['Change Month', 'Settings', 'Sign Out']) {
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#settingsModal')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsModal')).not.toHaveClass(/open/);
});

test('BUG-017 switching tab right after a table renders causes no DataTables error', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: [{ _id: 'v1', sno: 1, source: 'A', amount: '1', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => { switchTab('variable'); switchTab('unexpected'); });   // within the 50 ms init window
  await page.waitForTimeout(300);
  expect(app.consoleErrors).toEqual([]);
});

test('BUG-002b backdrop / Escape answer the pending question with "No" by themselves', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => { window.__answer = 'pending'; showConfirmModal('Q', 'q?').then(r => { window.__answer = r; }); });
  await page.locator('#confirmModal').click({ position: { x: 5, y: 5 } });
  await expect.poll(() => page.evaluate(() => window.__answer)).toBe(false);
  await page.evaluate(() => { window.__answer = 'pending'; showConfirmModal('Q', 'q?').then(r => { window.__answer = r; }); });
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__answer)).toBe(false);
});

test('RACE-01 month switch while the existing file downloads: old file never bound', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'March pay', amount: '1000', status: 'Paid' }] }));
  const release = drive.hold('download');
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'download' && l.name === MARCH)).toBe(true);
  await pickMonth(page, 'Apr');
  release();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => [currentFileId, (data.income || []).length])).toEqual([null, 0]);
  await expect(page.locator('#fileStatus')).not.toHaveClass(/linked/);
});

test('RACE-02 month switch while master.json downloads: the old month is not created', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const release = drive.hold('download');
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'download' && l.name === 'master.json')).toBe(true);
  await pickMonth(page, 'Apr');
  release();
  await page.waitForTimeout(1000);
  expect(drive.byName(MARCH)).toHaveLength(0);
  expect(await page.evaluate(() => currentFileId)).toBe(null);
});

test('RACE-03 re-picking the same month while its file is being created: still one file', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const release = drive.hold('create');
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'create-start')).toBe(true);
  await pickMonth(page, 'Mar');                       // same month — must be a no-op
  await pickMonth(page, 'Apr'); await pickMonth(page, 'Mar');   // away and back
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
  release();
  await app.waitLoaded();
  await page.waitForTimeout(800);
  expect(drive.byName(MARCH)).toHaveLength(1);
});

test('RACE-04 sign-out while a load is in flight: nothing is bound after sign-out', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '1000', status: 'Paid' }] }));
  const release = drive.hold('list');
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'list')).toBe(true);
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await app.confirm(true, 'Sign Out');
  release();
  await page.waitForTimeout(800);
  await expect(page.locator('#splash')).toBeVisible();
  expect(await page.evaluate(() => [currentFileId, Object.keys(data).length])).toEqual([null, 0]);
});

test('RACE-05 (audit F2) edits made before the carry-over lands are never auto-saved; Discard keeps Drive unchanged', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('February-2026_Salary_Tracker.json', { ...masterTemplate(),
    nextmonth: [{ _id: 'n1', source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  // hold only February's download (file-1): March loads, February is still in flight
  let releasePrev;
  const gate = new Promise(r => { releasePrev = r; });
  await page.route('https://www.googleapis.com/drive/v3/files/file-1?*', async r => { await gate; await r.fallback(); });
  await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '5000'));
  releasePrev();
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);   // carried, unsaved
  expect(drive.content(MARCH).income[0].amount).toBe('100');                          // nothing auto-saved
  expect(drive.content('February-2026_Salary_Tracker.json').nextmonth[0].status).toBe('Staged');
  await page.getByRole('button', { name: /Discard/ }).click();
  await app.confirm(true, 'Discard Changes?');
  await expect(page.locator('#content')).toContainText('₹100.00');
  // the clean reload carries the staged row over properly and saves it
  await expect.poll(() => drive.content('February-2026_Salary_Tracker.json').nextmonth[0].status).toBe('Migrated');
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(drive.content(MARCH).variable).toHaveLength(1);
});

test('RACE-06 Discard while the load is still in flight really reloads the saved copy', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('February-2026_Salary_Tracker.json', masterTemplate());
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  let releasePrev; const gate = new Promise(r => { releasePrev = r; });
  await page.route('https://www.googleapis.com/drive/v3/files/file-1?*', async r => { await gate; await r.fallback(); });
  await app.signIn(); await app.waitLoaded();               // March loaded; February still in flight
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '5000'));
  await page.getByRole('button', { name: /Discard/ }).click();
  await app.confirm(true, 'Discard Changes?');
  await expect.poll(() => page.evaluate(() => data.income?.[0]?.amount)).toBe('100');
  releasePrev();
});

test('UX-01 re-picking the month that is already open keeps the loaded file', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await pickMonth(page, 'Mar');
  await expect(page.locator('#fileStatus')).toHaveClass(/linked/);
  await expect(page.locator('#content')).toContainText('₹100.00');
});

const FEB = 'February-2026_Salary_Tracker.json';
async function gateFebruary(page) {   // February is file-1 in these tests (registered first)
  let release; const gate = new Promise(r => { release = r; });
  await page.route('https://www.googleapis.com/drive/v3/files/file-1?*', async r => { await gate; await r.fallback(); });
  return release;
}

test('RACE-07 (audit-2 #1) a carried row deleted before saving stays deleted after reload', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), nextmonth: [{ source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });   // no _id (hand-edited)
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  const release = await gateFebruary(page);
  await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '200'));   // unsaved edit
  release();
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);
  const carriedId = await page.evaluate(() => data.variable[0]._id);
  await app.tab('Variable');
  await app.deleteRow(carriedId);
  await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  expect(drive.content(MARCH).variable).toHaveLength(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' }); await drive.attach(page);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(800);
  expect(drive.content(MARCH).variable).toHaveLength(0);
  expect(drive.content(MARCH).income[0].amount).toBe('200');
});

test('RACE-08 (audit-2 #1b) carried rows kept and saved are not duplicated on reload', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), nextmonth: [{ source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  const release = await gateFebruary(page);
  await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '200'));
  release();
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);
  drive.failNext = { kind: 'upload', status: 503, times: Infinity };   // first save fails, carry stays pending
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/, { timeout: 10_000 });
  drive.failNext = null;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable.length).toBe(1);
  // the save is complete only once February's row is marked Migrated (until then the
  // page warns before unload); reloading earlier would re-carry it
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  await expect.poll(() => page.evaluate(() => carrySourceSaving)).toBe(0);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(800);
  expect(drive.content(MARCH).variable).toHaveLength(1);
});

test('RACE-11 (post-redesign) leaving while the carry-over source is being marked Migrated asks first', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), nextmonth: [{ source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });   // no _id
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  // hold February's upload (March is already saved by then)
  let releaseFeb; const febGate = new Promise(r => { releaseFeb = r; });
  await page.route('https://www.googleapis.com/upload/drive/v3/files/file-1?*', async r => { await febGate; await r.fallback(); });
  const unloadBlocked = () => page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented;
  });
  await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.length).toBe(1);
  expect(await page.evaluate(() => hasChanges)).toBe(false);
  expect(await unloadBlocked()).toBe(true);                   // March saved, February not yet Migrated
  releaseFeb();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  await expect.poll(unloadBlocked).toBe(false);
});

test('RACE-09 (audit-2 #2/#3) Discard whose reload fails leaves nothing discarded on screen or savable', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '5000'));
  drive.failNext = { kind: 'list', status: 500, times: Infinity };
  await page.getByRole('button', { name: /Discard/ }).click();
  await app.confirm(true, 'Discard Changes?');
  await expect.poll(() => drive.log.filter(l => l.kind === 'failed-list').length, { timeout: 10_000 }).toBe(4);
  drive.failNext = null;
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => [currentFileId, (data.income || []).length])).toEqual([null, 0]);
  await expect(page.locator('#content')).not.toContainText('₹5,000.00');
  await page.evaluate(() => saveToGDrive());                 // no file → only (re)loads
  await app.waitLoaded();
  expect(drive.content(MARCH).income[0].amount).toBe('100');
});

test('RACE-10 (audit-3) carried rows arriving while a Save is uploading are not marked Migrated until saved', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), nextmonth: [{ _id: 'n1', source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  const releaseFeb = await gateFebruary(page);
  // hold March's upload (file-2) until the carry-over has landed
  let releaseUpload; const uploadGate = new Promise(r => { releaseUpload = r; });
  await page.route('https://www.googleapis.com/upload/drive/v3/files/file-2?*', async r => { await uploadGate; await r.fallback(); });
  await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '200'));
  await page.locator('#saveBtn').click();                                   // upload in flight (no carried row in payload)
  releaseFeb();
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);
  releaseUpload();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('200');
  await page.waitForTimeout(500);
  expect(drive.content(MARCH).variable).toHaveLength(0);
  expect(drive.content(FEB).nextmonth[0].status).toBe('Staged');           // not yet — row only in memory
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  // the next save completes it
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  expect(drive.content(MARCH).variable).toHaveLength(1);
});
