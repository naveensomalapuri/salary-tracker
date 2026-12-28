// Findings of the independent V2 release audit, and the two guards the mutation run showed were
// untested. Each test fails on the code before its fix. Fake Google Drive only (not proof of real
// Drive behaviour); every amount is invented.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json', FEB = 'February-2026_Salary_Tracker.json';
const APRIL = 'April-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';
const month = (m, rows = {}) => ({ ...masterTemplate(), _month: m, _year: 2026, ...rows });
const pay = amount => ({ income: [{ _id: 'i1', sno: 1, source: 'Pay', amount, status: 'Paid' }] });
const febWithStaged = () => month('February', { nextmonth: [{ _id: 'n1', sno: 1, source: 'Gym fee', amount: '600', targetSection: 'Variable', status: 'Staged' }] });
const addedOnPhone = c => { c.nextmonth.push({ _id: 'n2', source: 'Added on phone', amount: '50', targetSection: 'Variable', status: 'Draft' }); };

async function pickMonth(page, monthShort) {
  await page.locator('[title="Change Month"]').click();
  await page.locator('.month-chip', { hasText: monthShort }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
}

test('AUD-V2-01 carry-over: previous month saved elsewhere just before its version is read → that save is kept', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const febId = drive.put(FEB, febWithStaged());
  drive.put(MARCH, month('March', pay('100')));
  let touched = false;   // the phone saves February just as this device asks for its version
  await page.route(u => u.pathname === '/drive/v3/files/' + febId && !u.searchParams.has('alt'), async route => {
    if (!touched) { touched = true; drive.touch(FEB, addedOnPhone); }
    await route.fallback();
  });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r.source)).toEqual(['Gym fee']);
  await page.waitForTimeout(800);
  expect(touched).toBe(true);
  expect(drive.content(FEB).nextmonth.map(r => r.source)).toContain('Added on phone');
});

test('AUD-V2-01b carry-over: previous month saved elsewhere between version read and download → not overwritten', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const febId = drive.put(FEB, febWithStaged());
  drive.put(MARCH, month('March', pay('100')));
  let touched = false;
  await page.route(u => u.pathname === '/drive/v3/files/' + febId && u.searchParams.get('alt') === 'media', async route => {
    if (!touched) { touched = true; drive.touch(FEB, addedOnPhone); }
    await route.fallback();
  });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect.poll(() => drive.content(MARCH).variable.map(r => r.source)).toEqual(['Gym fee']);
  await page.waitForTimeout(800);
  expect(touched).toBe(true);
  // the February write was skipped: the phone's row is there and Gym fee is still Staged (the
  // next load recognises it as already carried, so it is not added twice)
  expect(drive.content(FEB).nextmonth.map(r => r.source + ':' + r.status)).toEqual(['Gym fee:Staged', 'Added on phone:Draft']);
  await expect(page.locator('#toast')).toContainText('changed elsewhere');
});

test('AUD-V2-02 goal re-saved after a conflict updates the right goal, by id', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [
    { id: 'gA', name: 'Car', target: '1000', saved: '0' }, { id: 'gB', name: 'Laptop', target: '2000', saved: '0' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.locator('.goal-card')).toHaveCount(2);
  await page.locator('.goal-card', { hasText: 'Laptop' }).getByRole('button', { name: 'Update' }).click();
  await page.locator('#goalSaved').fill('500');
  drive.touch(PLAN, p => { p.goals.unshift({ id: 'gC', name: 'Trip', target: '3000', saved: '0' }); });   // the phone adds a goal first
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#toast')).toContainText('changed on another device');
  await expect(page.locator('.goal-card')).toHaveCount(3);
  // Save again without re-entering: refused, form refilled with the latest Laptop values
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#goalError')).toContainText('changed on another device');
  await expect(page.locator('#goalName')).toHaveValue('Laptop');
  await expect(page.locator('#goalSaved')).toHaveValue('0');
  expect(drive.content(PLAN).goals.map(g => g.id + ':' + g.name + ':' + g.saved)).toEqual(['gC:Trip:0', 'gA:Car:0', 'gB:Laptop:0']);
  await page.locator('#goalSaved').fill('500');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#goalModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).goals.map(g => g.id + ':' + g.name + ':' + g.saved)).toEqual(['gC:Trip:0', 'gA:Car:0', 'gB:Laptop:500']);
});

test('AUD-V2-02b budgets: after a conflict the form is refilled; the other device\'s budgets are not replaced', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  drive.put(PLAN, { _schema: 1, budgets: { sections: { variable: '1000' }, categories: [] }, goals: [] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await page.getByRole('button', { name: 'Edit budgets' }).click();
  await page.locator('#bud-variable').fill('1500');
  drive.touch(PLAN, p => { p.budgets.sections.unexpected = '700'; });   // phone adds a budget first
  await page.locator('#budgetModal .btn-primary').click();
  await expect(page.locator('#toast')).toContainText('changed on another device');
  await page.locator('#budgetModal .btn-primary').click();               // same stale form again
  await expect(page.locator('#budgetError')).toContainText('changed on another device');
  await expect(page.locator('#bud-unexpected')).toHaveValue('700');
  expect(drive.content(PLAN).budgets.sections).toEqual({ variable: '1000', unexpected: '700' });
  await page.locator('#bud-variable').fill('1500');
  await page.locator('#budgetModal .btn-primary').click();
  await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).budgets.sections).toEqual({ variable: '1500', unexpected: '700' });
});

test('AUD-V2-03 sign out → sign in as another account: no budgets, goals or history of the first account are shown', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  drive.put(FEB, month('February', pay('77777')));
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [{ id: 'gA', name: 'OwnerGoal', target: '1000', saved: '0' }] });
  drive.put(MARCH, month('March', pay('5')), { owner: 'other' });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.locator('.goal-card')).toContainText('OwnerGoal');
  await page.locator('.trend-details summary').click();
  await expect(page.locator('.trend-table')).toContainText('77,777');
  await page.evaluate(() => { signOut(); }); await app.confirm(true);
  await page.evaluate(() => { window.__fakeAccount = 'other'; });
  await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.locator('#content')).toContainText('Monthly trend');
  await page.waitForTimeout(800);
  const txt = await page.locator('#content').evaluate(el => el.textContent);
  expect(txt).not.toContain('OwnerGoal');
  expect(txt).not.toContain('77,777');
});

test('MUT-after-search: a stale month search finishing late does not wipe the new month\'s comparison', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('1000')));
  drive.put(APRIL, month('April', pay('2000')));
  let releaseMarch, held = false;
  const gate = new Promise(r => { releaseMarch = r; });
  await page.route(u => u.pathname === '/drive/v3/files', async route => {
    const q = new URL(route.request().url()).searchParams.get('q') || '';
    if (!held && q.includes(MARCH)) { held = true; await gate; }   // only March's first search hangs
    await route.fallback();
  });
  await app.open(); await app.signIn();
  await expect.poll(() => held).toBe(true);
  await pickMonth(page, 'Apr');
  await page.getByRole('button', { name: /Load \/ Create Month File/ }).click();
  await expect(page.locator('#content')).toContainText('Compared to March 2026');
  releaseMarch();
  await page.waitForTimeout(800);
  await page.evaluate(() => switchTab('dashboard'));
  await expect(page.locator('#monthDisplay')).toHaveText('April 2026');
  await expect(page.locator('#content')).toContainText('Compared to March 2026');
});

test('MUT-signOut: a month download finishing after sign-out binds nothing', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('1000')));
  const release = drive.hold('download');   // version already read, content still in flight
  await app.open(); await app.signIn();
  await expect.poll(() => drive.log.some(l => l.kind === 'download' && l.name === MARCH)).toBe(true);
  await page.evaluate(() => { signOut(); }); await app.confirm(true);
  release();
  await page.waitForTimeout(800);
  await expect(page.locator('#splash')).toBeVisible();
  expect(await page.evaluate(() => [currentFileId, Object.keys(data).length])).toEqual([null, 0]);
});

test('MUT-plan-create: a plan created on another device after we looked is never duplicated or replaced', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.getByRole('button', { name: 'Add goal' })).toBeVisible();   // no plan file yet
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [{ id: 'gP', name: 'Phone goal', target: '900', saved: '0' }] });
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.locator('#goalName').fill('Laptop'); await page.locator('#goalTarget').fill('2000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#toast')).toContainText('created on another device');
  expect(drive.byName(PLAN)).toHaveLength(1);
  expect(drive.content(PLAN).goals.map(g => g.name)).toEqual(['Phone goal']);
  expect(drive.log.filter(l => l.kind === 'create' && l.name === PLAN)).toHaveLength(0);
});

test('MUT-plan-load-order: an older plan load finishing last does not replace the newer plan on screen', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  const planId = drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [{ id: 'g1', name: 'Old name', target: '900', saved: '0' }] });
  let release, first = true;
  const gate = new Promise(r => { release = r; });
  await page.route(u => u.pathname === '/drive/v3/files/' + planId && u.searchParams.get('alt') === 'media', async route => {
    if (!first) return route.fallback();
    first = false;
    const snapshot = JSON.stringify(drive.content(PLAN));   // what Drive held when this read started
    await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: snapshot });
  });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect.poll(() => first).toBe(false);                // first load is stuck in its download
  drive.touch(PLAN, p => { p.goals[0].name = 'New name'; });
  await page.evaluate(() => loadPlan(true));                // a newer load (as after a save conflict)
  await expect(page.locator('.goal-card')).toContainText('New name');
  release();
  await page.waitForTimeout(800);
  await page.evaluate(() => switchTab('insights'));
  await expect(page.locator('.goal-card')).toContainText('New name');
});

// ── Re-audit of the fixes above ──
test('REAUD-1 Save pressed again while the conflict reload is still running is refused; the other device\'s plan survives', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  const planId = drive.put(PLAN, { _schema: 1, budgets: { sections: { variable: '1000' }, categories: [] }, goals: [{ id: 'g1', name: 'Car', target: '1000', saved: '0' }] });
  let downloads = 0, relDl;
  const dlGate = new Promise(r => { relDl = r; });
  await page.route(u => u.pathname === '/drive/v3/files/' + planId && u.searchParams.get('alt') === 'media', async route => {
    if (++downloads === 2) await dlGate;                      // the conflict reload hangs in its download
    await route.fallback();
  });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await page.getByRole('button', { name: 'Edit budgets' }).click();
  await page.locator('#bud-variable').fill('1500');
  drive.touch(PLAN, p => { p.goals.push({ id: 'gP', name: 'PhoneGoal', target: '5', saved: '0' }); });
  await page.locator('#budgetModal .btn-primary').click();
  await expect(page.locator('#toast')).toContainText('changed on another device');
  await expect.poll(() => downloads).toBe(2);
  await page.locator('#budgetModal .btn-primary').click();   // again, before the reload finished
  await expect(page.locator('#toast')).toContainText('changed while this change was waiting');
  relDl();
  await expect.poll(() => page.evaluate(() => planState)).toBe('ready');
  await page.waitForTimeout(500);
  expect(drive.content(PLAN).goals.map(g => g.name)).toEqual(['Car', 'PhoneGoal']);
  expect(drive.content(PLAN).budgets.sections).toEqual({ variable: '1000' });
  // the next Save refills the form from the latest plan; saving then keeps both changes
  await page.locator('#budgetModal .btn-primary').click();
  await expect(page.locator('#budgetError')).toContainText('changed on another device');
  await page.locator('#bud-variable').fill('1500');
  await page.locator('#budgetModal .btn-primary').click();
  await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  expect(drive.content(PLAN).goals.map(g => g.name)).toEqual(['Car', 'PhoneGoal']);
  expect(drive.content(PLAN).budgets.sections).toEqual({ variable: '1500' });
});

test('REAUD-2 an earlier-months load of the first account finishing after another account signed in shows nothing of it', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month('March', pay('100')));
  const febId = drive.put(FEB, month('February', pay('77777')));
  drive.put(MARCH, month('March', pay('5')), { owner: 'other' });
  let rel, held = false;
  const gate = new Promise(r => { rel = r; });
  await page.route(u => u.pathname === '/drive/v3/files/' + febId && u.searchParams.get('alt') === 'media', async route => {
    // hold the Insights history read (not the earlier previous-month read)
    if (!held && await page.evaluate(() => history.state === 'loading').catch(() => false)) { held = true; await gate; }
    await route.fallback();
  });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect.poll(() => held).toBe(true);
  await page.evaluate(() => { signOut(); }); await app.confirm(true);
  await page.evaluate(() => { window.__fakeAccount = 'other'; });
  await app.signIn(); await app.waitLoaded();
  await app.tab('Insights');
  await expect(page.locator('#content')).not.toContainText('Reading earlier months');
  rel();
  await page.waitForTimeout(1000);
  await page.evaluate(() => switchTab('insights'));
  expect(await page.locator('#content').evaluate(el => el.textContent)).not.toContain('77,777');
});
