import { request } from '../http.js';
import { messages } from '../i18n.js';

const call = (plex, path, fetchFn) => request(`${plex.url}${path}`, {
  headers: { 'X-Plex-Token': plex.token, Accept: 'application/json' },
}, fetchFn);
const list = async (plex, path, key, fetchFn) => (await (await call(plex, path, fetchFn)).json()).MediaContainer[key] ?? [];
const title = (m) => [m.grandparentTitle, m.title].filter(Boolean).join(' - ') + (m.year ? ` (${m.year})` : '');

export async function plexRefresh(plex, fetchFn) {
  for (const { key } of await list(plex, '/library/sections', 'Directory', fetchFn)) {
    await call(plex, `/library/sections/${encodeURIComponent(key)}/refresh`, fetchFn);
  }
}

export function plexTools({ plex, speech }, { fetchFn }) {
  if (!plex.url || !plex.token) return [];
  const say = messages(speech?.language);
  const none = { type: 'object', properties: {} };
  return [
    {
      name: 'plex_refresh', description: 'Refreshes the Plex libraries', parameters: none,
      async run() { await plexRefresh(plex, fetchFn); return say.scanStarted('Plex'); },
    },
    {
      name: 'plex_search', description: 'Searches for a movie or show in Plex', untrusted: true,
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      async run({ query }) {
        const found = await list(plex, `/search?query=${encodeURIComponent(query)}`, 'Metadata', fetchFn);
        return found.slice(0, 10).map(title).join('\n') || say.notInPlex;
      },
    },
    {
      name: 'plex_playing', description: 'What is being watched on Plex right now', untrusted: true, parameters: none,
      async run() {
        const sessions = await list(plex, '/status/sessions', 'Metadata', fetchFn);
        return sessions.map((m) => `${m.User?.title ?? '?'}: ${title(m)} (${m.Player?.state ?? '?'})`).join('\n') || say.nobodyWatching;
      },
    },
  ];
}
