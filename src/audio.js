import { randomBytes } from 'node:crypto';

/** Respuestas habladas en memoria, con URL aleatoria y caducidad corta. */
export function createAudio(baseUrl, { ttlMs = 5 * 60000, now = Date.now } = {}) {
  const files = new Map();
  const purge = () => { for (const [id, f] of files) if (now() > f.expires) files.delete(id); };
  return {
    publish(data) {
      if (!baseUrl()) throw new Error('Falta PUBLIC_URL: el Echo no puede descargar el audio');
      purge();
      while (files.size >= 20) files.delete(files.keys().next().value);
      const id = randomBytes(16).toString('hex');
      files.set(id, { data, expires: now() + ttlMs });
      return `${baseUrl()}/audio/${id}.wav`;
    },
    get(id) { purge(); return files.get(id)?.data; },
  };
}
