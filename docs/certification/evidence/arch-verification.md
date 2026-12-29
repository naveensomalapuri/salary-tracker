# Adversarial verification of the Technical Integrity council findings (CERT-ARCH-*), 2026-12-29

These notes come from an independent verifier. The verifier made no changes to the app, the tests or the docs. `script.js` and `index.html` are identical to `e2a2bd5`: `git diff --stat e2a2bd5 -- script.js index.html` was empty when checked. The working-tree HEAD was 4131e27.

## 1. Re-run

Command:

`PORT=5752 npx playwright test tests/e2e/cert-performance.spec.mjs --project=desktop-chromium --project=mobile-chromium --workers=2 --output=/tmp/pw-verify-ARCH`

- **Result:** 24 tests, **21 passed, 3 skipped, 0 failed**. Exit code 0, about 2.9 min. The load average was about 2.4, so the machine was much less loaded than during the council's runs.
- **Skips:** the skips are by design. Both CERT-ARCH-1 tests are desktop-only, and one other test is skipped on mobile.
- **Log:** `/tmp/pw-verify-ARCH.log`.
- **Side effect:** `CERT_PERF_DIR` was not set, so the spec wrote its results to the default location, `test-results/cert-perf-{desktop,mobile}-chromium.json`. That folder is gitignored.

The 4 `test.fail` tests pass on *any* failure, so the verifier checked the values each test recorded before its failing assertion. The failures come from the intended assertion:

| Test | Recorded values | Council's figures |
|---|---|---|
| CERT-ARCH-1, sheet visits | heap 13.9 → 66.5 → 118.4 MB; window resize 2 → 42, scroll 1 → 21 | 13.8 → 66.6 → 118.7 (run 3) |
| CERT-ARCH-1, row deletions | resize 2 → 12, scroll 1 → 6 | |
| CERT-ARCH-2 | 180,300 `find` predicate calls on desktop, and the same on mobile-chromium | |
| CERT-ARCH-3 | 600 full scans for 300 rows on desktop, and the same on mobile | |

## 2. Per-finding verdicts

### CERT-ARCH-1: CONFIRMED, P2 kept

- **Code:** script.js:2148 replaces `#content`. The only `destroy()` in the file is script.js:2167, and it only runs when the same element is already enhanced. A freshly rendered table never is.
- **Why the memory is kept:** DataTables 1.13.6 drops the old settings object when a table with the same id is created (`dt.settings=1` in `arch-leak-probe.txt`). The window handlers it bound, however, are never removed, and they keep the detached table alive.
- **Over-statement in the doc:** "plan/history refreshes" do not re-render sheets. script.js:2727, 3039 and 3574 only re-render `insights` and `accounts`.
- **What does re-render a sheet:** tab visits, delete (2390), month loads, and resizes across the mobile/desktop breakpoint (2267).

### CERT-ARCH-2: CONFIRMED, P3

- The `find`-per-row lookups are at script.js:2084, 2089 and 2107.
- The input has no debounce (2067).
- The 180,300 calls equal the hand-computed Σ(i+1) exactly.

### CERT-ARCH-3: CONFIRMED, P3

The call chain is `selectOptions` → `colOpts` → `accountOptionList` (script.js:2016, 2841, 2829). The list is rebuilt for each account cell, and the re-run recorded 600 full scans for 300 rows.

### CERT-ARCH-4: CONFIRMED, P3

- `fake-google.mjs:210` installs `setFixedTime`.
- `perf.spec.mjs:45-46` only records DCL and load when they are `> 0`, and line 54 only records heap when it is not null.
- Both committed `perf-v1-baseline.json` and `perf-v2.json` contain `"js_heap_mb_1500_rows": null` and have no DCL or load keys.

### CERT-ARCH-5: CONFIRMED, P3

- `mutate.py` counts lines that contain `✘`.
- The `e2a2bd5` tree contains no `test.fail` tests (checked with `git grep`), so the 48/48 score is not inflated by this specific bug.

## 3. Spot-checks of claims in the docs

1. **"48/48 CAUGHT, exit 0, 2 h 07 min":** matches `arch-mutation.txt` (48 CAUGHT lines, `exit=0`, 2:06:40).
2. **Leak 13.8 → 66.6 → 118.7 MB and handlers 2 → 42:** matches run 3 (`arch-cert-perf-run3-desktop-chromium.json.txt`). The probe file has slightly different values (13.7 / 66.4 / 118.4), which is acceptable.
3. **Sheet HTML 1,266 / 10,474 ms and filter 869 ms:** matches the medians in `arch-perf-summary-desktop-chromium.txt`.

## 4. Weak evidence and gaps

1. **The mutation score is weakly evidenced.**
   - 12 of the 48 mutants were "caught" by exactly one E2E failure and no unit failure (lines 4-7, 23, 24, 28, 31, 38, 41, 46 and 48).
   - The run happened at load averages of 25 to 266.
   - `mutate.py` does not record *which* test failed.
   - No baseline run of the unmutated code in the same conditions is recorded.

   A load-induced flaky failure therefore counts as a kill. This is the same root cause as CERT-ARCH-5: glyph counting instead of attributing each failure to a test. Up to 12 of the kills are unverified.
2. **`test.fail` hides how a test fails.** A `test.fail` test also passes on a timeout or an unrelated error. Once CERT-ARCH-1..3 are fixed, the markers must be removed. Until then, a broken setup inside these tests goes unnoticed. The re-run confirmed the intended failure only by looking at the recorded values.
3. **The leak has a CPU cost as well as a memory cost.** Each scroll and resize event runs every stale FixedHeader/scrollX handler (21 scroll handlers after 21 visits). This was not measured, but it raises the cost of CERT-ARCH-1 beyond memory.
