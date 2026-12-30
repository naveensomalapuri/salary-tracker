// CERT-UX — UI/UX & Accessibility certification audit (2026-12-29, commit e2a2bd5).
// Fake Google / fake Drive only (tests/e2e/fake-google.mjs). Every name and amount is invented.
// Confirmed defects are expected failures: test.fail('CERT-UX-<n> …').
// Evidence (axe findings, layout measurements) is written to docs/certification/evidence/ux-*.txt
// and screenshots to docs/certification/evidence/screens/ when CERT_UX_EVIDENCE=1.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EVID = path.join(ROOT, 'docs/certification/evidence');
const SCREENS = path.join(EVID, 'screens');
const WRITE = process.env.CERT_UX_EVIDENCE === '1';
const evidence = (name, text) => { if (WRITE) { fs.mkdirSync(EVID, { recursive: true }); fs.writeFileSync(path.join(EVID, name), text); } };
if (WRITE) fs.mkdirSync(SCREENS, { recursive: true });
const shot = async (page, name, opts = {}) => { if (WRITE) await page.screenshot({ path: path.join(SCREENS, name), scale: 'css', ...opts }); };

const MARCH = 'March-2026_Salary_Tracker.json', FEB = 'February-2026_Salary_Tracker.json', PLAN = 'Salary_Tracker_Plan.json';
const TABS = ['Dashboard', 'Insights', 'Accounts', 'Income', 'Savings', 'Fixed Exp', 'Bills & Utilities', 'Variable', 'Unexpected', 'Carry to Next Month', 'Lending'];
const BIG = '999999999.99';           // ₹99,99,99,999.99 — the largest amount in the audit scope
const BIG_TXT = '₹99,99,99,999.99';   // Indian grouping, written by hand
const LONG = 'Extraordinarily Long Merchant Name Private Limited Bengaluru Koramangala Branch';

const month = (m, rows) => ({ ...masterTemplate(), _month: m, _year: 2026, ...rows });
function marchRows() {
  return {
    income: [{ _id: 'i1', sno: 1, source: 'Employer Ltd', category: 'Salary', amount: '50000', status: 'Paid', dateReceived: '2026-03-01' }],
    savings: [{ _id: 's1', sno: 1, source: 'RD', category: 'Deposit', amount: '5000', status: 'Saved' }],
    fixed: [{ _id: 'f1', sno: 1, source: 'Home Loan', category: 'Loan', amount: '21450', status: 'Pending', dateToPay: '5', totalLoanAmount: '2500000', pendingAmount: '1900000', interestRate: '8.4%', accountUsed: 'Test CC' }],
    semifixed: [{ _id: 'sf1', sno: 1, source: 'Rent', category: 'Housing', amount: '12000', status: 'Paid', dateToPay: '1' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', amount: '3640.25', status: 'Paid', date: '2026-03-02', accountUsed: 'Test CC' },
               { _id: 'v2', sno: 2, source: 'Course', category: 'Education', amount: '4999', status: 'Pending' }],
    unexpected: [{ _id: 'u1', sno: 1, source: 'Doctor', category: 'Health', amount: '800', status: 'Paid' }],
    lending: [{ _id: 'l1', sno: 1, personName: 'Ravi', type: 'Lent', amount: '10000', returned: '4000', balance: '6000', status: 'Partially Paid', dueDate: '2026-03-05' }],
    nextmonth: [{ _id: 'n1', sno: 1, source: 'Gym fee', amount: '6000', targetSection: 'Variable', status: 'Staged' }],
  };
}
// Stress month: the maximum amount and very long names in every section
function bigRows() {
  const r = marchRows();
  for (const k of Object.keys(r)) for (const row of r[k]) {
    row.amount = BIG;
    if ('source' in row) row.source = LONG; if ('personName' in row) row.personName = LONG; if ('category' in row) row.category = LONG.slice(0, 40);
  }
  r.lending[0].returned = '0'; r.lending[0].balance = BIG;
  r.fixed[0].totalLoanAmount = BIG; r.fixed[0].pendingAmount = BIG;
  return r;
}
const PLAN_DOC = (big = false) => ({ _schema: 1,
  budgets: { sections: { variable: big ? BIG : '20000' }, categories: [{ name: 'Food', limit: big ? BIG : '8000' }] },
  goals: [{ id: 'g1', name: big ? LONG : 'Emergency fund', target: big ? BIG : '120000', saved: big ? '1' : '30000', targetDate: '2026-12', monthly: '9000' }],
  accounts: [{ id: 'acc_a1', name: big ? 'Extraordinarily Long Card' : 'Test CC', kind: 'Credit card', aliases: ['Test CC'] }, { id: 'acc_a2', name: 'Test Savings', kind: 'Bank account' }] });

function seed(drive, { big = false } = {}) {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(FEB, month('February', { income: [{ _id: 'fi', source: 'Employer Ltd', amount: big ? BIG : '50000', status: 'Paid' }], variable: [{ _id: 'fv', source: 'Food', category: 'Food', amount: big ? BIG : '9000', status: 'Paid' }] }));
  drive.put(MARCH, month('March', big ? bigRows() : marchRows()));
  drive.put(PLAN, PLAN_DOC(big));
}
async function ready(page, drive, app, opts) {
  seed(drive, opts);
  await app.open(); await app.signIn(); await app.waitLoaded();
}
async function settle(page) {
  await page.waitForTimeout(120);
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
}
const isMobileProject = () => test.info().project.name.startsWith('mobile');
const TAB_KEY = browserName => browserName === 'webkit' ? 'Alt+Tab' : 'Tab';

// ── Openers for every dialog (each leaves exactly that dialog open) ─────────────────────────────
const MODALS = {
  settingsModal: async (page) => { await page.getByRole('button', { name: 'Settings' }).click(); },
  monthModal: async (page) => { await page.getByRole('button', { name: 'Change Month' }).click(); },
  addRowModal: async (page, app) => { await app.tab('Variable'); await page.locator('.add-entry-btn').click(); },
  masterJsonModal: async (page) => { await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('button', { name: /Edit Master JSON/ }).click(); },
  restoreModal: async (page) => {
    await page.locator('#restoreFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(month('March', { variable: [{ _id: 'r1', sno: 1, source: 'Restored', amount: '10', status: 'Paid' }] }))) });
  },
  budgetModal: async (page, app) => { await app.tab('Insights'); await expect(page.locator('#content')).not.toContainText('Reading earlier months'); await page.getByRole('button', { name: /Edit budgets|Set budgets/ }).click(); },
  goalModal: async (page, app) => { await app.tab('Insights'); await expect(page.locator('#content')).not.toContainText('Reading earlier months'); await page.getByRole('button', { name: 'Add goal' }).click(); },
  accountsModal: async (page, app) => { await app.tab('Accounts'); await page.getByRole('button', { name: 'Manage accounts' }).click(); },
  confirmModal: async (page, app) => { await app.tab('Variable'); await app.deleteRow('v2'); },
};
async function openDialog(page, app, id) {
  await MODALS[id](page, app);
  await expect(page.locator('#' + id)).toHaveClass(/open/);
  await settle(page);
}
async function closeDialog(page, id) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#' + id)).not.toHaveClass(/open/);
}

// ── axe-core ───────────────────────────────────────────────────────────────────────────────────
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
async function axe(page, where, out, { bestPractice = false } = {}) {
  await settle(page);
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(async ({ tags, bp }) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: bp ? [...tags, 'best-practice'] : tags },
      rules: { 'target-size': { enabled: true } } });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, tags: v.tags.filter(t => /wcag|best/.test(t)).join(','),
      nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' | ' + (n.failureSummary || '').split('\n').slice(1, 2).join('').trim()) }));
  }, { tags: TAGS, bp: bestPractice });
  for (const v of res) out.push({ where, ...v });
}
// The only finding is CERT-UX-1 (own expected-failure test below); everything else must be clean
const notKnown = f => !(f.id === 'label-content-name-mismatch' && f.sample.every(x => x.startsWith('.trend-refresh')));
const fmtFindings = (proj, list) => list.map(f => `[${proj}] ${f.where}: ${f.impact} ${f.id} (${f.tags}) x${f.nodes}\n    ${f.sample.join('\n    ')}`).join('\n');

test.describe('CERT-UX axe WCAG 2.2 AA', () => {
  for (const theme of ['light', 'dark']) {
    test(`UX-AXE-01 every tab, ${theme} theme: no WCAG 2.2 A/AA violations (incl. target-size)`, async ({ page, drive, app }, info) => {
      test.setTimeout(120_000);
      await ready(page, drive, app);
      await page.waitForTimeout(3700);   // toasts clear
      if (theme === 'dark') await page.getByRole('button', { name: /Toggle day/ }).click();
      expect(await page.evaluate(() => document.body.classList.contains('day'))).toBe(theme === 'light');
      const out = [];
      for (const t of TABS) {
        await app.tab(t);
        if (t === 'Insights') await expect(page.locator('#content')).not.toContainText('Reading earlier months');
        if (t === 'Accounts') await expect(page.locator('#content')).toContainText('Expenses by account');
        await axe(page, `${theme}/tab:${t}`, out);
      }
      evidence(`ux-axe-tabs-${theme}-${info.project.name}.txt`, fmtFindings(info.project.name, out) || 'no violations');
      expect(out.filter(notKnown).map(f => `${f.where}: ${f.impact} ${f.id}`)).toEqual([]);
    });

    test(`UX-AXE-02 every open dialog, ${theme} theme: no WCAG 2.2 A/AA violations (incl. target-size)`, async ({ page, drive, app }, info) => {
      test.setTimeout(120_000);
      await ready(page, drive, app);
      await page.waitForTimeout(3700);
      if (theme === 'dark') await page.getByRole('button', { name: /Toggle day/ }).click();
      const out = [];
      for (const id of Object.keys(MODALS)) {
        await openDialog(page, app, id);
        await axe(page, `${theme}/dialog:${id}`, out);
        await closeDialog(page, id);
      }
      evidence(`ux-axe-dialogs-${theme}-${info.project.name}.txt`, fmtFindings(info.project.name, out) || 'no violations');
      expect(out.filter(notKnown).map(f => `${f.where}: ${f.impact} ${f.id}`)).toEqual([]);
    });
  }
});

// CERT-UX-1: Insights "Refresh" button — visible text "Refresh", accessible name "Re-read earlier
// months from Drive". WCAG 2.5.3 Label in Name: a speech-input user saying "click Refresh" misses it.
test('CERT-UX-1 Insights "Refresh" button: accessible name must contain its visible label (WCAG 2.5.3)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Insights');
  const btn = page.locator('.trend-refresh');
  await expect(btn).toHaveText(/Refresh/);
  await expect(btn).toHaveAccessibleName(/Refresh/);
});

// ── Keyboard: dialogs ────────────────────────────────────────────────────────────────────────────
// Keyboard openers: [prepare, locator of the control that opens the dialog]
const KB_OPENERS = {
  settingsModal: [null, p => p.getByRole('button', { name: 'Settings' })],
  monthModal: [null, p => p.getByRole('button', { name: 'Change Month' })],
  addRowModal: ['Variable', p => p.locator('.add-entry-btn')],
  budgetModal: ['Insights', p => p.getByRole('button', { name: /Edit budgets|Set budgets/ })],
  goalModal: ['Insights', p => p.getByRole('button', { name: 'Add goal' })],
  accountsModal: ['Accounts', p => p.getByRole('button', { name: 'Manage accounts' })],
  confirmModal: ['Variable', p => p.locator('tr[data-id="v2"] .delete-btn')],
};
const where = page => page.evaluate(() => {
  const e = document.activeElement, m = e && e.closest('.modal-overlay');
  return { inDialog: m ? m.id : null, tag: e ? e.tagName : null, label: e ? (e.getAttribute('aria-label') || e.textContent || e.id || '').trim().slice(0, 40) : '' };
});
async function keyboardOpen(page, app, id) {
  const [tab, loc] = KB_OPENERS[id];
  if (tab) await app.tab(tab);
  if (tab === 'Insights') await expect(page.locator('#content')).not.toContainText('Reading earlier months');   // re-render settles
  const opener = loc(page);
  await opener.focus();
  const before = await where(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#' + id)).toHaveClass(/open/);
  await settle(page); await page.waitForTimeout(50);
  return before;
}

test('UX-KB-00 diagnostic: focus on open, after Tab x25, and after Escape, for every dialog', async ({ page, drive, app, browserName }, info) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(90_000);
  await ready(page, drive, app);
  const rows = [];
  for (const id of Object.keys(KB_OPENERS)) {
    const before = await keyboardOpen(page, app, id);
    const onOpen = await where(page);
    const escaped = [];
    for (let i = 0; i < 25; i++) { await page.keyboard.press(TAB_KEY(browserName)); const w = await where(page); if (w.inDialog !== id) escaped.push(`${i}:${w.tag}:${w.label}`); }
    await page.keyboard.press('Escape');
    await expect(page.locator('#' + id)).not.toHaveClass(/open/);
    const after = await where(page);
    rows.push(`${id}: opener="${before.label}" | focus on open -> ${onOpen.inDialog ? 'inside dialog (' + onOpen.label + ')' : 'OUTSIDE (' + onOpen.tag + ' ' + onOpen.label + ')'} | Tab x25 left dialog ${escaped.length} times${escaped.length ? ' e.g. ' + escaped.slice(0, 3).join(', ') : ''} | after Escape -> ${after.tag} "${after.label}"`);
  }
  evidence(`ux-keyboard-dialogs-${info.project.name}.txt`, rows.join('\n'));
  console.log(rows.join('\n'));
});

// ── Layout probe: horizontal page scroll + clipped amounts ───────────────────────────────────────
// An amount ("₹…" text, or the value of a numeric field) is "clipped" when part of it lies outside
// the box of an ancestor that hides overflow and is not itself scrollable, or when a numeric input's
// value is wider than the input. Long *names* truncated with an ellipsis are reported separately
// (by design the full name is in the card/field). DataTables' synced header strip is skipped.
const layoutProbe = page => page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const MONEY = /₹\s?-?[\d,]+(\.\d+)?/;
  const res = { pageOverflow: document.documentElement.scrollWidth - vw, clipped: [], inputs: [], ellipsis: 0 };
  const walker = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const txt = n.nodeValue.trim();
    if (!txt) continue;
    const el = n.parentElement;
    if (!el || el.closest('.sr-only, .dataTables_scrollHead, [hidden], option, select')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter(x => x.width > 0);
    if (!rects.length) continue;
    const left = Math.min(...rects.map(x => x.left)), right = Math.max(...rects.map(x => x.right));
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a), ox = cs.overflowX;
      if (ox === 'auto' || ox === 'scroll') break;
      if (ox === 'hidden' || ox === 'clip' || cs.textOverflow === 'ellipsis' || a === document.documentElement) {
        const b = a.getBoundingClientRect();
        if (left < b.left - 1 || right > b.right + 1) {
          if (MONEY.test(txt)) res.clipped.push({ text: txt.slice(0, 40), el: el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0], over: Math.round(Math.max(b.left - left, right - b.right)) });
          else res.ellipsis++;
          break;
        }
      }
    }
  }
  for (const i of document.querySelectorAll('#app input[inputmode="decimal"], #app input[name="amount"]')) {
    if (!i.offsetParent || !/\d/.test(i.value)) continue;
    if (i.scrollWidth > i.clientWidth + 1) res.inputs.push({ value: i.value, label: i.getAttribute('aria-label') || i.name, width: i.clientWidth, needs: i.scrollWidth });
  }
  return res;
});
const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1600];

for (const big of [false, true]) {
  test(`UX-RWD-02 ${big ? 'max amounts + long names' : 'normal data'}: no horizontal page scroll and no clipped ₹ text on any tab at 320–1600 px`, async ({ page, drive, app }, info) => {
    test.setTimeout(240_000);
    const widths = isMobileProject() ? [320, 375, 390] : WIDTHS;
    await ready(page, drive, app, { big });
    const lines = [], bad = [];
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const t of TABS) {
        await app.tab(t);
        if (t === 'Insights') await expect(page.locator('#content')).not.toContainText('Reading earlier months');
        if (w < 768 && TABS.indexOf(t) > 2) { const s = page.locator('.row-card summary').first(); if (await s.count()) await s.click(); }   // open a card
        await settle(page);
        const p = await layoutProbe(page);
        lines.push(`${w}px ${t}: pageOverflow=${p.pageOverflow} clippedAmountText=${JSON.stringify(p.clipped.slice(0, 3))} amountInputsTooNarrow=${JSON.stringify(p.inputs.slice(0, 2))} ellipsisNames=${p.ellipsis}`);
        if (p.pageOverflow > 1 || p.clipped.length) bad.push(`${w}px ${t}: overflow ${p.pageOverflow}, clipped ${JSON.stringify(p.clipped)}`);
      }
      if (WRITE && info.project.name === 'desktop-chromium' && big && [320, 390, 768, 1600].includes(w)) { await app.tab('Dashboard'); await shot(page, `ux-big-dashboard-${w}.png`); }
    }
    evidence(`ux-layout-${big ? 'big' : 'normal'}-${info.project.name}.txt`, lines.join('\n'));
    expect(bad).toEqual([]);
  });
}

test('UX-RWD-01 diagnostic: amount field widths by amount size', async ({ page, drive, app }, info) => {
  test.skip(isMobileProject(), 'desktop project, sizes set explicitly');
  await ready(page, drive, app);
  const out = [];
  for (const w of [320, 375, 390, 1280]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const amt of ['99999.99', '9999999.99', '99999999.99', BIG]) {
      await page.evaluate(a => { updateCell('variable', 'v1', 'amount', a); }, amt);
      await app.tab('Variable');
      if (w < 768) await page.locator('.row-card[data-id="v1"] summary').click();
      const sel = w < 768 ? `.row-card[data-id="v1"] .money-input` : `tr[data-id="v1"] .money-input[aria-label="Amount (₹)"]`;
      const r = await page.evaluate(s => { const i = document.querySelector(s); if (!i) return null; const cs = getComputedStyle(i); return { v: i.value, w: i.clientWidth, need: i.scrollWidth, align: cs.textAlign }; }, sel);
      out.push(`${w}px ${amt}: ${JSON.stringify(r)}`);
    }
  }
  evidence(`ux-amount-field-widths-${info.project.name}.txt`, 'value / input clientWidth (w) / content scrollWidth (need)\n' + out.join('\n'));
});

// CERT-UX-2 (P3): an amount of ₹1 crore or more does not fit the amount field of an expanded mobile
// row card at 390 px (iPhone 12–15 width) — e.g. a ₹1,20,00,000.00 home-loan total shows cut off.
// Hand-measured in UX-RWD-01: "₹1,20,00,000.00" needs ~143 px, the field is 134 px wide.
test('CERT-UX-2 390px row card: a ₹1,20,00,000.00 loan total and ₹99,99,99,999.99 amount fit their fields (not clipped)', async ({ page, drive, app }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, drive, app);
  await page.evaluate(() => { updateCell('fixed', 'f1', 'totalLoanAmount', '12000000'); updateCell('fixed', 'f1', 'amount', '999999999.99'); });
  await app.tab('Fixed Exp');
  await page.locator('.row-card[data-id="f1"] summary').click();
  const fields = page.locator('.row-card[data-id="f1"] .money-input');
  const vals = await fields.evaluateAll(els => els.filter(e => e.offsetParent).map(e => ({ v: e.value, fits: e.scrollWidth <= e.clientWidth + 1 })));
  if (WRITE) for (const [raw, v] of [['12000000', 'totalLoanAmount'], ['999999999.99', 'amount']]) {
    const el = page.locator(`.row-card[data-id="f1"] .money-input[data-raw="${raw}"]`).first();
    await el.scrollIntoViewIfNeeded();
    await el.screenshot({ path: path.join(SCREENS, `ux-cert2-390-card-${v}-${test.info().project.name}.png`), scale: 'css' });
  }
  expect(vals.map(x => x.v)).toEqual(expect.arrayContaining(['₹1,20,00,000.00', '₹99,99,99,999.99']));
  expect(vals.filter(x => !x.fits)).toEqual([]);
});

// CERT-UX-3 (P3): desktop table amount column is 109 px; ₹99,99,99,999.99 needs ~116 px.
test('CERT-UX-3 desktop table: ₹99,99,99,999.99 fits the Amount cell (not clipped)', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'desktop table');
  await page.setViewportSize({ width: 1280, height: 900 });
  await ready(page, drive, app);
  await page.evaluate(() => updateCell('variable', 'v1', 'amount', '999999999.99'));
  await app.tab('Variable');
  const inp = page.locator('tr[data-id="v1"] .money-input[aria-label="Amount (₹)"]');
  await expect(inp).toHaveValue(BIG_TXT);
  if (WRITE) { await inp.scrollIntoViewIfNeeded(); await inp.screenshot({ path: path.join(SCREENS, 'ux-cert3-1280-variable-amount-cell.png'), scale: 'css' }); }
  expect(await inp.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
});

// ── Dialog focus management (WCAG 2.4.3 Focus Order; WAI-ARIA APG modal dialog pattern) ─────────
// Hand-observed in UX-KB-00 (evidence ux-keyboard-dialogs-desktop-chromium.txt): only the confirm
// dialog moves focus into itself; the others leave focus on the opener *behind* the dialog.
const NON_CONFIRM = Object.keys(KB_OPENERS).filter(id => id !== 'confirmModal');

test('UX-KB-01 every dialog opens from the keyboard (Enter) and closes with Escape; the confirm dialog focuses "No"', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(60_000);
  await ready(page, drive, app);
  for (const id of Object.keys(KB_OPENERS)) {
    await keyboardOpen(page, app, id);
    if (id === 'confirmModal') await expect(page.locator('#confirmModalNo')).toBeFocused();
    await closeDialog(page, id);
    expect(await page.evaluate(i => document.getElementById(i).inert, id)).toBe(true);
  }
  // The confirm dialog answered "No" to Escape: the row is still there
  await expect(app.row('v2')).toHaveCount(1);
});

test('CERT-UX-4 opening a dialog from the keyboard moves focus into it (6 of 7 dialogs leave focus on the page behind)', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(60_000);
  await ready(page, drive, app);
  const outside = [];
  for (const id of NON_CONFIRM) {
    await keyboardOpen(page, app, id);
    const w = await where(page);
    if (w.inDialog !== id) outside.push(`${id}: focus on "${w.label}"`);
    await closeDialog(page, id);
  }
  expect(outside).toEqual([]);
});

test('CERT-UX-5 Tab / Shift+Tab stay inside an open modal dialog (focus escapes to the page behind aria-modal dialogs)', async ({ page, drive, app, browserName }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(60_000);
  await ready(page, drive, app);
  const escaped = [];
  for (const id of Object.keys(KB_OPENERS)) {
    await keyboardOpen(page, app, id);
    // From the dialog's first control, Shift+Tab must wrap inside the dialog (APG modal pattern);
    // from its last control, Tab must too.
    await page.locator(`#${id} :is(button, input, select, textarea):visible`).first().focus();
    await page.keyboard.press('Shift+' + TAB_KEY(browserName));
    let w = await where(page);
    if (w.inDialog !== id) escaped.push(`${id}: Shift+Tab from first control -> ${w.tag} "${w.label.slice(0, 25)}"`);
    await page.locator(`#${id} :is(button, input, select, textarea):visible`).last().focus();
    await page.keyboard.press(TAB_KEY(browserName));
    w = await where(page);
    if (w.inDialog !== id) escaped.push(`${id}: Tab from last control -> ${w.tag} "${w.label.slice(0, 25)}"`);
    await closeDialog(page, id);
  }
  expect(escaped).toEqual([]);
});

test('CERT-UX-6 closing a dialog returns focus to the control that opened it', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(60_000);
  await ready(page, drive, app);
  const lost = [];
  for (const id of Object.keys(KB_OPENERS)) {
    const before = await keyboardOpen(page, app, id);
    await page.locator(`#${id} :is(button, input, select, textarea):visible`).first().focus();   // user is working in the dialog
    await closeDialog(page, id);
    await page.waitForTimeout(50);
    const after = await where(page);
    if (after.label !== before.label) lost.push(`${id}: opener "${before.label}" -> focus now ${after.tag} "${after.label.slice(0, 20)}"`);
  }
  expect(lost).toEqual([]);
});

test('CERT-UX-7 every dialog has an accessible name (role=dialog without aria-labelledby / aria-label)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  const unnamed = [];
  for (const id of Object.keys(MODALS)) {
    await openDialog(page, app, id);
    const name = await page.locator('#' + id).evaluate(el => el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') ? document.getElementById(el.getAttribute('aria-labelledby'))?.textContent : '') || '');
    if (!name.trim()) unnamed.push(id);
    await closeDialog(page, id);
  }
  expect(unnamed).toEqual([]);
});

// ── Section tab strip ─────────────────────────────────────────────────────────────────────────────
test('UX-NAV-01 tab strip: all 11 sections are buttons with names; on phones the strip scrolls, the page does not', async ({ page, drive, app }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await ready(page, drive, app);
  const names = await page.locator('.tab-btn').allInnerTexts();
  expect(names.map(n => n.trim())).toEqual(TABS);
  for (const t of ['Lending', 'Dashboard']) {
    await page.locator('.tab-btn', { hasText: t }).click();
    await expect(page.locator('.tab-btn.active')).toHaveText(t);
  }
  expect(await page.evaluate(() => [document.documentElement.scrollWidth <= document.documentElement.clientWidth, document.querySelector('.tab-nav').scrollWidth > document.querySelector('.tab-nav').clientWidth])).toEqual([true, true]);
  const sizes = await page.locator('.tab-btn').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().height)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(24);   // WCAG 2.5.8 minimum target size
  await shot(page, 'ux-320-dashboard-light.png', { fullPage: false });
});

test('CERT-UX-8 the selected section tab is exposed to assistive technology (aria-current / aria-selected / aria-pressed)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Variable');
  const active = page.locator('.tab-btn.active');
  await expect(active).toHaveText('Variable');
  const state = await active.evaluate(e => ['aria-current', 'aria-selected', 'aria-pressed'].map(a => e.getAttribute(a)).filter(v => v && v !== 'false'));
  expect(state.length).toBeGreaterThan(0);
});

// ── Forms ────────────────────────────────────────────────────────────────────────────────────────
test('UX-FORM-01 every form control in every dialog has a programmatic label', async ({ page, drive, app }) => {
  test.setTimeout(90_000);
  await ready(page, drive, app);
  const missing = [];
  for (const id of Object.keys(MODALS)) {
    await openDialog(page, app, id);
    const ctrls = page.locator(`#${id} :is(input:not([type=hidden]):not([hidden]), select, textarea):visible`);
    for (let i = 0; i < await ctrls.count(); i++) {
      const c = ctrls.nth(i);
      const name = await c.evaluate(e => (e.labels && [...e.labels].map(l => l.textContent).join(' ')) || e.getAttribute('aria-label') || '');
      if (!name.trim()) missing.push(`${id}: ${await c.evaluate(e => e.outerHTML.slice(0, 80))}`);
    }
    await closeDialog(page, id);
  }
  expect(missing).toEqual([]);
});

test('CERT-UX-9 Add Entry validation: the invalid field is marked aria-invalid, required fields are exposed as required, and the error text stays on screen', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await page.waitForTimeout(3700);
  await app.tab('Variable');
  await page.locator('.add-entry-btn').click();
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  const src = page.locator('#add-source');
  await expect(src).toBeFocused();
  await expect(src).toHaveClass(/input-error/);                // visual marker is present…
  await expect(page.locator('#toast')).toContainText('Please enter a name / source');
  await page.waitForTimeout(3800);                              // toast auto-hides after 3.5 s
  const s = await src.evaluate(e => ({ invalid: e.getAttribute('aria-invalid'), required: e.required || e.getAttribute('aria-required') === 'true',
    described: !!e.getAttribute('aria-describedby'), toastVisible: document.getElementById('toast').classList.contains('show'),
    persistentError: [...document.querySelectorAll('#addRowModal .form-error, #addRowModal [role=alert]')].some(x => x.textContent.trim()) }));
  expect(s).toEqual({ invalid: 'true', required: true, described: true, toastVisible: false, persistentError: true });
});

test('UX-KB-02 keyboard focus inside every open dialog is visible (outline drawn on each control reached with Tab)', async ({ page, drive, app, browserName }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  test.setTimeout(150_000);
  await ready(page, drive, app);
  const noRing = [];
  for (const id of Object.keys(MODALS)) {
    await openDialog(page, app, id);
    await page.locator(`#${id} :is(button, input, select, textarea):visible`).first().focus();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(TAB_KEY(browserName));
      // Firefox/WebKit can apply the :focus style a few frames later: sample for up to 2 s
      let r;
      for (let k = 0; k < 20; k++) { r = await page.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e);
        return { inDialog: !!e.closest('.modal-overlay.open'), label: (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 25),
          uaPart: !e.matches(':focus'),   // Chromium: focus on a date input's built-in picker button (browser-drawn)
          // a ring is: an outline, a spread box-shadow, or the field border switching to the primary blue (#2563EB)
          ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || /0px 0px 0px [1-9]/.test(cs.boxShadow) || cs.borderColor === 'rgb(37, 99, 235)' }; });
        if (r.ring || !r.inDialog || r.uaPart) break; await page.waitForTimeout(100); }
      if (!r.inDialog) break;
      if (r.uaPart) continue;
      if (!r.ring) {
        // WebKit sometimes reports a stale (pre-focus) computed style until the next paint; a screenshot
        // forces one (manually confirmed: the ring is drawn in that screenshot). Re-measure after it.
        await page.locator(':focus').screenshot({ scale: 'css' }).catch(() => {});
        const again = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement);
          return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || /0px 0px 0px [1-9]/.test(cs.boxShadow) || cs.borderColor === 'rgb(37, 99, 235)'; });
        if (!again) noRing.push(`${id}: ${r.label}`);
      }
    }
    await closeDialog(page, id);
  }
  expect(noRing).toEqual([]);
});

// ── Motion, charts, semantic colour ───────────────────────────────────────────────────────────────
test('UX-MOT-01 prefers-reduced-motion: dialog and toast transitions are effectively removed (and exist without the preference)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  const durations = () => page.evaluate(() => ['.modal-overlay', '.modal', '.toast', '.sync-bar', '.tab-btn'].map(sel => {
    const e = document.querySelector(sel); const cs = getComputedStyle(e);
    return Math.max(...cs.transitionDuration.split(',').map(parseFloat), ...cs.animationDuration.split(',').map(parseFloat));
  }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const normal = await durations();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await durations();
  expect(normal.some(d => d >= 0.1)).toBe(true);           // there is motion to remove
  expect(reduced.every(d => d <= 0.001)).toBe(true);       // ≤ 1 ms with the preference
});

test('UX-CHART-01 Insights chart has a text alternative with every plotted value, a legend in text, and a data table', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Insights');
  await expect(page.locator('#content')).not.toContainText('Reading earlier months');
  const svg = page.locator('.trend-chart svg');
  await expect(svg).toHaveAttribute('role', 'img');
  // Hand-computed March: income Paid 50,000; expenses Paid = Rent 12,000 + Groceries 3,640.25 + Doctor 800 = 16,440.25;
  // saved = RD 5,000. February: income 50,000; expenses 9,000.
  await expect(svg).toHaveAccessibleName(/February 2026: income ₹50,000\.00, expenses ₹9,000\.00/);
  await expect(svg).toHaveAccessibleName(/March 2026: income ₹50,000\.00, expenses ₹16,440\.25, saved ₹5,000\.00/);
  await expect(page.locator('.chart-legend')).toHaveText(/Income received.*Expenses paid.*Net saved/s);
  await page.locator('.trend-details summary').click();
  await expect(page.locator('.trend-table tbody tr')).toHaveCount(2);
  await expect(page.locator('.trend-table tbody tr').nth(1)).toContainText('₹16,440.25');
  // progress bars carry a value for assistive technology
  await expect(page.locator('.budget-row [role=progressbar]').first()).toHaveAttribute('aria-valuenow', /^\d+$/);
  if (WRITE && !isMobileProject()) await page.locator('#content').screenshot({ path: path.join(SCREENS, 'ux-insights-light-1280.png'), scale: 'css' });
});

// Design tokens (styles.css :root / body.day), written out by hand: semantic text colours per theme.
const TOKENS = { light: { success: 'rgb(21, 128, 61)', warning: 'rgb(161, 98, 7)', alert: 'rgb(194, 65, 12)', info: 'rgb(37, 99, 235)', danger: 'rgb(185, 28, 28)' },
                 dark:  { success: 'rgb(74, 222, 128)', warning: 'rgb(250, 204, 21)', alert: 'rgb(251, 146, 60)', info: 'rgb(96, 165, 250)', danger: 'rgb(248, 113, 113)' } };
test('UX-COL-01 semantic colours are consistent: status pills, budget/goal chips use success/warning/alert/info/danger in both themes', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: /Toggle day/ }).click();
    const T = TOKENS[theme];
    // status pills (desktop table select / mobile card chip both carry status-<slug>)
    const pill = await page.evaluate(() => Object.fromEntries(['paid', 'saved', 'pending', 'delayed', 'partially-paid', 'staged'].map(s => {
      const e = document.createElement('span'); e.className = 'row-card-status status-' + s; document.getElementById('content').appendChild(e);
      const c = getComputedStyle(e).color; e.remove(); return [s, c]; })));
    expect(pill).toEqual({ paid: T.success, saved: T.success, pending: T.warning, delayed: T.alert, 'partially-paid': T.info, staged: T.info });
    await app.tab('Insights');
    await expect(page.locator('#content')).not.toContainText('Reading earlier months');
    // Variable budget 20,000 vs paid 3,640.25 → within; goal 30,000/120,000 with 9,000/month over 10 months → on track
    await expect(page.locator('.budget-row .state-chip').first()).toHaveCSS('color', T.success);
    await expect(page.locator('.goal-card .state-chip')).toHaveCSS('color', T.success);
    if (WRITE && !isMobileProject()) await shot(page, `ux-insights-${theme}-viewport.png`);
    await app.tab('Dashboard');
  }
});

test('UX-SHOT-01 screenshots: every dialog open (light), dashboard dark, Variable table/cards (evidence only)', async ({ page, drive, app }, info) => {
  test.skip(!WRITE || !info.project.name.endsWith('chromium'), 'evidence capture only (CERT_UX_EVIDENCE=1, Chromium projects)');
  test.setTimeout(90_000);
  await ready(page, drive, app);
  await page.waitForTimeout(3700);
  const p = info.project.name;
  for (const id of Object.keys(MODALS)) { await openDialog(page, app, id); if (p === 'mobile-chromium' || (p === 'desktop-chromium' && id === 'addRowModal')) await shot(page, `ux-dialog-${id}-${p}.png`); await closeDialog(page, id); }
  await app.tab('Variable'); await shot(page, `ux-variable-${p}.png`);
  await page.getByRole('button', { name: /Toggle day/ }).click();
  await app.tab('Dashboard'); await shot(page, `ux-dashboard-dark-${p}.png`);
});

// CERT-UX gap (P2): while a dialog is open the page behind it must not be operable — it is inert
// (no clicks, no focus, out of the accessibility tree) and becomes usable again when it closes.
test('CERT-UX-10 the page behind an open dialog is inert, and usable again after it closes', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Variable');
  await page.locator('.add-entry-btn').click();
  await expect(page.locator('#addRowModal')).toHaveClass(/open/);
  await expect(page.locator('#addRowModal :focus')).toHaveCount(1);          // focus has moved in
  // everything behind the dialog (header, tabs, content) is inert: it can't take focus or be activated
  const behind = await page.evaluate(() => {
    const tab = document.querySelector('.tab-btn');
    tab.focus();
    return { tabsInert: !!tab.closest('[inert]'), contentInert: !!document.getElementById('content').closest('[inert]'),
      focusedBehind: document.activeElement === tab, inDialog: !!document.activeElement.closest('#addRowModal') };
  });
  expect(behind).toEqual({ tabsInert: true, contentInert: true, focusedBehind: false, inDialog: true });
  await page.keyboard.press('Escape');
  await expect(page.locator('#addRowModal')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => !!document.querySelector('.tab-btn').closest('[inert]'))).toBe(false);
  await app.tab('Income');
  expect(await page.evaluate(() => currentTab)).toBe('income');
});

// Audit A-1: a Google session that expires while a dialog is open must still be reconnectable
// without closing the dialog (closing it would lose what was typed)
test('CERT-UX-11 the "session expired" bar can be used while a dialog is open, and the dialog keeps its draft', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await app.tab('Variable');
  await page.locator('.add-entry-btn').click();
  await page.locator('#add-source').fill('Draft text');
  await page.evaluate(() => showSessionExpired());
  const bar = page.locator('#sessionBar');
  await expect(bar).toBeVisible();
  expect(await bar.evaluate(e => !!e.closest('[inert]'))).toBe(false);
  // keyboard: Tab from the dialog reaches the bar's button
  const reach = [];
  for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); reach.push(await page.evaluate(() => !!document.activeElement.closest('#sessionBar'))); }
  expect(reach).toContain(true);
  await bar.getByRole('button', { name: 'Continue' }).click();               // a real, unforced click
  await expect(bar).toBeHidden();
  await expect(page.locator('#addRowModal')).toHaveClass(/open/);
  await expect(page.locator('#add-source')).toHaveValue('Draft text');
});

// Audit A-7: after Add Entry → "Also add to Master?", focus returns to the Add Entry button
test('CERT-UX-12 focus returns to "Add Entry" after the follow-up master question is answered', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  await ready(page, drive, app);
  await page.waitForTimeout(3700);
  await app.tab('Variable');
  await page.locator('.add-entry-btn').focus();
  await page.keyboard.press('Enter');
  await page.locator('#add-source').fill('Focus check');
  await page.locator('#add-amount').fill('12');
  await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
  await app.confirm(false, 'Also add to Master?');
  await expect(page.locator('.add-entry-btn')).toBeFocused();
});

// Audit A-9: a session that expires during a background check shows the bar but does not pull
// focus away from a field you're typing in
test('CERT-UX-13 a background "session expired" does not steal focus from the field being edited', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'desktop table field');
  await ready(page, drive, app);
  await app.tab('Variable');
  const field = page.locator('#dataTable input[type="text"]').first();
  await field.focus();
  await page.evaluate(() => showSessionExpired());
  await expect(page.locator('#sessionBar')).toBeVisible();
  await expect(field).toBeFocused();
});

// Re-review N-1: only the reconnect bar floats above an open dialog — not the "updated elsewhere" bar
test('CERT-UX-14 the "changed on another device" bar stays in the page (does not float over an open dialog)', async ({ page, drive, app }) => {
  await ready(page, drive, app);
  await page.evaluate(() => { document.getElementById('remoteBar').hidden = false; });
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#settingsModal')).toHaveClass(/open/);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('remoteBar')).position)).not.toBe('fixed');
});

// Re-review N-3: a dialog opened later while nothing has focus does not send focus back to the
// control an EARLIER dialog returned to
test('CERT-UX-15 a later dialog opened with focus on <body> does not jump focus to an old control on close', async ({ page, drive, app }) => {
  test.skip(isMobileProject(), 'keyboard journeys run on desktop projects');
  await ready(page, drive, app);
  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#settingsModal')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await page.waitForTimeout(50);   // later — not in the same step as the close (that one is meant to restore focus)
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(50);
  const answered = page.evaluate(() => showConfirmModal('Later question', 'Body?'));
  await page.locator('#confirmModalNo').click();
  await answered;
  await page.waitForTimeout(50);
  await expect(settings).not.toBeFocused();   // N-3: before the fix focus jumped back to "Settings"
});

// Final review: the "amount too large" warning shown when a month loads stays on screen (it was
// replaced at once by "Data loaded!")
test('CERT-UX-16 the oversized-amount warning on load is visible, not replaced by "Data loaded!"', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', { ...masterTemplate(), _month: 'March', _year: 2026,
    variable: [{ _id: 'v1', sno: 1, source: 'Typo', amount: '5000000000000', status: 'Paid' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#toast')).toContainText('too large for the app');
  await page.waitForTimeout(4000);                                            // longer than a normal toast
  await expect(page.locator('#toast')).toContainText('too large for the app');
});
