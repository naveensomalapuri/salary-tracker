// Product improvements from docs/research/PRODUCT_OPPORTUNITIES.md (items A, B, C, D, E, G, H).
// All against the in-memory fake Drive with invented data.
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
const monthFile = (rows = {}) => ({ ...masterTemplate(), ...rows, _month: 'March', _year: 2026 });

// 13 filler rows + a distinctive one that lands on page 2 of the desktop table
const manyVariable = () => [
  ...Array.from({ length: 13 }, (_, i) => ({ _id: `v${i + 1}`, sno: i + 1, source: `Groceries ${i + 1}`, category: 'Food', amount: String(100 + i), status: 'Paid' })),
  { _id: 'v14', sno: 14, source: 'Petrol', category: 'Car', amount: '1234.5', status: 'Pending' },
];

async function visibleRowIds(page) {
  return page.locator('#dataTable tbody tr[data-id]:visible, .row-card[data-id]:visible')
    .evaluateAll(els => els.map(e => e.dataset.id));
}

test('FEAT-A expired session without a tap: Save is refused, no popup, edits kept; Continue reconnects', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#sessionBar')).toBeHidden();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  let tokenRequests = 0;
  await page.exposeFunction('__countToken', () => { tokenRequests++; });
  await page.evaluate(() => { const orig = tokenClient.requestAccessToken; tokenClient.requestAccessToken = o => { __countToken(); orig(o); }; });
  await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; });
  // The sign-in click a moment ago still counts as a user action for ~5 s, so mark "no user
  // action in progress" explicitly for this call (as after an idle hour).
  await page.evaluate(() => Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } }));
  await page.evaluate(() => saveToGDrive());
  await expect(page.locator('#sessionBar')).toBeVisible();
  await expect(page.locator('#sessionBar')).toContainText('Unsaved changes are kept');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  expect(drive.content(MARCH).income[0].amount).toBe('100');          // nothing written
  expect(await page.evaluate(() => hasChanges)).toBe(true);
  expect(tokenRequests).toBe(0);                                      // no popup without a tap
  await page.evaluate(() => delete navigator.userActivation);        // back to the browser's real value
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#sessionBar')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Reconnected');
  expect(tokenRequests).toBe(1);
  expect(await page.evaluate(() => data.income[0].amount)).toBe('250'); // month not reloaded
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
  // the refused save logs its Error object once (Firefox prints it as just "Error"); nothing else may be logged
  const others = app.consoleErrors.filter(e => !/session expired/i.test(e) && e !== 'console: Error');
  expect(others).toEqual([]);
  expect(app.consoleErrors.length).toBeLessThanOrEqual(1);
});

test('FEAT-A2 expired session inside a tap (Save, or "Yes" to master): renews in place and finishes the job', async ({ page, drive, app }) => {
  const master = masterTemplate();
  master.variable = [{ sno: 1, source: 'Milk', category: 'Food', amount: '', status: 'Pending' }];
  drive.put('master.json', master, { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: [{ _id: 'v1', sno: 1, source: 'Milk', category: 'Food', amount: '60', status: 'Paid' },
                                          { _id: 'v2', sno: 2, source: 'Bread', category: 'Food', amount: '40', status: 'Paid' }] }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const inTapSupported = await page.evaluate(() => !!(navigator.userActivation));
  await app.tab('Variable');
  await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; });
  await app.deleteRow('v1');
  await app.confirm(true, 'Delete Row'); await app.confirm(true, 'Also delete from Master?');
  if (inTapSupported) {
    await expect.poll(() => drive.content('master.json').variable.length).toBe(0);   // master updated
    await expect(page.locator('#sessionBar')).toBeHidden();
    await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; });
    await page.locator('#saveBtn').click();                                         // Save tap renews too
    await expect.poll(() => drive.content(MARCH).variable.map(r => r._id)).toEqual(['v2']);
  } else {
    await expect(page.locator('#sessionBar')).toBeVisible();                        // falls back to Continue
  }
});

test('FEAT-B savings rate on the Savings card and in Excel', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({
    income:  [{ _id: 'i1', sno: 1, source: 'Pay', amount: '80000', status: 'Paid' }, { _id: 'i2', sno: 2, source: 'Bonus', amount: '5000', status: 'Pending' }],
    savings: [{ _id: 's1', sno: 1, source: 'SIP', amount: '12000', status: 'Saved' }, { _id: 's2', sno: 2, source: 'FD out', amount: '2000', status: 'Withdrawn' }],
  }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  // (12000 − 2000) ÷ 80000 = 12.5% exactly (pending income is not "received")
  await expect(page.locator('.stat-card.savings')).toContainText('Savings rate: 12.5% of income received');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export Excel/ }).first().click();
  const b64 = fs.readFileSync(await (await dl).path()).toString('base64');
  const row = await page.evaluate(b64 => {
    const w = XLSX.read(b64, { type: 'base64' });
    return XLSX.utils.sheet_to_json(w.Sheets.Dashboard, { header: 1, defval: '' }).find(r => r.includes('Savings Rate (of Income Received)'));
  }, b64);
  expect(row[row.indexOf('Savings Rate (of Income Received)') + 1]).toBe('12.5%');
});

test('FEAT-C section filter: finds rows on any page, by amount too, never changes data', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: manyVariable() }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  const before = await page.evaluate(() => JSON.stringify(data));
  await app.tab('Variable');
  const filter = page.getByRole('searchbox', { name: 'Filter Variable Expenses' });
  await filter.fill('petrol');
  await expect(page.locator('#filterCount')).toHaveText('Showing 1 of 14');
  expect(await visibleRowIds(page)).toEqual(['v14']);                // on page 2 of the desktop table
  await filter.fill('1,234.50');                                      // the displayed amount
  expect(await visibleRowIds(page)).toEqual(['v14']);
  await filter.fill('food pending');                                  // all words must match
  // one message: the table states it on desktop, the card list below the filter on phones
  await expect.poll(() => page.locator('#content').getByText('No entries match this filter.')
    .evaluateAll(els => els.filter(e => e.getClientRects().length > 0).length)).toBe(1);
  await filter.fill('groceries 1');                                   // "1" also matches amounts 100–112
  await expect(page.locator('#filterCount')).toHaveText('Showing 13 of 14');
  await filter.fill('food 112');                                      // Groceries 13 (₹112)
  expect(await visibleRowIds(page)).toEqual(['v13']);
  expect(await page.evaluate(() => [JSON.stringify(data), hasChanges])).toEqual([before, false]);
  await filter.fill('');
  await expect(page.locator('#filterCount')).toHaveText('');
  expect((await visibleRowIds(page)).length).toBe(await app.isMobile() ? 14 : 10);   // desktop paginates
  // editing a filtered row edits that row
  await filter.fill('petrol');
  if (await app.isMobile()) {
    await page.locator('.row-card[data-id="v14"] summary').click();
    await page.locator('.row-card[data-id="v14"] input[inputmode="decimal"]').fill('1300');
    await page.locator('.row-card[data-id="v14"] input[inputmode="decimal"]').press('Tab');
  } else {
    await page.locator('tr[data-id="v14"] input[inputmode="decimal"]').fill('1300');
    await page.locator('tr[data-id="v14"] input[inputmode="decimal"]').press('Tab');
  }
  await expect.poll(() => page.evaluate(() => data.variable.find(r => r._id === 'v14').amount)).toBe('1300');
  expect(await page.evaluate(() => data.variable.filter(r => r.amount === '1300').length)).toBe(1);
  // adding an entry clears this section's filter so the new row is visible
  await page.locator('.add-entry-btn').click();
  await page.locator('#add-source').fill('Bus pass');
  await page.locator('#add-amount').fill('500');
  await page.locator('#addRowModal .btn-primary').click();
  await app.confirm(false, 'Also add to Master?');                     // don't add it to master
  await expect(page.getByRole('searchbox', { name: 'Filter Variable Expenses' })).toHaveValue('');
  await expect(page.locator('#filterCount')).toHaveText('');
  expect(await page.evaluate(() => [sectionFilters.variable, data.variable.at(-1).source])).toEqual(['', 'Bus pass']);
  // filters are view state: a different month starts unfiltered
  expect(await page.evaluate(() => { resetData(); return JSON.stringify(sectionFilters); })).toBe('{}');
  expect(app.consoleErrors).toEqual([]);
});

test('FEAT-D JSON backup downloads exactly what Save writes; refused before a month is open', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  await app.open();
  await page.evaluate(() => downloadMonthJson());                      // signed out, no month
  await expect(page.locator('#toast')).toContainText('Open a month first');
  await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '321.5'));
  await page.getByRole('button', { name: 'Settings' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download this month/ }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe(MARCH);
  const backup = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  expect(backup.income[0].amount).toBe('321.5');                       // includes the unsaved edit
  expect(drive.content(MARCH).income[0].amount).toBe('100');           // nothing uploaded
  await page.keyboard.press('Escape');
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('321.5');
  expect(backup).toEqual(drive.content(MARCH));                        // byte-for-byte same content as Save
});

test('FEAT-E keyboard focus is never hidden behind the sticky header or the unsaved bar', async ({ page, drive, app }) => {
  test.skip(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'keyboard check runs on desktop projects');
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ variable: manyVariable() }));
  for (const size of [{ width: 1280, height: 560 }, { width: 390, height: 640 }]) {
    await page.setViewportSize(size);
    await app.open(); await app.signIn(); await app.waitLoaded();
    await app.tab('Variable');
    await page.evaluate(() => markDirty());                           // show the unsaved bar
    await expect(page.locator('#syncBar')).toBeVisible();
    await page.locator('.add-entry-btn').focus();
    const hidden = [];
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press('Tab');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const r = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el.closest('header, #syncBar, .modal-overlay')) return null;
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) return null;
        const head = document.querySelector('header').getBoundingClientRect();
        const bar = document.getElementById('syncBar').getBoundingClientRect();
        // Controls must be fully clear of the header and bar. Larger focusable areas (Firefox
        // lets the keyboard focus a scrollable table body) must not be *entirely* hidden —
        // WCAG 2.2 SC 2.4.11 wording.
        const control = /^(INPUT|SELECT|TEXTAREA|BUTTON|A|SUMMARY)$/.test(el.tagName);
        const covered = control ? (b.top < head.bottom - 1 || b.bottom > bar.top + 1)
                                : (b.bottom <= head.bottom || b.top >= bar.top);
        return covered ? `${el.tagName}.${el.className} top=${Math.round(b.top)} bottom=${Math.round(b.bottom)} header=${Math.round(head.bottom)} bar=${Math.round(bar.top)}` : null;
      });
      if (r) hidden.push(`${size.width}px: ${r}`);
    }
    expect(hidden).toEqual([]);
  }
});

test('FEAT-G/H EMI note is not presented as an RBI rule; sign-in page states where data is kept', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const m = monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '50000', status: 'Paid' }] });
  m.fixed[0] = { ...m.fixed[0], _id: 'f1', amount: '25000', status: 'Paid' };
  drive.put(MARCH, m);
  await app.open();
  await expect(page.locator('.splash-privacy')).toContainText('stored only as files in your own Google Drive');
  await app.signIn(); await app.waitLoaded();
  await expect(page.locator('.status-line')).toContainText('Above the 40% lender guideline');
  await expect(page.locator('.status-line')).toContainText('not an RBI rule');
});

test('FEAT-I transient Drive read errors are retried; saves, creating a file and "not found" are not', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  // a brief outage while loading: 2 failed downloads, then success
  drive.failNext = { kind: 'download', status: 503, times: 2 };
  await app.open(); await app.signIn(); await app.waitLoaded();
  expect(await page.evaluate(() => data.income[0].amount)).toBe('100');
  // a 503 on Save is NOT retried (a late retry could overwrite a newer save): one attempt,
  // the error is shown, the edit stays unsaved, and tapping Save again works
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '200'));
  drive.failNext = { kind: 'upload', status: 503 };
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/);
  expect(drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(await page.evaluate(() => hasChanges)).toBe(true);
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('200');
  expect(drive.log.filter(l => l.kind === 'update').length).toBe(1);
  // creating a month file is never retried (a retry could duplicate the file)
  drive.failNext = { kind: 'create', status: 503 };
  const creates = () => drive.log.filter(l => l.kind === 'create-start').length;
  const before = creates();
  await page.evaluate(() => { currentMonth = { month: 3, year: 2026 }; loadSeq++; currentFileId = null; resetData(); return loadOrCreateCurrentMonth(); });
  await expect(page.locator('#toast')).toContainText(/error|failed/i);
  expect(creates() - before).toBe(1);
  expect(drive.byName('April-2026_Salary_Tracker.json')).toHaveLength(0);
  // "not found" is final: one request, no acknowledgeAbuse second try
  const downloads = () => drive.log.filter(l => l.kind === 'download' && l.id === 'missing-id').length;
  await expect(page.evaluate(() => driveDownloadText('missing-id'))).rejects.toThrow(/can.t be opened \(404\)/);
  expect(downloads()).toBe(1);
});

test('FEAT-I2 (review of PR #4) a failed automatic carry-over save is not retried later over the user\'s newer save', async ({ page, drive, app }) => {
  const FEB = 'February-2026_Salary_Tracker.json';
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, { ...masterTemplate(), nextmonth: [{ _id: 'n1', source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }] });
  drive.put(MARCH, monthFile({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount: '100', status: 'Paid' }] }));
  drive.failNext = { kind: 'upload', status: 503 };                   // the automatic carry-over save fails
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);
  // the user adds a row and saves
  await page.evaluate(() => { data.income.push({ _id: 'i2', sno: 2, source: 'Bonus', amount: '500', status: 'Paid' }); markDirty(); });
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income.length).toBe(2);
  await page.waitForTimeout(3500);                                     // longer than any backoff would have been
  expect(drive.content(MARCH).income.map(r => r._id)).toEqual(['i1', 'i2']);   // not overwritten by an older payload
  expect(drive.content(MARCH).variable.length).toBe(1);                         // the carried row was saved with it
  expect(drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length).toBe(1);
});
