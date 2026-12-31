import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { Confirmations } from '../src/confirm.js';
import { createJobs } from '../src/jobs.js';
import { genericTools, parseApis } from '../src/tools/generic.js';
import { homeAssistantTools } from '../src/tools/homeassistant.js';
import { plexRefresh } from '../src/tools/plex.js';
import { monitors } from '../src/tools/uptimekuma.js';
import { createSettings } from '../src/settings.js';
import { createVault } from '../src/crypto.js';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const api = (extra) => ({ name: 'x', description: 'd', url: 'http://h/a/{{id}}', ...extra });
const generic = (apis, calls) => {
  const confirmations = new Confirmations();
  const config = loadConfig({ GENERIC_APIS: JSON.stringify(apis), GENERIC_SECRETS: '{"k":"s3"}' });
  const fetchFn = async (url, options) => { calls.push({ url, ...options }); return new Response('ok'); };
  return { confirmations, tool: genericTools(config, { fetchFn, confirmations })[0] };
};

test('generic API: GET runs directly, parameters escaped, secret in a header', async () => {
  const calls = [];
  const { tool } = generic([api({ headers: { key: '{{secret:k}}' } })], calls);
  assert.equal(await tool.run({ id: 'a/../b?c' }), 'ok');
  assert.equal(calls[0].url, 'http://h/a/a%2F..%2Fb%3Fc');
  assert.equal(calls[0].headers.key, 's3');
  assert.equal(calls[0].redirect, 'error');
  await tool.run({ id: '..' });
  assert.equal(calls.length, 1);
});

test('generic API: POST needs confirmation and DELETE cannot be approved by voice', async () => {
  const calls = [];
  const post = generic([api({ method: 'POST' })], calls);
  assert.match((await post.tool.run({ id: '1' })).final, /confirmo/);
  assert.equal(calls.length, 0);
  await post.confirmations.fromText('confirmo');
  assert.equal(calls.length, 1);
  const del = generic([api({ method: 'DELETE' })], calls);
  assert.match((await del.tool.run({ id: '1' })).final, /móvil/);
  assert.equal(del.confirmations.current(), null);
  assert.equal(calls.length, 1);
});

test('generic API: the model cannot choose the server', () => {
  assert.throws(() => parseApis(JSON.stringify([api({ url: 'http://{{host}}/a' })])), /url/);
  assert.throws(() => parseApis(JSON.stringify([api({ url: 'http://h{{port}}' })])), /url/);
});

test('home assistant: controls lights, never locks', async () => {
  const posts = [];
  const fetchFn = async (url, { method } = {}) => {
    if (method === 'POST') { posts.push(new URL(url).pathname); return Response.json([]); }
    return Response.json([
      { entity_id: 'light.salon', state: 'off', attributes: { friendly_name: 'Salón' } },
      { entity_id: 'lock.puerta', state: 'locked', attributes: { friendly_name: 'Puerta' } },
    ]);
  };
  const [, control] = homeAssistantTools(loadConfig({ HOMEASSISTANT_URL: 'http://ha', HOMEASSISTANT_TOKEN: 't' }), { fetchFn });
  await control.run({ name: 'salon', action: 'on' });
  await control.run({ name: 'puerta', action: 'off' });
  assert.deepEqual(posts, ['/api/services/light/turn_on']);
});

test('plex: refreshes every library', async () => {
  const paths = [];
  await plexRefresh({ url: 'http://p', token: 't' }, async (url) => {
    paths.push(new URL(url).pathname);
    return Response.json({ MediaContainer: { Directory: [{ key: '1' }, { key: '2' }] } });
  });
  assert.deepEqual(paths.slice(1), ['/library/sections/1/refresh', '/library/sections/2/refresh']);
});

test('uptime kuma: reports going down and recovering once', async () => {
  let state = 0;
  const fetchFn = async () => new Response(`monitor_status{monitor_name="Web",monitor_type="http"} ${state}\n`);
  assert.deepEqual(await monitors({ url: 'http://k', apiKey: 'a' }, fetchFn), [{ name: 'Web', state: 0 }]);
  const data = {}, said = [];
  const store = { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
  const config = loadConfig({ UPTIMEKUMA_URL: 'http://k', UPTIMEKUMA_API_KEY: 'a' });
  const tick = createJobs({ config, store, say: async (t) => said.push(t), fetchFn });
  for (const next of [0, 0, 2, 1, 1]) { state = next; await tick(); }
  assert.deepEqual(said, ['Web está caído.', 'Web vuelve a funcionar.']);
});

test('custom APIs from the web: token encrypted, never returned, tied to its server', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'as-'));
  const vault = createVault('clave-maestra-de-prueba', join(dir, 'salt'));
  const settings = createSettings({}, join(dir, 'config.enc'), vault);
  const base = { description: 'd', method: 'GET' };
  settings.saveApi({ ...base, name: 'Mi Impresora', url: 'http://a/s', auth: 'bearer', token: 'tok-secreto' });
  settings.saveApi({ ...base, name: 'nas', url: 'http://b/s', auth: 'basic', user: 'u', token: 'clave' });
  settings.saveApi({ ...base, name: 'luz', url: 'http://c/s', auth: 'header', authHeader: 'X-Api-Key', token: 'k3' });
  assert.ok(!JSON.stringify([settings.apis(), settings.view()]).includes('tok-secreto'));
  assert.ok(!readFileSync(join(dir, 'config.enc')).toString().includes('tok-secreto'));

  const sent = {};
  const fetchFn = async (url, options) => { sent[new URL(url).host] = options.headers; return new Response('ok'); };
  const run = async () => { for (const t of genericTools(settings.config(), { fetchFn })) await t.run({}); };
  await run();
  assert.equal(sent.a.Authorization, 'Bearer tok-secreto');
  assert.equal(sent.b.Authorization, `Basic ${Buffer.from('u:clave').toString('base64')}`);
  assert.equal(sent.c['X-Api-Key'], 'k3');

  // Editing without typing the token keeps it; changing server requires typing it.
  const edit = { ...base, original: 'mi_impresora', name: 'impresora', auth: 'bearer' };
  settings.saveApi({ ...edit, url: 'http://a/otra' });
  assert.equal(settings.apis()[0].hasToken, true);
  assert.throws(() => settings.saveApi({ ...edit, original: 'impresora', url: 'http://malo/s' }), /token again/);
  assert.throws(() => settings.saveApi({ ...base, name: 'NAS', url: 'http://d', auth: 'none' }), /already/);
  settings.deleteApi('nas');
  assert.deepEqual(settings.apis().map((a) => a.name), ['impresora', 'luz']);
});
