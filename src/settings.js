import { randomBytes } from 'node:crypto';
import { restrict, modeFor, cleanAccess, INTEGRATIONS, modeOf, PERSONAL } from './access.js';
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
  'NEXTCLOUD_APP_PASSWORD', 'NEXTCLOUD_CALENDAR', 'NEXTCLOUD_SHOPPING_LIST', 'NEXTCLOUD_TODO_LIST', 'NEXTCLOUD_MUSIC_FOLDER', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_DEVICE', 'NTFY_URL', 'NTFY_TOPIC', 'NTFY_TOKEN', 'VAULTISSE_URL', 'VAULTISSE_STATS_URL', 'VAULTISSE_STATS_TOKEN',
  'ECHO_ADDRESS', 'ECHO_NAME', 'ECHO_PERSON', ...[2, 3, 4, 5, 6].flatMap((n) => [`SPEAKER_${n}_NAME`, `SPEAKER_${n}_ADDRESS`, `SPEAKER_${n}_PERSON`]), 'WHISPER_ADDRESS', 'PIPER_ADDRESS', 'VAD_THRESHOLD',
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

  const userList = () => JSON.parse(saved.USERS || '[]');
  const writeUsers = (list) => write({ ...saved, USERS: JSON.stringify(list) });
  const access = () => JSON.parse(saved.ACCESS || '{}');
  /** The administrator's own user is never limited. */
  const rulesFor = (id) => {
    const rules = access();
    if (!userList().find((u) => u.id === id)?.owner) return rules;
    return { modes: Object.fromEntries(Object.entries(rules.modes ?? {}).filter(([, mode]) => mode !== 'off')) };
  };
  /** What a user's assistant is configured with: the household services they may use, plus their accounts. */
  const personal = (user) => {
    const rules = rulesFor(user.id), out = restrict(values(), rules, user.id);
    const mode = (id) => modeFor(rules, user.id, id);
    // Their own phone, always: never the household's.
    out.NTFY_TOPIC = user.ntfyTopic;
    if (mode('mail') === 'own') {
      Object.assign(out, { MAIL_USER: user.mailUser, MAIL_PASSWORD: user.mailPassword, MAIL_CODES: user.mailCodes,
        ...(user.mailHost && { MAIL_HOST: user.mailHost, MAIL_IMAP_PORT: user.mailImapPort || '993', MAIL_SMTP_PORT: user.mailSmtpPort || '465', MAIL_SELF_SIGNED: '' }) });
    }
    if (mode('nextcloud') === 'own') {
      Object.assign(out, { NEXTCLOUD_USER: user.ncUser, NEXTCLOUD_APP_PASSWORD: user.ncPassword, NEXTCLOUD_CALENDAR: user.calendar, NEXTCLOUD_TODO_LIST: user.todoList });
    } else out.NEXTCLOUD_TODO_LIST = ''; // a shared account does not share to-dos
    return out;
  };
  const found = (id) => {
    const user = userList().find((u) => u.id === id);
    if (!user) throw new Error('That user no longer exists');
    return user;
  };
  const replace = (user) => writeUsers(userList().map((u) => (u.id === user.id ? user : u)));

  return {
    config: () => loadConfig(values()),
    configFor: (user) => loadConfig(personal(user)),
    /** A speaker where nobody has signed in. */
    guestConfig: () => loadConfig(restrict(values(), access(), 'guest')),
    access,
    modeFor: (who, id) => modeFor(rulesFor(who), who, id),
    accessView: () => ({
      integrations: INTEGRATIONS.filter((e) => e.keys.some((key) => values()[key])).map(({ id, name }) => ({ id, name, personal: PERSONAL.includes(id), mode: modeOf(access(), id) })),
      blocked: access().blocked ?? {},
    }),
    saveAccess(input) {
      // What is not shown now (not configured yet) keeps its mode.
      const next = cleanAccess({ modes: { ...access().modes, ...input?.modes }, blocked: input?.blocked }, userList().map((u) => u.id));
      write({ ...saved, ACCESS: JSON.stringify(next) });
    },
    userList,
    /** What the administrator sees of the others: who they are, nothing of theirs. */
    users: () => userList().map(({ id, name, owner }) => ({ id, name, owner: Boolean(owner) })),
    /** Adds or renames a user. login is the hash of a new or reset password; ownerName is the administrator. */
    saveUser({ id, name: wanted, login }, ownerName = '') {
      const list = userList();
      const old = id ? found(id) : null;
      const name = String(wanted ?? '').trim().slice(0, 30);
      if (!/^[\p{L}][\p{L} '-]*$/u.test(name)) throw new Error('Enter a name, letters only');
      if (list.some((u) => u.id !== old?.id && u.name.toLowerCase() === name.toLowerCase())) throw new Error('There is already a user with that name');
      const owns = Boolean(ownerName) && name.toLowerCase() === ownerName.toLowerCase();
      // Only a new user can be the administrator, so renaming never opens somebody else's things to them.
      if (old && owns !== Boolean(old.owner)) throw new Error('That name is the administrator\'s');
      const user = old ? { ...old, name } : { id: randomBytes(6).toString('hex'), name, ...(owns && { owner: true }) };
      // A reset disconnects their accounts, so whoever reset it cannot read them.
      if (login && !user.owner) Object.assign(user, { login }, old && { mailPassword: '', ncPassword: '' });
      writeUsers(old ? list.map((u) => (u.id === user.id ? user : u)) : [...list, user]);
      return user.id;
    },
    profile(id) {
      const { login, mailPassword, ncPassword, ...user } = found(id);
      return { ...user, hasMailPassword: Boolean(mailPassword), hasNcPassword: Boolean(ncPassword) };
    },
    /** What each user sets up for themselves. */
    saveProfile(id, input) {
      const old = found(id);
      const text = (key) => String(input?.[key] ?? '').trim().slice(0, 200);
      const user = { ...old };
      for (const key of ['pattern', 'mailUser', 'mailHost', 'mailImapPort', 'mailSmtpPort', 'mailCodes', 'ncUser', 'calendar', 'todoList', 'ntfyTopic']) user[key] = text(key);
      // Empty keeps the saved password, but only for the same account and server.
      user.mailPassword = String(input?.mailPassword || '') || (old.mailUser === user.mailUser && (old.mailHost ?? '') === user.mailHost ? old.mailPassword : '');
      user.ncPassword = String(input?.ncPassword || '') || (old.ncUser === user.ncUser ? old.ncPassword : '');
      if (user.pattern && !/^[UD]{4,12}$/.test(user.pattern)) throw new Error('A pattern has 4 to 12 presses');
      // One ending inside another would sign in the wrong person.
      if (user.pattern && userList().some((u) => u.id !== id && u.pattern && (u.pattern.includes(user.pattern) || user.pattern.includes(u.pattern)))) {
        throw new Error('That pattern is too close to another one');
      }
      if (user.mailHost && !/^[\w.-]+$/.test(user.mailHost)) throw new Error('The mail server is just a name or an address');
      replace(user);
    },
    setPassword(id, login) { replace({ ...found(id), login }); },
    deleteUser(id) { writeUsers(userList().filter((u) => u.id !== id)); },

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
