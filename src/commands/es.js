// Spanish phrases. Patterns are matched against lowercase text without accents.

const numbers = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, treinta: 30, cuarenta: 40, 'cuarenta y cinco': 45, cincuenta: 50, sesenta: 60, noventa: 90,
  primero: 1, primer: 1, segundo: 2, tercero: 3, tercer: 3, cuarto: 4, quinto: 5,
};
const WORDS = Object.keys(numbers).sort((a, b) => b.length - a.length).join('|');
const NUM = `(?<n>\\d+|${WORDS})`;
const HOUR = `\\d{1,2}|${WORDS}`;
const DURATION = `${NUM} (?<unit>segundos?|minutos?|horas?)`;
const weekdays = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const dayWords = `hoy|pasado manana|manana|(?:(?:el|este) )?(?:${weekdays.join('|')})`;
const DAY = (name = 'day') => `(?<${name}>${dayWords})`;
const CLOCK = `(?:a|para) (?:las?) (?<h>${HOUR})(?:[:.h](?<m>\\d\\d))?(?: (?<sign>y|menos) (?<extra>media|cuarto|${WORDS}))?(?: (?<period>de la manana|de la tarde|de la noche|por la manana|por la tarde|por la noche|am|pm))?`;

const AT = '(?:en|dentro de)';
const ARTICLE = '(?:(?:el|la|los|las) )?';
const ME = '(?:avisame|recuerdame|avisar(?:me)?|recordar(?:me)?|me avises|me recuerdes)';
const TIMER = '(?:temporizador|alarma|cuenta atras)';
const SET = '(?:(?:pon(?:me)?|ponga|poner(?:me)?|crea(?:r)?|programa(?:r)?|activa|inicia) )?(?:(?:un|una|el|la) )?';
const ON = '(?:enciende(?:me)?|encienda|enciendas|encender(?:me)?|prende(?:r)?|prendas|activa(?:r)?|conecta(?:r)?)';
const OFF = '(?:apaga(?:me)?|apagas|apagar(?:me)?|apagues|desconecta(?:r)?)';
const UPDATE = '(?:actualiza(?:r)?|actualices|refresca(?:r)?|escanea(?:r)?)';
const FIND = '(?:busca(?:r|me)?|busques)';
const GET = '(?:descarga(?:r|me)?|descargues|baja(?:r|me)?|bajes)';
const DAYNAMES = `(?:${weekdays.join('|')})s?`;
const REPEAT = `(?<rep>todos los dias|cada dia|a diario|de lunes a viernes|entre semana|(?:(?:los|cada|todos los) )?(?:dias )?laborables?|(?:(?:los|cada|todos los) )?fin(?:es)? de semana|(?:cada|todos los) ${DAYNAMES}(?: y (?:los )?${DAYNAMES})*)`;
const LIST = '(?<list>(?:(?:lista )?(?:de la |de )compra)|(?:lista )?de (?:las )?tareas(?: pendientes)?|lista)';
const IN_LIST = `(?:a|en) (?:la |mi )?(?:lista de la compra|lista de compra|compra|lista de (?:las )?tareas(?: pendientes)?|tareas|lista)`;
const WHICH = '(?<list>compra|tareas)';
const MUSIC = '(?:musica|radio|emisora|cancion)';

export default {
  numbers,
  weekdays,
  session: { login: /^(?:soy|inicia(?:r)? sesion (?:como |de )?|cambia (?:de usuario )?a) ?(.+)$/, logout: /^(?:cerrar|cierra|salir de)(?: la| mi)? sesion$/, who: /^quien soy$/ },
  fillers: {
    before: [
      /^(?:oye|oiga|eh|venga|va(?=,)|vale|a ver|bueno|porfa|por favor|porfi|y|ahora)[\s,]+/,
      /^(?:me )?(?:puedes|podrias|puedas)(?: por favor)?[\s,]+/,
      /^(?:quiero|necesito|quisiera|me gustaria)(?: que)?[\s,]+/,
      /^(?:dime|digame|cuentame)[\s,]+(?=que|cuant|como|quien|la hora|el |las |los )/,
    ],
    after: [/[\s,]+(?:por favor|porfa|porfi|gracias|cuando puedas|ahora(?: mismo)?|ya|venga|vale)$/],
  },
  spans: [[/\b(\d+) horas? y media\b/gi, (_, n) => `${n * 60 + 30} minutos`], [/\b(\d+) horas? y (\d+) minutos\b/gi, (_, h, m) => `${h * 60 + Number(m)} minutos`], [/\b(?:una )?hora y media\b/gi, '90 minutos'], [/\b(?:un )?cuarto de hora\b/gi, '15 minutos'], [/\bmedia hora\b/gi, '30 minutos']],
  days: { today: /^hoy$/, tomorrow: /^manana$/, afterTomorrow: /^pasado manana$/, week: 'esta semana|la semana' },
  clock(g, number) {
    let minute = g.m ? Number(g.m) : 0;
    if (g.extra) {
      const amount = g.extra === 'media' ? 30 : g.extra === 'cuarto' ? 15 : number(g.extra);
      minute = g.sign === 'menos' ? -amount : amount;
    }
    const period = /tarde|noche|pm/.test(g.period ?? '') ? 'pm' : g.period ? 'am' : null;
    return { hour: number(g.h), minute, period, night: /noche/.test(g.period ?? '') };
  },

  intents: {
    briefing: ['(?:dame |dime |hazme )?(?:el )?resumen(?: del dia| de hoy)?', 'buenos dias', 'que hay para hoy', 'como (?:se presenta|viene) el dia'],
    cancelReminders: ['(?:borra|borrar|cancela|cancelar|quita|quitar|para|parar|elimina|eliminar|apaga|apagar)(?: todos| todas)?(?: (?:el|la|los|las|mi|mis))? (?:avisos?|temporizador(?:es)?|alarmas?|recordatorios?)'],
    listReminders: [
      '(?:(?:que|cuales|cuantos|cuantas) )?(?:(?:son )?(?:mis|los|las) )?(?:avisos|temporizadores|alarmas|recordatorios)(?: (?:tengo|hay|quedan|estan)(?: puest[oa]s| pendientes| activ[oa]s)?)?',
      'cuanto (?:le )?(?:queda|falta)(?: (?:del?|para el|al) (?:temporizador|alarma))?',
    ],
    timer: [`${SET}${TIMER} (?:de |para dentro de )?${DURATION}(?: (?:para|del?) ${ARTICLE}(?<label>.+))?`, `(?:(?:pon(?:me)?|cuenta) )?${DURATION}(?: de ${TIMER})?`],
    alarm: [`${SET}${TIMER} (?:(?:para|de) )?(?:${DAY()} )?${CLOCK}(?: ${DAY('day2')})?`],
    wake: [`despiertame(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    remindIn: [`${ME} ${AT} ${DURATION}(?: (?:(?:que|de) )?(?<text>.+))?`, `${ME} (?:que |de )?(?<text>.+?) ${AT} ${DURATION}`],
    remindAt: [`${ME}(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})? (?:que |de )?(?<text>.+)`, `${ME} (?:que |de )?(?<text>.+?)(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    createEvent: [`(?:apunta(?:me)?|anota(?:me)?|agenda(?:me)?|anade|crea(?: un)? (?:evento|cita)|pon en (?:el calendario|la agenda)) (?<title>.+?)(?: para)?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    agenda: [`(?:que (?:tengo|tenemos|hay)(?: (?:en (?:la agenda|el calendario)|apuntado|previsto))?|(?:mi |la )?agenda|(?:mis |los )?(?:eventos|citas)|tengo algo)(?: (?:para|de))?(?: (?<day>${dayWords}|esta semana|la semana))?`],
    mailCode: [`(?:(?:dime|lee(?:me)?|dame|cual es) )?(?:el |mi )?codigo(?: de (?:verificacion|seguridad|acceso|confirmacion))?(?: que)?(?: me)?(?: (?:acaba de llegar|ha llegado|han enviado|han mandado|llego))?(?: (?:en|al|por) (?:el |mi )?(?:correo|mail|e-?mail)(?: electronico)?)?`],
    mail: [
      '(?:(?:lee(?:me)?|leer|mira|revisa|comprueba) )?(?:(?:el|mi|los|mis) )?(?:correos?|e?-?mails?)(?: sin leer| nuevos)?',
      '(?:tengo |hay )?(?:algun |algo de )?(?:correos?|e?mails?)(?: nuevos?| sin leer)?',
      '(?:me ha llegado|ha llegado) (?:algun |algo al )?(?:correo|mail)',
    ],
    news: ['(?:(?:lee(?:me)?|dame|pon(?:me)?) )?(?:las )?(?:ultimas )?(?:noticias|titulares)(?: de hoy)?', 'que (?:hay de nuevo|ha pasado) (?:en el mundo|hoy)'],
    plexRefresh: [`${UPDATE} (?:(?:la |el )?(?:biblioteca |libreria )?(?:de )?)?plex`],
    jellyfinRefresh: [`${UPDATE} (?:(?:la |el )?(?:biblioteca |libreria )?(?:de )?)?jellyfin`],
    libraryRefresh: [`${UPDATE} (?:(?:la |las |el )?(?:bibliotecas?|pelis|peliculas|series))`],
    plexSearch: [
      `${FIND} (?<query>.+?) en plex`,
      '(?:tenemos|tengo|esta|hay) (?:(?:la|el) )?(?:(?:peli|pelicula|serie) )?(?<query>.+?) en plex',
      '(?:tenemos|tengo) (?:la )?(?:peli|pelicula|serie) (?<query>.+)',
    ],
    plexPlaying: [
      'que (?:se )?(?:esta(?:n)? )?viendo(?: en plex)?',
      '(?:hay )?alguien (?:esta )?(?:viendo|mirando) (?:algo|plex)(?: en plex)?',
      'quien (?:esta )?(?:viendo|usando) (?:plex|la tele)',
    ],
    upcoming: ['(?:(?:que|cuales son los) )?(?:proximos )?estrenos(?: hay)?(?: esta semana)?', 'que (?:sale|se estrena) (?:esta semana|pronto)'],
    queue: ['(?:(?:como (?:va|van)|que hay en) )?(?:(?:la|las) )?(?:cola(?: de descargas)?|descargas)', 'que se esta (?:descargando|bajando)'],
    download: [`${GET} (?:(?:el|la) )?(?:numero )?${NUM}`],
    torrents: [`(?:${FIND}|${GET}) (?:(?:el|un) )?torrent(?: de)? (?<query>.+)`, `${GET} (?:(?:la )?(?:peli|pelicula|serie) )?(?<query>.+)`],
    files: [
      `${FIND} ${ARTICLE}(?:archivo|fichero|documento|foto|fotos) (?:de |del |llamado )?(?<query>.+)`,
      'donde (?:esta|tengo) (?:el |la )?(?:archivo|fichero|documento|foto) (?:de |del )?(?<query>.+)',
    ],
    contact: ['(?:(?:cual es|busca|dame) )?(?:(?:el )?(?:telefono|numero|movil|correo|e?mail)) de (?<name>.+)'],
    call: ['(?:llama(?:r|me)?|llames|telefonea(?:r)?|marca(?:r)?) (?:(?:por telefono )?(?:a |al )?)?(?<name>.+?)(?:,? (?:con|desde|usando|utilizando|por) (?<line>mi (?:movil|telefono)|el (?:movil|telefono) (?:(?:del|conectado al|que esta en el) )?servidor))?'],
    uptime: [
      'que (?:hay|esta|se ha) (?:caido|fallando)', 'que ha (?:caido|fallado)', 'hay algo (?:caido|fallando)',
      '(?:va|esta|funciona) todo(?: bien)?', 'todo (?:va|esta|funciona) bien',
      '(?:como (?:estan|van) )?(?:(?:el )?estado de )?(?:(?:los|mis) )?(?:servicios|monitores)',
    ],
    server: [
      '(?:como (?:esta|va)|estado) (?:(?:del|de) )?(?:el )?(?:servidor|unraid|nas)',
      '(?:cuanto )?(?:espacio|disco) (?:libre )?(?:queda|hay)(?: en el (?:servidor|nas|unraid))?', 'temperatura de los discos',
    ],
    ups: ['(?:como (?:esta|va)|estado|bateria|cuanta bateria (?:queda|tiene)) (?:(?:del|de) )?(?:(?:el|la) )?(?:sai|ups|bateria)'],
    backup: [
      '(?:cuando (?:fue|se hizo) )?(?:la )?(?:ultima|estado de la|estado de las|como va la) copias?(?: de seguridad)?',
      'se (?:ha hecho|hizo) (?:la )?(?:copia|backup)',
    ],
    vaultisse: ['(?:(?:como (?:esta|va)|funciona|estado)(?: (?:de|del))? )?vaultisse(?: funciona)?'],
    vaultisseStats: ['(?:cuantos )?usuarios(?: tiene)? (?:de )?vaultisse', 'estadisticas (?:de )?vaultisse'],
    lightsOn: ['(?:pon(?:me)?|poner) (?:la |las )?(?<name>(?:luz|luces).*)'],
    on: [`${ON} (?:(?:la )?escena )?${ARTICLE}(?<name>.+)`],
    off: [`${OFF} ${ARTICLE}(?<name>.+)`],
    toggle: [`(?:alterna|cambia) ${ARTICLE}(?<name>.+)`],
    temperature: [`(?:que )?temperatura (?:(?:hace|hay|tiene) )?(?:(?:en|de|del) )?${ARTICLE}(?<name>.+)`],
    humidity: [`(?:que )?humedad (?:(?:hace|hay|tiene) )?(?:(?:en|de|del) )?${ARTICLE}(?<name>.+)`],
    state: [`(?:estado (?:de |del )|como (?:esta|va) |cuanto marca |(?:esta|estan) (?:encendid|apagad|abiert|cerrad)[oa]s? )${ARTICLE}(?<name>.+)`],
    quietOn: [`(?:(?:activa|pon|enciende) (?:el )?(?:modo )?no (?:me )?molest(?:ar|es)|(?:modo )?no (?:me )?molest(?:ar|es))(?: (?:durante|por) ${DURATION}| hasta las (?<h>${HOUR})(?:[:.](?<m>\\d\\d))?(?: de la (?:manana|tarde|noche))?)?`],
    quietOff: [`(?:(?:desactiva|quita|apaga|desconecta) (?:el )?(?:modo )?no molestar|ya (?:me )?puedes molestar)`],
    quietStatus: [`(?:esta (?:activado|puesto) (?:el )?(?:modo )?no molestar|(?:estado del )?(?:modo )?no molestar esta (?:activado|puesto))`],
    intercom: [`(?:habla(?:r)? con|(?:abre )?(?:el )?(?:intercomunicador|telefonillo|walkie(?: talkie)?) (?:con )?|llama al altavoz de) (?:(?:la|el) )?(?<room>.+)`],
    announce: [`(?:anuncia|avisa|di)(?: (?:en (?:la |el )?|a )(?<room>.+?))? que (?<message>.+)`],
    songPreview: [`(?:(?:ponme|pon|reproduce|dejame (?:oir|escuchar)|quiero (?:oir|escuchar)) (?:un (?:trozo|poco|fragmento|cacho)|la parte (?:del medio|central))|dejame (?:oirla|escucharla)|quiero (?:oirla|escucharla))(?: de (?:la|esa|esta) cancion)?(?: antes(?: de (?:descargarla|descargar|bajarla))?)?`],
    song: [`(?:(?:${FIND}) (?:y )?)?${GET} (?:(?:la|una|esta) )?cancion (?:de )?(?<query>.+)`, `${FIND} (?:(?:la|una) )?cancion (?:de )?(?<query>.+?) y (?:descargala|bajatela|bajala)`],
    spotifyArtist: [`(?:pon(?:me)?|reproduce) (?:(?:la )?(?:musica|canciones) de |algo de )(?<query>.+) (?:en|de) spotify`],
    spotifyList: [`(?:pon(?:me)?|reproduce) (?:la |mi )?(?:lista|playlist)(?: de)? (?<query>.+) (?:en|de) spotify`],
    spotifyPlay: [`(?:pon(?:me)?|reproduce) (?:(?:la )?cancion (?:de )?)?(?<query>.+) (?:en|de) spotify`],
    spotifyResume: [`(?:pon(?:me)? spotify|(?:sigue|continua|reanuda)(?: (?:con )?(?:la musica|spotify))?)`],
    spotifyPause: [`(?:pausa|para|deten|quita|apaga)(?: la musica)?(?: de| en)? spotify|pausa(?: la (?:musica|cancion))?`],
    spotifyNext: [`(?:(?:pon )?(?:la )?siguiente(?: cancion)?|(?:pasa|salta)(?: (?:de|la|esta))?(?: cancion)?|otra cancion)`],
    spotifyPrevious: [`(?:(?:pon )?(?:la )?cancion anterior|(?:pon )?la anterior)`],
    snooze: [`(?:pospon(?:er)?|posponlo|posponla|aplaza(?:lo|la)?|repite(?:lo)? en)(?: (?:la alarma|el aviso))?(?: ${DURATION})?`, `${DURATION} mas`],
    cancelNamed: [`(?:borra|cancela|quita|para|elimina|apaga)(?: (?:el|la|mi))? (?:temporizador|alarma|aviso|recordatorio) (?:de |del |para |de la |para la |para el )(?<label>.+)`],
    listNamed: [`cuanto (?:le )?(?:queda|falta) (?:para (?:el |la )?|(?:del|al) (?:temporizador|alarma) (?:de |del |para )(?:el |la )?)(?<label>.+)`],
    alarmRepeat: [`${SET}${TIMER} ${REPEAT} ${CLOCK}`, `${SET}${TIMER} ${CLOCK} ${REPEAT}`, `despiertame ${REPEAT} ${CLOCK}`, `despiertame ${CLOCK} ${REPEAT}`],
    remindRepeat: [`${ME} ${REPEAT}(?: ${CLOCK})? (?:que |de )?(?<text>.+)`, `${ME} (?:que |de )?(?<text>.+?) ${REPEAT}(?: ${CLOCK})?`],
    weather: [
      `(?:que|como) (?:tiempo )?(?:hace|hara|va a hacer|esta el tiempo|estara el tiempo)(?: (?<day>${dayWords}))?(?: en (?<place>.+?))?(?: fuera| en la calle)?`,
      `(?:que )?tiempo (?:hace|hara)(?: (?<day>${dayWords}))?(?: en (?<place>.+?))?`,
      `(?:el )?(?:pronostico|tiempo)(?: (?:de|para) )?(?: ?(?<day>${dayWords}))?`,
      `(?:va a )?(?:llovera|llover|llueve|hara frio|hara calor)(?: (?<day>${dayWords}))?`,
      `(?:que )?temperatura hace (?:fuera|en la calle)`,
    ],
    listAdd: [`(?:anade|apunta|pon|mete|agrega|añade)(?:me)? (?<item>.+?) ${IN_LIST}`],
    listShow: [`(?:que (?:hay|tengo) (?:en|apuntado en) (?:la |mi )?|(?:lee(?:me)?|dime|ensename|mira) (?:la |mi )?|(?:la |mi ))(?:lista de (?:la )?compra|lista de (?:las )?tareas|lista)(?: pendientes)?`, 'que (?:tengo|hay) que (?:comprar|hacer)'],
    listRemove: [`(?:quita|borra|elimina|tacha)(?:me)? (?<item>.+?) (?:de|en) (?:la |mi )?(?:lista de la compra|lista de compra|compra|lista de (?:las )?tareas|tareas|lista)`],
    listClear: [`(?:vacia|borra|limpia|elimina) (?:toda )?(?:la |mi )?(?:lista de (?:la )?compra|lista de (?:las )?tareas|lista)`],
    noteAdd: [`(?:apunta|anota|recuerda|toma nota de|toma nota)(?:me)? que (?<text>.+)`, `(?:nueva )?nota:? (?<text>.+)`],
    noteDelete: [`(?:borra|elimina) (?:todas )?(?:mis |las |la )?notas?(?: (?:de|sobre) (?<query>.+))?`],
    noteSearch: [`(?:que (?:he )?(?:apunte|apuntado|anote|anotado)(?: (?:de|sobre) (?<query>.+))?|(?:lee(?:me)? )?(?:mis |las )?notas(?: (?:de|sobre) (?<query2>.+))?)`],
    whereIs: [`donde (?:he dejado|he aparcado|deje|aparque|esta aparcado) (?:el |la |mi |mis |las |los )?(?<query>.+)`],
    calculate: [`(?:cuanto (?:es|son)|calcula(?:me)?) (?<query>(?:el )?\\d.*)`],
    convert: [`(?:cuant[oa]s? )(?<to>.+?) (?:son|hay en) (?<n>\\d+(?:[.,]\\d+)?) (?<from>.+)`, `(?:convierte|pasa) (?<n>\\d+(?:[.,]\\d+)?) (?<from>.+?) (?:a|en) (?<to>.+)`],
    stopMusic: [`(?:para|quita|apaga|deten)(?: (?:la|el))? ${MUSIC}`],
    playRadio: [`(?:pon(?:me)?|reproduce) (?:la )?(?:radio|emisora)(?: (?<name>.+))?`],
    playMusic: [`(?:pon(?:me)?|reproduce) (?:(?:la )?(?:musica|canciones) de |algo de )(?<query>.+)`],
    volumeSet: [`(?:pon )?(?:el )?volumen (?:al|a) (?<n>\\d+)(?: ?%| por ciento)?`],
    volume: [`(?<dir>sube|baja)(?: (?:el )?volumen)`, `(?:habla )?(?<dir>mas alto|mas bajo)`],
    birthdays: [`(?:que |hay )?(?:proximos )?cumpleanos(?: hay| tengo)?(?: (?<week>esta semana))?`, `quien cumple anos(?: (?<week>esta semana))?`],
    birthdayOf: [`cuando (?:es el cumpleanos de|cumple anos) (?<name>.+)`],
  },

  examples: {
    quietOn: 'no me molestes hasta las 8', song: 'descarga la canción Mediterráneo de Serrat', spotifyPlay: 'pon Mediterráneo en Spotify', intercom: 'habla con la cocina', announce: 'anuncia en la cocina que la cena está lista', snooze: 'pospón 5 minutos', alarmRepeat: 'pon una alarma de lunes a viernes a las 7', weather: 'qué tiempo hará mañana', listAdd: 'añade leche a la lista de la compra',
    listShow: 'qué hay en la lista de la compra', noteAdd: 'apunta que el coche está en la planta 2', noteSearch: 'qué apunté sobre el coche', calculate: 'cuánto es el 15 % de 80',
    convert: 'cuántas millas son 10 kilómetros', playRadio: 'pon la radio jazz', playMusic: 'pon música de Serrat', birthdays: 'próximos cumpleaños',
    briefing: 'resumen del día', cancelReminders: 'cancela los avisos', listReminders: 'qué avisos tengo', timer: 'temporizador de 10 minutos',
    alarm: 'pon una alarma mañana a las 7', wake: 'despiértame a las 7 y media', remindIn: 'recuérdame sacar la basura en 2 horas',
    remindAt: 'recuérdame llamar a mamá mañana a las 6 de la tarde', createEvent: 'apunta dentista el viernes a las 10 y media', agenda: 'qué tengo mañana',
    mailCode: 'dime el código de verificación que me ha llegado al correo', mail: 'tengo correo nuevo', news: 'noticias', plexRefresh: 'actualiza Plex', jellyfinRefresh: 'actualiza Jellyfin', plexSearch: 'busca Dune en Plex',
    plexPlaying: 'quién está viendo Plex', upcoming: 'qué se estrena esta semana', queue: 'cómo van las descargas', download: 'descarga el 2',
    torrents: 'descarga Big Buck Bunny', files: 'busca el archivo factura', contact: 'cuál es el teléfono de Ana', call: 'llama a Ana',
    uptime: 'va todo bien', server: 'cómo está el servidor', ups: 'cómo está el SAI', backup: 'cuándo fue la última copia', vaultisse: 'funciona Vaultisse',
    on: 'enciende la luz del salón', off: 'apaga todas las luces', temperature: 'qué temperatura hace en el salón', state: 'está encendida la luz del salón',
  },
  extraExamples: ['qué hora es'],

  repeats: { daily: /todos los dias|cada dia|a diario/, workdays: /laborable|lunes a viernes|entre semana/, weekend: /fin(?:es)? de semana/ },
  up: /sube|alto/,
  talk: {
    help: /^(?:ayuda|que puedes hacer|que sabes hacer|que te puedo (?:pedir|decir)|como funcionas)$/,
    time: /^(?:que hora es|la hora|que hora tenemos)$/,
    date: /^(?:que dia es(?: hoy)?|a que dia estamos|que fecha es(?: hoy)?)$/,
    hello: /^(?:hola|buenas(?: tardes| noches)?|estas ahi|me oyes)$/,
    welcome: /^(?:gracias|muchas gracias|genial|perfecto|muy bien)$/,
    ok: /^(?:adios|hasta luego|nada|da igual|dejalo|olvidalo|para|calla|silencio)$/,
    fine: /^(?:como estas|que tal(?: estas)?)$/,
    whoAmI: /^(?:quien eres|como te llamas)$/,
    repeat: /^(?:repite(?:lo)?|repetir|que has dicho|como|otra vez)$/,
  },
  run: /^(?:ejecuta(?:r)?|lanza(?:r)?|consulta(?:r)?) /,
  pronoun: /^(?:vuelve a )?(?<verb>enciende|encender|prende|apaga|apagar)(?:la|lo|las|los)$/,
  no: /^(?:cancela(?:r)?|no|ninguno)$/,
  answerPrefix: /^(?:(?:el|la|a|al)(?: de)?(?: la| el)? |del |de la )/i,
  chain: { connector: ' y |, ', verbs: 'enciende|apaga|actualiza|refresca', then: '(?:luego|despues) ' },
};
