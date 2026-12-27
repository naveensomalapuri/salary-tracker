# Initial Audit (baseline `1d58e81`)

Date: 2026-12-26. Performed on a fresh clone; the original folder was empty.

## Baseline checks

| Check | Result |
|---|---|
| Install | No package manager / lockfile existed (static app). A dev-only `package.json` was added for tests. |
| Build | N/A — no build step. `node --check script.js`: OK. |
| Type check | N/A — plain JavaScript, no TypeScript/JSDoc types. |
| Lint | None existed. Added `tests/support/lint.mjs`; against the baseline it reports 2 undefined inline handlers (BUG-001) and 6 CDN assets without SRI. |
| Tests | None existed. |
| Runtime | App runs from a static server; all Google traffic is mocked in tests (no real account used). |

## Method

1. Read all of `script.js`, `index.html`, README.
2. Probed suspected defects directly against the real `script.js` loaded in a Node `vm` sandbox.
3. Wrote browser reproductions (Playwright + in-memory fake Drive) and ran them **against the unmodified code** before fixing — results in `evidence/baseline-e2e-results.json`.

## Baseline findings (summary — full detail in BUG_REGISTER.md)

| Severity | Count | Headline |
|---|---|---|
| P0 | 1 | Month switch during a load renamed the previous month's Drive file to the new month (data loss) |
| P1 | 3 | Dismissed confirm dialog later re-confirmed by an unrelated Yes (wrong row deleted); duplicate month files on double tap; rows added with no file loaded were silently dropped |
| P2 | 6 | Format/Validate buttons broken; invalid amounts silently mangled (`0x10`→0); impossible due dates rolled over; Excel export unreachable after saving; malformed JSON crashes rendering; save could clear "unsaved" for edits it didn't upload |
| P3 | 10 | Rounding asymmetry/−0, unnormalised added amounts, invalid lending status in master, hidden out-of-list values, entity corruption in card view, inconsistent lending "open" count, keyboard access, DataTables console error, reduced motion, SRI |

## Positive observations

- Dashboard and export already shared one totals function (`computeTotals`).
- The carry-over had a sensible save-target-first ordering and idempotency key.
- Most `innerHTML` interpolations were already escaped; `_id`s were sanitised before reaching inline handlers.
- No financial data in `localStorage`; token kept in memory.
