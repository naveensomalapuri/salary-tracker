// Sign-in / session behaviour (PRODUCT_OPPORTUNITIES item A).
// Phone browsers only allow Google's sign-in window when it is opened inside the user's tap,
// so the token must be requested synchronously in the click handler — never after an await,
// a script load, or a timer.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

function withFakeGis(app) {
  const gis = { requests: 0, clients: [], last: null };
  // the session-expiry timer is ~55 min: don't let it keep the test process alive
  app.setTimeout = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };
  app.google = { accounts: { oauth2: {
    initTokenClient(cfg) {
      gis.clients.push(cfg); gis.last = cfg;
      return { requestAccessToken(opts) { gis.requests++; gis.opts = opts; } };
    },
    revoke() {},
  } } };
  return gis;
}

describe('A. Sign-in opens Google inside the tap', () => {
  test('GIS preloaded: the token is requested synchronously during the click', () => {
    const app = loadApp();
    const gis = withFakeGis(app);
    app.handleGoogleSignIn();
    assert.equal(gis.requests, 1, 'requested before handleGoogleSignIn returned');
    assert.equal(typeof gis.last.error_callback, 'function', 'popup errors are handled');
  });

  test('GIS still loading: one request as soon as it loads, none before', () => {
    const app = loadApp();
    app.handleGoogleSignIn();                 // google not defined yet
    assert.equal(app.__get('pendingSignIn'), true);
    const gis = withFakeGis(app);
    assert.equal(gis.requests, 0);
    app.onGisReady();
    assert.equal(gis.requests, 1);
    app.onGisReady();                         // a second load event must not ask again
    assert.equal(gis.requests, 1);
  });

  test('preloading alone never opens the sign-in window', () => {
    const app = loadApp();
    const gis = withFakeGis(app);
    app.loadGIS();
    assert.equal(gis.requests, 0);
  });

  test('a changed Client ID rebuilds the token client', () => {
    const app = loadApp();
    const gis = withFakeGis(app);
    app.handleGoogleSignIn();
    app.__set('CLIENT_ID', 'other-client.apps.googleusercontent.com');
    app.handleGoogleSignIn();
    assert.equal(gis.clients.length, 2);
    assert.equal(gis.clients[1].client_id, 'other-client.apps.googleusercontent.com');
  });

  test('blocked or closed sign-in window shows a clear message', () => {
    const app = loadApp();
    const gis = withFakeGis(app);
    app.handleGoogleSignIn();
    gis.last.error_callback({ type: 'popup_failed_to_open' });
    gis.last.error_callback({ type: 'popup_closed' });
    assert.match(app.__toasts.at(-2).msg, /blocked.*Allow pop-ups/);
    assert.equal(app.__toasts.at(-2).type, 'error');
    assert.match(app.__toasts.at(-1).msg, /closed before finishing/);
  });
});

describe('A. Expired session never opens an untapped popup and keeps edits', () => {
  function signedInApp() {
    const app = loadApp();
    const gis = withFakeGis(app);
    let signedInCalls = 0;
    app.onSignedIn = () => { signedInCalls++; };
    app.handleGoogleSignIn();
    gis.last.callback({ access_token: 'tok-1', expires_in: 3600 });
    return { app, gis, signedInCalls: () => signedInCalls };
  }

  test('valid token: Drive calls proceed', async () => {
    const { app } = signedInApp();
    await app.ensureFreshToken();
    assert.equal(app.__get('accessToken'), 'tok-1');
  });

  test('expired token: the call fails, the Continue bar shows, no popup is requested', async () => {
    const { app, gis } = signedInApp();
    app.__set('tokenExpiresAt', Date.now() - 1);
    app.__set('hasChanges', true);
    const before = gis.requests;
    await assert.rejects(app.ensureFreshToken(), /session expired.*unsaved changes are kept/i);
    assert.equal(gis.requests, before, 'no popup without a tap');
    assert.equal(app.document.getElementById('sessionBar').hidden, false);
    assert.equal(app.__get('hasChanges'), true);
  });

  test('Continue reconnects in the tap without reloading the month (edits survive)', async () => {
    const { app, gis, signedInCalls } = signedInApp();
    app.__set('tokenExpiresAt', Date.now() - 1);
    app.__set('data', { income: [{ _id: 'i1', amount: '123' }] });
    app.__set('hasChanges', true);
    await app.ensureFreshToken().catch(() => {});
    const before = gis.requests;
    app.reconnectGoogle();
    assert.equal(gis.requests, before + 1, 'requested synchronously in the tap');
    gis.last.callback({ access_token: 'tok-2', expires_in: 3600 });
    assert.equal(signedInCalls(), 1, 'month not reloaded');
    assert.equal(app.__get('accessToken'), 'tok-2');
    assert.equal(JSON.stringify(app.__get('data')), JSON.stringify({ income: [{ _id: 'i1', amount: '123' }] }));
    assert.equal(app.__get('hasChanges'), true);
    assert.equal(app.document.getElementById('sessionBar').hidden, true);
    await app.ensureFreshToken();
  });

  test('not signed in: Drive calls are refused without opening anything', async () => {
    const app = loadApp();
    const gis = withFakeGis(app);
    await assert.rejects(app.ensureFreshToken(), /Not signed in/);
    assert.equal(gis.requests, 0);
  });
});

describe('A. Expired session inside a tap renews in place (review fix)', () => {
  function expiredInTap() {
    const app = loadApp();
    const gis = withFakeGis(app);
    let signedInCalls = 0;
    app.onSignedIn = () => { signedInCalls++; };
    app.handleGoogleSignIn();
    gis.last.callback({ access_token: 'tok-1', expires_in: 3600 });
    app.__set('tokenExpiresAt', Date.now() - 1);
    app.navigator = { userActivation: { isActive: true } };
    return { app, gis, signedInCalls: () => signedInCalls };
  }

  test('one renewal for concurrent Drive calls; they continue after the token arrives', async () => {
    const { app, gis, signedInCalls } = expiredInTap();
    const before = gis.requests;
    const a = app.ensureFreshToken(), b = app.ensureFreshToken();
    assert.equal(gis.requests, before + 1);
    gis.last.callback({ access_token: 'tok-2', expires_in: 3600 });
    await Promise.all([a, b]);
    assert.equal(app.__get('accessToken'), 'tok-2');
    assert.equal(signedInCalls(), 1, 'month not reloaded');
    assert.equal(app.document.getElementById('sessionBar').hidden, true);
  });

  test('window closed during renewal: the call fails and the Continue bar appears', async () => {
    const { app, gis } = expiredInTap();
    const p = app.ensureFreshToken();
    gis.last.error_callback({ type: 'popup_closed' });
    await assert.rejects(p, /session expired/i);
    assert.equal(app.document.getElementById('sessionBar').hidden, false);
  });

  test('no user action in progress: no window, Continue bar instead', async () => {
    const { app, gis } = expiredInTap();
    app.navigator = { userActivation: { isActive: false } };
    const before = gis.requests;
    await assert.rejects(app.ensureFreshToken(), /session expired/i);
    assert.equal(gis.requests, before);
  });
});

describe('P1 delete/master: a renewal must stay on the same Google account', () => {
  // Drive's "about" answers with the account the token belongs to
  const emails = { 'tok-1': 'Owner@Example.com', 'tok-same': 'owner@example.com', 'tok-other': 'someone.else@example.com' };
  const tick = () => new Promise(r => setTimeout(r, 0));
  async function signedIn(aboutWorks = true) {
    const app = loadApp();
    const gis = withFakeGis(app);
    app.onSignedIn = () => {};
    app.fetch = async (url, opts) => {
      assert.match(url, /\/drive\/v3\/about/);
      if (!aboutWorks) throw new Error('offline');
      const tok = opts.headers.Authorization.replace('Bearer ', '');
      return { ok: true, json: async () => ({ user: { emailAddress: emails[tok] } }) };
    };
    app.handleGoogleSignIn();
    gis.last.callback({ access_token: 'tok-1', expires_in: 3600 });
    await tick(); await tick();
    app.__set('tokenExpiresAt', Date.now() - 1);
    app.navigator = { userActivation: { isActive: true } };
    return { app, gis };
  }

  test('the account is remembered and renewals ask Google for it (login_hint)', async () => {
    const { app, gis } = await signedIn();
    assert.equal(app.__get('signedInEmail'), 'owner@example.com');
    const p = app.ensureFreshToken();
    assert.deepEqual({ ...gis.opts }, { prompt: '', login_hint: 'owner@example.com' });
    gis.last.callback({ access_token: 'tok-same', expires_in: 3600 });
    await p;
    assert.equal(app.__get('accessToken'), 'tok-same');
  });

  test('a renewal for another account is refused: token not used, request fails with both accounts named, edits kept', async () => {
    const { app, gis } = await signedIn();
    app.__set('hasChanges', true);
    const p = app.ensureFreshToken();
    gis.last.callback({ access_token: 'tok-other', expires_in: 3600 });
    await assert.rejects(p, /someone\.else@example\.com.*owner@example\.com/);
    assert.equal(app.__get('accessToken'), 'tok-1');
    assert.ok(app.__get('tokenExpiresAt') < Date.now(), 'still expired, so nothing proceeds');
    assert.equal(app.__get('hasChanges'), true);
    assert.equal(app.document.getElementById('sessionBar').hidden, false);
  });

  test('"Continue" with another account is refused the same way', async () => {
    const { app, gis } = await signedIn();
    app.reconnectGoogle();
    gis.last.callback({ access_token: 'tok-other', expires_in: 3600 });
    await tick(); await tick();
    assert.equal(app.__get('accessToken'), 'tok-1');
    assert.match(app.__toasts.at(-1).msg, /someone\.else@example\.com/);
  });

  test('an older, slower account check cannot override a newer token', async () => {
    const { app, gis } = await signedIn();
    let releaseSlow;
    const fast = app.fetch;
    app.fetch = async (url, opts) => {
      if (opts.headers.Authorization === 'Bearer tok-other') await new Promise(r => { releaseSlow = r; });
      return fast(url, opts);
    };
    app.reconnectGoogle();
    gis.last.callback({ access_token: 'tok-other', expires_in: 3600 });   // wrong account, check is slow
    app.reconnectGoogle();
    gis.last.callback({ access_token: 'tok-same', expires_in: 3600 });    // right account, check is fast
    await tick(); await tick();
    assert.equal(app.__get('accessToken'), 'tok-same');
    const toasts = app.__toasts.length;
    releaseSlow(); await tick(); await tick();
    assert.equal(app.__get('accessToken'), 'tok-same');
    assert.equal(app.__toasts.length, toasts, 'no late "wrong account" message');
    assert.equal(app.document.getElementById('sessionBar').hidden, true);
  });

  test('if the account cannot be checked at all, sign-in still works (no lock-out)', async () => {
    const { app, gis } = await signedIn(false);
    assert.equal(app.__get('signedInEmail'), '');
    const p = app.ensureFreshToken();
    assert.deepEqual({ ...gis.opts }, { prompt: '' });
    gis.last.callback({ access_token: 'tok-same', expires_in: 3600 });
    await p;
    assert.equal(app.__get('accessToken'), 'tok-same');
  });
});

describe('C. Filter review fixes', () => {
  test('the on-screen minus "−" and a typed "-" match each other', () => {
    const app = loadApp();
    const schema = [{ key: 'source', type: 'text' }, { key: 'amount', type: 'number' }];
    const row = { source: 'Refund', amount: '-300' };
    for (const q of ['−300', '-300', '−₹300.00', '-₹300'])
      assert.equal(app.rowMatchesFilter(row, app.filterTokens(q), schema), true, q);
    assert.equal(app.rowMatchesFilter(row, app.filterTokens('301'), schema), false);
  });
});
