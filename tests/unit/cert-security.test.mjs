// Certification audit 2026-12-29 — Security & Privacy Council (CERT-SEC-*).
// Unit-level checks of the real script.js (loaded in a vm sandbox). Expected values are worked
// out by hand in the comments, never by calling the function under test. Invented data only.
// Confirmed defects are marked { todo: 'CERT-SEC-<n>' } so the suite still passes.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fc from 'fast-check';
import { loadApp } from '../support/load-app.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

describe('CERT-SEC output encoding', () => {
  test('escHtml encodes & < > " for every string (property test)', () => {
    const app = loadApp();
    fc.assert(fc.property(fc.string({ unit: 'binary' }), s => {
      const out = app.escHtml(s);
      assert.ok(!/[<>"]/.test(out), 'no raw < > " survive');
      // every & in the output starts one of the four entities we expect
      assert.ok(!/&(?!amp;|lt;|gt;|quot;)/.test(out));
      // decoding gives the input back (hand-written decoder, not the app's)
      const back = out.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      assert.equal(back, s);
    }), { numRuns: 500 });
  });

  test('escHtml does NOT encode the single quote — so no escaped value may be placed in a single-quoted context', () => {
    const app = loadApp();
    assert.equal(app.escHtml("a'b"), "a'b");   // by design; the static scan below proves it is never needed
    // no `'${esc…}` or `='${…}` (single-quoted attribute / JS string holding an escaped value)
    const hits = SRC.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /'\$\{\s*esc(Html|Attr)\(/.test(l));
    assert.deepEqual(hits, []);
  });

  test('inline event handlers interpolate only internal identifiers (static scan of script.js)', () => {
    // Every ${…} inside an on*="…" attribute built in script.js. User/Drive text must never be here.
    const ALLOWED = new Set(['key', 'id', 'col.key', 'title', 'n', 'i', 'onchange',
      "what === 'earlier months' ? 'loadHistory(true)' : 'planState=\\'idle\\';loadPlan()'"]);
    const found = new Set();
    for (const m of SRC.matchAll(/\bon[a-z]+="([^"]*)"/g)) for (const e of m[1].matchAll(/\$\{([^}]*)\}/g)) found.add(e[1].trim());
    const unexpected = [...found].filter(x => !ALLOWED.has(x));
    assert.deepEqual(unexpected, []);
    assert.ok(found.has('id') && found.has('key'), 'scan really found the row handlers');
  });

  test('row _id from Drive is always reduced to a plain token before it reaches inline handlers (property test)', () => {
    const app = loadApp();
    fc.assert(fc.property(fc.oneof(fc.string(), fc.constant("x');window.__xss=1;//"), fc.constant('a"b'), fc.integer(), fc.constant(null)), id => {
      const out = app.monthDataFrom({ variable: [{ _id: id, source: 's' }] });
      assert.match(out.variable[0]._id, /^[\w-]+$/);
    }), { numRuns: 300 });
  });
});

describe('CERT-SEC JSON import safety (prototype pollution)', () => {
  const evil = '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}},"prototype":{"x":1},' +
    '"variable":[{"_id":"v1","source":"a","amount":"10","status":"Paid","__proto__":{"rowPolluted":"yes"}}],"income":[]}';

  test('month object with __proto__/constructor keys: no pollution, unsafe extras dropped, rows keep plain data', () => {
    const app = loadApp();
    const obj = JSON.parse(evil);
    app.loadDataFromObject(obj);
    // pollution would show on a fresh object in the app's realm and in ours
    const freshApp = new (app.__get('Object'))();
    assert.equal(freshApp.polluted, undefined);
    assert.equal(freshApp.polluted2, undefined);
    assert.equal(freshApp.rowPolluted, undefined);
    assert.equal({}.polluted, undefined);
    const extras = app.__get('monthExtras');
    assert.deepEqual(Object.keys(extras), []);            // __proto__, constructor, prototype are all filtered
    const payload = app.buildPayload();
    assert.equal(Object.prototype.hasOwnProperty.call(payload, 'constructor'), false);
    assert.equal(new (app.__get('Object'))().polluted, undefined);
  });

  test('plan with __proto__/constructor keys: normalisePlan drops them and pollutes nothing', () => {
    const app = loadApp();
    const p = JSON.parse('{"__proto__":{"pp":"yes"},"constructor":{"prototype":{"pp2":1}},"budgets":{"sections":{"__proto__":{"pp3":1}}},"goals":[],"accounts":[]}');
    assert.equal(app.planShapeError(p), '');
    const n = app.normalisePlan(p);
    assert.equal(Object.prototype.hasOwnProperty.call(n, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(n, '__proto__'), false);
    assert.equal(new (app.__get('Object'))().pp, undefined);
    assert.equal(new (app.__get('Object'))().pp3, undefined);
  });

  test('restore file limits: >5,000 rows and nested values are refused', () => {
    const app = loadApp();
    const rows = Array.from({ length: 5001 }, (_, i) => ({ source: 's' + i }));
    assert.match(app.backupValuesError({ variable: rows }), /more than 5000 rows/);
    assert.match(app.backupValuesError({ variable: [{ source: { a: 1 } }] }), /nested value/);
    assert.equal(app.backupValuesError({ variable: [{ source: 'ok', amount: '1' }] }), '');
    assert.equal(app.__get('RESTORE_MAX_BYTES'), 2 * 1024 * 1024);
  });

  test('CERT-SEC-1 account named "constructor" keeps its paid total in the per-month account summary',
    { todo: 'CERT-SEC-1: accountMonthSummary/resolveMonthSummary use plain {} maps keyed by account name' }, () => {
    const app = loadApp();
    // one Paid expense of ₹500.00 = 50,000 paise on an account literally called "constructor"
    const s = app.accountMonthSummary({ variable: [{ source: 'x', amount: '500', status: 'Paid', accountUsed: 'constructor' }] });
    assert.equal(s.paidP, 50000);
    assert.equal(s.byName.constructor, 50000);              // actual: "function Object() { [native code] }50000"
    const r = app.resolveMonthSummary(s, []);
    assert.equal(r.byKey.constructor, 50000);
    assert.equal(Object.prototype.hasOwnProperty.call(r.names, 'constructor'), true);   // actual: false → row dropped from the table
  });

  test('CERT-SEC-1 (variant) account named "__proto__" keeps its paid total',
    { todo: 'CERT-SEC-1' }, () => {
    const app = loadApp();
    // ₹250.00 = 25,000 paise
    const s = app.accountMonthSummary({ fixed: [{ source: 'x', amount: '250', status: 'Paid', accountUsed: '__proto__' }] });
    assert.equal(s.paidP, 25000);
    assert.deepEqual(Array.from(Object.entries(s.byName), ([k, v]) => [k, v]), [['__proto__', 25000]]);   // actual: [] (amount lost)
  });
});

describe('CERT-SEC OAuth token handling', () => {
  function signedInApp() {
    const app = loadApp();
    const writes = [];
    const realSet = app.localStorage.setItem;
    app.localStorage.setItem = (k, v) => { writes.push([k, v]); realSet(k, v); };
    app.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
    app.onSignedIn = () => {};                     // UI part of sign-in is not under test here
    return { app, writes };
  }

  test('requested scope is the full Drive scope (documented open risk SEC-V2-01 — recorded, not a new defect)', () => {
    const app = loadApp();
    assert.equal(app.__get('SCOPES'), 'https://www.googleapis.com/auth/drive');
  });

  test('access token lives only in memory: adoptToken writes nothing to localStorage', () => {
    const { app, writes } = signedInApp();
    app.adoptToken({ access_token: 'tok-SECRET-123', expires_in: 3600 });
    clearTimeout(app.__get('sessionTimer'));
    assert.equal(app.__get('accessToken'), 'tok-SECRET-123');
    assert.deepEqual(writes, []);
    for (const k of ['st_client_id', 'st_master_id', 'st_folder_id', 'st_theme', 'token', 'access_token'])
      assert.notEqual(app.localStorage.getItem(k), 'tok-SECRET-123');
  });

  test('token is treated as expired 5 minutes early (3600 s → 3300 s)', () => {
    const { app } = signedInApp();
    const before = Date.now();
    app.adoptToken({ access_token: 't', expires_in: 3600 });
    const exp = app.__get('tokenExpiresAt');
    // 3,300,000 ms after "now" (hand: (3600 − 300) × 1000), allow the few ms the call took
    assert.ok(exp >= before + 3300000 && exp <= Date.now() + 3300000);
    clearTimeout(app.__get('sessionTimer'));
  });

  test('an expired token is never used: Drive calls fail with the session-expired message instead', async () => {
    const { app } = signedInApp();
    app.adoptToken({ access_token: 't', expires_in: 3600 });
    clearTimeout(app.__get('sessionTimer'));
    app.__set('tokenExpiresAt', Date.now() - 1);
    let called = 0;
    app.fetch = async () => { called++; return { ok: true, json: async () => ({ files: [] }) }; };
    await assert.rejects(app.driveList("name='x'"), /session expired/i);
    assert.equal(called, 0);
  });

  test('sign-out revokes the token and clears it from memory', async () => {
    const { app } = signedInApp();
    const revoked = [];
    app.google = { accounts: { oauth2: { revoke(t, cb) { revoked.push(t); cb && cb(); } } } };
    app.adoptToken({ access_token: 'tok-to-revoke', expires_in: 3600 });
    app.showConfirmModal = async () => true;
    app.resetPlanState = app.resetPlanState;   // real one
    await app.signOut();
    assert.deepEqual(revoked, ['tok-to-revoke']);
    assert.equal(app.__get('accessToken'), null);
    assert.equal(app.__get('signedIn'), false);
    assert.equal(app.__get('signedInEmail'), '');
    assert.deepEqual(Object.keys(app.__get('data')), []);
  });

  test('a renewal for a different Google account is not adopted', async () => {
    const { app } = signedInApp();
    app.adoptToken({ access_token: 'tok-owner', expires_in: 3600 });
    clearTimeout(app.__get('sessionTimer'));
    app.__set('signedInEmail', 'owner@example.com');
    app.fetch = async () => ({ ok: true, json: async () => ({ user: { emailAddress: 'intruder@example.com' } }) });
    app.onTokenResponse({ access_token: 'tok-intruder', expires_in: 3600 });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(app.__get('accessToken'), 'tok-owner');
    assert.ok(app.__toasts.some(t => /intruder@example\.com/.test(t.msg) && t.type === 'error'));
    clearTimeout(app.__get('sessionTimer'));
  });
});

describe('CERT-SEC input validation', () => {
  test('qStr escapes backslash and quote for Drive query literals', () => {
    const app = loadApp();
    assert.equal(app.qStr("a'b\\c"), "a\\'b\\\\c");   // hand: ' → \'   \ → \\
  });

  test('Settings refuse IDs that could break a Drive query or URL', () => {
    const app = loadApp();
    const set = (id, v) => { app.document.getElementById(id).value = v; };
    set('cfgClientId', ''); set('cfgMasterId', "abc' or name contains 'x"); set('cfgFolderId', '');
    app.saveSettings();
    assert.ok(app.__toasts.some(t => t.type === 'error' && /Master JSON File ID/.test(t.msg)));
    assert.notEqual(app.__get('MASTER_FILE_ID'), "abc' or name contains 'x");
    set('cfgMasterId', '../../files/x'); app.saveSettings();
    assert.notEqual(app.__get('MASTER_FILE_ID'), '../../files/x');
    set('cfgMasterId', ''); set('cfgClientId', 'evil.example.com'); app.saveSettings();
    assert.notEqual(app.__get('CLIENT_ID'), 'evil.example.com');
  });

  test('account names with < > or control characters are refused when saving accounts (validation code path)', () => {
    // The check exists at saveAccounts: /[\u0000-\u001f<>]/ — static confirmation
    assert.match(SRC, /if \(\/\[\\u0000-\\u001f<>\]\/\.test\(name\)\)/);
  });
});

describe('CERT-SEC privacy: storage and logging (static scan)', () => {
  test('localStorage only ever holds the 4 settings keys; no sessionStorage, cookies or IndexedDB', () => {
    const keys = [...SRC.matchAll(/localStorage\.setItem\(\s*'([^']+)'/g)].map(m => m[1]);
    assert.deepEqual([...new Set(keys)].sort(), ['st_client_id', 'st_folder_id', 'st_master_id', 'st_theme']);
    assert.ok(!/sessionStorage|indexedDB|document\.cookie|caches\.open/.test(SRC));
  });

  test('console output is limited to console.error of caught errors (no data objects logged)', () => {
    const calls = [...SRC.matchAll(/console\.(\w+)\(([^;]*)\);/g)].map(m => [m[1], m[2].trim()]);
    assert.ok(calls.length > 0);
    for (const [fn, args] of calls) {
      assert.equal(fn, 'error');
      assert.match(args, /^('[^']*',\s*)?e$/, `console.${fn}(${args})`);
    }
  });

  test('every third-party script and stylesheet is pinned to a version and has a sha384 SRI + crossorigin', () => {
    const tags = [...HTML.matchAll(/<(script|link)\b[^>]*(?:src|href)="(https?:[^"]+)"[^>]*>/g)];
    assert.equal(tags.length, 6);
    for (const [tag, , url] of tags) {
      assert.match(tag, /integrity="sha384-[A-Za-z0-9+/=]{64}"/, url);
      assert.match(tag, /crossorigin="anonymous"/, url);
      assert.match(url, /\d+\.\d+\.\d+/, 'versioned URL: ' + url);
    }
    // The GIS client is loaded at runtime without SRI (Google does not publish a hash; it is unversioned)
    assert.match(SRC, /s\.src = 'https:\/\/accounts\.google\.com\/gsi\/client'/);
  });

  test('CSP meta is present but has no script-src / connect-src (documented open risk SEC-V2-01)', () => {
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(HTML)[1];
    assert.equal(csp, "object-src 'none'; base-uri 'none'; form-action 'none'");
  });

  test('devDependencies only, no runtime dependencies in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies, undefined);
    assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['@playwright/test', 'axe-core', 'fast-check']);
  });
});
