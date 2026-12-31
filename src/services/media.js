import { createHash, randomBytes } from 'node:crypto';
import { service, tool, URL_FIELD, list, basic, percent } from './kit.js';

/** Subsonic authentication: the password never travels, only a salted hash. */
export const md5Auth = (user, password) => {
  const salt = randomBytes(8).toString('hex');
  return new URLSearchParams({ u: user, t: createHash('md5').update(password + salt).digest('hex'), s: salt, v: '1.16.1', c: 'assistant', f: 'json' });
};

const progress = (name, done) => `${name} | ${percent(done)}`;
const emptyQueue = (ctx) => ctx.t('No hay nada descargando.', 'No hi ha res descarregant-se.', 'Nothing is downloading.');
/** "How is <name> going" in the three languages. */
const about = (name) => [
  [`(?:como (?:esta|va)n? |estado (?:de |del )|que (?:hay|se esta descargando) en )(?:el )?${name}`],
  [`(?:com (?:esta|va) |estat (?:de |del )|que (?:hi ha|s'esta descarregant) a )(?:el )?${name}`],
  [`(?:how is|status of|what(?:'s| is) (?:in|on|downloading in)) ${name}(?: doing| going)?`],
];

export const MEDIA = [
  service('immich', 'Immich', 'Media', 'Photo library', [URL_FIELD('http://192.168.1.10:2283'), ['API_KEY', 'API key (admin)']], [
    tool('immich_stats', 'Number of photos and videos and space used in Immich', [
      ['(?:cuantas fotos (?:tengo|hay)(?: en immich)?|estado de immich|cuanto ocupan (?:las|mis) fotos)'],
      ['(?:quantes fotos (?:tinc|hi ha)(?: a immich)?|estat d\'immich|quant ocupen (?:les|les meves) fotos)'],
      ['(?:how many photos (?:do i have|are there)(?: in immich)?|immich status|how much space do my photos take)'],
    ], ['cuántas fotos tengo', 'quantes fotos tinc', 'how many photos do I have'], async (ctx) => {
      const s = await ctx.json(`${ctx.c.URL}/api/server/statistics`, { headers: { 'x-api-key': ctx.c.API_KEY } });
      const gb = (s.usage / 1e9).toFixed(1);
      return ctx.t(`${s.photos} fotos y ${s.videos} vídeos, ${gb} GB.`, `${s.photos} fotos i ${s.videos} vídeos, ${gb} GB.`, `${s.photos} photos and ${s.videos} videos, ${gb} GB.`);
    }),
  ]),

  service('overseerr', 'Overseerr / Jellyseerr', 'Media', 'Media requests', [URL_FIELD('http://192.168.1.10:5055'), ['API_KEY', 'API key']], [
    tool('overseerr_requests', 'How many media requests are pending', [
      ['(?:(?:hay |tengo )?(?:alguna )?(?:peticion|peticiones|solicitud|solicitudes)(?: pendientes?)?|cuantas (?:peticiones|solicitudes) hay(?: pendientes)?)'],
      ['(?:(?:hi ha |tinc )?(?:alguna )?(?:peticio|peticions|sol.licitud|sol.licituds)(?: pendents?)?|quantes (?:peticions|sol.licituds) hi ha(?: pendents)?)'],
      ['(?:(?:are there |do i have )?(?:any )?(?:pending )?(?:media )?requests|how many requests are pending)'],
    ], ['hay peticiones pendientes', 'hi ha peticions pendents', 'are there any pending requests'], async (ctx) => {
      const c = await ctx.json(`${ctx.c.URL}/api/v1/request/count`, { headers: { 'X-Api-Key': ctx.c.API_KEY } });
      return ctx.t(`${c.pending} peticiones pendientes, ${c.processing} en proceso.`, `${c.pending} peticions pendents, ${c.processing} en procés.`, `${c.pending} pending requests, ${c.processing} processing.`);
    }),
  ]),

  service('lidarr', 'Lidarr', 'Media', 'Music download queue', [URL_FIELD('http://192.168.1.10:8686'), ['API_KEY', 'API key']], [
    tool('lidarr_queue', 'Lidarr download queue', about('lidarr'), ['cómo va Lidarr', 'com va Lidarr', 'how is Lidarr'], async (ctx) => {
      const { records } = await ctx.json(`${ctx.c.URL}/api/v1/queue?pageSize=10`, { headers: { 'X-Api-Key': ctx.c.API_KEY } });
      return list(records.map((r) => progress(r.title, r.size ? 100 * (1 - r.sizeleft / r.size) : 0)), emptyQueue(ctx));
    }),
  ]),

  service('sabnzbd', 'SABnzbd', 'Media', 'Usenet downloads', [URL_FIELD('http://192.168.1.10:8080'), ['API_KEY', 'API key']], [
    tool('sabnzbd_queue', 'SABnzbd download queue and speed', about('sabnzbd'), ['cómo va SABnzbd', 'com va SABnzbd', 'how is SABnzbd'], async (ctx) => {
      const { queue } = await ctx.json(`${ctx.c.URL}/api?${new URLSearchParams({ mode: 'queue', output: 'json', apikey: ctx.c.API_KEY })}`);
      const paused = queue.paused ? ctx.t('En pausa.', 'En pausa.', 'Paused.') : `${queue.speed}B/s`;
      return queue.slots.length ? `${paused}\n${queue.slots.slice(0, 5).map((s) => progress(s.filename, Number(s.percentage))).join('\n')}` : emptyQueue(ctx);
    }),
  ]),

  service('transmission', 'Transmission', 'Media', 'BitTorrent client', [URL_FIELD('http://192.168.1.10:9091'), ['USER', 'Username', '', true], ['PASSWORD', 'Password', '', true]], [
    tool('transmission_status', 'Active Transmission torrents', about('transmission'), ['cómo va Transmission', 'com va Transmission', 'how is Transmission'], async (ctx) => {
      const url = `${ctx.c.URL}/transmission/rpc`;
      const auth = ctx.c.USER ? basic(ctx.c.USER, ctx.c.PASSWORD) : {};
      const body = { method: 'torrent-get', arguments: { fields: ['name', 'percentDone', 'status'] } };
      // The first call answers 409 with the session id that must be sent back.
      const first = await ctx.raw(url, { method: 'POST', headers: auth, body });
      const id = first.headers.get('x-transmission-session-id');
      const data = first.status === 409 ? await ctx.json(url, { method: 'POST', headers: { ...auth, 'X-Transmission-Session-Id': id }, body }) : await first.json();
      return list(data.arguments.torrents.filter((t) => t.percentDone < 1).slice(0, 5).map((t) => progress(t.name, 100 * t.percentDone)), emptyQueue(ctx));
    }),
  ]),

  service('navidrome', 'Navidrome', 'Media', 'Who is listening to music', [URL_FIELD('http://192.168.1.10:4533'), ['USER', 'Username'], ['PASSWORD', 'Password']], [
    tool('navidrome_playing', 'What is being played on Navidrome', [
      ['(?:que (?:musica )?(?:se )?esta sonando(?: en navidrome)?|quien esta escuchando(?: musica)?(?: en navidrome)?)'],
      ['(?:que (?:s\')?esta sonant(?: a navidrome)?|qui esta escoltant(?: musica)?(?: a navidrome)?)'],
      ["(?:what(?:'s| is) playing on navidrome|who is listening(?: to music)?(?: on navidrome)?)"],
    ], ['qué está sonando', 'què està sonant', 'who is listening to music'], async (ctx) => {
      const data = await ctx.json(`${ctx.c.URL}/rest/getNowPlaying.view?${md5Auth(ctx.c.USER, ctx.c.PASSWORD)}`);
      const response = data['subsonic-response'];
      if (response.status !== 'ok') throw new Error(response.error?.message ?? 'Navidrome error');
      return list((response.nowPlaying?.entry ?? []).map((e) => `${e.username}: ${e.artist} - ${e.title}`), ctx.t('No suena nada.', 'No sona res.', 'Nothing is playing.'));
    }),
  ]),

  service('frigate', 'Frigate', 'Home', 'Camera detections', [URL_FIELD('http://192.168.1.10:5000')], [
    tool('frigate_events', 'Latest objects detected by the Frigate cameras', [
      ['(?:(?:que )?(?:se )?(?:han? )?(?:detectado|visto)(?: en)? (?:las )?camaras|ultimas detecciones|ha habido (?:alguien|movimiento)(?: en las camaras)?)'],
      ["(?:que (?:s'ha |han )?(?:detectat|vist)(?: a)? les cameres|ultimes deteccions|hi ha hagut (?:algu|moviment)(?: a les cameres)?)"],
      ['(?:what did the cameras (?:see|detect)|latest detections|any (?:movement|motion) on the cameras)'],
    ], ['qué han visto las cámaras', 'què han vist les cameres', 'what did the cameras see'], async (ctx) => {
      const events = await ctx.json(`${ctx.c.URL}/api/events?limit=5`);
      const at = (seconds) => new Date(seconds * 1000).toLocaleTimeString(ctx.locale, { timeZone: ctx.timeZone, hour: '2-digit', minute: '2-digit' });
      return list(events.map((e) => `${at(e.start_time)} ${e.camera}: ${e.label}`), ctx.t('Sin detecciones.', 'Sense deteccions.', 'No detections.'));
    }),
  ]),
];
