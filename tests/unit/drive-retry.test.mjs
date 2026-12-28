// Drive retry policy (PRODUCT_OPPORTUNITIES item I): transient failures are retried with
// backoff; permanent ones are not; the number of retries is capped.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../support/load-app.mjs';

function appWithFetch(responses) {
  const app = loadApp();
  app.__set('signedIn', true); app.__set('accessToken', 't'); app.__set('tokenExpiresAt', Date.now() + 3600e3);
  app.__set('driveRetryBaseMs', 1);
  const calls = [];
  app.fetch = async (url) => {
    calls.push(url);
    const r = responses.shift();
    if (r instanceof Error) throw r;
    const body = JSON.stringify(r.body || {});
    return { ok: r.status < 300, status: r.status,
             json: async () => JSON.parse(body), text: async () => body,
             clone() { return this; } };
  };
  return { app, calls };
}
const rateLimit = { status: 403, body: { error: { errors: [{ reason: 'userRateLimitExceeded' }] } } };
const forbidden = { status: 403, body: { error: { errors: [{ reason: 'forbidden' }] } } };

describe('I. Drive retry policy', () => {
  test('503, 429 and a dropped connection are retried until success', async () => {
    const { app, calls } = appWithFetch([{ status: 503 }, { status: 429 }, new TypeError('network'), { status: 200, body: { files: [{ id: 'a' }] } }]);
    const files = await app.driveList("name='x'");
    assert.equal(calls.length, 4);
    assert.equal(files[0].id, 'a');
  });
  test('a 403 that Google marks as a rate limit is retried; a plain 403 is not', async () => {
    const a = appWithFetch([rateLimit, { status: 200, body: { files: [] } }]);
    await a.app.driveList('q');
    assert.equal(a.calls.length, 2);
    const b = appWithFetch([forbidden]);
    await assert.rejects(b.app.driveList('q'), /List failed: 403/);
    assert.equal(b.calls.length, 1);
  });
  test('400 and 404 are final', async () => {
    for (const status of [400, 404]) {
      const { app, calls } = appWithFetch([{ status }]);
      await assert.rejects(app.driveList('q'));
      assert.equal(calls.length, 1, String(status));
    }
  });
  test('gives up after 3 retries (4 attempts) and reports the error', async () => {
    const { app, calls } = appWithFetch([{ status: 503 }, { status: 503 }, { status: 503 }, { status: 503 }, { status: 200 }]);
    await assert.rejects(app.driveList('q'), /List failed: 503/);
    assert.equal(calls.length, 4);
  });
  test('saving (PATCH upload) is never retried — a late retry could overwrite a newer save', async () => {
    const { app, calls } = appWithFetch([{ status: 503 }, { status: 200, body: { id: 'f' } }]);
    await assert.rejects(app.driveUploadJson('f', { a: 1 }, 'X.json'), /Upload failed: 503/);
    assert.equal(calls.length, 1);
  });
  test('creating a file is never retried', async () => {
    const { app, calls } = appWithFetch([{ status: 503 }, { status: 200, body: { id: 'dup' } }]);
    await assert.rejects(app.driveCreateJson('X.json', {}, 'folder'), /Create failed: 503/);
    assert.equal(calls.length, 1);
  });
  test('P1: a rate-limit 403 is reported as "busy", never as access denied or missing', async () => {
    const a = appWithFetch([rateLimit, rateLimit, rateLimit, rateLimit, rateLimit, rateLimit, rateLimit, rateLimit]);
    const e = await a.app.driveDownloadText('id1', 'master.json').catch(x => x);
    assert.match(e.message, /busy.*\(403\)/); assert.doesNotMatch(e.message, /denied|not found|can.t be opened/i);
    const b = appWithFetch([rateLimit]);
    await assert.rejects(b.app.driveUploadJson('f', {}, 'master.json'), /busy/);
    assert.equal(b.calls.length, 1, 'still never retried');
    const c = appWithFetch([forbidden, forbidden]);
    await assert.rejects(c.app.driveDownloadText('id3', 'master.json'), /Access denied \(403\) to master\.json/);
  });
  test('download: acknowledgeAbuse second try only after a 403', async () => {
    const a = appWithFetch([{ status: 404 }]);
    await assert.rejects(a.app.driveDownloadText('id1'), /can.t be opened \(404\)/);
    assert.equal(a.calls.length, 1);
    const b = appWithFetch([forbidden, { status: 200, body: { ok: 1 } }]);
    assert.equal(await b.app.driveDownloadText('id2'), '{"ok":1}');
    assert.match(b.calls[1], /acknowledgeAbuse=true/);
  });
});
