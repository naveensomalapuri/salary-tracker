# Salary Tracker V2 — UI refresh

Scope: `styles.css` and `index.html` only. `script.js` and the tests are unchanged.
Before: `docs/design/screenshots/v2-before/` (the Insights captures `02b-insights` did not
exist yet, so that before state is described below). After: `docs/design/screenshots/v2-after/`
(`laptop-1280/` and `phone-390/`, produced by `tests/e2e/visual.spec.mjs`).

## Principles
1. **Numbers first.** The month's position (Net Balance and KPIs) is the first thing on the
   dashboard. Amounts never wrap or clip; they use tabular figures.
2. **About 70 % white and 30 % blue.** White and off-white surfaces, with blue only for
   navigation, primary actions, the hero card and selection. Semantic colours are kept for meaning.
3. **Never colour alone.** Every status keeps its word (Paid, Over budget, Due in 1 day), and
   pills now also carry a dot or icon.
4. **Quiet chrome.** Icon buttons are borderless until hovered, shadows are lighter, and
   radii are consistent: 12px for controls, 16px for cards and 22px for dialogs.
5. **Build on the token system.** No external fonts, CDNs or dependencies. The dark theme is
   the same component CSS with different tokens.

## Token changes (styles.css §1)
| Token | Before | After | Why |
|---|---|---|---|
| `--radius-md` / `--radius-lg` / `--radius-xl` | 10 / 18 / 24px | 12 / 16 / 22px | Tighter, more consistent rounding |
| `--fs-kpi` | — | 24px | KPI values one step above `--fs-xl` |
| `--control-h-sm` | — (38px hard-coded) | 36px | Secondary controls (`.btn-sm`, `.seg-btn`). Still ≥ 24px (WCAG 2.5.8) |
| `--tab-h` | — | 44px | Tab pill height |
| `--focus-w` | — | 2px | Focus outline width |
| `--header-bg` | `color-mix(surface 94%)` | per theme: `rgba(255,255,255,.92)` light, `rgba(17,27,46,.92)` dark | Translucent app bar |
| `--tab-hover` | — | `#EFF6FF` light, `#17233A` dark | Tab hover fill |
| `--chart-income/-expense/-saved` | used text tokens | light `#16A34A`/`#DC2626`/`#2563EB`, dark `#4ADE80`/`#F87171`/`#60A5FA` | Brand fills for chart marks, all ≥ 3:1 |
| `--shadow-xs/-card/-primary` | | lighter alpha | Less heavy elevation |

## Component by component
| Component | Before | After | Screens |
|---|---|---|---|
| **App bar** | 40px bordered icon buttons (38px on phone, below the 44px target). Theme switch was a 52×30 track | 44px borderless icon buttons that turn blue on hover. The theme switch is now a 44px icon button showing a sun (light) or moon (dark), with the same markup and `aria-label` | `*/02-dashboard.png`, `*/15-dashboard-dark.png` |
| **Tab navigation** | Underline tabs. On a 390px phone the strip cut off mid-word ("Fixed Exp") with no clear sign it scrolled | Pill bar: the active tab is a solid blue pill and the others turn soft blue on hover. Every pill is 44px. On < 1024px the strip runs edge to edge, uses `scroll-snap-type:x proximity`, and fades at both edges with `mask-image`, so the partly faded next pill shows it scrolls. From 1024px all ten tabs fit with no fade. The order and the single `.tab-btn` set are unchanged | `phone-390/02-dashboard.png`, `11-unsaved-syncbar.png` |
| **Dashboard hierarchy** | Due Soon list first, KPIs second | KPI grid with the hero first, then Due Soon, then the detail columns. This is done in CSS (`.content:has(> .dashboard-grid)` flex column, with `order`). KPI values go from 22px to 24px, card padding is 20px on tablet and up, the hero has 24px padding and two soft light blooms, and spacing between blocks is tighter | `*/02-dashboard.png` vs `v2-before/*/02-dashboard.png` |
| **Due Soon** | | Same panel with an orange edge and no trailing gap | `*/02-dashboard.png` |
| **Tables** (`.bd-table`, `.cmp-table`, DataTables) | | Unchanged structure. Restore-preview and trend tables get a bordered wrapper. Trend table: income is green and expenses red (expenses were previously unstyled) | `*/05-variable.png`, `*/04-fixed.png` |
| **Mobile row cards** | Text status pill | Status pill now has a leading dot as well as the word | `phone-390/04-fixed.png`, `08-card-expanded.png` |
| **Buttons** | 10px radius, 38px `.btn-sm` | 12px radius, 18px icons, 36px `.btn-sm` with an 8px radius. Buttons in session and remote bars are 44px | all |
| **Segmented control** (`.seg`) | Two separate pills. Refresh could stretch, its height did not match, and `.seg-btn:focus-visible` used `box-shadow:var(--focus-ring)` (a colour, not a shadow), so **seg buttons had no visible focus** | The two range buttons join into one segmented control, with the active one in solid blue. Refresh is `flex:0 0 auto; width:auto` and right-aligned at the same 36px height. Focus is a real 2px outline | `*/02b-insights.png` |
| **Insights list** | 20px bare icon, uneven gap before Monthly trend | 32px tinted icon tile matching the tone (good, warn, bad, info), a coloured 4px edge, and tighter spacing | `*/02b-insights.png` |
| **Trend chart** | Phone month labels rendered at about 6px | Phone labels about 9–10px (18 SVG units). Chart marks use the chart tokens. The "Monthly figures" disclosure is a 44px row | `phone-390/02b-insights.png` |
| **Budget rows / goal cards** | | 16px padding and a 1px border. State chips get a tinted border. Fills use the text-strength shade so the bar is ≥ 3:1 against its track. The goal amount never splits a number, and goal cards are at least 300px so facts don't wrap | `*/02b-insights.png` |
| **Remote bar** | Shared the yellow warning style | Blue information style (`--info-bg`, blue edge and icon). It is news, not a warning. The session-expired bar stays yellow | — |
| **Restore preview** | | Warning box has an orange edge and border. Change words (`+N new`, `−N removed`, `N changed`) are coloured and keep their text | — |
| **Settings** | Flat stack of buttons and fields | Two labelled groups: "Master template & backups" and "Google Drive connection" (`<section>` + `<h3>`, markup only) | `*/13-settings.png` |
| **Modals, toast, sync bar, splash, month picker** | | Pick up the new radii, buttons and shadows. No structural change | `09`, `12`, `14`, `18`, `01` |

## Markup changes (index.html)
- The settings modal is wrapped in two `section.settings-group` blocks, each with an `h3.settings-group-title`.
  No id, handler, class or button text was changed or removed.
- The stylesheet cache-buster changed from `?v=20261227c` to `?v=20261228d`.

## Accessibility
- **Targets:** header buttons, tabs, primary buttons, inputs, month chips and the trend disclosure
  are at least 44px. `.btn-sm` and `.seg-btn` are 36px, which meets the 24px minimum.
- **Focus:** a 2px `--focus-ring` outline everywhere. Tab pills draw it inset, with a 4px surface-coloured
  inner ring, so it stays visible on the blue active pill. The seg-button focus bug is fixed.
  `KB-01` passes.
- **Motion:** the existing `prefers-reduced-motion` rule is kept. The tab strip adds no animation.
- **Colour plus text:** status pills have a dot and a word, state chips have an icon and a word, and chart
  series have a legend and an accessible `aria-label` summary.
- **Reading order:** the dashboard puts KPIs above Due Soon visually, while the DOM order stays
  Due Soon then KPIs. Neither block contains focusable controls, so keyboard order is unaffected.
  Screen readers still hear Due Soon first. See the script.js recommendation below to make the DOM match.
- axe-core WCAG 2.1 AA scan (`a11y.spec.mjs`, light and dark, desktop and mobile) passes with no serious or critical findings.

### Contrast (WCAG relative luminance, computed)
Text (needs ≥ 4.5:1):

| Pair | Ratio |
|---|---|
| Text `#0F172A` on `#FFFFFF` | 17.85 |
| Secondary text `#334155` on `#FFFFFF` (inactive tabs) | 10.35 |
| Muted `#64748B` on `#FFFFFF` / on `#F8FAFC` | 4.76 / 4.55 |
| Primary `#2563EB` on `#FFFFFF` / on `#EFF6FF` | 5.17 / 4.75 |
| White on `#2563EB` (active tab, primary button) / on `#1D4ED8` | 5.17 / 6.70 |
| Success `#15803D` on white / on `#F0FDF4` | 5.02 / 4.79 |
| Danger `#B91C1C` on white / on `#FEF2F2` | 6.47 / 5.91 |
| Warning (dark yellow) `#A16207` on white / on `#FEFCE8` | 4.92 / 4.76 |
| Alert `#C2410C` on white / on `#FFF7ED` | 5.18 / 4.88 |
| Hero label (white at 94 %) on `#2563EB` | 4.77 |
| `.hero-tag.neg` `#DC2626` on white | 4.83 |
| Dark: text `#F1F5F9` / muted `#94A3B8` on `#111B2E` | 15.71 / 6.71 |
| Dark: primary `#60A5FA`, success `#4ADE80`, danger `#F87171`, warning `#FACC15`, alert `#FB923C` on `#111B2E` | 6.77, 9.88, 6.22, 11.24, 7.61 |

Graphics (needs ≥ 3:1):

| Pair | Ratio |
|---|---|
| Focus ring `#2563EB` on white / `#F8FAFC`; dark `#93C5FD` on `#111B2E` | 5.17 / 4.94; 9.55 |
| Chart income `#16A34A`, expense `#DC2626`, saved `#2563EB` on white | 3.30, 4.83, 5.17 |
| Dark chart `#4ADE80`, `#F87171`, `#60A5FA` on `#111B2E` | 9.88, 6.22, 6.77 |
| Progress fills on track `#E2E8F0`: within `#15803D`, near `#A16207`, over `#B91C1C` | 4.07, 3.99, 5.25 |
| Dark progress fills on `#22304A`: `#4ADE80`, `#FACC15`, `#F87171` | 7.58, 8.63, 4.78 |

**Known limitation:** input and segmented-control borders (`--border-strong` `#CBD5E1`) are 1.48:1
on white. This is unchanged from V1. The controls are identified by their visible labels and text,
and the selected segment is solid blue (5.17:1), but a strict reading of WCAG 1.4.11 would want
a darker border. Treat this as a follow-up design decision, not something already fixed.

## Needs a script.js change (not made here)
1. **Keep the active tab in view when switching tabs from code.** CSS cannot scroll a strip.
   In `switchTab`, after toggling `.active`, add
   `document.querySelector('.tab-btn.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });`.
   Until then, a tab tapped while half-visible stays half-visible. `phone-390/17-no-file.png`
   shows the "Fixed Exp" pill under the fade.
2. **Match DOM order to visual order on the dashboard.** In `renderDashboard`, emit `kpis`
   before `dueAlertsHtml()`. After that, the CSS `order` rules (`styles.css` §7) are harmless and can be removed.
3. Optional: the trend chart's `bw = Math.min(16, …)` keeps bars thin when there are only 2–3 months.
   A larger cap such as 28 would read better.

## Verification
- `npm run lint`: ok.
- `npm run test:unit`: 206 pass, 0 fail, 10 todo. The todos are pre-existing tracked formula defects in script.js, unchanged.
- `PORT=4700 npx playwright test --project=desktop-chromium --project=mobile-chromium`: **203 passed, 7 skipped, 0 failed**.
  The baseline before the change was the same: 203 passed, 7 skipped.
- Visual spec at laptop-1280 and phone-390: passed. This spec asserts no page-level horizontal overflow and no clipped money values.
