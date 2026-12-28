# Salary Tracker — White & Blue Design System

All tokens live in section 1 of `styles.css`. Component rules use tokens, not raw values.
The light theme is the default (`body.day`; the class name is legacy and kept for JS
compatibility). Without `.day`, the navy dark theme applies.

## 1. Colour

### Brand / surface (light)
| Token | Value | Use |
|---|---|---|
| `--surface` | `#FFFFFF` | Cards, header, dialogs (main) |
| `--bg` / `--surface2` | `#F8FAFC` | Page background, table headers |
| `--surface-blue` | `#EFF6FF` | Soft blue surfaces, hover, selected rows |
| `--surface-blue-strong` | `#DBEAFE` | Light blue fills, theme switch track |
| `--primary` / `--primary-solid` | `#2563EB` | Navigation, primary actions, selected controls |
| `--primary-hover` / `--primary-solid-hover` | `#1D4ED8` | Hover / pressed |
| `--text` | `#0F172A` | Navy primary text |
| `--muted` | `#64748B` | Secondary text |
| `--border` | `#E2E8F0` | Borders, dividers |

The dark theme redefines the same tokens on a navy scale (`#0B1220` background, `#111B2E`
surface, `#60A5FA` blue for text/icons, `#2563EB` for fills).

### Semantic
Each meaning has three tokens: **text** (≥ 4.5:1 on white and on the tinted surfaces),
**fill** (the brand value, used for bars, dots and edges), and **bg** (tint behind badges).

| Meaning | Text (light) | Fill | Bg | Used for |
|---|---|---|---|---|
| Success `--success` | `#15803D` | `#16A34A` | `#F0FDF4` | Income, savings, Paid/Saved, positive balance, positive change |
| Danger `--danger` | `#B91C1C` | `#DC2626` | `#FEF2F2` | Expenses, negative balance, overdue, destructive actions, errors |
| Warning `--warning` | `#A16207` | `#EAB308` | `#FEFCE8` | Pending, due soon, unsaved-changes dot |
| Alert `--alert` | `#C2410C` | `#F97316` | `#FFF7ED` | Delayed, attention-required (Due Soon edge), EMI above guideline |
| Special `--special` | `#7C3AED` | `#7C3AED` | `#F5F3FF` | Reserved for special groupings (no current screen needs it) |
| Info `--info` | `#2563EB` | `#2563EB` | `#EFF6FF` | Neutral financial info: staged, partially paid, borrowed, computed balance |
| Neutral `--neutral` | `#64748B` | — | `#F1F5F9` | Migrated, inactive, "No change" |

The brand fills `#16A34A`, `#EAB308` and `#F97316` measure 3.3, 1.9 and 2.8:1 on white.
That is too low for text, so text uses the darker step of the same hue. Red text uses
`#B91C1C` because `#DC2626` is 4.41–4.44:1 on the blue/red tints.

**Never colour alone.** Every coloured value has a text label ("Paid", "Due in 1 day",
"Overdue by 3 days", column headers Paid/Pending/Delayed, "Within/Above the 40% guideline").
Negative money carries a "−" sign, and direction changes carry ↑/↓ icons.

### Legacy aliases
Markup generated in `script.js` still references `--accent`, `--accent2`, `--accent3`,
`--accent4`, `--paid`, `--pending` and `--delayed`. These are aliases of the semantic tokens.
They are declared on both `:root` and `body.day`, because a custom property that references
another is resolved where it is declared.

## 2. Typography
System font stack (no web-font request, so no new CSP/SRI surface). Mono stack for aligned
money columns. Tabular figures on all amounts.

`--fs-2xs` 11px · `--fs-xs` 12 · `--fs-sm` 13 · `--fs-md` 14 · `--fs-base` 15 · `--fs-lg` 17 ·
`--fs-xl` 22 · `--fs-2xl` 28 · `--fs-3xl` 36 (hero). Weights 400/500/600/700/800.

## 3. Spacing, radius, elevation, motion
- **Spacing:** 4px base, `--sp-1` (4px) … `--sp-10` (40px).
- **Radius:** `--radius-xs` 6 · `sm` 8 · `md` 12 (controls) · `radius` 14 · `lg` 16 (cards) · `xl` 22 (dialogs) · `pill`.
- **Shadows:** `--shadow-xs` (resting cards) · `--shadow-card` (hover / open) · `--shadow-pop` (dialogs, sync bar, toast) · `--shadow-primary` (primary buttons).
- **Motion:** `--dur-fast` .15s, `--dur` .22s, `--dur-slow` .35s, `--ease`. With `prefers-reduced-motion: reduce`, every animation, transition and delay collapses to ~0.
- **Touch targets:** `--control-h` 44px for buttons, header icon buttons, tabs (`--tab-h`), inputs and month chips; `--control-h-sm` 36px for secondary controls (`.btn-sm`, `.seg-btn`).

V2 refresh changes (tokens, components, contrast table): see `V2_REDESIGN.md`.

## 4. Components
| Component | Classes | Notes |
|---|---|---|
| Buttons | `.btn` + `.btn-primary` / `.btn-secondary` / `.btn-export` / `.btn-danger`, `.btn-sm`, `.btn-block`, `.btn-row` | Danger is used for Yes on delete / discard / overwrite confirms |
| Icon buttons | `.icon-btn`, `.theme-toggle` | 44px, borderless, blue on hover; theme toggle shows sun/moon |
| Tabs | `.tab-btn(.active)` | 44px pills, active = solid blue; < 1024px a snap-scrolling strip with edge fades |
| KPI cards | `.stat-card` + `.balance` (hero) / `.income` / `.expenses` / `.savings` / `.pending` / `.projected`; `.stat-head`, `.stat-ico`, `.stat-label`, `.stat-value`, `.stat-sub` | Hero = Net Balance, including the "Spent + Saved vs Income" bar |
| Panels | `.dash-panel`, `.panel-foot`, `.panel-row`, `.panel-meta`, `.mini-grid`/`.mini-stat` | |
| Tables | `.sheet-table`, `.breakdown-table-wrap`, `.bd-table`, `.cmp-table`, `td.num` | Wide tables scroll inside their card, never the page |
| Inline editors | `.inline-input(.w-fixed/.w-text/.w-long)`, `.inline-select.status-*` | Status select is a tinted pill |
| Badges | `.row-card-status.status-*`, `.due-when`, `.badge` | |
| Forms | `.form-group`, `.form-label`, `.form-input`, `.form-select`, `.form-hint`, `.input-error`, `.req` | Labels are programmatically tied to their fields |
| Dialogs | `.modal-overlay(.open)`, `.modal`, `.confirm-modal` | Bottom sheet below 768px, centred dialog above. Closed dialogs are `visibility:hidden` |
| Sync bar | `.sync-bar(.visible)`, `.sync-label` | Floating; "Unsaved changes" label from 768px up |
| Toast | `.toast.success/.error/.info` | Coloured edge + icon + text; `role="status"` |
| Empty / load | `.load-card`, `.row-card.empty-state`, `td.td-empty` | |
| Tones | `.tone-success/-danger/-warning/-alert/-info/-muted` | Value colours |

## 5. Breakpoints
| Width | Layout |
|---|---|
| < 768px (phone) | Card lists instead of tables; full-width Add Entry; bottom-sheet dialogs; 2-column KPIs (hero and savings full width) |
| 768–1023px (tablet) | Tables (DataTables); centred dialogs; 2-column KPIs |
| ≥ 1024px (laptop/desktop) | Single-row header (brand · month · file · actions); 4-column KPIs; two-column dashboard body; content max-width 1240px |
