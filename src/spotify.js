// Spotify Web API with the owner's own developer app (PKCE: no client secret, never the password).
// Spotify plays on one of its Connect devices; the audio never goes through the assistant.
import { createOauth } from './oauth.js';
import { messages } from './i18n.js';

export const REDIRECT_URI = 'http://127.0.0.1:8787/spotify';
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function createSpotify(config, { store, fetchFn = fetch, pending = {} }) {
  const clientId = config.spotify?.clientId;
  const say = messages(config.speech?.language);
  const account = createOauth({
    name: 'Spotify', clientId, redirectUri: REDIRECT_URI, scope: SCOPES, connectText: say.spotifyConnect,
    authorizeAt: 'https://accounts.spotify.com/authorize', tokenAt: 'https://accounts.spotify.com/api/token',
  }, { store, fetchFn, pending });

  async function api(method, path, body) {
    const res = await fetchFn(`https://api.spotify.com/v1${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${await account.accessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(res.status === 403 ? say.spotifyForbidden : `Spotify HTTP ${res.status}`);
    // The player commands answer with no JSON.
    return method === 'GET' ? res.json() : null;
  }

  /** The configured device; without one, the active one or the only one. */
  async function device() {
    const { devices = [] } = await api('GET', '/me/player/devices');
    const wanted = flat(config.spotify.device);
    const found = wanted ? devices.find((d) => flat(d.name).includes(wanted))
      : devices.find((d) => d.is_active) ?? (devices.length === 1 ? devices[0] : null);
    if (!found) throw new Error(say.spotifyNoDevice(devices.map((d) => d.name).join(', ')));
    return `?device_id=${encodeURIComponent(found.id)}`;
  }

  return {
    ...account,
    /** kind: track, artist or playlist. Returns the name of what plays, or null. */
    async play(query, kind = 'track') {
      const found = await api('GET', `/search?${new URLSearchParams({ q: query, type: kind, limit: '5' })}`);
      const item = found[`${kind}s`]?.items?.find(Boolean);
      if (!item) return null;
      await api('PUT', `/me/player/play${await device()}`, kind === 'track' ? { uris: [item.uri] } : { context_uri: item.uri });
      return kind === 'track' ? `${item.artists?.[0]?.name} - ${item.name}` : item.name;
    },
    async control(action) {
      const target = await device();
      if (action === 'resume') await api('PUT', `/me/player/play${target}`);
      else if (action === 'pause') await api('PUT', `/me/player/pause${target}`);
      else await api('POST', `/me/player/${action === 'previous' ? 'previous' : 'next'}${target}`);
    },
  };
}
