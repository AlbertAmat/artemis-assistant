// Alarms, lists, calculator, weather, birthdays, routines and music.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.js';
import { createSettings } from '../src/settings.js';
import { createVault } from '../src/crypto.js';
import { createAlarms } from '../src/alarms.js';
import { runCommand } from '../src/commands/index.js';
import { createAgent } from '../src/agent.js';
import { Confirmations } from '../src/confirm.js';
import { loadConfig } from '../src/config.js';
import { reminderTools } from '../src/tools/reminders.js';
import { listTools } from '../src/tools/lists.js';
import { calculatorTools, evaluate, convert } from '../src/tools/calculator.js';
import { weatherTools } from '../src/tools/weather.js';
import { musicTools, parseStations } from '../src/tools/music.js';
import { daysToBirthday } from '../src/tools/contacts.js';
import { dueRoutines } from '../src/routines.js';
import { createSpotify } from '../src/spotify.js';
import { spotifyTools } from '../src/tools/spotify.js';
import { songTools } from '../src/tools/songs.js';
import { writeFile } from 'node:fs/promises';
import { createQuiet } from '../src/quiet.js';
import { quietTools } from '../src/tools/quiet.js';
import { extractCode, mailTools } from '../src/tools/mail.js';

const timeZone = 'Europe/Madrid';
const memoryStore = (data = {}) => ({ data, get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } });

/** An assistant with a clock that the test moves. Friday 1 January 2027, 11:00 in Madrid. */
function setup() {
  const clock = { now: Date.parse('2027-01-01T10:00:00Z') };
  const now = () => clock.now;
  const store = memoryStore();
  const confirmations = new Confirmations();
  const rung = [], told = [];
  const alarms = createAlarms({ store, timeZone, language: 'es', now, ring: async (t) => rung.push(t), tell: async (t) => told.push(t) });
  const config = loadConfig({});
  const tools = [...reminderTools(config, { store, confirmations, alarms, now }), ...listTools(config, { store, confirmations }), ...calculatorTools(config)];
  const say = (text, language = 'es') => runCommand(text, { tools, timeZone, actions: [], now: new Date(clock.now), language });
  const pass = async (minutes) => { clock.now += minutes * 60000; await alarms.tick(); };
  return { clock, store, confirmations, alarms, rung, told, say, pass };
}

test('a timer rings until it is stopped, and can be snoozed', async () => {
  const a = setup();
  assert.match(await a.say('pon un temporizador de 10 minutos para la pizza'), /10 minutos \(pizza\)/);
  await a.pass(9);
  assert.equal(a.rung.length, 0);
  await a.pass(1);
  await a.pass(0.2);
  assert.equal(a.rung.length, 2);
  assert.match(a.rung[0], /temporizador pizza/);
  assert.match(await a.say('pospón 5 minutos'), /5 minutos/);
  await a.pass(0.5);
  assert.equal(a.rung.length, 2);
  await a.pass(5);
  assert.equal(a.rung.length, 3);
  assert.equal(await a.say('para la alarma'), 'Vale.');
  await a.pass(1);
  assert.equal(a.rung.length, 3);
});

test('a ringing alarm gives up on its own; a reminder is said once', async () => {
  const a = setup();
  await a.say('pon un temporizador de 1 minuto');
  await a.say('recuérdame en 1 hora y media llamar a Ana');
  for (let i = 0; i < 30; i++) await a.pass(0.2);
  assert.equal(a.rung.length, 12);
  await a.pass(90);
  assert.equal(a.rung.length, 12);
  assert.equal(a.told.at(-1), 'Aviso: llamar a Ana');
});

test('repeating alarms come back on the next chosen day', async () => {
  const a = setup();
  assert.match(await a.say('pon una alarma de lunes a viernes a las 7'), /07:00/);
  assert.equal(new Date(a.store.data.reminders[0].at).toISOString(), '2027-01-04T06:00:00.000Z');
  a.clock.now = Date.parse('2027-01-04T06:00:00Z');
  await a.alarms.tick();
  assert.equal(new Date(a.store.data.reminders[0].at).toISOString(), '2027-01-05T06:00:00.000Z');
  await a.say('recuérdame cada lunes sacar la basura');
  assert.equal(new Date(a.store.data.reminders.at(-1).at).toISOString(), '2027-01-04T08:00:00.000Z');
  for (const [language, text] of [['ca', "desperta'm els caps de setmana a les 9"], ['en', 'set an alarm every weekday at 7']]) {
    assert.match(await a.say(text, language), /09:00|07:00/, text);
  }
});

test('lists and notes keep things; removing them waits for confirmation', async () => {
  const a = setup();
  await a.say('añade leche a la lista de la compra');
  await a.say('apunta pan en la lista de la compra');
  assert.match(await a.say('qué hay en la lista de la compra'), /leche, pan/);
  assert.match(await a.say('quita la leche de la lista de la compra'), /confirmo/);
  assert.equal(a.store.data.list_shopping.length, 2);
  await a.confirmations.fromText('confirmo');
  assert.deepEqual(a.store.data.list_shopping, ['pan']);
  await a.say('apunta que el coche está en la planta 2');
  assert.match(await a.say('dónde he dejado el coche'), /planta 2/);
  assert.match(await a.say('borra mis notas'), /confirmo/);
  assert.equal(a.store.data.notes.length, 1);
});

test('sums and conversions, without eval', async () => {
  const a = setup();
  assert.equal(await a.say('cuánto es el 15 % de 80'), '12.');
  assert.equal(evaluate('12 por 8 más 4'), 100);
  assert.equal(evaluate('10 entre 0'), null);
  assert.equal(evaluate('process.exit(1)'), null);
  assert.equal(convert(10, 'kilómetros', 'millas').toFixed(2), '6.21');
  assert.equal(convert(100, 'grados celsius', 'fahrenheit'), 212);
  assert.equal(convert(1, 'kilos', 'millas'), null);
  assert.match(await a.say('how many miles are in 10 kilometers', 'en'), /6/);
});

test('weather uses the location from the settings', async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return Response.json(url.includes('geocoding') ? { results: [{ name: 'Girona', latitude: 41.98, longitude: 2.82 }] } : {
      current: { temperature_2m: 9.4 },
      daily: { time: ['2027-01-01', '2027-01-02'], weather_code: [0, 61], temperature_2m_max: [14, 11], temperature_2m_min: [3, 5], precipitation_probability_max: [0, 80] },
    });
  };
  assert.deepEqual(weatherTools(loadConfig({}), { fetchFn }), []);
  const tools = weatherTools(loadConfig({ WEATHER_LOCATION: 'Girona' }), { fetchFn });
  const answer = await runCommand('qué tiempo hará mañana', { tools, timeZone, actions: [] });
  assert.equal(answer, 'Mañana en Girona: con lluvia, entre 5 y 11 grados, 80 % de probabilidad de lluvia.');
  assert.match(urls[1], /latitude=41.98&longitude=2.82/);
});

test('birthdays count the days, also across the year', () => {
  const today = { year: 2026, month: 12, day: 31 };
  assert.equal(daysToBirthday('19901231', today), 0);
  assert.equal(daysToBirthday('1990-01-02', today), 2);
  assert.equal(daysToBirthday('--0101', today), 1);
  assert.equal(daysToBirthday('unknown', today), null);
});

test('a routine runs its orders by phrase or at its time', async () => {
  const config = loadConfig({ ASSISTANT_MODE: 'commands', ROUTINE_1_PHRASE: 'buenos días', ROUTINE_1_ORDERS: 'cuánto es 2 más 2; cuánto es 3 por 3', ROUTINE_1_AT: '07:00 laborables' });
  const agent = createAgent({ config, confirmations: new Confirmations(), tools: calculatorTools(config) });
  assert.equal(await agent('¡Buenos días!'), '4. 9.');
  assert.equal(dueRoutines(config.routines, new Date('2027-01-04T06:00:00Z'), timeZone).length, 1);
  assert.equal(dueRoutines(config.routines, new Date('2027-01-02T06:00:00Z'), timeZone).length, 0);
});

test('radio: only web addresses reach the speaker', async () => {
  assert.deepEqual(parseStations('Jazz=http://radio/jazz; Bad=file:///etc/passwd'), [{ name: 'Jazz', url: 'http://radio/jazz' }]);
  const played = [];
  const tools = musicTools(loadConfig({ ECHO_ADDRESS: 'speaker', RADIO_STATIONS: 'Jazz=http://radio/jazz' }), { player: { play: (urls) => played.push(...urls) }, fetchFn: async () => Response.json([{ name: 'X', url_resolved: 'file:///x' }]) });
  await runCommand('pon la radio jazz', { tools, timeZone, actions: [] });
  await runCommand('pon la radio otra', { tools, timeZone, actions: [] });
  assert.deepEqual(played, ['http://radio/jazz']);
});

test('Claude only hears what the commands miss, and only chooses', async () => {
  const config = loadConfig({ ASSISTANT_MODE: 'claude' });
  const store = memoryStore({ list_shopping: ['pan'] });
  const confirmations = new Confirmations();
  const asked = [];
  const claude = async (request) => {
    asked.push(request);
    return { actions: [{ tool: 'unknown', args: {} }, { tool: 'list_remove', args: { list: 'shopping', item: 'pan' } }], answer: '' };
  };
  const agent = createAgent({ config, confirmations, claude, tools: [...listTools(config, { store, confirmations }), ...calculatorTools(config)] });
  assert.equal(await agent('cuánto es 2 más 2'), '4.');
  assert.equal(asked.length, 0);
  assert.match(await agent('ya no me hace falta el pan'), /confirmo/);
  assert.equal(asked[0].model, 'haiku');
  assert.deepEqual(store.data.list_shopping, ['pan']);
});

test('Claude API: one request, the chosen tool runs here, nothing is sent back', async () => {
  const config = loadConfig({ ASSISTANT_MODE: 'claude_api', ANTHROPIC_API_KEY: 'test-key' });
  const sent = [];
  const fetchFn = async (url, options) => {
    sent.push({ url, ...options });
    return Response.json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'list_add', input: { item: 'café' } }] });
  };
  const store = memoryStore();
  const confirmations = new Confirmations();
  const agent = createAgent({ config, confirmations, fetchFn, tools: listTools(config, { store, confirmations }) });
  assert.match(await agent('nos hemos quedado sin café'), /café/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].redirect, 'error');
  const body = JSON.parse(sent[0].body);
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.ok(body.tools.every((t) => t.input_schema.type === 'object'));
  assert.deepEqual(store.data.list_shopping, ['café']);
});

test('dashboard: needs a session, shows what runs and removes on request', async () => {
  const vault = createVault('a'.repeat(64), join(mkdtempSync(join(tmpdir(), 'dash-')), 'salt'));
  const settings = createSettings({ ASSISTANT_MODE: 'commands' }, join(mkdtempSync(join(tmpdir(), 'dash-')), 'config.enc'), vault);
  const server = createServer(settings, { vault, setupCode: 'code' });
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    let cookie = '';
    const call = async (path, body) => {
      const res = await fetch(url + path, { method: body ? 'POST' : 'GET', headers: { cookie }, body: body && JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: res.status, data: await res.json() };
    };
    assert.equal((await call('/api/dashboard')).status, 401);
    await call('/api/setup', { code: 'code', user: 'demo', password: 'demo-password-123' });
    await call('/api/chat', { text: 'pon un temporizador de 10 minutos para la pizza' });
    let { data } = await call('/api/dashboard');
    assert.equal(data.reminders[0].name, 'pizza');
    assert.ok(Math.abs(data.reminders[0].at - data.reminders[0].created - 600000) < 1000);
    await call('/api/dashboard/action', { type: 'delete', list: 'reminders', id: data.reminders[0].id });
    await call('/api/chat', { text: 'añade pan a la lista de la compra' });
    await call('/api/chat', { text: 'quita el pan de la lista de la compra' });
    ({ data } = await call('/api/dashboard'));
    assert.equal(data.reminders.length, 0);
    assert.equal((await call('/api/dashboard/action', { type: 'confirm', id: 'other' })).status, 400);
    await call('/api/dashboard/action', { type: 'confirm', id: data.pending.id });
    assert.deepEqual((await call('/api/dashboard')).data.lists.list_shopping, []);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('verification codes: found next to the right words, opt-in and never logged', async () => {
  assert.equal(extractCode('Your verification code is 482913. It expires in 10 minutes.'), '482913');
  assert.equal(extractCode('Tu código de seguridad: 123 456'), '123456');
  assert.equal(extractCode('G-904211 is your Google verification code'), '904211');
  assert.equal(extractCode('Security notice © 2026 Example. Your code: 7731'), '7731');
  assert.equal(extractCode('Invoice 20260012 total 1234,50 EUR'), null);
  assert.equal(extractCode('Your code is at https://example.com/123456'), null);
  const env = { MAIL_HOST: 'mail', MAIL_USER: 'u', MAIL_PASSWORD: 'p' };
  assert.ok(!mailTools(loadConfig(env), {}).some((t) => t.name === 'mail_code'));
  assert.ok(mailTools(loadConfig({ ...env, MAIL_CODES: 'true' }), {}).some((t) => t.name === 'mail_code'));
  const logged = [];
  const agent = createAgent({
    config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations: new Confirmations(), audit: { add: (e) => logged.push(e) },
    tools: [{ name: 'mail_code', parameters: { required: [] }, run: async () => ({ final: 'El código es 4 8 2.' }) }],
  });
  assert.equal(await agent('dime el código de verificación que me acaba de llegar en el correo electrónico'), 'El código es 4 8 2.');
  assert.doesNotMatch(JSON.stringify(logged), /4 8 2/);
});

test('lists in Nextcloud: local items are uploaded, and removing only ticks them', async () => {
  const tasks = new Map();
  const fetchFn = async (url, { method, body }) => {
    if (method === 'PROPFIND') return new Response('<d:multistatus><d:response><d:href>/remote.php/dav/calendars/u/compra-1/</d:href><d:propstat><d:prop><d:displayname>Compra</d:displayname></d:prop></d:propstat></d:response></d:multistatus>', { status: 207 });
    if (method === 'PUT') { tasks.set(new URL(url).pathname, body); return new Response(null, { status: 201 }); }
    return new Response(`<d:multistatus>${[...tasks].map(([href, ics]) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:getetag>&quot;1&quot;</d:getetag><cal:calendar-data>${ics}</cal:calendar-data></d:prop></d:propstat></d:response>`).join('')}</d:multistatus>`, { status: 207 });
  };
  const config = loadConfig({ NEXTCLOUD_URL: 'http://cloud', NEXTCLOUD_USER: 'u', NEXTCLOUD_APP_PASSWORD: 'p', NEXTCLOUD_SHOPPING_LIST: 'compra' });
  const store = memoryStore({ list_shopping: ['pan'] });
  const confirmations = new Confirmations();
  const tools = listTools(config, { store, confirmations, fetchFn });
  assert.ok(tools.find((t) => t.name === 'list_show').untrusted);
  const say = (text) => runCommand(text, { tools, timeZone, actions: [] });
  await say('añade leche a la lista de la compra');
  assert.equal(tasks.size, 2);
  await say('quita el pan de la lista de la compra');
  await confirmations.fromText('confirmo');
  assert.equal(tasks.size, 2);
  assert.equal([...tasks.values()].filter((t) => t.includes('STATUS:COMPLETED')).length, 1);
  assert.match(await say('qué hay en la lista de la compra'), /: leche\.$/);
  assert.deepEqual(store.data.list_shopping, ['leche']);
});

test('do not disturb: by schedule or on request, holds notices and turns the speaker down', async () => {
  const clock = { now: Date.parse('2027-01-01T21:00:00Z') }; // 22:00 in Madrid
  const config = loadConfig({ QUIET_HOURS: '23:00-07:30' });
  const store = memoryStore();
  const quiet = createQuiet(config, { store, now: () => clock.now });
  const said = [], volumes = [];
  const speaker = { status: { connected: true, volume: 0.7 }, say: async (t) => said.push(t), player: { volume: (v) => volumes.push(v.level) } };
  const tick = (ringing = false) => quiet.tick({ ringing, speaker, intro: 'Mientras:' });
  assert.equal(quiet.active(), false);
  clock.now += 90 * 60000; // 23:30
  await tick();
  quiet.hold('Aviso: basura');
  await tick();
  await tick(true); // an alarm rings at the normal volume
  await tick();
  assert.deepEqual(volumes, [0.2, 0.7, 0.2]);
  assert.equal(said.length, 0);
  clock.now = Date.parse('2027-01-02T06:31:00Z'); // 07:31
  await tick();
  assert.deepEqual(volumes.at(-1), 0.7);
  assert.deepEqual(said, ['Mientras: Aviso: basura']);

  const tools = quietTools(config, { quiet });
  const say = (text) => runCommand(text, { tools, timeZone, actions: [], now: new Date(clock.now) });
  assert.match(await say('no me molestes hasta las 9'), /09:00/);
  assert.equal(quiet.active(), true);
  await say('desactiva el modo no molestar');
  assert.equal(quiet.active(), false);
  assert.match(await say('activa el modo no molestar durante 2 horas'), /09:31/);
});

test('Spotify: connects with PKCE and plays on the configured speaker', async () => {
  const calls = [];
  const fetchFn = async (url, { method = 'GET', body } = {}) => {
    calls.push(`${method} ${url.replace(/^https:\/\/(api|accounts)\.spotify\.com/, '')}`);
    if (url.includes('/api/token')) return Response.json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 });
    if (url.includes('/devices')) return Response.json({ devices: [{ id: 'phone', name: 'Phone', is_active: true }, { id: 'e1', name: 'Echo kitchen' }] });
    if (url.includes('/search')) return Response.json({ tracks: { items: [{ uri: 'spotify:track:1', name: 'Mediterráneo', artists: [{ name: 'Serrat' }] }] } });
    calls.push(body ?? '');
    return new Response(null, { status: 204 });
  };
  const config = loadConfig({ SPOTIFY_CLIENT_ID: 'client', SPOTIFY_DEVICE: 'echo' });
  const store = memoryStore();
  const spotify = createSpotify(config, { store, fetchFn });
  const tools = spotifyTools(config, { spotify });
  const say = (text) => runCommand(text, { tools, timeZone, actions: [] });
  assert.match(await say('pon mediterráneo en spotify'), /Conecta/);
  const state = new URL(spotify.authorizeUrl()).searchParams.get('state');
  await assert.rejects(spotify.finish('http://127.0.0.1:8787/spotify?code=x&state=other'));
  await spotify.finish(`http://127.0.0.1:8787/spotify?code=x&state=${state}`);
  assert.equal(store.data.spotify.refresh, 'r');
  assert.match(await say('pon mediterráneo en spotify'), /Serrat - Mediterráneo/);
  assert.ok(calls.includes('PUT /v1/me/player/play?device_id=e1'));
  assert.ok(calls.includes('{"uris":["spotify:track:1"]}'));
  await say('siguiente canción');
  assert.ok(calls.includes('POST /v1/me/player/next?device_id=e1'));
});

test('a song is downloaded into Nextcloud only after confirming', async () => {
  const runs = [], uploads = [], told = [];
  const run = async (bin, args) => {
    runs.push(args);
    if (args.includes('--flat-playlist')) return { stdout: '{"id":"abcdefghijk","title":"Serrat / Mediterráneo","duration":200}\n' };
    await writeFile(args[args.indexOf('-o') + 1], 'audio');
    return { stdout: '' };
  };
  const fetchFn = async (url, { method }) => { uploads.push(`${method} ${decodeURIComponent(new URL(url).pathname)}`); return new Response(null, { status: 201 }); };
  const config = loadConfig({ NEXTCLOUD_URL: 'http://cloud', NEXTCLOUD_USER: 'u', NEXTCLOUD_APP_PASSWORD: 'p', NEXTCLOUD_MUSIC_FOLDER: 'Music/../Voz' });
  const confirmations = new Confirmations();
  let finished;
  const done = new Promise((resolve) => { finished = resolve; });
  const tools = songTools(config, { confirmations, fetchFn, run, tell: async (t) => { told.push(t); finished(); } });
  const answer = await runCommand('descarga la canción mediterráneo de serrat', { tools, timeZone, actions: [] });
  assert.match(answer, /Serrat Mediterráneo.*3:20.*confirmo/);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].at(-1), 'ytsearch5:mediterráneo de serrat');
  assert.equal(uploads.length, 0);
  await confirmations.fromText('confirmo descarga');
  await done;
  assert.deepEqual(uploads.map((u) => u.split(' ')[0]), ['MKCOL', 'MKCOL', 'PUT']);
  assert.equal(uploads.at(-1), 'PUT /remote.php/dav/files/u/Music/Voz/Serrat Mediterráneo.m4a');
  assert.match(told[0], /Music\/Voz/);
});

test('a sample of the middle of the song can be heard before downloading', async () => {
  const runs = [], played = [];
  const run = async (bin, args) => {
    runs.push([bin, ...args]);
    if (args.includes('--flat-playlist')) return { stdout: '{"id":"abcdefghijk","title":"Tema","duration":200}\n' };
    await writeFile(args.includes('-o') ? args[args.indexOf('-o') + 1] : args.at(-1), 'audio');
    return { stdout: '' };
  };
  const config = loadConfig({ NEXTCLOUD_URL: 'http://cloud', NEXTCLOUD_USER: 'u', NEXTCLOUD_APP_PASSWORD: 'p', NEXTCLOUD_MUSIC_FOLDER: 'Music' });
  const confirmations = new Confirmations();
  const preview = {};
  let sounded;
  const sound = new Promise((resolve) => { sounded = resolve; });
  const player = { play: (urls) => { played.push(...urls); sounded(); } };
  const fetchFn = async () => assert.fail('nothing is uploaded');
  const tools = songTools(config, { confirmations, fetchFn, run, preview, player, publish: () => 'http://a/audio/1.wav', speakerOnline: () => true, tell: async () => {} });
  const say = (text) => runCommand(text, { tools, timeZone, actions: [] });
  assert.match(await say('ponme un trozo'), /No hay ninguna/);
  assert.match(await say('descarga la canción tema'), /ponme un trozo/);
  assert.match(await say('ponme la parte del medio de la canción antes de descargar'), /trozo del medio/);
  await sound;
  assert.deepEqual(played, ['http://a/audio/1.wav']);
  assert.ok(runs.some((r) => r.includes('*90-110')));
  assert.ok(preview.until > Date.now());
  assert.ok(confirmations.current(), 'still waiting for the yes');
});

test('the web can save every assistant mode it offers', () => {
  const settings = createSettings({}, join(mkdtempSync(join(tmpdir(), 'modes-')), 'config.enc'), createVault('a-master-key-for-tests', join(mkdtempSync(join(tmpdir(), 'salt-')), 'salt')));
  for (const mode of ['commands', 'claude', 'claude_api', '']) settings.update({ ASSISTANT_MODE: mode });
  assert.throws(() => settings.update({ ASSISTANT_MODE: 'other' }));
});
