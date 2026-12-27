# Test Results

Environment: macOS (Darwin 25.6), Node 25.8.1, Playwright 1.66.1 / Chromium headless shell 161, fast-check. Date 2026-12-26.

## Final run (working branch)

| Suite | Command | Result |
|---|---|---|
| Lint | `npm run lint` | PASS — 24 inline handlers resolved, 6 external assets SRI-pinned |
| Unit | `npm run test:unit` | **64 / 64 passed** (incl. ~4,600 property-based cases per run; random seeds differ per run) |
| E2E desktop + mobile | `npm run test:e2e` | **78 / 78 passed** (39 tests × 2 viewports) on 2 consecutive full runs after the final fix, plus a `--repeat-each=3` stress run: **234 / 234**. Races are forced deterministically with held requests. Note: the second auditor saw **one J-01 failure (69/70)** on the round-2 code under load — see TEST-02. |
| Dependency audit | `npm audit` | 0 vulnerabilities (dev dependencies) |
| Syntax | `node --check script.js` | PASS |

Raw Playwright JSON: `evidence/round3-e2e-results.json` (round-3 code, 76/76). `evidence/stalled-machine-e2e-results.json` is the post-fix evidence run that coincided with the machine stall (see below). Screenshots: `evidence/screenshots/`.

## Coverage (measured, not estimated)

V8 block coverage of `script.js`, merged from the unit run and the desktop E2E run (`npm run test:coverage`):

| Source | Bytes executed | Lines fully executed |
|---|---|---|
| **Combined (unit + desktop E2E)** — measured on round-3 code `5bd84be`; the final 3-line fix was not re-measured (machine stalled) | **88.7%** | **82.1% (1,433 / 1,745)** |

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

26 mutants, **all caught** (rounds 3–4 added: in-flight-save carry capture, Discard unlinks before reload, deferred carry-over marking, ids for id-less staged rows, inline sub-paisa rejection): load stale checks (after search, after download, before create), create lock, same-month no-op, single-flight, month-switch / sign-out / discard generation bumps, save stale guard, upload stale guard, `changeSeq`, carry-over unsaved-edit path, backdrop → "No", strict amount regex, exact `toPaise`, calendar-date check, DataTables element binding (the two halves of that fix each make the other redundant; reverting both is caught). Reproduce with `python3 tests/support/mutate.py` (copies the repo to a temp dir; takes ~5 min).

Before the first audit only 2 of 10 race guards were caught — that gap is closed. The second auditor independently re-ran the mutation script and 5 race mutants by hand: all caught by their intended tests.

## Independent audit

A separate agent audited round 1 without my conclusions (correctness review, its own executions, mutation testing, XSS sweep with payloads in every string field on both viewports). It found 2 reproducible races (BUG-021/022), 1 regression I introduced (BUG-023), precision/validation gaps (BUG-024/025), stale toasts (BUG-027) and test-quality gaps (TEST-01); XSS sweep found nothing. All were fixed in round 2.

A **second** independent audit of round 2 verified those fixes by execution but found two P2 regressions the round-2 changes introduced (BUG-028, BUG-029), a still-unguarded toast, inline `0.001`, and the J-01 flake. All fixed in round 3; the three new tests (RACE-07/08/09) were confirmed to **fail on the round-2 commit** and pass now.

A **third**, narrow review of round 3 found one P1 race in the new deferred carry-over (BUG-031, a Save in flight when carried rows arrive). Fixed in round 4; RACE-10 fails on the round-3 commit and passes now, and the reviewer's own reproduction passes against the fix. Round 4 (a 3-line change) has not had a further independent review.

## Performance (measured)

`computeTotals` (all dashboard math): 700 rows 1.5 ms · 7,000 rows 14 ms · 70,000 rows 135 ms — linear. Typical month: tens of rows. Static assets: script.js 107 KB, styles.css 32 KB, index.html 11 KB (unminified, no build). No optimisation was warranted.

## Not executed / blocked

| Item | Reason |
|---|---|
| Real Google sign-in, token refresh, real Drive API | No credentials in this environment; tests use a faithful fake of the endpoints used. **BLOCKED** |
| Firefox / WebKit | Only Chromium installed; not run |
| Automated accessibility scan (axe) | Not installed; manual keyboard/role checks only |
| Final evidence re-run after BUG-031 fix | Coincided with a host stall (load average ≈ 100 from processes outside this work; `sleep 60` overran 2 min). Result: 76 passed, 2 mobile tests timed out waiting for the Add button to stop animating, with 11 minutes of wall time for a 30 s timeout. A re-run of those two hung the same way. Treated as **environmental, not verified either way**. The verified runs of the final code were made just before the stall: 78/78 on two runs, 234/234 stress, mutation 26/26. |
