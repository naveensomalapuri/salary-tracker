# UI/UX Transformation — White & Blue Fintech: Report

Branch: `design/white-blue-fintech` (from `main` @ 3e60681). Not pushed, merged or deployed.
All testing used synthetic data in an in-memory fake Google Drive. No real financial data
was read or modified.

## 1. What changed
- **Design system:** `styles.css` was rewritten around tokens (colour, semantic colour,
  typography, spacing, radius, shadow, motion, control height), with a light (white/blue)
  and a navy dark theme. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- **Every existing screen restyled:**
  - **Sign-in, header and tabs:** sign-in screen; header (single row at ≥1024px); underline tabs.
  - **Month and file:** month title; file-status pill; month picker.
  - **Dashboard:**
    - blue Net Balance hero card, which includes the Spent + Saved bar
    - colour-coded KPI cards with icons
    - Due Soon attention list
    - breakdown table with Paid/Pending/Delayed headers
    - category bars, loans, month comparison, lending, next month
    - Export Excel button
    - two-column layout on wide screens
  - **Data entry:**
    - tables (DataTables re-skinned)
    - status selects shown as tinted pills
    - mobile row cards
    - add-entry form with validation state
  - **Settings and dialogs:** settings (info box with numbered steps); Master JSON editor;
    confirm dialog (red Yes for destructive actions).
  - **Feedback:** floating sync bar with an "Unsaved changes" label; toasts (coloured edge
    + icon + text); load/create empty state; spinner.
  - **Modals:** bottom sheet on phones, centred dialog from 768px.
- **Inline styles removed:**
  - `index.html`: 15 → 0.
  - `script.js`: 83 → 6. The 6 left are 4 data-driven bar widths, 1 unused `style`
    parameter in `moneyInput`, and the comparison change colour. That last one is pinned by
    unit tests F-13 and uses tokens.
- **No new financial functionality.**

### Behavioural code touched (presentation / accessibility only)
| Change | Why |
|---|---|
| `renderDashboard`, `loansHtml`, `comparisonHtml`, `miniStat`, `noFileCardHtml`, `renderSheetTable`, `renderSheetCards`, `renderCardField`, add-row form: markup uses classes | Design system |
| `showConfirmModal(title, body, tone)` — optional `'danger'` makes Yes red. Used for delete, also-delete-from-master, discard, switch-month-with-unsaved, overwrite-on-Drive | Red = destructive (spec) |
| `updateCell`: after a valid status edit, the table's status select gets `status-<slug>` | Pill colour follows the new value. Before, the inline colour went stale |
| Negative Net Balance shows a "Below zero" badge | Hero value is white on blue, so colour can't carry the sign |
| `withId` / `withName`: every form control gets an accessible name (`<label for>` or `aria-label`); delete buttons get "Delete row N" | WCAG 1.3.1 / 4.1.2 (pre-existing failures) |
| Closed dialogs are `visibility:hidden` | Pre-existing: hidden dialogs were reachable by Tab and screen readers |
| Toast `role="status" aria-live="polite"`; settings labels `for=` | Announce messages; label fields |

No change to computeTotals, money parsing/rounding, Drive I/O, load/save/concurrency guards,
month switching, carry-over, validation rules or Excel export.

## 2. Modified files
| File | Change |
|---|---|
| `styles.css` | Rewritten: token system, light/dark themes, all components, responsive rules |
| `script.js` | Markup/class refactor and the accessibility helpers above (+120/−170 approx.) |
| `index.html` | Inline styles → classes; sync-bar label; toast live region; label `for`; cache-buster `?v=20261227a` |
| `package.json`, `package-lock.json` | `axe-core` dev dependency (test only, not shipped) |
| `tests/e2e/visual.spec.mjs` (new) | 18 screens × 4 widths; asserts no page-level horizontal overflow, no clipped money values, no console errors |
| `tests/e2e/a11y.spec.mjs` (new) | axe-core WCAG 2.1 A/AA scan, 8 screens × light/dark × desktop/mobile |
| `tests/unit/logic.test.mjs` | UI-01: the negative-balance text cue |
| `docs/design/*` | This report, the design system doc, before/after screenshots |

## 3. Screenshots
`docs/design/screenshots/{before,after}/{phone-390,tablet-820,laptop-1280,desktop-1600}/`:
69 before + 69 after. Captured by `tests/e2e/visual.spec.mjs` with the same synthetic data
and a fixed clock. Re-generate with:

```
VISUAL_DIR=docs/design/screenshots/after npx playwright test visual --project=desktop-chromium
```

Defects found by reviewing the screenshots and fixed:
- Legacy colour aliases resolved to dark-theme values in light mode, giving bright
  yellow/green text with low contrast.
- The phone breakdown table overflowed and the Delayed column was cut off.
- The Due Soon panel touched the KPI grid.
- A blank DataTables ghost header row appeared, and the current page number was invisible
  because the library CSS loads after ours.
- Destructive confirms used a blue Yes.

## 4. Regression results (executed 2026-12-27, Chromium only)
| Suite | Result |
|---|---|
| `npm run lint` (inline handlers resolve, SRI pinned) | pass (24 handlers) |
| `npm run test:unit` (financial formulas, paisa-exact property tests vs independent BigInt model, guards) | **65 / 65 pass** |
| `npx playwright test` — 78 functional journeys/regressions (desktop + Pixel 7 profiles): auth, load/create, month switching, add/edit/delete, Save/Discard, carry-over, races, Excel export values, master JSON | **78 / 78 pass** |
| Visual spec (4 widths) | **4 / 4 pass** — no page overflow, no clipped amounts, no console errors |
| Accessibility spec (axe, desktop + mobile) | **2 / 2 pass** — 0 violations of any impact |
| Mutation check (`tests/support/mutate.py`, 26 guard mutants, isolated run) | **26 / 26 caught** |

Financial reconciliation is unchanged. Dashboard values in the E2E journeys (for example
₹85,000.50, ₹29,200.55, ₹45,799.95, ₹56,299.95) and the Excel cell values still match the
hand-calculated expectations.

## 5. Accessibility findings
- **Contrast:** computed for every text-token / background pair.
  - Light: all ≥ 4.5:1 after fixes. Red text uses #B91C1C (#DC2626 was 4.41–4.44:1 on
    tints); grey on tints uses `--text2`; white text on the hero ≥ 4.6:1.
  - Dark: all ≥ 5.4:1.
  - Brand yellow/orange/green are used only as fills/indicators, never for text.
- **axe-core:** first run found critical *label* / *select-name* violations (pre-existing:
  table and form controls had no accessible name) and one serious contrast issue (dark-theme
  primary hover #3B82F6, introduced in the redesign). All fixed; re-scan is clean.
- **Keyboard and assistive tech:**
  - visible `:focus-visible` ring on all controls
  - closed dialogs hidden from Tab and screen readers
  - toasts announced (`role=status`)
  - 44px minimum touch targets
- **Never colour alone:** status words, column headers, due-date text, ↑/↓ icons, "−" sign,
  "Below zero" badge, "Within/Above the 40% guideline".
- **Reduced motion:** all animations, transitions and delays collapse to ~0.
- **Not verified:**
  - real screen-reader use (VoiceOver/TalkBack)
  - Firefox and Safari/WebKit rendering
  - 200% text zoom (at very large zoom the desktop Add Entry button may overlap the
    section heading)

## 6. Independent QA assessment
A separate reviewer audited the diff without being given these conclusions.

**Result:** no change to calculations, persistence, month switching, Save/Discard,
carry-over, validation, export or master JSON tools. The reviewer re-checked function
hoisting, regex injection points, the confirm-button reset, z-index stacking and theme
variable resolution.

**Findings and outcome:**
- **Test infrastructure (high):** `mutate.py` and a concurrent `npx playwright test` share
  port 4173 (`reuseExistingServer`). Concurrent runs can test each other's `script.js`.
  - My first mutation run (26/26 caught) overlapped with the reviewer's runs, so it is
    **discarded as invalid**.
  - The check was re-run in isolation: **26 / 26 mutants caught** (no other Playwright run active; port 4173 checked free beforehand).
  - Recommendation: give each run its own `PORT` (not fixed here; test infrastructure is out
    of the redesign's scope).
- **Medium:** negative Net Balance lost its red colour on the blue hero → fixed with the
  "Below zero" badge, covered by unit test UI-01.
- **Low:** a read-only card field had a `<label for>` pointing to no control → fixed.
- **Low:** card field ids could repeat if two rows share an `_id` → ids are now unique per
  render.
- **Nit:** stray whitespace → fixed.

**Assessment:** no known critical or high regressions in the redesign.

**Remaining limits:**
- Chromium only (desktop + Pixel 7 emulation).
- No real Google account or Drive was used.
- No real-device or screen-reader testing.

**Recommendation:** before merging, do a short manual pass on a real phone with a *test*
Drive folder: sign in, load a month, edit, save, discard, export.
