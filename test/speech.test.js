import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { loadConfig } from '../src/config.js';
import { Confirmations } from '../src/confirm.js';
import { startEngines } from '../src/voice/engines.js';
import { createAgent } from '../src/agent.js';

test('language and voice: a voice from another language is not used', () => {
  assert.deepEqual(loadConfig({}).speech, { language: 'es', voice: 'es_ES-davefx-medium' });
  assert.deepEqual(loadConfig({ LANGUAGE_CODE: 'ca', PIPER_VOICE: 'es_MX-ald-medium' }).speech, { language: 'ca', voice: 'ca_ES-upc_ona-medium' });
  assert.equal(loadConfig({ LANGUAGE: 'en_US:en' }).speech.language, 'es');
});

test('engines: restarted only when something changes', async () => {
  const started = [];
  const spawnFn = (_cmd, args) => {
    const child = new EventEmitter();
    child.kill = () => setImmediate(() => child.emit('close'));
    started.push(args.join(' '));
    return child;
  };
  const engines = startEngines({}, console, { spawnFn });
  const es = { language: 'es', voice: 'es_ES-davefx-medium' };
  engines.update(es);
  engines.update(es);
  assert.equal(started.length, 2);
  engines.update({ ...es, voice: 'es_MX-ald-medium' });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(started.length, 3);
  assert.match(started[2], /wyoming_piper .*es_MX-ald-medium/);
});

test('confirmation in Catalan and English', async () => {
  const c = new Confirmations();
  c.create('x', async () => {});
  assert.equal(await c.fromText('Cancel·la.'), 'Cancelado.');
  c.create('x', async () => {});
  assert.match(await c.fromText('Confirm'), /Hecho/);
});

test('thinking mode: off unless enabled on the web', async () => {
  const sent = [];
  const fetchFn = async (_url, { body }) => { sent.push(JSON.parse(body)); return Response.json({ message: { role: 'assistant', content: 'ok' } }); };
  for (const env of [{}, { OLLAMA_THINK: 'on' }]) {
    await createAgent({ config: loadConfig(env), tools: [], confirmations: new Confirmations(), fetchFn })('hola');
  }
  assert.equal(sent[0].think, false);
  assert.ok(!('think' in sent[1]));
});
