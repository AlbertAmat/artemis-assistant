// Users: who is talking on each speaker, and that one user's things stay theirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.js';
import { createSettings } from '../src/settings.js';
import { createVault } from '../src/crypto.js';
import { createPeople, userStore } from '../src/users.js';

const memory = () => {
  const data = {};
  return { data, get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
};
const temp = () => mkdtempSync(join(tmpdir(), 'users-'));

test('session by name or by buttons; else the speaker default; else nobody', () => {
  const store = memory();
  const clock = { now: 0 };
  const users = [{ id: 'a', name: 'Albert', pattern: 'UUUUDU' }, { id: 'm', name: 'Marta', pattern: '' }];
  const people = createPeople({ users, rooms: [{ id: 1 }, { id: 2, person: 'm' }], store, language: 'es', now: () => clock.now });
  assert.equal(people.current(1), null);
  assert.equal(people.current(2).name, 'Marta');
  assert.equal(people.command('soy alérgico a las nueces', 1), null, 'not a user name');
  assert.equal(people.command('Soy Albert', 1), 'Hola, Albert.');
  assert.equal(people.current(1).name, 'Albert');
  assert.equal(people.command('quién soy', 1), 'Eres Albert.');
  clock.now += 3600000;
  assert.equal(people.current(1).name, 'Albert', 'stays until logging out');
  assert.match(people.command('cerrar sesión', 1), /Sesión cerrada/);
  assert.equal(people.current(1), null);
  people.command('soy albert', 2);
  assert.equal(people.current(2).name, 'Albert');
  assert.match(people.command('cerrar sesión', 2), /de Marta/);

  const press = (keys, gap = 500) => [...keys].map((k) => { clock.now += gap; return people.press(1, k === 'U' ? 'volume_up_press' : 'volume_down_press'); }).at(-1);
  assert.equal(press('UUUUDU', 5000), null, 'too slow');
  assert.equal(press('UUUUU'), null);
  assert.equal(press('DU'), 'Hola, Albert.', 'extra presses before do not matter');
  assert.equal(people.press(1, 'action_press'), null);
});

test('patterns cannot be confused, and passwords never leave the server', () => {
  const vault = createVault('a-master-key-for-tests', join(temp(), 'salt'));
  const settings = createSettings({ MAIL_HOST: 'mail', MAIL_USER: 'owner', MAIL_PASSWORD: 'x' }, join(temp(), 'config.enc'), vault);
  const id = settings.saveUser({ name: 'Albert', pattern: 'UUUUDU', mailUser: 'al', mailPassword: 'secret' });
  assert.throws(() => settings.saveUser({ name: 'Marta', pattern: 'UUDU' }), /too close/);
  assert.throws(() => settings.saveUser({ name: 'albert' }), /already/);
  assert.ok(!JSON.stringify(settings.users()).includes('secret'));
  assert.equal(settings.configFor(settings.userList()[0]).mail.password, 'secret');
  settings.saveUser({ id, name: 'Albert', mailUser: 'other' });
  assert.equal(settings.userList()[0].mailPassword, '', 'another account needs its own password');
  settings.saveUser({ name: 'Marta' });
  const marta = settings.configFor(settings.userList()[1]);
  assert.ok(!marta.mail.user && !marta.mail.password, 'nobody inherits the owner mail');
});

test('each user has their own to-dos, notes and reminders; shopping and timers are shared', async () => {
  const vault = createVault('a-master-key-for-tests', join(temp(), 'salt'));
  const settings = createSettings({ ASSISTANT_MODE: 'commands' }, join(temp(), 'config.enc'), vault);
  settings.saveUser({ name: 'Albert' });
  settings.saveUser({ name: 'Marta' });
  const dir = temp();
  const server = createServer(settings, { stateFile: join(dir, 'state.enc'), logFile: join(dir, 'log.enc'), vault, setupCode: 'code1234' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, cookie) => fetch(base + path, { method: 'POST', headers: cookie ? { Cookie: cookie } : {}, body: JSON.stringify(body) });
  const cookie = (await post('/api/setup', { code: 'code1234', user: 'owner', password: 'a-long-password' })).headers.get('set-cookie').split(';')[0];
  const say = async (text) => (await (await post('/api/chat', { text }, cookie)).json()).answer;

  await say('soy albert');
  await say('apunta que mi pin es el del garaje');
  await say('añade llamar al banco a la lista de tareas');
  await say('recuérdame en 2 horas la cita');
  await say('añade leche a la lista de la compra');
  await say('soy marta');
  assert.doesNotMatch(await say('qué notas tengo'), /garaje/);
  assert.doesNotMatch(await say('qué hay en la lista de tareas'), /banco/);
  assert.doesNotMatch(await say('qué avisos tengo'), /cita/);
  assert.match(await say('qué hay en la lista de la compra'), /leche/);
  await say('cerrar sesión');
  assert.doesNotMatch(await say('qué notas'), /garaje/);
  await say('soy albert');
  assert.match(await say('mis notas'), /garaje/);
  assert.match(await say('qué avisos tengo'), /cita/);

  const [albert] = settings.userList();
  assert.equal((await post('/api/users/delete', { id: albert.id }, cookie)).status, 200);
  assert.doesNotMatch(await say('mis notas'), /garaje/);
  server.close();
  assert.equal(userStore(memory(), 'x').get('notes', 1), 1);
});
