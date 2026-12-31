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
    type: 'button', className: 'ghost small', textContent: armed === key ? 'Sure?' : '✕', ariaLabel: 'Remove',
    onclick: () => {
      if (armed !== key) { armed = key; draw(); return; }
      armed = null;
      act({ type: 'delete', list, id });
    },
  });
}

const tile = (title, ...content) => el('div', { className: 'card' }, el('h3', { textContent: title }), ...content);
const muted = (textContent) => el('p', { className: 'muted', textContent });
const line = (textContent, button) => el('div', { className: 'row' }, el('span', { textContent }), ...(button ? [button] : []));

function reminderRow(r) {
  const left = r.at - (Date.now() + offset);
  const total = r.at - (r.created ?? r.at);
  return el('div', { className: 'timer' },
    el('div', { className: 'row' },
      el('span', { textContent: `${r.name ? `${r.text} · ${r.name}` : r.text}${r.repeat ? ' ↻' : ''}` }),
      el('strong', { textContent: clock(left) }),
      removeButton('reminders', r.id)),
    ...(total > 0 ? [el('progress', { max: total, value: Math.min(total, total - left) })] : []),
    muted(`${r.kind ?? 'reminder'} · ${when(r.at)}`));
}

function draw() {
  if (!state) return;
  const { speaker, pending, ringing, reminders, lists } = state;
  const badge = (textContent, kind = '') => el('span', { className: `badge ${kind}`, textContent });
  const banners = [];
  if (ringing) banners.push(el('div', { className: 'card alert' }, line(`🔔 ${ringing}`, el('button', { type: 'button', textContent: 'Stop', onclick: () => act({ type: 'stop' }) }))));
  if (pending) {
    banners.push(el('div', { className: 'card alert' },
      el('p', { textContent: `Waiting for confirmation (${clock(pending.expires - (Date.now() + offset))}): ${pending.summary}` }),
      el('div', { className: 'row' },
        ...(pending.phoneOnly ? [muted('Confirm it on your phone.')] : [el('button', { type: 'button', textContent: 'Confirm', onclick: () => act({ type: 'confirm', id: pending.id }) })]),
        el('button', { type: 'button', className: 'ghost', textContent: 'Cancel', onclick: () => act({ type: 'reject', id: pending.id }) }))));
  }

  const speakerText = !speaker.configured ? 'No speaker set up' : speaker.connected ? 'Speaker connected' : `Speaker offline${speaker.error ? `: ${speaker.error}` : ''}`;
  const status = tile('Assistant',
    el('p', {}, badge(MODES[state.mode] ?? state.mode, 'ok'), ' ', badge(speakerText, speaker.connected ? 'ok' : speaker.configured ? 'bad' : '')),
    ...(speaker.playing ? [line(`♪ ${speaker.title || 'Playing'}`, el('button', { type: 'button', className: 'ghost small', textContent: 'Stop', onclick: () => act({ type: 'stop' }) }))] : [muted('Nothing playing.')]),
    ...(state.weather ? [el('p', { textContent: state.weather })] : [muted('Set your location in Integrations → Weather.')]));

  const simple = (title, list, empty) => tile(title, ...(lists[list].length ? lists[list].map((item) => line(item, removeButton(list, item))) : [muted(empty)]));

  $('dashBanners').replaceChildren(...banners);
  $('dashboard').replaceChildren(
    status,
    tile(`Timers, alarms and reminders (${reminders.length})`, ...(reminders.length ? reminders.map(reminderRow) : [muted('None. Try “set a 10 minute timer”.')])),
    simple('Shopping list', 'list_shopping', 'Empty.'),
    simple('To-do', 'list_todo', 'Empty.'),
    simple('Notes', 'notes', 'No notes.'),
    ...(state.routines.length ? [tile('Routines', ...state.routines.map((r) => el('div', {},
      el('p', { textContent: [r.phrase, r.at].filter(Boolean).join(' · ') }), muted(r.orders))))] : []),
    ...state.live.map((c) => tile(c.title, el('pre', { textContent: c.text }))),
    ...(state.connections.length ? [tile('Services', ...state.connections.map((c) => {
      const [name] = c.split(':');
      const down = c.includes('NOT responding');
      return line(name, badge(down ? 'Unreachable' : 'Reachable', down ? 'bad' : 'ok'));
    }))] : []),
    tile('Recent activity', ...(state.activity.length ? state.activity.map((e) => el('div', {},
      muted([e.at && new Date(e.at).toLocaleTimeString('en-GB'), e.source].filter(Boolean).join(' · ')),
      el('p', { textContent: [e.text, e.answer].filter(Boolean).join(' → ') }))) : [muted('Nothing yet.')])));
}

async function refresh() {
  if ($('dashboardPane').hidden || $('app').hidden) return;
  try {
    state = await request('/api/dashboard');
    offset = state.now - Date.now();
    $('dashError').textContent = '';
    draw();
  } catch (err) { $('dashError').textContent = err.message; }
}

export function startDashboard() {
  clearInterval(timer);
  let seconds = 0;
  timer = setInterval(() => (++seconds % 3 ? draw() : refresh()), 1000);
  return refresh();
}
