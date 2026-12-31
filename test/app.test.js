import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { loadConfig } from '../src/config.js';
import { createSettings } from '../src/settings.js';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createVault } from '../src/crypto.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Confirmations } from '../src/confirm.js';
import { qbittorrentTools } from '../src/tools/qbittorrent.js';

const env = { JELLYFIN_URL: 'http://jf', JELLYFIN_API_KEY: 'k', QBIT_URL: 'http://qb' };

test('confirmation: exact phrase, single use and expiry', async () => {
  let time = 0, runs = 0;
  const c = new Confirmations({ now: () => time });
  c.create('peli', async () => runs++);
  assert.equal(await c.fromText('sí, vale'), null);
  assert.match(await c.fromText('Confirmo descarga.'), /Hecho/);
  assert.equal(await c.fromText('confirmo'), null);
  c.create('peli', async () => runs++);
  time = 121000;
  assert.equal(await c.fromText('confirmo'), null);
  assert.equal(runs, 1);
});

test('button with a wrong token runs nothing', async () => {
  const c = new Confirmations();
  const p = c.create('peli', async () => assert.fail('no debe ejecutarse'));
  assert.equal(await c.fromButton(p.id, 'malo', true), null);
});

test('requesting a download downloads nothing until confirmed', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(new URL(url).pathname);
    if (url.endsWith('login')) return new Response('Ok.', { headers: { 'set-cookie': 'SID=1; path=/' } });
    if (url.endsWith('start')) return Response.json({ id: 1 });
    if (url.endsWith('results')) return Response.json({ status: 'Stopped', results: [{ fileName: 'Big Buck Bunny', fileSize: 3e8, nbSeeders: 9, siteUrl: 'http://s', fileUrl: 'magnet:?x' }] });
    return new Response('');
  };
  const confirmations = new Confirmations();
  const [search, ask] = qbittorrentTools(loadConfig(env), { fetchFn, confirmations, sleep: async () => {} });
  await search.run({ query: 'bunny' });
  assert.match((await ask.run({ number: 1 })).final, /Pendiente/);
  assert.ok(!calls.includes('/api/v2/torrents/add'));
  await confirmations.fromText('confirmo descarga');
  assert.ok(calls.includes('/api/v2/torrents/add'));
});

const temp = () => mkdtempSync(join(tmpdir(), 'as-'));

async function start(options) {
  const dir = temp();
  const vault = createVault('clave-maestra-de-prueba', join(dir, 'salt'));
  const settings = createSettings(env, join(dir, 'config.enc'), vault);
  const server = createServer(settings, { vault, setupCode: 'abc', stateFile: join(dir, 'state.enc'), logFile: join(dir, 'log.enc'), ...options }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = (path, body, headers = {}) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...headers }, body: body && JSON.stringify(body) });
  const login = async () => {
    const res = await call('/api/setup', { code: 'abc', user: 'albert', password: 'contraseña-muy-larga' });
    cookie = res.headers.get('set-cookie').split(';')[0];
  };
  return { server, call, login, dir, vault };
}

test('mandatory sign-in, CSRF and encrypted log', async () => {
  let turn = 0, refreshed = false;
  const fetchFn = async (url) => {
    if (url.startsWith('http://jf')) { refreshed = true; return new Response(null, { status: 204 }); }
    return Response.json({ message: turn++ ? { role: 'assistant', content: 'Listo.' } : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'jellyfin_refresh', arguments: {} } }] } });
  };
  const { server, call, login, dir } = await start({ fetchFn });
  assert.equal((await call('/api/chat', { text: 'hola' })).status, 401);
  assert.equal((await call('/api/setup', { code: 'mal', user: 'a', password: 'contraseña-muy-larga' })).status, 401);
  await login();
  assert.equal((await call('/api/chat', { text: 'x' }, { origin: 'http://otra.web' })).status, 403);
  assert.deepEqual(await (await call('/api/chat', { text: 'actualiza jellyfin' })).json(), { answer: 'Listo.' });
  assert.ok(refreshed);
  const log = await (await call('/api/log')).json();
  assert.equal(log[0].actions[0].tool, 'jellyfin_refresh');
  assert.doesNotMatch(readFileSync(join(dir, 'log.enc'), 'utf8'), /jellyfin/);
  assert.doesNotMatch(readFileSync(join(dir, 'state.enc'), 'utf8'), /albert/);
  server.close();
});

test('settings are encrypted, hide secrets and apply without restarting', async () => {
  const hosts = [];
  const { server, call, login, dir, vault } = await start({ fetchFn: async (url) => { hosts.push(url); return new Response(''); } });
  await login();
  assert.equal((await call('/api/settings', { JELLYFIN_URL: 'http://nueva:9000/', JELLYFIN_API_KEY: 'clave-secreta' })).status, 200);
  await call('/api/test', {});
  assert.ok(hosts.includes('http://nueva:9000'));
  const view = await (await call('/api/settings')).json();
  assert.equal(view.find((f) => f.key === 'JELLYFIN_API_KEY').value, '');
  const file = join(dir, 'config.enc');
  assert.doesNotMatch(readFileSync(file, 'utf8'), /secreta|nueva/);
  assert.equal(createSettings(env, file, vault).config().jellyfin.apiKey, 'clave-secreta');
  assert.throws(() => createSettings(env, file, createVault('otra-clave-distinta-larga', join(dir, 'salt'))), /decrypt/);
  server.close();
});
