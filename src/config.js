import { speech } from './voice/voices.js';
import { serviceConfig } from './services/index.js';

/** The first speaker keeps the old setting names; up to six, each with the name it is called by. */
const speakersOf = (env) => [1, 2, 3, 4, 5, 6].map((id) => ({
  id,
  name: (id === 1 ? env.ECHO_NAME : env[`SPEAKER_${id}_NAME`])?.trim() || `Speaker ${id}`,
  address: id === 1 ? env.ECHO_ADDRESS : env[`SPEAKER_${id}_ADDRESS`],
  person: id === 1 ? env.ECHO_PERSON : env[`SPEAKER_${id}_PERSON`],
})).filter((s) => s.address);

export function loadConfig(env = process.env) {
  const { language, voice } = speech(env.LANGUAGE_CODE, env.PIPER_VOICE);
  return {
    speech: { language, voice },
    services: serviceConfig(env),
    quiet: { hours: env.QUIET_HOURS, volume: env.QUIET_VOLUME ? Number(env.QUIET_VOLUME) || 0 : 20 },
    weather: { location: env.WEATHER_LOCATION },
    radio: { stations: env.RADIO_STATIONS },
    routines: [1, 2, 3].map((n) => ({ phrase: env[`ROUTINE_${n}_PHRASE`], orders: env[`ROUTINE_${n}_ORDERS`], at: env[`ROUTINE_${n}_AT`] })),
    mode: ['commands', 'claude', 'claude_api'].includes(env.ASSISTANT_MODE) ? env.ASSISTANT_MODE : 'ai',
    claude: { model: env.CLAUDE_MODEL || 'haiku', apiKey: env.ANTHROPIC_API_KEY },
    port: Number(env.PORT || 8787),
    publicUrl: env.PUBLIC_URL,
    timezone: env.TZ || 'Europe/Madrid',
    ollama: { url: env.OLLAMA_URL || 'http://localhost:11434', model: env.OLLAMA_MODEL || 'qwen3:8b', think: env.OLLAMA_THINK === 'on' },
    jellyfin: { url: env.JELLYFIN_URL, apiKey: env.JELLYFIN_API_KEY },
    plex: { url: env.PLEX_URL, token: env.PLEX_TOKEN },
    sonarr: { url: env.SONARR_URL, apiKey: env.SONARR_API_KEY },
    radarr: { url: env.RADARR_URL, apiKey: env.RADARR_API_KEY },
    uptimeKuma: { url: env.UPTIMEKUMA_URL, apiKey: env.UPTIMEKUMA_API_KEY },
    homeAssistant: { url: env.HOMEASSISTANT_URL, token: env.HOMEASSISTANT_TOKEN },
    generic: { apis: env.GENERIC_APIS, secrets: env.GENERIC_SECRETS, tokens: env.GENERIC_TOKENS },
    qbit: { url: env.QBIT_URL, user: env.QBIT_USER, password: env.QBIT_PASSWORD },
    nextcloud: {
      url: env.NEXTCLOUD_URL, user: env.NEXTCLOUD_USER,
      password: env.NEXTCLOUD_APP_PASSWORD, calendar: env.NEXTCLOUD_CALENDAR || 'personal',
      shoppingList: env.NEXTCLOUD_SHOPPING_LIST, todoList: env.NEXTCLOUD_TODO_LIST,
      musicFolder: env.NEXTCLOUD_MUSIC_FOLDER,
    },
    google: { clientId: env.GOOGLE_CLIENT_ID?.trim(), clientSecret: env.GOOGLE_CLIENT_SECRET?.trim() },
    spotify: { clientId: env.SPOTIFY_CLIENT_ID?.trim(), device: env.SPOTIFY_DEVICE },
    ntfy: { url: env.NTFY_URL, topic: env.NTFY_TOPIC, token: env.NTFY_TOKEN },
    vaultisse: { url: env.VAULTISSE_URL, statsUrl: env.VAULTISSE_STATS_URL, token: env.VAULTISSE_STATS_TOKEN },
    callAskLine: env.CALL_ASK_LINE === 'on',
    voice: { language, speakers: speakersOf(env), echo: speakersOf(env)[0]?.address, whisper: env.WHISPER_ADDRESS, piper: env.PIPER_ADDRESS, threshold: Number(env.VAD_THRESHOLD) || 500, wakeWord: env.WAKE_WORD || 'okay_nabu' },
    sip: { server: env.SIP_SERVER, username: env.SIP_USER, password: env.SIP_PASSWORD, transport: env.SIP_TRANSPORT },
    mail: {
      host: env.MAIL_HOST, imapPort: Number(env.MAIL_IMAP_PORT) || 1143, smtpPort: Number(env.MAIL_SMTP_PORT) || 1025,
      user: env.MAIL_USER, password: env.MAIL_PASSWORD, selfSigned: env.MAIL_SELF_SIGNED === 'true', codes: env.MAIL_CODES === 'true',
    },
    unraid: { url: env.UNRAID_URL, apiKey: env.UNRAID_API_KEY },
    ups: { address: env.UPS_ADDRESS },
    news: { feeds: (env.NEWS_FEEDS || '').split(/[\s,]+/).filter(Boolean) },
    heartbeatToken: env.HEARTBEAT_TOKEN,
    buttons: {
      idle: { ACTION_HOLD: env.BUTTON_ACTION_HOLD ?? 'daily briefing', VOL_UP_HOLD: env.BUTTON_VOL_UP_HOLD, VOL_DOWN_HOLD: env.BUTTON_VOL_DOWN_HOLD },
      pending: {
        ACTION_HOLD: env.PENDING_ACTION_HOLD || 'cancel', VOL_UP_HOLD: env.PENDING_VOL_UP_HOLD || 'confirm',
        VOL_DOWN_HOLD: env.PENDING_VOL_DOWN_HOLD || 'cancel',
      },
    },
  };
}
