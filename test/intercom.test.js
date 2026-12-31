// Several speakers: orders act where they are said, announcements and walkie-talkie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/voice/house.js';
import { createIntercom } from '../src/voice/intercom.js';
import { intercomTools } from '../src/tools/intercom.js';
import { runCommand } from '../src/commands/index.js';
import { loadConfig } from '../src/config.js';

const fake = () => {
  const log = [];
  return {
    log, status: { connected: true },
    say: async (text) => log.push(`say ${text}`),
    relay: async (pcm, intro) => log.push(`relay ${intro} ${pcm}`),
    player: { play: () => log.push('play'), stop: () => log.push('stop'), volume: () => log.push('volume') },
  };
};

const setup = () => {
  const config = loadConfig({ ECHO_ADDRESS: 'a', ECHO_NAME: 'Salón', SPEAKER_2_ADDRESS: 'b', SPEAKER_2_NAME: 'Cocina' });
  const [salon, kitchen] = [fake(), fake()];
  const house = createHouse(config.voice.speakers.map((s, i) => ({ ...s, satellite: [salon, kitchen][i] })));
  const clock = { now: 0 };
  const intercom = createIntercom(house, { language: 'es', now: () => clock.now });
  const tools = intercomTools(config, { house: () => house, intercom: () => intercom });
  const say = (text, from) => house.run(from, () => runCommand(text, { tools, timeZone: 'Europe/Madrid', actions: [] }));
  return { house, intercom, salon, kitchen, clock, say };
};

test('orders act on the speaker that heard them', async () => {
  const { house, salon, kitchen } = setup();
  house.run('Cocina', () => house.player.play([]));
  await house.run('Salón', () => house.say('aquí'));
  await house.say('a todos');
  assert.deepEqual(kitchen.log, ['play', 'say a todos']);
  assert.deepEqual(salon.log, ['say aquí', 'say a todos']);
});

test('announcements go to one room or to the others', async () => {
  const { salon, kitchen, say } = setup();
  assert.match(await say('anuncia en la cocina que la cena está lista', 'Salón'), /Cocina/);
  await say('anuncia que nos vamos', 'Cocina');
  assert.deepEqual(kitchen.log, ['say la cena está lista']);
  assert.deepEqual(salon.log, ['say nos vamos']);
  assert.match(await say('anuncia en el garaje que hola', 'Salón'), /garaje.*Salón, Cocina/);
});

test('walkie-talkie: the voice goes to the other room, back and forth, until hanging up', async () => {
  const { intercom, salon, kitchen, clock, say } = setup();
  assert.equal(await intercom.relay('Salón', 'hola', 'v0'), false, 'no call yet');
  assert.equal(await say('habla con la cocina', 'Salón'), 'Habla.');
  assert.ok(intercom.waiting('Salón'));
  assert.ok(await intercom.relay('Salón', 'la cena', 'v1'));
  assert.ok(!intercom.waiting('Salón'));
  assert.ok(await intercom.relay('Cocina', 'ya voy', 'v2'));
  assert.deepEqual(kitchen.log, ['relay Desde Salón: v1']);
  assert.deepEqual(salon.log, ['relay Desde Cocina: v2']);
  assert.ok(await intercom.relay('Salón', 'Cuelga.', 'v3'));
  assert.equal(kitchen.log.at(-1), 'say Llamada terminada.');
  assert.equal(await intercom.relay('Cocina', 'qué hora es', 'v4'), false);

  await say('habla con la cocina', 'Salón');
  clock.now += 61000;
  assert.equal(await intercom.relay('Salón', 'tarde', 'v5'), false, 'a call expires');
  await say('habla con la cocina', 'Salón');
  intercom.hangUp('Salón');
  assert.equal(await intercom.relay('Cocina', 'hola', 'v6'), false, 'silence hangs up');
});
