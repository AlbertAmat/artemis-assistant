// Spotify Web API with the owner's own developer app (PKCE: no client secret, never the password).
// Spotify plays on one of its Connect devices; the audio never goes through the assistant.
import { createHash, randomBytes } from 'node:crypto';
import { messages } from './i18n.js';

export const REDIRECT_URI = 'http://127.0.0.1:8787/spotify';
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function createSpotify(config, { store, fetchFn = fetch, pending = {} }) {
  const clientId = config.spotify?.clientId;
  const say = messages(config.speech?.language);
  let access = null;

  const saved = () => {
    const value = store.get('spotify', null);
    return value?.client === clientId ? value : null;
  };

  async function token(params) {
    const res = await fetchFn('https://accounts.spotify.com/api/token', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...params }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`Spotify: ${data.error ?? res.status}`), { code: data.error });
    access = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
    // Spotify may replace the refresh token; the old one then stops working.
    if (data.refresh_token) store.set('spotify', { client: clientId, refresh: data.refresh_token });
  }

  async function accessToken() {
    if (access && Date.now() < access.until) return access.value;
    if (!saved()) throw new Error(say.spotifyConnect);
    try {
      await token({ grant_type: 'refresh_token', refresh_token: saved().refresh });
    } catch (err) {
      if (err.code !== 'invalid_grant') throw err;
      store.set('spotify', null); // expired (every 180 days) or revoked
      throw new Error(say.spotifyConnect);
    }
    return access.value;
  }

  async function api(method, path, body) {
    const res = await fetchFn(`https://api.spotify.com/v1${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${await accessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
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
    configured: Boolean(clientId),
    connected: () => Boolean(clientId && saved()),
    /** The page where the owner allows access. */
    authorizeUrl() {
      pending.verifier = randomBytes(48).toString('base64url');
      pending.state = randomBytes(16).toString('hex');
      return `https://accounts.spotify.com/authorize?${new URLSearchParams({
        client_id: clientId, response_type: 'code', redirect_uri: REDIRECT_URI, scope: SCOPES, state: pending.state,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
      })}`;
    },
    /** The owner pastes the address the browser ended on. */
    async finish(address) {
      let params;
      try { params = new URL(String(address).trim()).searchParams; } catch { throw new Error('Paste the whole address'); }
      if (!pending.verifier || params.get('state') !== pending.state) throw new Error('That address is from another attempt. Start again.');
      if (!params.get('code')) throw new Error(`Spotify did not allow it: ${String(params.get('error')).slice(0, 60)}`);
      await token({ grant_type: 'authorization_code', code: params.get('code'), redirect_uri: REDIRECT_URI, code_verifier: pending.verifier });
      delete pending.verifier;
    },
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
