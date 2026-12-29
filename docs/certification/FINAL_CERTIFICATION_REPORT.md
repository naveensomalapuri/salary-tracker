# Salary Tracker — final quality certification report

> This is an **internal engineering audit**, run by AI agents acting in the roles set out in the certification mission. It is **not** an accredited external certification, and it does not replace one.

| | |
|---|---|
| Repository | https://github.com/naveensomalapuri/salary-tracker |
| Audited baseline | `e2a2bd5`. This is `origin/main` and the live GitHub Pages site. |
| Certified code | `8c296db` on local branch `audit/certification-2026-12-29`. Evidence and test commits follow it, up to `83e1618`. The branch is **not pushed, merged or deployed**. |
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
4. **Independent audit.** An auditor that wrote none of the fixes reviewed all of them (`evidence/independent-audit.md`). Its 16 follow-up items were fixed in `8c296db`, and it then re-reviewed the result (section 6).
5. **Final verification** ran on `8c296db`, after the last code change:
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

## 3. Final verification results (code `8c296db`)

| Check | Result | Evidence |
|---|---|---|
| Lint (syntax, all 44 inline handlers resolve, external resources pinned) | ok | `evidence/final-regression-8c296db.txt` |
| Unit tests (node:test with fast-check) | **345 pass, 0 fail**; 3 `todo` = DEFECT-01 (known limitation) | same file; repeated 3× in `evidence/flakiness-repeat3-8c296db.txt` |
| Browser tests, all 5 projects (`BROWSERS=all`) | **1,280 passed, 0 failed, 0 flaky**; 80 skipped | `evidence/final-regression-8c296db.txt` |
| Flakiness: reconciliation, Drive, data, accounts, journeys and regression specs ×3, retries off, desktop + mobile Chromium | **816 / 816 passed** | `evidence/flakiness-repeat3-8c296db.txt` |
| Mutation testing: each certification fix reverted on its own | **18 / 18 caught**, 0 inconclusive | `evidence/mutation-cert-8c296db.txt` |
| Earlier full mutation run on the baseline (48 safety guards) | 48 / 48 caught | `evidence/arch-mutation.txt` |
| Tests added after the final run: FA-41 e2e and the FA-44 unit test | Unit: included in the 345 above. FA-41: 2/2 passed (desktop + mobile Chromium). | Re-run in the closing check (section 8) |

**About the skips.** All 80 skips are by design. Examples:
- keyboard-only journeys skip on phone projects;
- CDP heap measurements need Chromium;
- desktop-table checks skip on phones;
- one evidence-capture test is off unless `CERT_UX_EVIDENCE=1`.

The list of skip reasons was reviewed; no skip hides a failing test.

## 4. Financial certification

- **Formulas.** 44 formulas were catalogued with their code location and definition (FA-01…FA-44). Expected values were worked out by hand, or with independent BigInt arithmetic in the tests, never with the app's own functions.
- **Formula results after the fixes:**
  - FA-32, FA-33 and FA-35: the exact-boundary insight thresholds are fixed.
  - FA-44 (restore preview totals) now has a dedicated hand-computed test.
  - FA-41 (Next Month staged total) now has a dedicated hand-computed test: 3 Staged rows → ₹300.80, and Migrated rows are left out.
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

- **First review** of `fa7b408`…`1ab51bd`: **APPROVE WITH CONDITIONS**. No P0 or P1. It found 10 new or incomplete P3 app items and 6 test or tooling items, all handled in `8c296db` (register, final section).
- **Re-review** of `8c296db`: see section 9 and `evidence/independent-audit.md` ("Re-review").

## 7. Release gates

| Gate | Status |
|---|---|
| No open P0 (data loss / security) | **Met.** None found. |
| No open P1 (wrong core financial result / broken core workflow) | **Met.** None found. |
| All critical tests run and pass after the last code change | **Met** (section 3) |
| No hidden failures or weakened tests | **Met.** Test changes are listed in the register's "Test-only corrections". The auditor found no weakened assertion apart from B-4 and B-5, and both were then strengthened. |
| Real Google OAuth / Drive verified | **NOT VERIFIED.** Every Drive and sign-in result comes from the fake. |
| Approval to push, merge or deploy | **Not given.** Nothing is pushed, merged or deployed. |

## 8. Known limitations and unverified dependencies

1. **Real Google sign-in and real Drive behaviour are NOT VERIFIED.** This covers the account picker, token renewal, 401/403 responses, `modifiedTime`/`headRevisionId` semantics, duplicate-file listing, and latency. The PASS below **excludes** them until they are checked on a real account by hand.
2. CERT-FUNC-05: sections of 1,000–5,000 rows are slow. A 2,000-row sheet renders in about 3–9 s, depending on the browser. Its `test.fail` timing test depends on machine load: during the mutant runs it sometimes did not reproduce the slowness. No mutant kill relies on it alone.
3. DEFECT-01: the display limit above ₹70 lakh crore (section 4).
4. CERT-ARCH-4: under the fake clock, the performance specs record no load-time or heap metrics. The memory leak itself is covered by heap and handler assertions.
5. The CDN libraries (jQuery, DataTables, SheetJS) and Google Identity Services are external. The CDN scripts are SRI-pinned. The Google script cannot be pinned, and its behaviour is not verified.
6. The live site is still `e2a2bd5`. The fixes reach users only after the branch is approved, merged and deployed.

## 9. Certification summary

*(Completed after the auditor's re-review; see below.)*
