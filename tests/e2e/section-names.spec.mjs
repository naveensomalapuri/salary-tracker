// RN: tables renamed on screen — "Semi Fixed" → "Bills & Utilities", "Next Month" → "Carry to Next Month".
// A month file saved before the rename (Apply To "Semi Fixed") still opens and syncs into the right
// table; its next save writes the new name; the JSON keys stay semifixed / nextmonth.
// Real UI against the fake Drive (synthetic data; NOT proof of real Google Drive behaviour).
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MAR = 'March-2026_Salary_Tracker.json';
const APR = 'April-2026_Salary_Tracker.json';

test('RN-E1 an older file ("Semi Fixed") opens under the new names, syncs into Bills & Utilities, and is saved with the new name', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MAR, { ...masterTemplate(),
    semifixed: [{ _id: 's1', source: 'Rent', amount: '9000', status: 'Paid' }],
    nextmonth: [{ _id: 'n1', source: 'Gym', amount: '1500', targetSection: 'Semi Fixed', status: 'Staged' }] });
  drive.put(APR, { ...masterTemplate(), semifixed: [{ _id: 'a1', source: 'April rent', amount: '9000', status: 'Pending' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();

  await expect(page.locator('.tab-btn', { hasText: 'Bills & Utilities' })).toHaveCount(1);
  await expect(page.locator('.tab-btn', { hasText: 'Carry to Next Month' })).toHaveCount(1);
  await expect(page.locator('.tab-btn', { hasText: 'Semi Fixed' })).toHaveCount(0);
  await app.tab('Bills & Utilities');
  await expect(page.locator('#content tr[data-id="s1"], #content [data-id="s1"]').first()).toBeVisible();
  await app.tab('Carry to Next Month');
  expect(await page.evaluate(() => data.nextmonth[0].targetSection)).toBe('Bills & Utilities');

  await page.evaluate(() => syncNextMonthNow());
  await expect(page.locator('#toast')).toContainText('1 Next Month entry synced to April');
  await expect(page.locator('#toast')).not.toContainText('changed');
  const apr = drive.content(APR);
  expect(apr.semifixed.map(r => [r.source, r.amount, r.status])).toEqual([['April rent', '9000', 'Pending'], ['Gym', '1500', 'Pending']]);
  expect(apr.variable).toEqual([]);

  // March's file: the row is Migrated and now says "Bills & Utilities"; keys unchanged; Rent untouched
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  const mar = drive.content(MAR);
  expect(mar.nextmonth[0]).toMatchObject({ _id: 'n1', source: 'Gym', amount: '1500' });
  expect(mar.semifixed[0]).toMatchObject({ _id: 's1', source: 'Rent', amount: '9000', status: 'Paid' });
  expect(Object.keys(mar)).toEqual(expect.arrayContaining(['semifixed', 'nextmonth']));

  // the month's next save writes the new name
  await app.tab('Variable');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  await page.locator('#addRowForm [name="source"]').fill('Tea');
  await page.locator('#addRowForm [name="amount"]').fill('20');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await app.confirm(false, 'Also add to Master?');
  await page.locator('#saveBtn').click();
  await expect.poll(() => (drive.content(MAR).variable || []).some(r => r.source === 'Tea')).toBe(true);
  const saved = drive.content(MAR);
  expect(saved.nextmonth[0]).toMatchObject({ _id: 'n1', targetSection: 'Bills & Utilities', status: 'Migrated' });
  expect(drive.content(APR).semifixed.filter(r => r.source === 'Gym')).toHaveLength(1);   // not carried twice
});
