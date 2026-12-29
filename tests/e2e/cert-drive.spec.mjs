// Certification audit 2026-12-29 — Google Drive Integration & Data Integrity Council (CERT-DRIVE-*).
// Fake Google Identity + fake Drive only (tests/e2e/fake-google.mjs): these tests are evidence about
// the app's code, NOT about real Google OAuth / Drive behaviour. Every name and amount is invented.
// Confirmed defects are `test.fail(...)` (expected failures) named with their CERT-DRIVE id.
import { test, expect, masterTemplate, MASTER_ID, FOLDER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json', FEB = 'February-2026_Salary_Tracker.json';
const APRIL = 'April-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';
const month = (m, rows = {}, extra = {}) => ({ ...masterTemplate(), _month: m, _year: 2026, ...extra, ...rows });
const INCOME = [{ _id: 'i1', sno: 1, source: 'Employer', category: 'Salary', amount: '100', status: 'Paid' }];
const updates = (drive, name) => drive.log.filter(l => l.kind === 'update' && l.name === name).length;
const creates = drive => drive.log.filter(l => l.kind === 'create-start').length;
const otherOwned = drive => [...drive.files.values()].filter(f => f.owner !== 'me');

// Make read retries fast (backoff 5 ms instead of 400 ms) — must run after open(), before signIn()
const fastRetry = page => page.evaluate(() => { driveRetryBaseMs = 5; });
async function start(page, drive, app, { march = month('March', { income: INCOME }), feb = null, fast = true } = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  if (feb) drive.put(FEB, feb);
  if (march) drive.put(MARCH, march);
  await app.open();
  if (fast) await fastRetry(page);
  await app.signIn();
}
async function pickMonth(page, monthShort) {
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: monthShort }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
}
const febStaged = rows => month('February', { nextmonth: rows });

// ════════════════════════ Sign-in, token renewal, account identity ════════════════════════

test('D-01 renewal at a Save tap returning a DIFFERENT Google account: token not adopted, nothing written, edits kept; right account then saves', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await expect.poll(() => page.evaluate(() => signedInEmail)).toBe('owner@example.com');
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; window.__fakeAccount = 'other'; });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#sessionBar')).toBeVisible({ timeout: 10_000 });
  expect(drive.content(MARCH).income[0].amount).toBe('100');                    // nothing written
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount, accessToken])).toEqual([true, '250', 'fake-token']);
  // "Continue" while Google still answers with the other account: still refused
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#toast')).toContainText('someone.else@example.com', { timeout: 10_000 });
  expect(await page.evaluate(() => accessToken)).toBe('fake-token');
  await expect(page.locator('#sessionBar')).toBeVisible();
  // the right account: reconnect, then Save writes the kept edit
  await page.evaluate(() => { window.__fakeAccount = 'me'; });
  // the fake sign-in may still answer the earlier "Continue" — now with the right account — and
  // reconnect by itself; otherwise tap Continue (either way only the owner's token is adopted)
  // the real button is tapped (audit B-5); if the bar vanishes mid-tap the click has nothing to do
  if (await page.locator('#sessionBar').isVisible()) await page.locator('#sessionBar').getByRole('button', { name: 'Continue' }).click({ timeout: 3000 }).catch(() => {});
  await expect(page.locator('#sessionBar')).toBeHidden();
  expect(await page.evaluate(() => signedInEmail)).toBe('owner@example.com');
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
  expect(otherOwned(drive)).toEqual([]);                                         // nothing created in the other account
});

test('D-02 a 401 (token revoked before its expiry time) on Save: one attempt, nothing written, edits kept and unsaved', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await page.evaluate(() => { accessToken = 'revoked-token'; });                // fake Drive answers 401 to an unknown token
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/);
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(updates(drive, MARCH)).toBe(0);
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount])).toEqual([true, '250']);
});

test('CERT-DRIVE-1 a 401 from Drive (token revoked/invalid before its expiry time) offers "Continue" to reconnect instead of a dead end', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await page.evaluate(() => { accessToken = 'revoked-token'; });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/);
  // Expected: the session problem is recognised and the reconnect bar offered (the only other way
  // out is Sign out, which discards the unsaved edit). Actual: raw "Metadata fetch failed: 401", no bar.
  await expect(page.locator('#sessionBar')).toBeVisible({ timeout: 3000 });
});

test('D-03 renewal whose account check cannot be made (about endpoint fails) adopts the token, but no file of either account is written or created', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await expect.poll(() => page.evaluate(() => signedInEmail)).toBe('owner@example.com');
  await page.route('https://www.googleapis.com/drive/v3/about**', r => r.fulfill({ status: 500, body: '{}' }));   // later route wins
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await page.evaluate(() => { tokenExpiresAt = Date.now() - 1; window.__fakeAccount = 'other'; });
  await page.evaluate(() => showSessionExpired());
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#toast')).toContainText('Reconnected');            // OBSERVATION: other account adopted silently
  expect(await page.evaluate(() => accessToken)).toBe('fake-token-other');
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/can't be opened \(404\)/);
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount])).toEqual([true, '250']);
  // a new month: the other account sees no folder contents and cannot read master.json → nothing created
  await page.evaluate(() => { hasChanges = false; });
  await pickMonth(page, 'Apr');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
  await expect(page.locator('#toast')).toContainText(/master\.json can't be opened/);
  expect(drive.byName(APRIL)).toEqual([]);
  expect(otherOwned(drive)).toEqual([]);
});

// ══════════════════════ HTTP error matrix: list / download / upload / create ══════════════════════
const TRANSIENT = new Set([429, 500, 503]);
for (const status of [401, 403, 404, 429, 500, 503]) {
  test(`D-04/${status} list fails (${status}) while opening a month that has no file: no file is created, nothing is bound; Load later creates exactly one`, async ({ page, drive, app }) => {
    drive.failNext = { kind: 'list', status, times: Infinity };
    await start(page, drive, app, { march: null });
    await expect(page.locator('#toast')).toContainText(`List failed: ${status}`, { timeout: 10_000 });
    const failed = drive.log.filter(l => l.kind === 'failed-list').length;
    expect(failed).toBe(TRANSIENT.has(status) ? 4 : 1);                     // reads: 1 try + 3 retries only for transient codes
    expect(creates(drive)).toBe(0);
    expect(drive.byName(MARCH)).toEqual([]);
    await expect(page.locator('#fileStatus')).not.toHaveClass(/linked/);
    drive.failNext = null;
    await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
    await app.waitLoaded();
    expect(drive.byName(MARCH)).toHaveLength(1);
  });

  test(`D-05/${status} download of an existing month file fails (${status}): file unlinked, no duplicate created, Drive unchanged; Load later recovers`, async ({ page, drive, app }) => {
    drive.failNext = { kind: 'download', status, times: Infinity };
    await start(page, drive, app);
    await expect(page.locator('#toast')).toContainText(/Load error/, { timeout: 10_000 });
    expect(creates(drive)).toBe(0);
    expect(drive.byName(MARCH)).toHaveLength(1);
    expect(drive.content(MARCH).income[0].amount).toBe('100');
    expect(await page.evaluate(() => currentFileId)).toBe(null);               // a later Save can't write empty data
    await expect(page.locator('#fileStatus')).not.toHaveClass(/linked/);
    drive.failNext = null;
    await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
    await app.waitLoaded();
    expect(await page.evaluate(() => data.income[0].amount)).toBe('100');
    expect(updates(drive, MARCH)).toBe(0);
  });

  test(`D-06/${status} upload fails (${status}) on Save: exactly one attempt (never retried), Drive unchanged, edit kept unsaved; Save again writes it once`, async ({ page, drive, app }) => {
    await start(page, drive, app); await app.waitLoaded();
    await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
    drive.failNext = { kind: 'upload', status };
    await page.locator('#saveBtn').click();
    await expect(page.locator('#toast')).toContainText(/Save error/);
    await page.waitForTimeout(300);
    expect(drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
    expect(drive.content(MARCH).income[0].amount).toBe('100');
    expect(await page.evaluate(() => hasChanges)).toBe(true);
    await expect(page.locator('#syncBar')).toHaveClass(/visible/);
    await page.locator('#saveBtn').click();
    await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
    expect(updates(drive, MARCH)).toBe(1);
    await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);    // our own failed write is not a "conflict"
  });

  test(`D-07/${status} creating the month file fails (${status}): one attempt, no file, nothing bound; Load later creates exactly one`, async ({ page, drive, app }) => {
    drive.failNext = { kind: 'create', status };
    await start(page, drive, app, { march: null });
    await expect(page.locator('#toast')).toContainText(/Create failed/, { timeout: 10_000 });
    expect(creates(drive)).toBe(1);
    expect(drive.byName(MARCH)).toEqual([]);
    expect(await page.evaluate(() => currentFileId)).toBe(null);
    await page.getByRole('button', { name: /Load \/ Create Month File/ }).first().click();
    await app.waitLoaded();
    expect(drive.byName(MARCH)).toHaveLength(1);
  });
}

test('D-08 network drop (fetch rejects) on Save and on listing: Save not retried, edit kept; list retried then reported, nothing created', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  let aborted = 0;
  await page.route('https://www.googleapis.com/upload/**', r => { aborted++; return r.abort('internetdisconnected'); }, { times: 1 });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/Save error/);
  expect(aborted).toBe(1);
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(await page.evaluate(() => hasChanges)).toBe(true);
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
  // offline while opening April: 4 list attempts, then an error; no create
  let lists = 0;
  await page.route(u => u.pathname === '/drive/v3/files' , r => { lists++; return r.abort('internetdisconnected'); });
  await pickMonth(page, 'Apr');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
  await expect(page.locator('#toast')).toContainText(/fetch|network|Load failed|NetworkError/i, { timeout: 10_000 });
  expect(lists).toBe(4);
  expect(drive.byName(APRIL)).toEqual([]);
});

test('D-09 the month file was deleted on Drive (404) while open: Save reports it, creates nothing, edits stay; the JSON backup still downloads them', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  drive.files.delete(drive.byName(MARCH)[0].id);
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText(/can't be opened \(404\)/);
  expect(creates(drive)).toBe(0);
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount])).toEqual([true, '250']);
  const dl = page.waitForEvent('download');
  await page.evaluate(() => downloadMonthJson());
  const file = await dl;
  const saved = JSON.parse(await (await import('node:fs')).promises.readFile(await file.path(), 'utf8'));
  expect(saved.income[0].amount).toBe('250');
});

// ══════════════════════ Month file creation / duplicates ══════════════════════

test('CERT-DRIVE-2a two month files with the same name (e.g. created on two devices) are detected and the user is told, not one picked silently', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { income: [{ ...INCOME[0], amount: '100' }] }));
  drive.put(MARCH, month('March', { income: [{ ...INCOME[0], amount: '200' }] }));   // a second copy (phone)
  await app.open(); await app.signIn(); await app.waitLoaded();
  // Actual: files[0] of an unordered list is loaded with a plain "Data loaded!" — the other copy's
  // rows are invisible, and edits go only to the copy that happened to be listed first.
  await expect(page.locator('body')).toContainText(/more than one|duplicate|2 files/i, { timeout: 3000 });
});

test('CERT-DRIVE-2b another device creating the same month file while this one creates it ends with one file (or a warning)', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open();
  const release = drive.hold('create');
  await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'create-start')).toBe(true);
  drive.put(MARCH, month('March', { income: [{ ...INCOME[0], amount: '777' }] }));   // phone created it meanwhile
  release();
  await app.waitLoaded();
  const files = drive.byName(MARCH).length;
  const warned = await page.locator('body').innerText().then(t => /more than one|duplicate|already created/i.test(t));
  expect(files === 1 || warned).toBe(true);
});

test('D-10 rapid Load taps and a concurrent second load of a new month create exactly one file (BUG-003 / BUG-021 re-test)', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', { income: INCOME }));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await pickMonth(page, 'Apr');
  const release = drive.hold('create');
  const btn = page.getByRole('button', { name: /Load \/ Create Month File/ });
  await btn.click();
  await page.evaluate(() => { loadOrCreateCurrentMonth(); loadOrCreateCurrentMonth(); });
  await expect.poll(() => creates(drive)).toBe(1);
  // the user bounces Apr → Mar → Apr while the create is in flight, then loads again
  await pickMonth(page, 'Mar'); await pickMonth(page, 'Apr');
  const again = page.evaluate(() => loadOrCreateCurrentMonth());
  release();
  await again;
  await app.waitLoaded();
  expect(drive.byName(APRIL)).toHaveLength(1);
  expect(creates(drive)).toBe(1);
});

// ══════════════════════ Save, Discard, month switch, concurrency ══════════════════════

test('D-11 an edit made while the upload is in flight stays unsaved (BUG-019 path previously verified by code review only)', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  let once = false;
  drive.beforeUpdate = async () => { if (once) return; once = true; await page.evaluate(() => updateCell('income', 'i1', 'amount', '300')); };
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');     // payload built before the edit
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount])).toEqual([true, '300']);
  await expect(page.locator('#syncBar')).toHaveClass(/visible/);
  drive.beforeUpdate = null;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('300');
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
});

test('OBS-DRIVE-1 (documented limitation: Drive v3 has no conditional write) a save from another device landing between the version check and the upload is overwritten', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  let once = false;
  drive.beforeUpdate = f => { if (!once && f && f.name === MARCH) { once = true; drive.touch(MARCH, c => { c.income.push({ _id: 'px', source: 'Phone row', amount: '5', status: 'Paid' }); }); } };
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
  // the phone's row is gone and no question was asked — the sub-second window is documented in V2_TRANSFORMATION_REPORT.md
  expect(drive.content(MARCH).income.map(r => r._id)).toEqual(['i1']);
  await expect(page.locator('#confirmModal')).not.toHaveClass(/open/);
});

test('D-12 two real tabs on the same Drive: tab B saves, tab A (stale) edits and saves → asked; "No" keeps B\'s version; tab A sees the change on return', async ({ page, drive, app, context }) => {
  await start(page, drive, app); await app.waitLoaded();
  const pageB = await context.newPage();
  await drive.attach(pageB);
  await pageB.clock.setFixedTime(new Date('2026-03-04T10:00:00+05:30'));
  await pageB.goto('/');
  await pageB.getByRole('button', { name: /Continue with Google/ }).click();
  await expect(pageB.locator('#fileStatus')).toHaveClass(/linked/);
  await pageB.evaluate(() => updateCell('income', 'i1', 'amount', '900'));
  await pageB.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('900');
  // tab A comes back to the foreground
  await page.evaluate(() => checkRemoteChange());
  await expect(page.locator('#remoteBar')).toBeVisible();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await page.locator('#saveBtn').click();
  await app.confirm(false, 'File changed on Drive');
  expect(drive.content(MARCH).income[0].amount).toBe('900');
  expect(await page.evaluate(() => [hasChanges, data.income[0].amount])).toEqual([true, '250']);
  await pageB.close();
});

test('D-13 month switch with unsaved changes: "No" keeps edits and month; "Yes" drops them and writes nothing', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  await pickMonth(page, 'Apr');
  await app.confirm(false, 'Unsaved Changes');
  expect(await page.evaluate(() => [currentMonth.month, hasChanges, data.income[0].amount, !!currentFileId])).toEqual([2, true, '250', true]);
  await pickMonth(page, 'Apr');
  await app.confirm(true, 'Unsaved Changes');
  expect(await page.evaluate(() => [currentMonth.month, hasChanges, currentFileId])).toEqual([3, false, null]);
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  expect(updates(drive, MARCH)).toBe(0);
  expect(drive.content(MARCH).income[0].amount).toBe('100');
  expect(creates(drive)).toBe(0);                                             // switching alone creates nothing
});

test('D-14 Discard during an in-flight Save: the save that was started lands, the reload shows it and nothing discarded is written twice', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '250'));
  let release, inFlight = false; const gate = new Promise(r => { release = r; });
  drive.beforeUpdate = () => { inFlight = true; return gate; };
  await page.locator('#saveBtn').click();
  await expect.poll(() => inFlight).toBe(true);                                 // the upload (payload 250) has reached Drive
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '300'));       // edit, then discard it
  await page.locator('#syncBar').getByRole('button', { name: 'Discard' }).click();
  await app.confirm(true, 'Discard Changes?');
  release(); drive.beforeUpdate = null;
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('250');
  await app.waitLoaded();
  await page.waitForTimeout(300);
  expect(updates(drive, MARCH)).toBe(1);
  expect(await page.evaluate(() => hasChanges)).toBe(false);
  expect(['100', '250']).toContain(await page.evaluate(() => data.income[0].amount));   // never the discarded 300
  // whatever the reload showed, the next Save cannot silently replace the landed save
  await page.evaluate(() => updateCell('income', 'i1', 'amount', '400'));
  await page.locator('#saveBtn').click();
  const asked = await page.locator('#confirmModal.open').waitFor({ timeout: 1500 }).then(() => true, () => false);
  if (asked) await app.confirm(true, 'File changed on Drive');
  await expect.poll(() => drive.content(MARCH).income[0].amount).toBe('400');
});

// ══════════════════════ Next Month carry-over ══════════════════════

test('D-15 carry-over interrupted after this month was saved but before the source was marked Migrated: reload completes it without duplicates', async ({ page, drive, app }) => {
  let armed = false;
  drive.beforeUpdate = f => { if (!armed && f && f.name === MARCH) { armed = true; drive.failNext = { kind: 'upload', status: 503 }; } };
  await start(page, drive, app, { feb: febStaged([{ _id: 'n1', sno: 1, source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
  expect(drive.content(MARCH).variable.map(r => r._carriedFromId)).toEqual(['n1']);
  expect(drive.content(FEB).nextmonth[0].status).toBe('Staged');
  drive.beforeUpdate = null;
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  expect(drive.content(MARCH).variable).toHaveLength(1);
  expect(await page.evaluate(() => data.variable.length)).toBe(1);
});

test('CERT-DRIVE-3 carry-over auto-save fails → the user deletes the carried row and saves → after reload it must stay deleted (it comes back)', async ({ page, drive, app }) => {
  drive.failNext = { kind: 'upload', status: 503 };                         // the automatic carry-over save of March fails
  await start(page, drive, app, { feb: febStaged([{ _id: 'n1', sno: 1, source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => page.evaluate(() => (data.variable || []).length)).toBe(1);
  // fixed: the carried row whose automatic save failed is now shown as unsaved (it was silently not)
  // (wait for the failed automatic save to come back — the row is on screen while it is still in flight)
  await expect.poll(() => page.evaluate(() => hasChanges)).toBe(true);
  const carriedId = await page.evaluate(() => data.variable[0]._id);
  await app.tab('Variable');
  await app.deleteRow(carriedId);
  await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  await page.locator('#saveBtn').click();
  // wait for the save itself to reach Drive (March already had 0 rows there, so that alone proves nothing)
  await expect.poll(() => drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length).toBe(1);
  expect(drive.content(MARCH).variable).toHaveLength(0);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(800);
  expect(drive.content(MARCH).variable).toHaveLength(0);                     // Actual: 1 — re-carried and auto-saved
});

test('CERT-DRIVE-4 a staged row without an _id is carried once even when marking the source Migrated fails (it is carried twice)', async ({ page, drive, app }) => {
  let armed = false;
  drive.beforeUpdate = f => { if (!armed && f && f.name === MARCH) { armed = true; drive.failNext = { kind: 'upload', status: 503 }; } };
  await start(page, drive, app, { feb: febStaged([{ source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }]) });   // hand-edited: no _id
  await app.waitLoaded();
  await expect.poll(() => drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
  expect(drive.content(MARCH).variable).toHaveLength(1);
  drive.beforeUpdate = null;
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth[0].status).toBe('Migrated');
  // ₹450 expense must appear once. Actual: twice (the random _id given on the first run was never saved to February)
  expect(drive.content(MARCH).variable).toHaveLength(1);
});

test('CERT-DRIVE-5 two staged rows sharing one _id (hand-copied) are both carried, not one marked Migrated and dropped', async ({ page, drive, app }) => {
  await start(page, drive, app, { feb: febStaged([
    { _id: 'n1', sno: 1, source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' },
    { _id: 'n1', sno: 2, source: 'School fee', amount: '1200', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth.map(r => r.status)).toEqual(['Migrated', 'Migrated']);
  // Actual: only "Late bill" reaches March, yet "School fee" is marked Migrated → lost from both months
  expect(drive.content(MARCH).variable.map(r => r.source).sort()).toEqual(['Late bill', 'School fee']);
});

// ══════════════════════ Historical files / unknown fields ══════════════════════

test('D-16 an old/hand-made month file (no _id, missing sections, numeric amounts, unknown row and top-level fields) loads, and Save keeps untouched rows\' fields', async ({ page, drive, app }) => {
  const old = {
    income: [{ source: 'Employer', amount: 50000, status: 'Paid', legacyNote: 'from v0', extra: { nested: [1, 2] } },
             { source: 'Freelance', amount: '1200.50', status: 'Pending', 'odd key': 'x' }],
    variable: [{ source: 'Groceries', amount: '3000', status: 'Paid', customTag: 'food' }],
    lending: [{ personName: 'Friend', amount: '1000', returned: '250', status: 'Partial' }],
    _legacyTop: { v: 0 }, someFutureList: [{ a: 1 }],
  };
  await start(page, drive, app, { march: old }); await app.waitLoaded();
  // Dashboard income received: 50,000 (only Paid) — hand computed
  await expect(page.locator('#content')).toContainText('50,000');
  await page.evaluate(() => updateCell('variable', data.variable[0]._id, 'amount', '3100'));
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable[0].amount).toBe('3100');
  const out = drive.content(MARCH);
  const strip = r => { const { _id, sno, ...rest } = r; return rest; };
  expect(strip(out.income[0])).toEqual(old.income[0]);                      // untouched rows: every original field, same type
  expect(strip(out.income[1])).toEqual(old.income[1]);
  expect(out.variable[0].customTag).toBe('food');
  expect(out._legacyTop).toEqual({ v: 0 });
  expect(out.someFutureList).toEqual([{ a: 1 }]);
  // documented normalisation: _id added; lending balance written as derived 1000 − 250 = 750
  expect(out.income.every(r => /^[\w-]+$/.test(r._id))).toBe(true);
  expect(out.lending[0].balance).toBe('750');
  expect([...Object.keys(out)].filter(k => ['savings', 'fixed', 'semifixed', 'unexpected', 'nextmonth'].includes(k)).length).toBe(5);
});

// ══════════════════════ Plan file (budgets / goals / accounts) ══════════════════════

test('D-17 plan file: a failed upload is not retried and leaves plan + Drive unchanged; a failed create makes no file; both succeed when tried again', async ({ page, drive, app }) => {
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => loadPlan(true));
  await expect.poll(() => page.evaluate(() => planState)).toBe('ready');
  // no plan file yet → create fails once
  drive.failNext = { kind: 'create', status: 503 };
  const e1 = await page.evaluate(() => savePlan({ ...plan, goals: [{ id: 'g1', name: 'Car', target: '100000' }] }).then(() => 'ok', e => e.message));
  expect(e1).toMatch(/Create failed: 503/);
  expect(drive.byName(PLAN)).toEqual([]);
  expect(await page.evaluate(() => plan.goals.length)).toBe(0);
  expect(await page.evaluate(() => savePlan({ ...plan, goals: [{ id: 'g1', name: 'Car', target: '100000' }] }).then(() => 'ok', e => e.message))).toBe('ok');
  expect(drive.byName(PLAN)).toHaveLength(1);
  // update fails once → Drive keeps the old plan, memory too
  drive.failNext = { kind: 'upload', status: 500 };
  const e2 = await page.evaluate(() => savePlan({ ...plan, goals: [...plan.goals, { id: 'g2', name: 'Trip', target: '5000' }] }).then(() => 'ok', e => e.message));
  expect(e2).toMatch(/Upload failed: 500/);
  expect(drive.content(PLAN).goals.map(g => g.id)).toEqual(['g1']);
  expect(await page.evaluate(() => plan.goals.map(g => g.id))).toEqual(['g1']);
  expect(drive.log.filter(l => l.kind === 'failed-upload').length).toBe(1);
  expect(await page.evaluate(() => savePlan({ ...plan, goals: [...plan.goals, { id: 'g2', name: 'Trip', target: '5000' }] }).then(() => 'ok', e => e.message))).toBe('ok');
  expect(drive.content(PLAN).goals.map(g => g.id)).toEqual(['g1', 'g2']);
  expect(drive.byName(PLAN)).toHaveLength(1);
});

test('D-18 plan file changed on another device: the save is refused and that version kept (unknown plan keys preserved on our next save)', async ({ page, drive, app }) => {
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [], _future: { keep: true } });
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => loadPlan(true));
  await expect.poll(() => page.evaluate(() => planState)).toBe('ready');
  drive.touch(PLAN, c => { c.goals.push({ id: 'gp', name: 'Phone goal', target: '10' }); });
  const msg = await page.evaluate(() => savePlan({ ...plan, goals: [{ id: 'g1', name: 'Car', target: '100' }] }).then(() => 'ok', e => e.message));
  expect(msg).toMatch(/changed on another device/);
  expect(drive.content(PLAN).goals.map(g => g.id)).toEqual(['gp']);
  await expect.poll(() => page.evaluate(() => planState === 'ready' && plan.goals.map(g => g.id).join())).toBe('gp');
  expect(await page.evaluate(() => savePlan({ ...plan, goals: [...plan.goals, { id: 'g1', name: 'Car', target: '100' }] }).then(() => 'ok', e => e.message))).toBe('ok');
  expect(drive.content(PLAN).goals.map(g => g.id)).toEqual(['gp', 'g1']);
  expect(drive.content(PLAN)._future).toEqual({ keep: true });
});

// ══════════════════════ Backup / restore round trip ══════════════════════

test('D-19 JSON backup → restore into the same month → Save writes back exactly the backed-up rows', async ({ page, drive, app }) => {
  const march = month('March', { income: INCOME, variable: [{ _id: 'v1', sno: 1, source: 'Fuel', amount: '2000.55', status: 'Paid', note: 'keep me' }] });
  await start(page, drive, app, { march }); await app.waitLoaded();
  const dl = page.waitForEvent('download');
  await page.evaluate(() => downloadMonthJson());
  const backupPath = await (await dl).path();
  // later edits are saved to Drive …
  await page.evaluate(() => { data.variable[0].amount = '1'; data.income = []; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income.length).toBe(0);
  // … then the backup is restored and saved
  await page.getByRole('button', { name: 'Settings' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Restore from a backup file/ }).click();
  await (await chooser).setFiles(backupPath);
  await page.locator('#restoreConfirm').click();
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).income.length).toBe(1);
  const out = drive.content(MARCH);
  expect(out.variable).toEqual([{ _id: 'v1', sno: 1, source: 'Fuel', amount: '2000.55', status: 'Paid', note: 'keep me' }]);
  expect(out.income).toEqual(INCOME);
});

test('D-20 (REAUD-7 re-test) the plan re-read while "Delete goal?" is open: Yes deletes nothing; the goal stays on Drive', async ({ page, drive, app }) => {
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [{ id: 'g1', name: 'Car', target: '100000' }], accounts: [] });
  await start(page, drive, app); await app.waitLoaded();
  await page.evaluate(() => loadPlan(true));
  await expect.poll(() => page.evaluate(() => planState)).toBe('ready');
  await page.evaluate(() => { openGoalModal(0); deleteGoal(); });
  await expect(page.locator('#confirmModalTitle')).toHaveText('Delete goal?');
  drive.touch(PLAN, c => { c.goals[0].target = '120000'; });                    // phone edits the goal …
  await page.evaluate(() => loadPlan(true));                                     // … and this tab re-reads the plan
  await app.confirm(true, 'Delete goal?');
  await expect(page.locator('#toast')).toContainText('nothing was deleted');
  expect(drive.content(PLAN).goals).toEqual([{ id: 'g1', name: 'Car', target: '120000' }]);
  expect(updates(drive, PLAN)).toBe(0);
});

// ══════════════════════ Independent-audit follow-ups (B-2, A-2, A-3, A-4) ══════════════════════
// February can never be marked Migrated (every write to it fails), so on each load it is still
// Staged: only the month's own record of received rows (_carriedSourceIds) stops a carried row
// that you deleted from coming back. This isolates that guard (audit B-2).
// every time March is written, February is changed "on another device" first, so the app refuses
// to overwrite it (version check) and it stays Staged
const febAlwaysFails = drive => { drive.beforeUpdate = f => { if (f && f.name === MARCH) drive.stamp(drive.byName(FEB)[0]); }; };
async function deleteCarriedAndSave(page, drive, app) {
  const carriedId = await page.evaluate(() => data.variable.find(r => r._carriedFromId)._id);
  await app.tab('Variable');
  await app.deleteRow(carriedId);
  await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  const before = drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length;
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.log.filter(l => l.kind === 'update' && l.name === MARCH).length).toBe(before + 1);
}
test('CERT-DRIVE-3b a deleted carried row stays deleted while the previous month is still Staged (received-rows guard); the skip is announced', async ({ page, drive, app }) => {
  febAlwaysFails(drive);
  await start(page, drive, app, { feb: febStaged([{ _id: 'n1', sno: 1, source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.length).toBe(1);   // carried + auto-saved
  expect(drive.content(MARCH)._carriedSourceIds).toEqual(['n1']);
  await deleteCarriedAndSave(page, drive, app);
  expect(drive.content(MARCH).variable).toHaveLength(0);
  expect(drive.content(FEB).nextmonth[0].status).toBe('Staged');              // could not be marked
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#toast')).toContainText('already carried into this month earlier');
  expect(await page.evaluate(() => data.variable.length)).toBe(0);
  expect(drive.content(MARCH).variable).toHaveLength(0);
});

test('CERT-DRIVE-4b an id-less staged row keeps its id when another staged row is removed (a deleted carried row stays deleted)', async ({ page, drive, app }) => {
  febAlwaysFails(drive);
  await start(page, drive, app, { feb: febStaged([
    { sno: 1, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Staged' },
    { sno: 2, source: 'Late bill', amount: '450', targetSection: 'Variable', status: 'Staged' }]) });   // hand-edited: no _id
  await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.length).toBe(2);
  // delete the carried "Late bill" row and save
  const lateId = await page.evaluate(() => data.variable.find(r => r.source === 'Late bill')._id);
  await app.tab('Variable');
  await app.deleteRow(lateId);
  await app.confirm(true, 'Delete Row'); await app.confirm(false, 'Also delete from Master?');
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r.source)).toEqual(['Gym']);
  // February is edited elsewhere: the "Gym" row is removed, so "Late bill" moves to position 1
  const feb = drive.byName(FEB)[0];
  feb.content.nextmonth = feb.content.nextmonth.filter(r => r.source === 'Late bill');
  drive.stamp(feb);
  await page.reload(); await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => data.variable.map(r => r.source))).toEqual(['Gym']);
});

test('CERT-DRIVE-5b staged ids A, A_2, A: every row is carried once, with ids that stay unique', async ({ page, drive, app }) => {
  await start(page, drive, app, { feb: febStaged([
    { _id: 'A', sno: 1, source: 'One', amount: '100', targetSection: 'Variable', status: 'Staged' },
    { _id: 'A_2', sno: 2, source: 'Two', amount: '200', targetSection: 'Variable', status: 'Staged' },
    { _id: 'A', sno: 3, source: 'Three', amount: '300', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth.map(r => r.status)).toEqual(['Migrated', 'Migrated', 'Migrated']);
  const ids = drive.content(FEB).nextmonth.map(r => r._id);
  expect(new Set(ids).size).toBe(3);                                          // no new duplicate written back
  expect(drive.content(MARCH).variable.map(r => [r.source, r.amount]).sort()).toEqual([['One', '100'], ['Three', '300'], ['Two', '200']]);
});

// Audit A-8: duplicate previous-month and plan files are pointed out, and the newest copy is used
test('CERT-DRIVE-2c two February files and two plan files: the user is warned, and the newest copy of each is used', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, month('February', { variable: [{ _id: 'o', sno: 1, source: 'Old copy', amount: '1', status: 'Paid' }] }));
  drive.put(FEB, month('February', { variable: [{ _id: 'n', sno: 1, source: 'New copy', amount: '2', status: 'Paid' }] }));   // stamped later = newer
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [{ name: 'Old Plan Bank' }] });
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [{ name: 'New Plan Bank' }] });
  drive.put(MARCH, month('March', { income: INCOME }));
  await app.open(); await fastRetry(page);
  await page.evaluate(() => { window.__toasts = []; const o = showToast; showToast = (...a) => { window.__toasts.push(a[0]); return o(...a); }; });
  await app.signIn(); await app.waitLoaded();
  await app.tab('Accounts');
  await expect.poll(() => page.evaluate(() => (plan.accounts || []).map(a => a.name))).toEqual(['New Plan Bank']);
  expect(await page.evaluate(() => prevMonth && prevMonth.totals.expPaid)).toBe(2);   // the newer February (₹2 paid), not the older (₹1)
  const toasts = await page.evaluate(() => window.__toasts);
  expect(toasts.some(t => t.includes(`2 files named February-2026_Salary_Tracker.json`))).toBe(true);
  expect(toasts.some(t => t.includes('2 files named Salary_Tracker_Plan.json'))).toBe(true);
});

// Re-review N-2: a staged row hand-copied from an already-carried (Migrated) row, keeping its id,
// is a new entry: it is carried, under its own id, and no duplicate id is written back
test('CERT-DRIVE-5c a staged copy of an already-Migrated row (same _id) is carried as a new entry', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, febStaged([
    { _id: 'g1', sno: 1, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Migrated' },
    { _id: 'g1', sno: 2, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Staged' }]));
  drive.put(MARCH, { ...month('March', { income: INCOME }), _carriedSourceIds: ['g1'],
    variable: [{ _id: 'variable_1', sno: 1, source: 'Gym', amount: '900', status: 'Pending', _carriedFromId: 'g1' }] });
  await app.open(); await fastRetry(page); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth.map(r => r.status)).toEqual(['Migrated', 'Migrated']);
  expect(new Set(drive.content(FEB).nextmonth.map(r => r._id)).size).toBe(2);
  expect(drive.content(MARCH).variable.map(r => [r.source, r.amount])).toEqual([['Gym', '900'], ['Gym', '900']]);
});

// Final review: hand-edited February (id-less staged row) + marking it Migrated fails + the user
// then opens February in the app and saves it → back in March the row must not be carried again
test('CERT-DRIVE-4c an id-less staged row is carried once even after the previous month is re-saved from the app', async ({ page, drive, app }) => {
  febAlwaysFails(drive);
  await start(page, drive, app, { feb: febStaged([{ sno: 1, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Staged' }]) });
  await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.length).toBe(1);
  expect(drive.content(FEB).nextmonth[0].status).toBe('Staged');           // could not be marked
  drive.beforeUpdate = null;
  // open February in the app and save it (its rows get the page's ids)
  await page.evaluate(async () => { pickerMonth = { month: 1, year: 2026 }; await applyMonth(); loadOrCreateCurrentMonth(); });
  await app.waitLoaded();
  await expect.poll(() => page.evaluate(() => currentMonth.month)).toBe(1);
  await page.evaluate(() => updateCell('nextmonth', data.nextmonth[0]._id, 'remarks', 'edited in app'));
  await page.locator('#saveBtn').click();
  await expect.poll(() => drive.content(FEB).nextmonth[0].remarks).toBe('edited in app');
  // back to March
  await page.evaluate(async () => { pickerMonth = { month: 2, year: 2026 }; await applyMonth(); loadOrCreateCurrentMonth(); });
  await app.waitLoaded();
  await expect.poll(() => page.evaluate(() => currentMonth.month)).toBe(2);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => data.variable.filter(r => r.source === 'Gym').length)).toBe(1);
  expect(drive.content(MARCH).variable.filter(r => r.source === 'Gym')).toHaveLength(1);
});

// Mutation check CERT-N2 was missed by CERT-DRIVE-5c: there the Migrated row comes first, which any
// order gives right. Here the staged copy comes FIRST in the file — only "settled rows keep their
// ids first" gives the copy its own id; otherwise it takes g1, matches the received g1 and is lost.
test('CERT-DRIVE-5d a staged copy listed BEFORE the already-Migrated original is still carried as a new entry', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, febStaged([
    { _id: 'g1', sno: 1, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Staged' },
    { _id: 'g1', sno: 2, source: 'Gym', amount: '900', targetSection: 'Variable', status: 'Migrated' }]));
  drive.put(MARCH, { ...month('March', { income: INCOME }), _carriedSourceIds: ['g1'],
    variable: [{ _id: 'variable_1', sno: 1, source: 'Gym', amount: '900', status: 'Pending', _carriedFromId: 'g1' }] });
  await app.open(); await fastRetry(page); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(FEB).nextmonth.map(r => r.status)).toEqual(['Migrated', 'Migrated']);
  expect(drive.content(FEB).nextmonth.map(r => r._id)).toEqual(['g1_2', 'g1']);   // the original keeps g1
  expect(drive.content(MARCH).variable.map(r => [r.source, r.amount])).toEqual([['Gym', '900'], ['Gym', '900']]);
});
