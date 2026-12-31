import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCommand, zoned } from '../src/commands/index.js';
import es from '../src/commands/es.js';
import ca from '../src/commands/ca.js';
import en from '../src/commands/en.js';
import { createAgent } from '../src/agent.js';
import { Confirmations } from '../src/confirm.js';
import { loadConfig } from '../src/config.js';
import { homeAssistantTools } from '../src/tools/homeassistant.js';
import { reminderTools } from '../src/tools/reminders.js';

const calls = [];
const tool = (name, result = 'ok', required = []) => ({ name, parameters: { required }, run: async (args) => { const { kind, ...rest } = args; calls.push([name, rest]); return result; } });
const tools = ['home_control', 'home_status', 'remind', 'create_event', 'plex_refresh', 'jellyfin_refresh', 'plex_search', 'plex_playing', 'media_queue', 'request_download', 'search_files', 'find_contact', 'call_contact',
  'daily_briefing', 'do_not_disturb', 'announce', 'intercom', 'download_song', 'preview_song', 'spotify_play', 'spotify_control', 'mail_code', 'unread_mail', 'news', 'list_reminders', 'cancel_reminders', 'uptime_status', 'server_status', 'ups_status', 'backup_status', 'vaultisse_status', 'vaultisse_stats', 'media_upcoming',
  'snooze', 'list_add', 'list_show', 'list_remove', 'note_add', 'note_search', 'note_delete', 'weather', 'calculate', 'convert_units', 'play_radio', 'play_music', 'stop_music', 'volume', 'birthdays']
  .map((n) => tool(n)).concat(
    tool('list_events', '20270102T090000Z Dentist'),
    tool('search_torrents', '1. Movie | 1.0 GB | 3 seeds | http://x/y'),
    tool('api_printer_3d', 'ready'),
    tool('api_say', 'said', ['phrase']));
// Friday 1 January 2027, 11:00 in Madrid.
const options = { tools, timeZone: 'Europe/Madrid', now: new Date('2027-01-01T10:00:00Z') };
const say = async (text, extra) => {
  calls.length = 0;
  const answer = await runCommand(text, { ...options, actions: [], ...extra });
  return { answer, calls: [...calls] };
};

const on = (name, extra) => ['home_control', { name, action: 'on', ...extra }];
const off = (name, extra) => ['home_control', { name, action: 'off', ...extra }];
const remind = (minutes, text) => ['remind', { minutes, text }];
const check = async (language, cases) => {
  for (const [text, expected] of Object.entries(cases)) {
    assert.deepEqual((await say(text, { language })).calls, [expected], `${language}: ${text}`);
  }
};

test('every language covers the same orders', () => {
  const ids = (lexicon) => Object.keys(lexicon.intents).sort();
  assert.deepEqual(ids(ca), ids(es));
  assert.deepEqual(ids(en), ids(es));
  assert.deepEqual(Object.keys(ca.examples).sort(), Object.keys(es.examples).sort());
  assert.deepEqual(Object.keys(en.examples).sort(), Object.keys(es.examples).sort());
});

test('every help example is understood', async () => {
  for (const [language, lexicon] of Object.entries({ es, ca, en })) {
    for (const [id, example] of Object.entries(lexicon.examples)) {
      assert.ok((await say(example, { language })).calls.length, `${language} ${id}: ${example}`);
    }
  }
});

test('Spanish: natural ways of asking', () => check('es', {
  'Alexa, enciende la luz del salón.': on('luz del salón'),
  'Oye, ¿puedes encender la luz del salón, por favor?': on('luz del salón'),
  'Quiero que enciendas el ventilador': on('ventilador'),
  'pon la luz de la cocina': on('luz de la cocina'),
  'Apaga todas las luces': off('luces', { all: true }),
  'apaga las luces del salón': off('luces del salón', { all: true }),
  '¿Está encendida la luz del salón?': ['home_status', { name: 'luz del salón' }],
  'dime qué temperatura hace en el salón': ['home_status', { name: 'temperatura salón' }],
  'Pon un temporizador de cinco minutos': remind(5, 'temporizador'),
  'temporizador de una hora y media': remind(90, 'temporizador'),
  'Avísame en 2 horas que llame a José': remind(120, 'llame a José'),
  'Recuérdame sacar la basura en media hora': remind(30, 'sacar la basura'),
  'pon una alarma a las 7 de la tarde': remind(480, 'alarma'),
  'despiértame mañana a las siete y media': remind(1230, 'despertar'),
  'recuérdame a las 12 menos cuarto que salga': remind(45, 'salga'),
  'recuérdame llamar a mamá a las 6': remind(420, 'llamar a mamá'),
  'cuánto queda del temporizador': ['list_reminders', {}],
  'apaga la alarma': ['cancel_reminders', {}],
  'tenemos la peli Alien': ['plex_search', { query: 'Alien' }],
  'descarga el segundo': ['request_download', { number: 2 }],
  'quiero descargar Big Buck Bunny': ['search_torrents', { query: 'Big Buck Bunny' }],
  'dónde tengo la foto de la playa': ['search_files', { name: 'la playa' }],
  'llama a María': ['call_contact', { name: 'María' }],
  'llama a María utilizando el teléfono conectado al servidor': ['call_contact', { name: 'María', line: 'server' }],
  '¿Va todo bien?': ['uptime_status', {}],
  'cuánto espacio queda': ['server_status', {}],
  'ejecuta say Hola Mundo': ['api_say', { phrase: 'Hola Mundo' }],
}));

test('Catalan: natural ways of asking', () => check('ca', {
  'Ei, pots encendre el llum del menjador, si us plau?': on('llum del menjador'),
  "Encén l'estufa": on('estufa'),
  'apaga tots els llums': off('llums', { all: true }),
  'posa el llum de la cuina': on('llum de la cuina'),
  'quina temperatura fa al menjador': ['home_status', { name: 'temperatura menjador' }],
  'posa un temporitzador de cinc minuts': remind(5, 'temporitzador'),
  "avisa'm d'aquí a una hora i mitja": remind(90, 'temporitzador'),
  "recorda'm treure les escombraries d'aquí a 2 hores": remind(120, 'treure les escombraries'),
  "desperta'm a dos quarts de vuit": remind(1230, 'despertar'),
  'posa una alarma a les set de la tarda': remind(480, 'alarma'),
  "recorda'm a les 12 menys quart que surti": remind(45, 'surti'),
  'quant queda del temporitzador': ['list_reminders', {}],
  "apaga l'alarma": ['cancel_reminders', {}],
  'tenim la peli Alien': ['plex_search', { query: 'Alien' }],
  'vull descarregar Big Buck Bunny': ['search_torrents', { query: 'Big Buck Bunny' }],
  'descarrega el segon': ['request_download', { number: 2 }],
  "quin és el telèfon de l'Anna": ['find_contact', { name: "l'Anna" }],
  'truca a la Maria amb el mòbil del servidor': ['call_contact', { name: 'Maria', line: 'server' }],
  'truca al Joan amb el meu mòbil': ['call_contact', { name: 'Joan', line: 'mine' }],
  'va tot bé?': ['uptime_status', {}],
  'quant espai queda': ['server_status', {}],
  'resum del dia': ['daily_briefing', {}],
}));

test('English: natural ways of asking', () => check('en', {
  'Hey Jarvis, could you turn on the living room light, please?': on('living room light'),
  'turn the kitchen light off': off('kitchen light'),
  'switch off all the lights': off('lights', { all: true }),
  'turn off the living room lights': off('living room lights', { all: true }),
  'what is the temperature in the bedroom': ['home_status', { name: 'temperature bedroom' }],
  'set a five minute timer': remind(5, 'timer'),
  'set a timer for an hour and a half': remind(90, 'timer'),
  'remind me in 2 hours to call Joe': remind(120, 'call Joe'),
  'wake me up at half past seven': remind(1230, 'wake up'),
  'set an alarm for 7 pm': remind(480, 'alarm'),
  'remind me at quarter to 12 to leave': remind(45, 'leave'),
  'how long is left on the timer': ['list_reminders', {}],
  'turn off the alarm': ['cancel_reminders', {}],
  'do we have the movie Alien': ['plex_search', { query: 'Alien' }],
  'I want to download Big Buck Bunny': ['search_torrents', { query: 'Big Buck Bunny' }],
  'download the second one': ['request_download', { number: 2 }],
  "what is Ana's phone number": ['find_contact', { name: 'Ana' }],
  'call Mary using the server phone': ['call_contact', { name: 'Mary', line: 'server' }],
  'is everything ok?': ['uptime_status', {}],
  'how much space is left': ['server_status', {}],
  'run printer 3d': ['api_printer_3d', {}],
}));

test('dates use the configured time zone', async () => {
  for (const text of ['Apunta Dentista mañana a las 10:30', 'apunta Dentista demà a les 10 i mitja', 'add Dentista tomorrow at half past ten']) {
    assert.deepEqual((await say(text)).calls, [['create_event', { title: 'Dentista', start: '2027-01-02T09:30:00.000Z' }]], text);
  }
  assert.equal((await say('apunta reunión el lunes a las cinco de la tarde')).calls[0][1].start, '2027-01-04T16:00:00.000Z');
  const agenda = await say('¿Qué tengo mañana?');
  assert.deepEqual(agenda.calls[0][1], { start: '2027-01-01T23:00:00.000Z', end: '2027-01-02T23:00:00.000Z' });
  assert.equal(agenda.answer, '02/01 10:00 Dentist');
  assert.equal((await say('what do I have this week')).calls[0][1].end, '2027-01-07T23:00:00.000Z');
  assert.equal(zoned(new Date('2027-07-01T12:00:00Z'), 0, 0, 0, 'Europe/Madrid').toISOString(), '2027-06-30T22:00:00.000Z');
});

test('answers use the configured language', async () => {
  assert.equal((await say('despiértame a las 7')).answer, 'Vale, aviso a las 07:00 del sábado.');
  assert.equal((await say('set a timer for 10 minutes', { language: 'en' })).answer, 'Timer of 10 minutes started.');
  assert.equal((await say('gràcies', { language: 'ca' })).answer, 'De res.');
  assert.equal((await say('what time is it', { language: 'en' })).answer, 'It is 11:00.');
  // A phrase in another language is understood; the answer stays in the configured one.
  assert.equal((await say('turn on the lamp and cancel my reminders', { language: 'es' })).calls.length, 1);
  assert.equal((await say('hello', { language: 'es' })).answer, 'Hola, ¿en qué te ayudo?');
  assert.equal((await say('repite', { memory: { last: 'x' } })).answer, 'x');
  assert.match((await say('cuéntame un chiste')).answer, /No te he entendido/);
  assert.match((await say('ayuda')).answer, /enciende la luz.*ejecuta printer 3d/);
  assert.match((await say('help', { language: 'en' })).answer, /^You can say: .*turn on the living room light.*run printer 3d/);
  assert.match((await say('ajuda', { language: 'ca' })).answer, /^Pots dir: .*encén el llum/);
});

test('several orders at once', async () => {
  assert.deepEqual((await say('enciende la luz y apaga el ventilador')).calls, [on('luz'), off('ventilador')]);
  assert.deepEqual((await say('encén el llum i apaga el ventilador')).calls, [on('llum'), off('ventilador')]);
  assert.deepEqual((await say('turn on the lamp and then turn off the fan')).calls, [on('lamp'), off('fan')]);
  assert.equal((await say('actualiza la biblioteca')).calls.length, 2);
  assert.equal((await say('busca torrent peli')).answer, '1. Movie | 1.0 GB | 3 seeds');
});

test('home: all the lights, "which one?" and "turn it off"', async () => {
  const sent = [];
  const states = [['light.a', 'Salón techo'], ['light.b', 'Salón pie'], ['light.c', 'Cocina'], ['switch.d', 'Cafetera']]
    .map(([entity_id, friendly_name]) => ({ entity_id, attributes: { friendly_name }, state: 'off' }));
  const fetchFn = async (url, request) => {
    if (url.endsWith('/api/states')) return Response.json(states);
    sent.push(`${url.split('/').at(-1)} ${JSON.parse(request.body).entity_id}`);
    return Response.json([]);
  };
  const home = homeAssistantTools(loadConfig({ HOMEASSISTANT_URL: 'http://ha', HOMEASSISTANT_TOKEN: 't' }), { fetchFn });
  const memory = {};
  const run = (text) => runCommand(text, { ...options, tools: home, actions: [], memory });
  await run('apaga las luces del salón');
  assert.deepEqual(sent.splice(0), ['turn_off light.a', 'turn_off light.b']);
  assert.match(await run('enciende la luz del salón'), /¿Cuál\?/);
  await run('la del techo');
  assert.deepEqual(sent.splice(0), ['turn_on light.a']);
  for (const [text, service] of [['apágala', 'turn_off'], ['encén-la', 'turn_on'], ['turn it off', 'turn_off']]) {
    await run(text);
    assert.deepEqual(sent.splice(0), [`${service} light.a`], text);
  }
  await run('apaga todos los llums');
  await run('apaga todas las luces');
  assert.equal(sent.splice(0).length, 6);
});

test('deleting reminders needs confirmation', async () => {
  const data = { reminders: [{ id: '1', text: 'x', at: 60000 }] };
  const store = { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
  const confirmations = new Confirmations();
  const reminders = reminderTools(loadConfig({}), { store, confirmations, now: () => 0 });
  const agent = createAgent({ config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations, tools: reminders });
  assert.match(await agent('cancela los avisos'), /confirmo/);
  assert.equal(data.reminders.length, 1);
  assert.match(await agent('confirmo'), /Hecho/);
  assert.equal(data.reminders.length, 0);
});

test('without AI Ollama is never called and confirmations stay in code', async () => {
  const confirmations = new Confirmations();
  let runs = 0;
  const agent = createAgent({
    config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations,
    fetchFn: async () => assert.fail('there must be no requests'),
    tools: [{ name: 'request_download', run: async () => { confirmations.create('movie', async () => runs++); return { final: 'Pending.' }; } }],
  });
  assert.equal(await agent('descarga el 1'), 'Pending.');
  assert.equal(runs, 0);
  assert.match(await agent('confirmo descarga'), /Hecho/);
  assert.equal(runs, 1);
});
