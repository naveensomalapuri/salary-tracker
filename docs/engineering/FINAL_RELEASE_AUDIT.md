# SALARY TRACKER — FINAL ENGINEERING RECOVERY REPORT

**Repository:** naveensomalapuri/salary-tracker
**Working Branch:** `engineering/qa-recovery` (local; **not pushed**)
**Baseline:** `1d58e81` · **Commits:** `fdf623e` → `4021fc7` → `5bd84be` → final round-4 commit (SHA in `git log`)
**Final Assessment:** **BLOCKED.** There are no known P0 or P1 defects. Production readiness can't be certified without verification against real Google services and other browsers.

## Process note: who verified what
Implementation and verification were separate. Three independent reviews ran, and each was given the code, not my conclusions:
1. **Full audit of round 1** found 2 reproducible races, 1 regression, precision/validation gaps, and showed most race guards were untested.
2. **Re-audit of round 2** found 2 P2 regressions that round 2 introduced.
3. **Narrow review of round 3** found 1 P1 race in the round-3 fix.

Every finding was reproduced, fixed, and covered by a test that **fails on the commit before the fix**. The round-4 fix (3 lines) was verified by the third reviewer's own reproduction script plus my tests. It has **not** had a fourth independent review.

## Gates

| Gate | Status | Evidence |
|---|---|---|
| Installation succeeds | PASS | App: none needed (static). Tests: `npm install` + Chromium |
| Build succeeds | N/A / PASS | No build step; `node --check script.js` passes |
| Type checks | N/A | Plain JavaScript |
| Lint | PASS | Inline handlers resolve; all CDN assets SRI-pinned |
| Automated tests pass | PASS (with environment caveat) | Unit 64/64; E2E 78/78 ×2 and 234/234 stress on the final code. A later evidence re-run coincided with a host stall (TEST_RESULTS.md). |
| Core user journeys | PASS **against a faithful fake Drive**; **NOT VERIFIED against real Google** | J-01…J-15, both viewports |
| Critical formulas independently verified | PASS | 30/30 formulas: hand vectors + independent BigInt reference model + property/metamorphic tests |
| Financial reconciliation | PASS | UI ↔ Drive JSON ↔ dashboard ↔ reload ↔ parsed Excel export agree to the paisa. One caveat: OPEN-03, negative amounts in hand-edited files |
| No unresolved P0 / P1 | PASS (known) | All 4 baseline P0/P1 bugs and the audit-found P1 (BUG-031) are fixed |
| No known critical security vulnerabilities | PASS | OPEN-01 (full-Drive OAuth scope) is P2 and needs a product decision |
| No unintended data loss | PASS within the tested scope | Each review round found a new race in this area, so residual risk remains in the async load/save/carry-over code. 26 guards are mutation-tested. |
| No newly introduced regressions | PASS (tested) | Regressions introduced in rounds 1–3 were found by review and fixed. Round 4 not independently reviewed. |
| Responsive layouts | PASS (Chromium desktop + Pixel 7) | Screenshots in `evidence/screenshots/`; Firefox/WebKit NOT VERIFIED |
| Required evidence exists | PASS | `docs/engineering/*`, `evidence/` |

## Numbers

| Item | Value |
|---|---|
| Features discovered | 28 (FEATURE_INVENTORY.md) |
| Features tested | 25 automated; 3 not (token refresh, `beforeunload`, Settings save) |
| Automated tests | Unit 64 (+ ~4,600 property cases per run), E2E 39 × 2 viewports = 78 |
| Passed / failed / blocked | 64 + 78 passed on final code / 0 / real-Google journeys blocked |
| Bugs discovered / fixed | 31 product defects + SEC-01 / all fixed except the 10 open items (OPEN-01…10) |
| P0 remaining / P1 remaining | 0 / 0 (known) |
| Financial formulas discovered / independently verified | 30 / 30 |
| Financial test cases | 30 matrix rows; ~4,600 generated cases per run |
| Mutation testing | 26 / 26 guards caught |
| Coverage (measured, V8) | 88.7% of bytes / 82.1% of lines of `script.js`, measured on round-3 code |
| Payroll / tax | Not implemented in the app; nothing statutory verified or invented |

## Distinguish facts from assumptions
- **Verified:** everything in the gates table marked PASS, against a fake of the exact Drive endpoints the app calls, in Chromium.
- **Assumed:** the real Google Drive and Identity Services behave like the fake for these endpoints (list, `alt=media` download, metadata, multipart PATCH/POST). The README's dashboard definitions are the intended business rules.

## To reach PASS (requires your action or approval)
1. Run J-01…J-15 manually or with real credentials against a **test** Drive folder (never your real financial files), including a token-refresh check after 55+ minutes.
2. Run the suite on Firefox and WebKit (`npx playwright install firefox webkit` and add projects).
3. Optional: one more independent review of the round-4 change.
4. Decide on OPEN-01 (narrow the OAuth scope).
5. Then merge and deploy. Neither was done; both need your explicit approval.

**Production approval required:** Yes.
