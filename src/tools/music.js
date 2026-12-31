// Radio and music on the speaker.
import { request } from '../http.js';
import { messages } from '../i18n.js';
import { md5Auth } from '../services/media.js';

const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const isStream = (url) => /^https?:\/\//i.test(url ?? '');

/** "Name=URL; Other=URL" from the settings. */
export const parseStations = (text) => String(text ?? '').split(';').map((entry) => {
  const at = entry.indexOf('=');
  return { name: entry.slice(0, at).trim(), url: entry.slice(at + 1).trim() };
}).filter((s) => s.name && isStream(s.url));

export function musicTools({ radio, services, speech, voice }, { fetchFn, player, spotify }) {
  if (!voice?.echo || !player) return [];
  const say = messages(speech?.language);
  const stations = parseStations(radio?.stations);
  const json = async (url) => (await request(url, { headers: { 'User-Agent': 'assistant' }, signal: AbortSignal.timeout(15000) }, fetchFn)).json();
  const nav = services?.navidrome ?? {};

  const tools = [{
    name: 'play_radio',
    description: 'Plays an internet radio station on the speaker',
    untrusted: true,
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'Empty for the favourite station' } } },
    async run({ name } = {}) {
      // Without a name, the first station of the settings.
      let station = stations.find((s) => flat(s.name).includes(flat(name)));
      if (!station && name) {
        const [hit] = await json(`https://all.api.radio-browser.info/json/stations/search?${new URLSearchParams({ name, limit: '1', hidebroken: 'true', order: 'clickcount', reverse: 'true' })}`);
        if (hit) station = { name: hit.name.trim().slice(0, 60), url: hit.url_resolved };
      }
      if (!station || !isStream(station.url)) return say.notFound;
      player.play([station.url], station.name);
      return say.playing(station.name);
    },
  }, {
    name: 'stop_music',
    description: 'Stops the radio or music on the speaker',
    parameters: { type: 'object', properties: {} },
    async run() {
      player.stop();
      if (spotify?.connected()) await spotify.control('pause').catch(() => {}); // it may not be playing
      return say.ok;
    },
  }, {
    name: 'volume',
    description: 'Speaker volume: level 0 to 100, or direction up/down',
    parameters: { type: 'object', properties: { level: { type: 'integer' }, direction: { type: 'string', enum: ['up', 'down'] } } },
    async run({ level, direction } = {}) {
      if (Number.isFinite(level)) player.volume({ level: Math.min(Math.max(level, 0), 100) / 100 });
      else player.volume({ step: direction === 'down' ? -0.1 : 0.1 });
      return say.ok;
    },
  }];

  if (nav.URL && nav.USER && nav.PASSWORD) {
    tools.push({
      name: 'play_music',
      description: 'Plays songs by an artist, album or title from the own music library (Navidrome)',
      untrusted: true,
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      async run({ query }) {
        const auth = () => md5Auth(nav.USER, nav.PASSWORD);
        const data = await json(`${nav.URL}/rest/search3.view?${auth()}&${new URLSearchParams({ query, songCount: '30', artistCount: '0', albumCount: '0' })}`);
        const songs = data['subsonic-response']?.searchResult3?.song ?? [];
        if (!songs.length) return say.notFound;
        // The speaker receives a salted hash, never the password.
        player.play(songs.map((s) => `${nav.URL}/rest/stream.view?${auth()}&${new URLSearchParams({ id: s.id, format: 'mp3' })}`), query);
        return say.playing(`${songs[0].artist} - ${songs[0].title}`);
      },
    });
  }
  return tools;
}
