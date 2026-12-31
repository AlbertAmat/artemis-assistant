// Mode without AI: fixed phrases in Spanish, Catalan and English that call the same tools as the model.
// Confirmations are resolved by confirm.js before reaching this module.
import es from './es.js';
import ca from './ca.js';
import en from './en.js';
import { messages, LOCALES } from '../i18n.js';
import { SERVICE_TOOLS } from '../services/index.js';
import { parts, zoned, nextRepeat } from '../time.js';

export { zoned };

export const LEXICONS = { es, ca, en };

/** Lowercase without accents, keeping the original length so matches can be cut from the original. */
const flatten = (text) => text.replace(/./gu, (c) => {
  const flat = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('’', "'");
  return flat.length === c.length ? flat : c;
});

const WAKE_WORD = /^(?:(?:ok|okay|hey|oye|ei)[\s,]+)?(?:alexa|echo|amazon|computer|ziggy|nabu|jarvis|mycroft|friday|glados)[\s,]+/;

/** Removes the wake word, politeness and filler words that do not change the order. */
function clean(text, lexicons) {
  let out = text.normalize('NFC').replace(/[¿¡]/g, '').replace(/^\s+|[\s.!?,]+$/g, '');
  const fillers = [WAKE_WORD, ...lexicons.flatMap((l) => [...l.fillers.before, ...l.fillers.after])];
  for (let changed = true; changed;) {
    changed = false;
    for (const filler of fillers) {
      const found = flatten(out).match(filler);
      if (!found || !found[0] || found[0].length >= out.length) continue;
      out = out.slice(0, found.index) + out.slice(found.index + found[0].length);
      changed = true;
    }
  }
  return lexicons.flatMap((l) => l.spans).reduce((s, [pattern, value]) => s.replace(pattern, value), out);
}

const numberIn = (lexicon) => (word) => (/^\d+$/.test(word) ? Number(word) : lexicon.numbers[word]);
const minutesOf = (amount, unit) => amount * (/^h/.test(unit) ? 60 : /^se[cg]/.test(unit) ? 1 / 60 : 1);

/** Days from today; null when no day was said. */
function daysUntil(day, { now, timeZone, lexicon }) {
  if (!day) return null;
  if (lexicon.days.today.test(day)) return 0;
  if (lexicon.days.tomorrow.test(day)) return 1;
  if (lexicon.days.afterTomorrow.test(day)) return 2;
  const wanted = lexicon.weekdays.findIndex((name) => day.endsWith(name));
  const t = parts(now, timeZone);
  return ((wanted - new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay() + 7) % 7) || 7;
}

/** Date for a spoken time, or null if it does not exist. */
function clockTime(groups, ctx, { wakeUp = false } = {}) {
  const read = ctx.lexicon.clock(groups, ctx.number);
  let { hour } = read;
  if (read.period === 'pm' && hour < 12) hour += 12;
  if (hour === 12 && (read.night || read.period === 'am')) hour = 0;
  if (!(hour <= 23 && read.minute < 60)) return null;
  const days = daysUntil(groups.day ?? groups.day2, ctx);
  const at = (d, plus = 0) => zoned(ctx.now, d, hour + plus, read.minute, ctx.timeZone);
  if (days !== null) return at(days);
  if (at(0) > ctx.now) return at(0);
  // "At 6" said at five in the afternoon means 18:00; a wake-up call does not.
  return !read.period && !wakeUp && hour < 12 && at(0, 12) > ctx.now ? at(0, 12) : at(1);
}

/** The calendar returns "20270101T090000Z Title": show local time. */
const localTimes = (text, timeZone) => text.replace(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z?))? /gm, (_, y, mo, d, h, mi, z) => {
  if (!h) return `${d}/${mo}: `;
  if (!z) return `${d}/${mo} ${h}:${mi} `;
  const p = parts(new Date(Date.UTC(y, mo - 1, d, h, mi)), timeZone);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(p.day)}/${two(p.month)} ${two(p.hour)}:${two(p.minute)} `;
});

const hhmm = (date, { timeZone, language }) => date.toLocaleTimeString(LOCALES[language], { timeZone, hour: '2-digit', minute: '2-digit' });
const span = (min, say) => (min < 1 ? say.seconds(Math.round(min * 60)) : min % 60 === 0 ? say.hours(min / 60) : say.minutes(min));

// Timers and reminders: arguments for "remind" plus the sentence to answer with.
function inDuration(g, ctx) {
  const args = { minutes: minutesOf(ctx.number(g.n), g.unit), text: g.text ?? ctx.say.timerLabel, kind: g.text ? 'reminder' : 'timer', ...(g.label && { name: g.label }) };
  const time = span(args.minutes, ctx.say) + (g.label ? ` (${g.label})` : '');
  const reply = g.text ? ctx.say.willRemind(time, g.text) : ctx.say.timerStarted(time);
  return { args, ...(args.minutes > 0 && args.minutes <= 525600 && { reply }) };
}
function atTime(g, ctx, label, options) {
  const when = clockTime(g, ctx, options);
  if (!when) return { error: ctx.say.badTime };
  if (when <= ctx.now) return { error: ctx.say.pastTime };
  const otherDay = parts(when, ctx.timeZone).day !== parts(ctx.now, ctx.timeZone).day;
  const weekday = otherDay ? when.toLocaleDateString(LOCALES[ctx.language], { timeZone: ctx.timeZone, weekday: 'long' }) : '';
  return { args: { minutes: Math.ceil((when - ctx.now) / 60000), text: g.text ?? label, kind: g.text ? 'reminder' : 'alarm' }, reply: ctx.say.alarmSet(hhmm(when, ctx), weekday) };
}

/** Weekdays (0 = Sunday) named by "every day", "weekdays", "mondays and fridays"... */
function repeatDays(said, lexicon) {
  const { daily, workdays, weekend } = lexicon.repeats;
  if (daily.test(said)) return [0, 1, 2, 3, 4, 5, 6];
  if (workdays.test(said)) return [1, 2, 3, 4, 5];
  if (weekend.test(said)) return [6, 0];
  return lexicon.weekdays.flatMap((name, day) => (said.includes(name) ? [day] : []));
}

function repeating(g, ctx, label) {
  let hour = 9, minute = 0; // "every Monday" without a time means in the morning
  if (g.h || g.qh) {
    const read = ctx.lexicon.clock(g, ctx.number);
    hour = read.period === 'pm' && read.hour < 12 ? read.hour + 12 : read.hour === 12 && (read.night || read.period === 'am') ? 0 : read.hour;
    minute = read.minute;
    if (minute < 0) { hour = (hour + 23) % 24; minute += 60; }
  }
  const days = repeatDays(g.rep, ctx.lexicon);
  if (!(hour <= 23 && minute < 60 && days.length)) return { error: ctx.say.badTime };
  const repeat = { days, hour, minute };
  const first = nextRepeat(ctx.now, repeat, ctx.timeZone);
  return { args: { text: g.text ?? label, kind: g.text ? 'reminder' : 'alarm', repeat }, reply: ctx.say.repeatSet(hhmm(first, ctx), g.text ?? label) };
}

const bare = (s) => s.replace(/^(?:(?:el|la|los|las|les|els|the) |l')/i, '');
/** "until 8" is whichever comes first, 8 in the morning or in the evening. */
function quietOn(g, ctx) {
  if (g.n) return { args: { action: 'on', minutes: Math.round(minutesOf(ctx.number(g.n), g.unit)) } };
  const said = g.h ?? g.h2;
  if (!said) return { args: { action: 'on' } };
  const hour = ctx.number(said), minute = g.m ? Number(g.m) : 0;
  if (!(hour <= 23 && minute < 60)) return { error: ctx.say.badTime };
  const at = (h) => { const t = zoned(ctx.now, 0, h, minute, ctx.timeZone); return t > ctx.now ? t : zoned(ctx.now, 1, h, minute, ctx.timeZone); };
  const chosen = hour <= 12 && at((hour + 12) % 24) < at(hour) ? (hour + 12) % 24 : hour;
  return { args: { action: 'on', until: `${chosen}:${String(minute).padStart(2, '0')}` } };
}

const listOf = (said) => (/tarea|tasqu|to.?do|hacer|fer\b|\bdo$/.test(said) ? 'todo' : 'shopping');
const onList = (g, ctx) => ({ args: { list: listOf(ctx.said), ...(g.item && { item: g.item.replace(/^(?:(?:el|la|los|las|les|els|the|un|una) |l')/i, '') }) } });
const day = (g, ctx) => daysUntil(g.day ?? g.day2, ctx) ?? 0;

function agenda(g, ctx) {
  const week = new RegExp(`^(?:${ctx.lexicon.days.week})$`).test(g.day ?? '');
  const from = week ? 0 : daysUntil(g.day, ctx) ?? 0;
  return { args: { start: zoned(ctx.now, from, 0, 0, ctx.timeZone).toISOString(), end: zoned(ctx.now, from + (week ? 7 : 1), 0, 0, ctx.timeZone).toISOString() } };
}

/** "All the lights" or "the living room lights" mean every match. */
function device(name, action) {
  const rest = name.replace(/^(?:tod[oa]s? (?:las |los )?|tots? (?:els )?|totes (?:les )?|all (?:of )?(?:the )?)/i, '');
  const all = rest !== name || /^(?:luces|llums)\b|\blights$/i.test(rest);
  return { args: { name: rest, action, ...(all && { all: true }) } };
}

const none = () => ({ args: {} });
const query = (g) => ({ args: { query: g.query } });
const byName = (g) => ({ args: { name: g.name } });

// Order matters: the first intent that matches in any language wins.
// Each entry: [intent, tool or tools, (groups, context) => { args, reply } | { error }]
const INTENTS = [
  // Services name themselves, so they go first.
  ...SERVICE_TOOLS.map((t) => [t.name, t.name, (g, ctx) => ({ args: t.args?.(g, ctx.number) ?? {} })]),
  ['briefing', 'daily_briefing', none],
  ['intercom', 'intercom', (g) => ({ args: { room: g.room } })],
  ['announce', 'announce', (g) => ({ args: { message: g.message, ...(g.room && { room: g.room }) } })],
  ['songPreview', 'preview_song', none],
  ['song', 'download_song', query],
  ['spotifyArtist', 'spotify_play', (g) => ({ args: { query: g.query, kind: 'artist' } })],
  ['spotifyList', 'spotify_play', (g) => ({ args: { query: g.query ?? g.query2, kind: 'playlist' } })],
  ['spotifyPlay', 'spotify_play', query],
  ...['Resume', 'Pause', 'Next', 'Previous'].map((a) => [`spotify${a}`, 'spotify_control', () => ({ args: { action: a.toLowerCase() } })]),
  ['quietOff', 'do_not_disturb', () => ({ args: { action: 'off' } })],
  ['quietStatus', 'do_not_disturb', () => ({ args: { action: 'status' } })],
  ['quietOn', 'do_not_disturb', (g, ctx) => quietOn(g, ctx)],
  ['snooze', 'snooze', (g, ctx) => ({ args: g.n ? { minutes: Math.round(minutesOf(ctx.number(g.n), g.unit)) } : {} })],
  ['stopMusic', 'stop_music', none],
  ['cancelReminders', 'cancel_reminders', none],
  ['cancelNamed', 'cancel_reminders', (g) => ({ args: { name: bare(g.label) } })],
  ['listReminders', 'list_reminders', none],
  ['listNamed', 'list_reminders', (g) => ({ args: { name: bare(g.label) } })],
  ['alarmRepeat', 'remind', (g, ctx) => repeating(g, ctx, ctx.say.alarmLabel)],
  ['remindRepeat', 'remind', (g, ctx) => repeating(g, ctx, ctx.say.alarmLabel)],
  ['timer', 'remind', inDuration],
  ['alarm', 'remind', (g, ctx) => atTime(g, ctx, ctx.say.alarmLabel, { wakeUp: true })],
  ['wake', 'remind', (g, ctx) => atTime(g, ctx, ctx.say.wakeLabel, { wakeUp: true })],
  ['remindIn', 'remind', inDuration],
  ['remindAt', 'remind', (g, ctx) => atTime(g, ctx, ctx.say.alarmLabel)],
  ['listAdd', 'list_add', onList],
  ['listRemove', 'list_remove', onList],
  ['listClear', 'list_remove', onList],
  ['listShow', 'list_show', onList],
  ['noteDelete', 'note_delete', (g) => ({ args: g.query ? { query: g.query } : {} })],
  ['noteAdd', 'note_add', (g) => ({ args: { text: g.text } })],
  ['noteSearch', 'note_search', (g) => ({ args: { query: g.query ?? g.query2 ?? '' } })],
  ['weather', 'weather', (g, ctx) => ({ args: { day: day(g, ctx), ...(g.place && { place: g.place }) } })],
  ['calculate', 'calculate', (g) => ({ args: { expression: g.query.replace(/^(?:el|the) /i, '') } })],
  ['convert', 'convert_units', (g) => ({ args: { value: Number(g.n.replace(',', '.')), from: g.from, to: g.to } })],
  ['playRadio', 'play_radio', (g) => ({ args: g.name ? { name: g.name } : {} })],
  ['playMusic', 'play_music', query],
  ['volumeSet', 'volume', (g) => ({ args: { level: Number(g.n) } })],
  ['volume', 'volume', (g, ctx) => ({ args: { direction: ctx.lexicon.up.test(g.dir) ? 'up' : 'down' } })],
  ['birthdays', 'birthdays', (g) => ({ args: g.week ? { days: 7 } : {} })],
  ['birthdayOf', 'birthdays', (g) => ({ args: { name: bare(g.name) } })],
  ['createEvent', 'create_event', (g, ctx) => {
    const when = clockTime(g, ctx);
    return when ? { args: { title: g.title, start: when.toISOString() } } : { error: ctx.say.badTime };
  }],
  ['agenda', 'list_events', agenda],
  ['mailCode', 'mail_code', none],
  ['mail', 'unread_mail', none],
  ['news', 'news', none],
  ['plexRefresh', 'plex_refresh', none],
  ['jellyfinRefresh', 'jellyfin_refresh', none],
  ['libraryRefresh', ['plex_refresh', 'jellyfin_refresh'], none],
  ['plexSearch', 'plex_search', query],
  ['plexPlaying', 'plex_playing', none],
  ['upcoming', 'media_upcoming', none],
  ['queue', 'media_queue', none],
  ['download', 'request_download', (g, ctx) => ({ args: { number: ctx.number(g.n) } })],
  ['torrents', 'search_torrents', query],
  ['files', 'search_files', (g) => ({ args: { name: g.query } })],
  ['whereIs', 'note_search', query],
  ['contact', 'find_contact', byName],
  ['call', 'call_contact', (g) => ({ args: { name: g.name, ...(g.line && { line: /servidor|server/i.test(g.line) ? 'server' : 'mine' }) } })],
  ['uptime', 'uptime_status', none],
  ['server', 'server_status', none],
  ['ups', 'ups_status', none],
  ['backup', 'backup_status', none],
  ['vaultisse', 'vaultisse_status', none],
  ['vaultisseStats', 'vaultisse_stats', none],
  ['lightsOn', 'home_control', (g) => device(g.name, 'on')],
  ['on', 'home_control', (g) => device(g.name, 'on')],
  ['off', 'home_control', (g) => device(g.name, 'off')],
  ['toggle', 'home_control', (g) => device(g.name, 'toggle')],
  ['temperature', 'home_status', (g, ctx) => ({ args: { name: `${{ es: 'temperatura', ca: 'temperatura', en: 'temperature' }[ctx.spoken]} ${g.name}` } })],
  ['humidity', 'home_status', (g, ctx) => ({ args: { name: `${{ es: 'humedad', ca: 'humitat', en: 'humidity' }[ctx.spoken]} ${g.name}` } })],
  ['state', 'home_status', byName],
];

// Phrases and help examples of a service live next to its tool.
const SERVICE_PHRASES = Object.fromEntries(SERVICE_TOOLS.map((t) => [t.name, t]));
const patternsFor = (lexicon, code, id) => SERVICE_PHRASES[id]?.phrases[code] ?? lexicon.intents[id] ?? [];
const exampleFor = (lexicon, code, id) => SERVICE_PHRASES[id]?.examples[code] ?? lexicon.examples[id];

const compiled = new Map();
const compile = (source) => compiled.get(source) ?? compiled.set(source, new RegExp(`^(?:${source})$`, 'd')).get(source);

const EVERYDAY = ['timer', 'remindIn', 'weather', 'listAdd', 'agenda', 'on', 'playRadio', 'calculate', 'briefing'];

const help = (tools, code, say) => {
  const lexicon = LEXICONS[code];
  const names = new Set(tools.map((t) => t.name));
  const usable = INTENTS.filter(([id, tool]) => exampleFor(lexicon, code, id) && names.has(tool));
  // Read aloud, so a short selection: everyday orders first, then whatever else is set up.
  const rank = (id) => (EVERYDAY.includes(id) ? EVERYDAY.indexOf(id) : SERVICE_PHRASES[id] ? EVERYDAY.length + 1 : EVERYDAY.length);
  const examples = usable.map(([id]) => id).sort((a, b) => rank(a) - rank(b)).slice(0, 10).map((id) => exampleFor(lexicon, code, id));
  const apis = tools.filter((t) => t.name.startsWith('api_')).map((t) => [say.runWord, t.name.slice(4).replace(/_/g, ' '), ...t.parameters.required.map((p) => `<${p}>`)].join(' '));
  return say.youCanSay([...examples, ...apis, ...lexicon.extraExamples].join('; '));
};

/** Small talk and questions that need no tool. */
function talk(flat, lexicons, ctx, tools) {
  const { say, memory, now, timeZone, language } = ctx;
  const is = (kind) => lexicons.some((l) => l.talk[kind].test(flat));
  if (is('help')) return help(tools, language, say);
  if (is('time')) return say.timeIs(hhmm(now, ctx));
  if (is('date')) return say.todayIs(now.toLocaleDateString(LOCALES[language], { timeZone, weekday: 'long', day: 'numeric', month: 'long' }));
  if (is('repeat')) return memory.last ?? say.nothingSaid;
  if (is('ok')) { delete memory.ask; return say.ok; }
  const kind = ['hello', 'welcome', 'fine', 'whoAmI'].find(is);
  return kind ? say[kind] : null;
}

/** Custom APIs: "run <name> <parameters>". */
function customApi(said, flat, lexicons, tools, say) {
  const verb = lexicons.map((l) => flat.match(l.run)).find(Boolean);
  const skip = verb?.[0].length ?? 0;
  const rest = flat.slice(skip);
  const apis = tools.filter((t) => t.name.startsWith('api_')).sort((a, b) => b.name.length - a.name.length);
  for (const tool of apis) {
    const name = tool.name.slice(4).replace(/_/g, ' ');
    // Without a verb only the exact name counts, so it is not mistaken for another order.
    if (rest !== name && !(verb && rest.startsWith(`${name} `))) continue;
    const tail = said.slice(skip + name.length).trim();
    const params = tool.parameters.required;
    // One parameter takes the whole rest; several take one word each.
    const values = params.length === 1 ? [tail] : tail.split(/\s+/).filter(Boolean);
    if (values.length !== params.length || (params.length && !tail)) {
      return { error: say.sayRun([say.runWord, name, ...params.map((p) => `<${p}>`)].join(' ')) };
    }
    return { tool, args: Object.fromEntries(params.map((p, i) => [p, values[i]])) };
  }
  return null;
}

/** "Turn on the light and refresh Plex": one order after another. */
function chained(said, lexicons) {
  let pieces = [said];
  for (const { chain } of lexicons) {
    const at = new RegExp(`(?:${chain.connector})(?=(?:${chain.then})?(?:${chain.verbs})\\b)`);
    pieces = pieces.flatMap((piece) => {
      const out = [];
      for (let found; (found = flatten(piece).match(at));) {
        out.push(piece.slice(0, found.index));
        piece = piece.slice(found.index + found[0].length);
        const then = flatten(piece).match(new RegExp(`^${chain.then}`));
        if (then) piece = piece.slice(then[0].length);
      }
      return [...out, piece];
    });
  }
  return pieces;
}

export async function runCommand(text, { tools, timeZone, actions, now = new Date(), memory = {}, language = 'es' }) {
  // The configured language is tried first, but any of the three is understood.
  const order = [language, ...Object.keys(LEXICONS).filter((code) => code !== language)];
  const lexicons = order.map((code) => LEXICONS[code]).filter(Boolean);
  const context = { tools, timeZone, actions, now, memory, language, say: messages(language), order, lexicons };

  const said = clean(text, lexicons);
  const chat = talk(flatten(said), lexicons, context, tools);
  if (chat) return chat;

  const answers = [];
  for (const piece of chained(said, lexicons)) answers.push(await single(piece, context));
  memory.last = answers.join(' ');
  return memory.last;
}

async function single(said, context) {
  const { tools, timeZone, actions, now, memory, language, say, order, lexicons } = context;
  const flat = flatten(said);
  const asked = memory.ask && now - memory.ask.at < 60000 ? memory.ask : null;
  delete memory.ask;

  const run = async (tool, args, reply) => {
    let result, ok = true;
    try { result = await tool.run(args); }
    catch (err) { result = say.error(err.message); ok = false; }
    actions.push({ tool: tool.name, args: JSON.stringify(args).slice(0, 500), ok });
    if (result.final) {
      // A question back: the next sentence may be just the answer.
      if (result.ask) memory.ask = { tool, args, at: now, kind: result.ask };
      else if (result.done && tool.name === 'home_control') memory.device = { name: args.name, all: args.all };
      return result.final;
    }
    if (reply && ok) return reply;
    if (tool.name === 'list_events' || tool.name === 'daily_briefing') return localTimes(result, timeZone);
    // Torrent addresses are useless when read aloud.
    return tool.name === 'search_torrents' ? result.replace(/ \| https?:\S+$/gm, '') : result;
  };
  const named = (name) => tools.find((t) => t.name === name);

  // "Turn it off": the last device.
  const pronoun = lexicons.map((l) => flat.match(l.pronoun)).find(Boolean);
  if (pronoun && named('home_control')) {
    if (!memory.device) return say.whatDevice;
    const { name, all } = memory.device;
    const verb = pronoun.groups.verb ?? pronoun.groups.verb2;
    return run(named('home_control'), { name, action: /apag|off/.test(verb) ? 'off' : 'on', ...(all && { all }) });
  }

  const custom = customApi(said, flat, lexicons, tools, say);
  if (custom) return custom.error ?? run(custom.tool, custom.args);

  let missing = false;
  for (const [id, tool, build] of INTENTS) {
    for (const spoken of order) {
      const lexicon = LEXICONS[spoken];
      for (const source of lexicon ? patternsFor(lexicon, spoken, id) : []) {
        const match = flat.match(compile(source));
        if (!match) continue;
        const found = [tool].flat().map(named).filter(Boolean);
        if (!found.length) { missing = true; continue; } // a later intent may still apply
        // Free text is cut from what was said; numbers, units and days are compared without accents.
        const groups = {};
        for (const [key, at] of Object.entries(match.indices.groups ?? {})) {
          if (at) groups[key] = ['text', 'title', 'query', 'name', 'line', 'label', 'item', 'place', 'room', 'message'].includes(key) ? said.slice(...at) : match.groups[key];
        }
        const { args, reply, error } = build(groups, { now, timeZone, language, say, spoken, lexicon, said: flat, number: numberIn(lexicon) });
        if (error) return error;
        const answers = [];
        for (const t of found) answers.push(await run(t, args, reply));
        return answers.join('\n');
      }
    }
  }

  if (asked?.kind === 'line') {
    // Only "which phone" is accepted; the call still needs confirmation.
    const line = /servidor|server/.test(flat) ? 'server' : /\b(?:mio|meu|mi|mine|my)\b/.test(flat) ? 'mine' : null;
    if (line) return run(asked.tool, { ...asked.args, line });
    if (lexicons.some((l) => l.no.test(flat))) return say.ok;
  } else if (asked) {
    const answer = lexicons.reduce((s, l) => (s === said ? s.replace(l.answerPrefix, '') || s : s), said);
    // For devices the answer narrows what was said; for contacts it is the name.
    const name = asked.tool.name === 'home_control' ? `${asked.args.name} ${answer}` : answer;
    return run(asked.tool, { ...asked.args, name });
  }
  return missing ? say.notConfigured : say.notUnderstood;
}
