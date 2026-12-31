// Who is talking to each speaker: a session opened by buttons or by name, else the speaker's
// default user, else nobody (shared mode). This separates a family's things; it is not strong security.
import { LEXICONS } from './commands/index.js';
import { messages } from './i18n.js';
import { normalize } from './confirm.js';
import { roomKey } from './voice/house.js';

const PRESS_GAP = 4000;
const SYMBOLS = { volume_up_press: 'U', volume_down_press: 'D' };
/** Kept apart for each user; everything else in the state is shared. */
const PERSONAL = new Set(['list_todo', 'list_todo_synced', 'notes', 'spotify', 'google']);

export const userStore = (store, id) => {
  const key = (name) => (PERSONAL.has(name) ? `u:${id}:${name}` : name);
  return { get: (name, fallback) => store.get(key(name), fallback), set: (name, value) => store.set(key(name), value) };
};

/** Removes what was kept for a deleted user. */
export function forgetUser(store, id) {
  for (const name of PERSONAL) store.set(`u:${id}:${name}`, null);
  store.set('reminders', store.get('reminders', []).filter((r) => r.user !== id));
  store.set('sessions', Object.fromEntries(Object.entries(store.get('sessions', {})).filter(([, user]) => user !== id)));
}

/** rooms: [{ id, person }] — person is the default user of that speaker. */
export function createPeople({ users, rooms, store, language, audit, now = Date.now }) {
  const say = messages(language);
  const byId = (id) => users.find((u) => u.id === id);
  const presses = new Map(); // room -> { keys, at }
  const current = (room) => byId(store.get('sessions', {})[room]) ?? byId(rooms.find((r) => r.id === room)?.person) ?? null;
  const open = (room, user) => {
    store.set('sessions', { ...store.get('sessions', {}), [room]: user.id });
    audit?.add({ source: 'session', user: user.id, text: `${user.name} on ${room === 'web' ? 'web chat' : `speaker ${room}`}` });
    return say.greetUser(user.name);
  };

  return {
    current,
    /** The answer to "I am …", "log out" or "who am I"; null for anything else. */
    command(text, room) {
      if (!users.length) return null;
      const said = normalize(text);
      for (const { session } of Object.values(LEXICONS)) {
        if (session.logout.test(said)) {
          const { [room]: gone, ...rest } = store.get('sessions', {});
          store.set('sessions', rest);
          return say.loggedOut(current(room)?.name);
        }
        if (session.who.test(said)) return current(room) ? say.youAre(current(room).name) : say.nobody;
        // "I am tired" is not a log in: the name has to be a user's.
        const name = said.match(session.login)?.[1];
        const user = name && users.find((u) => roomKey(u.name) === roomKey(name));
        if (user) return open(room, user);
      }
      return null;
    },
    /** A short press of a volume button. Returns the greeting when it completes somebody's pattern. */
    press(room, type) {
      const key = SYMBOLS[type];
      if (!key) return null;
      const last = presses.get(room);
      const keys = `${last && now() - last.at < PRESS_GAP ? last.keys : ''}${key}`.slice(-20);
      presses.set(room, { keys, at: now() });
      const user = users.find((u) => u.pattern && keys.endsWith(u.pattern));
      if (!user) return null;
      presses.delete(room);
      return open(room, user);
    },
  };
}
