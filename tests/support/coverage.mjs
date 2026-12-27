// Merges raw V8 coverage (Node NODE_V8_COVERAGE dumps + Chromium dumps written by the
// Playwright fixture) for script.js and reports executed-byte and line coverage.
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync('script.js', 'utf8');
const covered = new Uint8Array(src.length);
const dirs = process.argv.slice(2);
let entries = 0;
for (const dir of dirs) {
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const e of json.result || []) {
      if (!/(^|\/)script\.js(\?|$)/.test(e.url)) continue;
      entries++;
      const counts = new Int32Array(src.length).fill(-1);
      for (const fn of e.functions) for (const r of fn.ranges) counts.fill(r.count, r.startOffset, Math.min(r.endOffset, src.length));
      counts.forEach((c, i) => { if (c > 0) covered[i] = 1; });
    }
  }
}
const isCode = i => !/\s/.test(src[i]);
let code = 0, hit = 0;
for (let i = 0; i < src.length; i++) if (isCode(i)) { code++; hit += covered[i]; }
// line coverage: a line counts if it has code and all its code bytes ran
const lines = src.split('\n'); let off = 0, lc = 0, lh = 0; const missed = [];
lines.forEach((l, n) => {
  const t = l.trim();
  if (t && !t.startsWith('//')) {
    lc++;
    let all = true;
    for (let i = 0; i < l.length; i++) if (!/\s/.test(l[i]) && !covered[off + i]) { all = false; break; }
    if (all) lh++; else missed.push(n + 1);
  }
  off += l.length + 1;
});
console.log(`V8 coverage of script.js from ${entries} runs: bytes ${(hit / code * 100).toFixed(1)}%  lines ${(lh / lc * 100).toFixed(1)}% (${lh}/${lc})`);
if (process.env.SHOW_MISSED) console.log('lines not fully executed:', missed.join(','));
