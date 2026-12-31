import { request } from '../http.js';
import { messages } from '../i18n.js';

/** Sonarr and Radarr, read only: adding content would mean downloading. */
export function arrTools({ sonarr, radarr, speech }, { fetchFn, now = Date.now }) {
  const services = [['Sonarr', sonarr, '&includeSeries=true'], ['Radarr', radarr, '']].filter(([, s]) => s.url && s.apiKey);
  if (!services.length) return [];
  const say = messages(speech?.language);
  const get = async (s, path) => (await request(`${s.url}/api/v3/${path}`, { headers: { 'X-Api-Key': s.apiKey } }, fetchFn)).json();
  const each = async (fn) => (await Promise.all(services.map(async ([name, s, extra]) => {
    try { return (await fn(s, extra)).map((line) => `${name}: ${line}`); }
    catch (err) { return [`${name}: ${err.message}`]; }
  }))).flat();
  const parameters = { type: 'object', properties: {} };

  return [
    {
      name: 'media_upcoming', description: 'Episodes and movies released in the next 7 days', untrusted: true, parameters,
      async run() {
        const range = `start=${new Date(now()).toISOString()}&end=${new Date(now() + 7 * 86400000).toISOString()}`;
        const lines = await each(async (s, extra) => (await get(s, `calendar?${range}${extra}`)).map((i) => i.series
          ? `${i.airDateUtc?.slice(0, 10)} ${i.series.title} ${i.seasonNumber}x${i.episodeNumber} ${i.title}`
          : `${i.title} (${i.year})`));
        return lines.slice(0, 20).join('\n') || say.nothingUpcoming;
      },
    },
    {
      name: 'media_queue', description: 'Sonarr and Radarr download queue', untrusted: true, parameters,
      async run() {
        const lines = await each(async (s) => (await get(s, 'queue?pageSize=20')).records.map((r) =>
          `${r.title} | ${r.size ? Math.round(100 * (1 - r.sizeleft / r.size)) : 0} % | ${r.status}`));
        return lines.join('\n') || say.emptyQueue;
      },
    },
  ];
}
