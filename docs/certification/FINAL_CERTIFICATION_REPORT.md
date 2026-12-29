# Salary Tracker — final quality certification report

> This is an **internal engineering audit**, run by AI agents acting in the roles set out in the certification mission. It is **not** an accredited external certification, and it does not replace one.

| | |
|---|---|
| Repository | https://github.com/naveensomalapuri/salary-tracker |
| Audited baseline | `e2a2bd5`. This is `origin/main` and the live GitHub Pages site. |
| Certified code | `0c05b33` on local branch `audit/certification-2026-12-29`. The commits after it change tests, evidence and docs only. The branch is **not pushed, merged or deployed**. |
| Audit date | 2026-12-29 |
| Environment | macOS; Node v25.8.1; Playwright 1.66.1 with Chromium, Firefox and WebKit. There are 5 projects: desktop Chromium, Firefox and WebKit, plus Pixel 7 and iPhone 13. |
| Data | All data was invented. Google sign-in and Drive were the in-test fake (`tests/e2e/fake-google.mjs`). No real account, file or financial record was accessed. |

## 1. How the audit was run

1. **Baseline.** The isolated branch was taken from `origin/main` `e2a2bd5`. Baseline run: lint ok; unit tests 252 pass, 0 fail, 2 todo; e2e 667 passed, 0 failed, 33 skipped. Evidence: `evidence/baseline-run.txt`.
2. **Six specialist councils** worked in parallel:
   - Frontend Functional & Adversarial
   - Financial Accuracy
   - Financial Reconciliation & Account-wise
   - Google Drive & Data Integrity
   - Security & Privacy
   - UI/UX & Accessibility
   - Technical Integrity, Performance & Release

   Each council wrote tests and a report. A separate verifier agent then challenged each council's findings and re-ran its tests (`evidence/*-verification.md`).
3. **Defects.** Each defect got a failing regression test first, then the smallest safe fix. The test was then turned into a normal, must-pass test. See [DEFECT_REGISTER.md](DEFECT_REGISTER.md).
4. **Independent audit.** An auditor that wrote none of the fixes reviewed all of them (`evidence/independent-audit.md`). Its 16 follow-up items were fixed in `8c296db`. It then re-reviewed the result, and its 4 re-review items were fixed in `0c05b33`.
5. **Final verification** ran on `0c05b33`, after the last code change:
   - the full regression on all 5 projects;
   - a 3× repeat of the critical specs with retries off;
   - the certification mutation run.

## 2. Reports

| Area | Report |
|---|---|
| Feature inventory (52 features and controls) | [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md) |
| Test coverage matrix | [TEST_COVERAGE_MATRIX.md](TEST_COVERAGE_MATRIX.md) |
| Financial formulas (FA-01…FA-44) | [FINANCIAL_FORMULA_AUDIT.md](FINANCIAL_FORMULA_AUDIT.md) |
| Cross-surface reconciliation | [FINANCIAL_RECONCILIATION.md](FINANCIAL_RECONCILIATION.md) |
| Account-wise expenses | [ACCOUNT_WISE_EXPENSE_AUDIT.md](ACCOUNT_WISE_EXPENSE_AUDIT.md) |
| Google Drive and data integrity | [GOOGLE_DRIVE_INTEGRITY.md](GOOGLE_DRIVE_INTEGRITY.md) |
| Security and privacy | [SECURITY_PRIVACY_AUDIT.md](SECURITY_PRIVACY_AUDIT.md) |
| UI, UX and accessibility | [UI_ACCESSIBILITY_AUDIT.md](UI_ACCESSIBILITY_AUDIT.md) |
| Performance | [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) |
| Architecture, code quality, mutation testing | [ARCHITECTURE_CODE_QUALITY.md](ARCHITECTURE_CODE_QUALITY.md) |
| Defects | [DEFECT_REGISTER.md](DEFECT_REGISTER.md) |

Each council report describes the baseline. A "Status after fixes" note under its title links to the register.

## 3. Final verification results (code `0c05b33`, the last code change)

| Check | Result | Evidence |
|---|---|---|
| Lint (syntax, all 44 inline handlers resolve, external resources pinned) | ok | `evidence/final-regression-0c05b33.txt` |
| Unit tests (node:test with fast-check) | **345 pass, 0 fail**; 3 `todo` = DEFECT-01 (known limitation). Repeated 3× with the same result. | `evidence/final-regression-0c05b33.txt`, `evidence/flakiness-repeat3-0c05b33.txt` |
| Browser tests, all 5 projects (`BROWSERS=all`) | **1,297 passed, 1 failed**, 82 skipped | `evidence/final-regression-0c05b33.txt` |
| The 1 failure: CERT-DRIVE-3 on mobile-webkit | A **test race**, not an app defect. The test read the "unsaved" flag once, while the injected failing auto-save was still in flight. The test now waits for the flag; the app code is unchanged. After the fix: **50 / 50 passed**, 10 repeats on all 5 projects with retries off. | `evidence/cert-drive-3-race-fix.txt` |
| Flakiness: reconciliation, Drive, data, accounts, journeys and regression specs ×3, retries off, desktop + mobile Chromium | **822 / 822 passed** | `evidence/flakiness-repeat3-0c05b33.txt` |
| Mutation testing: each certification fix reverted on its own (the timing check CERT-FUNC-05 is excluded) | **20 / 20 caught**, 0 inconclusive, 0 missed | `evidence/mutation-cert-0c05b33.txt` |
| Earlier full mutation run on the baseline (48 safety guards) | 48 / 48 caught | `evidence/arch-mutation.txt` |
| Earlier rounds, for history | `1ab51bd`: 1,249 passed, 0 failed. `8c296db`: 1,280 passed, 0 failed; 816/816 flakiness; 18/18 mutants. | `evidence/final-regression-{1ab51bd,8c296db}.txt` and the matching files |

**About the skips.** All 82 skips are by design. Examples:
- keyboard-only journeys and desktop-table checks skip on phone projects;
- CDP heap measurements need Chromium;
- one evidence-capture test is off unless `CERT_UX_EVIDENCE=1`.

The list of skip reasons was reviewed; no skip hides a failing test.

## 4. Financial certification

- **Formulas.** 44 formulas were catalogued with their code location and definition (FA-01…FA-44). Expected values were worked out by hand, or with independent BigInt arithmetic in the tests, never with the app's own functions.
- **Formula results after the fixes:**
  - FA-32, FA-33 and FA-35: the exact-boundary insight thresholds are fixed.
  - FA-44 (restore preview totals) now has a dedicated hand-computed test.
  - FA-41 (Next Month staged total) now has a dedicated hand-computed test: 3 Staged rows → ₹300.80, and Migrated rows are left out. It passed in the final run on all 5 projects.
  - FA-07 (Indian digit grouping) is verified under Node ICU and on the 5 browser projects.
- **Money arithmetic.** All money arithmetic is in integer paise. Rounding is half away from zero (decision A-1). Exactly 40 % EMI counts as "Within" the guideline (decision A-2).
- **Known limitation, DEFECT-01.** Totals above about ₹70 lakh crore (2^46 paise) can be off by one paisa when shown. One entry is capped at ₹1,00,000 crore, and larger amounts in a file are now warned about (CERT-FIN-3).
- **No financial definition was changed.** The insight fixes change only how the existing thresholds are compared (exact integers instead of floats). The "Uncategorized" budget fix aligns the budget with the dashboard's existing definition.

## 5. Account-wise certification

- **Hand example from the mission:** SBI = Fixed EMI 12,000 + Semi Fixed Electricity 3,000 + Unexpected Shopping 2,000 = **₹17,000.00**. This was verified in a unit test and on the Accounts card on all 5 projects (`ACCOUNT_WISE_EXPENSE_AUDIT.md`).
- **Also verified:**
  - RBL and ICICI totals;
  - card-bill transfers, which are shown on the target card but not counted as spending;
  - rename (earlier names still count) and archive (history kept);
  - Payment Mode links;
  - precedence: `paymentAccount` > `accountUsed` > linked non-generic mode > Unassigned;
  - name matching that ignores case and extra spaces;
  - Σ accounts + transfers = total paid expenses, as a property test over random months.
- **Fixed:**
  - an alias could take over another account's current name (REC-2);
  - a typed "Unassigned" name looked identical to genuinely unassigned rows (REC-1);
  - accounts named `constructor` or `__proto__` were dropped from the Month-by-month table (SEC-1).

## 6. Independent auditor

| Round | Reviewed | Decision | Outcome |
|---|---|---|---|
| 1 | `fa7b408`…`1ab51bd` | **APPROVE WITH CONDITIONS**, no P0/P1 | 10 P3 app items (A-1…A-10) and 6 test/tooling items (B-1…B-6). All handled in `8c296db`. |
| 2 (re-review) | `8c296db`, `83e1618` | **APPROVE WITH CONDITIONS**, no P0/P1/P2 | All 4 original conditions met. 4 new items: N-1 and N-3 were new P3s, N-2 an older P3, N-4 informational. All fixed in `0c05b33`, with tests and 2 new mutants, and verified in section 3. The rest of B-3 is documented. |

The auditor's conditions were all fixes that can be checked objectively, and each has a test and a mutant that pass in the final run. There was **no third review of `0c05b33` itself**. Its four changes are small and covered by the final verification in section 3.

## 7. Release gates

| Gate | Status |
|---|---|
| No open P0 (data loss / security) | **Met.** None found. |
| No open P1 (wrong core financial result / broken core workflow) | **Met.** None found. |
| All critical tests run and pass after the last code change | **Met** (section 3). The one failure was a test race. It was fixed in the test only, then re-run 50/50. |
| No hidden failures or weakened tests | **Met.** Test changes are listed in the register's "Test-only corrections". The auditor found no weakened assertion apart from B-4 and B-5, and both were then strengthened. |
| Real Google OAuth / Drive verified | **NOT VERIFIED.** Every Drive and sign-in result comes from the fake. |
| Approval to push, merge or deploy | **Not given.** Nothing is pushed, merged or deployed. |

## 8. Known limitations and unverified dependencies

1. **Real Google sign-in and real Drive behaviour are NOT VERIFIED.** This covers the account picker, token renewal, 401/403 responses, `modifiedTime`/`headRevisionId` semantics, duplicate-file listing, and latency. The PASS below **excludes** them until they are checked on a real account by hand.
2. CERT-FUNC-05: sections of 1,000–5,000 rows are slow. A 2,000-row sheet renders in about 3–9 s, depending on the browser. Its `test.fail` timing test depends on machine load, so it is excluded from mutation runs.
3. DEFECT-01: the display limit above ₹70 lakh crore (section 4).
4. CERT-ARCH-4: under the fake clock, the performance specs record no load-time or heap metrics. The memory leak itself is covered by heap and handler assertions.
5. The CDN libraries (jQuery, DataTables, SheetJS) and Google Identity Services are external. The CDN scripts are SRI-pinned. The Google script cannot be pinned, and its behaviour is not verified.
6. `mutate.py` cannot tell a load timeout inside `expect.poll` from a real failure (rest of B-3). Every kill lists its failing tests, so each can be checked by hand; the 20 kills recorded here name the expected fix tests.
7. The live site is still `e2a2bd5`. The fixes reach users only after the branch is approved, merged and deployed.

## 9. Certification summary

```
SALARY TRACKER — FINAL QUALITY CERTIFICATION
Repository:                         https://github.com/naveensomalapuri/salary-tracker
Audited Commit:                     baseline e2a2bd5 (live); certified code 0c05b33 (local branch audit/certification-2026-12-29)
Audit Date:                         2026-12-29
Features Discovered:                52 features and controls (FEATURE_INVENTORY.md)
Features Tested:                    52 (2 minor gaps noted in TEST_COVERAGE_MATRIX.md: the splash "Configure settings" link and the "Already used" chips)
Financial Formulas Verified:        44 / 44 (FA-01…FA-44; hand-computed or independent BigInt expectations)
Account-wise Reconciliation:        PASS (SBI 12,000 + 3,000 + 2,000 = 17,000.00 on all 5 projects; Σ accounts + transfers = paid expenses)
Unit Tests:                         345 pass / 0 fail (3 todo = DEFECT-01, known limitation)
Browser Tests:                      1,297 pass / 1 fail (test race, fixed, then 50/50) / 82 skipped by design; 5 projects
Security Tests:                     cert-security: 23 unit + 55 browser, all pass (XSS, prototype pollution, restore limits, token handling, sign-out residue, CSP/SRI, Excel formula injection)
Performance Tests:                  cert-performance 60 + perf 20 browser tests pass; memory leak fixed (heap flat over 21 visits)
Data Integrity Tests:               cert-drive 270 + v2-data 55 + recon 80 browser tests pass (fake Drive); 822/822 flakiness repeat
Mutation Tests:                     20/20 certification fixes caught; 48/48 baseline guards caught
Bugs Discovered:                    46 (32 by the councils + 14 by the independent auditor: A-1…A-10, N-1…N-4); plus 6 test/tooling items
Bugs Fixed:                         43 (all P2, and every P3 except 3)
P0 Remaining:                       0
P1 Remaining:                       0
P2 Remaining:                       0
Known Limitations:                  CERT-FUNC-05 (1,000+ row sections slow), DEFECT-01 (totals > ₹70 lakh crore: ±1 paisa display),
                                    CERT-ARCH-4 (no load/heap metrics under the fake clock), mutate.py poll-timeout caveat
Unverified External Dependencies:   Real Google sign-in (GIS) and real Google Drive API behaviour: NOT VERIFIED (fake only);
                                    CDN libraries SRI-pinned (behaviour beyond the tests not verified)
Independent Auditor Decision:       APPROVE WITH CONDITIONS (round 2); all conditions addressed in 0c05b33 and verified by the final run
FINAL CERTIFICATION:                PASS — excluding real-account Google OAuth and Drive behaviour, which is NOT VERIFIED
READY FOR DAILY USE:                CONDITIONAL — after you approve, merge and deploy the branch, and do a short manual
                                    check with your own Google account (sign in, open the month, Save, reload)
RELEASE APPROVAL REQUIRED:          YES
```

**Is it safe for routine personal tracking?** Yes, with the conditions above.
- **The live site (`e2a2bd5`):** no P0 or P1 defects were found, so it is safe to keep using it as it is today.
- **What the fixes add:** they remove the issues listed in the register. Most of these are rare edge cases: double-clicks, duplicate Drive files, hand-edited files, a failed save during carry-over, and accessibility gaps.
- **What remains unchecked:** behaviour against your real Google account has not been tested automatically and should be checked by hand once after deploying.

This is an internal engineering audit, not an accredited external certification.
