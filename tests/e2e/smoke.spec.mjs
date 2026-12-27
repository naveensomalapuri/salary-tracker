import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

test('sign in auto-creates the current month from master', async ({ page, drive, app }) => {
  drive.put('master.json', masterTemplate(), { id: MASTER_ID });
  await app.open();
  await app.signIn();
  await app.waitLoaded();
  expect(drive.byName('March-2026_Salary_Tracker.json')).toHaveLength(1);
  await expect(page.locator('#monthDisplay')).toHaveText('March 2026');
  expect(app.consoleErrors).toEqual([]);
});
