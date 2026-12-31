const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Cada tarjeta: título, descripción y campos [clave, etiqueta, ejemplo]. El primer campo indica si está configurada.
const CARDS = {
  integrations: [
    ['Assistant', 'Server address and time zone', [['PUBLIC_URL', 'Public URL of this server', 'http://192.168.1.10:8787'], ['TZ', 'Time zone', 'Europe/Madrid']]],
    ['Ollama', 'Language model', [['OLLAMA_URL', 'URL', 'http://localhost:11434'], ['OLLAMA_MODEL', 'Model', 'qwen3:8b'], ['OLLAMA_THINK', 'Thinking mode']]],
    ['Jellyfin', 'Media library', [['JELLYFIN_URL', 'URL'], ['JELLYFIN_API_KEY', 'API key']]],
    ['Plex', 'Media library and sessions', [['PLEX_URL', 'URL', 'http://192.168.1.10:32400'], ['PLEX_TOKEN', 'Token']]],
    ['Sonarr', 'Upcoming episodes and queue', [['SONARR_URL', 'URL'], ['SONARR_API_KEY', 'API key']]],
    ['Radarr', 'Upcoming movies and queue', [['RADARR_URL', 'URL'], ['RADARR_API_KEY', 'API key']]],
    ['qBittorrent', 'Search and download', [['QBIT_URL', 'URL'], ['QBIT_USER', 'Username'], ['QBIT_PASSWORD', 'Password']]],
    ['Uptime Kuma', 'Monitors and outage alerts', [['UPTIMEKUMA_URL', 'URL'], ['UPTIMEKUMA_API_KEY', 'API key']]],
    ['Home Assistant', 'Lights, plugs and sensors', [['HOMEASSISTANT_URL', 'URL'], ['HOMEASSISTANT_TOKEN', 'Long-lived access token']]],
    ['Nextcloud', 'Calendar, contacts and files', [['NEXTCLOUD_URL', 'URL'], ['NEXTCLOUD_USER', 'Username'], ['NEXTCLOUD_APP_PASSWORD', 'App password'], ['NEXTCLOUD_CALENDAR', 'Calendar', 'personal']]],
    ['Mail', 'Read and send through IMAP/SMTP', [['MAIL_HOST', 'Host'], ['MAIL_IMAP_PORT', 'IMAP port', '1143'], ['MAIL_SMTP_PORT', 'SMTP port', '1025'], ['MAIL_USER', 'Username'], ['MAIL_PASSWORD', 'Password'], ['MAIL_SELF_SIGNED', 'Accept self-signed certificate (true/false)', 'false']]],
    ['ntfy', 'Phone notifications and confirmations', [['NTFY_URL', 'URL'], ['NTFY_TOPIC', 'Topic'], ['NTFY_TOKEN', 'Token']]],
    ['Vaultisse', 'Health checks and stats', [['VAULTISSE_URL', 'URL'], ['VAULTISSE_STATS_URL', 'Stats URL'], ['VAULTISSE_STATS_TOKEN', 'Stats token']]],
    ['Unraid', 'Array, disks and containers', [['UNRAID_URL', 'URL'], ['UNRAID_API_KEY', 'API key (read only)']]],
    ['UPS', 'Battery status through apcupsd', [['UPS_ADDRESS', 'Address', '192.168.1.10:3551']]],
    ['Backups', 'Heartbeat from your backup script', [['HEARTBEAT_TOKEN', 'Heartbeat token']]],
    ['News', 'RSS or Atom headlines', [['NEWS_FEEDS', 'Feed URLs, separated by spaces']]],
    ['Custom APIs', 'Any HTTP API', [['GENERIC_APIS', 'Definitions (JSON list)', '[{"name": "printer", "description": "3D printer status", "url": "http://…"}]'], ['GENERIC_SECRETS', 'Secrets (JSON object)', '{"printer": "key"}']]],
  ],
  voice: [
    ['Language and voice', 'What it understands and how it sounds. A new voice is downloaded the first time.', [['LANGUAGE_CODE', 'Language'], ['PIPER_VOICE', 'Voice']]],
    ['Echo', 'ESPHome voice satellite', [['ECHO_ADDRESS', 'Address', '192.168.1.20:6053'], ['WAKE_WORD', 'Wake word', 'okay_nabu'], ['VAD_THRESHOLD', 'Voice detection threshold', '500']]],
    ['Speech engines', 'Whisper and Piper', [['WHISPER_ADDRESS', 'Whisper address'], ['PIPER_ADDRESS', 'Piper address']]],
    ['SIP calls', 'Phone account for the Echo', [['SIP_SERVER', 'Server'], ['SIP_USER', 'Username'], ['SIP_PASSWORD', 'Password'], ['SIP_TRANSPORT', 'Transport (tls, tcp, udp)', 'tls']]],
    ['Buttons', 'Phrases run by holding a button', [['BUTTON_ACTION_HOLD', 'Idle: hold action'], ['BUTTON_VOL_UP_HOLD', 'Idle: hold volume up'], ['BUTTON_VOL_DOWN_HOLD', 'Idle: hold volume down'], ['PENDING_ACTION_HOLD', 'Pending: hold action', 'cancelar'], ['PENDING_VOL_UP_HOLD', 'Pending: hold volume up', 'confirmar'], ['PENDING_VOL_DOWN_HOLD', 'Pending: hold volume down', 'cancelar']]],
  ],
};

// Lo que necesita cada servicio para funcionar, cuando no basta con el primer campo.
const REQUIRED = {
  Jellyfin: ['JELLYFIN_URL', 'JELLYFIN_API_KEY'], Plex: ['PLEX_URL', 'PLEX_TOKEN'],
  Sonarr: ['SONARR_URL', 'SONARR_API_KEY'], Radarr: ['RADARR_URL', 'RADARR_API_KEY'],
  'Uptime Kuma': ['UPTIMEKUMA_URL', 'UPTIMEKUMA_API_KEY'], 'Home Assistant': ['HOMEASSISTANT_URL', 'HOMEASSISTANT_TOKEN'],
  Nextcloud: ['NEXTCLOUD_URL', 'NEXTCLOUD_USER', 'NEXTCLOUD_APP_PASSWORD'], Mail: ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASSWORD'],
  ntfy: ['NTFY_URL', 'NTFY_TOPIC'], Unraid: ['UNRAID_URL', 'UNRAID_API_KEY'],
};
const HAS_DEFAULT = ['Ollama', 'Language and voice', 'Buttons'];

const LANGUAGE_NAMES = { es: 'Spanish', ca: 'Catalan', en: 'English' };
const WAKE_WORDS = [['okay_nabu', 'Okay Nabu'], ['hey_jarvis', 'Hey Jarvis'], ['hey_mycroft', 'Hey Mycroft'], ['alexa', 'Alexa'], ['computer', 'Computer'], ['jarvis', 'Jarvis'], ['hey_friday', 'Hey Friday'], ['glados', 'GLaDOS']];
let choices = { languages: {}, words: WAKE_WORDS };

function select(f, options) {
  // Un valor guardado que no esté en la lista no debe perderse al guardar.
  const all = [['', 'Default'], ...options];
  if (f.value && !all.some(([value]) => value === f.value)) all.push([f.value, f.value]);
  const node = el('select', { name: f.key }, ...all.map(([value, textContent]) => el('option', { value, textContent })));
  node.value = f.value;
  return node;
}
const voiceOptions = (language) => (choices.languages[language || 'es']?.voices ?? []).map((v) => [v, v.replace(/-/g, ' · ')]);

async function api(path, body) {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function field(f, label, example = '') {
  if (f.key === 'OLLAMA_THINK') {
    const node = el('select', { name: f.key }, el('option', { value: '', textContent: 'Off (faster)' }), el('option', { value: 'on', textContent: 'On (model default, slower)' }));
    node.value = f.value;
    return el('label', {}, label, node);
  }
  if (f.key === 'LANGUAGE_CODE') return el('label', {}, label, select(f, Object.keys(choices.languages).map((code) => [code, LANGUAGE_NAMES[code] ?? code])));
  if (f.key === 'PIPER_VOICE') return el('label', {}, label, select(f, voiceOptions(document.querySelector('[name=LANGUAGE_CODE]')?.value ?? choices.language)));
  if (f.key === 'WAKE_WORD') return el('label', {}, label, select(f, choices.words));
  const long = f.key === 'GENERIC_APIS';
  const input = el(long ? 'textarea' : 'input', {
    name: f.key, value: f.value, autocomplete: 'off', spellcheck: false,
    placeholder: f.secret && f.set ? 'Saved (leave empty to keep)' : example,
  });
  if (long) input.rows = 8;
  else input.type = f.secret ? 'password' : 'text';
  return el('label', {}, label, input);
}

async function load() {
  const fields = new Map((await api('/api/settings')).map((f) => [f.key, f]));
  const echo = await api('/api/echo');
  choices = {
    languages: await api('/api/voices'),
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
    return details;
  };
  // Un campo nuevo sin tarjeta no debe desaparecer de la web.
  const known = new Set(Object.values(CARDS).flat().flatMap(([, , list]) => list.map(([key]) => key)));
  const rest = [...fields.keys()].filter((key) => !known.has(key)).map((key) => [key, key]);
  for (const [id, cards] of Object.entries(CARDS)) {
    const all = id === 'integrations' && rest.length ? [...cards, ['Other', 'More settings', rest]] : cards;
    $(id).replaceChildren(...all.map(card));
  }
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
      if (tab.dataset.tab === 'voicePane') await showEcho();
      if (tab.dataset.tab === 'activityPane') await showLog();
    } catch (err) { $('status').textContent = err.message; }
  });
}

// Al cambiar de idioma cambian las voces posibles.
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
  const entries = (await api('/api/log')).map((e) => {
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
  const e = await api('/api/echo');
  $('echo').textContent = e.connected ? 'Connected' : `Offline${e.error ? `: ${e.error}` : ''}`;
  $('echo').className = `badge${e.connected ? ' ok' : ''}`;
  $('words').textContent = e.wakeWords.map((w) => `${w.id} (${w.name})`).join(', ') || '-';
}

async function enter() {
  await load();
  $('loginWrap').hidden = true;
  $('app').hidden = false;
}

async function start() {
  try { await enter(); }
  catch {
    setup = (await api('/api/status')).setup;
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
  await api(setup ? '/api/setup' : '/api/login', { code: $('code').value.trim(), user: $('user').value, password: $('password').value });
  $('password').value = '';
  await enter();
});
on('reload', 'click', 'status', showLog);
on('sip', 'click', 'status', async () => { await api('/api/echo/sip', {}); $('status').textContent = 'Account sent. If you just edited it, save first.'; });
on('logout', 'click', 'status', async () => { await api('/api/logout', {}); location.reload(); });
on('settings', 'submit', 'status', async () => {
  await api('/api/settings', Object.fromEntries(new FormData($('settings'))));
  await load();
  $('status').textContent = 'Saved and applied.';
});
on('test', 'click', 'status', async () => {
  $('status').textContent = 'Testing...';
  const results = await api('/api/test', {});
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
  try { reply.textContent = (await api('/api/chat', { text })).answer; }
  catch (err) { reply.textContent = err.message; reply.classList.add('err'); }
  $('messages').scrollTop = $('messages').scrollHeight;
});
start();
