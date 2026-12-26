# Financial Reconciliation Report

## Where each value is displayed / stored

| Value | Source records | Dashboard card | Breakdown table | Chart / panel | Comparison | Excel export | Stored |
|---|---|---|---|---|---|---|---|
| Income Received | income rows (Paid) | ✓ | — | — | ✓ | Dashboard sheet | rows only |
| Expenses Paid | 4 expense sections (Paid) | ✓ | Total row | category chart total | ✓ (+ per section) | Dashboard sheet | rows only |
| Net Savings | savings rows | ✓ | Savings row | — | ✓ | ✓ | rows only |
| Net Balance | derived | ✓ | — | — | ✓ | ✓ | not stored |
| Projected | derived | ✓ | — | — | — | ✓ | not stored |
| Lending balance | lending row | — | — | Lending panel | — | Lending sheet | **stored as `balance`** (derived) |

All dashboard/export numbers come from one function (`computeTotals`), so they cannot drift from each other. The only **stored derived value** is the lending `balance`; it is recomputed on load (`loadDataFromObject`) and on every edit, so a stale stored value is overwritten — verified by unit test "loadDataFromObject … lending balance derived" (stored `999` replaced by `70`).

## Reconciliation runs (executed)

| Run | Method | Result |
|---|---|---|
| R-1 | J-01: 8 entries + 1 inline edit typed through the UI → dashboard text, then Save → Drive JSON inspected → page reload → dashboard again → Excel downloaded and parsed with SheetJS in the page | Income 85,000.50; Expenses Paid 29,200.55; Net 45,799.95; Projected 56,299.95; To Receive 2,000.00 — **identical in dashboard, after reload, and in the export**; stored rows match entries (amount normalised `85000.5`) |
| R-2 | J-02: delete one of two rows → dashboard → save → stored file | Expenses Paid 800 → 300 in dashboard; stored file contains only the remaining row, `sno` renumbered; master untouched |
| R-3 | J-15: 10 categories, 1 staged next-month row | Chart header total = card total = ₹5,500.10; "Other (3)" = ₹600.03; staged ₹250.50 shown separately, not added |
| R-4 | Property test: 500 random months | Σ category amounts = Expenses Paid; Σ per-section Paid/Pending/Delayed = totals; Net identity — exact in paise |
| R-5 | J-06: carry-over | Feb staged ₹450 appears once in March as Pending; Feb row Migrated; reload does not duplicate |

## Mismatches found

| Finding | Status |
|---|---|
| Float accumulation could in principle differ from exact paise sums (e.g. asymmetric negative rounding) | Fixed (BUG-010): all money arithmetic in integer paise |
| Lending "Open" count included fully-returned entries that alerts treated as closed | Fixed (BUG-015) |
| Category chart excludes categories with net ≤ 0 → chart total ≠ Expenses Paid if negative amounts exist in Drive JSON | **Open (OPEN-03)**; the UI rejects negatives, so only hand-edited files are affected |
| Duplicate counting via duplicate month files (BUG-003) or mis-bound files (BUG-004) | Fixed |

**Reconciliation status: PASS** for all data the UI can produce; one documented caveat for hand-edited negative amounts.
