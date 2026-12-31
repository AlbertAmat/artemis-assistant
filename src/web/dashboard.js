// The dashboard pane: asks for the state every 3 seconds and moves the countdowns every second.
import { el, $, request } from './app.js';

const MODES = { ai: 'AI (Ollama)', commands: 'Fixed commands', claude: 'Commands + Claude Code', claude_api: 'Commands + Claude API' };
let state, offset = 0, armed = null, timer;

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  const days = Math.floor(s / 86400);
  return `${days ? `${days} d ` : ''}${s >= 3600 ? `${two(Math.floor(s / 3600) % 24)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};
const when = (at) => new Date(at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

async function act(body) {
  try { await request('/api/dashboard/action', body); }
  catch (err) { $('dashError').textContent = err.message; }
  await refresh();
}

/** Removing takes a second click. The armed button survives the redraws. */
function removeButton(list, id) {
  const key = `${list}:${id}`;
  return el('button', {
    type: 'button', className: `remove${armed === key ? ' armed' : ''}`, textContent: armed === key ? 'Sure?' : '✕', ariaLabel: 'Remove',
    onclick: () => {
      if (armed !== key) { armed = key; draw(); return; }
      armed = null;
      act({ type: 'delete', list, id });
    },
  });
}

const div = (className, ...children) => el('div', { className }, ...children);
const span = (className, textContent) => el('span', { className, textContent });
const muted = (textContent) => el('p', { className: 'muted', textContent });
const button = (textContent, onclick, className = 'ghost small') => el('button', { type: 'button', className, textContent, onclick });

/** A card with an icon, a title and an optional counter. */
const tile = (icon, title, count, ...content) => div('card',
  el('header', {}, span('icon', icon), el('h3', { textContent: title }), ...(count ? [span('count', String(count))] : [])), ...content);

function timerTile(r) {
  const left = r.at - (Date.now() + offset);
  const total = r.at - (r.created ?? r.at);
  const done = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0;
  const ring = div(`ring ${r.kind ?? 'reminder'}`, el('strong', { textContent: clock(left) }));
  ring.style.setProperty('--done', `${done * 360}deg`);
  return div('timer', ring,
    el('p', { className: 'name', textContent: `${r.name ?? r.text}${r.repeat ? ' ↻' : ''}` }),
    muted([r.kind ?? 'reminder', when(r.at), r.speaker].filter(Boolean).join(' · ')), removeButton('reminders', r.id));
}

/** The big card on top: time, weather and how the assistant is. */
function hero() {
  const { speakers, quiet } = state;
  const playing = speakers.filter((s) => s.playing);
  const now = new Date(Date.now() + offset);
  const pill = (textContent, kind = '') => span(`pill ${kind}`, textContent);
  const speakerPills = speakers.length
    ? speakers.map((s) => pill(s.connected ? [s.name, s.user].filter(Boolean).join(' · ') : `${s.name} offline${s.error ? `: ${s.error}` : ''}`, `dot ${s.connected ? 'ok' : 'bad'}`))
    : [pill('No speaker set up')];
  return div('card hero',
    div('time',
      el('strong', { textContent: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }),
      muted(now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))),
    div('outside', el('p', { textContent: state.weather ?? 'Set your location in Integrations → Weather.' })),
    div('state',
      div('pills', pill(MODES[state.mode] ?? state.mode, 'ok'), ...speakerPills),
      div('row', span('', quiet.active ? `🌙 Do not disturb until ${when(quiet.until)}` : 'Do not disturb is off'),
        button(quiet.active ? 'Turn off' : 'Turn on', () => act({ type: quiet.active ? 'quiet_off' : 'quiet_on' }))),
      div('row', span(playing.length ? 'playing' : 'muted', playing.length ? `♪ ${playing.map((s) => `${s.title || 'Playing'} (${s.name})`).join(', ')}` : 'Nothing playing.'),
        ...(playing.length ? [button('Stop', () => act({ type: 'stop' }))] : []))));
}

/** "name | 64 %" lines, as the download queues give them, become bars. */
function liveContent(text) {
  return String(text).split('\n').map((row) => {
    const found = row.match(/^(.*) \| (\d+) %$/);
    if (!found) return el('p', { textContent: row });
    return div('download', div('row', span('', found[1]), span('muted', `${found[2]} %`)), el('progress', { max: 100, value: Number(found[2]) }));
  });
}

const ICONS = { Plex: '🎬', Containers: '📦', 'Server load': '📈', Transmission: '⬇️', SABnzbd: '⬇️', Lidarr: '🎵', Navidrome: '🎵', Unraid: '🗄️', UPS: '🔋', 'Uptime Kuma': '💓', Syncthing: '🔁', 'Cron jobs': '⏱️', Prometheus: '🚨', Grafana: '🚨', 'Sonarr and Radarr': '📺' };

function draw() {
  if (!state) return;
  const { pending, ringing, reminders, lists } = state;
  const banners = [];
  if (ringing) banners.push(div('card alert ringing', div('row', span('', `🔔 ${ringing}`), button('Stop', () => act({ type: 'stop' }), ''))));
  if (pending) {
    banners.push(div('card alert',
      el('p', { textContent: `Waiting for confirmation (${clock(pending.expires - (Date.now() + offset))}): ${pending.summary}` }),
      div('row',
        ...(pending.phoneOnly ? [muted('Confirm it on your phone.')] : [button('Confirm', () => act({ type: 'confirm', id: pending.id }), '')]),
        button('Cancel', () => act({ type: 'reject', id: pending.id }), 'ghost'))));
  }

  const simple = (icon, title, list, empty) => tile(icon, title, lists[list].length,
    ...(lists[list].length ? lists[list].map((item) => div('item', span('', item), removeButton(list, item))) : [muted(empty)]));
  const section = (title, ...cards) => (cards.length ? [el('h4', { textContent: title }), div('cols', ...cards)] : []);

  const services = state.connections.length ? [tile('🔌', 'Services', state.connections.length, div('pills', ...state.connections.map((c) => {
    const down = c.includes('NOT responding');
    return span(`pill dot ${down ? 'bad' : 'ok'}`, `${c.split(':')[0]}${down ? ' · unreachable' : ''}`);
  })))] : [];

  $('dashBanners').replaceChildren(...banners);
  $('dashboard').replaceChildren(
    hero(),
    div('card',
      el('header', {}, span('icon', '⏳'), el('h3', { textContent: 'Timers, alarms and reminders' }), ...(reminders.length ? [span('count', String(reminders.length))] : [])),
      reminders.length ? div('timers', ...reminders.map(timerTile)) : muted('None. Try “set a 10 minute timer”.')),
    ...section('Yours',
      simple('🛒', 'Shopping list', 'list_shopping', 'Empty.'),
      simple('✅', 'To-do', 'list_todo', 'Empty.'),
      simple('📝', 'Notes', 'notes', 'No notes.'),
      ...(state.routines.length ? [tile('🔄', 'Routines', 0, ...state.routines.map((r) => div('routine',
        div('row', span('', r.phrase || 'Scheduled'), ...(r.at ? [span('pill', r.at)] : [])), muted(r.orders))))] : [])),
    ...section('Server', ...state.live.map((c) => tile(ICONS[c.title] ?? '•', c.title, 0, ...liveContent(c.text))), ...services),
    el('h4', { textContent: 'Recent activity' }),
    div('card activity', ...(state.activity.length ? state.activity.map((e) => div('entry',
      span('muted', e.at ? new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''),
      div('', el('p', { textContent: e.text }), ...(e.answer ? [muted(e.answer)] : [])),
      span('pill', e.source))) : [muted('Nothing yet.')])));
}

async function refresh() {
  if ($('dashboardPane').hidden || $('app').hidden) return;
  try {
    state = await request('/api/dashboard');
    offset = state.now - Date.now();
    $('dashError').textContent = state.listsError ? `Nextcloud lists: ${state.listsError}` : '';
    draw();
  } catch (err) { $('dashError').textContent = err.message; }
}

export function startDashboard() {
  clearInterval(timer);
  let seconds = 0;
  timer = setInterval(() => (++seconds % 3 ? draw() : refresh()), 1000);
  return refresh();
}
