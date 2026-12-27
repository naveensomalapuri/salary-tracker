// INDEPENDENT reference implementation of the dashboard formulas, written from the
// business rules in README.md ("Dashboard Logic"), NOT from script.js.
// All money is BigInt paise; amount strings are parsed by string manipulation, so no
// floating-point arithmetic is involved anywhere in the expected values.

// "₹1,250.505" → 125051n paise (half away from zero). Unparseable/blank → 0n.
export function paise(v) {
  if (typeof v === 'number') v = v.toFixed(10);
  const s = String(v ?? '').replace(/[₹,\s]/g, '');
  const m = /^(-?)(\d*)(?:\.(\d*))?/.exec(s);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return 0n;
  const neg = m[1] === '-';
  const whole = BigInt(m[2] || '0');
  const frac = (m[3] || '').padEnd(3, '0');
  let p = whole * 100n + BigInt(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) p += 1n;
  return neg ? -p : p;
}
export const rupees = p => Number(p) / 100;   // exact for |p| < 2^53

const norm = s => String(s ?? '').trim().toLowerCase();
const sumP = rows => rows.reduce((s, r) => s + paise(r.amount), 0n);
const where = (rows, st) => (rows || []).filter(r => norm(r.status) === norm(st));

export function referenceTotals(d) {
  const EXP = ['fixed', 'semifixed', 'variable', 'unexpected'];
  const incomePaid = sumP(where(d.income, 'Paid'));
  const incomePending = sumP(where(d.income, 'Pending'));
  const incomeDelayed = sumP(where(d.income, 'Delayed'));
  const saved = sumP(where(d.savings, 'Saved'));
  const withdrawn = sumP(where(d.savings, 'Withdrawn'));
  const savingsPending = sumP(where(d.savings, 'Pending'));
  const cat = {};
  for (const k of EXP) cat[k] = {
    paid: sumP(where(d[k], 'Paid')), pending: sumP(where(d[k], 'Pending')), delayed: sumP(where(d[k], 'Delayed')),
  };
  const expPaid = EXP.reduce((s, k) => s + cat[k].paid, 0n);
  const expPending = EXP.reduce((s, k) => s + cat[k].pending, 0n);
  const expDelayed = EXP.reduce((s, k) => s + cat[k].delayed, 0n);
  const netSaved = saved - withdrawn;                                   // README: Saved − Withdrawn
  const net = incomePaid - expPaid - netSaved;                          // README: Net Balance
  const incomeExpected = incomePaid + incomePending + incomeDelayed;
  const projected = incomeExpected - (expPaid + expPending + expDelayed) - (netSaved + savingsPending);

  // Lending: Balance = Amount − Returned; Fully Paid (or nothing left) = settled
  const lend = d.lending || [];
  const bal = r => paise(r.amount) - paise(r.returned);
  const isType = (r, t) => norm(r.type) === norm(t);
  const open = r => norm(r.status) !== 'fully paid' && bal(r) > 0n;
  const lent = lend.filter(r => isType(r, 'Lent')).reduce((s, r) => s + paise(r.amount), 0n);
  const borrowed = lend.filter(r => isType(r, 'Borrowed')).reduce((s, r) => s + paise(r.amount), 0n);
  const toReceive = lend.filter(r => isType(r, 'Lent') && open(r)).reduce((s, r) => s + bal(r), 0n);
  const toPay = lend.filter(r => isType(r, 'Borrowed') && open(r)).reduce((s, r) => s + bal(r), 0n);

  // Loans: Fixed / Semi Fixed rows with a Loan Number or Total Loan Amount > 0
  const loans = ['fixed', 'semifixed'].flatMap(k => (d[k] || []).filter(r =>
    String(r.loanNumber ?? '').trim() !== '' || paise(r.totalLoanAmount) > 0n));
  const emi = loans.reduce((s, r) => s + paise(r.amount), 0n);
  const loanRemaining = loans.reduce((s, r) => s + paise(r.pendingAmount), 0n);

  // Spending by category: paid expenses, case-insensitive, blank → Uncategorized
  const groups = new Map();
  for (const k of EXP) for (const r of where(d[k], 'Paid')) {
    const name = String(r.category ?? '').trim() || 'Uncategorized';
    groups.set(name.toLowerCase(), (groups.get(name.toLowerCase()) || 0n) + paise(r.amount));
  }

  const R = rupees;
  return {
    incomePaid: R(incomePaid), incomePending: R(incomePending), incomeDelayed: R(incomeDelayed),
    incomeExpected: R(incomeExpected), saved: R(saved), withdrawn: R(withdrawn), savingsPending: R(savingsPending),
    netSaved: R(netSaved), expPaid: R(expPaid), expPending: R(expPending), expDelayed: R(expDelayed),
    net: R(net), projected: R(projected),
    cat: Object.fromEntries(EXP.map(k => [k, { paid: R(cat[k].paid), pending: R(cat[k].pending), delayed: R(cat[k].delayed) }])),
    lent: R(lent), borrowed: R(borrowed), toReceive: R(toReceive), toPay: R(toPay),
    loanCount: loans.length, emi: R(emi), loanRemaining: R(loanRemaining),
    categoryTotalsLower: Object.fromEntries([...groups].filter(([, p]) => p > 0n).map(([k, p]) => [k, R(p)])),
  };
}
