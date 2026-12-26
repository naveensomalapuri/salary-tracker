# Test Results

Environment: macOS (Darwin 25.6), Node 25.8.1, Playwright 1.66.1 / Chromium headless shell 161, fast-check. Date 2026-12-26.

## Final run (working branch)

| Suite | Command | Result |
|---|---|---|
| Lint | `npm run lint` | PASS — 24 inline handlers resolved, 6 external assets SRI-pinned |
| Unit | `npm run test:unit` | **62 / 62 passed** on two runs with different random seeds (incl. ~4,600 property-based cases per run) |
| E2E desktop + mobile | `npm run test:e2e` | **70 / 70 passed** (35 tests × 2 viewports), two consecutive full runs. Races are forced deterministically with held requests. |
| Dependency audit | `npm audit` | 0 vulnerabilities (dev dependencies) |
| Syntax | `node --check script.js` | PASS |

Raw Playwright JSON: `evidence/final-e2e-results.json`. Screenshots: `evidence/screenshots/`.

## Coverage (measured, not estimated)

V8 block coverage of `script.js`, merged from the unit run and the desktop E2E run (`npm run test:coverage`):

| Source | Bytes executed | Lines fully executed |
|---|---|---|
| **Combined (unit + desktop E2E)** | **88.6%** | **81.8% (1,416 / 1,730)** |

Mobile-only renderers (`renderSheetCards`, `renderCardField`, `cardDetailsHtml`) count as unexecuted here because the coverage run uses the desktop project; the mobile E2E project does exercise them. Genuinely untested: `ensureFreshToken` refresh loop, Drive 403/404 error messages, master.json search fallback (`downloadMaster` by name), `beforeunload`, the legacy master-id migration, Settings save.

## Backtest — the new tests against the ORIGINAL code (`1d58e81`)

Run in a separate copy with the original `script.js`/`index.html`/`styles.css` and the new tests:

| Suite | Original code |
|---|---|
| Lint | FAIL — `formatMasterJson()`/`validateMasterJson()` undefined; 6 assets without SRI |
| Unit | 39 pass / **11 fail** (rounding, strict input, due-date rollover, lending open rule, escAttr, selectOptions/normalizeValue/masterShapeError missing) |
| E2E desktop | 9 pass / **14 fail** — BUG-001, 002, 003, 004 (3/3 deterministic), 005, 006, 007, 013, 016, 017, J-01 (DataTables console error), J-03 (lending status), J-08 (`0x10` accepted). J-10/J-11 fail there only because they locate the new accessible button names. |
| E2E mobile | BUG-014 fails (entity decoded) |

BUG-004 evidence on original: after the race and Save, Drive contained `April-2026_Salary_Tracker.json` holding March's rows and no March file.

## Mutation testing (each guard reverted on its own, unit + desktop E2E run)

21 mutants, **all caught**: load stale checks (after search, after download, before create), create lock, same-month no-op, single-flight, month-switch / sign-out / discard generation bumps, save stale guard, upload stale guard, `changeSeq`, carry-over unsaved-edit path, backdrop → "No", strict amount regex, exact `toPaise`, calendar-date check, DataTables element binding (the two halves of that fix each make the other redundant; reverting both is caught). Reproduce with `python3 tests/support/mutate.py` (copies the repo to a temp dir; takes ~5 min).

Before the audit round only 2 of 10 race guards were caught — that gap is closed.

## Independent audit

A separate agent audited round 1 without my conclusions (correctness review, its own executions, mutation testing, XSS sweep with payloads in every string field on both viewports). It found 2 reproducible races (BUG-021/022), 1 regression I introduced (BUG-023), precision/validation gaps (BUG-024/025), stale toasts (BUG-027) and test-quality gaps (TEST-01); XSS sweep found nothing. All were fixed in round 2 and re-verified above.

## Performance (measured)

`computeTotals` (all dashboard math): 700 rows 1.5 ms · 7,000 rows 14 ms · 70,000 rows 135 ms — linear. Typical month: tens of rows. Static assets: script.js 107 KB, styles.css 32 KB, index.html 11 KB (unminified, no build). No optimisation was warranted.

## Not executed / blocked

| Item | Reason |
|---|---|
| Real Google sign-in, token refresh, real Drive API | No credentials in this environment; tests use a faithful fake of the endpoints used. **BLOCKED** |
| Firefox / WebKit | Only Chromium installed; not run |
| Automated accessibility scan (axe) | Not installed; manual keyboard/role checks only |
