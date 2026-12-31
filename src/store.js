import { readSealed, writeSealed } from './files.js';

/** Estado persistente cifrado (usuario, recordatorios, copias, descargas avisadas). */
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
