import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a browser for the web modules to load: any property or call answers.
const anything = () => new Proxy(function () {}, {
  get: (target, key) => (key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : key in target && key !== 'name' ? target[key] : (target[key] = anything())),
  apply: () => anything(),
});

test('the web loads: its modules have no load-order errors', async () => {
  const names = ['document', 'window', 'location', 'localStorage', 'fetch'];
  for (const name of names) Object.defineProperty(globalThis, name, { value: anything(), configurable: true, writable: true });
  globalThis.document.querySelectorAll = () => [];
  globalThis.fetch = () => new Promise(() => {});
  await assert.doesNotReject(import('../src/web/app.js'));
});
