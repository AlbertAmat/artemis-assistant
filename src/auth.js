import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { safeEqual } from './confirm.js';

const derive = promisify(scrypt);
const SESSION_MS = 12 * 3600 * 1000;

/** Un único usuario, sesiones en memoria y bloqueo tras 5 fallos. */
export function createAuth(store, { now = Date.now, setupCode = randomBytes(6).toString('hex') } = {}) {
  const sessions = new Map();
  let failures = [];

  const open = () => {
    const id = randomBytes(32).toString('hex');
    sessions.set(id, now() + SESSION_MS);
    return id;
  };
  const locked = () => {
    failures = failures.filter((t) => now() - t < 15 * 60000);
    return failures.length >= 5;
  };
  const fail = () => { failures.push(now()); return null; };

  return {
    setupCode,
    needsSetup: () => !store.get('user'),
    async setup({ code, user, password }) {
      if (store.get('user') || locked()) return null;
      if (!safeEqual(String(code), setupCode)) return fail();
      if (!user || typeof password !== 'string' || password.length < 12) throw new Error('Username required and a password of at least 12 characters');
      const salt = randomBytes(16).toString('hex');
      const hash = (await derive(password, salt, 64)).toString('hex');
      if (store.get('user')) return null;
      store.set('user', { name: String(user), salt, hash });
      return open();
    },
    async login({ user, password }) {
      const saved = store.get('user');
      if (!saved || locked()) return null;
      const hash = await derive(String(password), saved.salt, 64);
      const ok = timingSafeEqual(hash, Buffer.from(saved.hash, 'hex'));
      if (!ok || user !== saved.name) return fail();
      failures = [];
      return open();
    },
    valid: (id) => (sessions.get(id) ?? 0) > now(),
    logout: (id) => sessions.delete(id),
  };
}
