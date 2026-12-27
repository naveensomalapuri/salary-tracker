# Technical & Compliance Research — Architecture, Security, Payroll Domain

Date: 2026-12-27. Method: live web research (official/primary sources preferred) + reading `script.js`, `index.html`, `styles.css` and `docs/engineering/*`. No request was sent to the live site or to Google APIs; only public documentation was read. Search queries were generic (no project details).

Legend: **Verified** = stated by the linked source (fetched on 2026-12-27) or directly observed in this repo's code. **Opinion/inference** = engineering judgement. **Anecdotal** = third-party report, not an authoritative source. **Not verified** = could not confirm.

---

## 1. Financial calculation correctness

**Sources**
- **Verified.** `Number.prototype.toFixed` rounds the binary value that's actually stored, not the decimal you typed. MDN's examples: `(2.35).toFixed(1)` → `'2.4'`, but `(2.55).toFixed(1)` → `'2.5'`, because 2.55 is stored as a value just below 2.55 ([MDN toFixed](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/toFixed)).
- **Verified.** `Intl.NumberFormat` defaults to `roundingMode: "halfExpand"` ("ties away from 0"). It also supports `"halfEven"` (banker's rounding) and seven other modes ([MDN NumberFormat constructor](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat)).
- **Verified.** `Intl.NumberFormat.prototype.format()` accepts a string and "will use the exact value that the string represents, avoiding loss of precision" ([MDN format](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/format)).

**Compared with the code (Verified by reading `script.js`)**
- `toPaise()` parses the decimal string as written into integer paise and rounds half away from zero on the third decimal digit. No binary float multiply is involved. `sum`/`addMoney` add integer paise, so the integer-minor-units approach is already in place. Inputs are capped at `MAX_AMOUNT = 1e12` (₹1,00,000 crore), which keeps totals well below 2^53 paise.
- `fmt()` calls `round2` first and then `toLocaleString('en-IN', {min/max 2 fraction digits})`. The value is already rounded to 2 dp, so the formatter's own rounding mode makes no difference. Negatives are shown with a typographic minus.
- Half-away-from-zero matches `Intl`'s default `halfExpand`. **Opinion:** banker's rounding (`halfEven`) is the right choice for statistical aggregation of many already-rounded values. Here every amount is entered at paise precision and the sums are exact, so half-up is the expected and least surprising choice for a personal ledger. No change recommended.
- **Gap (Verified, low impact):** percentages such as `usedPct`, `savingsPct`, the category %, the comparison % and `emiPct` are floats displayed with `.toFixed(1)` or `.toFixed(0)`. These are subject to the binary-tie issue MDN documents (for example, a true 12.25% could show as 12.2%). Money is never affected; only the last displayed digit of a percentage can be. **Opinion:** fix with one helper, `pctText(x, dp)`, built on `Intl.NumberFormat('en-IN', {maximumFractionDigits: dp, roundingMode: 'halfExpand'})` applied to a ratio computed from integer paise. Alternatively, accept the gap and document it.
- **Gap (Verified):** the Excel export writes amounts as numbers with a ₹ format. That's fine because they come from `computeTotals`. Covered by test J-01 according to the formula register.

## 2. Privacy-first / local-first architecture

**Sources**
- **Verified.** Ink & Switch's "Local-first software" (Kleppmann, Wiggins, van Hardenberg, McGranaghan, 2019) lists seven ideals: no spinners; data not trapped on one device; network optional; seamless collaboration; "the long now"; security and privacy by default; and user ownership and control ([Ink & Switch](https://www.inkandswitch.com/essay/local-first/)).
- **Verified.** Actual Budget keeps a full copy of the budget on the device. Sync goes to a server in the background. Optional end-to-end encryption means "before your data leaves your device, it is encrypted using keys only you have." A lost encryption password cannot be recovered ([Actual: Sync & Data Safety](https://actualbudget.org/docs/getting-started/sync)).

**Assessment (Opinion/inference)**
- The app already scores well on ownership ("long now"): data is plain JSON in the user's own Drive and readable without the app, the app has no server, and the developer never sees the data. It also scores well on cross-device access through Drive.
- It doesn't meet "network optional" or "no spinners". Everything lives in memory until Save, and an offline device or a closed tab loses unsaved edits. Section 3 has the low-risk improvement for this.
- **Not recommended now:** CRDT-based merging, a sync server, or client-side encryption of the Drive files. Encryption adds key-loss risk (the warning Actual itself gives) and breaks the "readable JSON in my Drive" property. The current model, detecting conflicts and asking the user, is proportionate for a single user.

## 3. Reliable browser storage, drafts and crash recovery

**Sources**
- **Verified.** Storage is "best-effort" by default. `navigator.storage.persist()` asks for persistent storage, which is then evicted only by the user. Chromium and Safari grant or deny it automatically based on how the user interacts with the site; Firefox shows a prompt. Under storage pressure, browsers evict whole origins in LRU order. Safari, when cross-site tracking prevention is on, deletes script-written data for origins without interaction "in the last seven days of browser use." Web Storage is limited to roughly 5 MiB per origin, and writes beyond that throw `QuotaExceededError` ([MDN quotas & eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)).
- **Verified.** In private browsing, some browsers expose a `localStorage` with a quota of zero, and storage can be disabled while the object still exists ([MDN Using Web Storage](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API)).
- **Verified.** OWASP ASVS 5.0 requirement 14.3.3 (L2) says browser storage (localStorage, sessionStorage, IndexedDB, cookies) must not contain sensitive data, apart from session tokens. 14.3.1 (L1) says authenticated data should be cleared from client storage when the session ends ([ASVS V14](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x23-V14-Data-Protection.md)).
- **Verified.** GitHub Pages project sites are served at `<owner>.github.io/<repo>` ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages)). Every project site of the same owner therefore shares one origin, and with it the same `localStorage` and IndexedDB, because storage is scoped by origin, not by path (same-origin policy; [MDN](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)).

**Assessment**
- Current state (Verified): only the client ID, Drive IDs and theme are kept in `localStorage`. There's no financial data, which complies with ASVS 14.3.3. The only protection against losing unsaved edits is a `beforeunload` prompt, which mobile browsers often don't show when they kill a tab in the background (**Opinion**; well known, but not verified against a primary source here).
- **Recommended (Opinion), with a privacy trade-off:** an opt-in "Keep an unsaved-draft backup on this device" setting.
  - When there are unsaved changes, write `{fileId, month, baseModified/headRevisionId, payload, savedAt}` to `sessionStorage`, debounced. `sessionStorage` survives reloads and same-tab crash restores but is cleared when the tab closes. That limits exposure on shared devices.
  - Make `localStorage` or IndexedDB an explicit, opt-in "this is my personal device" choice. Clear the draft after a successful Save and on Sign-out (ASVS 14.3.1).
  - On the next load of the same `fileId`, offer "Restore unsaved changes from <time>?" and never auto-apply. If the Drive file changed since the draft's base revision, show the existing conflict prompt.
  - Because of the shared `github.io` origin, other pages under the owner's github.io origin can read a stored draft. Document this, or move to a custom domain later.
  - An opt-in persistent draft is a deliberate deviation from ASVS 14.3.3 and must be recorded as a documented risk decision.
- `navigator.storage.persist()` is **not needed** while only a short-lived draft is stored.

## 4. Google Drive API and Google Identity Services

**Scopes**
- **Verified.** `drive` is a **Restricted** scope ("view and manage all Drive files"). `drive.file` is **Non-sensitive** and gives per-file access to files the user opens with the app or shares with it through the Picker. `drive.appdata` is non-sensitive and covers app-private configuration. Google advises choosing "the most narrowly focused scope possible" and migrating from restricted scopes to `drive.file` ([Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)). ASVS 10.2.3 (L3) also asks for least-privilege scopes ([ASVS V10](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x19-V10-OAuth-and-OIDC.md)).
- **Code (Verified):** `SCOPES = 'https://www.googleapis.com/auth/drive'`, which is full Drive access (SECURITY_REVIEW OPEN-01).
- **Inference:** under `drive.file`, month files the app creates itself would stay accessible. But `master.json` and any month files created by hand or by an earlier client, plus the name search in `downloadMaster`, would need one-time Google Picker selection or re-creation. This is a medium-sized migration that needs an owner decision. It isn't a quick fix.

**Token client vs code flow; lifetime and refresh**
- **Verified.** The GIS token client uses the implicit grant and is popup-only ("only the dialog UX is supported"). "A user gesture triggers the token flow." If the user closes the window, the callback is never called. Access tokens are short-lived, and to get a new one you call `requestAccessToken()` "from a user-driven event such as a button press" ([Use token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)).
- **Verified.** Google recommends the authorization-code flow as "more secure", but it needs a backend to store refresh tokens. The implicit flow issues no refresh token ([Choose a model](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model)). Google's direct (non-GIS) implicit-redirect guide calls direct implicit use "strongly discouraged" ([JS implicit flow](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow)). ASVS 10.4.4 (L1, an authorization-server requirement) says the implicit grant "must no longer be used". This app can't satisfy that without a backend, so it is an accepted residual risk.
- **Verified.** The `TokenClientConfig` options include `error_callback`, which receives the types `popup_failed_to_open`, `popup_closed` and `unknown`. They also include `login_hint` and `prompt`, whose values are `''` (prompt only on first access), `none`, `consent` and `select_account` (the default) ([GIS JS reference](https://developers.google.com/identity/oauth2/web/reference/js-reference)).
- **Code gaps (Verified):**
  1. `initTokenClient` doesn't set `error_callback`, so a blocked or closed popup fails silently.
  2. On the first sign-in, `requestAccessToken` runs inside `script.onload`, after the GIS script has downloaded over the network, not inside the tap handler. The HTML spec says transient activation lasts "at most a few seconds" ([HTML §6.4.1](https://html.spec.whatwg.org/multipage/interaction.html#transient-activation-duration)), and `window.open` consumes it ([MDN User activation](https://developer.mozilla.org/en-US/docs/Web/Security/User_activation)). On a slow phone connection the popup may therefore be blocked.
  3. `ensureFreshToken()` calls `requestAccessToken` with no gesture after about 55 minutes, which Google's guidance says should be gesture-driven. It then polls for 8 seconds.

**Optimistic concurrency**
- **Verified.** The Drive v3 `files.update` reference documents no `If-Match`, ETag or other precondition header, and the v3 File resource has no `etag` field ([files.update](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update), [File resource](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)). The Drive error-handling guide doesn't mention 412 either ([Handle errors](https://developers.google.com/workspace/drive/api/guides/handle-errors)).
- **Anecdotal.** One third-party live probe reported that a mismatched `If-Match` was ignored ([PR](https://github.com/simiancraft/google-mcp-suite/pull/338)). **Conclusion:** atomic compare-and-swap is **not verified** for Drive v3. Read-compare-write, which the app already does, is the best that's available, and a small race window remains.
- **Verified.** `modifiedTime` is a *writable* field ("the last time the file was modified by anyone"). `headRevisionId` ("ID of the file's head revision", binary files only), `md5Checksum` and `version` ("monotonically increasing … reflects every change made to the file on the server") are output-only ([File resource](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)). **Inference:** comparing `headRevisionId` (or `md5Checksum`) is a more robust change detector than `modifiedTime`. `version` also changes on metadata-only edits, which would cause false conflicts.

**Revisions and backup**
- **Verified.** Non-head revisions of binary files are "typically preserved for 30 days" and can be purged sooner once a file has 100 unpinned revisions. `keepRevisionForever=true` on `files.update` pins the new head revision, with a limit of 200 pinned revisions per file ([Manage revisions](https://developers.google.com/workspace/drive/api/guides/manage-revisions), [files.update](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update)). **Inference:** pinning on every save would hit that limit (each save is one revision). Better to pin only on an explicit "Close month / keep snapshot" action, or simply document Drive's "Manage versions".

**Rate limits, backoff, upload type**
- **Verified.** Retry 403 `rateLimitExceeded`/`userRateLimitExceeded`, 429, and 500/502/503/504 with exponential backoff `min((2^n)+random_ms, max)`, where the jitter is up to 1,000 ms and the maximum is typically 32–64 s ([Handle errors](https://developers.google.com/workspace/drive/api/guides/handle-errors), [Usage limits](https://developers.google.com/workspace/drive/api/guides/limits)). **Code (Verified):** there is no retry or backoff. `driveDownloadText` repeats the request with `acknowledgeAbuse=true` after *any* failure, including 401, 429 and 5xx.
- **Verified.** Multipart upload is for files of 5 MB or less ("small enough to re-upload in full if the connection fails"). Resumable upload is for files over 5 MB or unreliable networks, at the cost of one extra request ([Manage uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads)). **Inference:** month JSON files are tiny, so multipart, the current approach, is correct.

**Phone sign-in: "400. That's an error. The server cannot process the request because it is malformed"**

| # | Candidate cause | Evidence | Status / confidence |
|---|---|---|---|
| A | **The GIS popup opens as a separate tab on mobile and can't hand the token back to the page** (opener lost, storage partitioning, tab discarded and restored) | Google: the token client is popup-only ([doc](https://developers.google.com/identity/oauth2/web/guides/use-token-model)). Two independent projects report GIS popups failing on phones; one got exactly a "400 malformed request" on `accounts.google.com` when the popup opened as a separate tab on phones, while desktop worked, and fixed it by using a redirect flow on mobile ([PR 1](https://github.com/Nexper-in/nexper-app/pull/13), [PR 2](https://github.com/Stodulski/vibe/pull/64)) | Anecdotal; matches the symptom (desktop OK, phone fails). **Most likely: medium confidence** |
| B | The popup is blocked because `requestAccessToken` runs after the async script load (code gap 2 above); the user then opens the blocked popup from Chrome's prompt, losing context | Verified code path + HTML spec on activation duration | Mechanism verified; the step from a blocked popup to a 400 page is **speculative**. Medium-low |
| C | Opened inside an in-app browser (Gmail, WhatsApp or Instagram WebView) | Google policy forbids embedded user-agents ([policy](https://developers.google.com/identity/protocols/oauth2/policies)). The documented error there is `disallowed_useragent` ([doc](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow)), but PR 1 reports a 400 in WhatsApp/Instagram | Verified policy; low-medium. Easy to rule out (does it fail when opened directly in Chrome?) |
| D | Stale or corrupt Google cookies, several signed-in accounts, browser cookie blocking | Community reports of the same 400 text fixed by allowing cookies or using a clean profile ([Brave thread](https://community.brave.app/t/google-400-thats-an-error-the-server-cannot-process-the-request-because-it-is-malformed-it-should-not-be-retried-that-s-all-we-know/377465)) | Anecdotal; low-medium. Test: Chrome Incognito on the phone |
| E | Client ID problem | Wrong origin or client produces documented `origin_mismatch`/`invalid_client` errors, not this page ([doc](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow)). Desktop works with the same origin and build. **But** the client ID can be overridden per device in Settings (`localStorage st_client_id`), so a stale value on the phone is possible | Low; cheap to check (Settings → compare the value with desktop) |

**Fixes, in order (Opinion):**
1. **User-side triage:**
   - Open the URL directly in Chrome, not from a messaging app.
   - Try Chrome Incognito.
   - Check Settings → Client ID on the phone.
   - Clear site data for accounts.google.com.
2. **Code (S):**
   - Load the GIS script on page load, not on the first tap.
   - Call `initTokenClient` once and call `requestAccessToken()` *synchronously* inside the button click.
   - Add an `error_callback` that shows "Pop-up blocked — tap Sign in again".
   - When the token expires, show a "Session expired — tap to continue" button instead of opening a popup without a gesture.
3. **If it still fails on mobile (M):** add a redirect-based fallback for phones. Note that Google calls direct implicit-redirect use "strongly discouraged", and the GIS code-client redirect mode needs a backend to exchange the code. This makes it an owner decision, not a quick fix.

## 5. OWASP ASVS 5.0: applicability and gaps

Chapters ([ASVS 5.0 repo](https://github.com/OWASP/ASVS/tree/master/5.0/en)) relevant to a static SPA holding an in-memory OAuth token and financial data: V1 Encoding, V3 Web Frontend, V10 OAuth, V14 Data Protection, V15 Secure Coding (dependencies), V16 Logging/Errors.

| Req (level) | Requirement (summarised) | App status |
|---|---|---|
| 1.2.1 / 1.2.3 (L1) | Context-aware output encoding for HTML, attributes and JS ([V1](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x10-V1-Encoding-and-Sanitization.md)) | Done through `escHtml`/`escAttr` and the `_id` whitelist (SECURITY_REVIEW). Fragile because of `innerHTML` templates plus inline `onclick` |
| 3.4.3 (L2) | CSP with `object-src 'none'`, `base-uri 'none'` and an allowlist or nonces ([V3](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x12-V3-Web-Frontend-Security.md)) | **Gap (Verified): no CSP at all.** GitHub Pages can't set headers, so only `<meta http-equiv>` is possible. MDN: meta CSP "does not support all CSP features" ([MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)), and `frame-ancestors` "is not supported in the `<meta>` element" ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)). Inline event handlers are blocked unless `'unsafe-inline'` is allowed |
| 3.4.6 (L2) | `frame-ancestors` (anti-clickjacking) | Gap; not achievable on GitHub Pages (header-only) |
| 3.6.1 (L3) | External assets static, versioned and SRI-protected | **Met** (sha384 SRI on all 6 CDN assets). GIS `gsi/client` is unversioned and can't take SRI, which is an accepted exception to document |
| 10.2.3 (L3) | Least-privilege scopes | Gap: full `drive` scope |
| 10.4.4 (L1, AS-side) | No implicit grant | Not achievable without a backend; accepted residual risk |
| 14.2.1 (L1) | No tokens in URLs | Met: bearer token in the `Authorization` header |
| 14.3.1 / 14.3.3 | Clear client data at session end; no sensitive data in browser storage | Met: data lives in memory only, and sign-out calls `resetData` and revokes the token |
| 16.5.1 (L2) | Generic error messages, no token leakage ([V16](https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md)) | Mostly met. `Upload failed: <status> <response body>` toasts include the raw Drive error body; keep these short |
| V15 (dependencies) | Keep components free of known vulnerabilities | SheetJS 0.18.5 predates the fixes for CVE-2023-30533 (fixed in 0.19.3, parsing only; export-only use unaffected per [SheetJS advisory](https://cdn.sheetjs.com/advisories/CVE-2023-30533)) (see also [NVD](https://nvd.nist.gov/vuln/detail/CVE-2023-30533), [GHSA](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6)) and CVE-2024-22363 (ReDoS, reported fixed in 0.20.2; seen only in search results and secondary sources, primary advisory not fetched, so **not verified**). Newer builds are distributed from `cdn.sheetjs.com`, not npm or cdnjs (Anecdotal / secondary) |

**Recommended meta CSP (Opinion; must be tested against GIS, Drive and the CDNs):** `default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client https://code.jquery.com https://cdn.datatables.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://cdn.datatables.net https://accounts.google.com/gsi/style; connect-src https://www.googleapis.com https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`.
- `'unsafe-inline'` is needed until the inline `onclick` handlers are removed. Even with it, the policy blocks exfiltration of data or the token to arbitrary hosts (`connect-src`) and blocks script loading from unlisted origins. That's a real gain.

## 6. WCAG 2.2: code-relevant criteria

Criterion texts are taken from [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (Verified). App status is based on reading `styles.css`/`script.js` (Verified, static reading only).

- **2.4.11 Focus Not Obscured (Minimum), AA:** a focused component must not be "entirely hidden due to author-created content". The app has a sticky header (`position:sticky; top:0`) and a fixed bottom bar (`position:fixed; bottom`). **Risk:** focus moved by keyboard could land underneath either one. **Fix (S):** add `html{scroll-padding-top:<header h>; scroll-padding-bottom:<bar h>}`.
- **2.5.7 Dragging Movements, AA:** no drag interactions were found (`grep drag` returned nothing). Pass.
- **2.5.8 Target Size (Minimum), AA:** targets must be at least 24×24 CSS px unless an exception applies. Controls use `--control-h` and min-heights of 38–52 px; a few icon elements are exactly 24 px or 20 px. **Action:** audit the icon-only buttons in Playwright at a 360 px width.
- **3.3.7 Redundant Entry, A:** the add-row form re-uses master dropdown options, and month carry-over pre-fills rows. Likely pass.
- **3.3.8 Accessible Authentication (Minimum), AA:** authentication is delegated to Google; the app has no password field and no puzzle. Pass from the app's side.

## 7. Indian payroll and tax: authoritative sources only

The app computes **no** tax or payroll figures (Verified: `FINANCIAL_FORMULA_REGISTER.md`, "Payroll & tax"). The following is recorded strictly from official sources.

- **Verified (incometax.gov.in, AY 2026-27 = FY 2025-26, individuals under 60)** ([Salaried Individuals AY 2026-27](https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1)):
  - **New regime (s.115BAC):** up to ₹4,00,000 nil; 4–8 L 5%; 8–12 L 10%; 12–16 L 15%; 16–20 L 20%; 20–24 L 25%; above ₹24,00,000 30%.
  - **Old regime:** up to ₹2,50,000 nil; 2.5–5 L 5%; 5–10 L 20%; above ₹10 L 30%.
  - **Rebate u/s 87A:** new regime up to ₹60,000 for income up to ₹12,00,000; old regime ₹12,500 up to ₹5,00,000.
  - **Surcharge:** 10/15/25% above ₹50 L, ₹1 Cr and ₹2 Cr; above ₹5 Cr it is 25% (new) or 37% (old).
  - **Cess:** health and education cess of 4%.
  - Since AY 2024-25 the new regime is the default and individuals can opt out each year.
- **Not verified:** the salaried standard-deduction amount. The fetched page didn't state it, so it isn't recorded here.
- **Verified (search snippet of an official PIB/incometax.gov.in source; page not fetched in full):** the **Income-tax Act, 2025 came into force on 1 April 2026**, replacing the 1961 Act and introducing the "tax year" concept. FY 2025-26 income is still assessed under the 1961 Act ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2248005&reg=48&lang=2), [incometax.gov.in FAQ](https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/objective-and-scope-new-act-faq)). **Not verified:** the slab table for Tax Year 2026-27. The Finance Bill 2026 memorandum returned HTTP 403 and couldn't be read.
- **Verified (EPFO):** the employee contributes 12% of basic wages + dearness allowance + retaining allowance, and the employer contributes 12%. A 10% rate applies to certain establishments ([EPFO FAQ](https://www.epfindia.gov.in/site_en/FAQ.php), [EPFO contribution rates PDF](https://www.epfindia.gov.in/site_docs/PDFs/MiscPDFs/ContributionRate.pdf)).
- **Verified (Ministry of Labour / PIB):** the four Labour Codes came into force on 21 Nov 2025. Under the Code on Social Security the "wages" definition includes a 50% add-back rule that affects PF and gratuity bases ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2192463&reg=48&lang=2), [MoLE FAQ](https://www.labour.gov.in/static/uploads/2026/03/a4ccf4c6d97c4f1f36a6d83f8c64213d.pdf)).
- **Verified (Constitution Art. 276(2), secondary host):** professional tax is levied by states and capped at ₹2,500 per person per year. Rates and slabs vary by state ([constitutionofindia.net](https://www.constitutionofindia.net/articles/article-276-taxes-on-professions-trades-callings-and-employments/)).

**Recommendation: a tax/payroll calculator is NOT in scope (Opinion, high confidence).** The evidence above shows:
- slabs that change every year (the AY 2025-26 and AY 2026-27 tables differ);
- a change of statute in 2026, with two Acts running in parallel;
- a new statutory wage definition from Nov 2025;
- state-specific professional tax;
- regime choice, surcharge with marginal relief, and age bands.

A wrong figure in a finance app is a correctness defect that users may act on, and there is no maintainer to update it each February. If ever wanted, the safe version is "user enters their own deductions (PF, PT, TDS) as rows", which is already possible, plus links to the official [Income Tax calculator](https://www.incometax.gov.in/iec/foportal/) and to EPFO.

---

## Recommendations for this app (ranked)

| # | Change | Benefit | Evidence | Size | Risk | Tests that prove it |
|---|---|---|---|---|---|---|
| 1 | **Fix the sign-in gesture path.** Preload GIS on page load; create the token client once; call `requestAccessToken()` synchronously in the click handler; add `error_callback` with a clear toast; replace gesture-less `ensureFreshToken` popups with a "Session expired — tap to continue" button that also keeps unsaved edits | Likely fixes or reduces mobile sign-in failures; no silent failures | [token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [JS ref](https://developers.google.com/identity/oauth2/web/reference/js-reference), [HTML activation](https://html.spec.whatwg.org/multipage/interaction.html#transient-activation-duration) | S | Low | Unit (vm sandbox, mocked `google.accounts.oauth2`): `requestAccessToken` is called in the same tick as the click; `error_callback` `popup_failed_to_open` shows a toast; an expired token shows the button and `data` is unchanged. Manual: Android Chrome |
| 2 | **Conflict check on `headRevisionId` (fallback `md5Checksum`) instead of `modifiedTime`**, plus a re-check right after upload | Detects other-device edits even when `modifiedTime` is unreliable; no false positives from metadata-only changes | [File resource](https://developers.google.com/workspace/drive/api/reference/rest/v3/files) | S | Low | Unit: mocked metadata with the same time but a different revision → prompt; same revision → no prompt; legacy files without the field → falls back to `modifiedTime` |
| 3 | **Retry with exponential backoff + jitter** for 429, 403 rate-limit and 5xx only; stop retrying `acknowledgeAbuse` on 401/429/5xx | Resilience on flaky mobile networks; follows Google's guidance | [Handle errors](https://developers.google.com/workspace/drive/api/guides/handle-errors), [Limits](https://developers.google.com/workspace/drive/api/guides/limits) | S | Low (writes are full-file PUT-like PATCHes, so they are idempotent) | Unit with fake timers: 503,503,200 → success after 2 retries; 404/400 → no retry; max-attempts cap |
| 4 | **Meta Content-Security-Policy** (allowlist above, `object-src 'none'`, `base-uri 'none'`, tight `connect-src`) | Limits the impact of any future XSS (token and data exfiltration) | ASVS 3.4.3; [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) | S | Medium (could block GIS or the CDNs if wrong) | Playwright: no `securitypolicyviolation` events during the full E2E suite; a lint test that the meta tag exists; manual sign-in on desktop and Android |
| 5 | **Opt-in unsaved-draft backup** (`sessionStorage` by default, cleared on save and sign-out, restore offered and never automatic, tied to `fileId` + base revision) | Prevents losing edits after a mobile tab kill or crash | [MDN storage](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria); ASVS 14.3.1/14.3.3 | M | Medium (privacy on shared devices; must be off by default for `localStorage`) | Unit: draft written on edit, cleared on save and sign-out, ignored for another `fileId`, conflict prompt when the base revision differs, `QuotaExceededError` handled |
| 6 | **WCAG 2.4.11 `scroll-padding`** for the sticky header and fixed bar; **2.5.8** audit of icon-only buttons | Keyboard and small-screen usability | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | S | Low | Playwright: tab through the sheet at 360×740 and assert the focused element's rect isn't fully covered; every button ≥ 24×24 or meets the spacing exception |
| 7 | **Percent display helper** (`Intl.NumberFormat` with explicit `roundingMode`) | Removes the binary-tie inconsistency in the last digit of percentages | [MDN toFixed](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/toFixed), [MDN NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat) | S | Low | Unit: 12.25 → "12.3", 2.55 → "2.6", 0 and null cases; existing F-10/F-11/F-13/F-21 tests still pass |
| 8 | **Upgrade SheetJS** to a current build from the vendor CDN, with SRI | Clears known CVEs from the dependency report | [SheetJS advisory](https://cdn.sheetjs.com/advisories/CVE-2023-30533) | S | Low-medium (API compatibility) | The J-01 export reconciliation test passes unchanged; the SRI lint passes |
| 9 | **Decide on `drive.file` migration** (Picker for `master.json` and existing files) | Least privilege, and a non-sensitive scope instead of a restricted one | [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) | M-L | Medium (existing files become invisible until picked) | E2E with a mocked Picker; a migration checklist; owner approval required first |

**Explicitly NOT recommended**
- **Tax/payroll calculator:** statutory rules change yearly and the statute itself changed in 2026; the risk of wrong figures and the maintenance burden are both high (section 7).
- **A backend (BFF/code flow) just to obtain refresh tokens:** it would contradict the no-server privacy model, and adds hosting, secrets and cost. Revisit only if mobile sign-in can't be fixed any other way.
- **Relying on `If-Match`/ETags for Drive writes:** not documented for v3 and reportedly ignored (section 4).
- **`keepRevisionForever` on every save:** hits the 200-pinned-revision limit; pin only explicit snapshots, if at all.
- **Persisting financial data in `localStorage`/IndexedDB by default, or `navigator.storage.persist()`:** conflicts with ASVS 14.3.3, the shared-device risk, and the shared `github.io` origin.
- **Client-side encryption of Drive files or CRDT sync:** key-loss risk and complexity out of proportion for a single user.
- **Resumable uploads:** the files are far below 5 MB, so multipart is the documented fit.
- **Switching to banker's rounding for money:** inputs are paise-exact and half-up matches `Intl`'s default and users' expectations.

---

## Sources (all accessed 2026-12-27)

1. MDN — Number.prototype.toFixed — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/toFixed
2. MDN — Intl.NumberFormat() constructor — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat
3. MDN — Intl.NumberFormat.prototype.format — https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/format
4. Ink & Switch — Local-first software — https://www.inkandswitch.com/essay/local-first/
5. Actual Budget — Sync & Data Safety — https://actualbudget.org/docs/getting-started/sync
6. MDN — Storage quotas and eviction criteria — https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
7. MDN — Using the Web Storage API — https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API
8. MDN — Same-origin policy — https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy
9. GitHub Docs — About GitHub Pages — https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages
10. Google — Choose your Google Drive API scopes — https://developers.google.com/workspace/drive/api/guides/api-specific-auth
11. Google — Using the token model — https://developers.google.com/identity/oauth2/web/guides/use-token-model
12. Google — Choose a user authorization model — https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model
13. Google — Google Account Authorization JavaScript API reference — https://developers.google.com/identity/oauth2/web/reference/js-reference
14. Google — OAuth 2.0 for Client-side Web Applications — https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow
15. Google — OAuth 2.0 Policies — https://developers.google.com/identity/protocols/oauth2/policies
16. Google — Drive v3 files.update — https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update
17. Google — Drive v3 File resource — https://developers.google.com/workspace/drive/api/reference/rest/v3/files
18. Google — Manage file revisions — https://developers.google.com/workspace/drive/api/guides/manage-revisions
19. Google — Resolve errors (Drive) — https://developers.google.com/workspace/drive/api/guides/handle-errors
20. Google — Usage limits (Drive) — https://developers.google.com/workspace/drive/api/guides/limits
21. Google — Upload file data — https://developers.google.com/workspace/drive/api/guides/manage-uploads
22. WHATWG HTML — User activation (transient activation duration) — https://html.spec.whatwg.org/multipage/interaction.html#transient-activation-duration
23. MDN — User activation — https://developer.mozilla.org/en-US/docs/Web/Security/User_activation
24. GitHub PR (anecdotal) — mobile GIS popup 400 — https://github.com/Nexper-in/nexper-app/pull/13
25. GitHub PR (anecdotal) — GIS popup blank page on mobile — https://github.com/Stodulski/vibe/pull/64
26. GitHub PR (anecdotal) — Drive If-Match probe — https://github.com/simiancraft/google-mcp-suite/pull/338
27. Brave Community (anecdotal) — Google 400 malformed — https://community.brave.app/t/google-400-thats-an-error-the-server-cannot-process-the-request-because-it-is-malformed-it-should-not-be-retried-that-s-all-we-know/377465
28. OWASP ASVS 5.0 chapter index — https://github.com/OWASP/ASVS/tree/master/5.0/en
29. OWASP ASVS 5.0 V1 — https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x10-V1-Encoding-and-Sanitization.md
30. OWASP ASVS 5.0 V3 — https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x12-V3-Web-Frontend-Security.md
31. OWASP ASVS 5.0 V10 — https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x19-V10-OAuth-and-OIDC.md
32. OWASP ASVS 5.0 V14 — https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x23-V14-Data-Protection.md
33. OWASP ASVS 5.0 V16 — https://raw.githubusercontent.com/OWASP/ASVS/master/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md
34. MDN — Content Security Policy guide — https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
35. MDN — CSP frame-ancestors — https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors
36. SheetJS — CVE-2023-30533 advisory — https://cdn.sheetjs.com/advisories/CVE-2023-30533
37. NVD — CVE-2023-30533 — https://nvd.nist.gov/vuln/detail/CVE-2023-30533
38. GitHub Advisory — GHSA-4r6h-8v6p-xvw6 — https://github.com/advisories/GHSA-4r6h-8v6p-xvw6
39. W3C — WCAG 2.2 — https://www.w3.org/TR/WCAG22/
40. Income Tax Department — Salaried Individuals for AY 2026-27 — https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1
41. Income Tax Department — Objective and scope of the New Act FAQs — https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/objective-and-scope-new-act-faq
42. PIB — Income-tax Act, 2025 comes into force (1 April 2026) — https://www.pib.gov.in/PressReleasePage.aspx?PRID=2248005&reg=48&lang=2
43. India Budget — Finance Bill 2026 memorandum (HTTP 403, not read) — https://www.indiabudget.gov.in/doc/memo.pdf
44. EPFO — FAQ — https://www.epfindia.gov.in/site_en/FAQ.php
45. EPFO — Present rates of contribution — https://www.epfindia.gov.in/site_docs/PDFs/MiscPDFs/ContributionRate.pdf
46. PIB — Four Labour Codes made effective — https://www.pib.gov.in/PressReleasePage.aspx?PRID=2192463&reg=48&lang=2
47. Ministry of Labour — Additional FAQs on Labour Codes (16.03.2026) — https://www.labour.gov.in/static/uploads/2026/03/a4ccf4c6d97c4f1f36a6d83f8c64213d.pdf
48. Constitution of India, Article 276 (secondary host) — https://www.constitutionofindia.net/articles/article-276-taxes-on-professions-trades-callings-and-employments/
