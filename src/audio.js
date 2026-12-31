import { randomBytes } from 'node:crypto';

/** Spoken answers kept in memory, with a random URL and a short life. */
export function createAudio(baseUrl, { ttlMs = 5 * 60000, now = Date.now } = {}) {
  const files = new Map();
  const purge = () => { for (const [id, f] of files) if (now() > f.expires) files.delete(id); };
  return {
    publish(data) {
      if (!baseUrl()) throw new Error('PUBLIC_URL is missing: the speaker cannot download the audio');
      purge();
      while (files.size >= 20) files.delete(files.keys().next().value);
      const id = randomBytes(16).toString('hex');
      files.set(id, { data, expires: now() + ttlMs });
      return `${baseUrl()}/audio/${id}.wav`;
    },
    get(id) { purge(); return files.get(id)?.data; },
  };
}
