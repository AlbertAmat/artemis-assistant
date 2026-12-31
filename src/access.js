// What each user may use. The administrator sets a mode per integration and can take any of them
// away from one user, or from a speaker where nobody has signed in ("guest").
import { SERVICES } from './services/index.js';

export const PERSONAL = ['mail', 'nextcloud', 'google', 'spotify'];

/** keys: the settings whose absence switches the integration off. */
export const INTEGRATIONS = [
  { id: 'mail', name: 'Mail', keys: ['MAIL_HOST'] },
  { id: 'nextcloud', name: 'Nextcloud', keys: ['NEXTCLOUD_URL'] },
  { id: 'google', name: 'Google Calendar and Tasks', keys: ['GOOGLE_CLIENT_ID'] },
  { id: 'spotify', name: 'Spotify', keys: ['SPOTIFY_CLIENT_ID'] },
  ...[['jellyfin', 'Jellyfin', 'JELLYFIN_URL'], ['plex', 'Plex', 'PLEX_URL'], ['sonarr', 'Sonarr', 'SONARR_URL'], ['radarr', 'Radarr', 'RADARR_URL'],
    ['qbittorrent', 'qBittorrent', 'QBIT_URL'], ['uptimekuma', 'Uptime Kuma', 'UPTIMEKUMA_URL'], ['homeassistant', 'Home Assistant', 'HOMEASSISTANT_URL'],
    ['vaultisse', 'Vaultisse', 'VAULTISSE_URL', 'VAULTISSE_STATS_URL'], ['unraid', 'Unraid', 'UNRAID_URL'], ['ups', 'UPS', 'UPS_ADDRESS'],
    ['news', 'News', 'NEWS_FEEDS'], ['apis', 'Custom APIs', 'GENERIC_APIS']].map(([id, name, ...keys]) => ({ id, name, keys })),
  ...SERVICES.map((s) => ({ id: s.id, name: s.name, keys: s.fields.filter((f) => !f.optional).map((f) => `${s.prefix}_${f.suffix}`) })),
].filter((entry, i, all) => all.findIndex((e) => e.id === entry.id) === i);

/** 'off', 'shared' (the household's account or service) or, for personal ones, 'own'. */
export const modeOf = (access, id) => access.modes?.[id] ?? (PERSONAL.includes(id) ? 'own' : 'shared');

/** The mode as one user (or 'guest') gets it. */
export const modeFor = (access, who, id) => (access.blocked?.[who]?.includes(id) ? 'off' : modeOf(access, id));

/** Credentials that go away with the integration. */
const SECRETS = { mail: ['MAIL_USER', 'MAIL_PASSWORD'], nextcloud: ['NEXTCLOUD_USER', 'NEXTCLOUD_APP_PASSWORD'] };

/** Takes out of the settings everything that person may not use. */
export function restrict(values, access, who) {
  const out = { ...values };
  for (const { id, keys } of INTEGRATIONS) if (modeFor(access, who, id) === 'off') for (const key of [...keys, ...(SECRETS[id] ?? [])]) delete out[key];
  return out;
}

/** Only known integrations, modes and people are ever stored. */
export function cleanAccess(input, people) {
  const ids = new Set(INTEGRATIONS.map((e) => e.id));
  const modes = {};
  for (const [id, mode] of Object.entries(input?.modes ?? {})) {
    if (!ids.has(id) || !(PERSONAL.includes(id) ? ['off', 'shared', 'own'] : ['off', 'shared']).includes(mode)) throw new Error('Unknown integration or mode');
    modes[id] = mode;
  }
  const blocked = {};
  for (const who of ['guest', ...people]) {
    const list = [input?.blocked?.[who] ?? []].flat().filter((id) => ids.has(id));
    if (list.length) blocked[who] = list;
  }
  return { modes, blocked };
}
