// RN: tables renamed ON SCREEN — "Semi Fixed" → "Bills & Utilities", "Next Month" → "Carry to Next Month".
// Stored values are unchanged (JSON keys semifixed / nextmonth; Apply To saved as "Semi Fixed"), so
// the version live before this change — run here from tests/fixtures/live-29e01f3 as a stale tab —
// reads files saved by the new one, and the reverse. Real UI against the fake Drive (synthetic
// data; NOT proof of real Google Drive behaviour).
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MAR = 'March-2026_Salary_Tracker.json';
const APR = 'April-2026_Salary_Tracker.json';
const OLD = new URL('../fixtures/live-29e01f3/', import.meta.url);

// What the Apply To selects on screen show, for rows whose stored value is `stored`
const shownFor = (page, stored) => page.evaluate(v => [...document.querySelectorAll('#content select')]
  .filter(s => s.value === v).map(s => s.selectedOptions[0].textContent), stored);

async function addNext(page, app, source, amount, applyToLabel) {
  await app.tab('Carry to Next Month');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  await form.locator('[name="source"]').fill(source);
  await form.locator('[name="amount"]').fill(amount);
  await form.locator('[name="targetSection"]').selectOption({ label: applyToLabel });
  await form.locator('[name="accountUsed"]').selectOption('SBI');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#addRowModal')).not.toHaveClass(/open/);
}

// A second tab on the same (fake) Drive running the OLD app: its own copy of index.html,
// script.js and styles.css, as a browser that has not reloaded since the update would have
async function openOldTab(context, drive) {
  const p = await context.newPage();
  await drive.attach(p);
  await p.clock.setFixedTime(new Date('2026-03-04T10:00:00+05:30'));
  const files = { '/': 'index.html', '/index.html': 'index.html', '/script.js': 'script.js', '/styles.css': 'styles.css' };   // served from <name>.txt
  await p.route(u => new URL(u).hostname === '127.0.0.1' && new URL(u).pathname in files, r => r.fulfill({
    body: fs.readFileSync(new URL(files[new URL(r.request().url()).pathname] + '.txt', OLD)),
    contentType: { html: 'text/html', js: 'text/javascript', css: 'text/css' }[files[new URL(r.request().url()).pathname].split('.').pop()],
  }));
  await p.goto('/');
  await p.getByRole('button', { name: /Continue with Google/ }).click();
  await expect(p.locator('#fileStatus')).toHaveClass(/linked/);
  expect(await p.evaluate(() => document.querySelector('script[src^="script.js"]').getAttribute('src'))).toBe('script.js?v=20261230sync1');
  return p;
}

test('RN-E1 an existing file opens under the new names; the stored Apply To stays "Semi Fixed"; it syncs into Bills & Utilities', async ({ page, drive, app }) => {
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
  await expect(app.row('s1').first()).toBeVisible();
  await app.tab('Carry to Next Month');
  expect(await shownFor(page, 'Semi Fixed')).toEqual(['Bills & Utilities']);
  await expect(page.locator('#content')).not.toContainText('Semi Fixed');

  await page.evaluate(() => syncNextMonthNow());
  await expect(page.locator('#toast')).toContainText('1 Next Month entry synced to April');
  await expect(page.locator('#toast')).not.toContainText('changed');
  expect(drive.content(APR).semifixed.map(r => [r.source, r.amount, r.status])).toEqual([['April rent', '9000', 'Pending'], ['Gym', '1500', 'Pending']]);
  expect(drive.content(APR).variable).toEqual([]);
  await expect.poll(() => drive.content(MAR).nextmonth[0].status).toBe('Migrated');
  expect(drive.content(MAR).nextmonth[0]).toMatchObject({ _id: 'n1', targetSection: 'Semi Fixed' });
  expect(drive.content(MAR).semifixed[0]).toEqual({ _id: 's1', source: 'Rent', amount: '9000', status: 'Paid' });
});

test('RN-E2 an entry added under "Bills & Utilities" is saved as "Semi Fixed", lands in April\'s Bills & Utilities, and adds up there', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(APR, { ...masterTemplate(), semifixed: [{ _id: 'a1', source: 'April rent', amount: '9000', status: 'Paid', accountUsed: 'SBI' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await addNext(page, app, 'Electricity', '1234.50', 'Bills & Utilities');
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText('1 Next Month entry synced to April');
  const mar = drive.content(MAR);
  expect(mar.nextmonth).toHaveLength(1);
  expect(mar.nextmonth[0]).toMatchObject({ source: 'Electricity', targetSection: 'Semi Fixed', status: 'Migrated' });
  expect(JSON.stringify(mar)).not.toContain('Bills & Utilities');
  const apr = drive.content(APR);
  expect(apr.semifixed.map(r => [r.source, r.amount, r.status, r.accountUsed])).toEqual([['April rent', '9000', 'Paid', 'SBI'], ['Electricity', '1234.5', 'Pending', 'SBI']]);

  // April's dashboard and Accounts tab count it under Bills & Utilities / SBI
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: 'Apr' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
  await app.waitLoaded();
  await app.tab('Dashboard');
  const bd = await page.locator('.bd-table tbody tr').evaluateAll(trs => trs.map(t => [...t.cells].map(c => c.textContent.trim())));
  expect(bd.find(r => r[0] === 'Bills & Utilities')).toEqual(['Bills & Utilities', '₹9,000.00', '₹1,234.50', '-']);
  await app.tab('Accounts');
  const acc = page.locator('#content');
  await expect(acc).toContainText('Still to pay (pending + delayed)₹1,234.50');
  await expect(acc).toContainText('Total paid₹9,000.002 entries · + ₹1,234.50 to pay');                // SBI
  await expect(acc).toContainText('Bills & Utilities₹9,000.00 + ₹1,234.50 to pay');
});

test('RN-E5 changing Apply To in the table (desktop row / phone card) to "Bills & Utilities" saves "Semi Fixed" and syncs into Bills & Utilities', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MAR, { ...masterTemplate(), nextmonth: [{ _id: 'n1', source: 'Broadband', amount: '799', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(APR, masterTemplate());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Carry to Next Month');
  if (await app.isMobile()) await page.locator('.row-card[data-id="n1"] summary').click();
  await app.row('n1').locator('select:has(option[value="Semi Fixed"])').first().selectOption({ label: 'Bills & Utilities' });
  expect(await page.evaluate(() => data.nextmonth[0].targetSection)).toBe('Semi Fixed');
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText('1 Next Month entry synced to April');
  expect(drive.content(MAR).nextmonth[0]).toMatchObject({ _id: 'n1', targetSection: 'Semi Fixed', status: 'Migrated' });
  expect(drive.content(APR).semifixed.map(r => r.source)).toEqual(['Rent', 'Broadband']);
  expect(drive.content(APR).variable).toEqual([]);
});

test('RN-E3 stale tab on the OLD app: it syncs an entry the new app saved (into Bills & Utilities), and the new app reads the old app\'s entries', async ({ page, drive, app, context }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(APR, { ...masterTemplate(), semifixed: [{ _id: 'a1', source: 'April rent', amount: '9000', status: 'Pending' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  // new tab: add under "Bills & Utilities" and save; April's write fails, so it stays Staged
  drive.beforeUpdate = f => { if (f && f.name === MAR) { drive.beforeUpdate = null; drive.failNext = { kind: 'upload', status: 500 }; } };
  await addNext(page, app, 'Water', '450', 'Bills & Utilities');
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText('sync is pending');
  expect(drive.content(MAR).nextmonth[0]).toMatchObject({ source: 'Water', targetSection: 'Semi Fixed', status: 'Staged' });
  expect(drive.content(APR).semifixed).toHaveLength(1);

  // the old tab (not reloaded since the update) syncs it: April's Bills & Utilities, not Variable
  const old = await openOldTab(context, drive);
  await expect(old.locator('.tab-btn', { hasText: 'Semi Fixed' })).toHaveCount(1);   // really the old app
  await old.evaluate(() => syncNextMonthNow());
  await expect(old.locator('#toast')).toContainText('1 Next Month entry synced to April');
  await expect.poll(() => drive.content(APR).semifixed.map(r => r.source)).toEqual(['April rent', 'Water']);
  expect(drive.content(APR).variable).toEqual([]);

  // the old tab adds its own entry ("Semi Fixed") and saves; the new tab reads it as Bills & Utilities
  await old.locator('.tab-btn', { hasText: 'Next Month' }).click();
  await old.getByRole('button', { name: /Add Entry/ }).click();
  await old.locator('#addRowForm [name="source"]').fill('Phone');
  await old.locator('#addRowForm [name="amount"]').fill('299');
  await old.locator('#addRowForm [name="targetSection"]').selectOption('Semi Fixed');
  await old.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await old.locator('#saveBtn').click();
  await expect.poll(() => drive.content(APR).semifixed.map(r => r.source)).toEqual(['April rent', 'Water', 'Phone']);
  await old.close();

  // the new tab reloads: both entries show under the new name, each in April exactly once
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await app.tab('Carry to Next Month');
  expect(await shownFor(page, 'Semi Fixed')).toEqual(['Bills & Utilities', 'Bills & Utilities']);
  expect(drive.content(MAR).nextmonth.map(r => [r.source, r.targetSection, r.status])).toEqual([['Water', 'Semi Fixed', 'Migrated'], ['Phone', 'Semi Fixed', 'Migrated']]);
  await page.evaluate(() => syncNextMonthNow());
  expect(drive.content(APR).semifixed.map(r => r.source)).toEqual(['April rent', 'Water', 'Phone']);
});

test('RN-E4 an Apply To typed into a file by hand that the app does not know is not moved silently: the message names it', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MAR, { ...masterTemplate(), nextmonth: [{ _id: 'n1', source: 'Mystery', amount: '10', targetSection: 'Utilities', status: 'Staged' }] });
  drive.put(APR, masterTemplate());
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => syncNextMonthNow());
  await expect(page.locator('#toast')).toContainText('"Mystery" had an Apply To the app doesn\'t recognise ("Utilities"), so it was added to Variable — move it if that\'s wrong.');
  expect(drive.content(APR).variable.map(r => r.source)).toEqual(['Mystery']);
});
