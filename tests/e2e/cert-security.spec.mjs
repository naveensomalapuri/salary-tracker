// Certification audit 2026-12-29 — Security & Privacy Council (CERT-SEC-*).
// Defensive tests in a real browser against the FAKE Google/Drive (tests/e2e/fake-google.mjs).
// Not proof of real Google OAuth/Drive behaviour. Every name, amount and token is invented.
// Confirmed defects are test.fail('CERT-SEC-<n> …') so the suite still passes.
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const MARCH = 'March-2026_Salary_Tracker.json', FEB = 'February-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';

// One payload per field, tagged so a firing payload names the field it came from. It tries:
// element injection, double-quoted attribute breakout, single-quoted JS-string breakout (inline
// handlers), </textarea>/</title> breakout and a raw <script>.
const P = tag => `${tag}<img src=x onerror="__xss.push('${tag}-img')">"><svg onload="__xss.push('${tag}-attr')"></svg>');__xss.push('${tag}-js');//'</textarea></title><script>__xss.push('${tag}-script')</script>`;

async function armXss(page) {
  await page.addInitScript(() => { window.__xss = []; });
}
// Anything injected or executed? Waits a moment so async onerror/onload handlers get to run.
async function expectNoXss(page, where) {
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => ({
    fired: window.__xss || 'missing',
    injected: [...document.querySelectorAll('img[src="x"], svg[onload], [onerror], body script:not([src])')].map(e => e.outerHTML.slice(0, 80)),
    polluted: ({}).polluted ?? null,
  }));
  expect(r, where).toEqual({ fired: [], injected: [], polluted: null });
}

function richRow(tag, extra = {}) {
  return { source: P(tag + 'src'), category: P(tag + 'cat'), subcategory: P(tag + 'sub'), paymentMode: P(tag + 'mode'),
    accountUsed: P(tag + 'acct'), accountReceived: P(tag + 'acctR'), description: P(tag + 'desc'), remarks: P(tag + 'rem'),
    month: P(tag + 'mon'), loanNumber: P(tag + 'loan'), interestRate: P(tag + 'rate'), date: P(tag + 'date'),
    personName: P(tag + 'person'), ...extra };
}
function xssMonth(m) {
  return { ...masterTemplate(), _month: m, _year: 2026,
    income:     [{ _id: 'i1', sno: 1, ...richRow('INC'), amount: '90000', status: 'Paid' }],
    savings:    [{ _id: 's1', sno: 1, ...richRow('SAV'), amount: '5000', status: 'Saved', targetAmount: '10000' }],
    fixed:      [{ _id: 'f1', sno: 1, ...richRow('FIX'), amount: '5000', status: 'Pending', dateToPay: '5', totalLoanAmount: '100000', pendingAmount: '50000', interestRate: '9%' }],
    semifixed:  [{ _id: 'sf1', sno: 1, ...richRow('SEMI'), amount: '800', status: 'Paid', transferTo: P('SEMIxfer') }],
    variable:   [{ _id: 'v1', sno: 1, ...richRow('VAR'), amount: '1500', status: 'Paid' },
                 { _id: "v2');__xss.push('id');//", sno: 2, ...richRow('VAR2', { accountUsed: '' }), amount: '700', status: P('VARstatus') },
                 { _id: 'v3', sno: 3, ...richRow('VAR3', { accountUsed: '' }), amount: P('VARamt'), status: 'Paid' }],
    unexpected: [{ _id: 'u1', sno: 1, ...richRow('UNX'), amount: '300', status: 'Delayed' }],
    lending:    [{ _id: 'l1', sno: 1, ...richRow('LEND'), type: 'Lent', amount: '2000', returned: '500', status: 'Pending', dateGiven: P('LENDdate') }],
    nextmonth:  [{ _id: 'n1', sno: 1, ...richRow('NEXT'), targetSection: 'Variable', amount: '100', status: 'Staged' }],
  };
}
const xssPlan = () => ({ _schema: 1,
  budgets: { sections: { variable: '1000' }, categories: [{ name: P('BUDcat'), limit: '100' }, { name: P('VARcat'), limit: '10' }] },
  goals: [{ name: P('GOAL'), target: '10000', saved: '100', targetDate: P('GOALdate'), monthly: P('GOALmonthly') }],
  accounts: [{ id: 'acc1', name: P('VARacct'), kind: P('KIND'), aliases: [P('ALIAS')], modes: [P('LINKMODE')] },
             { id: 'acc2', name: 'Plain Bank', kind: 'Bank account' }] });

function seedXss(drive) {
  const master = masterTemplate();
  master.income[0].source = P('MASTERsrc');
  master.variable = [{ sno: 1, source: P('MASTERvar'), category: P('MASTERcat'), paymentMode: P('MASTERmode'), amount: '', status: 'Pending' }];
  drive.put('master.json', master, { id: MASTER_ID });
  drive.put(FEB, xssMonth('February'));
  drive.put(MARCH, xssMonth('March'));
  drive.put(PLAN, xssPlan());
}
async function openAllDetails(page) {
  await page.evaluate(() => document.querySelectorAll('#content details').forEach(d => { d.open = true; }));
}

const TABS = ['Dashboard', 'Insights', 'Accounts', 'Income', 'Savings', 'Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected', 'Carry to Next Month', 'Lending'];

test('SEC-XSS-01 hostile text in Drive files (month, previous month, master, plan) never executes on any tab or dialog', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  await armXss(page);
  seedXss(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  for (const t of TABS) {
    await app.tab(t);
    if (t === 'Insights') await expect(page.locator('#content')).toContainText('Savings goals');
    if (t === 'Accounts') await expect(page.locator('#content')).not.toContainText('Reading your account list');
    await openAllDetails(page);
    await expectNoXss(page, 'tab ' + t);
  }
  // the payload really reached the page, as text
  await app.tab('Variable');
  await expect(page.locator('#content')).toContainText('VARsrc', { timeout: 5000 }).catch(async () => {
    // desktop shows the text inside <input value>, phones in card titles
    expect(await page.evaluate(() => [...document.querySelectorAll('#content input')].some(i => i.value.startsWith('VARsrc<img')))).toBe(true);
  });
  // focus/blur money inputs (onfocus/onblur handlers swap in data-raw)
  const money = page.locator('#content input.money-input').first();
  if (await money.count()) { await money.focus(); await money.blur(); }
  await expectNoXss(page, 'money input focus');
  // dialogs fed with Drive text
  await app.tab('Accounts');
  await page.getByRole('button', { name: 'Manage accounts' }).first().click();
  await expect(page.locator('#accountsModal')).toHaveClass(/open/);
  await expectNoXss(page, 'Manage accounts dialog');
  await page.locator('#accountsModal').getByRole('button', { name: 'Cancel' }).click();
  await app.tab('Insights');
  await page.getByRole('button', { name: /Edit budgets/ }).click();
  await expectNoXss(page, 'budget dialog');
  await page.locator('#budgetModal').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /Update/ }).first().click();
  await expect(page.locator('#goalName')).toHaveValue(P('GOAL'));   // shown as the literal text (maxlength limits typing only)
  await expectNoXss(page, 'goal dialog');
  await page.locator('#goalModal').getByRole('button', { name: 'Cancel' }).click();
  // delete-row confirmation names the row
  await app.tab('Income');
  await app.deleteRow('i1');
  await expect(page.locator('#confirmModalBody')).toContainText('INCsrc<img src=x');
  await expectNoXss(page, 'delete confirm');
  await app.confirm(false);
  // master JSON editor
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  await expect(page.locator('#masterJsonEditor')).toHaveValue(/MASTERvar/);
  await expectNoXss(page, 'master JSON editor');
  expect(app.consoleErrors.filter(e => e.startsWith('pageerror'))).toEqual([]);
});

test('SEC-XSS-02 hostile text typed into forms (Add Entry, inline edit, goal, budget, account) never executes, also after save + reload', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  await armXss(page);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [] });
  await app.open(); await app.signIn(); await app.waitLoaded();

  await app.tab('Variable');
  await page.getByRole('button', { name: /Add Entry/ }).click();
  const form = page.locator('#addRowForm');
  await form.locator('[name="source"]').fill(P('FORMsrc'));
  await form.locator('[name="category"]').fill(P('FORMcat'));
  await form.locator('[name="subcategory"]').fill(P('FORMsub'));
  await form.locator('[name="description"]').fill(P('FORMdesc'));
  await form.locator('[name="remarks"]').fill(P('FORMrem'));
  await form.locator('[name="amount"]').fill('250');
  await form.locator('[name="status"]').selectOption('Paid');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#confirmModal')).toHaveClass(/open/);
  await expectNoXss(page, 'also-add-to-master confirm');
  await app.confirm(true, 'Also add to Master?');
  await expect.poll(() => JSON.stringify(drive.content('master.json'))).toContain('FORMsrc');
  await expectNoXss(page, 'after add');
  for (const t of ['Dashboard', 'Insights', 'Accounts', 'Variable']) { await app.tab(t); await openAllDetails(page); await expectNoXss(page, 'after add, tab ' + t); }

  // inline edit of an existing cell (desktop table input / mobile card input)
  await app.tab('Variable');
  const id = await page.evaluate(() => data.variable[0]._id);
  let cell;
  if (await app.isMobile()) {
    const c = page.locator(`.row-card[data-id="${id}"]`);
    await c.locator('summary').click();
    cell = c.locator('.row-card-body input[type="text"]:not(.money-input)').first();
  } else {
    await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
    cell = page.locator(`tr[data-id="${id}"] input.w-text`).first();
  }
  await cell.fill(P('INLINE'));
  await cell.press('Tab');
  await expect.poll(() => page.evaluate(() => JSON.stringify(data.variable[0]))).toContain('INLINE');
  await openAllDetails(page);
  await expectNoXss(page, 'after inline edit');

  // goal + budget category with payloads (stored in the plan file)
  await app.tab('Insights');
  await page.getByRole('button', { name: /Add goal/ }).click();
  await page.locator('#goalName').fill(P('G').slice(0, 60));
  await page.locator('#goalTarget').fill('1000');
  await page.locator('#goalModal').getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('#goalModal')).not.toHaveClass(/open/);
  await expectNoXss(page, 'after goal save');
  await page.getByRole('button', { name: /Set budgets|Edit budgets/ }).click();
  await page.locator('#budgetCatRows input[aria-label="Category"]').first().fill(P('B').slice(0, 60));
  await page.locator('#budgetCatRows input[aria-label="Monthly limit"]').first().fill('100');
  await page.locator('#budgetModal').getByRole('button', { name: 'Save budgets' }).click();
  await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  await expectNoXss(page, 'after budget save');

  // account names with < > are refused (and the refusal message is shown as text)
  await app.tab('Accounts');
  await page.getByRole('button', { name: 'Manage accounts' }).first().click();
  await page.locator('#accountRows input[aria-label="Account name"]').first().fill('<img src=x onerror=__xss.push(1)>');
  await page.locator('#accountsModal').getByRole('button', { name: 'Save accounts' }).click();
  await expect(page.locator('#accountsError')).toContainText('use letters, numbers and simple punctuation');
  await expectNoXss(page, 'account name refused');
  expect(drive.content(PLAN).accounts).toEqual([]);
  await page.locator('#accountsModal').getByRole('button', { name: 'Cancel' }).click();

  // save the month, reload the page, read everything back from Drive
  await page.locator('#saveBtn').click();
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  expect(JSON.stringify(drive.content(MARCH))).toContain('FORMdesc');
  await page.reload(); await app.signIn(); await app.waitLoaded();
  for (const t of TABS) { await app.tab(t); await openAllDetails(page); await expectNoXss(page, 'after reload, tab ' + t); }
});

test('SEC-XSS-03 restore from a hostile backup file (payload file name, payload values, __proto__ keys) never executes or pollutes', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  await armXss(page);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const backup = JSON.stringify(xssMonth('March')).replace(/^\{/, '{"__proto__":{"polluted":"top"},"constructor":{"prototype":{"polluted":"ctor"}},');
  // a row-level __proto__ object is a nested value: refused outright (SEC-V2-05)
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#restoreFile').setInputFiles({ name: 'rowproto.json', mimeType: 'application/json',
    buffer: Buffer.from(backup.replace('"_id":"v1",', '"_id":"v1","__proto__":{"polluted":"row"},')) });
  await expect(page.locator('#toast')).toContainText('nested value');
  await expectNoXss(page, 'row __proto__ refused');
  await page.locator('#restoreFile').setInputFiles({ name: `${P('FILENAME')}.json`, mimeType: 'application/json', buffer: Buffer.from(backup) });
  await expect(page.locator('#restoreModal')).toHaveClass(/open/);
  await expect(page.locator('#restoreBody')).toContainText('FILENAME<img src=x');
  await expectNoXss(page, 'restore preview');
  await page.locator('#restoreConfirm').click();
  for (const t of TABS) { await app.tab(t); await openAllDetails(page); await expectNoXss(page, 'after restore, tab ' + t); }
  await page.locator('#saveBtn').click();
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  const saved = drive.content(MARCH);
  // top-level unsafe keys are dropped on load (SEC-V2-08); JSON.parse made them own keys, never prototypes
  expect(Object.keys(saved).filter(k => ['__proto__', 'constructor', 'prototype'].includes(k))).toEqual([]);
});

test('SEC-IMP-01 a backup larger than 2 MB is refused before it is parsed', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const big = '{"variable":[' + Array.from({ length: 30000 }, (_, i) => `{"source":"row ${i} ${'x'.repeat(60)}","amount":"1"}`).join(',') + ']}';
  expect(big.length).toBeGreaterThan(2 * 1024 * 1024);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#restoreFile').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(big) });
  await expect(page.locator('#toast')).toContainText('larger than 2 MB');
  await expect(page.locator('#restoreModal')).not.toHaveClass(/open/);
});

test('SEC-XSS-04 Drive/HTTP error text shown in toasts is rendered as text', async ({ page, drive, app }) => {
  await armXss(page);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), variable: [{ _id: 'v1', sno: 1, source: 'Tea', amount: '10', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  // registered after the fake: the next month upload answers 500 with a hostile body
  await page.route('https://www.googleapis.com/upload/drive/v3/files/**', r =>
    r.fulfill({ status: 500, contentType: 'text/html', body: P('HTTPERR') }), { times: 1 });
  await app.tab('Variable');
  await page.evaluate(() => { data.variable[0].remarks = 'x'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#toast')).toContainText('HTTPERR<img src=x');
  await expectNoXss(page, 'upload error toast');
  // malformed month file: the parser message goes to a toast as text
  await page.route(/\/drive\/v3\/files\/[^/?]+\?alt=media/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"variable":[{"source":"' + P('BADJSON') + '"' }), { times: 1 });
  await page.evaluate(() => loadJsonData(currentFileId));
  await expect(page.locator('#toast')).toContainText('Load error');
  await expectNoXss(page, 'parse error toast');
});

test('SEC-XLS-01 Excel export: text starting with = + - @ is written as plain text cells, never as formulas', async ({ page, drive, app }) => {
  const INJ = ['=HYPERLINK("http://example.invalid","click")', '+1+1', '-2+3', '@SUM(1,1)', '=cmd|\' /C calc\'!A0', '\t=1+1'];
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), _month: 'March', _year: 2026,
    variable: INJ.map((s, i) => ({ _id: 'v' + i, sno: i + 1, source: s, category: s, remarks: s, amount: '10', status: 'Paid' })) });
  await app.open(); await app.signIn(); await app.waitLoaded();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Excel/ }).first().click();
  const b64 = fs.readFileSync(await (await dl).path()).toString('base64');
  const cells = await page.evaluate(b64 => {
    const w = XLSX.read(b64, { type: 'base64', cellFormula: true });
    const out = [];
    for (const n of w.SheetNames) { const ws = w.Sheets[n]; for (const ref of Object.keys(ws)) if (ref[0] !== '!') out.push({ n, ref, t: ws[ref].t, v: ws[ref].v, f: ws[ref].f ?? null }); }
    return out;
  }, b64);
  expect(cells.filter(c => c.f !== null)).toEqual([]);                       // no formula cell anywhere
  for (const s of INJ) {
    const hits = cells.filter(c => c.v === s);
    expect(hits.length, s).toBeGreaterThanOrEqual(3);                       // Source, Category, Remarks columns (+ Dashboard category)
    expect(hits.every(c => c.t === 's'), s).toBe(true);
  }
});

const SECRET_NAME = 'Zyxwv Payee Qq', SECRET_AMT = '987654.32';
function seedSecret(drive) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, { ...masterTemplate(), _month: 'March', _year: 2026,
    income: [{ _id: 'i1', sno: 1, source: SECRET_NAME, amount: SECRET_AMT, status: 'Paid' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Rent ' + SECRET_NAME, category: 'Housing', amount: '12345', status: 'Paid' }] });
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [{ name: 'Goal ' + SECRET_NAME, target: '50000' }], accounts: [] });
}

test('SEC-PRIV-01 nothing financial or the token reaches localStorage, sessionStorage, cookies, the console or a non-Google host', async ({ page, drive, app, context }) => {
  const consoleAll = [], hosts = new Set();
  page.on('console', m => consoleAll.push(m.type() + ': ' + m.text()));
  page.on('request', r => hosts.add(new URL(r.url()).host));
  seedSecret(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  for (const t of ['Dashboard', 'Insights', 'Accounts', 'Income', 'Variable']) await app.tab(t);
  await page.evaluate(() => { data.variable[0].remarks = 'edited'; markDirty(); });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#syncBar')).not.toHaveClass(/visible/);
  drive.failNext = { kind: 'download', status: 500, times: 10 };   // a failing read logs an error
  await page.evaluate(() => loadJsonData(currentFileId)).catch(() => {});
  const store = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }));
  expect(Object.keys(store.local).sort()).toEqual(['st_client_id', 'st_folder_id', 'st_master_id']);   // theme only once toggled
  expect(store.session).toEqual({});
  expect(store.cookie).toBe('');
  expect((await context.cookies()).length).toBe(0);
  const blob = JSON.stringify(store) + '\n' + consoleAll.join('\n');
  for (const s of [SECRET_NAME, '987654', '9,87,654', 'fake-token']) expect(blob, s).not.toContain(s);
  expect(consoleAll.some(l => l.startsWith('error'))).toBe(true);   // proves the console was captured
  const allowed = ['127.0.0.1', 'accounts.google.com', 'www.googleapis.com', 'cdnjs.cloudflare.com', 'code.jquery.com', 'cdn.datatables.net'];
  expect([...hosts].filter(h => !allowed.some(a => h === a || h.startsWith(a + ':')))).toEqual([]);
  fs.mkdirSync('docs/certification/evidence', { recursive: true });
  if (test.info().project.name === 'desktop-chromium')
    fs.writeFileSync('docs/certification/evidence/sec-priv-01-hosts-console.txt',
      `SEC-PRIV-01 (desktop-chromium, fake Drive)\nhosts contacted: ${[...hosts].sort().join(', ')}\nstorage: ${JSON.stringify(store)}\nconsole lines (${consoleAll.length}):\n${consoleAll.map(l => l.slice(0, 200)).join('\n')}\n`);
});

test('SEC-AUTH-01 sign-out revokes the token, forgets it, and later Drive calls carry no token', async ({ page, drive, app }) => {
  seedSecret(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await page.evaluate(() => { const real = google.accounts.oauth2.revoke; window.__revoked = []; google.accounts.oauth2.revoke = (t, cb) => { window.__revoked.push(t); real(t, cb); }; });
  const scope = await page.evaluate(() => SCOPES);
  expect(scope).toBe('https://www.googleapis.com/auth/drive');   // full Drive scope: open risk SEC-V2-01
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await app.confirm(true, 'Sign Out');
  await expect(page.locator('#splash')).toBeVisible();
  expect(await page.evaluate(() => ({ revoked: window.__revoked, token: accessToken, signedIn, email: signedInEmail, data: JSON.stringify(data) })))
    .toEqual({ revoked: ['fake-token'], token: null, signedIn: false, email: '', data: '{}' });
  const n = drive.log.length;
  await page.evaluate(() => driveList("name='x'").catch(e => e.message)).then(m => expect(m).toBe('Not signed in'));
  expect(drive.log.length).toBe(n);
});

test('CERT-SEC-2 after sign-out no financial data from the previous session remains in the page (DOM / editors)', async ({ page, drive, app }) => {
  seedSecret(drive);
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#content')).toContainText('9,87,654.32');
  await app.tab('Income');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Edit Master JSON/ }).click();
  await expect(page.locator('#masterJsonEditor')).toHaveValue(/Employer Ltd/);
  await page.locator('#masterJsonModal').getByRole('button', { name: 'Cancel' }).click();
  // dialog bodies built from your figures (restore preview, accounts, budgets, goals) — audit A-5
  await page.evaluate(() => { for (const id of ['restoreBody', 'accountsForm', 'budgetForm', 'goalForm'])
    document.getElementById(id).innerHTML = '<p>Zyxwv Payee Qq ₹9,87,654.32</p><input value="Zyxwv Payee Qq">'; restoreCandidate = { obj: {}, fileName: 'x' }; });
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await app.confirm(true, 'Sign Out');
  await expect(page.locator('#splash')).toBeVisible();
  expect(await page.evaluate(() => restoreCandidate)).toBe(null);
  const residue = await page.evaluate(() => {
    const html = document.body.innerHTML;
    const values = [...document.querySelectorAll('input, textarea')].map(e => e.value).join('\n');
    return { content: document.getElementById('content').innerHTML.length,
      secretInDom: html.includes('Zyxwv Payee Qq') || values.includes('Zyxwv Payee Qq'),
      amountInDom: html.includes('9,87,654.32'),
      masterInEditor: document.getElementById('masterJsonEditor').value.includes('Employer Ltd') };
  });
  fs.mkdirSync('docs/certification/evidence', { recursive: true });
  if (test.info().project.name === 'desktop-chromium')
    fs.writeFileSync('docs/certification/evidence/sec-cert-sec-2-signout-residue.txt', 'CERT-SEC-2 residue after sign-out (desktop-chromium, fake Drive): ' + JSON.stringify(residue) + '\n');
  expect(residue).toEqual({ content: 0, secretInDom: false, amountInDom: false, masterInEditor: false });
});

test('SEC-CSP-01 page loads with the meta CSP and SRI-pinned CDN scripts; an injected <base> is ignored', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  const violations = [];
  page.on('console', m => { if (/Content.Security.Policy|Refused/i.test(m.text())) violations.push(m.text()); });
  await app.open();
  const info = await page.evaluate(() => ({
    csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]').content,
    scripts: [...document.scripts].filter(s => s.src && !s.src.startsWith(location.origin)).map(s => ({ src: s.src, sri: s.integrity })),
    libs: { xlsx: typeof XLSX !== 'undefined', jq: typeof jQuery !== 'undefined' && jQuery.fn.jquery, dt: !!(window.jQuery && jQuery.fn.DataTable) },
  }));
  expect(info.csp).toBe("object-src 'none'; base-uri 'none'; form-action 'none'");
  for (const s of info.scripts.filter(s => !s.src.includes('accounts.google.com'))) expect(s.sri, s.src).toMatch(/^sha384-/);
  expect(info.libs).toEqual({ xlsx: true, jq: '3.7.1', dt: true });   // SRI hashes matched (a mismatch blocks the script)
  // the CSP really enforces base-uri: an injected <base> is ignored
  const baseIgnored = await page.evaluate(() => { const b = document.createElement('base'); b.href = 'https://evil.invalid/'; document.head.prepend(b); const ok = document.baseURI.startsWith(location.origin); b.remove(); return ok; });
  expect(baseIgnored).toBe(true);
  // and it does NOT restrict inline script (no script-src) — documented open risk SEC-V2-01
  expect(await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__inlineRan = 1'; document.body.appendChild(s); return window.__inlineRan; })).toBe(1);
});

test('CERT-SEC-1 an account literally named "constructor" keeps its row in the Accounts "Month by month" table', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(PLAN, { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [] });
  // Feb: ₹100.00 paid on "constructor"; Mar: ₹500.00 paid on "constructor" + ₹50.00 on "Plain Bank"
  drive.put(FEB, { ...masterTemplate(), _month: 'February', _year: 2026, variable: [{ _id: 'f1', sno: 1, source: 'a', amount: '100', status: 'Paid', accountUsed: 'constructor' }] });
  drive.put(MARCH, { ...masterTemplate(), _month: 'March', _year: 2026, variable: [
    { _id: 'v1', sno: 1, source: 'b', amount: '500', status: 'Paid', accountUsed: 'constructor' },
    { _id: 'v2', sno: 2, source: 'c', amount: '50', status: 'Paid', accountUsed: 'Plain Bank' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await app.tab('Accounts');
  const table = page.locator('table.acct-trend');
  await expect(table).toBeVisible();
  await expect(table.locator('tr.total')).toContainText('₹550.00');      // Mar total 500 + 50 (shown either way)
  await expect(table.locator('tbody tr', { hasText: 'Plain Bank' })).toContainText('₹50.00');
  const rows = await table.locator('tbody tr').allInnerTexts();
  fs.mkdirSync('docs/certification/evidence', { recursive: true });
  if (test.info().project.name === 'desktop-chromium')
    fs.writeFileSync('docs/certification/evidence/sec-cert-sec-1-trend-rows.txt', 'CERT-SEC-1 Accounts "Month by month" rows (desktop-chromium, fake Drive):\n' + rows.join('\n') + '\n');
  // expected by hand: a "constructor" row with Feb ₹100.00 and Mar ₹500.00
  await expect(table.locator('tbody tr', { hasText: 'constructor' })).toContainText('₹500.00', { timeout: 2000 });
});
