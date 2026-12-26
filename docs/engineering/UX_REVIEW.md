# UX & Accessibility Review

Evidence: `evidence/screenshots/` (desktop 1280×720 and Pixel 7, light and dark, captured with reduced motion so states are settled). The existing iOS-style identity was kept; no redesign.

## Changes made

| Item | Change | Why |
|---|---|---|
| Export | "Export Excel" button at the end of the dashboard when a file is loaded | Export was only reachable with unsaved changes (BUG-006) |
| Data tabs without a file | Show the Load/Create card instead of an editable empty table | Prevents entering data that would be lost (BUG-005) |
| Header actions | `<button>` with `aria-label` (Change Month, Settings, Sign Out, theme) | Not keyboard-reachable before (BUG-016) |
| Dialogs | `role="dialog" aria-modal="true"`; Escape closes; confirm focuses "No" by default | Keyboard users could not dismiss; safer default for destructive prompts |
| Focus | `:focus-visible` outlines on buttons, tabs, chips | No visible focus before |
| Motion | `prefers-reduced-motion` honoured | WCAG 2.3.3 (BUG-020) |
| Dropdowns | Stored values outside the list stay visible | Cell showed "—" for e.g. `paid` (BUG-013) |
| Master editor | Format / Validate work; clear structural error messages | Broken buttons (BUG-001) |

## Verified behaviour

- All 9 tabs render without console errors on desktop and mobile (J-11); no horizontal page overflow on either viewport.
- Number formatting is consistent: `₹` + Indian grouping + 2 decimals, `−₹` for negatives, across cards, tables, cards view and export.
- Loading / empty / error states: Load card when no file; "No entries yet" on empty sections; error toasts for Drive failures (J-05) and validation (J-08, J-09).

## Observations not changed

- Toast overlaps the header on narrow screens (OPEN-08, cosmetic).
- Month chips are `div`s (mouse/touch only) and the DataTables pager wasn't audited; no automated axe scan (OPEN-04).
- The desktop table is wide (15 columns for Fixed) and scrolls horizontally — inherent to the data model.
- Category chart is a single-hue bar list with % labels — readable; colour is not the only carrier of meaning.

**UI/UX status:** improved and verified on two viewports; accessibility partially audited.
