# Security & Privacy Review

Defensive review only, local environment, synthetic data. No real account, token or financial record was used.

## Trust model

Single-user, client-only app. The user's browser holds a Google OAuth access token (memory only) and talks directly to Google Drive. There is no server, so there is no server-side authorisation; **user-data isolation is enforced by Google Drive ACLs** (a user can only open files their account can access). Untrusted input = contents of Drive JSON files (month files, master.json — editable by anyone with write access to them) and values typed into the UI.

| Area | Finding | Status |
|---|---|---|
| Authentication | Google Identity Services token client; no passwords handled | OK |
| Session | Token in a JS variable (not localStorage/cookies); refreshed 5 min early; revoked on sign-out | OK; refresh path not testable offline (OPEN-06) |
| Authorization scope | `https://www.googleapis.com/auth/drive` = full Drive access | **OPEN-01 (P2)** — least-privilege would be `drive.file`; needs product decision |
| Data at rest (client) | localStorage holds only client id, master id, folder id, theme | OK — no financial data |
| Secrets | OAuth **client id** is public by design (not a secret); no client secret/API key in repo | OK |
| Personal data in repo | Owner's name and default Drive IDs in HTML/JS/README | OPEN-05 (privacy, not a credential) |
| XSS — stored data | Every row field rendered via `innerHTML` is passed through `escHtml`/`escAttr`; `escAttr` previously escaped only `"` (BUG-014, fixed — now escapes `& < > "`) | Fixed; unit + E2E test with `<b>`/`&amp;` payloads |
| XSS — inline handlers | Row `_id` is interpolated into `onclick`; `loadDataFromObject` replaces any `_id` not matching `^[\w-]+$` | OK; unit test with `x');alert(1);//` |
| XSS — confirm/toast | Labels escaped before `showConfirmModal`; toast escapes | OK |
| Drive query injection | Query strings built from month names (constants) and the folder id from Settings (user's own input) | Low — self-only; no other user's input reaches it |
| CSRF | Not applicable: no cookies/session server; Drive calls use bearer tokens | N/A |
| Supply chain | 6 CDN assets had no SRI (SEC-01) | **Fixed** — sha384 SRI + `crossorigin`; lint enforces; Chromium verified hashes during all E2E runs |
| Dependency vulns | Runtime: SheetJS 0.18.5 has advisories affecting *parsing*; app only writes (OPEN-02). Dev deps: `npm audit` → 0 vulnerabilities | Documented |
| Error leakage | Error toasts show Drive HTTP messages (no tokens or data); `console.error` logs errors locally only | OK |
| Data loss / integrity | Save overwrites whole file with optimistic `modifiedTime` conflict check; race-condition data loss fixed (BUG-002/003/004/005) | Fixed |
| Malformed input files | A malformed section crashed rendering (BUG-018) | Fixed (shape validation) |
| CSP | None (inline handlers) | OPEN-07 |
| Backup / recovery | Relies on Drive's own version history; the app keeps none | Recommendation: document Drive "Manage versions" for recovery |

**Security status:** no known critical vulnerabilities; one P2 least-privilege item open (OPEN-01).
