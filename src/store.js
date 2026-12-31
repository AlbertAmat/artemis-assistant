import { readSealed, writeSealed } from './files.js';

/** Encrypted persistent state (user, reminders, backups, announced downloads). */
export function createStore(file, vault) {
  const data = readSealed(file, vault);
  return {
    get: (key, fallback) => data[key] ?? fallback,
    set(key, value) {
      data[key] = value;
      writeSealed(file, vault, data);
    },
  };
}
