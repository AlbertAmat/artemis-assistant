import { startDashboard } from './dashboard.js';
import { startTour } from './tour.js';
import { loadUsers, newUser, loadAccount } from './users.js';

export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Each card: title, description and fields [key, label, example]. The first field tells whether it is configured.
const CARDS = {
  integrations: [
    ['Assistant', 'Server address and time zone', [['PUBLIC_URL', 'Public URL of this server', 'http://192.168.1.10:8787'], ['TZ', 'Time zone', 'Europe/Madrid'], ['ASSISTANT_MODE', 'Mode']]],
    ['Weather', 'Your location, for the forecast (Open-Meteo)', [['WEATHER_LOCATION', 'Town, or latitude,longitude', 'Girona']]],
    ['Do not disturb', 'Quiet hours. Alarms still ring', [['QUIET_HOURS', 'Hours, e.g. 23:00-07:30', '23:00-07:30'], ['QUIET_VOLUME', 'Speaker volume while quiet (0-100)', '20']]],
    ['Radio', 'Your own stations (others are searched online)', [['RADIO_STATIONS', 'Name=URL; Name=URL', 'Jazz=https://example.org/jazz.mp3']]],
    ['Routines', 'One phrase or a time that runs several orders', [1, 2, 3].flatMap((n) => [
      [`ROUTINE_${n}_PHRASE`, `Routine ${n}: phrase`, n === 1 ? 'good morning' : ''],
      [`ROUTINE_${n}_ORDERS`, `Routine ${n}: orders, separated by ;`, n === 1 ? "what's the weather; what do I have today; news" : ''],
      [`ROUTINE_${n}_AT`, `Routine ${n}: run by itself at (optional)`, n === 1 ? '07:00 weekdays' : ''],
    ])],
    ['Claude', 'For what the commands miss (Claude Code or API)', [['CLAUDE_MODEL', 'Model: haiku, sonnet or opus', 'haiku'], ['ANTHROPIC_API_KEY', 'API key (only for the Claude API)']]],
    ['Ollama', 'Language model', [['OLLAMA_URL', 'URL', 'http://localhost:11434'], ['OLLAMA_MODEL', 'Model', 'qwen3:8b'], ['OLLAMA_THINK', 'Thinking mode']]],
    ['Jellyfin', 'Media library', [['JELLYFIN_URL', 'URL'], ['JELLYFIN_API_KEY', 'API key']]],
    ['Plex', 'Media library and sessions', [['PLEX_URL', 'URL', 'http://192.168.1.10:32400'], ['PLEX_TOKEN', 'Token']]],
    ['Sonarr', 'Upcoming episodes and queue', [['SONARR_URL', 'URL'], ['SONARR_API_KEY', 'API key']]],
    ['Radarr', 'Upcoming movies and queue', [['RADARR_URL', 'URL'], ['RADARR_API_KEY', 'API key']]],
    ['qBittorrent', 'Search and download', [['QBIT_URL', 'URL'], ['QBIT_USER', 'Username'], ['QBIT_PASSWORD', 'Password']]],
    ['Uptime Kuma', 'Monitors and outage alerts', [['UPTIMEKUMA_URL', 'URL'], ['UPTIMEKUMA_API_KEY', 'API key']]],
    ['Home Assistant', 'Lights, plugs and sensors', [['HOMEASSISTANT_URL', 'URL'], ['HOMEASSISTANT_TOKEN', 'Long-lived access token']]],
    ['Nextcloud', 'Calendar, contacts and files', [['NEXTCLOUD_URL', 'URL'], ['NEXTCLOUD_USER', 'Username'], ['NEXTCLOUD_APP_PASSWORD', 'App password'], ['NEXTCLOUD_CALENDAR', 'Calendar', 'personal'], ['NEXTCLOUD_SHOPPING_LIST', 'Task list for shopping (optional)', 'Compra'], ['NEXTCLOUD_TODO_LIST', 'Task list for to-dos (optional)', 'Tareas'], ['NEXTCLOUD_MUSIC_FOLDER', 'Folder for downloaded songs (optional)', 'Music']]],
    ['Google', 'Calendar and Tasks', [['GOOGLE_CLIENT_ID', 'Client ID of your Google Cloud app (Desktop app)'], ['GOOGLE_CLIENT_SECRET', 'Client secret']]],
    ['Spotify', 'Play by voice (needs Premium)', [['SPOTIFY_CLIENT_ID', 'Client ID of your Spotify app'], ['SPOTIFY_DEVICE', 'Speaker name in Spotify', 'Kitchen']]],
    ['Mail', 'Read and send through IMAP/SMTP', [['MAIL_HOST', 'Host'], ['MAIL_IMAP_PORT', 'IMAP port', '1143'], ['MAIL_SMTP_PORT', 'SMTP port', '1025'], ['MAIL_USER', 'Username'], ['MAIL_PASSWORD', 'Password'], ['MAIL_SELF_SIGNED', 'Accept self-signed certificate (true/false)', 'false'], ['MAIL_CODES', 'Say verification codes aloud (true/false)', 'false']]],
    ['ntfy', 'Phone notifications and confirmations', [['NTFY_URL', 'URL'], ['NTFY_TOPIC', 'Topic'], ['NTFY_TOKEN', 'Token']]],
    ['Vaultisse', 'Health checks and stats', [['VAULTISSE_URL', 'URL'], ['VAULTISSE_STATS_URL', 'Stats URL'], ['VAULTISSE_STATS_TOKEN', 'Stats token']]],
    ['Unraid', 'Array, disks and containers', [['UNRAID_URL', 'URL'], ['UNRAID_API_KEY', 'API key (read only)']]],
    ['UPS', 'Battery status through apcupsd', [['UPS_ADDRESS', 'Address', '192.168.1.10:3551']]],
    ['Backups', 'Heartbeat from your backup script', [['HEARTBEAT_TOKEN', 'Heartbeat token']]],
    ['News', 'RSS or Atom headlines', [['NEWS_FEEDS', 'Feed URLs, separated by spaces']]],
  ],
  voice: [
    ['Language and voice', 'What it understands and how it sounds. A new voice is downloaded the first time.', [['LANGUAGE_CODE', 'Language'], ['PIPER_VOICE', 'Voice']]],
    ['Speaker', 'ESPHome voice satellite', [['ECHO_NAME', 'Name (the room it is in)', 'Kitchen'], ['ECHO_ADDRESS', 'Address', '192.168.1.20:6053'], ['ECHO_PERSON', 'Default user'], ['WAKE_WORD', 'Wake word', 'okay_nabu'], ['VAD_THRESHOLD', 'Voice detection threshold', '500']]],
    ['More speakers', 'One per room, each with its name', [2, 3, 4, 5, 6].flatMap((n) => [[`SPEAKER_${n}_NAME`, `Speaker ${n}: name`, n === 2 ? 'Living room' : ''], [`SPEAKER_${n}_ADDRESS`, `Speaker ${n}: address`, n === 2 ? '192.168.1.21:6053' : ''], [`SPEAKER_${n}_PERSON`, `Speaker ${n}: default user`]])],
    ['Speech engines', 'Whisper and Piper', [['WHISPER_ADDRESS', 'Whisper address'], ['PIPER_ADDRESS', 'Piper address']]],
    ['SIP calls', 'Phone account for the speaker (TECHO5 only)', [['SIP_SERVER', 'Server'], ['SIP_USER', 'Username'], ['SIP_PASSWORD', 'Password'], ['SIP_TRANSPORT', 'Transport (tls, tcp, udp)', 'tls'], ['CALL_ASK_LINE', 'Which phone to call with']]],
    ['Buttons', 'Phrases run by holding a button', [['BUTTON_ACTION_HOLD', 'Idle: hold action'], ['BUTTON_VOL_UP_HOLD', 'Idle: hold volume up'], ['BUTTON_VOL_DOWN_HOLD', 'Idle: hold volume down'], ['PENDING_ACTION_HOLD', 'Pending: hold action', 'cancel'], ['PENDING_VOL_UP_HOLD', 'Pending: hold volume up', 'confirm'], ['PENDING_VOL_DOWN_HOLD', 'Pending: hold volume down', 'cancel']]],
  ],
};

// What each service needs to work, when the first field is not enough.
const REQUIRED = {
  Speaker: ['ECHO_ADDRESS'], 'More speakers': ['SPEAKER_2_ADDRESS'],
  Jellyfin: ['JELLYFIN_URL', 'JELLYFIN_API_KEY'], Plex: ['PLEX_URL', 'PLEX_TOKEN'],
  Sonarr: ['SONARR_URL', 'SONARR_API_KEY'], Radarr: ['RADARR_URL', 'RADARR_API_KEY'],
  'Uptime Kuma': ['UPTIMEKUMA_URL', 'UPTIMEKUMA_API_KEY'], 'Home Assistant': ['HOMEASSISTANT_URL', 'HOMEASSISTANT_TOKEN'],
  Nextcloud: ['NEXTCLOUD_URL', 'NEXTCLOUD_USER', 'NEXTCLOUD_APP_PASSWORD'], Mail: ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASSWORD'],
  ntfy: ['NTFY_URL', 'NTFY_TOPIC'], Unraid: ['UNRAID_URL', 'UNRAID_API_KEY'],
};
const HAS_DEFAULT = ['Claude', 'Ollama', 'Language and voice', 'Buttons'];

const LANGUAGE_NAMES = { es: 'Spanish', ca: 'Catalan', en: 'English' };
const WAKE_WORDS = [['okay_nabu', 'Okay Nabu'], ['hey_jarvis', 'Hey Jarvis'], ['hey_mycroft', 'Hey Mycroft'], ['alexa', 'Alexa'], ['computer', 'Computer'], ['jarvis', 'Jarvis'], ['hey_friday', 'Hey Friday'], ['glados', 'GLaDOS']];
let choices = { languages: {}, words: WAKE_WORDS };

function select(f, options) {
  // A saved value that is not in the list must not be lost on save.
  const all = [['', 'Default'], ...options];
  if (f.value && !all.some(([value]) => value === f.value)) all.push([f.value, f.value]);
  const node = el('select', { name: f.key }, ...all.map(([value, textContent]) => el('option', { value, textContent })));
  node.value = f.value;
  return node;
}
const voiceOptions = (language) => (choices.languages[language || 'es']?.voices ?? []).map((v) => [v, v.replace(/-/g, ' · ')]);

export async function request(path, body) {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function field(f, label, example = '') {
  if (f.key === 'ASSISTANT_MODE') {
    const node = el('select', { name: f.key }, el('option', { value: '', textContent: 'AI (Ollama)' }), el('option', { value: 'commands', textContent: 'Fixed commands (no AI)' }), el('option', { value: 'claude', textContent: 'Fixed commands, then your Claude Code' }), el('option', { value: 'claude_api', textContent: 'Fixed commands, then the Claude API' }));
    node.value = f.value;
    return el('label', {}, label, node);
  }
  if (f.key === 'CALL_ASK_LINE') {
    const node = el('select', { name: f.key }, el('option', { value: '', textContent: 'Do not ask (PBX decides)' }), el('option', { value: 'on', textContent: 'Ask: mine or the server phone' }));
    node.value = f.value;
    return el('label', {}, label, node);
  }
  if (f.key === 'OLLAMA_THINK') {
    const node = el('select', { name: f.key }, el('option', { value: '', textContent: 'Off (faster)' }), el('option', { value: 'on', textContent: 'On (model default, slower)' }));
    node.value = f.value;
    return el('label', {}, label, node);
  }
  if (f.key === 'LANGUAGE_CODE') return el('label', {}, label, select(f, Object.keys(choices.languages).map((code) => [code, LANGUAGE_NAMES[code] ?? code])));
  if (f.key === 'PIPER_VOICE') return el('label', {}, label, select(f, voiceOptions(document.querySelector('[name=LANGUAGE_CODE]')?.value ?? choices.language)));
  if (f.key.endsWith('_PERSON')) return el('label', {}, label, select(f, choices.users));
  if (f.key === 'WAKE_WORD') return el('label', {}, label, select(f, choices.words));
  const input = el('input', {
    name: f.key, value: f.value, autocomplete: 'off', spellcheck: false,
    placeholder: f.secret && f.set ? 'Saved (leave empty to keep)' : example,
  });
  input.type = f.secret ? 'password' : 'text';
  return el('label', {}, label, input);
}

let catalog = [];

let me = { admin: true };

/** Only the administrator has settings to load; everybody has their account. */
async function load() {
  me = await request('/api/me');
  for (const id of ['integrationsPane', 'voicePane']) document.querySelector(`[data-tab=${id}]`).hidden = !me.admin;
  await loadAccount(me, load);
  if (!me.admin) return;
  // Self-hosted services describe their own cards.
  catalog = await request('/api/services');
  for (const s of catalog) REQUIRED[s.name] = s.required;
  const fields = new Map((await request('/api/settings')).map((f) => [f.key, f]));
  const echo = await request('/api/echo');
  choices = {
    users: (await request('/api/users')).map((u) => [u.id, u.name]),
    languages: await request('/api/voices'),
    language: fields.get('LANGUAGE_CODE')?.value,
    words: echo.wakeWords.length ? echo.wakeWords.map((w) => [w.id, w.name]) : WAKE_WORDS,
  };
  const open = new Set([...document.querySelectorAll('details[open]')].map((d) => d.dataset.name));
  const card = ([name, about, list]) => {
    const present = list.filter(([key]) => fields.has(key));
    const set = (REQUIRED[name] ?? [list[0][0]]).every((key) => fields.get(key)?.set);
    const unset = HAS_DEFAULT.includes(name) ? 'Default' : 'Not set';
    const details = el('details', { className: 'card', open: open.has(name) },
      el('summary', {},
        el('div', {}, el('h3', { textContent: name }), el('p', { className: 'muted', textContent: about })),
        el('span', { className: `badge${set ? ' ok' : ''}`, textContent: set ? 'Configured' : unset })),
      el('div', { className: 'body' }, ...present.map(([key, label, example]) => field(fields.get(key), label, example))));
    details.dataset.name = name;
    details.dataset.added = set;
    return details;
  };
  // A new field without a card must not disappear from the web.
  const services = catalog.map((s) => [s.name, `${s.category} · ${s.about}`, s.fields]);
  const known = new Set([...Object.values(CARDS).flat(), ...services].flatMap(([, , list]) => list.map(([key]) => key)));
  const rest = [...fields.keys()].filter((key) => !known.has(key) && !key.startsWith('GENERIC_')).map((key) => [key, key]);
  for (const [id, cards] of Object.entries(CARDS)) {
    const all = id === 'integrations' ? [...cards, ...services, ...(rest.length ? [['Other', 'More settings', rest]] : [])] : cards;
    $(id).replaceChildren(...all.map(card));
  }
  for (const service of ['Google', 'Spotify']) await accountLogin(service);
  filterCards();
  await loadApis();
  await loadUsers(load);
}

const HOW = {
  Google: 'In console.cloud.google.com enable the Calendar and Tasks APIs, publish the consent screen ("In production") and create an OAuth client of type "Desktop app". Paste its ID and secret here and save.',
  Spotify: 'Create an app at developer.spotify.com with the redirect URI http://127.0.0.1:8787/spotify, paste its Client ID here and save.',
};

/** Allows the assistant into a Google or Spotify account, from inside its card. */
async function accountLogin(name) {
  const service = name.toLowerCase();
  const card = document.querySelector(`[data-name=${name}]`);
  if (!card) return;
  const { configured, connected } = await request(`/api/${service}`);
  const message = el('p', { className: 'muted', textContent: connected ? 'Account connected.' : configured ? 'Not connected yet.' : HOW[name] });
  card.querySelector('.body').append(message);
  if (connected) return;
  card.dataset.added = false;
  Object.assign(card.querySelector('.badge'), { className: 'badge', textContent: 'Not set' });
  if (!configured) return;
  // No "name", so it is not sent with the settings.
  const address = el('input', { type: 'text', placeholder: `http://127.0.0.1:8787/${service}?code=…`, autocomplete: 'off' });
  const link = el('a', { target: '_blank', rel: 'noopener noreferrer', textContent: `Open ${name} and allow access`, hidden: true });
  const connect = el('button', { type: 'button', textContent: 'Connect account' });
  const done = el('button', { type: 'button', textContent: 'Finish', hidden: true });
  const paste = el('label', { hidden: true }, 'Then the page will not load. That is expected: paste its whole address here', address);
  const run = async (fn) => { try { await fn(); } catch (err) { message.textContent = err.message; } };
  connect.onclick = () => run(async () => {
    link.href = (await request(`/api/${service}/start`, {})).url;
    link.hidden = paste.hidden = done.hidden = false;
    connect.hidden = true;
  });
  done.onclick = () => run(async () => { await request(`/api/${service}/finish`, { address: address.value }); await load(); });
  card.querySelector('.body').append(connect, link, paste, done);
}

let show = 'all';

function filterCards() {
  const wanted = $('filter').value.trim().toLowerCase();
  const cards = [...$('integrations').children];
  for (const card of cards) {
    const added = card.dataset.added === 'true';
    card.hidden = !card.querySelector('summary div').textContent.toLowerCase().includes(wanted) || (show !== 'all' && added !== (show === 'added'));
  }
  const total = cards.filter((c) => c.dataset.added === 'true').length;
  for (const button of document.querySelectorAll('[data-show]')) {
    const count = { all: cards.length, added: total, missing: cards.length - total }[button.dataset.show];
    button.textContent = `${{ all: 'All', added: 'Added', missing: 'Not added' }[button.dataset.show]} (${count})`;
    button.setAttribute('aria-pressed', button.dataset.show === show);
  }
  $('noCards').hidden = cards.some((c) => !c.hidden);
}

// The fields have no "name", so they are not sent with the main form.
function apiCard(api = { name: '', description: '', url: '', method: 'GET', auth: 'none', user: '', authHeader: '', body: '' }) {
  const inputs = {};
  const row = (key, label, node) => { inputs[key] = node; return el('label', {}, label, node); };
  const input = (key, label, placeholder = '', type = 'text') =>
    row(key, label, el('input', { type, value: api[key] ?? '', placeholder, autocomplete: type === 'password' ? 'new-password' : 'off', spellcheck: false }));
  const choice = (key, label, options) => {
    const node = el('select', {}, ...options.map(([value, textContent]) => el('option', { value, textContent })));
    node.value = api[key];
    return row(key, label, node);
  };
  const rows = [
    input('name', 'Name', 'printer'),
    input('description', 'Description (when should the assistant use it?)', '3D printer status'),
    input('url', 'URL', 'http://192.168.1.30/api/status — use {{id}} for a parameter'),
    choice('method', 'Method', [['GET', 'GET (read)'], ['POST', 'POST (asks to confirm)'], ['PUT', 'PUT (asks to confirm)'], ['PATCH', 'PATCH (asks to confirm)'], ['DELETE', 'DELETE (confirm on phone)']]),
    choice('auth', 'Authentication', [['none', 'None'], ['bearer', 'Bearer token'], ['basic', 'Username and password'], ['header', 'API key in a header']]),
    input('authHeader', 'Header name', 'X-Api-Key'),
    input('user', 'Username'),
    input('token', 'Token or password', api.hasToken ? 'Saved (leave empty to keep)' : '', 'password'),
    row('body', 'JSON body (optional)', el('textarea', { rows: 3, value: api.body, placeholder: '{"state": "{{state}}"}' })),
  ];
  const show = () => {
    const auth = inputs.auth.value;
    inputs.authHeader.parentNode.hidden = auth !== 'header';
    inputs.user.parentNode.hidden = auth !== 'basic';
    inputs.token.parentNode.hidden = auth === 'none';
    inputs.body.parentNode.hidden = ['GET', 'DELETE'].includes(inputs.method.value);
  };
  inputs.auth.addEventListener('change', show);
  inputs.method.addEventListener('change', show);
  show();

  const message = el('pre', { role: 'status' });
  const run = async (path, data) => {
    try { await request(path, data); await loadApis(); }
    catch (err) { message.textContent = err.message; }
  };
  const save = () => run('/api/apis', {
    original: api.name, ...Object.fromEntries(Object.entries(inputs).map(([key, node]) => [key, node.parentNode.hidden ? '' : node.value])),
  });
  const buttons = [el('button', { type: 'button', textContent: api.name ? 'Save' : 'Add', onclick: save })];
  // Deleting takes a second click.
  const remove = el('button', { type: 'button', className: 'ghost', textContent: api.name ? 'Delete' : 'Cancel' });
  remove.onclick = () => {
    if (!api.name) return details.remove();
    if (remove.textContent === 'Delete') { remove.textContent = 'Click again to delete'; return; }
    run('/api/apis/delete', { name: api.name });
  };
  buttons.push(remove);

  const details = el('details', { className: 'card', open: !api.name },
    el('summary', {},
      el('div', {}, el('h3', { textContent: api.name || 'New API' }), el('p', { className: 'muted', textContent: api.description })),
      el('span', { className: 'badge', textContent: api.method })),
    el('div', { className: 'body' }, ...rows, ...buttons, message));
  // Enter saves this API, not the general settings.
  details.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    save();
  });
  return details;
}

async function loadApis() {
  $('apis').replaceChildren(...(await request('/api/apis')).map(apiCard));
}

function showTab(id) {
  for (const pane of document.querySelectorAll('.pane')) pane.hidden = pane.id !== id;
  for (const tab of document.querySelectorAll('[data-tab]')) tab.setAttribute('aria-selected', tab.dataset.tab === id);
  $('savebar').hidden = !['integrationsPane', 'voicePane'].includes(id);
  $('status').textContent = '';
}
for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click', async () => {
    showTab(tab.dataset.tab);
    try {
      if (tab.dataset.tab === 'dashboardPane') await startDashboard();
      if (tab.dataset.tab === 'voicePane') await showEcho();
      if (tab.dataset.tab === 'activityPane') await showLog();
    } catch (err) { $('status').textContent = err.message; }
  });
}

$('filter').addEventListener('input', filterCards);
for (const button of document.querySelectorAll('[data-show]')) button.addEventListener('click', () => { show = button.dataset.show; filterCards(); });
// Enter in the search box must not save the settings.
$('filter').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });

// Changing the language changes the available voices.
$('settings').addEventListener('change', (e) => {
  if (e.target.name !== 'LANGUAGE_CODE') return;
  const voice = $('settings').elements.PIPER_VOICE;
  voice.replaceWith(select({ key: 'PIPER_VOICE', value: '' }, voiceOptions(e.target.value)));
});

const on = (id, event, output, fn) => $(id).addEventListener(event, async (e) => {
  e.preventDefault();
  try { await fn(); } catch (err) { $(output).textContent = err.message; }
});

let setup = false;

async function showLog() {
  const entries = (await request('/api/log')).map((e) => {
    const actions = (e.actions ?? []).map((a) => `${a.tool} ${a.args ?? ''} ${a.ok === false ? '(failed)' : ''}`).join(', ');
    const when = [e.at && new Date(e.at).toLocaleString('en-GB'), e.source].filter(Boolean).join(' · ');
    return el('li', { className: 'card' },
      el('p', { className: 'muted', textContent: when }),
      el('p', { textContent: [e.text, e.answer].filter(Boolean).join(' → ') }),
      el('p', { className: 'muted', textContent: [actions, e.error].filter(Boolean).join(' · ') }));
  });
  $('log').replaceChildren(...entries);
}

async function showEcho() {
  const e = await request('/api/echo');
  const speakers = e.speakers.length ? e.speakers : [{ name: '', connected: false }];
  $('echo').replaceChildren(...speakers.map((s) => el('span', {
    className: `badge${s.connected ? ' ok' : ''}`,
    textContent: [s.name, s.connected ? 'Connected' : `Offline${s.error ? `: ${s.error}` : ''}`].filter(Boolean).join(': '),
  })));
  $('words').textContent = e.wakeWords.map((w) => `${w.id} (${w.name})`).join(', ') || '-';
}

async function enter() {
  await load();
  $('loginWrap').hidden = true;
  $('app').hidden = false;
  await startDashboard();
  if (me.admin) await startTour(load);
}

async function start() {
  try { await enter(); }
  catch {
    setup = (await request('/api/status')).setup;
    $('codeRow').hidden = !setup;
    $('enter').textContent = setup ? 'Create account' : 'Sign in';
    $('loginWrap').hidden = false;
  }
}

function say(text, kind = '') {
  $('empty')?.remove();
  const bubble = el('div', { className: `msg ${kind}`, textContent: text });
  $('messages').append(bubble);
  $('messages').scrollTop = $('messages').scrollHeight;
  return bubble;
}

on('login', 'submit', 'loginError', async () => {
  await request(setup ? '/api/setup' : '/api/login', { code: $('code').value.trim(), user: $('user').value, password: $('password').value });
  $('password').value = '';
  await enter();
});
on('reload', 'click', 'status', showLog);
on('guide', 'click', 'status', () => startTour(load, { force: true }));
on('addUser', 'click', 'status', async () => newUser(load));
on('addApi', 'click', 'status', async () => { $('apis').append(apiCard()); });
on('sip', 'click', 'status', async () => { await request('/api/echo/sip', {}); $('status').textContent = 'Account sent. If you just edited it, save first.'; });
on('logout', 'click', 'status', async () => { await request('/api/logout', {}); location.reload(); });
on('settings', 'submit', 'status', async () => {
  await request('/api/settings', Object.fromEntries(new FormData($('settings'))));
  await load();
  $('status').textContent = 'Saved and applied.';
});
on('test', 'click', 'status', async () => {
  $('status').textContent = 'Testing...';
  const results = await request('/api/test', {});
  for (const card of $('integrations').children) {
    const result = results.find((r) => r.startsWith(`${card.dataset.name}:`));
    if (!result) continue;
    const down = result.includes('NOT responding');
    Object.assign(card.querySelector('.badge'), { className: `badge ${down ? 'bad' : 'ok'}`, textContent: down ? 'Unreachable' : 'Reachable' });
  }
  $('status').textContent = results.join('\n') || 'Nothing to test yet.';
});
$('chat').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  $('text').value = '';
  say(text, 'me');
  const reply = say('Thinking...');
  try { reply.textContent = (await request('/api/chat', { text })).answer; }
  catch (err) { reply.textContent = err.message; reply.classList.add('err'); }
  $('messages').scrollTop = $('messages').scrollHeight;
});
start();
