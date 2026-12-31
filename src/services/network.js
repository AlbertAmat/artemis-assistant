import { service, tool, URL_FIELD, list, basic, bearer, percent } from './kit.js';

/** Pausing ad blocking lowers protection, so it is confirmed like any risky action. */
const pauseBlocking = (name, spoken, examples, apply) => tool(name, 'Pauses ad blocking for some minutes. Asks for confirmation.', spoken, examples,
  async (ctx, { minutes = 5 }) => {
    const time = Math.min(Math.max(Math.round(minutes) || 5, 1), 120);
    ctx.confirmations.create(ctx.t(`Pausar el bloqueo de anuncios ${time} min`, `Pausar el bloqueig d'anuncis ${time} min`, `Pause ad blocking for ${time} min`), () => apply(ctx, time));
    return { final: ctx.t(`¿Pauso el bloqueo de anuncios ${time} minutos? Di "confirmo" o "cancela".`, `Pauso el bloqueig d'anuncis ${time} minuts? Digues "confirmo" o "cancel·la".`, `Pause ad blocking for ${time} minutes? Say "confirm" or "cancel".`) };
  }, {
    parameters: { type: 'object', properties: { minutes: { type: 'integer' } } },
    args: (groups, number) => (groups.n ? { minutes: number(groups.n) } : {}),
  });

const blocked = (ctx, count, total, pct, on) => ctx.t(
  `Bloqueo ${on ? 'activo' : 'desactivado'}. Hoy ${count} de ${total} consultas bloqueadas (${pct}).`,
  `Bloqueig ${on ? 'actiu' : 'desactivat'}. Avui ${count} de ${total} consultes bloquejades (${pct}).`,
  `Blocking is ${on ? 'on' : 'off'}. ${count} of ${total} queries blocked today (${pct}).`);

const blockPhrases = (name) => [
  [`(?:como (?:esta|va) |estado (?:de |del ))(?:el )?${name}`, `cuantos anuncios (?:ha bloqueado|se han bloqueado)(?: (?:el )?${name})?(?: hoy)?`],
  [`(?:com (?:esta|va) |estat (?:de |del ))(?:el )?${name}`, `quants anuncis (?:ha bloquejat|s'han bloquejat)(?: (?:el )?${name})?(?: avui)?`],
  [`(?:how is|status of) ${name}(?: doing)?`, `how many ads (?:were|have been|has ${name}) blocked(?: today)?`],
];
const PAUSE = [
  ['(?:pausa|desactiva|para)(?: el)? bloqueo(?: de anuncios)?(?: (?:durante |por )?(?<n>\\d+) minutos)?'],
  ['(?:pausa|desactiva|atura)(?: el)? bloqueig(?: d\'anuncis)?(?: (?:durant |per )?(?<n>\\d+) minuts)?'],
  ['(?:pause|disable|stop) (?:the )?(?:ad ?blocking|ad blocker)(?: for (?<n>\\d+) minutes)?'],
];
const PAUSE_EXAMPLES = ['pausa el bloqueo de anuncios 10 minutos', "pausa el bloqueig d'anuncis 10 minuts", 'pause ad blocking for 10 minutes'];

/** Pi-hole limits open sessions, so always sign out. */
async function pihole(ctx, work) {
  const { session } = await ctx.json(`${ctx.c.URL}/api/auth`, { method: 'POST', body: { password: ctx.c.PASSWORD } });
  if (!session?.sid) throw new Error('Pi-hole rejected the password');
  const headers = { 'X-FTL-SID': session.sid };
  try { return await work((path, body) => ctx.json(`${ctx.c.URL}/api/${path}`, { headers, ...(body && { method: 'POST', body }) })); }
  finally { await ctx.send(`${ctx.c.URL}/api/auth`, { method: 'DELETE', headers }).catch(() => {}); }
}

export const NETWORK = [
  service('pihole', 'Pi-hole', 'Network', 'DNS ad blocking (v6)', [URL_FIELD('http://192.168.1.2'), ['PASSWORD', 'App password']], [
    tool('pihole_status', 'Pi-hole blocking status and statistics', blockPhrases('pi[- ]?hole'), ['estado de Pi-hole', 'com va el Pi-hole', 'how is Pi-hole'],
      (ctx) => pihole(ctx, async (api) => {
        const [{ queries }, { blocking }] = [await api('stats/summary'), await api('dns/blocking')];
        return blocked(ctx, queries.blocked, queries.total, percent(queries.percent_blocked), blocking === 'enabled');
      })),
    pauseBlocking('pihole_pause', PAUSE, PAUSE_EXAMPLES, (ctx, minutes) => pihole(ctx, (api) => api('dns/blocking', { blocking: false, timer: minutes * 60 }))),
  ]),

  service('adguard', 'AdGuard Home', 'Network', 'DNS ad blocking', [URL_FIELD('http://192.168.1.2:3000'), ['USER', 'Username'], ['PASSWORD', 'Password']], [
    tool('adguard_status', 'AdGuard Home protection status and statistics', blockPhrases('ad ?guard'), ['estado de AdGuard', 'com va AdGuard', 'how is AdGuard'], async (ctx) => {
      const headers = basic(ctx.c.USER, ctx.c.PASSWORD);
      const status = await ctx.json(`${ctx.c.URL}/control/status`, { headers });
      const stats = await ctx.json(`${ctx.c.URL}/control/stats`, { headers });
      const pct = percent(stats.num_dns_queries ? (100 * stats.num_blocked_filtering) / stats.num_dns_queries : 0);
      return blocked(ctx, stats.num_blocked_filtering, stats.num_dns_queries, pct, status.protection_enabled);
    }),
    pauseBlocking('adguard_pause', PAUSE, PAUSE_EXAMPLES, (ctx, minutes) => ctx.send(`${ctx.c.URL}/control/protection`, {
      method: 'POST', headers: basic(ctx.c.USER, ctx.c.PASSWORD), body: { enabled: false, duration: minutes * 60000 },
    })),
  ]),

  service('npm', 'Nginx Proxy Manager', 'Network', 'Certificates about to expire', [URL_FIELD('http://192.168.1.10:81'), ['USER', 'Email'], ['PASSWORD', 'Password']], [
    tool('npm_certificates', 'Certificates of Nginx Proxy Manager and when they expire', [
      ['(?:(?:cuando|que) (?:caducan|vencen|expiran) )?(?:los )?certificados(?: que caducan)?'],
      ["(?:(?:quan|quins) (?:caduquen|vencen|expiren) )?(?:els )?certificats(?: que caduquen)?"],
      ['(?:(?:when do|which) )?(?:my )?certificates(?: expire| are expiring)?'],
    ], ['cuándo caducan los certificados', 'quan caduquen els certificats', 'when do my certificates expire'], async (ctx) => {
      const { token } = await ctx.json(`${ctx.c.URL}/api/tokens`, { method: 'POST', body: { identity: ctx.c.USER, secret: ctx.c.PASSWORD } });
      const all = await ctx.json(`${ctx.c.URL}/api/nginx/certificates`, { headers: bearer(token) });
      const days = (c) => Math.floor((new Date(c.expires_on) - ctx.now()) / 86400000);
      return list(all.sort((a, b) => days(a) - days(b)).slice(0, 5).map((c) => `${c.nice_name || c.domain_names?.[0]}: ${days(c)} ${ctx.t('días', 'dies', 'days')}`),
        ctx.t('No hay certificados.', 'No hi ha certificats.', 'There are no certificates.'));
    }),
  ]),

  service('tailscale', 'Tailscale', 'Network', 'Which devices are online', [['API_KEY', 'API access token']], [
    tool('tailscale_devices', 'Tailscale devices and which are online', [
      ['(?:que (?:dispositivos|equipos) (?:hay|estan) (?:conectados|en linea)(?: en (?:la )?tailscale)?|estado de (?:la )?tailscale)'],
      ['(?:quins (?:dispositius|equips) (?:hi ha|estan) (?:connectats|en linia)(?: a tailscale)?|estat de tailscale)'],
      ['(?:(?:which|what) devices are (?:online|connected)(?: (?:on|to) tailscale)?|tailscale status)'],
    ], ['qué dispositivos hay conectados', 'quins dispositius estan connectats', 'which devices are online'], async (ctx) => {
      const { devices } = await ctx.json('https://api.tailscale.com/api/v2/tailnet/-/devices', { headers: bearer(ctx.c.API_KEY) });
      const online = devices.filter((d) => ctx.now() - new Date(d.lastSeen) < 5 * 60000).map((d) => d.hostname);
      return ctx.t(`${online.length} de ${devices.length} conectados: ${online.join(', ')}`, `${online.length} de ${devices.length} connectats: ${online.join(', ')}`, `${online.length} of ${devices.length} online: ${online.join(', ')}`);
    }),
  ]),

  service('syncthing', 'Syncthing', 'Network', 'File synchronisation', [URL_FIELD('http://192.168.1.10:8384'), ['API_KEY', 'API key']], [
    tool('syncthing_status', 'Syncthing synchronisation progress and connected devices', [
      ['(?:como va |estado de )(?:la )?(?:sincronizacion|syncthing)', 'esta todo sincronizado'],
      ['(?:com va |estat de )(?:la )?(?:sincronitzacio|syncthing)', 'esta tot sincronitzat'],
      ["(?:how is |status of )?syncthing(?: doing| status)?", 'is everything synced'],
    ], ['está todo sincronizado', 'està tot sincronitzat', 'is everything synced'], async (ctx) => {
      const headers = { 'X-API-Key': ctx.c.API_KEY };
      const { completion } = await ctx.json(`${ctx.c.URL}/rest/db/completion`, { headers });
      const { connections } = await ctx.json(`${ctx.c.URL}/rest/system/connections`, { headers });
      const all = Object.values(connections);
      const up = all.filter((d) => d.connected).length;
      return ctx.t(`Sincronizado al ${percent(completion)}. ${up} de ${all.length} dispositivos conectados.`,
        `Sincronitzat al ${percent(completion)}. ${up} de ${all.length} dispositius connectats.`, `${percent(completion)} synced. ${up} of ${all.length} devices connected.`);
    }),
  ]),
];
