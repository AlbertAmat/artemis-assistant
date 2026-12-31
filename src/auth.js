import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { safeEqual } from './confirm.js';

const derive = promisify(scrypt);
const SESSION_MS = 12 * 3600 * 1000;

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12) throw new Error('A password needs at least 12 characters');
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await derive(password, salt, 64)).toString('hex') };
}

export const checkPassword = async (password, saved) => Boolean(saved?.hash)
  && timingSafeEqual(await derive(String(password), saved.salt, 64), Buffer.from(saved.hash, 'hex'));

/**
 * The owner (administrator) lives in the state; the other users come from users().
 * Sessions are kept in memory, and a name is locked after 5 failures.
 */
export function createAuth(store, { now = Date.now, setupCode = randomBytes(6).toString('hex'), users = () => [] } = {}) {
  const sessions = new Map();
  const failures = new Map();

  const recent = (key) => (failures.get(key) ?? []).filter((t) => now() - t < 15 * 60000);
  const locked = (key) => recent(key).length >= 5;
  const fail = (key) => {
    if (failures.size > 100) failures.clear();
    failures.set(key, [...recent(key), now()]);
    return null;
  };
  const open = (who) => {
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { ...who, until: now() + SESSION_MS });
    return id;
  };
  const owner = () => store.get('user');

  return {
    setupCode,
    needsSetup: () => !owner(),
    ownerName: () => owner()?.name ?? '',
    async setup({ code, user, password }) {
      if (owner() || locked('setup')) return null;
      if (!safeEqual(String(code), setupCode)) return fail('setup');
      if (!user) throw new Error('Username required');
      const secret = await hashPassword(password);
      if (owner()) return null;
      store.set('user', { name: String(user), ...secret });
      return open({ admin: true });
    },
    async login({ user, password }) {
      const name = String(user).toLowerCase();
      if (!owner() || locked(name)) return null;
      if (user === owner().name) {
        if (!(await checkPassword(password, owner()))) return fail(name);
        failures.delete(name);
        return open({ admin: true });
      }
      const found = users().find((u) => !u.owner && u.name.toLowerCase() === name);
      if (!(await checkPassword(password, found?.login))) return fail(name);
      failures.delete(name);
      return open({ admin: false, userId: found.id });
    },
    /** Who a session belongs to, or null. The owner may also have a user of their own. */
    who(id) {
      const session = sessions.get(id);
      if (!session || session.until <= now()) return null;
      if (session.admin) return { admin: true, name: owner().name, userId: users().find((u) => u.owner)?.id };
      const user = users().find((u) => u.id === session.userId);
      return user ? { admin: false, name: user.name, userId: user.id } : null;
    },
    /** Changes your own password; the current one is asked for. */
    async changeOwnerPassword(current, next) {
      if (locked('password') || !(await checkPassword(current, owner()))) { fail('password'); return false; }
      store.set('user', { name: owner().name, ...(await hashPassword(next)) });
      return true;
    },
    logout: (id) => sessions.delete(id),
    /** Signs somebody out everywhere (deleted, or their password was reset). */
    drop(userId) { for (const [id, s] of sessions) if (s.userId === userId) sessions.delete(id); },
  };
}
