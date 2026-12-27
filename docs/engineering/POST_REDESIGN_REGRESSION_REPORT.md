# Post-Redesign Regression & Financial Audit

- **Branch:** `design/white-blue-fintech`. It is local only: not pushed, merged or deployed.
- **Baseline:** `main` @ 3e60681.
- **Commits audited:**

| Commit | Change |
|---|---|
| 45f8b9a | Redesign |
| 7921f3e | Regression tests and focus fix |
| d504d27 | Financial fixes |
| 6d76bfd | Phone wrapping and keyboard month picker |
| 103be3e | Month-chip name |
| 7610a12 | Carry-over unload guard |

- **Date:** 2026-12-27. The test clock is fixed at 2026-03-04 10:00 IST.
- **Data:** all testing used an in-memory fake Google Drive (`tests/e2e/fake-google.mjs`) and invented data. No real Google account, Drive file or financial record was read or written.

---

## 1. Final decision

### **CONDITIONAL PASS: no known P0/P1 issues. Real Google sign-in and Drive remain NOT VERIFIED.**

Every automated test passes, and every gate that can be checked with the fake Drive is met. Real Google sign-in, real Drive, token refresh, real devices and screen readers cannot be tested in this environment. They are recorded as **NOT VERIFIED**, not PASS.

Before it goes live, the redesigned build should get a short manual check with real data on a separate test month (see §10).

| Completion gate | Status |
|---|---|
| All tests pass | **PASS.** Unit 68/68. Five-project browser run: 333 passed, 0 failed, 0 flaky, 12 skipped by design (§4). |
| Critical journeys pass | **PASS** in Chromium, Firefox and WebKit, desktop and mobile. |
| Calculations verified | **PASS.** 30 register formulas plus 7 newly found ones, checked against two independent models (§5). |
| No P0/P1 | **PASS.** None found by three independent reviews (§7). |
| No security regressions | **PASS.** Diff review (§8). |
| Desktop and mobile verified | **PASS (emulated).** Real devices are NOT VERIFIED. |
| No data loss | **PASS.** All race and failure tests show no loss. One rare duplication window, which predated the redesign, has been fixed (§7, R-01). |
| Evidence recorded | **PASS.** This file, the test files, screenshots and the run logs listed in §11. |
| Real Google sign-in / Drive / token refresh | **NOT VERIFIED.** |

---

## 2. Scope of what was retested

- **Features:** 28 registered (FT-01 to FT-28 in `FEATURE_INVENTORY.md`) plus 6 found during this phase (§3).
- **Formulas:** 30 registered (F-01 to F-30 in `FINANCIAL_FORMULA_REGISTER.md`) plus 7 found during this phase (§5).
- **High-risk defects** named in the request: all retested in every browser (§6).
- **Browsers:**
  - Chromium desktop (1280×720)
  - Chromium Pixel 7 (mobile, touch)
  - Firefox desktop
  - WebKit desktop (Safari)
  - WebKit iPhone 13 (mobile, touch)
- **Layout widths:** phone 390, tablet 820, laptop 1280 and desktop 1600, screenshotted in Chromium, Firefox and WebKit. Extra phone checks at 320, 375 and 412.

Three reviews were done by separate agents that did not see my conclusions:
- a design/code reviewer
- a financial auditor with its own BigInt calculator, written only from the README and the formula register
- a functional QA tester with its own browser scripts

---

## 3. Features (34 tested)

Test IDs refer to `tests/e2e/*.spec.mjs` and `tests/unit/logic.test.mjs`. "QA" means the independent functional tester's own scripts (40 tests × 4 browsers).

| ID | Feature | Result | Evidence |
|---|---|---|---|
| FT-01 | Google sign-in (token client) | **PASS (fake GIS)**; real Google NOT VERIFIED | Every E2E test signs in; smoke; QA |
| FT-02 | Token refresh before Drive calls | **NOT VERIFIED** | Needs a real Google token that expires |
| FT-03 | Sign out | PASS | J-10, RACE-04, QA |
| FT-04 | Month picker | PASS | BUG-004, BUG-007, UX-01, UI-04 (keyboard), QA |
| FT-05 | Load existing month | PASS | J-01, RACE-01, RACE-06, QA (malformed file rejected, not overwritten) |
| FT-06 | Create month from master | PASS | smoke, BUG-003, RACE-02, RACE-03, QA |
| FT-07 | Save with conflict warning | PASS | J-04, J-05, RACE-10, QA |
| FT-08 | Discard | PASS | J-13, RACE-06, RACE-09, UI-02 |
| FT-09 | Unsaved-changes warning on close | **PASS (event-level)**; the native browser prompt is NOT VERIFIED | RACE-05 path; RACE-11 (new) dispatches `beforeunload` and checks it is cancelled |
| FT-10 | 8 data sections, table and card views | PASS | J-11, visual (18 screens × 4 widths × 3 engines) |
| FT-11 | Inline edit with validation | PASS | J-08, BUG-013, BUG-014, unit, QA |
| FT-12 | Add-entry form | PASS | J-01, J-09, BUG-005, QA (13 invalid and 4 lenient inputs) |
| FT-13 | Also add to master | PASS | J-03 |
| FT-14 | Delete row, optionally from master too | PASS | J-02, J-12, UI-02 (cancel keeps the row), BUG-002/002b |
| FT-15 | Lending balance | PASS | J-08, unit, recon |
| FT-16 | Dashboard KPI cards | PASS | recon ×16 seeds, unit, QA |
| FT-17 | Expense breakdown table | PASS (after AUD-01 fix) | recon, unit AUD-01 |
| FT-18 | Spending-by-category chart | PASS (OPEN-03 still applies) | J-15, recon, QA |
| FT-19 | Loans & EMIs panel | PASS | recon, unit F-18 to F-22 |
| FT-20 | Comparison with last month | PASS | J-06, recon, audit (3-month history) |
| FT-21 | Due-soon alerts | PASS | J-07, unit |
| FT-22 | Next-month carry-over | PASS | J-15, RACE-05, 07, 08, 10, 11, recon (carried rows modelled), QA |
| FT-23 | Lending summary | PASS | recon, unit |
| FT-24 | Excel export | PASS (after AUD-02/03 fixes) | J-01, BUG-006, recon (exact cell equality), unit |
| FT-25 | Master JSON editor | PASS | J-14, BUG-001, QA |
| FT-26 | Settings | PASS | FT-26 test, QA |
| FT-27 | Day/Night theme | PASS | J-11, FT-27 test, a11y (both themes) |
| FT-28 | Table ↔ card switch on resize | PASS | FT-28 test, QA |
| NEW-1 | Full keyboard operation (tab order, focus ring, Escape) | PASS | KB-01, BUG-016, UI-04 |
| NEW-2 | Accessible names and contrast (axe WCAG 2.1 A/AA) | PASS, 0 serious/critical | a11y: 8 screens × light/dark × 5 projects |
| NEW-3 | Destructive vs. normal confirm styling | PASS | UI-02 |
| NEW-4 | "Below zero" tag on a negative net balance | PASS | unit UI-01 |
| NEW-5 | Very large amounts on phones (no mid-number wrap, no clipping) | PASS | UI-03 at 320/375/412 px |
| NEW-6 | Warning before leaving while the carry-over finishes saving | PASS | RACE-11 |

---

## 4. Test results

### Test inventory (counted from the run, not from older reports)

| Suite | Tests |
|---|---|
| Unit (`node --test`, real `script.js` in a sandbox) | 68 |
| E2E: journeys | 15 |
| E2E: regressions (BUG-*, RACE-*, UX-01) | 24 |
| E2E: reconciliation (random seeds) | 16 |
| E2E: ui-regression (KB, UI, FT-26/27/28) | 8 |
| E2E: visual (4 widths × 18 screens each) | 4 |
| E2E: a11y (axe) | 1 |
| E2E: smoke | 1 |
| **Browser tests per project** | **69** |

### Final runs on the final code (7610a12)

| Run | Command | Result |
|---|---|---|
| Unit | `npm run test:unit` | **68 / 68 pass** |
| Lint | `npm run lint` | OK (24 inline handlers resolved; external resources pinned with SRI) |
| Full browser, 5 projects | `BROWSERS=all npx playwright test` (run 5) | **333 passed, 0 failed, 0 flaky, 12 skipped**, 2.3 min |

| Project | Passed | Skipped |
|---|---|---|
| desktop-chromium | 69 | 0 |
| mobile-chromium (Pixel 7) | 63 | 6 |
| desktop-firefox | 69 | 0 |
| desktop-webkit (Safari) | 69 | 0 |
| mobile-webkit (iPhone 13) | 63 | 6 |

The 12 skips are deliberate:
- Keyboard and hover tests (KB-01, UI-04 keyboard path) don't apply to touch-only devices.
- Desktop-only visual and resize passes have their own phone widths.

### Earlier runs in this phase, kept for honesty

| Run | Result | Explanation |
|---|---|---|
| Run 1 (on 6d76bfd) | 323 passed; a11y failed | Real regression I introduced: a month-chip `aria-label` didn't match its visible text. Fixed in 103be3e. |
| Run 2 (103be3e) | 326 passed; 2 failed | **Firefox RACE-08:** traced to finding R-01, fixed in 7610a12. **WebKit visual 1600:** a test timing issue, fixed in the test helper. |
| Run 3 (103be3e) | 327 passed; 1 failed (WebKit J-12) | Same timing issue as the WebKit visual failure. The click landed while DataTables was moving the table into its scroll wrapper (50 ms after render). The `app.tab()` helper now waits for the wrapper. J-12 then passed 40/40 on its own. |
| Run 4 (7610a12) | 328 passed; 5 failed | **Invalid run, my error.** I started a second Playwright run at the same time; it deleted `test-results/`, and all 5 failures are `ENOENT` on trace files. |
| Run 5 (7610a12) | 333 passed; 0 failed | Clean, isolated. This is the run of record. |

### Flakiness
- **Chromium:** journeys, regressions, recon, ui-regression and smoke ×5 on both Chromium projects gave 590 runs, 0 failed, 0 flaky (before the final fixes, on a loaded machine).
- **After the fixes:** RACE-08 and RACE-11 ×5 on both Chromium projects gave 20/20. J-12 ×40 in WebKit gave 40/40.
- **Independent QA:** 3 of its spec files ×3 on Chromium gave 114/114.
- **Cross-browser:** the WebKit/Firefox timing issues above were found by repeating the full five-project suite. The last clean five-project run is run 5.

### Coverage (measured fresh on 7610a12; earlier numbers not reused)
Command: `npm run test:coverage` (V8 coverage of `script.js`; the E2E part runs in desktop Chromium).

| Source | Bytes | Lines |
|---|---|---|
| Unit tests only | 56.2% | 47.2% (830/1757) |
| E2E only (69 tests) | 92.2% | 85.5% (1502/1757) |
| **Combined** | **93.1%** | **87.5% (1537/1757)** |

For comparison, before this phase: 88.7% bytes / 82.1% lines (`TEST_RESULTS.md`). The uncovered lines include the real-Google paths (GIS script loading and token refresh), which the fake Drive can't exercise. The rest of the uncovered lines were not individually analysed.

### Mutation testing (isolated, own port, nothing else running)
Command: `python3 tests/support/mutate.py`. Each of 26 mutants re-breaks a previously fixed guard (race, rounding, validation, carry-over), and both test suites run against it.

**26 / 26 mutants caught (0 survived, 0 errors)** on 7610a12. Every mutant is caught by at least one suite: 13 only by E2E, 8 only by unit tests, 5 by both. Log: `/tmp/mutate-final.log`.

---

## 5. Financial verification

### Method
Expected values are never computed with the code under test.
1. **Reference model:** `tests/support/reference-model.mjs` uses BigInt paise and is written separately from `script.js`. A separate `inr()` formatter produces the expected display text.
2. **Independent auditor:** a separate agent wrote its own BigInt/exact-fraction calculator from the README and the formula register only, without the repo's reference model.

### Reconciliation (`recon.spec.mjs`, 16 random seeds × 5 projects = 80 runs, all PASS)
Each seed generates a random March month and a random February to compare against. It then checks, **with exact equality**:
- the KPI cards and their sub-lines
- every breakdown table cell, with sign
- category bars and percentages
- the loan and lending panels
- the comparison table
- the Excel Dashboard sheet and every section sheet's numbers (`cell === Number(paise)/100`)
- the lending balance column
- the JSON saved to the fake Drive
- the same figures again after a reload

How often each edge case appeared across the 16 seeds:

| Edge case | Seeds |
|---|---|
| Net balance below zero | 15 |
| "Other" category bucket | 5 |
| Carried-over rows | 6 |
| Blank amounts | 7 |
| Zero amounts | 11 |
| 3-decimal amounts | 16 |
| Pre-formatted amounts (₹, commas) | 16 |
| Crore-sized amounts | 6 |
| Exact-half values ('1.005', '2.675', '0.005', '10.125', '99999.995', …) | 10 |
| Withdrawn savings | 5 |
| Loans | 10 |
| Uncategorized rows | 11 |

Seeds can be overridden with `RECON_SEEDS`.

### Independent financial audit (on 7921f3e; fixes re-verified afterwards by the tests named below)
- **Volume:**
  - 24 random months × 4 browsers = 96 runs
  - 13 targeted edge cases
  - 3 month-history seeds (Feb → Mar → Apr)
  - about 15,900 assertions (8,629 Chromium, 7,310 Firefox/WebKit)
- **Result:**
  - F-01 to F-10, F-12 and F-14 to F-30: **PASS**
  - F-11: PASS
  - F-13: PASS, apart from ambiguous item A-1
  - F-21: PASS, apart from ambiguous item A-2
  - F-23: PASS for positive data; OPEN-03 still applies
  - F-28 and F-30: PASS after the fixes for AUD-04, AUD-02 and AUD-03
- **Confirmed points:**
  - Rounding: "1.005" → ₹1.01, "2.675" → ₹2.68, "0.005" → ₹0.01, "-1.005" → −₹1.01.
  - 1000 × ₹0.01 = ₹10.00 exactly.
  - "−₹0.00" never appears.
  - Crore formatting is correct.
  - Carry-over amounts are copied exactly.
  - Month history is stable across switching and reloads.

### Calculations found that were not in the register (7, all verified)
1. Category share % in the bar and its tooltip
2. "Over by X" (= −Net Balance) and the "Below zero" tag
3. Per-section rows in the month comparison
4. `balance` written into each lending row of the saved JSON
5. Excel "EMI % of Expected Income" text and subcategory text
6. Next Month staged-entry count
7. Due-alert amounts (lending alerts use the balance)

---

## 6. High-risk defects retested (all browsers, fake Drive)

| Risk | Tests | Result |
|---|---|---|
| Month switch during load | BUG-004, BUG-007, BUG-017, RACE-01, RACE-02, QA B2/B3 | PASS: the old file is never bound to the new month, and no rows are lost |
| Cancelled delete | UI-02, BUG-002, BUG-002b, QA (No/Escape/backdrop) | PASS: the row is kept, and a later unrelated "Yes" doesn't run the old delete |
| Duplicate Load/Create | BUG-003, RACE-03, UX-01, QA (double-click and re-click during a slow create) | PASS: exactly one file |
| Entries disappearing during async load | BUG-005, RACE-05, RACE-06, QA | PASS |
| Carry-over during save | RACE-05, 07, 08, 10, **11 (new)**, QA (failed carry save, month switch during a slow save) | PASS after the R-01 fix |
| Invalid money | J-08, unit (`toPaise`, `MONEY_RE`), QA ("12abc", "1,2,3", "-1", "1e5", "Infinity", "0x10", >₹1e12, "0.001") | PASS: rejected, and the old value is restored |
| Invalid dates | unit ("impossible dates are rejected, not rolled over", ISO and dd/mm/yyyy), QA 30/02/2026 | PASS in Chromium/WebKit. **Firefox not confirmed** (D6) |

---

## 7. Bugs

### Found and fixed in this phase
Each fix has a test that fails on the old code and passes on the new code.

| ID | Sev | Origin | Description | Fix / test |
|---|---|---|---|---|
| AUD-01 / D1 | P2 | Before redesign | Breakdown table showed "-" for negative values (e.g. Net Savings −₹1,500.50) | d504d27; unit AUD-01, recon |
| AUD-02 | P2 | Before redesign | Excel "Savings" breakdown row exported gross Saved, but the screen shows Saved − Withdrawn | d504d27; unit AUD-02 |
| AUD-03 / D2 | P2 | Before redesign | Excel section cells held unrounded values; SUM was off by a few paise for hand-edited files | d504d27; unit AUD-03, recon exact equality |
| AUD-04 | P2 | Before redesign | A typed amount went through float rounding (risk at .xx5 values) | d504d27; unit AUD-04 |
| D3 | P3 | **Redesign** | Large amounts wrapped mid-number on phones | 6d76bfd; UI-03 |
| D5 | P2 a11y | Before redesign | Month chips couldn't be reached by keyboard | 6d76bfd; UI-04 |
| KB-sync | P2 a11y | Before redesign | Hidden Discard/Save buttons in the sync bar could still receive focus | 7921f3e; KB-01 (found in Firefox) |
| A11Y-modal | P2 a11y | Before redesign | Closed dialogs could still receive focus; some selects and inputs had no label | 45f8b9a / 7921f3e; a11y axe |
| A11Y-name | P3 a11y | **This phase** | A month-chip `aria-label` didn't match its visible text | 103be3e; a11y axe |
| RD-1 | P2 | **Redesign** | A negative net balance was no longer visually flagged | "Below zero" tag; unit UI-01 |
| RD-2 | P3 | **Redesign** | Dangling label `for` attributes and duplicate card ids | Fixed in redesign review |
| RD-3 | P3 | **Redesign** | Contrast: red text on tints measured 4.41–4.44:1 | Darker text shades; a11y axe |
| **R-01** | **P3** | **Before redesign** | Closing the tab after this month is saved, but before the previous month's rows are marked Migrated, carried those rows again on the next load (duplicate, not loss). This only happens for staged rows without an `_id` (hand-edited files). Found by Firefox RACE-08. | 7610a12: the `beforeunload` warning now also covers that upload. RACE-11 fails on the old code. |
| T-01 | test | Test harness | WebKit could drop a row click while DataTables moves the table into its wrapper | `app.tab()` waits for the DataTables wrapper |

### Remaining (not fixed; none is P0/P1)

| ID | Sev | Origin | Description |
|---|---|---|---|
| D4 | P3 | Before redesign | If the automatic carry-over save fails, carried rows look saved (no Unsaved bar). No data loss: the source stays Staged and the rows are carried exactly once on the next load. |
| D6 | P3 | Unconfirmed | Typing digits into Firefox's native date field stored "0006-03-02". This is probably Firefox's own input handling; the app does no further date validation of typed dates. |
| OPEN-03 | P3 | Before redesign | Category groups with a negative total (refunds) are left out of the spending chart, as the register states. |
| UX-T | P4 | Before redesign | The toast briefly covers the header status pill. |
| UX-C | P4 | Before redesign | The dashboard briefly shows pre-carry-over figures until the automatic carry-over finishes (about one Drive round trip). |
| A-1 | needs decision | Before redesign | Exact .5 percentages round down in the comparison (14.5% → "14%"), because of floating-point `toFixed`. |
| A-2 | needs decision | Before redesign | EMI burden of exactly 40% is flagged "Above", while the README says "above 40%". 39.995% shows "40.0%" next to "Within". |

A-1 and A-2 are behaviour choices, not clear bugs. Neither has been changed, so no statutory or business rule was invented.

---

## 8. Security review
- **Diff review:** across 3e60681 → 7610a12, no new unescaped interpolation. New `aria-label`/`id` values come from schema constants or row numbers, not user text. Values from user data still go through `escHtml`/`escAttr`.
- **External resources:** none new. The only URLs added are SVG `xmlns` strings inside CSS data URIs. Lint confirms every external script/style is pinned with SRI.
- **XSS:** QA put XSS-style text into every rendered place. It was escaped and no script ran.
- **Credentials:** no tokens, keys or real IDs are in the code, tests or screenshots. Tests use `test-client.apps.googleusercontent.com` and fake file IDs.
- **Confirm-modal state:** no weakening. BUG-002/002b still pass.

## 9. Cross-browser and layout
- **Screenshots, Chromium:**
  - 18 screens × 4 widths in light and dark
  - `docs/design/screenshots/after/` (69), compared with `before/` (69)
- **Screenshots, Firefox and WebKit:**
  - 6 screens × 4 widths
  - `docs/design/screenshots/cross-browser/{firefox,webkit}/` (48)
- **Automated checks at every screen and width:** no page-level horizontal overflow, no clipped KPI values and no console errors (visual spec, all 3 desktop engines).
- **Manual review of the screenshots:** no broken layouts, overlaps, missing values or unreadable text. The only issue found was the phone mid-number wrapping (D3), which is now fixed.
- **Accessibility:** axe WCAG 2.1 A/AA found 0 serious/critical issues on 8 screens × 2 themes × 5 projects.
- **Keyboard:** KB-01 tabs through the whole page in Chromium, Firefox and WebKit desktop. It checks that a focus ring is visible, that focus never enters a hidden dialog or hidden sync bar, and that every header action is reachable.

## 10. NOT VERIFIED
These could not be done here. None is reported as PASS.

| Item | Why | Suggested check |
|---|---|---|
| Real Google sign-in (FT-01) and real Drive read/write | Needs the owner's account | Sign in, open a **copy** or a test month, add, edit, delete, save, reload |
| Token refresh (FT-02) | Needs a real token to expire (~1 h) | Leave the app open more than 1 h, then Save |
| Native "Leave site?" prompt (FT-09) | Browsers block it in automation; only the event is tested | Edit a cell, then close the tab |
| Real phones / tablets | Only emulated (Pixel 7, iPhone 13) | Open on the owner's phone |
| Screen readers (VoiceOver/TalkBack) | No tooling here | Optional |
| 200% browser zoom | Not automated | Optional |
| Firefox typed-date behaviour (D6) | Unconfirmed | Type a date in Add Entry in Firefox |

## 11. Evidence
- **Test code:** `tests/unit/logic.test.mjs`, `tests/e2e/*.spec.mjs`, `tests/support/reference-model.mjs`, `tests/support/mutate.py`
- **Run logs for this phase** (local, not committed):
  - `/tmp/final2.log`, `/tmp/final3.log`, `/tmp/final5.log` with JSON results in `/tmp/final*.json`
  - `/tmp/mutate-final.log`, `/tmp/cov-final.log`
- **Screenshots:** `docs/design/screenshots/`
- **Design:** `docs/design/DESIGN_SYSTEM.md`, `docs/design/REDESIGN_REPORT.md`
- **Reproduce:**
  ```sh
  npm ci && npx playwright install
  npm run lint && npm run test:unit
  BROWSERS=all npx playwright test
  npm run test:coverage
  python3 tests/support/mutate.py
  ```
