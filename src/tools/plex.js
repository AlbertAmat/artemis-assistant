import { request } from '../http.js';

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

export function plexTools({ plex }, { fetchFn }) {
  if (!plex.url || !plex.token) return [];
  const none = { type: 'object', properties: {} };
  return [
    {
      name: 'plex_refresh', description: 'Actualiza las bibliotecas de Plex', parameters: none,
      async run() { await plexRefresh(plex, fetchFn); return 'Escaneo de Plex iniciado.'; },
    },
    {
      name: 'plex_search', description: 'Busca una película o serie en Plex', untrusted: true,
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      async run({ query }) {
        const found = await list(plex, `/search?query=${encodeURIComponent(query)}`, 'Metadata', fetchFn);
        return found.slice(0, 10).map(title).join('\n') || 'No está en Plex.';
      },
    },
    {
      name: 'plex_playing', description: 'Qué se está viendo ahora en Plex', untrusted: true, parameters: none,
      async run() {
        const sessions = await list(plex, '/status/sessions', 'Metadata', fetchFn);
        return sessions.map((m) => `${m.User?.title ?? '?'}: ${title(m)} (${m.Player?.state ?? '?'})`).join('\n') || 'Nadie está viendo nada.';
      },
    },
  ];
}
