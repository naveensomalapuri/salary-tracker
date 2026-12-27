// Static checks for a build-free app: every function named in an inline handler in
// index.html or in script.js templates must exist (this would have caught BUG-001),
// and every external script/stylesheet must be pinned with Subresource Integrity.
import fs from 'node:fs';
import { loadApp } from './load-app.mjs';

const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('script.js', 'utf8');
const app = loadApp();
const problems = [];

const handlers = [...(html + js).matchAll(/on(?:click|change|blur|focus)="([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]);
for (const fn of new Set(handlers)) {
  if (['this', 'return'].includes(fn)) continue;
  if (typeof app[fn] !== 'function') problems.push(`inline handler calls undefined function ${fn}()`);
}
for (const m of html.matchAll(/<(script|link)\b[^>]*(?:src|href)="(https?:[^"]+)"[^>]*>/g)) {
  if (!/integrity="sha(256|384|512)-/.test(m[0])) problems.push(`external ${m[1]} without SRI: ${m[2]}`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`lint ok — ${new Set(handlers).size} inline handlers resolved, external resources pinned`);
