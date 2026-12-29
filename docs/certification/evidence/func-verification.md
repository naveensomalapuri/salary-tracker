# CERT-FUNC: adversarial verification notes

Verifier: an independent adversarial verifier, separate from the council. Commit e2a2bd5, branch audit/certification-2026-12-29, 2026-12-29.
Only the fake Google/Drive (tests/e2e/fake-google.mjs) was used. Real Google OAuth and Drive behaviour: **NOT VERIFIED**.
No repository file was changed except this one. Scratch probes are in /tmp/verify-func-probe/ (probe.spec.mjs, g/gap.spec.mjs). They ran with a scratch config on port 5451.

## 1. Re-run of the council's spec

Command:

    PLAYWRIGHT_JSON_OUTPUT_NAME=/tmp/func-verify.json PORT=5451 BROWSERS=all npx playwright test tests/e2e/cert-functional.spec.mjs --workers=3 --output=/tmp/pw-verify-FUNC --reporter=line,json

Result from the JSON stats: `{"expected":123,"skipped":7,"unexpected":0,"flaky":0}`. 21 tests have expectedStatus=failed. The line reporter printed "123 passed (7.2m), 7 skipped", and the exit code was 0.
**These numbers match the council's claim exactly:** 102 passed + 21 expected failures, 7 skipped.

The 21 expected failures add up as follows: CERT-FUNC-01 to 04 on 5 projects each (20), plus CERT-FUNC-05 on desktop-chromium (1).

Log lines from the re-run:

    [CERT-FUNC-03 mobile-chromium] master.json variable after double-click Add: ["Coffee"]
    [CERT-FUNC-03 desktop-chromium|desktop-firefox|desktop-webkit|mobile-webkit] ... []
    [CERT-FUNC-04 <all 5 projects>] master.json uploads after one double-click: 2
    [CF-PERF desktop-chromium] rows=5000 renderMs=29619 filterMs=886 editMs=204 deleteMs=29384
    [CF-PERF desktop-firefox] rows=1000 renderMs=20117 ... deleteMs=7996
    [CF-PERF desktop-firefox] rows=2000 renderMs=28415 ... deleteMs=62416
    [CF-PERF mobile-chromium] rows=2000 renderMs=16013 ... deleteMs=13904

## 2. Findings

A `test.fail` test passes whenever *any* assertion fails, including one that fails because of a broken selector. To rule that out, I re-proved each defect with a separate probe that only **logs** the real state and asserts nothing. Probe output on all 5 projects:

    [VP-1 <all 5>] monthRows=0 modalOpen=0 master=[] masterWrites=1     (CERT-FUNC-02)
    [VP-2 <all 5>] dialogLabel=First remaining=["Second"]                (CERT-FUNC-01)
    [VP-3 <all 5>] masterUploads=2                                       (CERT-FUNC-04)

| ID | Verdict | Severity | Notes |
|---|---|---|---|
| CERT-FUNC-02 | confirmed | P2 (kept) | Probe VP-1: after one double-click on Yes in "Delete Row", master.json loses "Gym", there is 1 master upload, and no question is left open. Code at script.js:2359-2389: the first `showConfirmModal` resolves, then the row is spliced, then a second `showConfirmModal` opens straight away in the same #confirmModal. The Yes listener is at script.js:3703 and has no guard. The write happens at once through `syncDeleteToMaster`, and Discard does not undo it. This is not documented as intended. The only thing lost is a template row (it can be re-added through Edit Master JSON), but it is a persistent write the user never agreed to, so P2 is calibrated. |
| CERT-FUNC-03 | confirmed | P3 (kept) | In my re-run, mobile-chromium again wrote "Coffee" to master.json; the other projects answered No. Code at script.js:2580-2592: the add modal closes and the confirm opens synchronously. The unwanted write is an addition, not a loss, and the result depends on the layout, so P3 is right. |
| CERT-FUNC-04 | confirmed | P3 (kept) | Probe VP-3 counted 2 uploads on all 5 projects. Code at script.js:1206-1229: there is no in-flight flag and the button is never disabled. The second queued call passes `fileChangedSince` because the first call updated `ed.rev`. Both uploads have the same content, so the harm is cosmetic (an extra revision and an extra toast). |
| CERT-FUNC-01 | confirmed | P3 (kept) | Probe VP-2: clicking the second row's Delete shows "First" and deletes "First". Code at script.js:963 keeps any `_id` that matches `^[\w-]+$` without checking for duplicates; script.js:2297 and 2360 use `find` by `_id`. The app cannot create duplicate ids itself: it builds ids from key+Date.now() (2565), key+Date.now()+random (810) or key+index+Date.now() (963). So this needs a hand-edited or copied file, and P3 is right. The confirm dialog does show the wrong name, which lets the user notice. |
| CERT-FUNC-05 | confirmed | P3 (kept) | My re-run gave 29.6 s to open and 29.4 s per delete at 5,000 rows on desktop-chromium. On Firefox, 1,000 rows took 20 s to open, and 2,000 rows took 62 s to delete one row. That is worse than the summary says ("Firefox 21-24 s to open 1,000 rows" leaves out the deletes). One personal month rarely has 1,000 or more rows in a section, so P3 is still calibrated, but the Firefox numbers should be recorded. Timings are noisy (3 workers). |

## 3. Spot-checks of the claims in "verified"

1. **CF-01 (line 57)**: strong. The expected strings are hand-written literals. I re-derived the dashboard total by hand: 100000 + 12 + 50 + 1234567.89 + 0.01 + 0.5 + 5 = 1,334,635.40, plus 1e12 gives 1,000,001,334,635.40, which is ₹10,00,00,13,34,635.40 in Indian grouping. This matches the test. The Drive content is also checked after Save.
2. **CF-07 (line 365)**: strong. The totals are hand-computed: 250.55 + 300.30 = 550.85, and 50000 − 550.85 = 49,449.15. The test asserts the Drive JSON (sno, _id, source, amount, status) and checks again after a reload.
3. **CF-16 (line 698)**: the totals are independent and correct (Σ = N/100·4950 + 0.01·N; final = Σ − 99.01; I re-derived these). Weakness: renderMs and deleteMs are never asserted, and the filter and edit budgets are 15 s, so this is a correctness test and **not** a performance gate. The council discloses this.
4. **CF-03 (line 155)**: good. It checks that `window.__xss` stays undefined and that no injected img, svg or script nodes exist, that every tab is visited, and that the crafted `_id` is regenerated. Two limits: payloads in the Excel export and in the restore path are not covered (the council lists these as NOT VERIFIED).
5. **CF-12 (line 532)**: weaker than its title says. The 10 `selectOption` calls are each awaited one after another, so this does not test racing changes, only a sequence of changes. The final state and the reconciliation are checked against independent literals (1,200 / 800 / 2,000).
6. **CF-02 (line 118)**: the expected display value is built with the browser's `toLocaleString('en-IN')` rather than the app's `fmt`. That is independent of the code under test, though it is not a hand literal.
7. **CF-05 (line 251)**: the Add double-click branch answers any open master question with No, so the Pixel 7 write to master.json would not make CF-05 fail. That case is covered separately by CERT-FUNC-03, so the gap is closed, but CF-05 on its own is weak for "Add".
8. **CF-11 (line 503)**: sound. It uses failNext, checks that no duplicate file is created, and confirms the edits are kept after a 503 and saved exactly once on retry.

None of the sampled tests are tautological: none compute an expected value by calling the function under test.

## 4. Gaps I probed (not found by the council)

- **VP-4**: double-click Apply in the month picker **while there are unsaved changes**. The council's CF-05 only tried this with no unsaved changes. Result: still March, `hasChanges=true`, and nothing was discarded on any of the 5 projects. **No defect.**
- **VP-6**: type a new amount, then click Save without leaving the field. Result: Drive got 275 on all 5 projects. **No defect.**
- **Suspected, not tested**: the same double-click problem as CERT-FUNC-02 and 03 could affect other flows that open a second confirm right after a click. Examples are the "File changed on Drive" conflict question during Save (script.js:1075) and Sign Out with unsaved changes (script.js:532). Save disables its button, and the conflict question only opens after a network round trip, so the risk looks low.
- The council did not re-run restore with adversarial backups, did not test Excel output with formula text, and did not test the month-picker year buttons. These are listed as NOT VERIFIED.

## NOT VERIFIED

- Real Google OAuth and Drive.
- Double-tap behaviour on real devices (only emulation was used).
- Performance on real phones.
