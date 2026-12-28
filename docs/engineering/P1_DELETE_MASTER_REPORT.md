# P1 — "master.json not found" when deleting a row

Branch: `fix/delete-master-not-found` (from `main` @ 7436d81). Not pushed, merged or deployed.
All Drive behaviour below was exercised against a **fake Google Drive** in the browser tests; it
is evidence about the app's code, **not proof of real Google Drive behaviour**.

## 1. Root cause

The message came from `downloadMaster()` / `driveDownloadText()` while "Also delete from Master?"
synced the deletion. Google's Drive docs state a 404 means the file *doesn't exist or the user
doesn't have read access*. The app turned **every** 404 into "master.json not found" — even for
month files — and then:

| # | Defect (code on `main`) | Effect | Reproduced by |
|---|---|---|---|
| D1 | An expired session renewed inside the "Yes" tap with no account hint and no account check | On a device with several Google accounts the renewal can return a **different account**. Every read then 404s; the name search in that account finds nothing → *"Master sync error: master.json not found. Check the File ID in Settings…"* — the reported symptom. Most likely explanation of "sometimes" (needs the session to have expired, ~1 h). **Not verifiable against real Google from here.** | DEL-01 |
| D2 | On a 404, `downloadMaster` searched Drive by name, **silently switched** the Settings ID to the first `master.json` found and **wrote the deletion into it** | Wrong file modified; Settings changed without approval | DEL-02 |
| D3 | One generic message for all 404s | A month-file failure was reported as "master.json not found" | DEL-03 |
| D4 | Master syncs not serialized | Two quick deletes: the second upload was built from a copy predating the first → the first deleted row came back (lost update) | DEL-04 |
| D5 | Master editor saved its stale copy over newer master.json (found by independent audit; also on `main`) | A delete synced while the editor was open was undone by the editor's Save | DEL-10 |

Verified **not** causes: a 403 was never treated as missing (DEL-05); transient 429/503 are
retried and recover (DEL-06); cancel / month-only delete / save / refresh / month switch are
consistent (DEL-08).

## 2. Reproduction (fake Drive, `tests/e2e/delete-master.spec.mjs`)

1. Sign in, open Variable, let the token expire, switch the fake Google account to another one.
2. Delete a row → Yes → "Also delete from Master?" → Yes.
3. `main` shows *"Master sync error: master.json not found. Check the File ID in Settings — paste the ID from your Drive share link."*
   The failing request is `GET drive/v3/files/<master id>?alt=media` → 404 (file not visible to the other account), followed by `files.list name='master.json'` → empty.

## 3. Fix (`script.js`)

- **Same-account renewals.** After sign-in the account email is read from `drive/v3/about`;
  renewals send `login_hint`; a token for a different account is **not used** — the request fails
  with a message naming both accounts, the Continue bar stays, unsaved edits are kept. If the
  email can't be read, sign-in still works (no lock-out; check disabled for that session).
- **Accurate errors.** `driveAccessError` names the file; 404 = "can't be opened … deleted or not
  shared with the signed-in account"; 403 = "Access denied"; rate-limit 403 = "Drive is busy".
  Uploads report 404/403 the same way.
- **No silent switching.** Delete/add sync use only the Settings ID. Only *Edit Master JSON* may
  offer a same-named file (account and full ID shown), and Settings change only on **Yes**.
  Nothing is ever created or replaced automatically.
- **Serialized master changes** (`queueMasterChange`): syncs and editor reads/saves run one at a
  time on fresh data.
- **Editor save guard.** Save checks Drive's `modifiedTime`; if master.json changed since the
  editor opened, nothing is saved and the edits stay in the editor.
- When a master sync fails, the message says master.json was NOT changed and the month change is
  still unsaved and visible.

No financial formula, total or month-file save logic was changed.

## 4. Tests

| Suite | Result |
|---|---|
| Lint | OK |
| Unit (`npm run test:unit`) | **97/97 pass** (6 new) |
| New spec DEL-01…11 on `main`'s script.js | DEL-01, 02, 03, 04, 09, 10, 11 **fail** (as intended) |
| New spec on the fix | 11/11 pass (desktop + mobile Chromium) |
| Unit on `main`'s script.js | 5 fail (new account tests + 404 wording) |
| Full browser regression, 5 projects (Chromium, Firefox, WebKit; desktop + mobile) | **431 passed, 0 failed, 0 flaky**, 14 skipped by design (visual screens on mobile projects) |

A first full run was invalid (trace-file ENOENT because a second Playwright process shared
`test-results/`); it was discarded and rerun with an isolated output folder.

Two existing expectations changed deliberately: `/not found \(404\)/` → `/can.t be opened \(404\)/`
(FEAT-I, drive-retry unit).

Independent audit: no P0/P1. Its P2 (editor stale save) and the P3s on dialog account display and
rate-limit wording are fixed. A mutation check confirmed the new stale-token test fails without
the `tokenCheckSeq` guard.

## 5. Financial integrity

No path writes to a file other than the configured master.json or the current month file without
an explicit Yes. A failed master sync leaves master.json unchanged and the month deletion visible
and unsaved. Rapid deletes and editor saves no longer lose updates within this app. Totals and
formulas are untouched; the reconciliation suite (recon) passed on all projects.

## 6. Remaining risks

- Real Google behaviour (account picker with `login_hint`, `about` endpoint) is **NOT VERIFIED** — mocked only.
- If the account email can't be read at sign-in, the wrong-account check is off for that session.
- Users whose Settings ID was already silently switched by the old code stay pointed at that file. Check Settings → Master File ID once.
- Changes made from another device/tab are not serialized (the editor's modifiedTime check covers its own save only).
- A Drive request that never returns blocks later master changes until reload (no fetch timeout).
- A network drop after Drive applied an upload can still show "master.json was NOT changed".

## Verdict

**PASS** for the automated scope (fake Drive). Real-Google confirmation of the root cause is
**BLOCKED** on the user: the exact error text, whether the phone has several Google accounts,
and whether it happened after the app had been open for about an hour.
