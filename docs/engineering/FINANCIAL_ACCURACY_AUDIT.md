# Financial Accuracy Audit

**Scope:** 30 formulas (FINANCIAL_FORMULA_REGISTER.md). **Independently verified:** 30/30 against hand vectors and/or the BigInt reference model.

## Conclusions (verified)

1. Every dashboard, comparison and export figure is produced by `computeTotals` and agrees with the reference model across 1,000 random months, exactly to the paisa.
2. Money arithmetic is exact in integer paise; rounding is half away from zero and symmetric; no `−₹0.00`.
3. Inputs that would have been silently mis-read (`0x10`, `12abc`, `1e3`) are now rejected rather than stored as different amounts.
4. Data-integrity failures that corrupt financial history (file mis-binding BUG-004, duplicate month files BUG-003, accidental deletions BUG-002, silently dropped entries BUG-005) are fixed and regression-tested.

## Assumptions / limits (not verified, or definitions taken as given)

- **Definitions are the README's.** Where the README is silent the implemented behaviour was kept and recorded, e.g. savings target summed over all savings rows (F-11); EMI = Amount of loan rows regardless of status (F-18); the 40% EMI guideline is a rule of thumb, not a regulation.
- **No payroll or tax logic exists**, so nothing statutory (Indian or otherwise) was checked. Do not read "financially accurate" as tax-correct: the app does not calculate tax.
- `toNum` stays lenient when *reading* existing files (`"12abc"` in a hand-edited file reads as 12) to avoid breaking old data; strictness applies to new input.
- Interest rates are free text; anything `parseFloat` can read from the start (e.g. `"8.5% p.a."`) is used.
- Negative amounts in hand-edited files: totals include them, the category chart omits net-negative categories (OPEN-03).

**Financial accuracy status: PASS for implemented formulas, within the definitions above.**
