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
const DAYNAMES = `(?:${weekdays.join('|')})s?`;
const REPEAT = `(?<rep>every day|daily|(?:every|on) weekdays?|(?:every|on) weekends?|from monday to friday|(?:every|on) ${DAYNAMES}(?: and ${DAYNAMES})*)`;
const IN_LIST = `(?:to|on|in) (?:the |my )?(?:shopping list|grocery list|to[- ]?do list|list)`;
const MUSIC = '(?:music|radio|song)';

export default {
  numbers,
  weekdays,
  session: { login: /^(?:i am|i'm|log ?in as|sign in as|switch to) (.+)$/, logout: /^(?:log ?out|sign out|log off|close (?:the )?session)$/, who: /^who am i$/ },
  fillers: {
    before: [
      /^(?:well|so|please|and|now)[\s,]+/,
      /^(?:can|could|would|will) you(?: please)?[\s,]+/,
      /^(?:i want|i need|i would like|i'd like)(?: you)?(?: to)?[\s,]+/,
      /^(?:tell me)[\s,]+(?=what|how|who|the )/,
    ],
    after: [/[\s,]+(?:please|thanks|thank you|when you can|(?:right )?now)$/],
  },
  spans: [[/\b(\d+) hours? and a half\b/gi, (_, n) => `${n * 60 + 30} minutes`], [/\b(\d+) hours? and (\d+) minutes\b/gi, (_, h, m) => `${h * 60 + Number(m)} minutes`], [/\ban hour and a half\b/gi, '90 minutes'], [/\b(?:a )?quarter of an hour\b/gi, '15 minutes'], [/\bhalf an hour\b/gi, '30 minutes']],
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
    timer: [`${SET}${TIMER} (?:for |of |in )?${DURATION}(?: for (?:the )?(?<label>.+))?`, `(?:(?:set|count) )?${DURATION}(?: ${TIMER})?`, `${SET}${DURATION} ${TIMER}(?: for (?:the )?(?<label>.+))?`],
    alarm: [`${SET}${TIMER} (?:${DAY()} )?${CLOCK}(?: ${DAY('day2')})?`],
    wake: [`wake me(?: up)?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    remindIn: [`${ME} ${AT} ${DURATION}(?: (?:(?:to|that|about) )?(?<text>.+))?`, `${ME} (?:to |that |about )?(?<text>.+?) ${AT} ${DURATION}`],
    remindAt: [`${ME}(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})? (?:to |that |about )?(?<text>.+)`, `${ME} (?:to |that |about )?(?<text>.+?)(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    createEvent: [`(?:add|create|put|schedule|note)(?: (?:an? )?(?:event|appointment))? (?<title>.+?)(?: (?:to|in|on) (?:the|my) (?:calendar|agenda))?(?: ${DAY()})? ${CLOCK}(?: ${DAY('day2')})?`],
    agenda: [`(?:what (?:do i have|do we have|have i got)(?: (?:on|in) (?:the|my) (?:calendar|agenda)| planned)?|what's on|(?:my |the )?(?:agenda|calendar|schedule)|(?:my )?(?:events|appointments)|do i have anything)(?: (?:for|on))?(?: (?<day>${dayWords}|this week|the week))?`],
    mailCode: [`(?:(?:tell me|read(?: me)?|give me|what(?:'s| is)) )?(?:the |my )?(?:verification |security |login |confirmation )?code(?: that)?(?: i)?(?: (?:just arrived|just got|received|was sent|i was sent))?(?: (?:in|by|to) (?:the |my )?(?:email|mail|inbox))?`],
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
    quietOn: [`(?:(?:turn on|enable|activate) )?do not disturb(?: mode)?(?: on)?(?: (?:for ${DURATION}|until (?<h>${HOUR})(?:[:.](?<m>\\d\\d))?(?: (?:am|pm|in the morning|tonight))?))?`, `do not disturb me(?: (?:for ${DURATION}|until (?<h2>${HOUR})))?`],
    quietOff: [`(?:(?:turn off|disable|deactivate) do not disturb(?: mode)?|you can disturb me(?: now)?)`],
    quietStatus: [`is do not disturb (?:on|active|enabled)`],
    intercom: [`(?:talk to|speak to|(?:open )?(?:the )?(?:intercom|walkie talkie) (?:to|with)) (?:the )?(?<room>.+)`],
    announce: [`(?:announce|tell)(?: (?:in|to) (?:the )?(?<room>.+?))? that (?<message>.+)`],
    songPreview: [`(?:(?:play(?: me)?|let me hear) (?:a (?:bit|sample|preview|snippet)|the middle(?: part)?)|let me hear it|preview (?:it|the song))(?: of (?:the|that|this) song)?(?: (?:first|before (?:downloading|you download)(?: it)?))?`],
    song: [`(?:(?:${FIND}) (?:and )?)?${GET} (?:(?:the|a|this) )?song (?<query>.+)`, `${FIND} (?:(?:the|a) )?song (?<query>.+?) and download it`],
    spotifyArtist: [`play (?:(?:music|songs) by |something by )(?<query>.+) on spotify`],
    spotifyList: [`play (?:the |my )?(?:playlist (?<query>.+)|(?<query2>.+) playlist) on spotify`],
    spotifyPlay: [`play (?:(?:the )?song )?(?<query>.+) on spotify`],
    spotifyResume: [`(?:play spotify|resume(?: (?:the )?(?:music|spotify))?)`],
    spotifyPause: [`(?:pause|stop)(?: the music on)? spotify|pause(?: the (?:music|song))?`],
    spotifyNext: [`(?:next(?: song| track)?|skip(?: (?:this )?(?:song|track))?)`],
    spotifyPrevious: [`(?:previous (?:song|track)|play the previous one)`],
    snooze: [`(?:snooze|postpone)(?: (?:it|the alarm|the reminder))?(?: (?:for )?${DURATION})?`, `${DURATION} more`],
    cancelNamed: [`(?:delete|cancel|remove|stop) (?:the |my )?(?<label>.+) (?:timer|alarm|reminder)`, `(?:delete|cancel|remove|stop) (?:the |my )?(?:timer|alarm|reminder) (?:for )(?:the )?(?<label>.+)`],
    listNamed: [`how (?:much time|long) is left (?:on|for) (?:the |my )?(?:(?:timer|alarm) for (?:the )?)?(?<label>(?!timer|alarm).+?)(?: timer| alarm)?`],
    alarmRepeat: [`${SET}${TIMER} ${REPEAT} ${CLOCK}`, `${SET}${TIMER} ${CLOCK} ${REPEAT}`, `wake me(?: up)? ${REPEAT} ${CLOCK}`, `wake me(?: up)? ${CLOCK} ${REPEAT}`],
    remindRepeat: [`${ME} ${REPEAT}(?: ${CLOCK})? (?:to |that |about )?(?<text>.+)`, `${ME} (?:to |that |about )?(?<text>.+?) ${REPEAT}(?: ${CLOCK})?`],
    weather: [
      `(?:what(?:'s| is| will be) the weather(?: like)?|how(?:'s| is) the weather|weather(?: forecast)?)(?: (?:for )?(?<day>${dayWords}))?(?: in (?<place>.+?))?(?: (?<day2>${dayWords}))?`,
      `(?:will it|is it going to) (?:rain|snow|be cold|be hot)(?: (?<day>${dayWords}))?`,
      `(?:what(?:'s| is) the )?temperature outside`,
    ],
    listAdd: [`(?:add|put) (?<item>.+?) ${IN_LIST}`],
    listShow: [`(?:what(?:'s| is) (?:on|in) (?:the |my )?|(?:read|show)(?: me)? (?:the |my )?|(?:the |my ))(?:shopping list|grocery list|to[- ]?do list|list)`, `what do (?:i|we) have to (?:buy|do)`],
    listRemove: [`(?:remove|delete|cross off) (?<item>.+?) (?:from|on) (?:the |my )?(?:shopping list|grocery list|to[- ]?do list|list)`],
    listClear: [`(?:clear|empty|delete) (?:the |my )?(?:shopping list|grocery list|to[- ]?do list|list)`],
    noteAdd: [`(?:note|remember|make a note|take a note)(?: that) (?<text>.+)`, `(?:new )?note:? (?<text>.+)`],
    noteDelete: [`(?:delete|remove) (?:all )?(?:my |the )?notes?(?: about (?<query>.+))?`],
    noteSearch: [`(?:what did i (?:note|write down)(?: about (?<query>.+))?|(?:read )?(?:my )?notes(?: about (?<query2>.+))?)`],
    whereIs: [`where (?:did i (?:park|leave|put)|is parked) (?:the |my )?(?<query>.+)`],
    calculate: [`(?:what(?:'s| is)|how much is|calculate) (?<query>(?:the )?\\d.*)`],
    convert: [`how many (?<to>.+?) (?:are|is) (?:in )?(?<n>\\d+(?:\\.\\d+)?) (?<from>.+)`, `convert (?<n>\\d+(?:\\.\\d+)?) (?<from>.+?) (?:to|into) (?<to>.+)`],
    stopMusic: [`(?:stop|turn off)(?: the)? ${MUSIC}`],
    playRadio: [`play (?:the )?radio(?: (?<name>.+))?`, `play (?<name>.+) radio`],
    playMusic: [`play (?:(?:some )?music by |songs by |something by )(?<query>.+)`],
    volumeSet: [`(?:set )?(?:the )?volume (?:to|at) (?<n>\\d+)(?: ?%| percent)?`],
    volume: [`(?:turn )?(?:the )?volume (?<dir>up|down)`, `(?:turn )?(?<dir>up|down) the volume`, `(?<dir>louder|quieter)`],
    birthdays: [`(?:what |any )?(?:upcoming |next )?birthdays(?: are there| do i have)?(?: (?<week>this week))?`, `whose birthday is it(?: (?<week>this week))?`],
    birthdayOf: [`when is (?<name>.+?)(?:'s)? birthday`],
  },

  examples: {
    quietOn: 'do not disturb until 8', song: 'download the song Sintel theme', spotifyPlay: 'play Yesterday on Spotify', intercom: 'talk to the kitchen', announce: 'announce in the kitchen that dinner is ready', snooze: 'snooze 5 minutes', alarmRepeat: 'set an alarm every weekday at 7', weather: 'what is the weather tomorrow', listAdd: 'add milk to the shopping list',
    listShow: "what's on the shopping list", noteAdd: 'note that the car is on level 2', noteSearch: 'what did I note about the car', calculate: 'what is 15% of 80',
    convert: 'how many miles are in 10 kilometers', playRadio: 'play radio jazz', playMusic: 'play music by Serrat', birthdays: 'upcoming birthdays',
    briefing: 'daily briefing', cancelReminders: 'cancel my reminders', listReminders: 'what reminders do I have', timer: 'set a timer for 10 minutes',
    alarm: 'set an alarm tomorrow at 7', wake: 'wake me up at half past seven', remindIn: 'remind me to take out the rubbish in 2 hours',
    remindAt: 'remind me to call mum tomorrow at 6 pm', createEvent: 'add dentist on friday at half past ten', agenda: 'what do I have tomorrow',
    mailCode: 'tell me the verification code', mail: 'do I have new mail', news: 'news', plexRefresh: 'refresh Plex', jellyfinRefresh: 'refresh Jellyfin', plexSearch: 'find Dune in Plex',
    plexPlaying: 'who is watching Plex', upcoming: 'what is coming out this week', queue: 'how are the downloads going', download: 'download number 2',
    torrents: 'download Big Buck Bunny', files: 'find the file invoice', contact: "what is Ana's phone number", call: 'call Ana',
    uptime: 'is everything ok', server: 'how is the server', ups: 'how is the UPS', backup: 'when was the last backup', vaultisse: 'is Vaultisse working',
    on: 'turn on the living room light', off: 'turn off all the lights', temperature: 'what is the temperature in the living room', state: 'is the living room light on',
  },
  extraExamples: ['what time is it'],

  repeats: { daily: /every day|daily/, workdays: /weekday|monday to friday/, weekend: /weekend/ },
  up: /up|louder/,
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
