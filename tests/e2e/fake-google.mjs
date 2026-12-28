import { createHash } from 'node:crypto';
// In-memory fake of Google Identity Services + the Drive v3 REST endpoints the app uses.
// Route handlers run in the test process, so tests can seed and inspect "Drive" directly.
// All data is synthetic — no real accounts, tokens or financial records are involved.
import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.cache');

export const MASTER_ID = 'master-file-id';
export const FOLDER_ID = 'folder-id';

const FAKE_GIS = `
  window.google = { accounts: { oauth2: {
    initTokenClient(cfg) {
      // window.__fakeAccount = 'other' simulates choosing a different Google account in the popup
      return { requestAccessToken() { setTimeout(() => cfg.callback({ access_token: window.__fakeAccount === 'other' ? 'fake-token-other' : 'fake-token', expires_in: 3600 }), 10); } };
    },
    revoke(token, cb) { cb && cb(); }
  } } };
`;

function parseMultipart(buf, contentType) {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType || '');
  const b = '--' + (boundary[1] || boundary[2]);
  const parts = buf.toString('utf8').split(b).slice(1, -1);
  return parts.map(p => {
    const idx = p.indexOf('\r\n\r\n');
    return JSON.parse(p.slice(idx + 4).replace(/\r\n$/, ''));
  });
}

export class FakeDrive {
  constructor() {
    this.files = new Map();   // id → { id, name, parents, content(obj), modifiedTime }
    this.seq = 0;
    this.clock = Date.parse('2026-03-01T00:00:00Z');
    this.log = [];            // { method, kind, id?, name? }
    this.delayMs = 0;         // artificial latency for list/download (race tests)
    this.failNext = null;     // { kind, status, times? } — fail the next `times` (default 1) matching requests
    this.held = null;         // { kind, promise } — matching requests wait for it (deterministic races)
  }
  // Hold requests of `kind` ('list' | 'download' | 'create') until the returned function is called
  hold(kind) { let release; this.held = { kind, promise: new Promise(r => { release = r; }) }; return () => { this.held = null; release(); }; }
  async waitHeld(kind) { if (this.held && this.held.kind === kind) await this.held.promise; }
  tick() { this.clock += 1000; return new Date(this.clock).toISOString(); }
  // Drive's content-version fields: a new head revision (and checksum) on every content write
  stamp(f) { f.modifiedTime = this.tick(); f.version = (f.version || 0) + 1; f.headRevisionId = 'rev-' + f.id + '-' + f.version;
             f.md5Checksum = createHash('md5').update(JSON.stringify(f.content)).digest('hex'); }
  meta(f) { return { id: f.id, name: f.name, modifiedTime: f.modifiedTime, version: String(f.version), headRevisionId: f.headRevisionId, md5Checksum: f.md5Checksum }; }
  // owner: 'me' (the signed-in account) or 'other' (another Google account). Like real Drive,
  // a file the requesting account can't read answers 404 and is left out of searches.
  put(name, content, { id, parents = [FOLDER_ID], owner = 'me' } = {}) {
    id = id || `file-${++this.seq}`;
    this.files.set(id, { id, name, parents, owner, content: structuredClone(content) });
    this.stamp(this.files.get(id));
    return id;
  }
  byName(name) { return [...this.files.values()].filter(f => f.name === name); }
  content(name) { const f = this.byName(name); return f.length ? f[0].content : null; }
  // Simulate another device editing a file
  touch(name, mutate) { const f = this.byName(name)[0]; mutate(f.content); this.stamp(f); }

  async attach(page) {
    // Playwright on WebKit cannot read FormData/Blob request bodies in route handlers
    // (postDataBuffer() is empty). Test-only shim: serialise the FormData the app built into
    // the same multipart text before it leaves the page. The app's own code is unchanged.
    if (page.context().browser()?.browserType().name() === 'webkit') {
      await page.addInitScript(() => {
        const real = window.fetch;
        window.fetch = async (url, opts = {}) => {
          if (String(url).startsWith('https://www.googleapis.com/upload/') && opts.body instanceof FormData) {
            const b = 'shim' + Math.random().toString(36).slice(2);
            let body = '';
            for (const [name, v] of opts.body.entries())
              body += `--${b}\r\nContent-Disposition: form-data; name="${name}"\r\nContent-Type: application/json\r\n\r\n${typeof v === 'string' ? v : await v.text()}\r\n`;
            body += `--${b}--\r\n`;
            opts = { ...opts, body, headers: { ...opts.headers, 'Content-Type': `multipart/form-data; boundary=${b}` } };
          }
          return real(url, opts);
        };
      });
    }
    await page.route('https://accounts.google.com/gsi/client', r =>
      r.fulfill({ contentType: 'text/javascript', body: FAKE_GIS }));

    // Third-party CDN libraries: fetched once from the network, then served from a local cache
    await page.route(/^https:\/\/(cdnjs\.cloudflare\.com|code\.jquery\.com|cdn\.datatables\.net)\//, async r => {
      const url = r.request().url();
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const file = path.join(CACHE_DIR, Buffer.from(url).toString('base64url'));
      if (!fs.existsSync(file)) {
        const resp = await r.fetch();
        if (!resp.ok()) return r.fulfill({ response: resp });            // never cache a failed download
        // parallel workers share the cache: write to a temp file and rename (atomic), so no
        // worker can read a half-written file (seen once as an SRI mismatch in a clean checkout)
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, await resp.body());
        fs.renameSync(tmp, file);
      }
      const ct = url.endsWith('.css') ? 'text/css' : 'text/javascript';
      await r.fulfill({ body: fs.readFileSync(file), contentType: ct, headers: { 'access-control-allow-origin': '*' } });
    });

    await page.route('https://www.googleapis.com/**', async r => {
      const req = r.request();
      const url = new URL(req.url());
      const method = req.method();
      const auth = req.headers()['authorization'];
      const account = { 'Bearer fake-token': 'me', 'Bearer fake-token-other': 'other' }[auth];
      if (!account) return r.fulfill({ status: 401, body: '{"error":{"message":"unauthenticated"}}' });
      const visible = f => f && f.owner === account;
      if (method === 'GET' && url.pathname === '/drive/v3/about') {
        this.log.push({ method, kind: 'about', account });
        return r.fulfill({ status: 200, contentType: 'application/json',
          body: JSON.stringify({ user: { emailAddress: account === 'me' ? 'owner@example.com' : 'someone.else@example.com', displayName: account } }) });
      }

      const fail = kind => {
        if (this.failNext && this.failNext.kind === kind) {
          const status = this.failNext.status;
          // `times` (default 1): how many matching requests fail; Infinity = Drive stays down
          this.failNext.times = (this.failNext.times ?? 1) - 1;
          if (this.failNext.times <= 0) this.failNext = null;
          this.log.push({ kind: 'failed-' + kind, status });
          r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { message: 'injected failure' } }) });
          return true;
        }
        return false;
      };
      const json = (obj, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
      const wait = () => this.delayMs ? new Promise(res => setTimeout(res, this.delayMs)) : null;

      // LIST
      if (method === 'GET' && url.pathname === '/drive/v3/files') {
        this.log.push({ method, kind: 'list', q: url.searchParams.get('q') });
        await wait(); await this.waitHeld('list');
        if (fail('list')) return;
        const q = url.searchParams.get('q') || '';
        // name='a' [or name='b' …]; "contains" is PREFIX matching like real Drive (not substring)
        const names = [...q.matchAll(/(?:^|[\s(])name='([^']+)'/g)].map(m => m[1]);
        const contains = /name contains '([^']+)'/.exec(q)?.[1];
        const parent = /'([^']+)' in parents/.exec(q)?.[1];
        const files = [...this.files.values()]
          .filter(f => visible(f) && (!names.length || names.includes(f.name)) && (!contains || f.name.startsWith(contains)) && (!parent || f.parents.includes(parent)))
          .map(f => ({ id: f.id, name: f.name, mimeType: 'application/json', modifiedTime: f.modifiedTime }));
        return json({ files });
      }
      // DOWNLOAD / METADATA
      let m = /^\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname);
      if (method === 'GET' && m) {
        const f0 = this.files.get(m[1]);
        const f = visible(f0) ? f0 : undefined;
        const isMedia = url.searchParams.get('alt') === 'media';
        this.log.push({ method, kind: isMedia ? 'download' : 'meta', id: m[1], name: f?.name });
        if (isMedia) { await wait(); await this.waitHeld('download'); if (fail('download')) return; }
        if (!f) return json({ error: { message: 'File not found' } }, 404);
        if (isMedia) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(f.content) });
        return json(this.meta(f));
      }
      // UPDATE
      m = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname);
      if (method === 'PATCH' && m) {
        if (fail('upload')) return;
        if (this.beforeUpdate) await this.beforeUpdate(this.files.get(m[1]));   // e.g. another device saves first
        const f = visible(this.files.get(m[1])) ? this.files.get(m[1]) : undefined;
        if (!f) return json({ error: { message: 'File not found' } }, 404);
        const [meta, content] = parseMultipart(req.postDataBuffer(), req.headers()['content-type']);
        this.log.push({ method, kind: 'update', id: f.id, name: meta.name, prevName: f.name });
        f.name = meta.name; f.content = content; this.stamp(f);
        return json(this.meta(f));
      }
      // CREATE
      if (method === 'POST' && url.pathname === '/upload/drive/v3/files') {
        this.log.push({ method, kind: 'create-start' });
        await this.waitHeld('create');
        if (fail('create')) return;
        const [meta, content] = parseMultipart(req.postDataBuffer(), req.headers()['content-type']);
        const id = this.put(meta.name, content, { parents: meta.parents || [], owner: account });
        this.log.push({ method, kind: 'create', id, name: meta.name });
        const f = this.files.get(id);
        return json(this.meta(f));
      }
      return json({ error: { message: 'unhandled in fake: ' + method + ' ' + url.pathname } }, 500);
    });
  }
}

// Synthetic master template. Every amount is invented.
export function masterTemplate() {
  return {
    income:    [{ sno: 1, source: 'Employer Ltd', category: 'Salary', paymentMode: 'NEFT', accountReceived: 'Test Bank', dateReceived: '', amount: '', status: 'Pending', month: '', remarks: '' }],
    savings:   [{ sno: 1, source: 'RD', category: 'Deposit', paymentMode: 'Auto Debit', accountUsed: 'Test Bank', date: '', amount: '', targetAmount: '5000', status: 'Pending', remarks: '' }],
    fixed:     [{ sno: 1, source: 'Home Loan', loanNumber: 'HL-1', totalLoanAmount: '1000000', category: 'Loan', paymentMode: 'Auto Debit', dateToPay: '5', dateStart: '', dateEnd: '', datePaid: '', amount: '', status: 'Pending', pendingAmount: '800000', interestRate: '8.5%', remarks: '' }],
    semifixed: [{ sno: 1, source: 'Rent', loanNumber: '', category: 'Housing', paymentMode: 'UPI', dateToPay: '1', dateStart: '', dateEnd: '', datePaid: '', amount: '', status: 'Pending', pendingAmount: '', interestRate: '', remarks: '' }],
    variable: [], unexpected: [], lending: [], nextmonth: [],
  };
}

export const test = base.extend({
  drive: async ({}, use) => { await use(new FakeDrive()); },
  app: async ({ page, drive }, use) => {
    const consoleErrors = [];
    page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()); });
    await drive.attach(page);
    // Fixed "today" so month selection and due-date alerts are deterministic
    await page.clock.setFixedTime(new Date('2026-03-04T10:00:00+05:30'));
    await page.addInitScript(({ master, folder }) => {
      localStorage.setItem('st_master_id', master);
      localStorage.setItem('st_folder_id', folder);
      localStorage.setItem('st_client_id', 'test-client.apps.googleusercontent.com');
    }, { master: MASTER_ID, folder: FOLDER_ID });
    const helpers = {
      consoleErrors,
      async open() { await page.goto('/'); },
      async signIn() {
        await page.getByRole('button', { name: /Continue with Google/ }).click();
        await expect(page.locator('#app')).toHaveClass(/visible/);
      },
      async waitLoaded() { await expect(page.locator('#fileStatus')).toHaveClass(/linked/); },
      // On desktop, DataTables wraps a non-empty table 50 ms after render; clicking a row
      // control while that reparenting happens can be dropped (seen in WebKit under load)
      async tab(name) {
        await page.locator('.tab-btn', { hasText: name }).first().click();
        await page.waitForFunction(() => {
          const t = document.querySelector('#content #dataTable');
          return !t || !t.querySelector('tr[data-id]') || !!t.closest('.dataTables_wrapper');
        });
      },
      // Answer the open confirm dialog; `title` asserts which question is being answered
      async confirm(yes = true, title) {
        const modal = page.locator('#confirmModal');
        await expect(modal).toHaveClass(/open/);
        if (title) await expect(page.locator('#confirmModalTitle')).toHaveText(title);
        await modal.locator(yes ? '#confirmModalYes' : '#confirmModalNo').click();
      },
      async isMobile() { return page.evaluate(() => isMobileView()); },
      // Row element for a data row in either the desktop table or the mobile card list
      row(id) { return page.locator(`tr[data-id="${id}"], .row-card[data-id="${id}"]`); },
      async deleteRow(id) {
        if (await this.isMobile()) {
          await page.locator(`.row-card[data-id="${id}"] summary`).click();
          await page.locator(`.row-card[data-id="${id}"] .delete-btn-card`).click();
        } else {
          await page.locator(`tr[data-id="${id}"] .delete-btn`).click();
        }
      },
      async dashText() { return page.locator('#content').innerText(); },
    };
    const cov = process.env.COVERAGE_DIR && page.coverage;
    if (cov) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(helpers);
    if (cov) {
      const result = (await page.coverage.stopJSCoverage()).filter(e => /script\.js/.test(e.url));
      fs.mkdirSync(process.env.COVERAGE_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.COVERAGE_DIR, `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}.json`), JSON.stringify({ result }));
    }
  },
});
export { expect };
