# Salary Tracker V2 — Transformation Report

- **Branch:** `product/salary-tracker-v2`, local only. Nothing has been pushed, merged or deployed.
- **Base:** `main` at `b8988e9`. A local rollback tag `v1-stable-b8988e9` points to it.
- **Date:** 2026-12-28.

All browser tests run against a **fake Google Drive** in Playwright, with invented data. They are not proof of real Google Drive behaviour. Behaviour that depends on a real account is marked **NOT VERIFIED**.

## 1. Features improved
- **Save, conflict and carry-over safety.**
  - Every write now compares Drive's content revision (`headRevisionId`, then `md5Checksum`, then `modifiedTime`). The version is always read before the content.
  - This now covers the month file, master.json, the plan file and the previous month rewritten by carry-over.
  - The conflict dialog can download the Drive copy.
  - Writes are still never retried.
- **Month files keep unknown fields** written by newer versions, so files stay forward-compatible. Unsafe keys are dropped.
- **Calculation defects DEFECT-03…07 fixed:**
  - minus sign
  - usage % sign and bar width
  - paise comparison in validation
  - case-insensitive target section
  - "@ 9%" interest rates
- **Security fixes SEC-V2-02…08, 10 and 11:**
  - query escaping
  - ID validation
  - encoded URLs
  - owned-only master offer
  - restore limits
  - minimal CSP

## 2. New features
- **Insights tab:**
  - trend chart and table for up to 12 months
  - budget vs actual by section and by category
  - savings goals with on-track status
  - insights from fixed, documented thresholds, with no predictions
- **Restore from backup:** validate, then preview with a diff, then explicit confirm. Restore only creates unsaved changes; nothing is written until Save.
- **Cross-device awareness:** when you return to the tab, one metadata read shows a "changed on another device" bar. It never reloads or overwrites automatically.
- **Separate plan file** `Salary_Tracker_Plan.json`: read-only until you save a budget or goal; serialized, revision-checked, never duplicated.
- **CI quality gates** in `.github/workflows/ci.yml`: lint, unit tests, and a browser matrix. Actions are pinned by SHA and the workflow has read-only permissions.

## 3. UI/UX
- 70/30 white/blue design system from the brief: pill tab bar, dashboard hierarchy (key figures first), 44px touch targets, accessibility fixes. See `docs/design/V2_REDESIGN.md` and `DESIGN_SYSTEM.md`.
- Before and after screenshots: `docs/design/screenshots/v2-before/` and `v2-after/` (phone-390 and laptop-1280). These include the new `02b-insights.png`.
- Known follow-up: the input border #CBD5E1 has 1.48:1 contrast, which is decorative only, because labels carry the meaning.

## 4. Financial accuracy
- 39 calculations are registered (`FINANCIAL_FORMULA_REGISTER.md`, F-01…F-39). They are verified by hand-computed and BigInt expected values, never by the code under test (`V2_FINANCIAL_VERIFICATION.md`).
- **DEFECT-01 (documentation):** sums are exact up to about ₹70.37 trillion, not the ₹90 trillion previously stated.
- **DEFECT-02 fixed by owner decision A-1 (2026-12-28):** all displayed percentages are computed exactly from integer paise and rounded half away from zero.
- **Owner decision A-2:** an EMI burden of exactly 40% is "Within"; only more than 40% is "Above" (compared exactly, in paise).

## 5. Data integrity — release audit findings (all fixed)
The independent audit of `56705b9` returned **FAIL**. Everything it found is fixed, and each fix has a test that fails on the old code (`tests/e2e/v2-audit.spec.mjs`):
- **AUD-V2-01 (Blocker):** carry-over could overwrite a newer previous-month file. Its version is now read before its content, and there is no write without a known version.
- **AUD-V2-02 (High):** re-saving a goal after a conflict changed the wrong goal, and the budget form could replace another device's budgets. Goals are now found by id, and editors refuse and refill after a reload.
- **AUD-V2-03 (High):** a different account saw the previous account's plan and history after sign-in. Plan and history state is now cleared on sign-out.
- **AUD-V2-04 (Medium, existed before V2):** the carry-over auto-save had no version check. It now checks first and falls back to the normal, asking Save.
- **AUD-V2-05 (Low):** concurrent plan loads. Only the newest load applies.

### Re-audits
- **First re-audit of the fixes: FAIL.**
  - REAUD-1 (High): pressing Save again during the conflict reload overwrote the other device's plan.
  - REAUD-2 and REAUD-3 (Medium): data from the previous account appeared or was written after an account switch.
  - REAUD-4 and REAUD-5 (Low).
  - All are fixed, each with a test that fails on the old code.
- **Second re-audit: PASS WITH ISSUES.** It found three Low items (goal id precedence, the wording of the refusal message, and deleting during a reload). All are fixed.
- **Remaining by design:** Drive v3 has no conditional upload, so a save that lands in the sub-second gap between the version check and the upload cannot be detected.

## 6. Security
`V2_SECURITY_REVIEW.md` found no Critical or High issues. **SEC-V2-01 (Medium) is open** and needs owner decisions:
- the full `drive` scope versus `drive.file`
- a full Content-Security-Policy, which needs a sign-in test on a real device

## 7. Test evidence (run on the final code)

| Suite | Result |
|---|---|
| Lint | ok |
| Unit (`npm run test:unit`) | **229 pass, 0 fail, 2 todo.** The todos are DEFECT-01 (exactness above about ₹70 trillion, documentation only). |
| Browser, 5 projects (desktop Chromium, mobile Chromium, Firefox, desktop WebKit, mobile WebKit) | **582 passed, 0 failed, 0 flaky, 33 skipped by design** (the visual and perf specs run in one project; mobile-only tests are skipped on desktop) |
| Mutation testing of safety guards (`tests/support/mutate.py`) | **48/48 mutants caught, 0 missed** (including the A-1 tie rule and the A-2 40% boundary) |
| Performance vs v1 (`evidence/perf-v2.json`) | Within noise of v1. Insights for 12 months takes 132 ms the first time and 1.5 ms cached. |

## 8. Bugs found and fixed
See `BUG_REGISTER.md`, V2 section:
- V2-BUG-01…06
- DEFECT-03…07
- AUD-V2-01…05
- MUT-01…04
- REAUD-1…7
- SEC-V2 items

## 9. NOT VERIFIED (needs a real Google account and device)
- Real Drive `headRevisionId` and `md5Checksum` behaviour for these JSON uploads. Fields are researched in `docs/research/V2_RESEARCH.md`, but only exercised against the fake.
- Real Drive `name='…' or …` trend query and paging.
- Two real devices saving the same month or plan at once. Drive v3 has no compare-and-swap, so a race of under about one second between the check and the write remains possible.
- Google sign-in under a stricter CSP.
- GitHub CI has never run, because the branch isn't pushed.

## 10. Remaining issues and decisions for the owner
1. ~~A-1~~ and ~~A-2~~: decided by the owner on 2026-12-28 and implemented.
2. SEC-V2-01 decision recorded: prefer `drive.file`, but do not switch until existing-file compatibility and migration are verified with a real account. A stricter CSP waits for a real-device sign-in test.
3. SEC-V2-01: `drive` vs `drive.file` scope, and a full CSP.
4. Approval to push the branch, open a PR, merge and deploy. Pushing `.github/workflows/` needs the gh token's `workflow` scope.

## 11. Real-Google verification still required (before or after merge, by the owner)
These cannot be verified with the fake Drive. They need a real Google account and a throwaway test folder, not real financial files:
1. **Version fields:** confirm `headRevisionId` changes on each JSON upload and stays the same on rename/share (conflict detection depends on this).
2. **Two devices:** edit the same month on phone and laptop. The second Save must ask before overwriting, and returning to the tab must show the "changed on another device" bar.
3. **Trend query:** the exact-name `or` query returns all 11 earlier months, including across a year boundary.
4. **Plan file:** created once in the destination folder. A second device sees it and never creates a duplicate.
5. **Restore:** a backup restored on a phone becomes unsaved changes, and Save writes it to the right month.
6. **`drive.file` migration study** (decision SEC-V2-01): with a test account, check what an app limited to `drive.file` can see of files created earlier under the full `drive` scope, and what a one-time Picker step must cover (master.json, month files, plan file).
7. **Stricter CSP:** add `script-src`/`connect-src`/`frame-src` limits on a test deployment and confirm Google sign-in, token refresh and Drive calls still work on iOS Safari and Android Chrome.
