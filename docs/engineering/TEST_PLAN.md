# Test Plan

## Layers

| Layer | Tool | Location | What it proves |
|---|---|---|---|
| Static | `node --check`, `tests/support/lint.mjs` | `npm run lint` | Every inline `on*="fn("` handler resolves to a defined function; every external asset is SRI-pinned |
| Unit (financial) | `node:test` + `fast-check` | `tests/unit/finance.test.mjs` | Every F-ID vs hand vectors and the independent BigInt reference model; identities; metamorphic; rounding |
| Unit (logic) | `node:test` | `tests/unit/logic.test.mjs` | Due dates, alerts, validation, normalisation, persistence shape, carry-over ordering/idempotency, escaping, comparison |
| E2E | Playwright (Chromium), desktop 1280×720 + Pixel 7 mobile | `tests/e2e/*.spec.mjs` | Real UI flows with real DOM, DataTables, SheetJS; Drive and Google sign-in replaced by an in-memory fake (`fake-google.mjs`) |
| Coverage | raw V8 coverage merged by `tests/support/coverage.mjs` | `npm run test:coverage` | Executed bytes/lines of `script.js` |

**How unit tests run the real code:** `tests/support/load-app.mjs` evaluates the unmodified `script.js` in a Node `vm` context with minimal DOM stubs. No logic is copied into tests.

**Independence of expected values:** `tests/support/reference-model.mjs` re-derives the dashboard from README rules using BigInt paise and string parsing. It imports nothing from `script.js`.

**Fake Drive:** serves list/download/metadata/update/create, verifies the bearer token, supports injected latency, held requests (deterministic races) and injected failures. CDN libraries are fetched once then served from `tests/.cache` with SRI enforced by the browser.

**Determinism:** clock fixed at 4 Mar 2026 10:00 IST; `reducedMotion: 'reduce'`; races are forced with held requests, not sleeps.

## Coverage of the mission's scenario list (per workflow)

| Scenario | Where |
|---|---|
| Valid / invalid / missing / empty / boundary input | J-08, J-09, unit validation, edge cases |
| Duplicate submissions / rapid repeated actions | BUG-003, `submitAddRow` guard (code), BUG-017 |
| Save + refresh, edit + refresh | J-01 (reload restores from Drive), J-06 |
| Delete + refresh | J-02 (stored file checked) |
| Back/forward navigation | **N/A** — single page, no routes/history entries |
| Network interruption / API failure | J-05 (upload 503), unit carry-over failure |
| Session expiration | **Not tested** (needs real GIS) — OPEN-06 |
| Persistence / cross-feature consistency | J-01 (UI ↔ Drive JSON ↔ dashboard ↔ Excel), J-15 |
| Error recovery | J-05, J-04 conflict |
| Accessibility | BUG-016 (keyboard, Escape, roles); no axe scan (OPEN-04) |
| Responsive | entire E2E suite on desktop and mobile projects; page-overflow check in J-11 |
| Regression | BUG-* suite, backtested against baseline |

## Commands

```
npm install && npx playwright install chromium
npm run lint && npm run test:unit && npm run test:e2e
npm run test:coverage
```
