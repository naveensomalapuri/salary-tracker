# Adversarial verification of the UI/UX & Accessibility Council (CERT-UX)

Verifier: independent adversarial verifier. Port 5651. Commit e2a2bd5, branch audit/certification-2026-12-29.
Files under review: `tests/e2e/cert-ux.spec.mjs`, `docs/certification/UI_ACCESSIBILITY_AUDIT.md`, `docs/certification/evidence/ux-*`.
I edited nothing except this file. I did not set `CERT_UX_EVIDENCE=1`, so the council's evidence files and screenshots were not overwritten.

## 1. Re-run of the council's spec

Command:
`BROWSERS=all PORT=5651 RESULTS_JSON=/tmp/pw-verify-UX-results.json npx playwright test tests/e2e/cert-ux.spec.mjs --workers=4 --output=/tmp/pw-verify-UX`
(raw output: /tmp/ux-verify-run.txt; expected-failure messages: /tmp/ux-verify-xfail.txt)

```
  21 skipped
  104 passed (5.9m)
JSON: expected=passed/passed 67, expected=failed/failed 37 (test.fail), skipped 21, unexpected 0, flaky 0
```

The council claimed 109 passed / 16 skipped (72 real passes + 37 expected failures). The numbers differ:
- The 37 expected failures (CERT-UX-1..9) match exactly, and there were 0 unexpected failures.
- The 5-test gap (67 vs 72 real passes) is UX-SHOT-01. It is skipped unless `CERT_UX_EVIDENCE=1`, and even then it runs only on Chromium projects (spec line 560). The current spec with WRITE=1 would therefore give 106 passed / 19 skipped, not 109 / 16. The council says it changed "the screenshot-capture filter" after the final run, so the headline 109/16 comes from an earlier version of the spec. This is minor and does not affect any finding, but **the counts do not match the claim**.

Each expected failure fails for the reason the council states on every project (checked in the JSON error messages, /tmp/ux-verify-xfail.txt). None fails because of a timeout or a selector problem.

## 2. Findings: verdicts

| ID | Verdict | Severity | Notes |
|---|---|---|---|
| CERT-UX-4 | confirmed | P2 | Re-run on chromium, firefox and webkit: 6 dialogs list "focus on <opener>". Code: script.js:3670 `openModal` only clears inert and adds `.open`. Only `showConfirmModal` (script.js:2458) focuses No. Their UX-KB-00 evidence shows Settings needs 17 Tabs before focus enters the dialog, and Add Entry needs more than 25. |
| CERT-UX-5 | confirmed | P2 | Fails on all 3 desktop engines. Firefox did not escape on Settings Shift+Tab, but other dialogs did. No Tab handler exists; the only document keydown handler is the Escape one (script.js:3717). My scratch GAP-3 adds to this: with Add Entry open, Tab reaches the background `sectionFilter` input on chromium and webkit, so a keyboard user can edit the page hidden behind the dialog. "Tab from last control -> BODY" partly reflects the end of the document, but the Shift+Tab escapes are clear evidence. |
| CERT-UX-6 | confirmed | P3 | All 7 dialogs on 3 engines. On Firefox there is a worse variant: after Escape on Add Entry, focus stays on `#add-source`, inside the now-inert, closed dialog. `closeModal` (script.js:3671) never restores focus. |
| CERT-UX-7 | confirmed | P3 | 9 of 9 dialogs unnamed on 5 projects. index.html:170/254 already has `addRowTitle` and `confirmModalTitle` ids, but no `aria-labelledby` is set (script.js:3700). |
| CERT-UX-8 | confirmed | P3 | `switchTab` only toggles `.active` (script.js:1507). There is no aria-current, aria-selected or aria-pressed anywhere for the tabs (grep). |
| CERT-UX-9 | confirmed (wording overstated) | P3 | aria-invalid, required and aria-describedby are missing, and there is no persistent error text. All confirmed. However, `#toast` is `role="status" aria-live="polite"` (index.html:264), so the message **is** announced politely by screen readers. The real defects are the missing field-level state and the disappearing text (3.5 s, script.js:3682). "Not announced reliably" overstates it. |
| CERT-UX-1 | confirmed | P3 | script.js:3153: `aria-label="Re-read earlier months from Drive"` on a button whose visible text is "Refresh". Fails on 5 of 5 projects. |
| CERT-UX-2 | confirmed | P3 | At 390 px, ₹1,20,00,000.00 and ₹99,99,99,999.99 are clipped on 4 projects; only the 10-crore value is clipped on mobile-chromium. Matches the claim. This is display only: the `onfocus` in `moneyInput` (script.js:1482) shows the raw value. |
| CERT-UX-3 | confirmed (scope understated) | P3 | The screenshot shows "₹99,99,99,999.9", so the last digit is cut. Their own `ux-layout-big-desktop-*.txt` records too-narrow money inputs on **all 8 entry tabs at 768, 1024, 1280 and 1600 px** (40 lines per desktop project), not only the Variable table at 1280. The 10-crore case is unrealistic for this app, so it stays P3. |

No finding was refuted. No severity was inflated. None of the findings is intended or documented behaviour.

## 3. Spot-check of "verified" claims

1. **UX-AXE-01/02** (spec:119/136): genuine. axe runs on each tab and each open dialog, in both themes, with target-size enabled. The `notKnown` filter excludes only `label-content-name-mismatch` on `.trend-refresh`. Sound.
2. **UX-RWD-02** (spec:251): **weaker than claimed**. `bad` checks only page overflow and clipped *text nodes*. The `inputs` (too-narrow money fields) are logged but never asserted. The test passes even though its own evidence lists clipped ₹ values in input fields at 390–1600 px (for example `390px Fixed Exp ... amountInputsTooNarrow=[{"value":"₹99,99,99,999.99","width":138,"needs":153}...]` in ux-layout-big-desktop-chromium.txt). So "no clipped ₹ text on any tab" holds only for text nodes, not for editable fields. CERT-UX-2/3 cover the fields, but CERT-UX-3 under-reports the scope.
3. **UX-CHART-01** (spec:517): genuine, and the expected values are independent: March expenses 12,000 + 3,640.25 + 800 = 16,440.25 is hand-computed in a comment and checked against the accessible name and the table.
4. **UX-COL-01** (spec:539): **partly weak**. The status-pill part builds synthetic `<span class="row-card-status status-x">` elements, so it tests the CSS class-to-token mapping, not that the app puts those classes on real rows. The hand-written token values are independent. The budget and goal chip checks use real rendered elements.
5. **UX-MOT-01** (spec:503): genuine. It measures computed transition and animation durations with and without the reduced-motion preference.
6. **UX-KB-01** (spec:330): genuine. It also checks that `inert` is re-applied and that the row survives Escape on the confirm dialog.
7. **UX-KB-02** (spec:468): **weaker than claimed**. It covers at most 12 Tabs per dialog, stops as soon as focus leaves the dialog (which happens early, because of CERT-UX-5), and never checks the first control it focused programmatically. The WebKit check depends on a screenshot-repaint workaround. "Every dialog control" is overstated.
8. **UX-FORM-01** (spec:434): genuine for `<label>` and `aria-label`. It would wrongly report an `aria-labelledby` field as missing, but it can never wrongly pass one.
9. Diagnostics **UX-KB-00** and **UX-RWD-01** have no assertions. They only generate evidence, which is acceptable because they are labelled as diagnostics.

## 4. Gaps checked by the verifier (scratch spec /tmp/uxv/gaps.spec.mjs, output /tmp/ux-verify-gaps.txt)

Run: `npx playwright test -c /tmp/uxv/playwright.config.mjs` on port 5651 (desktop-chromium, mobile-chromium, desktop-webkit). Result: 9 passed, 2 failed (GAP-3, as expected), 1 skipped.
- GAP-1: axe with the session-expired bar, the remote-change bar and the unsaved-changes bar all visible, in light and dark: **0 violations** on 3 projects. This closes one of the council's NOT VERIFIED items, apart from the splash screen.
- GAP-2: WCAG 1.4.12 text spacing (line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em) with normal amounts: no clipped money inputs (for example desktop-chromium `{"v":"₹3,640.25","w":109,"need":109}`). Passed.
- GAP-3: with Add Entry opened from the keyboard, Tab reaches the background input `sectionFilter` on desktop-chromium and desktop-webkit (`background input focused while dialog open: sectionFilter`). This is the same root cause as CERT-UX-5, and shows that background editing is possible.

Still NOT VERIFIED: real screen readers, real Google OAuth/Drive (fake Drive only), physical devices, forced-colours, and focus behaviour on touch projects.
