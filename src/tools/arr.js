import { request } from '../http.js';

/** Sonarr y Radarr, solo lectura: añadir contenido implicaría descargar. */
export function arrTools({ sonarr, radarr }, { fetchFn, now = Date.now }) {
  const services = [['Sonarr', sonarr, '&includeSeries=true'], ['Radarr', radarr, '']].filter(([, s]) => s.url && s.apiKey);
  if (!services.length) return [];
  const get = async (s, path) => (await request(`${s.url}/api/v3/${path}`, { headers: { 'X-Api-Key': s.apiKey } }, fetchFn)).json();
  const each = async (fn) => (await Promise.all(services.map(async ([name, s, extra]) => {
    try { return (await fn(s, extra)).map((line) => `${name}: ${line}`); }
    catch (err) { return [`${name}: ${err.message}`]; }
  }))).flat();
  const parameters = { type: 'object', properties: {} };

  return [
    {
      name: 'media_upcoming', description: 'Episodios y películas que salen en los próximos 7 días', untrusted: true, parameters,
      async run() {
        const range = `start=${new Date(now()).toISOString()}&end=${new Date(now() + 7 * 86400000).toISOString()}`;
        const lines = await each(async (s, extra) => (await get(s, `calendar?${range}${extra}`)).map((i) => i.series
          ? `${i.airDateUtc?.slice(0, 10)} ${i.series.title} ${i.seasonNumber}x${i.episodeNumber} ${i.title}`
          : `${i.title} (${i.year})`));
        return lines.slice(0, 20).join('\n') || 'Nada en los próximos 7 días.';
      },
    },
    {
      name: 'media_queue', description: 'Cola de descargas de Sonarr y Radarr', untrusted: true, parameters,
      async run() {
        const lines = await each(async (s) => (await get(s, 'queue?pageSize=20')).records.map((r) =>
          `${r.title} | ${r.size ? Math.round(100 * (1 - r.sizeleft / r.size)) : 0} % | ${r.status}`));
        return lines.join('\n') || 'No hay nada en cola.';
      },
    },
  ];
}
