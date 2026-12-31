import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCommand, zoned } from '../src/commands.js';
import { createAgent } from '../src/agent.js';
import { Confirmations } from '../src/confirm.js';
import { loadConfig } from '../src/config.js';
import { homeAssistantTools } from '../src/tools/homeassistant.js';
import { reminderTools } from '../src/tools/extras.js';

const calls = [];
const tool = (name, result = 'ok', required = []) => ({ name, parameters: { required }, run: async (args) => { calls.push([name, args]); return result; } });
const tools = ['home_control', 'home_status', 'create_event', 'plex_refresh', 'jellyfin_refresh', 'plex_search', 'plex_playing', 'media_queue', 'request_download', 'search_files', 'find_contact', 'call_contact',
  'daily_briefing', 'unread_mail', 'news', 'list_reminders', 'cancel_reminders', 'uptime_status', 'server_status', 'ups_status', 'backup_status', 'vaultisse_status', 'vaultisse_stats', 'media_upcoming']
  .map((n) => tool(n)).concat(
    tool('remind', 'Aviso creado para dentro de 1 minutos.'),
    tool('list_events', '20270102T090000Z Dentista'),
    tool('search_torrents', '1. Peli | 1.0 GB | 3 seeds | http://x/y'),
    tool('api_impresora_3d', 'lista'),
    tool('api_decir', 'dicho', ['frase']));
// Viernes 1 de enero de 2027, 11:00 en Madrid.
const options = { tools, timeZone: 'Europe/Madrid', now: new Date('2027-01-01T10:00:00Z') };
const say = async (text, memory) => {
  calls.length = 0;
  const answer = await runCommand(text, { ...options, actions: [], memory });
  return { answer, calls: [...calls] };
};

const on = (name, extra) => ['home_control', { name, action: 'encender', ...extra }];
const off = (name, extra) => ['home_control', { name, action: 'apagar', ...extra }];
const remind = (minutes, text) => ['remind', { minutes, text }];

test('órdenes fijas: formas naturales de pedir lo mismo', async () => {
  const cases = {
    'Alexa, enciende la luz del salón.': on('luz del salón'),
    'Oye, ¿puedes encender la luz del salón, por favor?': on('luz del salón'),
    'Quiero que enciendas el ventilador': on('ventilador'),
    'Enciéndeme la estufa': on('estufa'),
    'pon la luz de la cocina': on('luz de la cocina'),
    'Apaga el ventilador, por favor': off('ventilador'),
    'Apaga todas las luces': off('luces', { all: true }),
    'apaga las luces del salón': off('luces del salón', { all: true }),
    "Encén l'estufa": on('estufa'),
    'can you turn off the lamp': off('lamp'),
    'activa la escena Cine': on('Cine'),
    '¿Cómo está la puerta?': ['home_status', { name: 'puerta' }],
    '¿Está encendida la luz del salón?': ['home_status', { name: 'luz del salón' }],
    'dime qué temperatura hace en el salón': ['home_status', { name: 'temperatura salón' }],
    'Pon un temporizador de cinco minutos': remind(5, 'temporizador'),
    'pon 10 minutos': remind(10, 'temporizador'),
    'temporizador de una hora y media': remind(90, 'temporizador'),
    'Avísame en 2 horas que llame a José': remind(120, 'llame a José'),
    'Recuérdame sacar la basura en media hora': remind(30, 'sacar la basura'),
    'pon una alarma a las 7 de la tarde': remind(480, 'alarma'),
    'despiértame mañana a las siete y media': remind(1230, 'despertar'),
    'recuérdame a las 12 menos cuarto que salga': remind(45, 'salga'),
    'recuérdame llamar a mamá a las 6': remind(420, 'llamar a mamá'),
    'qué alarmas tengo puestas': ['list_reminders', {}],
    'cuánto queda del temporizador': ['list_reminders', {}],
    'cancela el temporizador': ['cancel_reminders', {}],
    'apaga la alarma': ['cancel_reminders', {}],
    'busca Dune en Plex': ['plex_search', { query: 'Dune' }],
    'tenemos la peli Alien': ['plex_search', { query: 'Alien' }],
    'quién está viendo Plex': ['plex_playing', {}],
    'cómo van las descargas': ['media_queue', {}],
    'descarga el segundo': ['request_download', { number: 2 }],
    'quiero descargar Big Buck Bunny': ['search_torrents', { query: 'Big Buck Bunny' }],
    'busca el archivo Factura': ['search_files', { name: 'Factura' }],
    'dónde tengo la foto de la playa': ['search_files', { name: 'la playa' }],
    'cuál es el teléfono de María': ['find_contact', { name: 'María' }],
    'llama a María con mi móvil': ['call_contact', { name: 'María', line: 'mio' }],
    'llama a María con el móvil del servidor': ['call_contact', { name: 'María', line: 'servidor' }],
    'llama a María utilizando el teléfono conectado al servidor': ['call_contact', { name: 'María', line: 'servidor' }],
    'llama a María': ['call_contact', { name: 'María' }],
    '¿Tengo correo nuevo?': ['unread_mail', {}],
    'léeme las noticias': ['news', {}],
    'resumen del día': ['daily_briefing', {}],
    '¿Va todo bien?': ['uptime_status', {}],
    'cómo está el servidor': ['server_status', {}],
    'cuánto espacio queda': ['server_status', {}],
    'cómo está el SAI': ['ups_status', {}],
    'cuándo fue la última copia': ['backup_status', {}],
    'funciona Vaultisse': ['vaultisse_status', {}],
    'cuántos usuarios tiene Vaultisse': ['vaultisse_stats', {}],
    'qué se estrena esta semana': ['media_upcoming', {}],
    'ejecuta impresora 3d': ['api_impresora_3d', {}],
    'impresora 3d': ['api_impresora_3d', {}],
    'ejecuta decir Hola Mundo': ['api_decir', { frase: 'Hola Mundo' }],
  };
  for (const [text, expected] of Object.entries(cases)) {
    assert.deepEqual((await say(text)).calls, [expected], text);
  }
});

test('órdenes fijas: fechas en la zona horaria', async () => {
  const event = await say('Apunta Dentista mañana a las 10:30');
  assert.deepEqual(event.calls, [['create_event', { title: 'Dentista', start: '2027-01-02T09:30:00.000Z' }]]);
  const monday = await say('apunta reunión el lunes a las cinco de la tarde');
  assert.equal(monday.calls[0][1].start, '2027-01-04T16:00:00.000Z');
  const agenda = await say('¿Qué tengo mañana?');
  assert.deepEqual(agenda.calls[0][1], { start: '2027-01-01T23:00:00.000Z', end: '2027-01-02T23:00:00.000Z' });
  assert.equal(agenda.answer, '02/01 10:00 Dentista');
  assert.equal((await say('qué tengo esta semana')).calls[0][1].end, '2027-01-07T23:00:00.000Z');
  assert.equal(zoned(new Date('2027-07-01T12:00:00Z'), 0, 0, 0, 'Europe/Madrid').toISOString(), '2027-06-30T22:00:00.000Z');
});

test('órdenes fijas: respuestas, varias órdenes y ayuda', async () => {
  assert.equal((await say('despiértame a las 7')).answer, 'Vale, aviso a las 07:00 del sábado.');
  assert.equal((await say('temporizador de 10 minutos')).answer, 'Temporizador de 10 minutos en marcha.');
  assert.deepEqual((await say('enciende la luz y apaga el ventilador')).calls, [on('luz'), off('ventilador')]);
  assert.equal((await say('busca torrent peli')).answer, '1. Peli | 1.0 GB | 3 seeds');
  assert.equal((await say('actualiza la biblioteca')).calls.length, 2);
  assert.equal((await say('gracias')).answer, 'De nada.');
  assert.equal((await say('hola')).answer, 'Hola, ¿en qué te ayudo?');
  const memory = { last: 'Son las 11.' };
  assert.equal((await say('repite', memory)).answer, 'Son las 11.');
  assert.match((await say('cuéntame un chiste')).answer, /No te he entendido/);
  assert.match((await say('ayuda')).answer, /enciende la luz.*ejecuta impresora 3d/);
});

test('órdenes fijas con casa: todas las luces, "¿cuál?" y "apágala"', async () => {
  const sent = [];
  const states = [['light.a', 'Salón techo'], ['light.b', 'Salón pie'], ['light.c', 'Cocina'], ['switch.d', 'Cafetera']]
    .map(([entity_id, friendly_name]) => ({ entity_id, attributes: { friendly_name }, state: 'off' }));
  const fetchFn = async (url, options) => {
    if (url.endsWith('/api/states')) return Response.json(states);
    sent.push(`${url.split('/').at(-1)} ${JSON.parse(options.body).entity_id}`);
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
  await run('apágala');
  assert.deepEqual(sent.splice(0), ['turn_off light.a']);
  await run('apaga todas las luces');
  assert.equal(sent.splice(0).length, 3);
});

test('borrar avisos pide confirmación', async () => {
  const data = { reminders: [{ id: '1', text: 'x', at: 60000 }] };
  const store = { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
  const confirmations = new Confirmations();
  const reminders = reminderTools({}, { store, confirmations, now: () => 0 });
  const agent = createAgent({ config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations, tools: reminders });
  assert.match(await agent('cancela los avisos'), /confirmo/);
  assert.equal(data.reminders.length, 1);
  assert.match(await agent('confirmo'), /Hecho/);
  assert.equal(data.reminders.length, 0);
});

test('sin IA no se llama a Ollama y las confirmaciones siguen en el código', async () => {
  const confirmations = new Confirmations();
  let runs = 0;
  const agent = createAgent({
    config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations,
    fetchFn: async () => assert.fail('no debe haber peticiones'),
    tools: [{ name: 'request_download', run: async () => { confirmations.create('peli', async () => runs++); return { final: 'Pendiente.' }; } }],
  });
  assert.equal(await agent('descarga el 1'), 'Pendiente.');
  assert.equal(runs, 0);
  assert.match(await agent('confirmo descarga'), /Hecho/);
  assert.equal(runs, 1);
});
