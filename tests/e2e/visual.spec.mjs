// Screen-by-screen captures at four widths with a rich synthetic month, plus layout
// assertions (no page-level horizontal overflow, no clipped money values).
// Screenshots go to $VISUAL_DIR/<width>/ (default test-results/visual). All data is invented.
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';

const OUT = process.env.VISUAL_DIR || 'test-results/visual';
const MARCH = 'March-2026_Salary_Tracker.json';
const FEB = 'February-2026_Salary_Tracker.json';

function richMonth() {
  const m = masterTemplate();
  return { ...m, _month: 'March', _year: 2026,
    income: [
      { _id: 'i1', sno: 1, source: 'Employer Ltd', category: 'Salary', paymentMode: 'NEFT', accountReceived: 'HDFC Bank', dateReceived: '2026-03-01', amount: '92500', status: 'Paid', month: 'March', remarks: 'Monthly salary' },
      { _id: 'i2', sno: 2, source: 'Freelance project', category: 'Side income', paymentMode: 'UPI', accountReceived: 'SBI', dateReceived: '', amount: '18000', status: 'Pending', month: 'March', remarks: '' },
      { _id: 'i3', sno: 3, source: 'Tax refund', category: 'Refund', paymentMode: 'NEFT', accountReceived: 'HDFC Bank', dateReceived: '', amount: '4250.50', status: 'Delayed', month: 'March', remarks: '' }],
    savings: [
      { _id: 's1', sno: 1, source: 'Mutual fund SIP', category: 'Investment', paymentMode: 'Auto Debit', accountUsed: 'HDFC Bank', date: '2026-03-05', amount: '15000', targetAmount: '20000', status: 'Saved', remarks: '' },
      { _id: 's2', sno: 2, source: 'Recurring deposit', category: 'Deposit', paymentMode: 'Auto Debit', accountUsed: 'SBI', date: '', amount: '5000', targetAmount: '5000', status: 'Pending', remarks: '' }],
    fixed: [
      { _id: 'f1', sno: 1, source: 'Home Loan', loanNumber: 'HL-2041', totalLoanAmount: '2500000', category: 'Loan', paymentMode: 'Auto Debit', dateToPay: '5', dateStart: '2022-04-05', dateEnd: '2042-04-05', datePaid: '', amount: '21450', status: 'Pending', pendingAmount: '1980000', interestRate: '8.4%', remarks: '' },
      { _id: 'f2', sno: 2, source: 'Car Loan', loanNumber: 'CL-77', totalLoanAmount: '600000', category: 'Loan', paymentMode: 'Auto Debit', dateToPay: '10', dateStart: '2024-01-10', dateEnd: '2029-01-10', datePaid: '2026-03-02', amount: '12800', status: 'Paid', pendingAmount: '410000', interestRate: '9.1%', remarks: '' },
      { _id: 'f3', sno: 3, source: 'Health insurance', loanNumber: '', totalLoanAmount: '', category: 'Insurance', paymentMode: 'Net Banking', dateToPay: '20', dateStart: '', dateEnd: '', datePaid: '2026-03-03', amount: '2400', status: 'Paid', pendingAmount: '', interestRate: '', remarks: '' }],
    semifixed: [
      { _id: 'sf1', sno: 1, source: 'Rent', loanNumber: '', category: 'Housing', paymentMode: 'UPI', dateToPay: '1', dateStart: '', dateEnd: '', datePaid: '2026-03-01', amount: '24000', status: 'Paid', pendingAmount: '', interestRate: '', remarks: '' },
      { _id: 'sf2', sno: 2, source: 'Electricity', loanNumber: '', category: 'Utilities', paymentMode: 'UPI', dateToPay: '6th', dateStart: '', dateEnd: '', datePaid: '', amount: '1830.75', status: 'Pending', pendingAmount: '', interestRate: '', remarks: '' },
      { _id: 'sf3', sno: 3, source: 'Mobile + broadband', loanNumber: '', category: 'Utilities', paymentMode: 'HDFC Credit Card', dateToPay: '1', dateStart: '', dateEnd: '', datePaid: '', amount: '1299', status: 'Delayed', pendingAmount: '', interestRate: '', remarks: '' }],
    variable: [
      { _id: 'v1', sno: 1, source: 'Weekly market', date: '2026-03-02', category: 'Food', subcategory: 'Groceries', paymentMode: 'UPI - Google Pay', accountUsed: 'HDFC Bank', description: 'Vegetables and staples', amount: '3640.25', month: 'March', status: 'Paid', remarks: '' },
      { _id: 'v2', sno: 2, source: 'Dinner out', date: '2026-03-03', category: 'Food', subcategory: 'Restaurants', paymentMode: 'HDFC Credit Card', accountUsed: 'HDFC Bank', description: '', amount: '1850', month: 'March', status: 'Paid', remarks: '' },
      { _id: 'v3', sno: 3, source: 'Petrol', date: '2026-03-03', category: 'Transport', subcategory: 'Fuel', paymentMode: 'UPI', accountUsed: 'SBI', description: '', amount: '2500', month: 'March', status: 'Paid', remarks: '' },
      { _id: 'v4', sno: 4, source: 'Movie tickets', date: '2026-03-04', category: 'Entertainment', subcategory: '', paymentMode: 'UPI', accountUsed: 'SBI', description: '', amount: '760', month: 'March', status: 'Paid', remarks: '' },
      { _id: 'v5', sno: 5, source: 'Online course', date: '', category: 'Education', subcategory: '', paymentMode: 'ICICI Credit Card', accountUsed: '', description: 'Design course', amount: '4999', month: 'March', status: 'Pending', remarks: '' }],
    unexpected: [
      { _id: 'u1', sno: 1, source: 'Dentist', date: '2026-03-02', category: 'Medical', subcategory: 'Dental', paymentMode: 'Cash', accountUsed: '', description: '', amount: '3200', month: 'March', status: 'Paid', remarks: '' }],
    lending: [
      { _id: 'l1', sno: 1, personName: 'Ravi', type: 'Lent', mode: 'UPI', dateGiven: '2026-02-10', dueDate: '2026-03-05', interestRate: '', amount: '10000', returned: '4000', balance: '6000', status: 'Partially Paid', accountUsed: 'HDFC Bank', remarks: '', contactRelation: 'Friend' },
      { _id: 'l2', sno: 2, personName: 'Anita', type: 'Borrowed', mode: 'Cash', dateGiven: '2026-01-20', dueDate: '2026-04-20', interestRate: '', amount: '5000', returned: '0', balance: '5000', status: 'Delayed', accountUsed: '', remarks: '', contactRelation: 'Cousin' }],
    nextmonth: [
      { _id: 'n1', sno: 1, source: 'Annual gym fee', date: '2026-03-28', category: 'Health', paymentMode: 'UPI', accountUsed: 'SBI', description: '', amount: '6000', targetSection: 'Variable', status: 'Staged', remarks: '' }],
  };
}
function febMonth() {
  const m = richMonth();
  m.income[0].amount = '90000'; m.variable[0].amount = '4100'; m.nextmonth = [];
  return m;
}

const SIZES = [
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'tablet-820', width: 820, height: 1180 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'desktop-1600', width: 1600, height: 1000 },
];

for (const size of SIZES) {
  test.describe(`visual ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test(`screens at ${size.name}`, async ({ page, drive, app }) => {
      // Runs once per desktop browser engine (the viewport is set per size); mobile projects skip
      const proj = test.info().project.name;
      test.skip(!proj.startsWith('desktop-'), 'visual pass runs in the desktop projects');
      test.setTimeout(120_000);
      const dir = proj === 'desktop-chromium' ? `${OUT}/${size.name}` : `${OUT}/${proj.replace('desktop-', '')}/${size.name}`;
      const shot = async (name, full = true) => {
        await page.waitForTimeout(120);
        await page.screenshot({ path: `${dir}/${name}.png`, fullPage: full });
      };
      const noPageOverflow = async (where) => {
        const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(o, `page overflows horizontally on ${where}`).toBeLessThanOrEqual(1);
      };
      drive.put('master.json', masterTemplate(), { id: MASTER_ID });
      drive.put(FEB, febMonth());
      drive.put(MARCH, richMonth());

      await app.open();
      await shot('01-splash', false);
      await app.signIn(); await app.waitLoaded();
      await expect(page.locator('#content')).toContainText('Compared to February 2026');
      await page.waitForTimeout(3800);   // let the "loaded" toasts go
      await noPageOverflow('dashboard');
      // every money figure on the dashboard is fully visible (not clipped / ellipsised)
      const clipped = await page.evaluate(() => [...document.querySelectorAll('#content [class*="value"], #content [class*="amt"], #content .num')]
        .filter(e => e.offsetParent !== null && e.scrollWidth > e.clientWidth + 1).map(e => e.className + ':' + e.textContent.trim()));
      expect(clipped, 'clipped money values').toEqual([]);
      await shot('02-dashboard');

      // Insights (V2): trend + insights; a plan with budgets and a goal is seeded below for this screen
      drive.put('Salary_Tracker_Plan.json', { _schema: 1, budgets: { sections: { variable: '15000', semifixed: '26000' }, categories: [{ name: 'Food', limit: '5000' }] },
        goals: [{ id: 'g1', name: 'Emergency fund', target: '300000', saved: '120000', targetDate: '2026-12', monthly: '20000' }] });
      await app.tab('Insights');
      await expect(page.locator('.goal-card')).toBeVisible();
      await expect(page.locator('#content')).not.toContainText('Reading earlier months');
      await noPageOverflow('insights');
      await shot('02b-insights');

      for (const [tab, file] of [['Income', '03-income'], ['Fixed Exp', '04-fixed'], ['Variable', '05-variable'], ['Lending', '06-lending'], ['Carry to Next Month', '07-nextmonth']]) {
        await app.tab(tab);
        if (!(await app.isMobile())) await expect(page.locator('.dataTables_wrapper #dataTable')).toBeVisible();
        await noPageOverflow(tab);
        await shot(file);
      }
      if (await app.isMobile()) {
        await app.tab('Variable');
        await page.locator('.row-card').first().locator('summary').click();
        await shot('08-card-expanded');
      }

      await app.tab('Variable');
      await page.getByRole('button', { name: /Add Entry/ }).click();
      await expect(page.locator('#addRowModal')).toHaveClass(/open/);
      await shot('09-add-entry', false);
      await page.locator('#addRowModal').getByRole('button', { name: 'Add', exact: true }).click();   // validation state
      await shot('10-add-entry-validation', false);
      await page.keyboard.press('Escape');

      await page.evaluate(() => updateCell('variable', 'v1', 'amount', '3700'));
      await app.tab('Dashboard');
      await shot('11-unsaved-syncbar', false);

      await page.getByRole('button', { name: 'Change Month' }).click();
      await shot('12-month-picker', false);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Settings' }).click();
      await shot('13-settings', false);
      await page.keyboard.press('Escape');

      await app.tab('Variable');
      await app.deleteRow('v2');
      await expect(page.locator('#confirmModal')).toHaveClass(/open/);
      await shot('14-confirm', false);
      await app.confirm(false);

      await app.tab('Dashboard');
      await page.getByRole('button', { name: /Toggle day/ }).click();
      await page.waitForTimeout(200);
      await shot('15-dashboard-dark');
      await app.tab('Fixed Exp');
      await shot('16-fixed-dark');
      await page.getByRole('button', { name: /Toggle day/ }).click();

      await page.getByRole('button', { name: /Discard/ }).click();
      await app.confirm(true);
      await app.waitLoaded();
      await page.getByRole('button', { name: 'Change Month' }).click();
      await page.locator('.month-chip', { hasText: 'Jun' }).click();
      await page.getByRole('button', { name: 'Apply' }).click();
      await noPageOverflow('no file');
      await shot('17-no-file', false);

      await page.evaluate(() => showToast('March-2026_Salary_Tracker.json saved to Google Drive', 'success'));
      await shot('18-toast', false);
      expect(app.consoleErrors).toEqual([]);
    });
  });
}
