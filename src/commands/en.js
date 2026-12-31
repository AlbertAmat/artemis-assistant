// English phrases. Patterns are matched against lowercase text.

const numbers = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  'twenty one': 21, 'twenty two': 22, 'twenty three': 23, 'twenty four': 24, 'twenty five': 25, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
};
const WORDS = Object.keys(numbers).sort((a, b) => b.length - a.length).join('|');
const NUM = `(?<n>\\d+|${WORDS})`;
const HOUR = `\\d{1,2}|${WORDS}`;
const DURATION = `${NUM}[ -](?<unit>seconds?|minutes?|mins?|hours?)`;
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayWords = `today|the day after tomorrow|tomorrow|(?:(?:on|this) )?(?:${weekdays.join('|')})`;
const DAY = (name = 'day') => `(?<${name}>${dayWords})`;
// "at 7", "at half past seven", "for 6:45 pm", "at quarter to eight in the evening".
const CLOCK = `(?:at|for) (?:(?:a )?(?<extra>half|quarter|${WORDS}) (?<sign>past|to) )?(?<h>${HOUR})(?:[:.](?<m>\\d\\d))?(?: o'clock)?(?: (?<period>a\\.?m\\.?|p\\.?m\\.?|in the morning|in the afternoon|in the evening|at night|tonight))?`;

const AT = '(?:in)';
const ARTICLE = '(?:(?:the|my) )?';
const ME = '(?:remind me)';
const TIMER = '(?:timer|alarm|countdown)';
const SET = '(?:(?:set|start|create|put|add)(?: me)? )?(?:(?:a|an|the) )?';
const ON = '(?:turn on|switch on|power on|activate)';
const OFF = '(?:turn off|switch off|power off|deactivate)';
const UPDATE = '(?:refresh|update|scan|rescan)';
const FIND = '(?:search(?: for)?|find|look for)';
const GET = '(?:download)';

export default {
  numbers,
  weekdays,
  fillers: {
    before: [
      /^(?:well|so|please|and|now)[\s,]+/,
      /^(?:can|could|would|will) you(?: please)?[\s,]+/,
      /^(?:i want|i need|i would like|i'd like)(?: you)?(?: to)?[\s,]+/,
      /^(?:tell me)[\s,]+(?=what|how|who|the )/,
    ],
    after: [/[\s,]+(?:please|thanks|thank you|when you can|(?:right )?now)$/],
  },
  spans: [[/\ban hour and a half\b/gi, '90 minutes'], [/\b(?:a )?quarter of an hour\b/gi, '15 minutes'], [/\bhalf an hour\b/gi, '30 minutes']],
  days: { today: /^today$/, tomorrow: /^tomorrow$/, afterTomorrow: /^the day after tomorrow$/, week: 'this week|the week' },
  clock(g, number) {
    let minute = g.m ? Number(g.m) : 0;
    if (g.extra) {
      const amount = g.extra === 'half' ? 30 : g.extra === 'quarter' ? 15 : number(g.extra);
      minute = g.sign === 'to' ? -amount : amount;
    }
    const period = /^p|afternoon|evening|night/.test(g.period ?? '') ? 'pm' : g.period ? 'am' : null;
    return { hour: number(g.h), minute, period, night: /night/.test(g.period ?? '') };
  },

  intents: {
    briefing: ['(?:give me )?(?:my |the )?(?:daily )?briefing', 'good morning', "what(?:'s| is) (?:on )?(?:for )?today", "how(?:'s| is) my day looking"],
    cancelReminders: ['(?:delete|cancel|remove|stop|clear|turn off)(?: all)?(?: (?:the|my))? (?:reminders?|timers?|alarms?)'],
    listReminders: [
      '(?:what |which |how many )?(?:(?:are )?(?:my|the) )?(?:reminders|timers|alarms)(?: (?:do i have|are there|are set|are pending|are active))?',
      'how (?:much time|long) is left(?: on (?:the|my) (?:timer|alarm))?',
    ],
    timer: [`${SET}${TIMER} (?:for |of |in )?${DURATION}`, `(?:(?:set|count) )?${DURATION}(?: ${TIMER})?`, `${SET}${DURATION} ${TIMER}`],
    alarm: [`${SET}${TIMER} (?:${DAY()} )?${CLOCK}(?: ${DAY('day2')})?`],
    wake: [`wake me(?: up)?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    remindIn: [`${ME} ${AT} ${DURATION}(?: (?:to|that|about) (?<text>.+))?`, `${ME} (?:to |that |about )?(?<text>.+?) ${AT} ${DURATION}`],
    remindAt: [`${ME}(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})? (?:to |that |about )?(?<text>.+)`, `${ME} (?:to |that |about )?(?<text>.+?)(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    createEvent: [`(?:add|create|put|schedule|note)(?: (?:an? )?(?:event|appointment))? (?<title>.+?)(?: (?:to|in|on) (?:the|my) (?:calendar|agenda))?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    agenda: [`(?:what (?:do i have|do we have|have i got)(?: (?:on|in) (?:the|my) (?:calendar|agenda)| planned)?|what's on|(?:my |the )?(?:agenda|calendar|schedule)|(?:my )?(?:events|appointments)|do i have anything)(?: (?:for|on))?(?: (?<day>${dayWords}|this week|the week))?`],
    mail: [
      '(?:(?:read(?: me)?|check|show) )?(?:(?:the|my) )?(?:unread |new )?(?:e-?mails?|mail|inbox)',
      '(?:do i have |is there )?(?:any )?(?:new |unread )?(?:e-?mails?|mail)',
    ],
    news: ["(?:(?:read(?: me)?|give me) )?(?:(?:the|today's) )?(?:latest )?(?:news|headlines)", "what(?:'s| is) new in the world"],
    plexRefresh: [`${UPDATE} (?:(?:the )?plex(?: library)?)`],
    jellyfinRefresh: [`${UPDATE} (?:(?:the )?jellyfin(?: library)?)`],
    libraryRefresh: [`${UPDATE} (?:(?:the |my )?(?:library|libraries|movies|shows))`],
    plexSearch: [
      `${FIND} (?<query>.+?) (?:in|on) plex`,
      '(?:do we have|do i have|is there) (?:the (?:movie|film|show|series) )?(?<query>.+?) (?:in|on) plex',
      '(?:do we have|do i have) the (?:movie|film|show|series) (?<query>.+)',
    ],
    plexPlaying: [
      "what(?:'s| is) (?:playing|being watched)(?: (?:on|in) plex)?", 'who(?: is|\'s) (?:watching|using) (?:plex|the tv)(?: right)?',
      'is (?:anyone|somebody|anybody) watching (?:anything|something|plex)',
    ],
    upcoming: ["(?:what(?:'s| is) )?(?:coming (?:out|up)|upcoming)(?: (?:releases|episodes|movies))?(?: this week)?", 'new releases(?: this week)?'],
    queue: ["(?:(?:how (?:are|is)|what(?:'s| is) in) )?(?:(?:the|my) )?(?:download )?(?:queue|downloads)(?: going| doing)?", "what(?:'s| is) downloading"],
    download: [`${GET} (?:(?:the )?(?:number )?)?${NUM}(?: one)?`],
    torrents: [`(?:${FIND}|${GET}) (?:(?:the|a) )?torrent(?: (?:for|of))? (?<query>.+)`, `${GET} (?:(?:the )?(?:movie|film|show|series) )?(?<query>.+)`],
    files: [
      `${FIND} ${ARTICLE}(?:file|document|photo|photos|picture) (?:called |named |of )?(?<query>.+)`,
      'where (?:is|did i put) (?:the |my )?(?:file|document|photo|picture) (?:of )?(?<query>.+)',
    ],
    contact: [
      "(?:(?:what(?:'s| is)|find|give me) )?(?:the )?(?:phone number|number|phone|email) (?:of|for) (?<name>.+)",
      "(?:what(?:'s| is)) (?<name>.+?)'s (?:phone number|number|phone|email)",
    ],
    call: ['(?:call|phone|ring|dial) (?<name>.+?)(?:,? (?:with|using|from|on) (?<line>my (?:phone|mobile)|the (?:server(?:\'s)? (?:phone|mobile)|phone (?:on|connected to) the server)))?'],
    uptime: [
      "what(?:'s| is) (?:down|failing)", 'is (?:anything|something) (?:down|failing|broken)',
      'is everything (?:ok|okay|fine|up|working|running)', 'everything (?:ok|okay|working)',
      '(?:how are )?(?:(?:the )?status of )?(?:(?:the|my) )?(?:services|monitors)(?: status)?',
    ],
    server: [
      "(?:how(?:'s| is)|status of) (?:the |my )?(?:server|unraid|nas)(?: doing)?", '(?:server|unraid|nas) status',
      'how much (?:free )?(?:space|disk)(?: is)?(?: left| free)?(?: on the (?:server|nas))?', 'disk temperatures?',
    ],
    ups: ["(?:how(?:'s| is)|status of) (?:the )?(?:ups|battery)(?: doing)?", 'ups status', 'how much battery (?:is left|does the ups have)'],
    backup: [
      '(?:when was )?(?:the )?last backup', '(?:last )?backup status', 'did (?:the )?backup (?:run|finish|work)',
    ],
    vaultisse: ['(?:is )?vaultisse (?:working|up|running|ok)', '(?:status of )?vaultisse(?: status)?'],
    vaultisseStats: ['how many users (?:does )?vaultisse(?: have)?', 'vaultisse (?:users|stats|statistics)'],
    lightsOn: ['(?:put on|turn the) (?<name>(?:.+ )?lights?)(?: on)?'],
    on: [`${ON} (?:(?:the )?scene )?${ARTICLE}(?<name>.+)`, `(?:turn|switch) ${ARTICLE}(?<name>.+) on`],
    off: [`${OFF} ${ARTICLE}(?<name>.+)`, `(?:turn|switch) ${ARTICLE}(?<name>.+) off`],
    toggle: [`toggle ${ARTICLE}(?<name>.+)`],
    temperature: [`(?:(?:what(?:'s| is) )?(?:the )?temperature|how (?:hot|cold|warm) is it) (?:(?:in|of|at) )?${ARTICLE}(?<name>.+)`],
    humidity: [`(?:what(?:'s| is) )?(?:the )?humidity (?:(?:in|of|at) )?${ARTICLE}(?<name>.+)`],
    state: [`(?:(?:status|state) of |how is |what does )${ARTICLE}(?<name>.+?)(?: read)?`, `is ${ARTICLE}(?<name>.+?) (?:on|off|open|closed)`],
  },

  examples: {
    briefing: 'daily briefing', cancelReminders: 'cancel my reminders', listReminders: 'what reminders do I have', timer: 'set a timer for 10 minutes',
    alarm: 'set an alarm tomorrow at 7', wake: 'wake me up at half past seven', remindIn: 'remind me to take out the rubbish in 2 hours',
    remindAt: 'remind me to call mum tomorrow at 6 pm', createEvent: 'add dentist on friday at half past ten', agenda: 'what do I have tomorrow',
    mail: 'do I have new mail', news: 'news', plexRefresh: 'refresh Plex', jellyfinRefresh: 'refresh Jellyfin', plexSearch: 'find Dune in Plex',
    plexPlaying: 'who is watching Plex', upcoming: 'what is coming out this week', queue: 'how are the downloads going', download: 'download number 2',
    torrents: 'download Big Buck Bunny', files: 'find the file invoice', contact: "what is Ana's phone number", call: 'call Ana',
    uptime: 'is everything ok', server: 'how is the server', ups: 'how is the UPS', backup: 'when was the last backup', vaultisse: 'is Vaultisse working',
    on: 'turn on the living room light', off: 'turn off all the lights', temperature: 'what is the temperature in the living room', state: 'is the living room light on',
  },
  extraExamples: ['what time is it'],

  talk: {
    help: /^(?:help|what can you do|what can i (?:ask|say)|how do you work)$/,
    time: /^(?:what time is it|what is the time|what's the time)$/,
    date: /^(?:what day is it(?: today)?|what(?:'s| is) (?:the date|today's date))$/,
    hello: /^(?:hello|hi|are you there|can you hear me)$/,
    welcome: /^(?:thanks|thank you|great|perfect|very good)$/,
    ok: /^(?:bye|goodbye|good night|nothing|never mind|forget it|stop|be quiet)$/,
    fine: /^(?:how are you)$/,
    whoAmI: /^(?:who are you|what is your name|what's your name)$/,
    repeat: /^(?:repeat(?: that)?|say that again|what did you say|again|pardon)$/,
  },
  run: /^(?:run|execute|check) /,
  pronoun: /^(?:turn|switch) (?:(?:it|them) (?<verb>on|off)|(?<verb2>on|off) (?:it|them))(?: again)?$/,
  no: /^(?:cancel|no|neither|none)$/,
  answerPrefix: /^(?:the )?(?:one )?(?:(?:in|on) the )?/i,
  chain: { connector: ' and |, ', verbs: 'turn on|turn off|switch on|switch off|refresh|update', then: '(?:then) ' },
};
