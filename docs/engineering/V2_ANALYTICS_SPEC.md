# V2 Analytics & Plan File — Specification

Applies from branch `product/salary-tracker-v2`. All rules are deterministic, computed from the
user's own month files in integer paise. There are no predictions, no external services, and nothing is invented.

## Data: `Salary_Tracker_Plan.json` (new, separate file)

The plan file is stored in the destination Drive folder next to the month files. It is created **only** when the user first
saves a budget or goal.

```json
{
  "_schema": 1,
  "_saved": "2026-03-04T10:00:00.000Z",
  "budgets": {
    "sections": { "variable": "15000", "semifixed": "26000" },
    "categories": [ { "name": "Food", "limit": "5000" } ]
  },
  "goals": [
    { "id": "g_…", "name": "Emergency fund", "target": "300000", "saved": "120000",
      "targetDate": "2026-12", "monthly": "20000" }
  ]
}
```

### Migration safety

- **No change to existing files.** Month files and master.json keep their format. An older version of the app
  never reads or writes the plan file, so it cannot drop budgets or goals.
- **Forward compatibility.** Month saves now keep unknown top-level keys (`monthExtras`). Plan saves keep unknown
  keys too (`normalisePlan` spreads the original object).
- **No breaking migration and no new permissions.** The scope is unchanged.

### Write rules

Plan writes follow the same rules as the month and master files:
- They are queued and never retried.
- Before writing, the app re-reads `headRevisionId`. If the plan was saved elsewhere, the write is refused,
  the plan is reloaded, and the editor stays open with the user's input.
- If the plan doesn't exist yet, the app lists the folder again before creating it, so a second copy is never made.
- A broken plan file is reported. It is never replaced.

## Formulas

| ID | Name | Definition |
|---|---|---|
| V2-01 | Budget spent | Σ Paid amounts in the section, or in rows of that category across Fixed, Semi Fixed, Variable and Unexpected. Category match is case-insensitive and trimmed. |
| V2-02 | Budget committed | Σ amounts with status Paid, Pending or Delayed |
| V2-03 | Remaining · % used | limit − spent · spent ÷ limit × 100 |
| V2-04 | Budget state | **over** if spent > limit; **near** if committed > limit, or spent ≥ 80 % of limit; otherwise **within**. A limit that is blank, 0 or invalid means no budget. |
| V2-05 | Goal remaining · progress | max(0, target − max(0, saved)) · saved ÷ target × 100 |
| V2-06 | Months left | (targetYear − year) × 12 + (targetMonth − month) + 1. The current and target months are both counted; a target in the current month gives 1. |
| V2-07 | Needed per month | ⌈remaining paise ÷ months left⌉ ÷ 100, rounded **up** to the paisa so that the plan always reaches the target |
| V2-08 | Goal state | **complete** if saved ≥ target; **overdue** if months left < 1; **on-track** if planned monthly ≥ needed per month; **behind** if planned monthly < needed per month; **no-plan** if there is no monthly amount or no date |
| V2-09 | Trend | Per month: Income received (F-01), Expenses paid (F-08), Net saved, and Savings rate (F-31), from `computeTotals` of each earlier month file (read-only, up to 11 earlier months) plus the open month (live, including unsaved changes). A month file that fails validation is left out, not guessed. |
| V2-10 | Insights | The fixed rules below |

### V2-10 insight rules

A change is mentioned only when it is large in **both** percent and rupees.

1. **Over budget:** budget state is over.
2. **Close to limit:** budget state is near. The message says whether this is because of pending items or because 80 % has been spent.
3. **Paid expenses vs previous month:** |Δ| ≥ 10 % **and** |Δ| ≥ ₹500. The text says "so far".
4. **Savings rate vs previous month:** a change of at least 2 percentage points.
5. **Income received lower than previous month:** by at least ₹500.
6. **Category up vs previous month:** at least 25 % **and** at least ₹1,000. At most the 3 largest are listed.
7. **Recurring amount changed:** a Fixed or Semi Fixed row with the same Source (case-insensitive) as last month, where both amounts are > 0 and differ.
8. **Paid expenses above 3-month average:** needs 3 earlier months, and must be at least 15 % **and** at least ₹1,000 above that average.

## Tests

- **Unit:** `tests/unit/v2-analytics.test.mjs`. Every expectation is worked out by hand in a comment.
- **Browser:**
  - `tests/e2e/v2-insights.spec.mjs` (INS-01…06): exact totals, plan file lifecycle, validation, conflicts, broken file.
  - `tests/e2e/v2-data.spec.mjs`: restore (RST) and conflict protection (CNF).
- Fake Google Drive only. Behaviour against a real Drive account is **NOT VERIFIED**.

## Known limits

- **Goal progress:** "Saved so far" is entered by the user. It is not derived from savings rows, because a goal
  can't be reliably linked to rows that change name or category.
- **Trend coverage:** trends read at most 11 earlier months from the configured folder. Files with exactly the same month
  name are de-duplicated, and the first one listed is used.
- **Partial current month:** month-over-month insights compare a month in progress with a whole previous month.
  The wording says "so far" for that reason.
