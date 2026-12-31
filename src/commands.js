// Modo sin IA: frases habituales (castellano y algo de catalán e inglés) que llaman a las mismas herramientas.
// Las confirmaciones las sigue resolviendo confirm.js antes de llegar aquí.

/** Minúsculas y sin acentos, con la misma longitud que el original para poder recortarlo. */
const flatten = (text) => text.replace(/./gu, (c) => {
  const flat = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('’', "'");
  return flat.length === c.length ? flat : c;
});

// Muletillas y cortesías que no cambian la orden.
const BEFORE = [
  /^(?:(?:ok|okay|hey|oye)[\s,]+)?(?:alexa|echo|amazon|computer|ziggy|nabu|jarvis|mycroft|friday|glados)[\s,]+/,
  /^(?:oye|oiga|eh|venga|va(?=,)|vale|a ver|bueno|porfa|por favor|porfi|si us plau|sisplau|please|y|ahora)[\s,]+/,
  /^(?:me )?(?:puedes|podrias|pots|podries|puedas)(?: por favor)?[\s,]+/,
  /^(?:can|could|would) you(?: please)?[\s,]+/,
  /^(?:quiero|necesito|quisiera|me gustaria|vull|voldria|i want(?: you)? to)(?: que)?[\s,]+/,
  /^(?:dime|digame|cuentame|digue'm|tell me)[\s,]+(?=que|cuant|como|quien|la hora|el |las |los )/,
];
const AFTER = [/[\s,]+(?:por favor|porfa|porfi|gracias|cuando puedas|ahora(?: mismo)?|ya|venga|vale|si us plau|sisplau|gracies|please|thanks|thank you)$/];

function clean(text) {
  let out = text.normalize('NFC').replace(/[¿¡]/g, '').replace(/^\s+|[\s.!?,]+$/g, '');
  for (let changed = true; changed;) {
    changed = false;
    for (const extra of [...BEFORE, ...AFTER]) {
      const found = flatten(out).match(extra);
      if (!found || found[0].length >= out.length) continue;
      out = out.slice(0, found.index) + out.slice(found.index + found[0].length);
      changed = true;
    }
  }
  return out
    .replace(/\b(?:una )?hora y media\b/gi, '90 minutos')
    .replace(/\b(?:un )?cuarto de hora\b/gi, '15 minutos')
    .replace(/\b(?:media hora|mitja hora|half an hour)\b/gi, '30 minutos');
}

// Whisper a veces escribe el número con letras.
const NUMBERS = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, treinta: 30, cuarenta: 40, 'cuarenta y cinco': 45, cincuenta: 50, sesenta: 60, noventa: 90,
  primero: 1, primer: 1, segundo: 2, tercero: 3, tercer: 3, cuarto: 4, quinto: 5,
  dues: 2, quatre: 4, cinc: 5, sis: 6, set: 7, vuit: 8, nou: 9, deu: 10, quinze: 15, vint: 20, trenta: 30,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
};
const number = (word) => (/^\d+$/.test(word) ? Number(word) : NUMBERS[word]);
const WORDS = Object.keys(NUMBERS).sort((a, b) => b.length - a.length).join('|');
const NUM = `(\\d+|${WORDS})`;
const UNIT = '(segundos?|segons?|seconds?|minutos?|minuts?|minutes?|mins?|horas?|hores|hora|hours?)';
const DURATION = `${NUM} ${UNIT}`;
const minutes = (amount, unit) => number(amount) * (unit.startsWith('h') ? 60 : /^se[gc]/.test(unit) ? 1 / 60 : 1);
const AT = "(?:en|dentro de|d'aqui a|in)";
const ARTICLE = "(?:(?:el|la|los|las|els|les|the) |l')?";

// Días: hoy, mañana, pasado mañana o un día de la semana.
const WEEK = ['domingo|diumenge|sunday', 'lunes|dilluns|monday', 'martes|dimarts|tuesday', 'miercoles|dimecres|wednesday', 'jueves|dijous|thursday', 'viernes|divendres|friday', 'sabado|dissabte|saturday'];
const DAY = `(hoy|pasado manana|manana|avui|dema passat|dema|today|tomorrow|(?:(?:el|este|on) )?(?:${WEEK.join('|')}))`;

/** Fecha y hora locales de la zona configurada. */
const parts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).formatToParts(date).map((p) => [p.type, Number(p.value)]));

export function zoned(now, days, hour, minute, timeZone) {
  const today = parts(now, timeZone);
  const wall = Date.UTC(today.year, today.month - 1, today.day + days, hour, minute);
  const offset = (at) => { const p = parts(new Date(at), timeZone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at; };
  return new Date(wall - offset(wall - offset(wall)));
}

/** Cuántos días faltan; null si no se ha dicho ninguno. */
function daysUntil(day, { now, timeZone }) {
  if (!day) return null;
  if (/^(hoy|avui|today)$/.test(day)) return 0;
  if (/^(pasado manana|dema passat)$/.test(day)) return 2;
  if (/^(manana|dema|tomorrow)$/.test(day)) return 1;
  const wanted = WEEK.findIndex((names) => new RegExp(`(?:${names})$`).test(day));
  const t = parts(now, timeZone);
  return ((wanted - new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay() + 7) % 7) || 7;
}

// "a las 7", "a las siete y media", "a la una menos cuarto de la tarde"
const CLOCK = `(?:a las?|a les|at) (\\d{1,2}|${WORDS})(?:[:.h](\\d\\d))?(?: (y|i|menos) (media|mitja|cuarto|quart|${NUM.slice(1, -1)}))?(?: (?:de la |por la )?(manana|mati|tarde|tarda|noche|nit|am|pm))?`;

/** g: los cinco grupos de CLOCK. Devuelve la fecha, o null si la hora no existe. */
function clockTime([h, mm, sign, extra, period], days, ctx) {
  let hour = number(h);
  let minute = mm ? Number(mm) : 0;
  if (extra) {
    const amount = /^(media|mitja)$/.test(extra) ? 30 : /^(cuarto|quart)$/.test(extra) ? 15 : number(extra);
    minute = sign === 'menos' ? -amount : amount;
  }
  if (/^(tarde|tarda|noche|nit|pm)$/.test(period ?? '') && hour < 12) hour += 12;
  if (hour === 12 && /^(noche|nit|am)$/.test(period ?? '')) hour = 0;
  if (!(hour <= 23 && minute < 60)) return null;
  const at = (d, plus = 0) => zoned(ctx.now, d, hour + plus, minute, ctx.timeZone);
  if (days !== null) return at(days);
  if (at(0) > ctx.now) return at(0);
  // "a las 6" dicho a las cinco de la tarde son las 18:00; para despertar, no.
  return !period && !ctx.wakeUp && hour < 12 && at(0, 12) > ctx.now ? at(0, 12) : at(1);
}

/** El calendario devuelve "20270101T090000Z Título": se pasa a hora local. */
const localTimes = (text, timeZone) => text.replace(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z?))? /gm, (_, y, mo, d, h, mi, z) => {
  if (!h) return `${d}/${mo}: `;
  if (!z) return `${d}/${mo} ${h}:${mi} `;
  const p = parts(new Date(Date.UTC(y, mo - 1, d, h, mi)), timeZone);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(p.day)}/${two(p.month)} ${two(p.hour)}:${two(p.minute)} `;
});

// Cada orden: patrón, herramienta(s), argumentos, ejemplo para la ayuda y, si hace falta, respuesta propia.
// g(n): grupo n tal como se escribió. ctx.f(n): el mismo en minúsculas y sin acentos.
const rule = (pattern, tool, args = () => ({}), example, reply) => ({ pattern: new RegExp(`^(?:${pattern})$`, 'd'), tool, args, example, reply });

function agenda(day, ctx) {
  const week = /semana|setmana|week/.test(day ?? '');
  const from = week ? 0 : daysUntil(day, ctx) ?? 0;
  return { start: zoned(ctx.now, from, 0, 0, ctx.timeZone).toISOString(), end: zoned(ctx.now, from + (week ? 7 : 1), 0, 0, ctx.timeZone).toISOString() };
}

const hhmm = (date, timeZone) => date.toLocaleTimeString('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' });
const span = (min) => (min < 1 ? `${Math.round(min * 60)} segundos` : min === 60 ? '1 hora' : min % 60 === 0 ? `${min / 60} horas` : min === 1 ? '1 minuto' : `${min} minutos`);
const timer = (amount, unit, text) => ({ minutes: minutes(amount, unit), text: text || 'temporizador' });
const saySpan = (args) => (args.text === 'temporizador' ? `Temporizador de ${span(args.minutes)} en marcha.` : `Vale, te aviso en ${span(args.minutes)}: ${args.text}.`);

/** Aviso a una hora concreta: CLOCK empieza en el grupo "first". */
function at(ctx, first, day, text, wakeUp = false) {
  const when = clockTime([0, 1, 2, 3, 4].map((i) => ctx.f(first + i)), daysUntil(day, ctx), { ...ctx, wakeUp });
  if (!when) return { error: 'No he entendido la hora.' };
  if (when <= ctx.now) return { error: 'Esa hora ya ha pasado.' };
  ctx.when = when;
  return { minutes: Math.ceil((when - ctx.now) / 60000), text: text || 'alarma' };
}
const sayAt = (args, ctx) => {
  const tomorrow = parts(ctx.when, ctx.timeZone).day !== parts(ctx.now, ctx.timeZone).day;
  return `Vale, aviso a las ${hhmm(ctx.when, ctx.timeZone)}${tomorrow ? ` del ${ctx.when.toLocaleDateString('es-ES', { timeZone: ctx.timeZone, weekday: 'long' })}` : ''}.`;
};

const ME = "(?:avisame|avisa'm|recuerdame|recorda'm|remind me|avisar(?:me)?|recordar(?:me)?|me avises|me recuerdes)";
const TIMER = '(?:temporizador|temporitzador|alarma|timer|cuenta atras)';
const SET = '(?:(?:pon(?:me)?|ponga|poner(?:me)?|crea(?:r)?|programa(?:r)?|activa|inicia|posa|set|start) )?(?:(?:un|una|a|el|la) )?';
const ON = '(?:enciende(?:me)?|encienda|enciendas|encender(?:me)?|prende(?:r)?|prendas|encen(?:dre|gui)?|activa(?:r)?|conecta(?:r)?|turn on|switch on)';
const OFF = '(?:apaga(?:me)?|apagas|apagar(?:me)?|apagues|apagui|desconecta(?:r)?|turn off|switch off)';
const UPDATE = '(?:actualiza(?:r)?|actualices|refresca(?:r)?|actualitza(?:r)?|escanea(?:r)?|refresh|update|scan)';
const FIND = '(?:busca(?:r|me)?|busques|cerca|search(?: for)?|find)';
const GET = '(?:descarga(?:r|me)?|descargues|descarrega(?:r)?|baja(?:r|me)?|bajes|download)';

const device = (name, action) => {
  const clean = name.replace(/^(?:tod[oa]s? (?:las |los )?|all (?:the )?)/i, '');
  // "todas las luces" o "las luces del salón": todas las que coincidan.
  const all = clean !== name || /^luces\b/i.test(name);
  return { name: clean, action, ...(all && { all: true }) };
};

const RULES = [
  rule('(?:dame |dime |hazme )?(?:el )?resumen(?: del dia| de hoy)?|buenos dias|resum(?: del dia)?|bon dia|que hay para hoy|como (?:se presenta|viene) el dia|daily briefing|good morning', 'daily_briefing', undefined, 'resumen del día'),

  // Avisos y temporizadores
  rule('(?:borra|borrar|cancela|cancelar|quita|quitar|para|parar|elimina|eliminar|apaga|apagar)(?: todos| todas)?(?: (?:el|la|los|las|mi|mis))? (?:avisos?|temporizador(?:es)?|alarmas?|recordatorios?|timers?)', 'cancel_reminders', undefined, 'cancela los avisos'),
  rule('(?:(?:que|cuales|cuantos|cuantas) )?(?:(?:son )?(?:mis|los|las) )?(?:avisos|temporizadores|alarmas|recordatorios|timers)(?: (?:tengo|hay|quedan|estan)(?: puest[oa]s| pendientes| activ[oa]s)?)?|cuanto (?:le )?(?:queda|falta)(?: (?:del?|para el|al) (?:temporizador|timer|alarma))?', 'list_reminders', undefined, 'qué avisos tengo'),
  rule(`${SET}${TIMER} (?:de |of |for |para dentro de )?${DURATION}`, 'remind', (g, { f }) => timer(f(1), f(2)), 'temporizador de 10 minutos', saySpan),
  rule(`(?:(?:pon(?:me)?|cuenta|start) )?${DURATION}(?: de ${TIMER})?`, 'remind', (g, { f }) => timer(f(1), f(2)), undefined, saySpan),
  rule(`${SET}${TIMER} (?:(?:para|de) )?(?:${DAY} )?(?:para )?${CLOCK}(?: ${DAY})?`, 'remind', (g, ctx) => at(ctx, 2, ctx.f(1) ?? ctx.f(7), 'alarma', true), 'pon una alarma mañana a las 7', sayAt),
  rule(`(?:despiertame|desperta'm|wake me up)(?: ${DAY})? ${CLOCK}(?: ${DAY})?`, 'remind', (g, ctx) => at(ctx, 2, ctx.f(1) ?? ctx.f(7), 'despertar', true), 'despiértame a las 7 y media', sayAt),
  rule(`${ME} ${AT} ${DURATION}(?: (?:que|de|to) (.+))?`, 'remind', (g, { f }) => timer(f(1), f(2), g(3)), undefined, saySpan),
  rule(`${ME} (?:que |de |to )?(.+?) ${AT} ${DURATION}`, 'remind', (g, { f }) => timer(f(2), f(3), g(1)), 'recuérdame sacar la basura en 2 horas', saySpan),
  rule(`${ME}(?: ${DAY})? ${CLOCK}(?: ${DAY})? (?:que |de |to )?(.+)`, 'remind', (g, ctx) => at(ctx, 2, ctx.f(1) ?? ctx.f(7), g(8)), undefined, sayAt),
  rule(`${ME} (?:que |de |to )?(.+?)(?: ${DAY})? ${CLOCK}(?: ${DAY})?`, 'remind', (g, ctx) => at(ctx, 3, ctx.f(2) ?? ctx.f(8), g(1)), 'recuérdame llamar a mamá mañana a las 6 de la tarde', sayAt),

  // Calendario
  rule(`(?:apunta(?:me)?|anota(?:me)?|agenda(?:me)?|anade|crea(?: un)? (?:evento|cita)|pon en (?:el calendario|la agenda)|afegeix|add event) (.+?)(?: (?:para|per a))?(?: ${DAY})? ${CLOCK}(?: ${DAY})?`, 'create_event', (g, ctx) => {
    const when = clockTime([3, 4, 5, 6, 7].map((n) => ctx.f(n)), daysUntil(ctx.f(2) ?? ctx.f(8), ctx), ctx);
    return when ? { title: g(1), start: when.toISOString() } : { error: 'No he entendido la hora.' };
  }, 'apunta dentista el viernes a las 10 y media'),
  rule(`(?:que (?:tengo|tenemos|hay|tinc)(?: (?:en (?:la agenda|el calendario)|apuntado|previsto))?|(?:mi |la )?agenda|(?:mis |los )?(?:eventos|citas)|tengo algo|what do i have|what's on)(?: (?:para|per a|for|de))?(?: (${DAY.slice(1, -1)}|esta semana|aquesta setmana|this week|la semana))?`, 'list_events', (g, ctx) => agenda(ctx.f(1), ctx), 'qué tengo mañana'),

  // Correo y noticias
  rule('(?:(?:lee(?:me)?|leer|llegeix|read|mira|revisa|comprueba) )?(?:(?:el|mi|los|mis|my) )?(?:correos?|correu|e?-?mails?|mensajes del correo)(?: sin leer| nuevos)?|(?:tengo |hay )?(?:algun |algo de )?(?:correos?|e?mails?)(?: nuevos?| sin leer)?|(?:me ha llegado|ha llegado) (?:algun |algo al )?(?:correo|mail)', 'unread_mail', undefined, 'tengo correo nuevo'),
  rule('(?:(?:lee(?:me)?|dame|pon(?:me)?) )?(?:(?:las|les|the) )?(?:ultimas )?(?:noticias|noticies|news|titulares)(?: de hoy)?|que (?:hay de nuevo|ha pasado) (?:en el mundo|hoy)', 'news', undefined, 'noticias'),

  // Multimedia
  rule(`${UPDATE} (?:(?:la |el )?(?:biblioteca |libreria )?(?:de )?)?plex`, 'plex_refresh', undefined, 'actualiza Plex'),
  rule(`${UPDATE} (?:(?:la |el )?(?:biblioteca |libreria )?(?:de )?)?jellyfin`, 'jellyfin_refresh', undefined, 'actualiza Jellyfin'),
  rule(`${UPDATE} (?:(?:la |las |el |the )?(?:bibliotecas?|library|pelis|peliculas|series))`, ['plex_refresh', 'jellyfin_refresh']),
  rule(`${FIND} (.+?) (?:en|a|in|on) plex`, 'plex_search', (g) => ({ query: g(1) }), 'busca Dune en Plex'),
  rule('(?:tenemos|tengo|esta|hay) (?:(?:la|el) )?(?:(?:peli|pelicula|serie) )?(.+?) en plex|(?:tenemos|tengo) (?:la )?(?:peli|pelicula|serie) (.+)', 'plex_search', (g) => ({ query: g(1) ?? g(2) }), 'tenemos la peli Alien'),
  rule("(?:que (?:se )?(?:esta(?:n)? )?(?:viendo|mirant)(?: en plex)?|que estan viendo(?: en plex)?|que s'esta mirant|(?:hay )?alguien (?:esta )?(?:viendo|mirando) (?:algo|plex)(?: en plex)?|quien (?:esta )?(?:viendo|usando) (?:plex|la tele)|who is watching)", 'plex_playing', undefined, 'quién está viendo Plex'),
  rule('(?:(?:que|cuales son los) )?(?:proximos )?estrenos(?: hay)?(?: esta semana)?|que (?:sale|se estrena) (?:esta semana|pronto)|estrenes|upcoming', 'media_upcoming', undefined, 'qué se estrena esta semana'),
  rule('(?:(?:como (?:va|van)|que hay en) )?(?:(?:la|las) )?(?:cola(?: de descargas)?|descargas|cua(?: de descarregues)?|(?:download )?queue)|que se esta (?:descargando|bajando)', 'media_queue', undefined, 'cómo van las descargas'),

  rule(`${GET} (?:(?:el|la|the) )?(?:numero |number )?${NUM}`, 'request_download', (g, { f }) => ({ number: number(f(1)) }), 'descarga el 2'),
  rule(`(?:${FIND}|${GET}) (?:(?:el|un) )?torrent(?: de)? (.+)|${GET} (?:(?:la )?(?:peli|pelicula|serie) )?(.+)`, 'search_torrents', (g) => ({ query: g(1) ?? g(2) }), 'descarga Big Buck Bunny'),
  rule(`${FIND} ${ARTICLE}(?:archivo|fichero|documento|foto|fotos|fitxer|file|photo) (?:de |del |llamado )?(.+)|donde (?:esta|tengo) (?:el |la )?(?:archivo|fichero|documento|foto) (?:de |del )?(.+)`, 'search_files', (g) => ({ name: g(1) ?? g(2) }), 'busca el archivo factura'),

  // Contactos
  rule("(?:(?:cual es|busca|dame) )?(?:(?:el )?(?:telefono|numero|movil|correo|e?mail)|(?:phone )?number) (?:de |d'|of )(.+)", 'find_contact', (g) => ({ name: g(1) }), 'cuál es el teléfono de Ana'),
  rule('(?:llama(?:r|me)?|llames|truca(?:r)?|telefonea(?:r)?|marca(?:r)?|call) (?:(?:por telefono )?(?:a |al )?)?(.+?)(?:,? (?:con|desde|usando|utilizando|por|amb|with) (mi (?:movil|telefono)|el meu (?:mobil|telefon)|my phone|el (?:movil|telefono) (?:(?:del|conectado al|que esta en el) )?servidor|the server phone))?', 'call_contact',
    (g, { f }) => ({ name: g(1), ...(f(2) && { line: /servidor|server/.test(f(2)) ? 'servidor' : 'mio' }) }), 'llama a Ana'),

  // Servidor
  rule('(?:que (?:hay|esta|se ha) (?:caido|fallando)|que ha (?:caido|fallado)|hay algo (?:caido|fallando)|(?:va|esta|funciona) todo(?: bien)?|todo (?:va|esta|funciona) bien|que esta caigut|what is down|(?:como (?:estan|van) )?(?:(?:el )?estado de )?(?:(?:los|mis) )?(?:servicios|monitores|serveis))', 'uptime_status', undefined, 'va todo bien'),
  rule('(?:(?:como (?:esta|va)|estado|estat|status) (?:(?:del|de|of) )?(?:(?:el|the) )?(?:servidor|server|unraid|nas)|(?:cuanto )?(?:espacio|disco) (?:libre )?(?:queda|hay)(?: (?:en el|en) (?:servidor|nas|unraid))?|temperatura de los discos|server status)', 'server_status', undefined, 'cómo está el servidor'),
  rule('(?:(?:como (?:esta|va)|estado|estat|bateria|cuanta bateria (?:queda|tiene)) (?:(?:del|de) )?(?:(?:el|la) )?(?:sai|ups|bateria)|ups status)', 'ups_status', undefined, 'cómo está el SAI'),
  rule('(?:cuando (?:fue|se hizo) )?(?:(?:la )?(?:ultima|estado de la|estado de las|como va la) (?:copias?)(?: de seguridad)?|ultima copia de seguretat|(?:last )?backup(?: status)?)|(?:se (?:ha hecho|hizo) )(?:la )?(?:copia|backup)', 'backup_status', undefined, 'cuándo fue la última copia'),
  rule('(?:(?:como (?:esta|va)|funciona|estado|estat)(?: (?:de|del))? )?vaultisse(?: (?:funciona|status))?', 'vaultisse_status', undefined, 'funciona Vaultisse'),
  rule('(?:(?:cuantos )?(?:usuarios|usuaris|users)(?: tiene)?|estadisticas|stats) (?:(?:de|of) )?vaultisse|cuantos usuarios tiene vaultisse', 'vaultisse_stats'),

  // Casa
  rule(`(?:(?:pon(?:me)?|poner) (?:la |las )?(?=luz|luces))(.+)`, 'home_control', (g) => device(g(1), 'encender')),
  rule(`${ON} (?:(?:la )?escena )?${ARTICLE}(.+)`, 'home_control', (g) => device(g(1), 'encender'), 'enciende la luz del salón'),
  rule(`${OFF} ${ARTICLE}(.+)`, 'home_control', (g) => device(g(1), 'apagar'), 'apaga todas las luces'),
  rule(`(?:alterna|cambia|toggle) ${ARTICLE}(.+)`, 'home_control', (g) => device(g(1), 'alternar')),
  rule(`(?:que )?(?:temperatura|humedad) (?:(?:hace|hay|tiene) )?(?:(?:en|de|del) )?${ARTICLE}(.+)`, 'home_status', (g, { f }) => ({ name: `${/humedad/.test(f(0)) ? 'humedad' : 'temperatura'} ${g(1)}` }), 'qué temperatura hace en el salón'),
  rule(`(?:(?:estado|estat|status) (?:de |del |of )|como (?:esta|va) |com esta |cuanto marca |(?:esta|estan) (?:encendid|apagad|abiert|cerrad)[oa]s? )${ARTICLE}(.+)`, 'home_status', (g) => ({ name: g(1) }), 'está encendida la luz del salón'),
];

const help = (tools) => {
  const names = new Set(tools.map((t) => t.name));
  const examples = RULES.filter((r) => r.example && names.has(r.tool)).map((r) => r.example);
  const apis = tools.filter((t) => t.name.startsWith('api_')).map((t) => ['ejecuta', t.name.slice(4).replace(/_/g, ' '), ...t.parameters.required.map((p) => `<${p}>`)].join(' '));
  return `Puedes decir: ${[...examples, ...apis, 'qué hora es'].join('; ')}.`;
};

/** Frases de cortesía y preguntas que no necesitan ninguna herramienta. */
function talk(flat, { now, timeZone, memory }, tools) {
  if (/^(?:ayuda|que puedes hacer|que sabes hacer|que te puedo (?:pedir|decir)|como funcionas|ajuda|help)$/.test(flat)) return help(tools);
  if (/^(?:que hora es|la hora|que hora tenemos|quina hora es|what time is it)$/.test(flat)) return `Son las ${hhmm(now, timeZone)}.`;
  if (/^(?:que dia es(?: hoy)?|a que dia estamos|que fecha es(?: hoy)?|quin dia es(?: avui)?|what day is it)$/.test(flat)) return `Hoy es ${now.toLocaleDateString('es-ES', { timeZone, weekday: 'long', day: 'numeric', month: 'long' })}.`;
  if (/^(?:hola|buenas(?: tardes| noches)?|hello|hi|estas ahi|me oyes)$/.test(flat)) return 'Hola, ¿en qué te ayudo?';
  if (/^(?:gracias|muchas gracias|gracies|thanks|genial|perfecto|muy bien)$/.test(flat)) return 'De nada.';
  if (/^(?:adios|hasta luego|buenas noches|nada|da igual|dejalo|olvidalo|para|calla|silencio|stop)$/.test(flat)) { delete memory.ask; return 'Vale.'; }
  if (/^(?:como estas|que tal(?: estas)?)$/.test(flat)) return 'Muy bien, lista para ayudar.';
  if (/^(?:quien eres|como te llamas)$/.test(flat)) return 'Soy tu asistente de casa.';
  if (/^(?:repite(?:lo)?|repetir|que has dicho|como|otra vez|repeat)$/.test(flat)) return memory.last ?? 'Todavía no he dicho nada.';
  return null;
}

/** API propias: "ejecuta <nombre> <parámetros>". */
function customApi(said, flat, tools) {
  const verb = flat.match(/^(?:(?:ejecuta(?:r)?|lanza(?:r)?|consulta(?:r)?|executa|run) )/);
  const skip = verb?.[0].length ?? 0;
  const rest = flat.slice(skip);
  const apis = tools.filter((t) => t.name.startsWith('api_')).sort((a, b) => b.name.length - a.name.length);
  for (const tool of apis) {
    const name = tool.name.slice(4).replace(/_/g, ' ');
    // Sin verbo solo vale el nombre exacto, para no confundirlo con otra orden.
    if (rest !== name && !(verb && rest.startsWith(`${name} `))) continue;
    const tail = said.slice(skip + name.length).trim();
    const params = tool.parameters.required;
    // Con un solo parámetro se toma todo el resto; con varios, una palabra para cada uno.
    const values = params.length === 1 ? [tail] : tail.split(/\s+/).filter(Boolean);
    if (values.length !== params.length || (params.length && !tail)) return { error: `Di: ejecuta ${name} ${params.map((p) => `<${p}>`).join(' ')}` };
    return { tool, args: Object.fromEntries(params.map((p, i) => [p, values[i]])) };
  }
  return null;
}

export async function runCommand(text, { tools, timeZone, actions, now = new Date(), memory = {} }) {
  const said = clean(text);
  const flat = flatten(said);
  const chat = talk(flat, { now, timeZone, memory }, tools);
  if (chat) return chat;

  // "Enciende la luz y actualiza Plex": una orden tras otra.
  const pieces = said.split(/(?: y | i | and |, )(?=(?:luego |despues )?(?:enciende|apaga|actualiza|refresca)\b)/i).map((p) => p.replace(/^(?:luego|despu[eé]s) /i, ''));
  const answers = [];
  for (const piece of pieces) answers.push(await single(piece, { tools, timeZone, actions, now, memory }));
  const answer = answers.join(' ');
  memory.last = answer;
  return answer;
}

async function single(said, { tools, timeZone, actions, now, memory }) {
  const flat = flatten(said);
  const asked = memory.ask && now - memory.ask.at < 60000 ? memory.ask : null;
  delete memory.ask;

  const run = async (tool, args, ctx, reply) => {
    let result, ok = true;
    try { result = await tool.run(args); }
    catch (err) { result = `Error: ${err.message}`; ok = false; }
    actions.push({ tool: tool.name, args: JSON.stringify(args).slice(0, 500), ok });
    if (result.final) {
      // Si pregunta cuál, la siguiente frase puede ser solo la respuesta.
      if (/¿(?:A cu[aá]l llamo|Cu[aá]l)\?$|con el del servidor\?$/.test(result.final)) memory.ask = { tool, args, at: now, line: result.final.endsWith('servidor?') };
      else if (tool.name === 'home_control' && result.final.startsWith('Hecho')) memory.device = { name: args.name, all: args.all };
      return result.final;
    }
    if (reply && ok && /^Aviso creado/.test(result)) return reply(args, ctx);
    if (tool.name === 'list_events' || tool.name === 'daily_briefing') return localTimes(result, timeZone);
    // Las direcciones de los torrents no sirven de nada leídas en voz alta.
    return tool.name === 'search_torrents' ? result.replace(/ \| https?:\S+$/gm, '') : result;
  };
  const named = (name) => tools.find((t) => t.name === name);

  // "Apágala", "enciéndelas": el último dispositivo.
  const pronoun = flat.match(/^(?:vuelve a )?(enciende|encender|prende|apaga|apagar)(?:la|lo|las|los)$/);
  if (pronoun && named('home_control')) {
    if (!memory.device) return '¿El qué? Dime el nombre del dispositivo.';
    const { name, all } = memory.device;
    return run(named('home_control'), { name, action: pronoun[1].startsWith('apag') ? 'apagar' : 'encender', ...(all && { all }) });
  }

  const custom = customApi(said, flat, tools);
  if (custom) return custom.error ?? run(custom.tool, custom.args);

  let missing = false;
  for (const { pattern, tool, args, reply } of RULES) {
    const match = flat.match(pattern);
    if (!match) continue;
    const found = [tool].flat().map(named).filter(Boolean);
    if (!found.length) { missing = true; continue; } // otra orden posterior puede valer
    const ctx = { now, timeZone, f: (n) => match[n] };
    const values = args((n) => (match.indices[n] ? said.slice(...match.indices[n]) : undefined), ctx);
    if (values.error) return values.error;
    const answers = [];
    for (const t of found) answers.push(await run(t, values, ctx, reply));
    return answers.join('\n');
  }

  if (asked?.line) {
    // Solo vale decir cuál de los dos; la llamada sigue pidiendo confirmación.
    const line = /servidor|server/.test(flat) ? 'servidor' : /\b(?:mio|meu|mi|mine|my)\b/.test(flat) ? 'mio' : null;
    if (line) return run(asked.tool, { ...asked.args, line });
    if (/^(?:cancela(?:r)?|cancel|no|ninguno)$/.test(flat)) return 'Vale.';
  } else if (asked) {
    const answer = said.replace(/^(?:(?:el|la|a|al)(?: de)?(?: la| el)? |del |de la )/i, '');
    // En casa se añade a lo ya dicho; en contactos, la respuesta es el nombre.
    const name = asked.tool.name === 'home_control' ? `${asked.args.name} ${answer}` : answer;
    return run(asked.tool, { ...asked.args, name });
  }
  return missing ? 'Eso no está configurado.' : 'No te he entendido. Di "ayuda" para oír las órdenes.';
}
