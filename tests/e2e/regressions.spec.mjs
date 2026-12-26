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
  const add = page.getByRole('button', { name: /Add Entry/ });
  if (await add.count()) {
    await add.click();
    // Either the form is refused, or the add flow must load the month first — never an orphan row
    const modalOpen = await page.locator('#addRowModal').evaluate(el => el.classList.contains('open'));
    expect(modalOpen).toBe(false);
  }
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
