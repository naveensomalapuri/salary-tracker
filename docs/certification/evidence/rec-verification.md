# CERT-REC adversarial verification (port 5251)

Verifier: an independent adversarial pass over the Financial Reconciliation and Account-wise Council (CERT-REC).
Commit: e2a2bd5 on branch audit/certification-2026-12-29. No files were changed except this one. Scratch files are in /tmp/verify-rec.

## 1. Re-run of the council's tests

| Command | Result |
|---|---|
| `node --test tests/unit/cert-reconciliation.test.mjs` | tests 15, pass 13, fail 0, todo 2 (CERT-REC-1, CERT-REC-2). **Matches the claim.** |
| `BROWSERS=all PORT=5251 npx playwright test tests/e2e/cert-reconciliation.spec.mjs --workers=3 --output=/tmp/pw-verify-REC` (run 1) | 11 passed, 4 failed. Three were desktop-firefox infrastructure timeouts. The fourth was desktop-webkit CERT-REC-E2: a 30 s timeout in `openAccounts` at spec:110, waiting for "Expenses by account". |
| same command (run 2, `--reporter=line`) | 12 passed, 3 failed. All three were desktop-firefox, with `browserContext.newPage` / `page.addInitScript` timeouts. |
| `--project=desktop-firefox --project=desktop-webkit --workers=1` | desktop-webkit 3/3 passed. desktop-firefox 3 failed on timeouts (`page.evaluate`, `locator.fill`, and the accountsModal still open at the 30 s limit). |
| `--project=desktop-firefox --workers=1 --timeout=120000` | **3 passed (27.4 s)** |

Machine load during these runs was very high (`uptime` load average 266 / 131 / 73) because other councils were running at the same time. I attribute every failure to timeouts under that load: each one passed when re-run on its own. Net result: all 15 project × test combinations pass, as the council claimed. One caution: desktop-webkit E2 failed once (flaky under load), which the council did not report.

## 2. Findings

### CERT-REC-1: a row named "Unassigned" gets a second "Unassigned" label. CONFIRMED, P3.
- The repro (unit:257, todo) fails as described: labels `["Unassigned","Unassigned"]`.
- Code check: `resolveMonthSummary` (script.js:2900-2911) keys the literal name as `'unassigned'` and the empty name as `''`, so both get the label `Unassigned`. `accountTotals` (script.js:2844-2856) does the same. `saveAccounts` reserves the name only for plan accounts (script.js:3394).
- How it can happen: Account Used is a `<select>` (script.js:2016-2026). A user can reach this only through a hand-edited, restored or imported month file.
- No money is lost (unit "observation" test). P3 is the right severity.

### CERT-REC-2: an alias that equals another account's name merges the two accounts. CONFIRMED, P3.
- The repro (unit:268, todo) behaves as described. `accountResolver` (script.js:2788-2792) is first-wins.
- `planShapeError` (script.js:2655) and `normalisePlan` (script.js:2669) do not check for name/alias collisions. `saveAccounts` refuses them (script.js:3402-3405), and the stale-editor guard `planEditorOutdated` stops a two-device race from creating one.
- So it needs a hand-edited plan file. Totals still reconcile. P3 is the right severity.

## 3. Spot-check of the "verified" claims

1. **Owner example (unit:91).** I re-derived the expected values by hand: SBI 12,000 + 3,000 + 2,000 = 17,000; RBL 1,999.99 + 4,250.50 + 750 = 7,000.49; ICICI 899 + 2,100.25 = 2,999.25; HDFC 300; Unassigned 450 + 120 = 570; transfers 6,000; total 33,869.74. They are hand-computed literals, not copied from function output. **Sound.**
2. **Recon panel and Dashboard (e2e E1 steps 2, 4).** The test checks the rendered text against literals. I also re-derived the Breakdown figures (Fixed 19,999.99; Semi Fixed 3,899 + 599 pending; Variable 6,920.75 + 1,500 delayed; Unexpected 3,050). One caveat: the app's own "Matches the Dashboard" check (script.js:3243) compares `accountTotals` with `computeTotals`, two separate code paths, so it is a real check. But the test relies on the literals, not on that badge. **Sound.**
3. **Excel and Drive JSON (e2e E1 steps 6-8).** The spec has its own oracle (`oracleAccounts`), which is checked against literals first (step 0). It is then applied to the stored JSON, the SheetJS-parsed section sheets and the backup. **Sound.** The Excel file is parsed by the app's own SheetJS build, as the council disclosed.
4. **Property invariants (unit:206, :219, :230).** The oracle (unit:11-46) is independent: it has its own BigInt amount parser, status rule and precedence rule. Weaknesses:
   - **Hidden test-harness flaw.** With fast-check 5.0.1, a failing `fc.assert` in these tests is not reported against the test. The test title shows ✔. The failure appears only as a file-level "generated asynchronous activity after the test ended … Property failed" error. The process still exits 1, so a regression is still caught, but it is misattributed. I reproduced this with a mutant that drops `transfers.openP`: unit:206 showed "✔ Σ account paid …", followed by `ℹ Error … Property failed after 1 tests`, file ✖, EXIT 1 (/tmp/verify-rec/mut-transfer-open.txt). With the council's mut1 (precedence swap), the per-account property at :219 also fails only as asynchronous activity. The visible "fail 1" comes from the hand-written precedence test (/tmp/verify-rec/mut run). The mutation-check evidence therefore overstates how clearly the *property* tests detect faults, although the file run does fail for every mutant I tried. Fix: `await fc.assert(...)`, or use `fc.assert` inside an async test that returns its result.
   - **Narrow name domain.** The property tests use a fixed list of 11 names. They never include prototype-key names, so the gap in section 4 was not exercised.
   - **Not an oracle check.** The :230 month-by-month property compares two app functions with each other (trend against `accountTotals`), not against the oracle. It is independent only through :219.
5. **Generic modes are never linked (unit:135, :145).** The test uses hand literals and a hand-edited plan that "links" UPI and Cash. **Sound.**
6. **Mutation check (rec-mutation-check.txt).** I reproduced mut1 myself. The suite fails (fail 1, from the hand-written precedence test). As noted in item 4, the property failure is reported only at file level.

## 4. Gaps the council missed

**G-1 (P3, confirmed by test): accounts named after Object.prototype keys are wrong in the month-by-month table.**
- Affected names: `constructor`, `toString`, `__proto__`, `hasOwnProperty`, `valueOf`, and so on, in any letter case, because `accountKey` lowercases.
- `accountMonthSummary` and `resolveMonthSummary` (script.js:2893, 2894, 2904, 2905) and `accountTrendHtml` (script.js:3297-3302) accumulate into plain `{}` objects with `(obj[k] || 0) + p` and `k in names`.
- Manage accounts accepts these names (script.js:3390-3394 checks only length, control characters, `<>` and "unassigned").
- Scratch test /tmp/verify-rec/scratch/proto.test.mjs: the card is correct (paidP 15000), but the trend entry is corrupted:
  ```
  constructor summary byName [["constructor","function Object() { [native code] }100005000"]]
  toString    byKey value 0function toString() { [native code] }100005000
  __proto__   summary byName []  (amount dropped; byKey own? false)
  ```
  All 4 cases fail (/tmp/verify-rec/proto-out.txt).
- Expected UI effect, from code inspection and not browser-tested: the row shows garbage or ₹NaN, or (for `__proto__`) the row disappears, so the rows no longer add up to "Expenses paid".
- The cards, recon panel and Dashboard are not affected, because they use `Map`.
- These names are unlikely in practice, hence P3.

**G-2 (P3, test quality, confirmed by test):** the property-test results are misattributed (section 3, item 4). The same `fc.assert`-without-await pattern also appears in tests/unit/cert-financial.test.mjs.

**G-3 (not verified):** restoring a month from backup and the effect on account totals. The council disclosed this gap. It is the highest remaining risk in this scope because a restore replaces month rows, which may include legacy `paymentAccount` values.

**G-4 (not verified):** the month-by-month table shows at most the last 5 earlier months (`slice(-5)`, script.js:3290). That appears to be by design. More than 5 months was not tested.

**G-5 (observation):** the desktop-webkit E2 run was flaky under load (one 30 s timeout in `openAccounts`) and passed on re-run.

## NOT VERIFIED
- Real Google OAuth and Drive (only the fake Drive was used).
- G-1's rendering in a real browser. The effect was inferred from code; only the unit-level data was tested.
- G-3 and G-4.
