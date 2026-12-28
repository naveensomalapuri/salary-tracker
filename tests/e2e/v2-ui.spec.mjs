// V2 UI behaviour that CSS alone can't guarantee. Fake Drive, invented data.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

test('UI-V2-01 phone tab strip: a tapped tab is scrolled fully into view, and the page itself never scrolls', async ({ page, drive, app }) => {
  test.skip(!test.info().project.name.startsWith('mobile'), 'phone layout');
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', { ...masterTemplate(), _month: 'March', _year: 2026 });
  await app.open(); await app.signIn(); await app.waitLoaded();
  for (const name of ['Lending', 'Next Month', 'Dashboard', 'Fixed Exp']) {
    await page.locator('.tab-btn', { hasText: name }).first().click();
    await expect.poll(() => page.evaluate(() => {   // scroll-snap may settle a frame later
      const b = document.querySelector('.tab-btn.active').getBoundingClientRect(), n = document.querySelector('.tab-nav').getBoundingClientRect();
      return { inside: b.left >= n.left - 1 && b.right <= n.right + 1, pageX: window.scrollX };
    }), { message: name, timeout: 2000 }).toEqual({ inside: true, pageX: 0 });
  }
});

test('UI-V2-02 dashboard reads in the same order it is shown: key figures, then Due Soon', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  drive.put('March-2026_Salary_Tracker.json', { ...masterTemplate(), _month: 'March', _year: 2026,
    fixed: [{ _id: 'f1', source: 'Rent', amount: '1000', status: 'Pending', dateToPay: '5' }] });
  await app.open(); await app.signIn(); await app.waitLoaded();
  await expect(page.locator('#content')).toContainText('Due Soon');
  const order = await page.evaluate(() => {
    const kids = [...document.getElementById('content').children];
    const grid = kids.findIndex(e => e.classList.contains('dashboard-grid'));
    const due = kids.findIndex(e => /Due Soon/.test(e.textContent) && e.classList.contains('section-head'));
    const vis = e => e.getBoundingClientRect().top;
    return { domFirst: grid < due, shownFirst: vis(kids[grid]) < vis(kids[due]) };
  });
  expect(order).toEqual({ domFirst: true, shownFirst: true });
});
