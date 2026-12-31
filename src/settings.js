import { readSealed, writeSealed } from './files.js';
import { loadConfig } from './config.js';
import { LANGUAGES, VOICES } from './voice/voices.js';
import { parseApis, parseSecrets } from './tools/generic.js';

export const FIELDS = [
  'PUBLIC_URL', 'TZ', 'OLLAMA_URL', 'OLLAMA_MODEL', 'OLLAMA_THINK', 'JELLYFIN_URL', 'JELLYFIN_API_KEY',
  'PLEX_URL', 'PLEX_TOKEN', 'SONARR_URL', 'SONARR_API_KEY', 'RADARR_URL', 'RADARR_API_KEY',
  'UPTIMEKUMA_URL', 'UPTIMEKUMA_API_KEY', 'HOMEASSISTANT_URL', 'HOMEASSISTANT_TOKEN', 'GENERIC_APIS', 'GENERIC_SECRETS',
  'LANGUAGE_CODE', 'PIPER_VOICE',
  'QBIT_URL', 'QBIT_USER', 'QBIT_PASSWORD', 'NEXTCLOUD_URL', 'NEXTCLOUD_USER',
  'NEXTCLOUD_APP_PASSWORD', 'NEXTCLOUD_CALENDAR', 'NTFY_URL', 'NTFY_TOPIC', 'NTFY_TOKEN', 'VAULTISSE_URL', 'VAULTISSE_STATS_URL', 'VAULTISSE_STATS_TOKEN',
  'ECHO_ADDRESS', 'WHISPER_ADDRESS', 'PIPER_ADDRESS', 'VAD_THRESHOLD',
  'MAIL_HOST', 'MAIL_IMAP_PORT', 'MAIL_SMTP_PORT', 'MAIL_USER', 'MAIL_PASSWORD', 'MAIL_SELF_SIGNED',
  'UNRAID_URL', 'UNRAID_API_KEY', 'UPS_ADDRESS', 'NEWS_FEEDS', 'HEARTBEAT_TOKEN', 'WAKE_WORD',
  'SIP_SERVER', 'SIP_USER', 'SIP_PASSWORD', 'SIP_TRANSPORT',
  'BUTTON_ACTION_HOLD', 'BUTTON_VOL_UP_HOLD', 'BUTTON_VOL_DOWN_HOLD',
  'PENDING_ACTION_HOLD', 'PENDING_VOL_UP_HOLD', 'PENDING_VOL_DOWN_HOLD',
];
const isSecret = (k) => /PASSWORD|API_KEY|TOKEN|SECRET/.test(k);

/** Las variables de entorno son los valores iniciales; lo guardado desde la web manda. */
export function createSettings(env = process.env, file = env.CONFIG_FILE, vault) {
  let saved = readSealed(file, vault);
  const values = () => ({ ...env, ...saved });

  return {
    config: () => loadConfig(values()),
    /** Los secretos nunca salen del servidor: solo se indica si existen. */
    view: () => FIELDS.map((key) => ({
      key, secret: isSecret(key), set: Boolean(values()[key]), value: isSecret(key) ? '' : values()[key] ?? '',
    })),
    update(changes) {
      const next = { ...saved };
      for (const [key, value] of Object.entries(changes)) {
        if (!FIELDS.includes(key) || typeof value !== 'string') throw new Error(`Invalid field: ${key}`);
        if (isSecret(key) && value === '') continue; // vacío = no cambiar
        const clean = value.trim().replace(/\/+$/, '');
        if (key.endsWith('URL') && clean && !/^https?:\/\/\S+$/.test(clean)) throw new Error(`${key}: must start with http:// or https://`);
        if (key === 'TZ' && clean) new Intl.DateTimeFormat('es', { timeZone: clean });
        if (key === 'LANGUAGE_CODE' && clean && !Object.hasOwn(LANGUAGES, clean)) throw new Error('Unsupported language');
        if (key === 'PIPER_VOICE' && clean && !VOICES.includes(clean)) throw new Error('Unsupported voice');
        if (key === 'OLLAMA_THINK' && clean && clean !== 'on') throw new Error('Invalid thinking mode');
        if (key === 'GENERIC_APIS') parseApis(clean);
        if (key === 'GENERIC_SECRETS') parseSecrets(value);
        next[key] = isSecret(key) ? value : clean;
      }
      writeSealed(file, vault, next);
      saved = next;
    },
  };
}
