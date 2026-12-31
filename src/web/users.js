// Accounts: the administrator adds and removes people; each person sets up their own things.
import { el, $, request } from './app.js';

const arrows = (pattern) => [...pattern].map((k) => (k === 'U' ? '↑' : '↓')).join(' ');

const field = (inputs, record, key, label, placeholder = '', type = 'text') => {
  inputs[key] = el('input', { type, value: type === 'password' ? '' : record[key] ?? '', placeholder, autocomplete: type === 'password' ? 'new-password' : 'off', spellcheck: false });
  return el('label', {}, label, inputs[key]);
};
const values = (inputs) => Object.fromEntries(Object.entries(inputs).map(([k, node]) => [k, node.value]));
const runner = (message) => async (fn) => { try { await fn(); } catch (err) { message.textContent = err.message; } };

/** Enter inside a card saves that card, not the settings form around it. */
const enterSaves = (node, button) => node.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); button.click(); }
});

// ---- Administrator: who exists ----

function card(user, reload) {
  const inputs = {};
  const message = el('pre', { role: 'status' });
  const run = runner(message);
  const remove = el('button', { type: 'button', className: 'ghost', textContent: user.id ? 'Delete' : 'Cancel' });
  remove.onclick = () => {
    if (!user.id) return details.remove();
    // Deleting takes a second click.
    if (remove.textContent === 'Delete') { remove.textContent = 'Click again: deletes their notes and lists'; return; }
    run(async () => { await request('/api/users/delete', { id: user.id }); await reload(); });
  };
  const save = el('button', { type: 'button', textContent: user.id ? 'Save' : 'Add', onclick: () => run(async () => {
    await request('/api/users', { id: user.id ?? '', ...values(inputs) });
    await reload();
  }) });
  const details = el('details', { className: 'card', open: !user.id },
    el('summary', {},
      el('div', {}, el('h3', { textContent: user.name || 'New user' }), el('p', { className: 'muted', textContent: user.owner ? 'You' : user.id ? 'Has a web account' : '' })),
      el('span', { className: 'badge', textContent: 'User' })),
    el('div', { className: 'body' },
      field(inputs, user, 'name', 'Name (web username, and "I am …")', 'Marta'),
      ...(user.owner ? [el('p', { className: 'muted', textContent: 'This is you: set your things up in My account.' })] : [
        field(inputs, user, 'password', user.id ? 'Reset password (disconnects their accounts)' : 'First password, 12 characters or more', '', 'password'),
        el('p', { className: 'muted', textContent: user.id ? '' : 'They change it in My account. Use your own username to add yourself: no password then.' }),
      ]),
      el('div', { className: 'actions' }, save, remove), message));
  enterSaves(details, save);
  return details;
}

const MODES = [['own', 'Each user their own account'], ['shared', 'One household account for all'], ['off', 'Off for users']];

/** Which integrations the others may use, and in which way. */
function accessCard({ integrations, blocked }, users, reload) {
  const others = users.filter((u) => !u.owner);
  const people = [...others.map((u) => [u.id, u.name]), ['guest', 'Nobody signed in']];
  const modes = {}, boxes = [];
  const rows = integrations.map((entry) => {
    const options = entry.personal ? MODES : [['shared', 'On'], ['off', 'Off for users']];
    modes[entry.id] = el('select', {}, ...options.map(([value, textContent]) => el('option', { value, textContent })));
    modes[entry.id].value = entry.mode;
    return el('div', { className: 'rule' }, el('strong', { textContent: entry.name }), modes[entry.id],
      el('div', { className: 'who' }, ...people.map(([id, name]) => {
        const box = el('input', { type: 'checkbox', checked: !blocked[id]?.includes(entry.id) });
        boxes.push([id, entry.id, box]);
        return el('label', {}, box, name);
      })));
  });
  const message = el('p', { className: 'muted', role: 'status' });
  const save = el('button', { type: 'button', textContent: 'Save permissions', onclick: () => runner(message)(async () => {
    const no = {};
    for (const [who, id, box] of boxes) if (!box.checked) (no[who] ??= []).push(id);
    await request('/api/access', { modes: Object.fromEntries(Object.entries(modes).map(([id, node]) => [id, node.value])), blocked: no });
    await reload();
  }) });
  return el('div', { className: 'card' }, el('h3', { textContent: 'Who can use what' }),
    el('p', { className: 'muted', textContent: rows.length ? 'Ticked: may use it. "Nobody signed in" is a speaker with no user; otherwise logging out would get around these.' : 'Set up an integration first.' }),
    ...rows, ...(rows.length ? [save, message] : []));
}

export async function loadUsers(reload) {
  const users = await request('/api/users');
  $('users').replaceChildren(...users.map((u) => card(u, reload)));
  $('access').replaceChildren(...(users.length ? [accessCard(await request('/api/access'), users, reload)] : []));
}

export const newUser = (reload) => $('users').append(card({}, reload));

// ---- Everybody: my account ----

/** A card of the account page: an icon, what it is for, and its fields. */
const section = (icon, title, about, ...content) => el('div', { className: 'card' },
  el('header', {}, el('span', { className: 'icon', textContent: icon }), el('div', {}, el('h3', { textContent: title }), el('p', { className: 'muted', textContent: about }))),
  ...content);
const pair = (...fields) => el('div', { className: 'pair' }, ...fields);
const badge = (on, textContent) => el('span', { className: `badge${on ? ' ok' : ''}`, textContent });

async function connectCard(userId, name, icon, about) {
  const service = name.toLowerCase();
  const { configured, connected, shared } = await request(`/api/${service}?user=${userId}`);
  const card = (...content) => section(icon, name, about, ...content);
  if (!configured) return card(badge(false, 'Not available'), el('p', { className: 'muted', textContent: 'The administrator has not set it up.' }));
  if (shared) return card(badge(connected, connected ? 'Household account' : 'Not connected yet'), el('p', { className: 'muted', textContent: 'Everybody uses the same account.' }));
  if (connected) return card(badge(true, 'Connected'));
  const message = el('p', { className: 'muted', role: 'status' });
  const run = runner(message);
  const address = el('input', { type: 'text', placeholder: `http://127.0.0.1:8787/${service}?code=…`, autocomplete: 'off' });
  const link = el('a', { target: '_blank', rel: 'noopener noreferrer', textContent: `Open ${name} and allow access`, hidden: true });
  const paste = el('label', { hidden: true }, 'Paste the whole address of the page that does not load', address);
  const done = el('button', { type: 'button', textContent: 'Finish', hidden: true });
  const connect = el('button', { type: 'button', className: 'ghost', textContent: `Connect ${name}` });
  connect.onclick = () => run(async () => {
    link.href = (await request(`/api/${service}/start`, { user: userId })).url;
    link.hidden = paste.hidden = done.hidden = false;
    connect.hidden = true;
  });
  done.onclick = () => run(async () => { await request(`/api/${service}/finish`, { user: userId, address: address.value }); message.textContent = `${name} connected.`; });
  return card(connect, link, paste, done, message);
}

/** The cards that are saved together, and the bar that saves them. */
function profileCards(profile, reload) {
  const inputs = {};
  const input = (key, label, placeholder, type) => field(inputs, profile, key, label, placeholder, type);
  const saved = (has) => (has ? 'Saved (leave empty to keep)' : '');

  let pattern = profile.pattern ?? '';
  const shown = el('div', { className: 'presses' });
  const show = () => shown.replaceChildren(...(pattern ? [...pattern].map((k) => el('span', { textContent: arrows(k) }))
    : [el('em', { className: 'muted', textContent: 'No pattern: only by saying "I am …"' })]));
  const key = (textContent, value) => el('button', { type: 'button', className: 'ghost small', textContent, onclick: () => { pattern = value === null ? '' : `${pattern}${value}`.slice(0, 12); show(); } });
  show();

  inputs.mailCodes = el('input', { type: 'checkbox', checked: profile.mailCodes === 'true' });
  const otherServer = el('details', { className: 'more', open: Boolean(profile.mailHost) },
    el('summary', { textContent: 'My mail is on another server' }),
    input('mailHost', 'Server', 'imap.example.org'),
    pair(input('mailImapPort', 'IMAP port', '993'), input('mailSmtpPort', 'SMTP port', '465')));

  const household = (icon, title) => section(icon, title, 'Set by the administrator', badge(true, 'Household account'));
  /** Own: their fields. Shared: a note. Off: nothing. */
  const by = (id, own, title, icon) => (profile.modes[id] === 'own' ? [own] : profile.modes[id] === 'shared' ? [household(icon, title)] : []);
  const cards = [
    section('🔘', 'Speaker buttons', 'Press this on a speaker and it becomes yours. 4 to 12 presses.',
      shown, el('div', { className: 'actions' }, key('↑ Volume up', 'U'), key('↓ Volume down', 'D'), key('Clear', null))),
    ...by('mail', section('✉️', 'Mail', 'Read and send your own mail',
      pair(input('mailUser', 'Username'), input('mailPassword', 'Password', saved(profile.hasMailPassword), 'password')),
      el('label', { className: 'check' }, inputs.mailCodes, 'Say verification codes aloud'), otherServer), 'Mail', '✉️'),
    ...by('nextcloud', section('☁️', 'Nextcloud', 'Calendar, contacts, files and to-dos',
      pair(input('ncUser', 'Username'), input('ncPassword', 'App password', saved(profile.hasNcPassword), 'password')),
      pair(input('calendar', 'Calendar', 'personal'), input('todoList', 'Task list for to-dos', 'Tasks'))), 'Nextcloud', '☁️'),
    section('🔔', 'Phone notifications', 'Your reminders and confirmations go to your own ntfy topic',
      input('ntfyTopic', 'ntfy topic', 'marta-x7k2')),
  ];

  const message = el('p', { className: 'muted', role: 'status' });
  const save = el('button', { type: 'button', textContent: 'Save changes', onclick: () => runner(message)(async () => {
    await request('/api/profile', { pattern, ...values(inputs), mailCodes: inputs.mailCodes.checked ? 'true' : '' }); // hidden cards keep their values too
    await reload();
    $('account').querySelector('.savebar p').textContent = 'Saved.';
  }) });
  const bar = el('div', { className: 'savebar' }, save, message);
  for (const node of cards) enterSaves(node, save);
  bar.modes = profile.modes;
  return { cards, bar };
}

function passwordCard() {
  const inputs = {};
  const message = el('p', { className: 'muted', role: 'status' });
  const save = el('button', { type: 'button', className: 'ghost', textContent: 'Change password', onclick: () => runner(message)(async () => {
    await request('/api/password', values(inputs));
    for (const node of Object.values(inputs)) node.value = '';
    message.textContent = 'Password changed.';
  }) });
  const node = section('🔒', 'Password', 'For signing in to this page',
    pair(field(inputs, {}, 'current', 'Current password', '', 'password'), field(inputs, {}, 'next', 'New, 12 characters or more', '', 'password')),
    save, message);
  enterSaves(node, save);
  return node;
}

export async function loadAccount(me, reload) {
  $('accountName').textContent = `${me.name} · ${me.admin ? 'Administrator' : 'User'}`;
  let cards, bar;
  if (me.userId) {
    ({ cards, bar } = profileCards(await request('/api/profile'), reload));
    for (const [name, icon, about] of [['Google', '📅', 'Your calendar and tasks'], ['Spotify', '🎵', 'Music by voice with your own account']]) {
      if (bar.modes[name.toLowerCase()] !== 'off') cards.push(await connectCard(me.userId, name, icon, about));
    }
  } else {
    cards = [section('👤', 'Your own things', `To have your own mail, notes and lists, add a user called "${me.name}" in Voice → Users.`)];
  }
  cards.push(passwordCard());
  $('account').replaceChildren(el('div', { className: 'sections' }, ...cards), ...(bar ? [bar] : []));
}
