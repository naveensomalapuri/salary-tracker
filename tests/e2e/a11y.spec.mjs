// Automated WCAG 2.1 A/AA scan (axe-core) of every main screen, light and dark theme,
// on both the desktop and the mobile project. Fails on any serious/critical violation;
// minor/moderate findings are attached to the report for review. All data is invented.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const MARCH = 'March-2026_Salary_Tracker.json';

function month() {
  const m = masterTemplate();
  return { ...m, _month: 'March', _year: 2026,
    income: [{ _id: 'i1', sno: 1, source: 'Employer Ltd', category: 'Salary', amount: '50000', status: 'Paid', dateReceived: '2026-03-01' },
             { _id: 'i2', sno: 2, source: 'Side work', category: 'Side income', amount: '8000', status: 'Pending' }],
    fixed: [{ _id: 'f1', sno: 1, source: 'Home Loan', category: 'Loan', amount: '21450', status: 'Pending', dateToPay: '5', totalLoanAmount: '2500000', pendingAmount: '1900000', interestRate: '8.4%' }],
    variable: [{ _id: 'v1', sno: 1, source: 'Groceries', category: 'Food', amount: '3640.25', status: 'Paid', date: '2026-03-02' },
               { _id: 'v2', sno: 2, source: 'Course', category: 'Education', amount: '4999', status: 'Pending' }],
    lending: [{ _id: 'l1', sno: 1, personName: 'Ravi', type: 'Lent', amount: '10000', returned: '4000', balance: '6000', status: 'Partially Paid', dueDate: '2026-03-05' }],
    nextmonth: [{ _id: 'n1', sno: 1, source: 'Gym fee', amount: '6000', targetSection: 'Variable', status: 'Staged' }],
  };
}

async function scan(page, where, findings) {
  // Scan the settled screen, not a frame of a transition: a fixed 150 ms wait let a slow CI runner
  // scan the Settings dialog mid-fade (controls still hidden) → a false "scrollable region" finding
  await page.waitForTimeout(150);
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => n.target.join(' ') + ' — ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')) }));
  });
  for (const v of res) findings.push({ where, ...v });
  // evidence for any scrollable-region finding: what the browser reports about the region and its controls
  if (res.some(v => v.id === 'scrollable-region-focusable')) console.log('[axe-diag] ' + where + ' ' + await page.evaluate(() => {
    const m = document.querySelector('.modal-overlay.open .modal') || document.querySelector('#settingsModal .modal');
    const cs = e => { const c = getComputedStyle(e); return `${c.display}/${c.visibility}/${c.opacity}`; };
    const ctl = [...m.querySelectorAll('input:not([hidden]), button')].slice(0, 4)
      .map(e => `${e.tagName}#${e.id || ''} tabIndex=${e.tabIndex} style=${cs(e)} rect=${Math.round(e.getBoundingClientRect().top)},${Math.round(e.getBoundingClientRect().height)}`);
    return JSON.stringify({ overlay: cs(m.parentElement), modal: cs(m), modalRect: Math.round(m.getBoundingClientRect().top), scroll: [m.scrollHeight, m.clientHeight],
      tabbable: window.axe.utils.getFlattenedTree ? (() => { const vn = window.axe.utils.getNodeFromTree(m); return vn && vn.tabbableElements ? vn.tabbableElements.length : 'n/a'; })() : 'n/a', ctl });
  }).catch(e => 'diag failed: ' + e.message));
}

test('a11y: WCAG 2.1 AA scan of all main screens (light + dark)', async ({ page, drive, app }, info) => {
  test.setTimeout(120_000);
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put(MARCH, month());
  const findings = [];

  await app.open();
  await scan(page, 'splash', findings);
  await app.signIn(); await app.waitLoaded();
  await page.waitForTimeout(3800);   // let toasts clear

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: /Toggle day/ }).click();
    await app.tab('Dashboard');  await scan(page, `${theme}/dashboard`, findings);
    await app.tab('Variable');
    if (!(await app.isMobile())) await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
    else await page.locator('.row-card').first().locator('summary').click();
    await scan(page, `${theme}/variable`, findings);
    await app.tab('Lending');    await scan(page, `${theme}/lending`, findings);
    await app.tab('Accounts');   await page.locator('.acct-card summary').first().click();
    await scan(page, `${theme}/accounts`, findings);
    await app.tab('Variable');
    await page.getByRole('button', { name: /Add Entry/ }).click();
    await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();
    await scan(page, `${theme}/add-entry+validation`, findings);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings' }).click();
    await scan(page, `${theme}/settings`, findings);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Change Month' }).click();
    await scan(page, `${theme}/month-picker`, findings);
    await page.keyboard.press('Escape');
    await page.evaluate(() => updateCell('variable', 'v1', 'amount', '3700'));
    await app.tab('Variable');
    await app.deleteRow('v2');
    await scan(page, `${theme}/confirm+syncbar`, findings);
    await app.confirm(false);
    await page.getByRole('button', { name: /Discard/ }).click();
    await app.confirm(true);
    await app.waitLoaded();
  }

  await info.attach('axe-findings.json', { body: JSON.stringify(findings, null, 2), contentType: 'application/json' });
  for (const f of findings) console.log(`[axe ${info.project.name}] ${f.impact} ${f.id} @ ${f.where}: ${f.help}\n    ${f.nodes.join('\n    ')}`);
  const blocking = findings.filter(f => f.impact === 'serious' || f.impact === 'critical');
  expect(blocking.map(f => `${f.where}: ${f.id}`)).toEqual([]);
});
