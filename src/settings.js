import { readSealed, writeSealed } from './files.js';
import { loadConfig } from './config.js';
import { LANGUAGES, VOICES } from './voice/voices.js';
import { parseApis, parseSecrets, parseTokens, originOf } from './tools/generic.js';
import { SERVICE_FIELDS } from './services/index.js';

export const FIELDS = [
  'PUBLIC_URL', 'TZ', 'ASSISTANT_MODE', 'OLLAMA_URL', 'OLLAMA_MODEL', 'OLLAMA_THINK', 'JELLYFIN_URL', 'JELLYFIN_API_KEY',
  'PLEX_URL', 'PLEX_TOKEN', 'SONARR_URL', 'SONARR_API_KEY', 'RADARR_URL', 'RADARR_API_KEY',
  'UPTIMEKUMA_URL', 'UPTIMEKUMA_API_KEY', 'HOMEASSISTANT_URL', 'HOMEASSISTANT_TOKEN', 'GENERIC_APIS', 'GENERIC_SECRETS',
  'LANGUAGE_CODE', 'PIPER_VOICE',
  'QBIT_URL', 'QBIT_USER', 'QBIT_PASSWORD', 'NEXTCLOUD_URL', 'NEXTCLOUD_USER',
  'NEXTCLOUD_APP_PASSWORD', 'NEXTCLOUD_CALENDAR', 'NEXTCLOUD_SHOPPING_LIST', 'NEXTCLOUD_TODO_LIST', 'NEXTCLOUD_MUSIC_FOLDER', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_DEVICE', 'NTFY_URL', 'NTFY_TOPIC', 'NTFY_TOKEN', 'VAULTISSE_URL', 'VAULTISSE_STATS_URL', 'VAULTISSE_STATS_TOKEN',
  'ECHO_ADDRESS', 'WHISPER_ADDRESS', 'PIPER_ADDRESS', 'VAD_THRESHOLD',
  'MAIL_HOST', 'MAIL_IMAP_PORT', 'MAIL_SMTP_PORT', 'MAIL_USER', 'MAIL_PASSWORD', 'MAIL_SELF_SIGNED', 'MAIL_CODES',
  'UNRAID_URL', 'UNRAID_API_KEY', 'UPS_ADDRESS', 'NEWS_FEEDS', 'HEARTBEAT_TOKEN', 'WAKE_WORD',
  'SIP_SERVER', 'SIP_USER', 'SIP_PASSWORD', 'SIP_TRANSPORT', 'CALL_ASK_LINE',
  'BUTTON_ACTION_HOLD', 'BUTTON_VOL_UP_HOLD', 'BUTTON_VOL_DOWN_HOLD',
  'PENDING_ACTION_HOLD', 'PENDING_VOL_UP_HOLD', 'PENDING_VOL_DOWN_HOLD',
  'WEATHER_LOCATION', 'QUIET_HOURS', 'QUIET_VOLUME', 'RADIO_STATIONS', 'CLAUDE_MODEL', 'ANTHROPIC_API_KEY',
  ...[1, 2, 3].flatMap((n) => [`ROUTINE_${n}_PHRASE`, `ROUTINE_${n}_ORDERS`, `ROUTINE_${n}_AT`]),
  ...SERVICE_FIELDS,
];
const isSecret = (k) => /PASSWORD|API_KEY|TOKEN|SECRET/.test(k);

/** Environment variables are the initial values; what is saved from the web wins. */
export function createSettings(env = process.env, file = env.CONFIG_FILE, vault) {
  let saved = readSealed(file, vault);
  const values = () => ({ ...env, ...saved });
  const write = (next) => { writeSealed(file, vault, next); saved = next; };
  const apiList = () => JSON.parse(values().GENERIC_APIS || '[]');
  const tokens = () => parseTokens(values().GENERIC_TOKENS);
  const writeApis = (list, keys) => {
    const json = JSON.stringify(list);
    parseApis(json); // validate before saving
    write({ ...saved, GENERIC_APIS: json, GENERIC_TOKENS: JSON.stringify(keys) });
  };
  // "My 3D Printer" -> my_3d_printer
  const slug = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  return {
    config: () => loadConfig(values()),
    /** Secrets never leave the server: only whether they exist is reported. */
    view: () => FIELDS.map((key) => ({
      key, secret: isSecret(key), set: Boolean(values()[key]), value: isSecret(key) ? '' : values()[key] ?? '',
    })),
    update(changes) {
      const next = { ...saved };
      for (const [key, value] of Object.entries(changes)) {
        if (!FIELDS.includes(key) || typeof value !== 'string') throw new Error(`Invalid field: ${key}`);
        if (isSecret(key) && value === '') continue; // empty = keep
        const clean = value.trim().replace(/\/+$/, '');
        if (key.endsWith('URL') && clean && !/^https?:\/\/\S+$/.test(clean)) throw new Error(`${key}: must start with http:// or https://`);
        if (key === 'TZ' && clean) new Intl.DateTimeFormat('en', { timeZone: clean });
        if (key === 'LANGUAGE_CODE' && clean && !Object.hasOwn(LANGUAGES, clean)) throw new Error('Unsupported language');
        if (key === 'PIPER_VOICE' && clean && !VOICES.includes(clean)) throw new Error('Unsupported voice');
        if (key === 'ASSISTANT_MODE' && clean && !['commands', 'claude', 'claude_api'].includes(clean)) throw new Error('Invalid assistant mode');
        if (key === 'CALL_ASK_LINE' && clean && clean !== 'on') throw new Error('Invalid call option');
        if (key === 'OLLAMA_THINK' && clean && clean !== 'on') throw new Error('Invalid thinking mode');
        if (key === 'GENERIC_APIS') parseApis(clean);
        if (key === 'GENERIC_SECRETS') parseSecrets(value);
        next[key] = isSecret(key) ? value : clean;
      }
      write(next);
    },

    /** Custom APIs for the web: no tokens, only whether one is saved. */
    apis() {
      const keys = tokens();
      return parseApis(values().GENERIC_APIS).map(({ name, description, url, method, body, auth, user, authHeader }) => ({
        name, description, url, method, auth, user, authHeader,
        body: body === undefined ? '' : JSON.stringify(body),
        hasToken: Object.hasOwn(keys, name) && keys[name].origin === originOf(url),
      }));
    },
    saveApi(input) {
      const text = (key) => String(input?.[key] ?? '').trim();
      const list = apiList(), keys = { ...tokens() };
      const original = text('original'), name = slug(input?.name);
      const index = list.findIndex((a) => a.name === original);
      if (original && index < 0) throw new Error('That API no longer exists');
      if (list.some((a, i) => a.name === name && i !== index)) throw new Error('There is already an API with that name');

      const auth = text('auth') || 'none';
      const entry = {
        ...list[index], // keeps headers and "confirm" set by hand
        name, description: text('description'), url: text('url'), method: text('method') || 'GET', auth,
        user: auth === 'basic' ? text('user') : '', authHeader: auth === 'header' ? text('authHeader') : '',
        body: text('body') ? JSON.parse(text('body')) : undefined,
      };
      if (index < 0) list.push(entry);
      else list[index] = entry;
      parseApis(JSON.stringify(list));

      const previous = Object.hasOwn(keys, original) ? keys[original] : undefined;
      delete keys[original];
      delete keys[name];
      if (auth !== 'none') {
        const origin = originOf(entry.url);
        const token = text('token') || (previous?.origin === origin ? previous.token : '');
        if (!token) throw new Error(previous ? 'The server changed: enter the token again' : 'Enter the token or password');
        keys[name] = { token, origin };
      }
      writeApis(list, keys);
    },
    deleteApi(name) {
      const keys = { ...tokens() };
      delete keys[name];
      writeApis(apiList().filter((a) => a.name !== name), keys);
    },
  };
}
