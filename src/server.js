import http from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createVault } from './crypto.js';
import { createAudit } from './audit.js';
import { createAuth, hashPassword, checkPassword } from './auth.js';
import { startEngines } from './voice/engines.js';
import { LANGUAGES } from './voice/voices.js';
import { createSettings } from './settings.js';
import { Confirmations, safeEqual } from './confirm.js';
import { createAgent } from './agent.js';
import { installClaude } from './claude.js';
import { jellyfinTools } from './tools/jellyfin.js';
import { qbittorrentTools } from './tools/qbittorrent.js';
import { nextcloudTools } from './tools/nextcloud.js';
import { vaultisseTools } from './tools/vaultisse.js';
import { plexTools } from './tools/plex.js';
import { arrTools } from './tools/arr.js';
import { uptimeKumaTools } from './tools/uptimekuma.js';
import { homeAssistantTools } from './tools/homeassistant.js';
import { genericTools } from './tools/generic.js';
import { contactTools } from './tools/contacts.js';
import { mailTools } from './tools/mail.js';
import { systemTools } from './tools/system.js';
import { newsTools, fileTools, briefingTool } from './tools/extras.js';
import { reminderTools } from './tools/reminders.js';
import { weatherTools } from './tools/weather.js';
import { listTools } from './tools/lists.js';
import { createLists } from './lists.js';
import { calculatorTools } from './tools/calculator.js';
import { musicTools } from './tools/music.js';
import { createSpotify } from './spotify.js';
import { spotifyTools } from './tools/spotify.js';
import { createGoogle } from './google.js';
import { withGoogleCalendar } from './tools/google.js';
import { songTools } from './tools/songs.js';
import { createAlarms } from './alarms.js';
import { createQuiet } from './quiet.js';
import { quietTools } from './tools/quiet.js';
import { createDashboard } from './dashboard.js';
import { dueRoutines, orders } from './routines.js';
import { notify } from './notify.js';
import { messages } from './i18n.js';
import { createStore } from './store.js';
import { SERVICES, serviceTools, serviceCards } from './services/index.js';
import { createSatellite } from './voice/satellite.js';
import { createHouse } from './voice/house.js';
import { createPeople, userStore, forgetUser } from './users.js';
import { createIntercom } from './voice/intercom.js';
import { intercomTools } from './tools/intercom.js';
import { createJobs } from './jobs.js';
import { createAudio } from './audio.js';
import { createButtons } from './buttons.js';

const asset = (name, type) => [type, readFileSync(new URL(`./web/${name}`, import.meta.url))];
const STATIC = {
  '/': asset('index.html', 'text/html; charset=utf-8'),
  '/app.js': asset('app.js', 'text/javascript; charset=utf-8'),
  '/dashboard.js': asset('dashboard.js', 'text/javascript; charset=utf-8'),
  '/tour.js': asset('tour.js', 'text/javascript; charset=utf-8'),
  '/users.js': asset('users.js', 'text/javascript; charset=utf-8'),
};

/** Everything a user who is not the administrator may call; the rest is refused. */
const USER_ROUTES = new Set(['POST /api/logout', 'GET /api/me', 'GET /api/profile', 'POST /api/profile', 'POST /api/password',
  'GET /api/dashboard', 'POST /api/dashboard/action', 'POST /api/chat', 'GET /api/log',
  'GET /api/spotify', 'POST /api/spotify/start', 'POST /api/spotify/finish',
  'GET /api/google', 'POST /api/google/start', 'POST /api/google/finish']);

const STOP = /^(?:para|parar|para ya|stop|calla|callate|silencio|basta|vale ya|apagala|atura|atura-ho|prou|silenci|shut up|be quiet|quiet)$/;

export function createServer(settings, { fetchFn = fetch, stateFile, logFile, vault, setupCode, tickMs = 30000, bridge, engines } = {}) {
  const confirmations = new Confirmations();
  const store = createStore(stateFile, vault);
  const audit = createAudit(logFile, vault);
  const auth = createAuth(store, { setupCode, users: () => settings.userList() });
  let handle, converse, people, config, house, intercom, tick, alarms, dashboard, quiet;
  const logins = new Map(); // one attempt per user and service; survives saving the settings
  const accounts = { spotify: new Map(), google: new Map() }; // by user id
  const listsOf = new Map(); // by user id; '' is the household
  const preview = {}; // until when a song preview is sounding
  const audio = createAudio(() => config.publicUrl);
  /** Each speaker gets its own key. */
  const echoKey = (id) => {
    const name = id > 1 ? `echoKey_${id}` : 'echoKey';
    if (!store.get(name)) store.set(name, randomBytes(32).toString('base64'));
    return store.get(name);
  };

  function apply() {
    config = settings.config();
    engines?.update(config.speech);
    const language = config.speech.language;
    quiet = createQuiet(config, { store });
    // Unprompted notices wait while "do not disturb" is on; the phone still gets them.
    const announce = async (text, options) => (quiet.active() ? quiet.hold(text) : house.say(text, options));
    const tell = async (text, { speak = true, speaker, user } = {}) => {
      audit.add({ source: 'alert', text, ...(user && { user }) });
      // A user's notices go to their own phone, not the household's.
      const owner = user && settings.userList().find((u) => u.id === user);
      await Promise.allSettled([speak && announce(text, { speaker }), notify(owner ? settings.configFor(owner) : config, messages(language).title, text, fetchFn)]);
    };
    alarms = createAlarms({ store, timeZone: config.timezone, language, ring: (text, speaker) => house.say(text, { alarm: true, speaker }), tell });
    const player = {
      play: (urls, title) => house.player.play(urls, title),
      stop: () => house.player.stop(),
      volume: (change) => house.player.volume(change),
    };
    const shared = createLists(config, { store, fetchFn });
    const deps = { fetchFn, confirmations, alarms, player, quiet, tell, preview, publish: audio.publish, speakerOnline: () => house.status.connected, dial: (number, line) => house.dial(number, line), house: () => house, intercom: () => intercom };
    const qbit = qbittorrentTools(config, deps);
    /** The tools as one user sees them; without a user, the shared ones. */
    const toolsFor = (user) => {
      const guest = user === 'guest';
      if (guest) user = null;
      const cfg = guest ? settings.guestConfig() : user ? settings.configFor(user) : config;
      const state = user ? userStore(store, user.id) : store;
      const id = guest ? 'guest' : user?.id ?? '';
      /** A household account keeps its login with the household's state. */
      const connect = (service, create) => {
        if (!logins.has(`${service}:${id}`)) logins.set(`${service}:${id}`, {});
        const kept = user && settings.modeFor(user.id, service) === 'shared' ? store : state;
        const account = create(cfg, { store: kept, fetchFn, pending: logins.get(`${service}:${id}`) });
        accounts[service].set(id, account);
        return account;
      };
      const spotify = connect('spotify', createSpotify);
      const google = connect('google', createGoogle);
      // Sharing an account does not share to-dos.
      const tasks = user && settings.modeFor(user.id, 'google') === 'shared' ? undefined : google;
      const own = createLists(cfg, { store: state, fetchFn, google: tasks });
      // The shopping list is the household's; to-dos are each one's.
      const of = (key) => (key === 'list_shopping' ? shared : own);
      const lists = { synced: (key) => of(key).synced(key), items: (key) => of(key).items(key), add: (key, item) => of(key).add(key, item), remove: (key, gone) => of(key).remove(key, gone),
        refresh: () => Promise.all(['list_shopping', 'list_todo'].map((key) => of(key).items(key))) };
      listsOf.set(id, lists);
      const mine = { ...deps, store: state, lists, spotify, user: user?.id, tell: (text, options) => tell(text, { ...options, user: user?.id }) };
      const list = [jellyfinTools, nextcloudTools, contactTools, vaultisseTools, mailTools, systemTools, reminderTools, newsTools, fileTools,
        plexTools, arrTools, uptimeKumaTools, homeAssistantTools, genericTools, weatherTools, listTools, calculatorTools, musicTools, spotifyTools, songTools, quietTools, intercomTools]
        .flatMap((f) => f(cfg, mine)).concat(cfg.qbit.url ? qbit : []);
      list.push(...serviceTools(cfg, mine));
      const all = withGoogleCalendar(list, cfg, google);
      all.push(...briefingTool(all));
      return { cfg, list: all };
    };
    for (const map of Object.values(accounts)) map.clear();
    listsOf.clear();
    const { list: tools } = toolsFor(null);
    const guest = toolsFor('guest');
    const users = settings.userList();
    const personal = users.map((user) => [user.id, toolsFor(user)]);
    confirmations.pending = null; // never run something requested under the previous settings
    confirmations.language = language;
    /** Stops whatever is sounding. */
    const silence = () => {
      if (alarms.stop()) return true;
      if (!house?.status.playing) return house?.stopAll() ?? false;
      house.player.stop();
      return true;
    };
    const interrupt = (text) => (STOP.test(text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[.!¡]/g, '').trim()) && silence()
      ? messages(language).ok : null);
    handle = createAgent({ config, tools, confirmations, fetchFn, audit, interrupt });
    const unknown = createAgent({ config: guest.cfg, tools: guest.list, confirmations, fetchFn, audit, interrupt });
    const agents = new Map(personal.map(([id, { cfg, list }]) => [id, createAgent({ config: cfg, tools: list, confirmations, fetchFn, interrupt,
      audit: { add: (entry) => audit.add({ ...entry, user: id }) } })]));
    people = createPeople({ users, rooms: config.voice.speakers, store, language, audit });
    /** What is said goes to the agent of whoever is signed in there. On the web that is the web login. */
    converse = async (text, { source = 'web', room, user } = {}) => {
      const answer = source === 'web' ? null : people.command(text, room);
      if (answer) {
        const id = people.current(room)?.id;
        audit.add({ source, text, answer, ...(id && { user: id }) });
        return answer;
      }
      const id = source === 'web' ? user : people.current(room)?.id;
      const before = confirmations.pending;
      // On the web without a user it is the administrator; on a speaker, a stranger.
      const reply = await (agents.get(id) ?? (source === 'web' || source === 'routine' ? handle : unknown))(text, { source });
      // Whoever asked for it is the only one shown what is waiting.
      if (confirmations.pending && confirmations.pending !== before && agents.has(id)) confirmations.pending.user = id;
      return reply;
    };
    const here = () => house.find(house.origin())?.id ?? 1;
    house?.close();
    let press;
    const speakers = config.voice.speakers.length ? config.voice.speakers : [{ id: 1, name: '' }];
    house = createHouse(speakers.map(({ id, name, address }) => ({
      id,
      name: address ? name : '',
      satellite: createSatellite({ ...config.voice, echo: address }, address ? echoKey(id) : '', {
        handle: (text) => house.run(name, () => converse(text, { source: 'voice', room: id })),
        relay: (text, pcm) => intercom.relay(name, text, pcm),
        silent: () => intercom.hangUp(name),
        publish: audio.publish,
        button: (type) => house.run(name, () => {
          const greeting = people.press(id, type);
          if (!greeting) return press(type);
          const { satellite } = house.rooms.find((r) => r.id === id);
          const level = satellite.status.before;
          // The presses moved the volume: put it back before answering.
          setTimeout(() => {
            if (level !== undefined && satellite.status.connected) satellite.player.volume({ level });
            satellite.say(greeting);
          }, 700);
        }),
        // Keeps listening without the wake word after a question, a call or something to confirm.
        followUp: (answer) => intercom.waiting(name) || (!(preview.until > Date.now())
          && (answer.trim().endsWith('?') || Boolean(confirmations.current() && !confirmations.current().phoneOnly))),
        error: (err) => audit.add({ source: 'voice', text: '(audio)', error: err.message }),
      }, bridge && { start: bridge }),
    })));
    intercom = createIntercom(house, { language, audit });
    for (const { satellite } of house.rooms) satellite.wanted = config.voice.wakeWord;
    press = createButtons({ buttons: config.buttons, confirmations, handle: (text, options) => converse(text, { ...options, room: here() }), say: house.say, audit, silence });
    tick = createJobs({ config, store, qbit: qbit.completed, say: announce, audit, fetchFn, alarms });
    const usable = new Map([['', tools], ...personal.map(([id, { list }]) => [id, list])].map(([id, list]) => [id, new Set(list.map((tool) => tool.name))]));
    dashboard = createDashboard({ config, can: (viewer, name) => (usable.get(viewer ?? '') ?? usable.get('')).has(name), tools, store, confirmations, alarms, house, people, audit, listsFor: (id) => listsOf.get(id ?? '') ?? listsOf.get(''), quiet, connections: () => testConnections() });
  }
  apply();

  // Any HTTP answer counts as reachable; credentials are not checked.
  const testConnections = () => Promise.all(
    Object.entries({ Ollama: config.mode === 'ai' ? config.ollama : {}, Jellyfin: config.jellyfin, qBittorrent: config.qbit, Nextcloud: config.nextcloud, ntfy: config.ntfy, Vaultisse: config.vaultisse,
      Plex: config.plex, Sonarr: config.sonarr, Radarr: config.radarr, 'Uptime Kuma': config.uptimeKuma, 'Home Assistant': config.homeAssistant,
      ...Object.fromEntries(SERVICES.map((s) => [s.name, { url: config.services[s.id].URL }])) })
      .filter(([, service]) => service.url)
      .map(async ([name, { url }]) => {
        try {
          const res = await fetchFn(url, { signal: AbortSignal.timeout(5000) });
          return `${name}: responding (HTTP ${res.status})`;
        } catch {
          return `${name}: NOT responding`;
        }
      }));

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    try {
      if (req.method === 'GET' && Object.hasOwn(STATIC, req.url)) {
        const [type, content] = STATIC[req.url];
        return res.writeHead(200, {
          'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        }).end(content);
      }
      const button = req.url.match(/^\/confirm\/([\w-]+)\/(accept|reject)$/);
      if (req.method === 'POST' && button) {
        const answer = await confirmations.fromButton(button[1], req.headers['x-confirm-token'], button[2] === 'accept');
        if (answer) audit.add({ source: 'phone', text: button[2] === 'accept' ? 'confirm' : 'cancel', answer });
        return answer ? send(200, { answer }) : send(404, { error: 'expired or not valid' });
      }
      // Called by the backup script when it finishes: its token grants nothing else.
      const beat = req.url.match(/^\/heartbeat\/([\w-]{1,40})$/);
      if (req.method === 'POST' && beat) {
        if (!config.heartbeatToken || !safeEqual(req.headers.authorization, `Bearer ${config.heartbeatToken}`)) return send(401, { error: 'unauthorized' });
        store.set('beats', { ...store.get('beats', {}), [beat[1]]: Date.now() });
        return send(200, { ok: true });
      }
      const clip = req.method === 'GET' && req.url.match(/^\/audio\/([0-9a-f]{32})\.wav$/);
      if (clip) {
        const data = audio.get(clip[1]);
        return data ? res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': data.length }).end(data) : send(404, { error: 'not found' });
      }
      if (req.method === 'GET' && req.url === '/api/status') return send(200, { setup: auth.needsSetup() });
      // Browser requests must come from this same site (CSRF).
      if (req.method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        return send(403, { error: 'origin not allowed' });
      }
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 50000) return send(413, { error: 'too large' });
      }
      const route = `${req.method} ${req.url}`;
      const cookie = (id, age) => res.setHeader('Set-Cookie', `session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`);

      if (route === 'POST /api/setup' || route === 'POST /api/login') {
        const setup = route.endsWith('setup');
        let id;
        try { id = await auth[setup ? 'setup' : 'login'](JSON.parse(raw)); }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'login', text: id ? 'signed in' : 'failed attempt' });
        if (!id) return send(401, { error: 'wrong details or too many attempts (wait 15 min)' });
        cookie(id, 43200);
        return send(200, { ok: true });
      }

      const session = req.headers.cookie?.match(/(?:^|;\s*)session=([0-9a-f]{64})/)?.[1];
      const who = auth.who(session);
      if (!who) return send(401, { error: 'please sign in' });
      const path = req.url.split('?')[0];
      if (!who.admin && !USER_ROUTES.has(`${req.method} ${path}`)) return send(403, { error: 'only the administrator' });
      /** Your own account, or the household's for the administrator. */
      const accountOf = (service, wanted) => {
        const id = String(wanted ?? '');
        if (!who.admin && req.method === 'POST' && settings.modeFor(who.userId, service) !== 'own') return undefined;
        return id === (who.userId ?? '') || (who.admin && id === '') ? accounts[service].get(id) : undefined;
      };
      if (route === 'GET /api/me') return send(200, who);
      if (route === 'POST /api/logout') { auth.logout(session); cookie('', 0); return send(200, { ok: true }); }
      if (route === 'GET /api/settings') return send(200, settings.view());
      if (route === 'GET /api/tour') return send(200, { done: Boolean(store.get('toured')) });
      if (route === 'POST /api/tour') { store.set('toured', true); return send(200, { ok: true }); }
      if (route === 'GET /api/log') return send(200, audit.list().filter(dashboard.visible(who.userId, who.admin)));
      if (route === 'GET /api/services') return send(200, serviceCards());
      if (route === 'GET /api/voices') return send(200, LANGUAGES);
      if (route === 'GET /api/echo') {
        return send(200, { ...house.status, speakers: house.rooms.filter((r) => r.name).map((r) => ({ name: r.name, connected: r.satellite.status.connected, error: r.satellite.status.error })) });
      }
      const asked = path.match(/^\/api\/(spotify|google)(?:\/(start|finish))?$/);
      if (req.method === 'GET' && asked && !asked[2]) {
        const account = accountOf(asked[1], new URL(req.url, 'http://x').searchParams.get('user'));
        const shared = who.userId && settings.modeFor(who.userId, asked[1]) === 'shared';
        return send(200, { configured: Boolean(account?.configured), connected: Boolean(account?.connected()), shared: Boolean(shared) });
      }
      if (route === 'GET /api/access') return send(200, settings.accessView());
      if (route === 'POST /api/access') {
        try { settings.saveAccess(JSON.parse(raw)); }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: 'permissions changed' });
        apply();
        return send(200, { ok: true });
      }
      if (route === 'GET /api/users') return send(200, settings.users());
      if (route === 'POST /api/users' || route === 'POST /api/users/delete') {
        const remove = route.endsWith('delete');
        try {
          const input = JSON.parse(raw);
          if (remove) {
            settings.deleteUser(input.id);
            forgetUser(store, String(input.id));
            auth.drop(input.id);
          } else {
            const mine = auth.ownerName().toLowerCase() === String(input.name ?? '').trim().toLowerCase();
            if (!input.id && !mine && !input.password) throw new Error('Give them a first password');
            const login = input.password ? await hashPassword(input.password) : undefined;
            const id = settings.saveUser({ id: input.id, name: input.name, login }, auth.ownerName());
            if (input.id && login) { auth.drop(id); for (const service of Object.keys(accounts)) store.set(`u:${id}:${service}`, null); }
          }
        } catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: `user ${remove ? 'removed' : 'saved'}` });
        apply();
        return send(200, { ok: true });
      }
      if (path === '/api/profile') {
        if (!who.userId) return send(404, { error: 'no user of your own' });
        if (req.method === 'GET') {
          const modes = Object.fromEntries(['mail', 'nextcloud', 'google', 'spotify'].map((id) => [id, settings.modeFor(who.userId, id)]));
          return send(200, { ...settings.profile(who.userId), modes });
        }
        try { settings.saveProfile(who.userId, JSON.parse(raw)); }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: 'own settings changed', user: who.userId });
        apply();
        return send(200, { ok: true });
      }
      if (route === 'POST /api/password') {
        try {
          const { current, next } = JSON.parse(raw);
          let changed;
          if (who.admin) changed = await auth.changeOwnerPassword(current, next);
          else {
            changed = await checkPassword(current, settings.userList().find((u) => u.id === who.userId)?.login);
            if (changed) settings.setPassword(who.userId, await hashPassword(next));
          }
          if (!changed) return send(400, { error: 'The current password is wrong' });
        } catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: 'password changed', ...(who.userId && { user: who.userId }) });
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && asked?.[2] === 'start') {
        const account = accountOf(asked[1], JSON.parse(raw || '{}').user);
        return account?.configured ? send(200, { url: account.authorizeUrl() }) : send(400, { error: 'Save the Client ID first' });
      }
      if (req.method === 'POST' && asked?.[2] === 'finish') {
        try {
          const input = JSON.parse(raw);
          const account = accountOf(asked[1], input.user);
          if (!account) throw new Error('Unknown user');
          await account.finish(input.address);
        }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: `${asked[1]} account connected`, ...(who.userId && { user: who.userId }) });
        apply(); // the to-do list and what is untrusted depend on it
        return send(200, { ok: true });
      }
      if (route === 'GET /api/dashboard') return send(200, dashboard.state(who));
      if (route === 'POST /api/dashboard/action') {
        let input;
        try {
          input = JSON.parse(raw);
          await dashboard.act(input, who);
        } catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: `dashboard: ${String(input.type).slice(0, 20)} ${String(input.list ?? '').slice(0, 20)}`.trim(), ...(who.userId && { user: who.userId }) });
        return send(200, { ok: true });
      }
      if (route === 'POST /api/echo/sip') {
        try { house.sip(config.sip); }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: 'SIP account sent to speaker' });
        return send(200, { ok: true });
      }
      if (route === 'POST /api/settings') {
        try { settings.update(JSON.parse(raw)); }
        catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: 'settings changed' });
        apply();
        return send(200, { ok: true });
      }
      if (route === 'GET /api/apis') return send(200, settings.apis());
      if (route === 'POST /api/apis' || route === 'POST /api/apis/delete') {
        const remove = route.endsWith('delete');
        let name;
        try {
          const input = JSON.parse(raw);
          name = String(input.name ?? '').slice(0, 60);
          if (remove) settings.deleteApi(name);
          else settings.saveApi(input);
        } catch (err) { return send(400, { error: err.message }); }
        audit.add({ source: 'web', text: `custom API ${remove ? 'removed' : 'saved'}: ${name}` });
        apply();
        return send(200, { ok: true });
      }
      if (route === 'POST /api/test') return send(200, await testConnections());
      if (route !== 'POST /api/chat') return send(404, { error: 'not found' });
      const { text } = JSON.parse(raw);
      if (typeof text !== 'string' || !text.trim()) return send(400, { error: 'missing "text"' });
      send(200, { answer: await converse(text, { user: who.userId }) });
    } catch (err) {
      console.error(err.message);
      send(500, { error: 'internal error' });
    }
  });
  const timer = setInterval(() => tick(), tickMs);
  // Alarms and routines need to be on time, so they are checked every second.
  const second = setInterval(async () => {
    try {
      await alarms.tick();
      await quiet.tick({ ringing: alarms.ringing(), speaker: house, rooms: house.rooms, intro: messages(config.speech.language).whileQuiet });
      const minute = new Date().toISOString().slice(0, 16);
      for (const routine of dueRoutines(config.routines, new Date(), config.timezone)) {
        const id = `${minute} ${routine.phrase} ${routine.orders}`;
        if (store.get('routineRuns', []).includes(id)) continue;
        store.set('routineRuns', [...store.get('routineRuns', []), id].slice(-10));
        const answers = [];
        for (const order of orders(routine)) answers.push(await handle(order, { source: 'routine' }));
        await house.say(answers.join(' '));
      }
    } catch (err) { console.error(`clock: ${err.message}`); }
  }, 1000);
  server.on('close', () => { clearInterval(timer); clearInterval(second); house.close(); });
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const dir = env.DATA_DIR || '/data';
  const master = env.MASTER_KEY_FILE ? readFileSync(env.MASTER_KEY_FILE, 'utf8').trim() : env.MASTER_KEY;
  const vault = createVault(master, join(dir, 'salt'));
  // By default, voice runs inside this container.
  const defaults = env.EMBEDDED_VOICE === 'true' ? { WHISPER_ADDRESS: '127.0.0.1:10300', PIPER_ADDRESS: '127.0.0.1:10200' } : {};
  const settings = createSettings({ TZ: env.TZ, PIPER_VOICE: env.PIPER_VOICE, ...defaults }, join(dir, 'config.enc'), vault);
  const setupCode = randomBytes(6).toString('hex');
  const options = { vault, setupCode, stateFile: join(dir, 'state.enc'), logFile: join(dir, 'log.enc') };
  if (createStore(options.stateFile, vault).get('user') === undefined) console.log(`First access code: ${setupCode}`);
  if (env.EMBEDDED_VOICE === 'true') options.engines = startEngines(env);
  installClaude(env);
  const port = Number(env.PORT) || 8787;
  createServer(settings, options).listen(port, () => console.log(`Assistant on :${port}`));
}
