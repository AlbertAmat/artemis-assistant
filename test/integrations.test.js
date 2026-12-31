import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { Confirmations } from '../src/confirm.js';
import { createJobs } from '../src/jobs.js';
import { genericTools, parseApis } from '../src/tools/generic.js';
import { homeAssistantTools } from '../src/tools/homeassistant.js';
import { plexRefresh } from '../src/tools/plex.js';
import { monitors } from '../src/tools/uptimekuma.js';

const api = (extra) => ({ name: 'x', description: 'd', url: 'http://h/a/{{id}}', ...extra });
const generic = (apis, calls) => {
  const confirmations = new Confirmations();
  const config = loadConfig({ GENERIC_APIS: JSON.stringify(apis), GENERIC_SECRETS: '{"k":"s3"}' });
  const fetchFn = async (url, options) => { calls.push({ url, ...options }); return new Response('ok'); };
  return { confirmations, tool: genericTools(config, { fetchFn, confirmations })[0] };
};

test('api genérica: GET directo, parámetros escapados y secreto en cabecera', async () => {
  const calls = [];
  const { tool } = generic([api({ headers: { key: '{{secret:k}}' } })], calls);
  assert.equal(await tool.run({ id: 'a/../b?c' }), 'ok');
  assert.equal(calls[0].url, 'http://h/a/a%2F..%2Fb%3Fc');
  assert.equal(calls[0].headers.key, 's3');
  assert.equal(calls[0].redirect, 'error');
  await tool.run({ id: '..' });
  assert.equal(calls.length, 1);
});

test('api genérica: POST no se envía sin confirmar y DELETE no se aprueba por voz', async () => {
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

test('api genérica: el modelo no puede elegir el servidor', () => {
  assert.throws(() => parseApis(JSON.stringify([api({ url: 'http://{{host}}/a' })])), /url/);
  assert.throws(() => parseApis(JSON.stringify([api({ url: 'http://h{{port}}' })])), /url/);
});

test('home assistant: controla luces, nunca cerraduras', async () => {
  const posts = [];
  const fetchFn = async (url, { method } = {}) => {
    if (method === 'POST') { posts.push(new URL(url).pathname); return Response.json([]); }
    return Response.json([
      { entity_id: 'light.salon', state: 'off', attributes: { friendly_name: 'Salón' } },
      { entity_id: 'lock.puerta', state: 'locked', attributes: { friendly_name: 'Puerta' } },
    ]);
  };
  const [, control] = homeAssistantTools(loadConfig({ HOMEASSISTANT_URL: 'http://ha', HOMEASSISTANT_TOKEN: 't' }), { fetchFn });
  await control.run({ name: 'salon', action: 'encender' });
  await control.run({ name: 'puerta', action: 'apagar' });
  assert.deepEqual(posts, ['/api/services/light/turn_on']);
});

test('plex: actualiza cada biblioteca', async () => {
  const paths = [];
  await plexRefresh({ url: 'http://p', token: 't' }, async (url) => {
    paths.push(new URL(url).pathname);
    return Response.json({ MediaContainer: { Directory: [{ key: '1' }, { key: '2' }] } });
  });
  assert.deepEqual(paths.slice(1), ['/library/sections/1/refresh', '/library/sections/2/refresh']);
});

test('uptime kuma: avisa una vez de la caída y de la recuperación', async () => {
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
