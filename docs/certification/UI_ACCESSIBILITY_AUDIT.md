# UI/UX and Accessibility Certification Audit (CERT-UX)

> **Status after fixes:** this report describes the audited baseline `e2a2bd5`. CERT-UX-4..7 and the background-inert gap (now tested as CERT-UX-10) are fixed in `fa7b408`. CERT-UX-1/2/3/8/9 are fixed in `88b4101`. The current status of every finding is in [DEFECT_REGISTER.md](DEFECT_REGISTER.md).

- **Audited commit:** e2a2bd5 (branch `audit/certification-2026-12-29`, same as origin/main)
- **Date:** 2026-12-29
- **Council:** UI/UX and Accessibility (Principal UI/UX Auditor, Accessibility and Responsive Design Auditor)
- **Test file:** `tests/e2e/cert-ux.spec.mjs` (Playwright, fake Google/Drive, invented data only, fixed clock 2026-03-04)
- **Evidence:** `docs/certification/evidence/ux-*.txt` and `docs/certification/evidence/screens/ux-*.png`. Regenerate them with `CERT_UX_EVIDENCE=1`.
- **Scope rule:** the code is the source of truth. Existing docs were read for context only.

## 1. Result summary

| ID | Sev | Defect | WCAG / area | Test (expected failure) |
|---|---|---|---|---|
| CERT-UX-4 | P2 | Opening a dialog from the keyboard leaves focus on the opener, behind the dialog. This happens in 6 of 7 keyboard-opened dialogs; only Confirm moves focus in. | 2.4.3 Focus Order; APG modal dialog | `CERT-UX-4 opening a dialog from the keyboard moves focus into it…` (cert-ux.spec.mjs:344) |
| CERT-UX-5 | P2 | Focus is not kept inside `aria-modal` dialogs. Shift+Tab from the first control, or Tab from the last, moves into the page behind. This affects all 7 dialogs tested. | 2.4.3; APG modal dialog | `CERT-UX-5 Tab / Shift+Tab stay inside an open modal dialog…` (:358) |
| CERT-UX-6 | P3 | Closing a dialog (Escape) does not return focus to the control that opened it. Focus falls to `<body>` for all 7 dialogs. | 2.4.3 | `CERT-UX-6 closing a dialog returns focus…` (:380) |
| CERT-UX-7 | P3 | None of the 9 dialogs has an accessible name. `role="dialog"` is set on the overlay with no `aria-labelledby` or `aria-label`, even though each has a visible `<h2 class="modal-title">`. | 4.1.2 Name, Role, Value | `CERT-UX-7 every dialog has an accessible name…` (:396) |
| CERT-UX-8 | P3 | The selected section tab is shown only by colour and class (`.tab-btn.active`). It has no `aria-current`, `aria-selected` or `aria-pressed`. | 1.3.1 / 4.1.2 | `CERT-UX-8 the selected section tab is exposed…` (:424) |
| CERT-UX-9 | P3 | Add Entry validation: the invalid field gets only a red class (no `aria-invalid`). Required fields are not exposed (asterisk is `aria-hidden`; no `required` or `aria-required`). The only error text is a toast that disappears after 3.5 s. | 3.3.1, 3.3.2, 4.1.2 | `CERT-UX-9 Add Entry validation…` (:451) |
| CERT-UX-1 | P3 | The Insights "Refresh" button's accessible name ("Re-read earlier months from Drive") does not contain its visible label "Refresh". | 2.5.3 Label in Name (A) | `CERT-UX-1 Insights "Refresh" button…` (:155); axe `label-content-name-mismatch` (serious) |
| CERT-UX-2 | P3 | At 390 px (iPhone width), a large amount does not fit the money field in an expanded row card, so the last digits are clipped. `₹99,99,99,999.99` is clipped on both Chromium projects. `₹1,20,00,000.00` (a ₹1.2 crore home-loan total) is also clipped on desktop-chromium at 390 px. | Clipped amounts | `CERT-UX-2 390px row card…` (:295); screenshots `ux-cert2-390-card-*.png` |
| CERT-UX-3 | P3 | In the desktop table, the Amount input is 109 px wide but `₹99,99,99,999.99` needs about 116 px, so it shows as `₹99,99,99,999.9`. | Clipped amounts | `CERT-UX-3 desktop table…` (:313); screenshot `ux-cert3-1280-variable-amount-cell.png` |

There are no P0 or P1 findings. None of these defects corrupts data. They are accessibility and presentation issues. The focus-management group (CERT-UX-4/5/6) has the largest effect: on desktop, a keyboard user who opens **Add Entry** is left on the "Add Entry" button. Pressing Tab then walks through the filter and every table cell behind the dialog before reaching it (`ux-keyboard-dialogs-desktop-chromium.txt`: "addRowModal … Tab x25 left dialog 25 times").

## 2. Method

- **Browsers:** desktop-chromium and mobile-chromium (Pixel 7). `BROWSERS=all` adds desktop-firefox, desktop-webkit and mobile-webkit (iPhone 13). The full spec ran on all 5 projects; see §6.
- **Data:** a normal March month, a previous month (February), and a plan file with a budget, a goal and accounts. A "stress" month has every amount set to `999999999.99` (₹99,99,99,999.99) and every name set to an 81-character invented merchant name. Expected strings, such as the chart values (§4.5), were worked out by hand in comments.
- **Automated rules:** axe-core with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`, with `target-size` (2.5.8) explicitly enabled. Scans covered 11 tabs × 2 themes and 9 open dialogs × 2 themes, on every project.
- **Manual-equivalent probes:** keyboard walk with Tab, Shift+Tab, Enter and Escape (WebKit uses Option+Tab); computed focus styles; layout probes measuring text-range rectangles against clipping ancestors and `scrollWidth`/`clientWidth`; `emulateMedia` for reduced motion.

## 3. Defect details

### CERT-UX-4 / 5 / 6: modal focus management (P2, P2, P3)
- **Root cause:** `openModal(id)` (script.js:3670) removes `inert` and adds `.open`. It does not move focus in, does not trap Tab, and does not remember the opener. `closeModal` (script.js:3671) re-applies `inert` to the dialog. Focus that was inside the dialog is then dropped to `<body>`. Only `showConfirmModal` focuses "No" (script.js:2459). The page behind is not made `inert` while a dialog is open, so `aria-modal="true"` only hides it from the accessibility tree, not from Tab.
- **Evidence:** `ux-keyboard-dialogs-desktop-chromium.txt` (UX-KB-00 diagnostic, :191) has one line per dialog. Example: "settingsModal … focus on open -> OUTSIDE (BUTTON Settings) | Tab x25 left dialog 17 times". The expected-failure tests CERT-UX-4/5/6 fail on desktop-chromium, desktop-firefox and desktop-webkit (§6).
- **Positive (passes):** Enter opens every dialog, Escape closes every dialog, the closed dialog is `inert` again, and Escape on Confirm answers "No" (the row survives). See `UX-KB-01` (:330). Every control inside every dialog shows a visible focus indicator (UX-KB-02, :468): either a 2 px outline, or the field border turning #2563EB plus a 3 px glow.
- **Suggested fix (no redesign):** in `openModal`, store `document.activeElement` and focus the first focusable control (or the title, with `tabindex=-1`). Make `#app` `inert` while any dialog is open. In `closeModal`, restore focus to the stored opener if it is still connected.

### CERT-UX-7: dialogs have no accessible name (P3)
- `role`/`aria-modal` are added at init (script.js:3700), but no name is set. A screen reader announces just "dialog". Fix: `aria-labelledby` pointing at each `.modal-title`. The titles need ids, except `#confirmModalTitle`, which already has one.
- **Test:** `CERT-UX-7` (:396). It lists all 9 dialogs as unnamed on desktop-chromium and mobile-chromium.

### CERT-UX-8: current section not exposed (P3)
- `switchTab` (script.js:1505) only toggles the `.active` class. Fix: set `aria-current="page"` (or `aria-pressed`) on the active `.tab-btn`.

### CERT-UX-9: Add Entry errors (P3)
- `submitAddRow` (script.js:2524-2556) adds `.input-error`, focuses the field and calls `showToast(...)`. The toast is `role=status`, polite, and auto-hides after 3.5 s (script.js:3676-3683). The Budget, Goal and Accounts dialogs already use a persistent `<p class="form-error" role="alert">`, so Add Entry is inconsistent with the rest of the app. The test checks `aria-invalid`, `required`/`aria-required`, `aria-describedby` and a persistent in-dialog error. All four are missing.
- When both Source and Amount are empty, only the Source error is reported. This is an observation only; the test does not assert it.

### CERT-UX-1: Refresh label in name (P3)
- script.js:3153 has `aria-label="Re-read earlier months from Drive"` on a button whose visible text is "Refresh". axe flags this as `label-content-name-mismatch` (serious) on the Insights tab in both themes on every project (`ux-axe-tabs-*.txt`). It is the only axe finding in the whole audit. The existing `tests/e2e/a11y.spec.mjs` does not scan Insights, which is why it was not caught before. Fix: start the label with the visible word, e.g. "Refresh – re-read earlier months from Drive".
- During dialog scans the same node is reported again for the Budget and Goal dialogs. This is because axe sees the Insights page behind those dialogs. It is the same defect.

### CERT-UX-2 / 3: large amounts clipped in editable money fields (P3)
- Money fields use fixed widths: `.inline-input.w-fixed` in the table, and a 2-column card grid from 381 px to 767 px. Read-only amount text is never clipped (UX-RWD-02 passes, see §4.2). Only the formatted value of an *editable* field is cut. When the field is focused it shows the raw number (`moneyInput`, script.js:1482), so a user can still read the value by focusing it.
- **Measured** (`ux-amount-field-widths-desktop-chromium.txt`, UX-RWD-01 :274): at 390 px the card field is 134 px wide, while `₹9,99,99,999.99` needs 143 px and `₹99,99,99,999.99` needs 153 px. At 1280 px the table field is 109 px wide and `₹99,99,99,999.99` needs 116 px. At 320 px and 375 px the card grid is a single column (240 px or 295 px), and every amount fits.
- On mobile-chromium (Pixel 7 profile) at 390 px, `₹1,20,00,000.00` fits but `₹99,99,99,999.99` is still clipped. The difference is font rasterisation.
- **Screenshots:** `screens/ux-cert2-390-card-amount-*.png` shows `₹99,99,99,999.9`, `screens/ux-cert2-390-card-totalLoanAmount-desktop-chromium.png` shows `₹1,20,00,000.0`, and `screens/ux-cert3-1280-variable-amount-cell.png`.
- **Severity reasoning:** display-only, the value is never altered, and the trigger amounts are ≥ ₹1 crore on mobile and ≥ ₹10 crore on desktop. Hence P3.

## 4. What passed (verified)

1. **axe WCAG 2.2 A/AA, including target-size and colour contrast:** 0 violations other than CERT-UX-1 on all 11 tabs and all 9 open dialogs, in light and dark themes, on 5 projects. See `UX-AXE-01`/`UX-AXE-02` (cert-ux.spec.mjs:119/136) and `ux-axe-tabs-{light,dark}-*.txt` and `ux-axe-dialogs-*.txt`.
2. **Responsive layout:** no horizontal page scroll and no clipped `₹` text on any of the 11 tabs at 320, 375, 390, 768, 1024, 1280 and 1600 px. This holds for normal data and for maximum amounts with long names. Mobile projects cover 320, 375 and 390 px. See `UX-RWD-02` (:251), `ux-layout-normal-*.txt` and `ux-layout-big-*.txt`. Long names are truncated with an ellipsis in card titles and the Due Soon list (counted as `ellipsisNames` in the evidence). This is by design: the full name is in the card's Source field. Wide tables scroll inside their own region (DataTables `scrollX`), not the page. Dashboard screenshots at 320, 390, 768 and 1600 px with ₹99,99,99,999.99 values: `screens/ux-big-dashboard-*.png`.
3. **Mobile tab strip (320 px):** all 11 sections are named buttons. The strip scrolls horizontally while the page does not. Targets are at least 24 px high. See `UX-NAV-01` (:409) and `screens/ux-320-dashboard-light.png`.
4. **Form labels:** every input, select and textarea in all 9 dialogs has a `<label for>` or `aria-label` (`UX-FORM-01`, :434).
5. **Chart text alternative:** the Insights SVG is `role="img"` with an accessible name listing every plotted value. The hand-computed March value (expenses ₹16,440.25 = 12,000 + 3,640.25 + 800) is present. There is a text legend and a "Monthly figures" data table. Budget and goal bars are `role=progressbar` with `aria-valuenow`. See `UX-CHART-01` (:517).
6. **Semantic colours:** status pills and budget/goal chips resolve to the design tokens in both themes:
   - success: #15803D light / #4ADE80 dark
   - warning: #A16207 / #FACC15
   - alert: #C2410C / #FB923C
   - info: #2563EB / #60A5FA

   Mapping: Paid/Saved = success, Pending = warning, Delayed = alert, Partially Paid/Staged = info. See `UX-COL-01` (:539). Below line 150, styles.css uses tokens for all semantic colours. The only raw colours are translucent whites on the blue hero card and `#000` in masks.
7. **Reduced motion:** with `prefers-reduced-motion: reduce`, transitions and animations on dialogs, toast, sync bar and tabs are ≤ 1 ms. Without the preference they exist (≥ 100 ms). See `UX-MOT-01` (:503).
8. **Keyboard basics:** Enter opens every dialog, Escape closes every dialog, and Confirm defaults focus to "No" (`UX-KB-01`). The focus indicator is visible inside dialogs (`UX-KB-02`).
9. **Screens of every open dialog (mobile) and dark-mode dashboard:** `screens/ux-dialog-*-mobile-chromium.png`, `screens/ux-dashboard-dark-*.png` and `screens/ux-insights-{light,dark}-viewport.png`, all invented data. Visual review found no overlap or clipping. A success toast can sit over a dialog title for up to 3.5 s. This is cosmetic and was not filed.

## 5. NOT VERIFIED

- Real Google OAuth and Drive behaviour. Only the fake Drive was used.
- Real screen readers (VoiceOver, TalkBack, NVDA). Announcements are inferred from the DOM and ARIA, not heard.
- Physical devices, OS zoom/text-size 200% (1.4.4), and Windows High Contrast / forced colours. These were not run.
- Contrast of chart bars and of focus indicators against adjacent colours (1.4.11 non-text). axe only checks text contrast.
- Desktop focus behaviour on mobile projects. The keyboard tests are skipped on touch profiles.
- The splash screen and the session-expired, remote-change and month-not-found bars were not scanned in this audit. The existing a11y spec covers the splash screen.
- WebKit measurement note: under load, WebKit sometimes reports a stale computed focus style until the next paint. UX-KB-02 forces a paint with an element screenshot before re-measuring. A screenshot taken during diagnosis confirmed that the ring is drawn.

## 6. Test runs

**Final run (all 5 projects):**

```
BROWSERS=all CERT_UX_EVIDENCE=1 PORT=5601 npx playwright test tests/e2e/cert-ux.spec.mjs --workers=4 --output=/tmp/pw-ux
→ 109 passed, 16 skipped, 0 failed (0 flaky)
```

- The 109 passes include **37 expected failures** (`test.fail`): CERT-UX-1, 2, 7, 8 and 9 on 5 projects each, and CERT-UX-3, 4, 5 and 6 on the 3 desktop projects.
- The other 72 are genuine passes.
- The 16 skips are keyboard and desktop-table tests on touch projects, plus the evidence-only screenshot test.
- `ux-final-run.txt` holds the per-project assertion message for every expected failure, showing that each one fails for the reason it claims.

**After the run, only the screenshot-capture filter was changed.** It was re-checked on the Chromium projects: 40 passed, 10 skipped, 0 failed.

**Spec size:** 25 test cases (125 test × project combinations).

**Stability:** earlier runs under heavy machine load had Firefox time-outs, and UX-KB-02 had a WebKit stale-style artefact. Both were fixed in the test (longer timeouts, Insights settle-wait, paint-forcing re-measure) and passed `--repeat-each=4` on WebKit. No app code was changed.
