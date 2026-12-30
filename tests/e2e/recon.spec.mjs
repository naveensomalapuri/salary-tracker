// RECON — randomized financial reconciliation in a real browser.
// For seeded random months (synthetic data only) every figure the user can see or export
// is compared against the INDEPENDENT reference model (tests/support/reference-model.mjs,
// BigInt paise, written from the README rules) and an independent ₹ formatter:
//   dashboard KPI cards · expense breakdown table · spending-by-category bars ·
//   loans panel · lending panel · month comparison · Excel Dashboard sheet ·
//   Excel section sheets · JSON saved back to Drive (round-trip) · dashboard after reload.
import fs from 'node:fs';
import { test, expect, masterTemplate, MASTER_ID } from './fake-google.mjs';
import { paise, referenceTotals } from '../support/reference-model.mjs';

const MARCH = 'March-2026_Salary_Tracker.json';
const FEB = 'February-2026_Salary_Tracker.json';
const SEEDS = (process.env.RECON_SEEDS || '11,23,37,41,59,73,89,97,101,113,127,131,149,151,163,173').split(',').map(Number);

// ── deterministic PRNG (mulberry32) ──────────────────────────────────────
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: arr => arr[Math.floor(next() * arr.length)] };
}

// ── independent ₹ formatter from BigInt paise (en-IN grouping, "−₹" for negatives) ──
function inr(p) {
  p = BigInt(p);
  const neg = p < 0n; if (neg) p = -p;
  const whole = (p / 100n).toString(), frac = (p % 100n).toString().padStart(2, '0');
  let head = whole.slice(0, -3), tail = whole.slice(-3);
  const groups = []; while (head.length > 2) { groups.unshift(head.slice(-2)); head = head.slice(0, -2); }
  if (head) groups.unshift(head);
  return (neg ? '−₹' : '₹') + [...groups, tail].join(',') + '.' + frac;
}
const P = rupees => BigInt(Math.round(rupees * 100));   // reference values are exact paise/100

// Amount strings as they can appear in a Drive file (typed, hand-edited, legacy formats)
function amount(r) {
  const roll = r.next();
  if (roll < 0.05) return '';
  if (roll < 0.10) return '0';
  if (roll < 0.16) return r.pick(['1.005', '2.675', '0.005', '1.0049999999999999', '10.125', '99999.995']);   // rounding ties / near-ties
  let rupees = roll < 0.21 ? r.int(1e8, 9.99e9) : roll < 0.5 ? r.int(1, 999) : r.int(1000, 250000);
  const dec = r.pick(['', '', `.${r.int(0, 9)}`, `.${String(r.int(0, 99)).padStart(2, '0')}`, `.${String(r.int(0, 999)).padStart(3, '0')}`]);
  const plain = `${rupees}${dec}`;
  const fmtd = r.pick(['plain', 'plain', 'plain', 'comma', 'rupee', 'space']);
  if (fmtd === 'comma') return Number(rupees).toLocaleString('en-IN') + dec;
  if (fmtd === 'rupee') return `₹${plain}`;
  if (fmtd === 'space') return ` ${plain} `;
  return plain;
}
const vary = (r, s) => r.pick([s, s, s.toLowerCase(), s.toUpperCase(), ` ${s} `]);
const CATS = ['Food', 'Transport', '', 'Housing', 'Medical', 'Utilities', 'Education', 'Shopping', 'Loan', 'Fun', 'Gifts', 'Travel'];

function randomMonth(seed, monthName) {
  const r = rng(seed);
  const m = masterTemplate();
  let id = 0;
  const rows = (n, make) => Array.from({ length: n }, (_, i) => ({ _id: `r${seed}_${++id}`, sno: i + 1, ...make() }));
  const ncat = r.int(3, 12);                    // > 8 groups exercises the "Other (n)" bucket
  const cats = CATS.slice(0, ncat);
  const expense = () => ({ source: `Item ${id}`, category: vary(r, r.pick(cats)), subcategory: r.pick(['', 'A', 'B']), amount: amount(r), status: vary(r, r.pick(['Paid', 'Paid', 'Pending', 'Delayed'])), date: '' });
  return { ...m, _month: monthName, _year: 2026,
    income: rows(r.int(1, 5), () => ({ source: `Income ${id}`, category: 'Salary', amount: amount(r), status: vary(r, r.pick(['Paid', 'Paid', 'Pending', 'Delayed'])) })),
    savings: rows(r.int(0, 4), () => ({ source: `Saving ${id}`, category: 'Deposit', amount: amount(r), targetAmount: r.pick(['', '5000', '25000.50']), status: vary(r, r.pick(['Saved', 'Saved', 'Pending', 'Withdrawn'])) })),
    fixed: rows(r.int(0, 4), () => {
      const loan = r.next() < 0.5;
      return { source: `Fixed ${id}`, loanNumber: loan && r.next() < 0.7 ? `LN-${id}` : '', totalLoanAmount: loan ? amount(r) : '', category: vary(r, r.pick(cats)), amount: amount(r), status: vary(r, r.pick(['Paid', 'Pending', 'Delayed'])), pendingAmount: loan ? amount(r) : '', interestRate: loan ? `${r.int(6, 14)}.${r.int(0, 9)}%` : '', dateToPay: String(r.int(1, 28)) };
    }),
    semifixed: rows(r.int(0, 4), () => ({ source: `Semi ${id}`, loanNumber: '', totalLoanAmount: '', category: vary(r, r.pick(cats)), amount: amount(r), status: vary(r, r.pick(['Paid', 'Pending', 'Delayed'])), pendingAmount: '', interestRate: '', dateToPay: String(r.int(1, 28)) })),
    variable: [...rows(r.int(0, 16), expense),
      // "wide" months: one paid row in every category, so > 8 groups → top 7 + "Other (n)"
      ...(r.next() < 0.4 ? rows(CATS.length - 1, () => ({ source: `Wide ${id}`, category: CATS.filter(Boolean)[id % (CATS.length - 1)], subcategory: '', amount: `${r.int(1, 9000)}.${r.int(10, 99)}`, status: 'Paid', date: '' })) : [])],
    unexpected: rows(r.int(0, 5), expense),
    lending: rows(r.int(0, 4), () => {
      const amt = r.int(100, 90000), ret = r.pick([0, 0, r.int(0, amt), amt]);
      return { personName: `Person ${id}`, type: vary(r, r.pick(['Lent', 'Borrowed'])), amount: `${amt}.${r.int(0, 99)}`, returned: String(ret), balance: '', status: r.pick(['Pending', 'Partially Paid', 'Fully Paid', 'Delayed']), dueDate: '' };
    }),
    nextmonth: rows(r.int(0, 3), () => ({ source: `Staged ${id}`, amount: amount(r), targetSection: 'Variable', status: r.pick(['Staged', 'Migrated']) })),
  };
}

const textOf = (rupees) => inr(P(rupees));
// F-31 savings rate as display text, computed exactly from paise: 1 decimal, half away from
// zero. Returns null when there is no income, and 'tie' for an exact .x5 tie (open item A-1:
// the rounding of exact ties is awaiting the owner's decision, so ties are not asserted).
function ratePctText(numP, denP) {
  if (denP <= 0n) return null;
  const neg = numP < 0n, a = neg ? -numP : numP;
  let q = (a * 1000n) / denP; const rem = (a * 1000n) % denP;
  if (rem * 2n === denP) return 'tie';
  if (rem * 2n > denP) q++;
  return (neg && q !== 0n ? '−' : '') + `${q / 10n}.${q % 10n}%`;
}
const cell = (rupees) => (P(rupees) !== 0n ? inr(P(rupees)) : '-');   // any non-zero value is shown, with its sign

for (const seed of SEEDS) {
  test(`RECON seed ${seed}: dashboard, chart, comparison, Excel and saved JSON reconcile with the reference model`, async ({ page, drive, app }) => {
    test.setTimeout(60_000);
    const march = randomMonth(seed, 'March');
    const feb = randomMonth(seed * 7919, 'February');
    // Opening March carries February's *Staged* next-month rows into March as Pending
    // (README "Next Month"; F-26), appended to the target section with the amount verbatim.
    // The expected March is modelled from that rule, not from the app's code.
    const carried = (feb.nextmonth || []).filter(r => r.status.trim().toLowerCase() === 'staged')
      .map(r => ({ source: r.source, amount: r.amount || '', status: 'Pending' }));
    const expected = { ...march, variable: [...march.variable, ...carried] };
    const ref = referenceTotals(expected), prev = referenceTotals(feb);
    drive.put('master.json', masterTemplate(), { id: MASTER_ID });
    drive.put(FEB, feb);
    drive.put(MARCH, march);

    await app.open(); await app.signIn(); await app.waitLoaded();
    await expect(page.locator('#content')).toContainText('Compared to February 2026');
    // Carry-over runs after the first render (save March, mark Feb Migrated, re-render).
    // Wait for its user-visible completion message before reading any figure.
    if (carried.length) await expect(page.locator('#toast')).toContainText(`Migrated ${carried.length} ${carried.length === 1 ? 'entry' : 'entries'} from February → March and saved`);

    // 1. KPI cards: label → value, exact text
    const cards = await page.locator('.stat-card').evaluateAll(els => Object.fromEntries(els.map(e =>
      [e.querySelector('.stat-label').textContent.trim(), e.querySelector('.stat-value').textContent.trim()])));
    expect(cards['Net Balance']).toBe(textOf(ref.net));
    expect(cards['Income Received']).toBe(textOf(ref.incomePaid));
    expect(cards['Total Expenses (Paid)']).toBe(textOf(ref.expPaid));
    expect(cards[ref.withdrawn > 0 ? 'Net Savings' : 'Total Savings']).toBe(textOf(ref.netSaved));
    expect(cards['Pending Income']).toBe(textOf(ref.incomePending));
    expect(cards['Projected Month-End']).toBe(textOf(ref.projected));
    const dash = await app.dashText();
    expect(dash).toContain(`Expected total: ${textOf(ref.incomeExpected)}`);
    const toPay = ref.expPending + ref.expDelayed;
    if (P(toPay) > 0n) expect(dash).toContain(`Still to pay: ${textOf(toPay)}`);
    // F-31 savings rate = Net Savings ÷ Income Received
    const rate = ratePctText(P(ref.netSaved), P(ref.incomePaid));
    if (rate === null) expect(dash).not.toContain('Savings rate:');
    else if (rate !== 'tie') expect(dash, 'savings rate').toContain(`Savings rate: ${rate} of income received`);
    // Negative balance must carry a text cue, not colour alone (UI-01)
    expect(dash.includes('Below zero')).toBe(P(ref.net) < 0n);

    // 2. Expense breakdown table
    const bd = await page.locator('.bd-table tbody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(td => td.textContent.trim())));
    const names = { fixed: 'Fixed', semifixed: 'Bills & Utilities', variable: 'Variable', unexpected: 'Unexpected' };
    for (const [k, label] of Object.entries(names)) {
      const row = bd.find(r => r[0] === label);
      expect(row.slice(1), `breakdown ${label}`).toEqual([cell(ref.cat[k].paid), cell(ref.cat[k].pending), cell(ref.cat[k].delayed)]);
    }
    expect(bd.find(r => r[0] === 'Total Expenses').slice(1)).toEqual([textOf(ref.expPaid), textOf(ref.expPending), textOf(ref.expDelayed)]);

    // 3. Spending by category: bars sum to Expenses Paid; every named bar matches the reference
    const bars = await page.locator('.cat-row').evaluateAll(rows => rows.map(r => ({
      name: r.querySelector('.cat-name').textContent.trim(),
      amt: r.querySelector('.cat-amt').childNodes[0].textContent.trim() })));
    const groups = Object.entries(ref.categoryTotalsLower);
    expect(bars.length).toBe(Math.min(groups.length, 8));
    const toP = s => paise(s.replace('−', '-'));
    expect(bars.reduce((s, b) => s + toP(b.amt), 0n)).toBe(P(ref.expPaid));
    for (const b of bars) {
      if (/^Other \(\d+\)$/.test(b.name)) continue;
      const key = b.name.toLowerCase() === 'uncategorized' ? 'uncategorized' : b.name.toLowerCase();
      expect(b.amt, `category ${b.name}`).toBe(textOf(ref.categoryTotalsLower[key]));
    }

    // 4. Loans and lending panels
    const minis = await page.locator('.mini-stat').evaluateAll(els => Object.fromEntries(els.map(e =>
      [e.querySelector('.mini-label').textContent.trim(), e.querySelector('.mini-value').textContent.trim()])));
    if (ref.loanCount) {
      expect(minis['EMIs This Month']).toBe(textOf(ref.emi));
      expect(minis['Principal Remaining']).toBe(textOf(ref.loanRemaining));
    } else expect(minis['EMIs This Month']).toBeUndefined();
    if ((march.lending || []).length) {
      expect([minis['Total Lent'], minis['Total Borrowed'], minis['To Receive'], minis['To Pay']])
        .toEqual([textOf(ref.lent), textOf(ref.borrowed), textOf(ref.toReceive), textOf(ref.toPay)]);
    }

    // 5. Month comparison: previous and current columns, exact change
    const cmp = await page.locator('.cmp-table tbody tr').evaluateAll(trs => trs.map(tr => ({
      label: tr.cells[0].textContent.trim(), prev: tr.cells[1].textContent.trim(),
      cur: tr.cells[2].childNodes[0].textContent.trim(), change: tr.cells[2].querySelector('.cmp-change').textContent.trim() })));
    const pairs = { 'Income Received': ['incomePaid'], 'Expenses Paid': ['expPaid'], 'Net Savings': ['netSaved'], 'Net Balance': ['net'] };
    for (const [label, [k]] of Object.entries(pairs)) {
      const row = cmp.find(r => r.label === label);
      expect([row.prev, row.cur], `comparison ${label}`).toEqual([textOf(prev[k]), textOf(ref[k])]);
      const diff = P(ref[k]) - P(prev[k]);
      if (diff === 0n) expect(row.change).toBe('No change');
      else expect(row.change.startsWith(inr(diff < 0n ? -diff : diff)), `${label} change ${row.change}`).toBe(true);
    }

    // 6. Excel: Dashboard sheet and every amount in the section sheets
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Excel/ }).click();
    const b64 = fs.readFileSync(await (await dl).path()).toString('base64');
    const wb = await page.evaluate(b64 => {
      const w = XLSX.read(b64, { type: 'base64' });
      return Object.fromEntries(w.SheetNames.map(n => [n, XLSX.utils.sheet_to_json(w.Sheets[n], { header: 1, defval: '' })]));
    }, b64);
    const find = label => { for (const r of wb.Dashboard) { const i = r.indexOf(label); if (i >= 0) return r[i + 1]; } };
    const xl = { 'Income Received (Paid)': ref.incomePaid, 'Pending Income': ref.incomePending, 'Delayed Income': ref.incomeDelayed,
      'Total Expenses (Paid)': ref.expPaid, 'Savings (Saved)': ref.saved, 'Net Balance': ref.net, 'Withdrawn from Savings': ref.withdrawn,
      'Net Savings': ref.netSaved, 'Projected Month-End': ref.projected, 'Total Lent': ref.lent, 'Total Borrowed': ref.borrowed,
      'To Receive': ref.toReceive, 'To Pay': ref.toPay };
    for (const [label, v] of Object.entries(xl)) expect(P(find(label)), `Excel ${label}`).toBe(P(v));
    if (rate !== 'tie') expect(find('Savings Rate (of Income Received)'), 'Excel savings rate').toBe(rate ?? '—');
    const xlCat = { 'Fixed Expenses': 'fixed', 'Bills & Utilities': 'semifixed', 'Variable Expenses': 'variable', 'Unexpected Expenses': 'unexpected' };
    for (const [label, k] of Object.entries(xlCat)) {
      const row = wb.Dashboard.find(r => r[0] === label);
      expect(row.slice(1, 4).map(P), `Excel ${label}`).toEqual([P(ref.cat[k].paid), P(ref.cat[k].pending), P(ref.cat[k].delayed)]);
    }
    const sheets = { income: 'Income', savings: 'Savings', fixed: 'Fixed Expenses', semifixed: 'Bills & Utilities', variable: 'Variable Exp', unexpected: 'Unexpected Exp' };
    for (const [k, name] of Object.entries(sheets)) {
      const [, headers, ...rows] = wb[name];
      const col = headers.findIndex(h => /^Amount/.test(h));
      // Exact equality: each cell must hold the paise-rounded value the dashboard counts
      const got = rows.map(r => r[col] === '' ? null : r[col]);
      const want = (expected[k] || []).map(r => String(r.amount).trim() === '' ? null : Number(paise(r.amount)) / 100);
      expect(got, `Excel sheet ${name} amounts`).toEqual(want);
    }
    const lendSheet = wb['Lending & Borrowing'];
    if ((march.lending || []).length) {
      const balCol = lendSheet[1].findIndex(h => /^Balance/.test(h));
      expect(lendSheet.slice(2).map(r => P(r[balCol]))).toEqual(march.lending.map(r => paise(r.amount) - paise(r.returned)));
    }

    // 7. Save → JSON on Drive keeps every amount string and reconciles to the same totals
    const before = drive.log.filter(l => l.kind === 'update').length;
    await page.evaluate(() => saveToGDrive());   // no edits made, so call Save directly (sync bar is hidden)
    await expect.poll(() => drive.log.filter(l => l.kind === 'update').length).toBeGreaterThan(before);
    const stored = drive.content(MARCH);
    for (const k of ['income', 'savings', 'fixed', 'semifixed', 'variable', 'unexpected', 'lending']) {
      expect((stored[k] || []).map(r => r.amount), `saved ${k} amounts`).toEqual((expected[k] || []).map(r => r.amount));
    }
    expect(referenceTotals(stored)).toEqual(ref);
    // the carried rows are Pending in March, and February's source rows are now Migrated
    expect(stored.variable.slice(march.variable.length).map(r => [r.amount, r.status])).toEqual(carried.map(r => [r.amount, 'Pending']));
    if (carried.length) expect(drive.content(FEB).nextmonth.filter(r => r.status === 'Staged')).toEqual([]);

    // Record which edge cases this dataset exercised (evidence that the random data is not all easy cases)
    const all = ['income', 'savings', 'fixed', 'semifixed', 'variable', 'unexpected'].flatMap(k => expected[k] || []);
    test.info().annotations.push({ type: 'edges', description: JSON.stringify({
      negativeNet: P(ref.net) < 0n, otherBucket: groups.length > 8, carried: carried.length,
      blank: all.some(r => String(r.amount).trim() === ''), zero: all.some(r => String(r.amount).trim() === '0'),
      threeDecimals: all.some(r => /\.\d{3}/.test(r.amount)), formatted: all.some(r => /[₹, ]/.test(r.amount)),
      crore: all.some(r => paise(r.amount) >= 10_000_000_00n), ties: all.some(r => /^(1\.005|2\.675|0\.005|1\.0049+|10\.125|99999\.995)$/.test(r.amount)), withdrawn: ref.withdrawn > 0, loans: ref.loanCount,
      uncategorized: 'uncategorized' in ref.categoryTotalsLower }) });

    // 8. Reload from Drive: same numbers
    await page.reload(); await app.signIn(); await app.waitLoaded();
    const after = await page.locator('.stat-card.balance .stat-value').textContent();
    expect(after.trim()).toBe(textOf(ref.net));
    expect(app.consoleErrors).toEqual([]);
  });
}
