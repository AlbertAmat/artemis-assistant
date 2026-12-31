import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SERVICES, SERVICE_TOOLS, serviceTools } from '../src/services/index.js';
import { runCommand } from '../src/commands/index.js';
import { loadConfig } from '../src/config.js';
import { Confirmations } from '../src/confirm.js';
import { FIELDS } from '../src/settings.js';

const env = Object.fromEntries(SERVICES.flatMap((s) => s.fields.map((f) => [`${s.prefix}_${f.suffix}`, f.suffix === 'URL' ? `http://${s.id}` : 'secret'])));
const now = () => Date.parse('2027-01-01T10:00:00Z');

// One canned answer per endpoint, shaped like the real service.
const ANSWERS = {
  'pihole/api/auth': { session: { sid: 'abc' } },
  'pihole/api/stats/summary': { queries: { total: 100, blocked: 25, percent_blocked: 25 } },
  'pihole/api/dns/blocking': { blocking: 'enabled' },
  'adguard/control/status': { protection_enabled: true },
  'adguard/control/stats': { num_dns_queries: 200, num_blocked_filtering: 20 },
  'adguard/control/protection': {},
  'npm/api/tokens': { token: 't' },
  'npm/api/nginx/certificates': [{ nice_name: 'home', expires_on: '2027-01-11T10:00:00Z' }],
  'api.tailscale.com/api/v2/tailnet/-/devices': { devices: [{ hostname: 'nas', lastSeen: '2027-01-01T09:59:00Z' }, { hostname: 'old', lastSeen: '2026-12-01T00:00:00Z' }] },
  'syncthing/rest/db/completion': { completion: 99.6 },
  'syncthing/rest/system/connections': { connections: { a: { connected: true }, b: { connected: false } } },
  'immich/api/server/statistics': { photos: 10, videos: 2, usage: 5e9 },
  'overseerr/api/v1/request/count': { pending: 3, processing: 1 },
  'lidarr/api/v1/queue': { records: [{ title: 'Album', size: 100, sizeleft: 50 }] },
  'sabnzbd/api': { queue: { paused: false, speed: '2 M', slots: [{ filename: 'file', percentage: '40' }] } },
  'transmission/transmission/rpc': { arguments: { torrents: [{ name: 'iso', percentDone: 0.5 }] } },
  'navidrome/rest/getNowPlaying.view': { 'subsonic-response': { status: 'ok', nowPlaying: { entry: [{ username: 'u', artist: 'A', title: 'Song' }] } } },
  'frigate/api/events': [{ start_time: 1798797600, camera: 'door', label: 'person' }],
  'portainer/api/endpoints': [{ Id: 1 }],
  'portainer/api/endpoints/1/docker/containers/json': [{ Names: ['/web'], State: 'running' }, { Names: ['/db'], State: 'exited' }],
  'glances/api/4/cpu': { total: 12 },
  'glances/api/4/mem': { percent: 40 },
  'glances/api/4/fs': [{ mnt_point: '/', percent: 70 }],
  'prometheus/api/v1/alerts': { data: { alerts: [{ state: 'firing', labels: { alertname: 'DiskFull' } }] } },
  'grafana/api/alertmanager/grafana/api/v2/alerts': [{ status: { state: 'active' }, labels: { alertname: 'Hot' } }],
  'healthchecks/api/v3/checks/': { checks: [{ name: 'backup', status: 'down' }] },
  'gitea/api/v1/notifications': [{ repository: { full_name: 'me/app' }, subject: { title: 'Bug' } }],
  'paperless/api/documents/': { results: [{ created: '2026-05-01T00:00:00Z', title: 'Insurance' }] },
  'miniflux/v1/entries': { total: 7, entries: [{ title: 'Post', feed: { title: 'Blog' } }] },
  'mealie/api/households/mealplans/today': [{ entryType: 'dinner', recipe: { name: 'Soup' } }],
  'grocy/api/stock/volatile': { due_products: [{ product: { name: 'Milk' } }], missing_products: [{ name: 'Eggs' }] },
};

const build = (sent = [], extra = {}) => {
  const fetchFn = async (url, options) => {
    const { host, pathname } = new URL(url);
    sent.push({ url, ...options });
    const answer = ANSWERS[`${host}${pathname}`];
    return answer === undefined ? new Response('', { status: 404 }) : Response.json(answer);
  };
  const confirmations = new Confirmations();
  return { confirmations, tools: serviceTools(loadConfig({ ...env, ...extra }), { fetchFn, confirmations, now }) };
};

test('only configured services offer tools, and settings cover them', () => {
  assert.deepEqual(serviceTools(loadConfig({}), {}), []);
  assert.equal(build().tools.length, SERVICE_TOOLS.length);
  for (const key of Object.keys(env)) assert.ok(FIELDS.includes(key), key);
  assert.equal(new Set(SERVICE_TOOLS.map((t) => t.name)).size, SERVICE_TOOLS.length);
});

test('every tool reads its service without redirects and marks the content as third party', async () => {
  const sent = [];
  for (const tool of build(sent).tools) {
    const result = await tool.run(tool.name === 'paperless_search' ? { query: 'x' } : {});
    assert.ok(tool.untrusted, tool.name);
    assert.ok((result.final ?? result).length >= 3, tool.name);
    assert.doesNotMatch(result.final ?? result, /undefined|NaN|\[object/, tool.name);
  }
  assert.ok(sent.every((r) => r.redirect === 'error'));
});

test('every service phrase reaches its own tool in the three languages', async () => {
  for (const language of ['es', 'ca', 'en']) {
    let called;
    const tools = SERVICE_TOOLS.map((t) => ({ name: t.name, parameters: { required: [] }, run: async () => { called = t.name; return 'ok'; } }));
    for (const tool of SERVICE_TOOLS) {
      // Twin services share phrases; the first configured one answers.
      const twin = tool.name.replace('adguard_', 'pihole_');
      called = undefined;
      await runCommand(tool.examples[language], { tools: tool.name === 'adguard_pause' ? tools.filter((t) => t.name !== 'pihole_pause') : tools, timeZone: 'UTC', actions: [], language });
      assert.equal(called, tool.name, `${language} ${twin}: ${tool.examples[language]}`);
    }
  }
});

test('pausing ad blocking waits for confirmation', async () => {
  const sent = [];
  const { tools, confirmations } = build(sent);
  const agent = (text) => runCommand(text, { tools, timeZone: 'UTC', actions: [] });
  assert.match(await agent('pausa el bloqueo de anuncios 10 minutos'), /10 minutos/);
  assert.equal(sent.length, 0);
  await confirmations.fromText('confirmo');
  const change = sent.find((r) => r.url === 'http://pihole/api/dns/blocking');
  assert.deepEqual(JSON.parse(change.body), { blocking: false, timer: 600 });
});
