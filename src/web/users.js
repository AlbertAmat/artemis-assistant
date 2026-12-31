// The users card list in the Voice tab. A password is never sent back to the page.
import { el, $, request } from './app.js';

const arrows = (pattern) => [...pattern].map((k) => (k === 'U' ? '↑' : '↓')).join(' ');

function card(user, reload) {
  const inputs = {};
  const input = (key, label, placeholder = '', type = 'text') => {
    inputs[key] = el('input', { type, value: type === 'password' ? '' : user[key] ?? '', placeholder, autocomplete: type === 'password' ? 'new-password' : 'off', spellcheck: false });
    return el('label', {}, label, inputs[key]);
  };
  let pattern = user.pattern ?? '';
  const shown = el('strong', {});
  const show = () => { shown.textContent = arrows(pattern) || 'none'; };
  const key = (textContent, value) => el('button', { type: 'button', className: 'ghost small', textContent, onclick: () => { pattern = value === null ? '' : `${pattern}${value}`.slice(0, 12); show(); } });
  show();
  const message = el('pre', { role: 'status' });
  const run = async (fn) => { try { await fn(); } catch (err) { message.textContent = err.message; } };

  const remove = el('button', { type: 'button', className: 'ghost', textContent: user.id ? 'Delete' : 'Cancel' });
  remove.onclick = () => {
    if (!user.id) return details.remove();
    // Deleting takes a second click.
    if (remove.textContent === 'Delete') { remove.textContent = 'Click again: deletes their notes and lists'; return; }
    run(async () => { await request('/api/users/delete', { id: user.id }); await reload(); });
  };
  const save = el('button', { type: 'button', textContent: user.id ? 'Save' : 'Add', onclick: () => run(async () => {
    await request('/api/users', { id: user.id ?? '', pattern, ...Object.fromEntries(Object.entries(inputs).map(([k, node]) => [k, node.value])) });
    await reload();
  }) });

  const details = el('details', { className: 'card', open: !user.id },
    el('summary', {},
      el('div', {}, el('h3', { textContent: user.name || 'New user' }), el('p', { className: 'muted', textContent: user.pattern ? arrows(user.pattern) : 'By name only' })),
      el('span', { className: 'badge', textContent: 'User' })),
    el('div', { className: 'body' },
      input('name', 'Name (say "I am …")', 'Albert'),
      el('div', {}, el('p', { className: 'muted' }, 'Button pattern, 4 to 12 presses: ', shown), el('div', { className: 'actions' }, key('↑ Volume up', 'U'), key('↓ Volume down', 'D'), key('Clear', null))),
      el('p', { className: 'muted', textContent: 'Own accounts (optional). Nothing is taken from Integrations.' }),
      input('mailUser', 'Mail username'),
      input('mailPassword', 'Mail password', user.hasMailPassword ? 'Saved (leave empty to keep)' : '', 'password'),
      input('ncUser', 'Nextcloud username'),
      input('ncPassword', 'Nextcloud app password', user.hasNcPassword ? 'Saved (leave empty to keep)' : '', 'password'),
      input('calendar', 'Nextcloud calendar', 'personal'),
      input('todoList', 'Nextcloud task list for to-dos', 'Tasks'),
      el('div', { className: 'actions' }, save, remove), message));
  // Enter saves this user, not the general settings.
  details.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save.click(); } });
  if (user.id) spotify(user, details.querySelector('.body'), message);
  return details;
}

/** Each user allows their own Spotify account with the same developer app. */
async function spotify(user, body, message) {
  const { configured, connected } = await request(`/api/spotify?user=${user.id}`);
  if (!configured) return;
  if (connected) return void body.append(el('p', { className: 'muted', textContent: 'Spotify connected.' }));
  const address = el('input', { type: 'text', placeholder: 'http://127.0.0.1:8787/spotify?code=…', autocomplete: 'off' });
  const link = el('a', { target: '_blank', rel: 'noopener noreferrer', textContent: 'Open Spotify and allow access', hidden: true });
  const paste = el('label', { hidden: true }, 'Paste the whole address of the page that does not load', address);
  const done = el('button', { type: 'button', textContent: 'Finish', hidden: true });
  const connect = el('button', { type: 'button', className: 'ghost', textContent: 'Connect Spotify' });
  const run = async (fn) => { try { await fn(); } catch (err) { message.textContent = err.message; } };
  connect.onclick = () => run(async () => {
    link.href = (await request('/api/spotify/start', { user: user.id })).url;
    link.hidden = paste.hidden = done.hidden = false;
    connect.hidden = true;
  });
  done.onclick = () => run(async () => { await request('/api/spotify/finish', { user: user.id, address: address.value }); message.textContent = 'Spotify connected.'; });
  body.append(connect, link, paste, done);
}

export async function loadUsers(reload) {
  $('users').replaceChildren(...(await request('/api/users')).map((u) => card(u, reload)));
}

export const newUser = (reload) => $('users').append(card({}, reload));
