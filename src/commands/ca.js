// Catalan phrases. Patterns are matched against lowercase text without accents.

const numbers = {
  un: 1, una: 1, dos: 2, dues: 2, tres: 3, quatre: 4, cinc: 5, sis: 6, set: 7, vuit: 8, nou: 9, deu: 10,
  onze: 11, dotze: 12, tretze: 13, catorze: 14, quinze: 15, setze: 16, disset: 17, divuit: 18, dinou: 19, vint: 20,
  'vint-i-un': 21, 'vint-i-dos': 22, 'vint-i-tres': 23, 'vint-i-quatre': 24, 'vint-i-cinc': 25, trenta: 30, quaranta: 40, 'quaranta-cinc': 45, cinquanta: 50, seixanta: 60, noranta: 90,
  primer: 1, primera: 1, segon: 2, segona: 2, tercer: 3, tercera: 3, quart: 4,
};
const WORDS = Object.keys(numbers).sort((a, b) => b.length - a.length).join('|');
const NUM = `(?<n>\\d+|${WORDS})`;
const HOUR = `\\d{1,2}|${WORDS}`;
const DURATION = `${NUM} (?<unit>segons?|minuts?|hores|hora)`;
const weekdays = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
const dayWords = `avui|dema passat|dema|(?:(?:el|aquest) )?(?:${weekdays.join('|')})`;
const DAY = (name = 'day') => `(?<${name}>${dayWords})`;
// "a les set i mitja", "a les 8 menys quart", "a dos quarts de vuit" (7:30).
const CLOCK = `(?:a|per a) (?:(?:les|la) )?(?:(?<q>un|dos|tres) quarts? (?:de |d')(?<qh>${HOUR})|(?<h>${HOUR})(?:[:.h](?<m>\\d\\d))?(?: (?<sign>i|menys) (?<extra>mitja|quart|${WORDS}))?)(?: (?<period>del mati|de la tarda|del vespre|de la nit|am|pm))?`;

const AT = "(?:en|d'aqui a|dintre de|d'aqui)";
const ARTICLE = "(?:(?:el|la|els|les) |l')?";
const ME = "(?:avisa'm|recorda'm|avisar-me|recordar-me|m'avisis|em recordis|em recordes|m'avises)";
const TIMER = '(?:temporitzador|alarma|compte enrere)';
const SET = "(?:(?:posa(?:'m)?|posar(?:-me)?|crea(?:r)?|programa(?:r)?|activa|inicia) )?(?:(?:un|una|el|la) |l')?";
const ON = '(?:encen(?:-me)?|encendre|encengui|encenguis|connecta(?:r)?|activa(?:r)?|obre(?: el llum)?)';
const OFF = "(?:apaga(?:'m)?|apagar|apagui|apaguis|desconnecta(?:r)?|tanca)";
const UPDATE = '(?:actualitza(?:r)?|actualitzis|refresca(?:r)?|escaneja(?:r)?)';
const FIND = "(?:busca(?:r|'m)?|cerca(?:r|'m)?)";
const GET = "(?:descarrega(?:r|'m)?|descarreguis|baixa(?:r|'m)?)";
const DAYNAMES = `(?:${weekdays.join('|')})`;
const REPEAT = `(?<rep>tots els dies|cada dia|de dilluns a divendres|entre setmana|(?:(?:els|cada|tots els) )?(?:dies )?(?:laborables?|feiners?)|(?:(?:els|cada|tots els) )?caps? de setmana|(?:cada|tots els) ${DAYNAMES}(?: i (?:els )?${DAYNAMES})*)`;
const IN_LIST = `(?:a|en) (?:la |la meva )?(?:llista de la compra|llista de compra|compra|llista de (?:les )?tasques(?: pendents)?|tasques|llista)`;
const MUSIC = '(?:musica|radio|emissora|canco)';

export default {
  numbers,
  weekdays,
  session: { login: /^(?:soc (?:l'|el |la |en |na )?|em dic |inicia(?:r)? sessio (?:com a |de )?)(.+)$/, logout: /^(?:tanca(?:r)?|surt de)(?: la)? sessio$/, who: /^qui soc$/ },
  fillers: {
    before: [
      /^(?:ei|escolta|vinga|va(?=,)|d'acord|a veure|bueno|si us plau|sisplau|i|ara)[\s,]+/,
      /^(?:em )?(?:pots|podries|puguis)(?: si us plau)?[\s,]+/,
      /^(?:vull|voldria|necessito|m'agradaria)(?: que)?[\s,]+/,
      /^(?:digue'm|digues-me|explica'm)[\s,]+(?=que|quant|com|qui|quina|l'|el |les |els )/,
    ],
    after: [/[\s,]+(?:si us plau|sisplau|gracies|quan puguis|ara(?: mateix)?|ja|vinga)$/],
  },
  spans: [[/\b(\d+) hores? i mitja\b/gi, (_, n) => `${n * 60 + 30} minuts`], [/\b(\d+) hores? i (\d+) minuts\b/gi, (_, h, m) => `${h * 60 + Number(m)} minuts`], [/\b(?:una )?hora i mitja\b/gi, '90 minuts'], [/\b(?:un )?quart d'hora\b/gi, '15 minuts'], [/\bmitja hora\b/gi, '30 minuts']],
  days: { today: /^avui$/, tomorrow: /^dema$/, afterTomorrow: /^dema passat$/, week: 'aquesta setmana|la setmana' },
  clock(g, number) {
    const period = /tarda|vespre|nit|pm/.test(g.period ?? '') ? 'pm' : g.period ? 'am' : null;
    const night = /nit/.test(g.period ?? '');
    if (g.q) return { hour: (number(g.qh) + 23) % 24, minute: number(g.q) * 15, period, night };
    let minute = g.m ? Number(g.m) : 0;
    if (g.extra) {
      const amount = g.extra === 'mitja' ? 30 : g.extra === 'quart' ? 15 : number(g.extra);
      minute = g.sign === 'menys' ? -amount : amount;
    }
    return { hour: number(g.h), minute, period, night };
  },

  intents: {
    briefing: ["(?:dona'm |fes-me )?(?:el )?resum(?: del dia| d'avui)?", 'bon dia', 'que hi ha per avui', 'com (?:es presenta|ve) el dia'],
    cancelReminders: ["(?:esborra|esborrar|cancel.la|cancel.lar|treu|treure|para|parar|elimina|eliminar|apaga|apagar)(?: tots| totes)?(?: (?:el|la|els|les|el meu|els meus|les meves)| l')? ?(?:avis(?:os)?|temporitzador(?:s)?|alarm(?:a|es)|recordatoris?)"],
    listReminders: [
      '(?:(?:quins|quines|quants|quantes) )?(?:(?:son )?(?:els meus|les meves|els|les) )?(?:avisos|temporitzadors|alarmes|recordatoris)(?: (?:tinc|hi ha|queden|estan)(?: posat[s]?| posades| pendents| actius| actives)?)?',
      'quant (?:li )?(?:queda|falta)(?: (?:del|al|per al|de l\'|a l\')(?: )?(?:temporitzador|alarma))?',
    ],
    timer: [`${SET}${TIMER} (?:de |per d'aqui a )?${DURATION}(?: (?:per a|per|de) ${ARTICLE}(?<label>.+))?`, `(?:(?:posa|compta) )?${DURATION}(?: de ${TIMER})?`],
    alarm: [`${SET}${TIMER} (?:(?:per|de) )?(?:${DAY()} )?${CLOCK}(?: ${DAY('day2')})?`],
    wake: [`desperta'm(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    remindIn: [`${ME} ${AT} ${DURATION}(?: (?:(?:que |de |d'))?(?<text>.+))?`, `${ME} (?:que |de |d')?(?<text>.+?) ${AT} ${DURATION}`],
    remindAt: [`${ME}(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})? (?:que |de |d')?(?<text>.+)`, `${ME} (?:que |de |d')?(?<text>.+?)(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    createEvent: [`(?:apunta(?:'m)?|anota(?:'m)?|agenda(?:'m)?|afegeix|crea(?: un)? (?:esdeveniment|cita)|posa (?:al calendari|a l'agenda)) (?<title>.+?)(?: per)?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    agenda: [`(?:que (?:tinc|tenim|hi ha)(?: (?:a l'agenda|al calendari|apuntat|previst))?|(?:la meva |la )?agenda|l'agenda|(?:els meus |els )?esdeveniments|(?:les meves |les )?cites|tinc alguna cosa)(?: (?:per|per a|de))?(?: (?<day>${dayWords}|aquesta setmana|la setmana))?`],
    mailCode: [`(?:(?:digue'm|digues-me|llegeix(?:-me)?|dona'm|quin es) )?(?:el )?codi(?: de (?:verificacio|seguretat|acces|confirmacio))?(?: que)?(?: m')?(?: ?(?:acaba d'arribar|ha arribat|han enviat|arribat))?(?: (?:al|per|en el) (?:meu )?(?:correu|mail|e-?mail)(?: electronic)?)?`],
    mail: [
      "(?:(?:llegeix(?:-me)?|llegir|mira|revisa|comprova) )?(?:(?:el|els|els meus|el meu) )?(?:correus?|e?-?mails?)(?: sense llegir| nous)?",
      '(?:tinc |hi ha )?(?:algun |algun nou )?(?:correus?|e?mails?)(?: nous?| sense llegir)?',
      "(?:m'ha arribat|ha arribat) (?:algun |res al )?(?:correu|mail)",
    ],
    news: ["(?:(?:llegeix(?:-me)?|dona'm|posa(?:'m)?) )?(?:les )?(?:ultimes )?(?:noticies|titulars)(?: d'avui)?", 'que (?:hi ha de nou|ha passat) (?:al mon|avui)'],
    plexRefresh: [`${UPDATE} (?:(?:la |el )?(?:biblioteca )?(?:de )?)?plex`],
    jellyfinRefresh: [`${UPDATE} (?:(?:la |el )?(?:biblioteca )?(?:de )?)?jellyfin`],
    libraryRefresh: [`${UPDATE} (?:(?:la |les |el )?(?:biblioteca|biblioteques|pel.licules|pelis|series))`],
    plexSearch: [
      `${FIND} (?<query>.+?) (?:al|a) plex`,
      '(?:tenim|tinc|esta|hi ha) (?:(?:la|el) )?(?:(?:peli|pel.licula|serie) )?(?<query>.+?) (?:al|a) plex',
      '(?:tenim|tinc) (?:la )?(?:peli|pel.licula|serie) (?<query>.+)',
    ],
    plexPlaying: [
      "que (?:s')?(?:esta mirant|mira)(?: al plex| a plex)?", "que estan mirant(?: al plex| a plex)?",
      '(?:hi ha )?algu (?:esta )?mirant (?:alguna cosa|plex|el plex)',
      'qui (?:esta )?(?:mirant|fent servir) (?:el )?(?:plex|la tele)',
    ],
    upcoming: ['(?:(?:quines|quins) )?(?:(?:son les )?properes )?estrenes(?: hi ha)?(?: aquesta setmana)?', "que (?:surt|s'estrena) (?:aquesta setmana|aviat)"],
    queue: ['(?:(?:com (?:va|van)|que hi ha a) )?(?:(?:la|les) )?(?:cua(?: de descarregues)?|descarregues)', "que s'esta (?:descarregant|baixant)"],
    download: [`${GET} (?:(?:el|la) )?(?:numero )?${NUM}`],
    torrents: [`(?:${FIND}|${GET}) (?:(?:el|un) )?torrent(?: de)? (?<query>.+)`, `${GET} (?:(?:la )?(?:peli|pel.licula|serie) )?(?<query>.+)`],
    files: [
      `${FIND} ${ARTICLE}(?:arxiu|fitxer|document|foto|fotos) (?:de |d'|del |anomenat )?(?<query>.+)`,
      "on (?:es|esta|tinc) (?:el |la |l')?(?:arxiu|fitxer|document|foto) (?:de |d'|del )?(?<query>.+)",
    ],
    contact: ["(?:(?:quin es|busca|dona'm) )?(?:(?:el |l')?(?:telefon|numero|mobil|correu|e?mail)) (?:de |d')(?<name>.+)"],
    call: ["(?:truca(?:r)?|telefona(?:r)?|marca(?:r)?|truqui|truquis) (?:(?:per telefon )?(?:a la |a l'|a en |a na |al |a )?)?(?<name>.+?)(?:,? (?:amb|des de|fent servir|usant|per) (?<line>el meu (?:mobil|telefon)|el (?:mobil|telefon) (?:(?:del|connectat al|que hi ha al) )?servidor))?"],
    uptime: [
      "que (?:hi ha )?(?:caigut|fallant)", "que (?:ha caigut|ha fallat|esta caigut|esta fallant)", 'hi ha (?:alguna cosa|res) (?:caigut|caiguda|fallant)',
      '(?:va|esta|funciona) tot(?: be)?', 'tot (?:va|esta|funciona) be',
      "(?:com (?:estan|van) )?(?:(?:l')?estat (?:de |dels ))?(?:(?:els|els meus) )?(?:serveis|monitors)",
    ],
    server: [
      "(?:com (?:esta|va)|estat) (?:(?:del|de) )?(?:el |l')?(?:servidor|unraid|nas)",
      "(?:quant )?(?:espai|disc) (?:lliure )?(?:queda|hi ha)(?: al (?:servidor|nas|unraid))?", 'temperatura dels discos',
    ],
    ups: ['(?:com (?:esta|va)|estat|bateria|quanta bateria (?:queda|te)) (?:(?:del|de) )?(?:(?:el|la) )?(?:sai|ups|bateria)'],
    backup: [
      "(?:quan (?:va ser|es va fer) )?(?:l'|la )?(?:ultima|estat de la|estat de les|com va la) (?:copia|copies)(?: de seguretat)?",
      "s'ha fet (?:la )?(?:copia|backup)",
    ],
    vaultisse: ['(?:(?:com (?:esta|va)|funciona|estat)(?: (?:de|del))? )?vaultisse(?: funciona)?'],
    vaultisseStats: ['(?:quants )?usuaris(?: te)? (?:de )?vaultisse', "estadistiques (?:de )?vaultisse"],
    lightsOn: ["(?:posa(?:'m)?|posar) (?:el |els |la |les )?(?<name>(?:llum|llums).*)"],
    on: [`${ON} (?:(?:l')?escena )?${ARTICLE}(?<name>.+)`],
    off: [`${OFF} ${ARTICLE}(?<name>.+)`],
    toggle: [`(?:alterna|commuta|canvia) ${ARTICLE}(?<name>.+)`],
    temperature: [`(?:quina )?temperatura (?:(?:fa|hi ha|te) )?(?:(?:a l'|al |a la |a |de l'|del |de ))?(?<name>.+)`],
    humidity: [`(?:quina )?humitat (?:(?:fa|hi ha|te) )?(?:(?:a l'|al |a la |a |de l'|del |de ))?(?<name>.+)`],
    state: [`(?:estat (?:de l'|de |del )|com (?:esta|va) |quant marca |(?:esta|estan) (?:ences|encesa|encesos|enceses|apagat|apagada|apagats|apagades|obert|oberta|tancat|tancada) )${ARTICLE}(?<name>.+)`],
    quietOn: [`(?:(?:activa|posa|encen) (?:el )?(?:mode )?no (?:molestar|em molestis)|(?:mode )?no (?:molestar|em molestis))(?: (?:durant|per) ${DURATION}| fins (?:a )?les (?<h>${HOUR})(?:[:.](?<m>\\d\\d))?(?: (?:del mati|de la tarda|de la nit))?)?`],
    quietOff: [`(?:(?:desactiva|treu|apaga|desconnecta) (?:el )?(?:mode )?no molestar|ja (?:em )?pots molestar)`],
    quietStatus: [`(?:esta (?:activat|posat) (?:el )?(?:mode )?no molestar)`],
    intercom: [`(?:parla(?:r)? amb|(?:obre )?(?:l')?(?:intercomunicador|walkie(?: talkie)?) (?:amb )?|truca a l'altaveu (?:de |d'))(?: )?(?:(?:la|el) |l')?(?<room>.+)`],
    announce: [`(?:anuncia|avisa|digues)(?: (?:(?:a|al|a la) (?:la |el |l')?)(?<room>.+?))? que (?<message>.+)`],
    songPreview: [`(?:(?:posa'm|posa|reprodueix|deixa'm (?:sentir|escoltar)|vull (?:sentir|escoltar)) (?:un (?:tros|fragment|troc)|la part (?:del mig|central))|deixa'm (?:sentir-la|escoltar-la)|vull (?:sentir-la|escoltar-la))(?: de (?:la|aquesta) canco)?(?: abans(?: de (?:descarregar-la|descarregar|baixar-la))?)?`],
    song: [`(?:(?:${FIND}) (?:i )?)?${GET} (?:(?:la|una|aquesta) )?canco (?:de )?(?<query>.+)`, `${FIND} (?:(?:la|una) )?canco (?:de )?(?<query>.+?) i (?:descarrega-la|baixa-la)`],
    spotifyArtist: [`(?:posa(?:'m)?|reprodueix) (?:(?:la )?(?:musica|cancons) (?:de |d')|alguna cosa (?:de |d'))(?<query>.+) (?:a|al|de) spotify`],
    spotifyList: [`(?:posa(?:'m)?|reprodueix) (?:la |la meva )?(?:llista|playlist)(?: de)? (?<query>.+) (?:a|al|de) spotify`],
    spotifyPlay: [`(?:posa(?:'m)?|reprodueix) (?:(?:la )?canco (?:de )?)?(?<query>.+) (?:a|al|de) spotify`],
    spotifyResume: [`(?:posa(?:'m)? spotify|(?:segueix|continua|repren)(?: (?:amb )?(?:la musica|spotify))?)`],
    spotifyPause: [`(?:pausa|para|atura|treu|apaga)(?: la musica)?(?: de| a)? spotify|pausa(?: la (?:musica|canco))?`],
    spotifyNext: [`(?:(?:posa )?(?:la )?seguent(?: canco)?|(?:passa|salta)(?: (?:de|la|aquesta))?(?: canco)?|una altra canco)`],
    spotifyPrevious: [`(?:(?:posa )?(?:la )?canco anterior|(?:posa )?l'anterior)`],
    snooze: [`(?:posposa(?:r|-ho|-la)?|ajorna(?:r|-ho|-la)?|repeteix(?:-ho)? d'aqui a)(?: (?:l'alarma|l'avis))?(?: ${DURATION})?`, `${DURATION} mes`],
    cancelNamed: [`(?:esborra|cancel.la|treu|para|elimina|apaga)(?: (?:el |la |l'))?(?: el meu)?(?:temporitzador|alarma|avis|recordatori) (?:de |del |per |per a |de la |per la |per al |de l')(?<label>.+)`],
    listNamed: [`quant (?:li )?(?:queda|falta) (?:per (?:a )?(?:el |la |l')?|(?:del|al) (?:temporitzador|alarma) (?:de |del |per )(?:el |la )?)(?<label>.+)`],
    alarmRepeat: [`${SET}${TIMER} ${REPEAT} ${CLOCK}`, `${SET}${TIMER} ${CLOCK} ${REPEAT}`, `desperta'm ${REPEAT} ${CLOCK}`, `desperta'm ${CLOCK} ${REPEAT}`],
    remindRepeat: [`${ME} ${REPEAT}(?: ${CLOCK})? (?:que |de |d')?(?<text>.+)`, `${ME} (?:que |de |d')?(?<text>.+?) ${REPEAT}(?: ${CLOCK})?`],
    weather: [
      `(?:quin temps|com) (?:fa|fara|fara el temps)(?: (?<day>${dayWords}))?(?: (?:a) (?<place>.+?))?(?: a fora| al carrer)?`,
      `(?:el )?(?:pronostic|temps)(?: (?:de|per) )?(?: ?(?<day>${dayWords}))?`,
      `(?:(?<day2>${dayWords}) )?(?:plou|plourà|plourra|ploura|fara fred|fara calor)(?: (?<day>${dayWords}))?`,
      `(?:quina )?temperatura fa (?:a )?(?:fora|al carrer)`,
    ],
    listAdd: [`(?:afegeix|apunta|posa|fica)(?:'m)? (?<item>.+?) ${IN_LIST}`],
    listShow: [`(?:que (?:hi ha|tinc) (?:a|apuntat a) (?:la |la meva )?|(?:llegeix(?:-me)?|digue'm|ensenya'm|mira) (?:la |la meva )?|(?:la |la meva ))(?:llista de (?:la )?compra|llista de (?:les )?tasques|llista)(?: pendents)?`, `que (?:he de|cal|haig de) (?:comprar|fer)`],
    listRemove: [`(?:treu|esborra|elimina|ratlla)(?:'m)? (?<item>.+?) de (?:la |la meva )?(?:llista de la compra|llista de compra|compra|llista de (?:les )?tasques|tasques|llista)`],
    listClear: [`(?:buida|esborra|neteja|elimina) (?:tota )?(?:la |la meva )?(?:llista de (?:la )?compra|llista de (?:les )?tasques|llista)`],
    noteAdd: [`(?:apunta|anota|recorda|pren nota)(?:'m)? que (?<text>.+)`, `(?:nova )?nota:? (?<text>.+)`],
    noteDelete: [`(?:esborra|elimina) (?:totes )?(?:les meves |les |la )?(?:notes|nota)(?: (?:de|sobre) (?<query>.+))?`],
    noteSearch: [`(?:que (?:he |vaig )?(?:apuntat|apuntar|anotat)(?: (?:de|sobre) (?<query>.+))?|(?:llegeix(?:-me)? )?(?:les meves |les )?notes(?: (?:de|sobre) (?<query2>.+))?)`],
    whereIs: [`on (?:he deixat|he aparcat|vaig deixar|vaig aparcar|tinc aparcat) (?:el |la |les |els |l')?(?<query>.+)`],
    calculate: [`(?:quant (?:es|son|fa|fan)|calcula(?:'m)?) (?<query>(?:el )?\\d.*)`],
    convert: [`(?:quants|quantes|quant) (?<to>.+?) (?:son|hi ha en) (?<n>\\d+(?:[.,]\\d+)?) (?<from>.+)`, `(?:converteix|passa) (?<n>\\d+(?:[.,]\\d+)?) (?<from>.+?) (?:a|en) (?<to>.+)`],
    stopMusic: [`(?:para|treu|apaga|atura)(?: (?:la |el |l'))?${MUSIC}`],
    playRadio: [`(?:posa(?:'m)?|reprodueix) (?:la )?(?:radio|emissora)(?: (?<name>.+))?`],
    playMusic: [`(?:posa(?:'m)?|reprodueix) (?:(?:la )?(?:musica|cancons) (?:de |d')|alguna cosa (?:de |d'))(?<query>.+)`],
    volumeSet: [`(?:posa )?(?:el )?volum (?:al|a) (?<n>\\d+)(?: ?%| per cent)?`],
    volume: [`(?<dir>puja|apuja|abaixa|baixa)(?: (?:el )?volum)`, `(?:parla )?(?<dir>mes fort|mes fluix)`],
    birthdays: [`(?:quins |hi ha )?(?:propers )?aniversaris(?: hi ha| tinc)?(?: (?<week>aquesta setmana))?`, `qui fa anys(?: (?<week>aquesta setmana))?`],
    birthdayOf: [`quan (?:es l'aniversari (?:de |d')|fa anys )(?<name>.+)`],
  },

  examples: {
    quietOn: 'no em molestis fins a les 8', song: 'descarrega la cançó Mediterráneo de Serrat', spotifyPlay: 'posa Mediterráneo a Spotify', intercom: 'parla amb la cuina', announce: 'anuncia a la cuina que el sopar és a punt', snooze: 'posposa 5 minuts', alarmRepeat: 'posa una alarma de dilluns a divendres a les 7', weather: 'quin temps farà demà', listAdd: 'afegeix llet a la llista de la compra',
    listShow: 'què hi ha a la llista de la compra', noteAdd: 'apunta que el cotxe és a la planta 2', noteSearch: 'què he apuntat sobre el cotxe', calculate: 'quant és el 15 % de 80',
    convert: 'quantes milles són 10 quilòmetres', playRadio: 'posa la ràdio jazz', playMusic: 'posa música de Serrat', birthdays: 'propers aniversaris',
    briefing: 'resum del dia', cancelReminders: 'cancel·la els avisos', listReminders: 'quins avisos tinc', timer: 'temporitzador de 10 minuts',
    alarm: 'posa una alarma demà a les 7', wake: "desperta'm a dos quarts de vuit", remindIn: "recorda'm treure les escombraries d'aquí a 2 hores",
    remindAt: "recorda'm trucar a la mare demà a les 6 de la tarda", createEvent: 'apunta dentista divendres a les 10 i mitja', agenda: 'què tinc demà',
    mailCode: "digue'm el codi de verificació que m'ha arribat al correu", mail: 'tinc correu nou', news: 'notícies', plexRefresh: 'actualitza Plex', jellyfinRefresh: 'actualitza Jellyfin', plexSearch: 'busca Dune al Plex',
    plexPlaying: 'qui està mirant Plex', upcoming: "què s'estrena aquesta setmana", queue: 'com van les descàrregues', download: 'descarrega el 2',
    torrents: 'descarrega Big Buck Bunny', files: "busca l'arxiu factura", contact: "quin és el telèfon de l'Anna", call: 'truca a la mare',
    uptime: 'va tot bé', server: 'com està el servidor', ups: 'com està el SAI', backup: "quan va ser l'última còpia", vaultisse: 'funciona Vaultisse',
    on: 'encén el llum del menjador', off: 'apaga tots els llums', temperature: 'quina temperatura fa al menjador', state: 'està encès el llum del menjador',
  },
  extraExamples: ['quina hora és'],

  repeats: { daily: /tots els dies|cada dia/, workdays: /laborable|feiner|dilluns a divendres|entre setmana/, weekend: /caps? de setmana/ },
  up: /puja|fort/,
  talk: {
    help: /^(?:ajuda|que pots fer|que saps fer|que et puc (?:demanar|dir)|com funciones)$/,
    time: /^(?:quina hora es|l'hora|quina hora tenim)$/,
    date: /^(?:quin dia es(?: avui)?|a quin dia som|quina data es(?: avui)?)$/,
    hello: /^(?:bones|bona tarda|bona nit|hi ets|em sents)$/,
    welcome: /^(?:gracies|moltes gracies|merci|genial|perfecte|molt be)$/,
    ok: /^(?:adeu|fins despres|res|es igual|deixa-ho|oblida-ho|prou|calla|silenci)$/,
    fine: /^(?:com estas|que tal(?: estas)?)$/,
    whoAmI: /^(?:qui ets|com et dius)$/,
    repeat: /^(?:repeteix(?:-ho)?|repetir|que has dit|com|una altra vegada)$/,
  },
  run: /^(?:executa(?:r)?|llanca(?:r)?|consulta(?:r)?) /,
  pronoun: /^(?:torna a )?(?<verb>encen|encendre|apaga|apagar)(?:-la|-lo|-les|-los|'l|'ls|-ho)$/,
  no: /^(?:cancel.la|cancel.lar|no|cap)$/,
  answerPrefix: /^(?:(?:el|la|a|al)(?: de)?(?: la| el| l')? ?|del |de l'|de la )/i,
  chain: { connector: ' i |, ', verbs: 'encen|apaga|actualitza|refresca', then: '(?:despres|llavors) ' },
};
