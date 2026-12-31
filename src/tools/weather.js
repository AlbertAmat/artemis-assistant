// Forecast from Open-Meteo (no key). Only the configured or asked place is sent.
import { request } from '../http.js';
import { messages, LOCALES } from '../i18n.js';

// WMO weather codes grouped into the descriptions of i18n.
const SKY = [[0, 0], [1, 1], [3, 2], [48, 3], [57, 4], [67, 5], [77, 6], [82, 7], [86, 6], [99, 8]];
const sky = (code) => SKY.find(([max]) => code <= max)?.[1] ?? 2;

export function weatherTools({ weather, speech }, { fetchFn }) {
  if (!weather?.location) return [];
  const language = speech?.language ?? 'es';
  const say = messages(language);
  const found = new Map();
  const json = async (url) => (await request(url, { signal: AbortSignal.timeout(15000) }, fetchFn)).json();

  async function locate(place) {
    const coords = place.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coords) return { latitude: coords[1], longitude: coords[2], name: '' };
    if (!found.has(place)) {
      const { results } = await json(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: place, count: '1', language })}`);
      if (!results?.length) return null;
      found.set(place, results[0]);
    }
    return found.get(place);
  }

  return [{
    name: 'weather',
    description: 'Weather forecast. day: 0 today, 1 tomorrow, up to 6. place only if the user names one.',
    untrusted: true,
    parameters: { type: 'object', properties: { day: { type: 'integer' }, place: { type: 'string' } } },
    async run({ day = 0, place } = {}) {
      const at = await locate(place || weather.location);
      if (!at) return say.unknownPlace(place || weather.location);
      const d = Math.min(Math.max(Math.trunc(day) || 0, 0), 6);
      const data = await json(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
        latitude: at.latitude, longitude: at.longitude, timezone: 'auto', forecast_days: '7',
        current: 'temperature_2m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      })}`);
      const { daily } = data;
      const when = d === 0 ? say.today : d === 1 ? say.tomorrow
        : new Date(`${daily.time[d]}T12:00:00Z`).toLocaleDateString(LOCALES[language], { weekday: 'long', timeZone: 'UTC' });
      return say.forecast({
        when, place: at.name, sky: say.skies[sky(daily.weather_code[d])],
        min: Math.round(daily.temperature_2m_min[d]), max: Math.round(daily.temperature_2m_max[d]),
        rain: daily.precipitation_probability_max[d] ?? 0, now: d === 0 ? Math.round(data.current.temperature_2m) : null,
      });
    },
  }];
}
