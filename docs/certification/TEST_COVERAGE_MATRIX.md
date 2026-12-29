# Test Coverage Matrix — Frontend Functional & Adversarial Council (CERT-FUNC)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. Every `test.fail` / `todo` for a fixed defect is now a normal test that must pass. Two `todo` IDs remain: DEFECT-01 / CERT-FIN-3 T-10 (totals above about ₹70 lakh crore), and the `test.fail` CERT-FUNC-05. New tests: CERT-UX-10 (`cert-ux.spec.mjs`, page behind a dialog is inert), the `oversizedAmountRows` boundary test (`cert-financial.test.mjs`), and 11 new mutants in `tests/support/mutate.py`. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

Audit 2026-12-29, commit `e2a2bd5`. Feature IDs come from `FEATURE_INVENTORY.md`.
New tests: `tests/e2e/cert-functional.spec.mjs` (26 tests × up to 5 browser projects). All runs used the fake
Google/Drive (`tests/e2e/fake-google.mjs`); **real Google OAuth / Drive behaviour is NOT VERIFIED**.

## How the existing coverage was mapped

Test titles were listed with `grep -nE "^\s*test(\.\w+)?\(" tests/e2e/*.spec.mjs` and keyword greps
(`grep -l '<control>' tests/e2e/*.mjs tests/unit/*.mjs`). A mapping means a test of that title exercises the feature;
I read the bodies of journeys, regressions, features, v2-accounts and v2-insights specs, the others by title only.
`cert-*` files written by other councils in this same audit (cert-ux, cert-drive, cert-security, cert-performance,
cert-reconciliation, cert-financial …) appeared while I worked; they are listed only as "other council (not reviewed)".

## Results of the new tests

Final run (evidence: `docs/certification/evidence/func-e2e-final-run.txt`):
`PORT=5401 BROWSERS=all npx playwright test tests/e2e/cert-functional.spec.mjs --workers=3` →
**123 expected (102 passed + 21 expected failures `test.fail`), 7 skipped, 0 unexpected, 0 flaky** on
desktop-chromium, mobile-chromium (Pixel 7), desktop-firefox, desktop-webkit, mobile-webkit (iPhone 13).
Skips: CF-17 (card view) on the 3 desktop projects; CERT-FUNC-05 outside desktop-chromium.
An earlier identical full run is in `func-e2e-all-browsers.txt` (123 passed, 7 skipped).

## Defects found (each reproduced by an expected-failure test)

| ID | Sev | Summary | Test (cert-functional.spec.mjs) | Browsers reproduced |
|---|---|---|---|---|
| CERT-FUNC-02 | P2 | Double-clicking **Yes** on "Delete Row" also answers the follow-up "Also delete from Master?" with Yes: the row is deleted from `master.json` on Drive immediately, without the user being asked. The follow-up reuses the same dialog with the Yes button in the same place and no guard (`deleteRow` 2359–2389, `showConfirmModal` 2451). Discard cannot undo the master write. | line 307 `CERT-FUNC-02 …` | all 5 |
| CERT-FUNC-03 | P3 | Double-clicking **Add** in the Add Entry dialog answers "Also add to Master?" by itself: the 2nd click lands on the dialog that opens under the pointer. Desktop/Firefox/WebKit/iPhone: backdrop → silently "No". **Pixel 7 emulation: lands on Yes → row written to master.json** (console line `[CERT-FUNC-03 mobile-chromium] master.json variable after double-click Add: ["Coffee"]`). | line 325 `CERT-FUNC-03 …` | all 5 (No-answer); master write on mobile-chromium |
| CERT-FUNC-04 | P3 | Double-clicking "Save to Drive" in the Master JSON editor uploads master.json twice (same content; extra Drive revision, two toasts). `saveMasterJson` 1206 has no in-flight guard, unlike Save (`btn.disabled`), Add (modal-open check) and the plan editors (`commitPlan` disables buttons). | line 808 `CERT-FUNC-04 …` (`uploads after one double-click: 2`) | all 5 |
| CERT-FUNC-01 | P3 | Rows that share an `_id` (only possible in a hand-edited / copied file; `monthDataFrom` 963 keeps any `[\w-]+` id) are addressed by `find(_id)`: deleting/editing the 2nd row acts on the 1st (confirm shows "First", "First" is deleted). | line 425 `CERT-FUNC-01 …` | all 5 |
| CERT-FUNC-05 | P3 | Very large sections are slow: 5,000 rows (the restore limit, `RESTORE_MAX_ROWS`) take 17–19 s to open and 20–21 s per delete on desktop Chromium; desktop Firefox needs 21–24 s to open 1,000 rows and 25–65 s for 2,000; Pixel 7 emulation 13–15 s to open 2,000 rows. Each row renders ~5 `<select>`s with 20–30 options and every delete re-renders the whole sheet + DataTables. Realistic months (~150 rows) are covered by existing PERF-04 (not re-verified here). | line 707 `CERT-FUNC-05 …`; numbers from CF-16 (line 698) `[CF-PERF …]` lines | desktop-chromium (assertion); numbers for all 5 |

Timings are wall-clock in a shared machine with 3 parallel workers (noisy; ranges are from two runs: `func-e2e-all-browsers.txt`, `func-e2e-final-run.txt`).

### Observations (not defects)

- Double-click on a row's Delete button, on Discard, or on Sign Out: the 2nd click lands on the backdrop of the question that just opened and answers "No" — nothing is deleted/discarded (safe). Verified in CF-05 (line 251) and CF-18 (line 750).
- Amounts: `"0x10"` and `"Infinity"` are refused with "Amount must be greater than 0" rather than "Please enter a valid number" (`toPaise` reads them as 0 before `validateEdit` runs) — refused either way (CF-01).
- Inline edit of `"-0"` is accepted and stored as `"0"` (never `"-0"`), clearing an amount is allowed (CF-02).
- Budget limits / goal amounts are stored as typed (e.g. `"₹ 1,00,000"`, `"12,500.50"`) and parsed when used; displayed correctly (CF-14).
- The section filter also matches the stored `sno` (e.g. "4999" matches the row whose `#` is 4999) — consistent with "matches the row's values".
- Test-harness note (by inspection, not a product defect): the shared fixture freezes `Date.now()` and `submitAddRow` builds `_id` from `Date.now()`, so existing tests that add two rows to one section through the UI (e.g. J-01 adds two Income rows) create rows with identical `_id`s. Edits/deletes on such rows in future tests would hit the first row (see CERT-FUNC-01). The new spec advances the clock 1 s per add (`nextTick`).

## Matrix

Columns: **Existing** = tests present before this audit; **New** = `cert-functional.spec.mjs` tests (title prefix); **Gap** = not covered by any test I found.

| Feature | Existing tests | New (CERT-FUNC) | Gap / note |
|---|---|---|---|
| G-01 Sign-in / splash | smoke `sign in auto-creates…`; unit signin.test.mjs; FEAT-H (privacy text) | all tests sign in | "Configure settings →" splash link: **gap** (no test found). Real Google popup: NOT VERIFIED |
| G-02 Header buttons | BUG-016, KB-01 | CF-05, CF-09, CF-19, CF-20 | — |
| G-03 Month bar / file status | smoke; many via `waitLoaded` | CF-05, CF-09, CF-11 | — |
| G-04 Tab strip | J-11, UI-V2-01, BUG-017 | CF-06 (rapid switching ×2, no waits), CF-03 (all 11 tabs with hostile data) | — |
| G-05 Session-expired bar | FEAT-A, FEAT-A2, DEL-01 | — | — |
| G-06 Remote-change bar | CNF-04 | — | — |
| G-07 Unsaved bar (Save/Discard/Excel) | J-01, J-05, J-13, UI-02, BUG-006, RACE-05/09 | CF-05 (Save dblclick = 1 upload), CF-11 (save failure + retry), CF-18 (discard No / dblclick / Yes = 1 download) | — |
| G-08 Leave-page guard | RACE-11 (carry-over write) | CF-10 (prompt with unsaved edits; none without) | — |
| G-09 Confirm dialog | BUG-002, BUG-002b, UI-02 | CF-05, CERT-FUNC-02, CERT-FUNC-03 | Defects CERT-FUNC-02/03 |
| G-10 Toasts | asserted in J-05, J-08, J-09 … | CF-01, CF-02, CF-11, CF-19, CF-20 | — |
| G-11 Modal dismissal | BUG-016, UI-V2-03 | CF-01 (Escape), CF-03, CF-20 | — |
| G-12 Responsive / cards | FT-28, UI-03, ACC-09, visual | CF-17 (card summary live update), CF-04 (no sideways scroll with 3,000-char text) | — |
| D-01 Load/Create | BUG-003, RACE-01..04 | CF-05 (dblclick → 1 file), CF-11 (retry after failed load) | — |
| D-02..D-06 Dashboard figures | J-01, J-07, J-15, RECON seeds, unit finance/logic/v2-formula-audit | CF-01, CF-07, CF-16 (exact totals at 1k/2k/5k rows) | — |
| D-07 Excel export | J-01, FEAT-B, BUG-006, RECON | — | Excel cell-injection (`=` text) not tested by me (security scope) |
| IN-01/02 Insights, trend | INS-01, INS-06, PERF-03 | CF-03 (hostile names) | 6/12-month toggle + Refresh: other council only (cert-ux, not reviewed) |
| IN-03/05 Budgets | INS-02, AUD-V2-02b | CF-14 (1e5, -5, abc, too large refused; ₹ / Indian grouping accepted) | "Add category" row button: other council only (cert-security, not reviewed) |
| IN-04/06 Goals | INS-03, AUD-V2-02 | CF-14 (0, 1e5, -1 refused; ₹50,000 / 12,500.50 accepted) | — |
| AC-01..04 Accounts tab | ACC-01..04, ACC-07, ACC-12, ACC-14 | CF-12 (10 rapid Account Used changes) | — |
| AC-05 Account manager | ACC-05, ACC-10 (rename), ACC-11 (archive), ACC-13 (mode links), ACC-15 | CF-13 (markup refused, 40-char cap, whitespace/case duplicates, emoji/RTL, rename + archive in one save) | "Already used in your entries" chips: **gap** |
| S-01 Add Entry | J-01, J-09, BUG-005 | CF-01 (19-case amount matrix), CF-04 (unicode/long text), CF-05, CF-08 | — |
| S-02 Also add to Master | J-03, ACC-06 | CERT-FUNC-03 | Defect CERT-FUNC-03 |
| S-03 Inline edit | J-01, J-08, ACC-02 | CF-02 (10-case matrix), CF-07, CF-12 | — |
| S-04 Mobile cards | BUG-014, FEAT-C | CF-17 | — |
| S-05 Delete row / from master | J-02, J-12, DEL-01..11 | CF-05, CF-07, CF-08 (delete all rows then add), CERT-FUNC-01, CERT-FUNC-02 | Defects CERT-FUNC-01/02 |
| S-06 Section filter | FEAT-C, PERF-02 | CF-15 (regex/markup/emoji/RTL literal), CF-03, CF-16 | — |
| S-07 Paging | FEAT-C (row on page 2) | CF-16 | — |
| S-08 Lending | J-01, J-08 | CF-17 (balance recalculation in card) | — |
| S-09 Fixed/Semi Fixed loans | J-01; unit L-01..05 | CF-03 (hostile loan fields) | — |
| S-10 Carry-over | J-06, RACE-05/07/08/10, CNF-05, AUD-V2-01 | — | — |
| M-01 Month picker | UI-04, BUG-004, BUG-007, UX-01, ACC-03 | CF-05 (Apply dblclick), CF-09 (round trip, unsaved No/Yes) | Year buttons (`changeYear`): no pre-existing test (other council cert-drive mentions them, not reviewed) |
| ST-01 Settings | FT-26, SET-01 | CF-20 | — |
| ST-02 Master JSON editor | BUG-001, J-14, DEL-09/10/11 | CF-19 (6 malformed inputs, Cancel, single save), CERT-FUNC-04 | Defect CERT-FUNC-04 |
| ST-03 JSON backup | FEAT-D | — | — |
| ST-04 Restore | RST-01..05 | — | — |
| X-01 Save + conflict | J-04, CNF-01..03 | CF-05, CF-07, CF-09, CF-11 | — |
| X-02 Discard | J-13, RACE-06, RACE-09 | CF-18 | — |
| X-04 Theme | FT-27 | CF-06 (7 rapid toggles → state + storage consistent) | — |
| X-05 Sign-out | J-10, RACE-04, AUD-V2-03 | — | — |
| X-06 Keyboard / Escape | KB-01, BUG-016, FEAT-E | CF-01, CF-20 | — |
| Adversarial text (XSS payloads in every field, crafted `_id`) | BUG-014 (entities round-trip) | CF-03 (5 payloads in month + plan files, all 11 tabs, all editors, delete confirm; `window.__xss` never set; crafted `_id` regenerated) | Script execution checked only via payloads that set `window.__xss` |
| Large data | PERF-01..04 (≤ 1,500 rows, desktop Chromium) | CF-16 (1,000 / 2,000 rows, 5 browsers), CERT-FUNC-05 (5,000) | Defect CERT-FUNC-05 |

## NOT VERIFIED (and why)

- Real Google OAuth popup, token refresh and Drive REST behaviour — only the fake in `tests/e2e/fake-google.mjs` was used.
- Real-device touch behaviour: "double-tap" results come from Playwright `dblclick()` under device emulation (Pixel 7, iPhone 13), not physical devices; whether a real double tap delivers both clicks at the same point (and whether the 2nd tap hits Yes on a given phone, CERT-FUNC-03) depends on the device's layout.
- Excel file contents for adversarial text (formula-like strings) — not opened in a spreadsheet application.
- Performance numbers on real phones; emulation runs on a desktop CPU with 3 parallel workers.
- Restore with adversarial files, JSON backup download contents — covered by existing RST/FEAT-D tests, not re-run by me.
- Correctness of other councils' `cert-*` tests listed above — not reviewed.
