import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Confirmations } from '../src/confirm.js';
import { contactTools } from '../src/tools/contacts.js';
import { createAgent } from '../src/agent.js';
import { loadConfig } from '../src/config.js';

test('contactos: busca por nombre y extrae teléfono y correo', async () => {
  const card = 'BEGIN:VCARD\r\nFN:Ana Prueba\r\nitem1.TEL;TYPE=CELL:+34 600000000\r\nEMAIL:ana@example.com\r\nEND:VCARD';
  let sent;
  const fetchFn = async (_u, o) => { sent = o.body; return new Response(card); };
  const [tool] = contactTools({ nextcloud: { url: 'http://nc', user: 'u', password: 'p' } }, { fetchFn });
  assert.equal(await tool.run({ name: 'Ana <x>' }), 'Ana Prueba | tel: +34 600000000 | correo: ana@example.com');
  assert.ok(!sent.includes('<x>'));
});

test('llamada: no marca hasta confirmar y el número sale de la libreta', async () => {
  const card = 'BEGIN:VCARD\r\nFN:Mamá\r\nTEL:+34 600 00 00 00\r\nEND:VCARD';
  const dialed = [];
  const confirmations = new Confirmations();
  const [, call] = contactTools({ nextcloud: { url: 'http://nc', user: 'u', password: 'p' } },
    { fetchFn: async () => new Response(card), confirmations, dial: (n) => dialed.push(n) });
  assert.match((await call.run({ name: 'mamá' })).final, /¿Llamo a Mamá/);
  assert.deepEqual(dialed, []);
  await confirmations.fromText('Confirmo');
  assert.deepEqual(dialed, ['+34600000000']);
});

test('llamada: pregunta con qué móvil si se activa en la web', async () => {
  const dialled = [];
  const confirmations = new Confirmations();
  const vcard = 'BEGIN:VCARD\nFN:Ana\nTEL:600111222\nEND:VCARD';
  const tools = contactTools(loadConfig({ NEXTCLOUD_URL: 'http://nc', NEXTCLOUD_USER: 'u', NEXTCLOUD_APP_PASSWORD: 'p', CALL_ASK_LINE: 'on' }),
    { fetchFn: async () => new Response(vcard), confirmations, dial: (number, line) => dialled.push([number, line]) });
  const agent = createAgent({ config: loadConfig({ ASSISTANT_MODE: 'commands' }), confirmations, tools });
  for (const [answer, line] of [['el del servidor', 'servidor'], ['con el mío', 'mio']]) {
    assert.match(await agent('llama a Ana'), /con tu móvil o con el del servidor\?/);
    assert.equal(confirmations.current(), null);
    assert.match(await agent(answer), /Di "confirmo"/);
    assert.equal(dialled.length, 0);
    await agent('confirmo');
    assert.deepEqual(dialled.splice(0), [['600111222', line]]);
  }
  await agent('llama a Ana');
  assert.equal(await agent('cancela'), 'Vale.');
  assert.equal(confirmations.current(), null);
  assert.match(await agent('llama a Ana con mi móvil'), /Di "confirmo"/);
});
