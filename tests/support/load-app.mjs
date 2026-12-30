// Loads the real script.js (no copy, no build) into an isolated vm context with
// just enough browser stubs for its top-level code to run. Every call returns a
// fresh context so tests never share state.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');

function fakeElement() {
  const el = {
    style: {}, dataset: {}, value: '', innerHTML: '', textContent: '', className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, removeEventListener() {}, appendChild() {}, focus() {},
    querySelector: () => null, querySelectorAll: () => [],
    replaceWith() {}, cloneNode() { return fakeElement(); },
  };
  return el;
}

// `source`: another version's script.js (e.g. the frozen live version in tests/fixtures) — to test
// that files written by one version are read correctly by the other.
export function loadApp({ now, source } = {}) {
  const store = new Map();
  const elements = new Map();
  const toasts = [];
  const context = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, URLSearchParams, Blob: globalThis.Blob, FormData: globalThis.FormData,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    window: { addEventListener() {}, matchMedia: () => ({ matches: false }) },
    document: {
      addEventListener() {},
      getElementById(id) { if (!elements.has(id)) elements.set(id, fakeElement()); return elements.get(id); },
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => fakeElement(),
      head: fakeElement(), body: fakeElement(),
    },
    fetch: async () => { throw new Error('network disabled in unit tests'); },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source ?? SOURCE, context, { filename: 'script.js' });
  // `let` bindings are not context properties — expose accessors for the ones tests need
  vm.runInContext(`
    globalThis.__get = name => eval(name);
    globalThis.__set = (name, value) => eval(name + ' = value');
  `, context);
  // capture toasts
  const origToast = context.showToast;
  context.showToast = (msg, type) => { toasts.push({ msg, type }); };
  context.__toasts = toasts;
  context.__origToast = origToast;
  return context;
}
