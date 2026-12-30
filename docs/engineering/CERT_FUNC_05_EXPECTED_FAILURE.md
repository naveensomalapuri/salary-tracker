# CERT-FUNC-05 — "Expected to fail, but passed" on fast machines

**Test:** `tests/e2e/cert-functional.spec.mjs` — CERT-FUNC-05, desktop Chromium only.

**What it records:** a known performance limitation. A section with 5,000 rows (the restore
limit) takes more than 10 s to open, and more than 10 s per delete, because every row renders
about 5 dropdowns of 25–30 options and each delete re-renders the whole sheet. The test is marked
`test.fail(...)`: it asserts open < 10 s and delete < 10 s and is *expected* to fail.

**The mismatch:** whether it "fails as expected" depends on how fast the machine is.

| Machine | Open 5,000 rows | Delete one | Test outcome |
|---|---|---|---|
| GitHub CI runner (`main`, run 52757537654) | 20.8 s | 21.0 s | Fails as expected → counted as a pass |
| Developer Mac (rename branch, 30 Dec 2026) | 8.3 s | 8.9 s | Under 10 s → "Expected to fail, but passed" → counted as a failure |

Earlier local measurements: `main` 7.0–7.5 s open / 7.6–7.8 s delete, and the same on the
Next Month sync branch. So the local "failure" appears on `main` too and is not caused by any
recent change. CI is not affected.

**Not changed:** the test and its 10 s threshold were left as they are. Loosening or removing them
to get a clean local run would hide a real limitation.

**Possible follow-up (separate change, needs approval):** make the marker independent of machine
speed — for example, compare against a measured baseline on the same machine, or only enforce it in
CI — or fix the underlying slowness (render rows lazily, or delete without a full re-render).
