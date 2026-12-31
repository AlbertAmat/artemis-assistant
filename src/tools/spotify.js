import { messages } from '../i18n.js';

export function spotifyTools({ speech }, { spotify }) {
  if (!spotify?.configured) return [];
  const say = messages(speech?.language);
  return [{
    name: 'spotify_play',
    description: 'Plays a song, artist or playlist from Spotify',
    untrusted: true,
    parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string' }, kind: { type: 'string', enum: ['track', 'artist', 'playlist'] } } },
    async run({ query, kind } = {}) {
      const name = await spotify.play(String(query ?? '').slice(0, 200), ['artist', 'playlist'].includes(kind) ? kind : 'track');
      return name ? say.playing(name.slice(0, 120)) : say.notFound;
    },
  }, {
    name: 'spotify_control',
    description: 'Pauses or resumes Spotify, or goes to the next or previous song',
    parameters: { type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['pause', 'resume', 'next', 'previous'] } } },
    async run({ action } = {}) {
      await spotify.control(action);
      return say.ok;
    },
  }];
}
