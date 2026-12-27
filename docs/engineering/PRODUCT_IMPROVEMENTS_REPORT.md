# Product Improvements: Release Report (round 1)

- **Branch:** `product/research-and-improvements`, based on `main` @ 431dc90. Local only: not pushed, merged or deployed.
- **Date:** 2026-12-27.
- **Data:** all testing used the in-memory fake Google Drive with invented data. No real account or file was touched.

## 1. How the work was done

| Step | Who | Output |
|---|---|---|
| Research | 3 independent agents, in parallel, using live web search | `docs/research/FINTECH_MARKET_RESEARCH.md` (43 sources), `COMPETITOR_ANALYSIS.md` (48), `TECHNICAL_AND_COMPLIANCE_RESEARCH.md` (48) |
| Fact check | Orchestrator | Each research claim about *this app* was checked against the code before it was used (`PRODUCT_OPPORTUNITIES.md` §header) |
| Decision | Orchestrator | `PRODUCT_OPPORTUNITIES.md`: 19 candidates scored with `3V + 2E − 2C − 2R − M`, plus gates for data-format, privacy and verifiability. Disagreements between the researchers are recorded with how they were resolved. |
| Build | Orchestrator | Items A, B, C, D, E, G, H (below) |
| Independent review | Separate agent given only the code and the owner's rules | 0 P0/P1; 4 confirmed P2/P3 findings and 4 suspicions, handled as in §3 |
| Verification | Unit, browser (5 projects) and screenshot review | §4 |

Not built, pending the owner's approval: per-section spending limits, a multi-month trend chart, savings goals, a local draft backup, `drive.file` scope, restore from JSON, and open items A-1/A-2. See `PRODUCT_OPPORTUNITIES.md` §5. A tax/payroll calculator was **rejected**, because the statutory rules change every year and the Act itself was replaced in 2026.

## 2. What changed

| # | Change | User benefit | Proof |
|---|---|---|---|
| A | **Gesture-safe Google sign-in.** GIS is preloaded and the token is requested inside the tap. A blocked or closed sign-in window now explains itself. | Phones allow the sign-in window. This is the most likely cause of the owner's phone "400" (*not verified on a real phone*). | `tests/unit/signin.test.mjs`: 13 tests, 7 of which fail on the old code; every E2E sign-in |
| A' | **Expired-session handling.** If the token expires during a tap (Save, or "Yes" in a dialog), it is renewed right there and the action finishes. Otherwise a **Continue** bar appears, scrolls into view and takes focus. Unsaved edits are never lost and the month isn't reloaded. Before, the app opened a popup with no tap, which browsers block. | No silent failures after about an hour | Unit (renew in a tap, one renewal shared by concurrent calls, popup closed, no tap); FEAT-A, FEAT-A2 (master.json delete after expiry) |
| B | **Savings rate (F-31)** = Net Saved ÷ Income Received, on the Savings card and in the Excel Dashboard sheet | Standard health metric, derived from existing data only | Unit; recon ×16 random months against an exact BigInt fraction (a wrong formula fails 7/16); FEAT-B |
| C | **Section filter.** View only. Matches name, category, status or the shown amount (both minus signs). All words must match. Works across table pages and on phone cards. The count is announced. Adding an entry clears the filter. | Find entries quickly | FEAT-C (incl. a page-2 row, editing a filtered row, never changing data); unit (minus sign) |
| D | **JSON backup download** (Settings). It is exactly what Save writes, including unsaved edits, and nothing is uploaded. | An offline copy independent of Excel | FEAT-D (download equals the Drive file after Save) |
| E | **Focus never hidden (WCAG 2.2 SC 2.4.11).** CSS `scroll-padding` plus a keyboard-only `focusin` correction for Firefox/Safari. | Keyboard users always see where they are | FEAT-E in Chromium, Firefox and WebKit; it fails without the fix |
| G | 40% EMI flag labelled "lender guideline … not an RBI rule". Wording only; the threshold is unchanged. | Accurate, per research (no RBI source exists for 40%) | FEAT-G/H |
| H | Sign-in page states that data stays in the user's own Drive (no server, no bank or SMS access). Checked against the code. | Trust | FEAT-G/H |

## 3. Independent review: findings and outcome

| # | Severity | Finding | Outcome |
|---|---|---|---|
| R1 | P2 | The Continue bar could be off-screen when needed | **Fixed.** The bar scrolls into view and focuses Continue (FEAT-A checks the focus). |
| R2 | P2 | A master.json add/delete after expiry failed, so the master change was lost | **Fixed.** A token that expires during a tap is renewed in that tap (FEAT-A2: the master row is deleted after expiry). |
| R3 | P3 | A newly added row could be hidden by an active filter | **Fixed.** Adding an entry clears that section's filter (FEAT-C). |
| R4 | P3 | Typing the on-screen "−" didn't match negative amounts | **Fixed** (unit). |
| R5 | P3 (suspicion) | The `focusin` correction could move the page on mouse clicks or before the browser's own scroll | **Fixed.** Keyboard input only (last input type, not a timer), and it runs one frame later. |
| R6 | P3 (suspicion) | Backup object URL revoked after 1 s, which may be too early on iOS | **Fixed.** Now 60 s. |
| R7 | P3 | Duplicate "no matches" message on desktop | **Fixed.** The table states it once. |
| R8 | P3 (suspicion) | Choosing a *different* Google account at Continue makes Save fail with "not found" (no data risk) | **Open.** Documented. |
| R9 | P3 | Filter cost is about 46 ms per keystroke at 1,000 rows | **Accepted.** Real months have tens of rows. |

The reviewer confirmed no P0/P1, no security weakening, no formula change beyond F-31, correct escaping of the filter value, and no stuck sign-in states.

## 4. Test results (final code)

| Check | Result |
|---|---|
| Unit (`npm run test:unit`) | **84 / 84 pass** (68 before this round, plus 13 sign-in/session, 2 F-31 and 1 `pctText`) |
| Lint | OK (26 inline handlers resolved; external resources SRI-pinned) |
| Browser, 5 projects (`BROWSERS=all npx playwright test`) | **366 passed, 0 failed, 0 flaky, 14 skipped by design** (keyboard/visual tests on touch projects), 2.4 min |

| Project | Passed | Skipped |
|---|---|---|
| desktop-chromium | 76 | 0 |
| mobile-chromium (Pixel 7) | 69 | 7 |
| desktop-firefox | 76 | 0 |
| desktop-webkit (Safari) | 76 | 0 |
| mobile-webkit (iPhone 13) | 69 | 7 |

- **Repeat runs:** the new feature specs passed twice on all 5 projects (66/66) before the final run.
- **Not re-run this round:** mutation testing and coverage. The last figures (26/26 mutants, 93.1% / 87.5%) are from the previous release and are **not** claimed for this code.

Screenshots of every new element, light and dark, at desktop 1280 and phone 390: `docs/design/screenshots/product-v2/` (14 files, reviewed).

## 5. Not verified, and needs the owner
- **Real phone sign-in** (the reason for item A), **real Google token expiry**, and the **real Drive**. Suggested check after deploy:
  1. On the phone, open the site directly in Chrome and tap Continue with Google.
  2. Leave the app open for more than an hour, then tap Save. It should reconnect in place, or show Continue.
- Whether `navigator.userActivation` behaves on the owner's phone browser as the specs describe. If it isn't supported there, the app falls back to the Continue bar.


---

# Round 2: Drive read retry with backoff (item I)

- **Branch:** `product/drive-retry` (PR #4), based on `main` @ 92d248f (round 1 merged and live).

## Change (final)
- **Reads only:** list, download and metadata are retried after a dropped connection, HTTP 429/500/502/503/504, or a 403 whose reason is `rateLimitExceeded`/`userRateLimitExceeded`.
- **Backoff:** up to 3 retries, 0.4 s → 0.8 s → 1.6 s plus up to 0.25 s of jitter, per Google's Drive "Handle errors" guide.
- **Final errors:** 400, 401, 404 and other 403s fail as before. The `acknowledgeAbuse` second download try now runs only after a 403.
- **Writes are never retried.** That covers saves (PATCH) and file creation (POST). A failed save keeps the edits unsaved and shows the error, exactly as before. The user taps Save again.
- **Robustness:** if the DataTables library fails to load, the table now shows plain instead of throwing.

## Why writes are not retried: review finding on PR #4 (P1, fixed before merge)
- **First version:** retried PATCH saves too.
- **The problem:** the independent review reproduced a silent overwrite.
  1. The automatic carry-over save got a 503 and waited to retry.
  2. Meanwhile the user saved a new row.
  3. The delayed retry then wrote the *older* payload over it.
  4. No warning appeared: the conflict check passed, `hasChanges` was false, and the sync bar was hidden.
- **The same window applied** to master.json syncs and the carry-over source update.
- **Fix:** retry reads only.
- **Regression test:** FEAT-I2 replays that scenario. It **fails on the PR's first version (edc574e)** and passes now.

## Test-infrastructure fix found while verifying the pushed commit
- **What happened:** in a clean checkout, one full run failed FEAT-A2 because the browser blocked DataTables with an **SRI mismatch**.
- **Live site:** I checked the CDN files against the pinned hashes, 3 downloads each, and all three match. The live site is unaffected.
- **Cause:** the test fixture's shared CDN cache was written non-atomically by parallel workers, so one worker read a half-written file.
- **Fix:** the cache now writes atomically (temp file + rename) and never caches failed downloads.

## Tests
- **Unit:** `tests/unit/drive-retry.test.mjs`, 7 tests:
  - transient read errors are retried
  - only rate-limit 403s are retried
  - 400 and 404 are final
  - the cap is 4 attempts
  - **a save is never retried**
  - creating a file is never retried
  - the `acknowledgeAbuse` try happens only after a 403
- **E2E:**
  - **FEAT-I:** a brief outage while loading recovers. A failed save makes 1 attempt, keeps the edit and works on the next tap. A failed create makes 1 attempt and leaves no file. "Not found" makes 1 request.
  - **FEAT-I2:** the review's overwrite scenario.
- **Updated existing tests:** J-05 now asserts exactly 1 save attempt. RACE-08 and RACE-09 simulate "Drive stays down" with `times: Infinity`.

## Results: clean checkout of the pushed commit 73f1fbf

| Check | Result |
|---|---|
| Unit | **91 / 91** |
| Lint | OK |
| Browser, 5 projects, run 1 | **376 passed, 0 failed, 0 flaky** (14 skipped by design) |
| Browser, 5 projects, run 2 | **376 passed, 0 failed, 0 flaky** (14 skipped by design) |
| Independent re-review of the fix | No issues. P1 and P2 write-reorder windows closed; the reviewer re-ran its reproduction and it now keeps the user's row. |

- **GitHub CI:** the repository has no CI workflows, so GitHub reports no checks. All results above come from local runs on a clean checkout of exactly the pushed commit.
- **Not verified:** real Drive outages (simulated only).
- **Not addressed in this PR:** the pre-existing D4. After a failed *automatic* carry-over save, there is no unsaved indicator; no data is lost.
