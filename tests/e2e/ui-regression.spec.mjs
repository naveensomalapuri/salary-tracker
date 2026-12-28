// Post-redesign UI regression: keyboard navigation, focus visibility, hidden dialogs,
// live table↔card switch on resize (FT-28), settings persistence (FT-26), theme
// persistence (FT-27), destructive-confirm styling and the unsaved-changes bar.
// All data is synthetic (fake Drive).
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
function month() {
  const m = masterTemplate();
  return { ...m, _month: 'March', _year: 2026,
    income: [{ _id: 'i1', sno: 1, source: 'Employer Ltd', category: 'Salary', amount: '50000', status: 'Paid' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', amount: '1250.50', status: 'Paid' },
               { _id: 'v2', sno: 2, source: 'Cinema', category: 'Fun', amount: '600', status: 'Pending' }] };
}
async function ready(page, drive, app) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month());
  await app.open(); await app.signIn(); await app.waitLoaded();
}
const focused = page => page.evaluate(() => {
  const e = document.activeElement;
  return { tag: e.tagName, text: (e.getAttribute('aria-label') || e.textContent || '').trim(), inModal: !!e.closest('.modal-overlay'),
           outline: getComputedStyle(e).outlineStyle, ring: getComputedStyle(e).outlineWidth };
});

test('KB-01 keyboard: header, tabs and dialogs are reachable, focus is visible, closed dialogs are skipped', async ({ page, drive, app, browserName }) => {
  test.skip(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'keyboard journey runs on desktop projects');
  await ready(page, drive, app);
  // WebKit only tabs to links/form fields unless "Tab highlights each item" is on — use Option+Tab there
  const TAB = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  // Start from the top of the document and Tab through the whole page until focus leaves it
  await page.evaluate(() => { document.activeElement?.blur(); window.getSelection()?.removeAllRanges(); window.scrollTo(0, 0); });
  const seen = [];
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press(TAB);
    const f = await focused(page);
    if (f.tag === 'BODY') { if (seen.length) break; continue; }
    if (seen.length > 3 && f.text === seen[0]) break;
    seen.push(f.text);
    expect(f.inModal, `focus entered a closed dialog at step ${i}: ${f.text}`).toBe(false);
    expect(f.outline, `no visible focus ring on ${f.text}`).not.toBe('none');
  }
  for (const name of ['Change Month', 'Settings', 'Sign Out', 'Dashboard', 'Income', 'Variable', 'Export Excel']) expect(seen).toContain(name);
  // the hidden unsaved-changes bar is not in the Tab order (nothing to save yet)
  for (const name of ['Discard', 'Save', 'Excel']) expect(seen, `hidden sync-bar button "${name}" is focusable`).not.toContain(name);

  // Activate a tab with the keyboard
  await page.locator('.tab-btn', { hasText: 'Income' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tab-btn.active')).toHaveText('Income');

  // Open Settings with Enter, close with Escape; the dialog is then hidden from AT and focus
  await page.getByRole('button', { name: 'Settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#settingsModal')).toHaveClass(/open/);
  await expect(page.locator('#cfgClientId')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsModal')).not.toHaveClass(/open/);
  // closed dialogs are inert: transparent, not clickable, not focusable, out of the accessibility tree
  expect(await page.evaluate(() => { const el = document.getElementById('cfgClientId'); el.focus();
    return [document.getElementById('settingsModal').inert, document.activeElement === el]; })).toEqual([true, false]);
  expect(app.consoleErrors).toEqual([]);
});

test('FT-28 live resize switches table ↔ cards and keeps the data', async ({ page, drive, app }) => {
  test.skip(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'resize journey runs on desktop projects');
  await page.setViewportSize({ width: 1280, height: 800 });
  await ready(page, drive, app);
  await app.tab('Variable');
  await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  await expect(page.locator('tr[data-id="v1"]')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.row-card[data-id="v1"]')).toBeVisible();
  await expect(page.locator('.row-card[data-id="v1"] .row-card-amount')).toHaveText('₹1,250.50');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('tr[data-id="v2"]')).toBeVisible();
  expect(app.consoleErrors).toEqual([]);
});

test('FT-26 settings: Save persists ids, Cancel does not; FT-27 theme is remembered', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Destination Folder ID').fill('folder-from-test');
  await page.locator('#settingsModal').getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => localStorage.getItem('st_folder_id'))).not.toBe('folder-from-test');

  await page.getByRole('button', { name: 'Settings' }).click();
  const orig = await page.getByLabel('Master JSON File ID').inputValue();
  await page.getByLabel('Destination Folder ID').fill('folder-from-test');
  await page.locator('#settingsModal').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toast')).toContainText('Settings saved');
  expect(await page.evaluate(() => [localStorage.getItem('st_folder_id'), localStorage.getItem('st_master_id')]))
    .toEqual(['folder-from-test', orig]);

  await page.getByRole('button', { name: /Toggle day/ }).click();
  expect(await page.evaluate(() => [document.body.classList.contains('day'), localStorage.getItem('st_theme')])).toEqual([false, 'night']);
  await page.reload();
  expect(await page.evaluate(() => document.body.classList.contains('day'))).toBe(false);
});

test('UI-02 destructive confirms are red, others blue; unsaved bar appears on edit and clears on discard', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Variable');
  if (!(await app.isMobile())) await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
  await app.deleteRow('v1');
  await expect(page.locator('#confirmModalYes')).toHaveClass(/btn-danger/);
  await app.confirm(false, 'Delete Row');
  await expect(app.row('v1')).toHaveCount(1);                       // cancelled delete leaves the row
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);

  await page.evaluate(() => updateCell('variable', 'v2', 'amount', '700'));
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  await page.getByRole('button', { name: /Discard/ }).click();
  await expect(page.locator('#confirmModalYes')).toHaveClass(/btn-danger/);
  await app.confirm(true, 'Discard Changes?');
  await app.waitLoaded();
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  expect(drive.content(MARCH).variable[1].amount).toBe('600');     // nothing was written

  // A non-destructive confirm resets the Yes button to primary (blue)
  await page.evaluate(() => { showConfirmModal('Also add to Master?', 'x'); });
  await expect(page.locator('#confirmModalYes')).toHaveClass(/btn-primary/);
  await app.confirm(false);
  expect(app.consoleErrors).toEqual([]);
});

// D3 (functional QA): crore-sized amounts must not split across lines or clip on narrow phones
for (const width of [320, 375, 412]) {
  test(`UI-03 huge amounts stay on one line and unclipped at ${width}px`, async ({ page, drive, app }) => {
    await page.setViewportSize({ width, height: 800 });
    const m = masterTemplate();
    drive.put('master.json', m, { id: MASTER_ID });
    drive.put(MARCH, { ...m, _month: 'March', _year: 2026,
      income: [{ _id: 'i1', source: 'A', amount: '1', status: 'Paid' }, { _id: 'i2', source: 'B', amount: '99999999999.99', status: 'Pending' }],
      fixed: [{ _id: 'f1', source: 'Loan', loanNumber: 'L1', totalLoanAmount: '999999999999.99', amount: '99999999999.99', status: 'Delayed', pendingAmount: '999999999999.99', interestRate: '9%' }],
      variable: [{ _id: 'v1', source: 'X', category: 'Big', amount: '99999999999.99', status: 'Paid' }],
      savings: [{ _id: 's1', source: 'S', amount: '99999999999.99', status: 'Saved' }],
      lending: [{ _id: 'l1', personName: 'P', type: 'Lent', amount: '99999999999.99', returned: '0', status: 'Pending' }] });
    await app.open(); await app.signIn(); await app.waitLoaded();
    const bad = await page.evaluate(() => [...document.querySelectorAll('.stat-value, .mini-value')].map(e => {
      const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3;
      return { t: e.textContent.trim(), clipped: e.scrollWidth > e.clientWidth + 1, lines: Math.round(e.getBoundingClientRect().height / lh),
               out: e.getBoundingClientRect().right > e.closest('.stat-card, .mini-stat').getBoundingClientRect().right + 1 };
    }).filter(v => v.clipped || v.lines > 1 || v.out));
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/UI-03-${width}.png`, fullPage: true });
  });
}

test('UI-04 month picker is keyboard operable (chips are buttons; focus stays on the chosen month)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await page.getByRole('button', { name: 'Change Month' }).click();
  const may = page.getByRole('button', { name: 'May', exact: true });
  await may.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'May', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('May');
  await page.keyboard.press('Tab');   // moves on from the grid
  await page.getByRole('button', { name: 'Apply' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#monthDisplay')).toHaveText('May 2026');
});
