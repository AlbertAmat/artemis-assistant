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

test('the administrator sees only who the users are; patterns cannot be confused', () => {
  const vault = createVault('a-master-key-for-tests', join(temp(), 'salt'));
  const settings = createSettings({ MAIL_HOST: 'mail', MAIL_USER: 'house', MAIL_PASSWORD: 'x', NTFY_URL: 'http://n', NTFY_TOPIC: 'house' }, join(temp(), 'config.enc'), vault);
  const al = settings.saveUser({ name: 'Albert', login: { salt: 's', hash: 'h' } }, 'owner');
  const marta = settings.saveUser({ name: 'Marta' }, 'owner');
  assert.throws(() => settings.saveUser({ name: 'albert' }, 'owner'), /already/);
  assert.throws(() => settings.saveUser({ id: marta, name: 'owner' }, 'owner'), /administrator/);
  settings.saveProfile(al, { pattern: 'UUUUDU', mailUser: 'al', mailPassword: 'secret', ntfyTopic: 'al-phone' });
  assert.throws(() => settings.saveProfile(marta, { pattern: 'UUDU' }), /too close/);
  assert.deepEqual(Object.keys(settings.users()[0]), ['id', 'name', 'owner']);
  assert.ok(!JSON.stringify(settings.profile(al)).includes('secret'));

  const user = () => settings.userList()[0];
  assert.equal(settings.configFor(user()).mail.password, 'secret');
  assert.equal(settings.configFor(user()).ntfy.topic, 'al-phone');
  const other = settings.configFor(settings.userList()[1]);
  assert.ok(!other.mail.user && !other.mail.password && !other.ntfy.topic, 'nobody inherits the household accounts or phone');
  settings.saveProfile(al, { mailUser: 'al', mailHost: 'elsewhere.example' });
  assert.equal(user().mailPassword, '', 'a password is never sent to another server');
  settings.saveProfile(al, { mailUser: 'al', mailPassword: 'again' });
  settings.saveUser({ id: al, name: 'Albert', login: { salt: 's', hash: 'new' } }, 'owner');
  assert.equal(user().mailPassword, '', 'a password reset disconnects the accounts');
});

test('web accounts: each one has their own things, and only the administrator administers', async (t) => {
  const vault = createVault('a-master-key-for-tests', join(temp(), 'salt'));
  const settings = createSettings({ ASSISTANT_MODE: 'commands' }, join(temp(), 'config.enc'), vault);
  const dir = temp();
  const server = createServer(settings, { stateFile: join(dir, 'state.enc'), logFile: join(dir, 'log.enc'), vault, setupCode: 'code1234' });
  t.after(() => { server.closeAllConnections(); server.close(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (cookie, path, body) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: cookie ? { Cookie: cookie } : {}, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const owner = (await call(null, '/api/setup', { code: 'code1234', user: 'owner', password: 'a-long-password' })).cookie;
  assert.equal((await call(owner, '/api/users', { name: 'Marta' })).status, 400, 'needs a first password');
  assert.equal((await call(owner, '/api/users', { name: 'Marta', password: 'short' })).status, 400);
  assert.equal((await call(owner, '/api/users', { name: 'Marta', password: 'marta-password-1' })).status, 200);
  await call(owner, '/api/users', { name: 'Pau', password: 'pau-password-123' });
  const marta = (await call(null, '/api/login', { user: 'marta', password: 'marta-password-1' })).cookie;
  const pau = (await call(null, '/api/login', { user: 'Pau', password: 'pau-password-123' })).cookie;
  assert.equal((await call(marta, '/api/me')).data.admin, false);

  for (const [path, body] of [['/api/settings'], ['/api/settings', { TZ: 'UTC' }], ['/api/users'], ['/api/users', { name: 'X' }], ['/api/apis'], ['/api/echo'], ['/api/test', {}], ['/api/echo/sip', {}]]) {
    assert.equal((await call(marta, path, body)).status, 403, path);
  }
  const say = async (cookie, text) => (await call(cookie, '/api/chat', { text })).data.answer;
  await say(marta, 'apunta que mi pin es el del garaje');
  await say(marta, 'recuérdame en 2 horas la cita');
  await say(marta, 'añade leche a la lista de la compra');
  assert.doesNotMatch(await say(pau, 'soy marta'), /Hola, Marta/, 'the web login decides who you are');
  for (const who of [pau, owner]) {
    assert.doesNotMatch(await say(who, 'qué notas tengo'), /garaje/);
    const seen = JSON.stringify([(await call(who, '/api/dashboard')).data, (await call(who, '/api/log')).data]);
    assert.ok(!seen.includes('garaje') && !seen.includes('cita'), 'neither on the dashboard nor in the activity');
  }
  const mine = (await call(marta, '/api/dashboard')).data;
  assert.equal(mine.lists.notes.length, 1);
  assert.deepEqual(mine.lists.list_shopping, ['leche']);
  assert.match(JSON.stringify((await call(marta, '/api/log')).data), /garaje/);
  const reminder = mine.reminders[0].id;
  assert.equal((await call(pau, '/api/dashboard/action', { type: 'delete', list: 'reminders', id: reminder })).status, 400);
  assert.equal((await call(marta, '/api/profile', { pattern: 'UUUU' })).status, 200);

  assert.equal((await call(marta, '/api/password', { current: 'wrong', next: 'another-password-1' })).status, 400);
  assert.equal((await call(marta, '/api/password', { current: 'marta-password-1', next: 'another-password-1' })).status, 200);
  assert.equal((await call(null, '/api/login', { user: 'Marta', password: 'another-password-1' })).status, 200);

  const id = (await call(marta, '/api/me')).data.userId;
  await call(owner, '/api/users/delete', { id });
  assert.equal((await call(marta, '/api/me')).status, 401, 'signed out at once');
  assert.equal(userStore(memory(), 'x').get('notes', 1), 1);
});

test('permissions: an integration can be off, shared or their own, and taken from one person', () => {
  const vault = createVault('a-master-key-for-tests', join(temp(), 'salt'));
  const env = { MAIL_HOST: 'mail', MAIL_USER: 'house', MAIL_PASSWORD: 'x', NEXTCLOUD_URL: 'http://cloud', NEXTCLOUD_USER: 'house', NEXTCLOUD_APP_PASSWORD: 'y', NEXTCLOUD_TODO_LIST: 'Ours', HOMEASSISTANT_URL: 'http://ha', PLEX_URL: 'http://plex' };
  const settings = createSettings(env, join(temp(), 'config.enc'), vault);
  const kid = settings.saveUser({ name: 'Pau' }, 'owner');
  const user = () => settings.userList()[0];
  assert.equal(settings.configFor(user()).homeAssistant.url, 'http://ha');
  assert.ok(!settings.configFor(user()).mail.user, 'their own by default');

  settings.saveAccess({ modes: { nextcloud: 'shared', mail: 'off' }, blocked: { [kid]: ['homeassistant'], guest: ['plex'] } });
  const cfg = settings.configFor(user());
  assert.ok(!cfg.mail.host && !cfg.mail.password);
  assert.equal(cfg.nextcloud.user, 'house');
  assert.ok(!cfg.nextcloud.todoList, 'sharing the account does not share to-dos');
  assert.ok(!cfg.homeAssistant.url);
  assert.equal(cfg.plex.url, 'http://plex');
  assert.equal(settings.guestConfig().homeAssistant.url, 'http://ha');
  assert.ok(!settings.guestConfig().plex.url);
  assert.equal(settings.config().plex.url, 'http://plex', 'the administrator keeps everything');
  assert.throws(() => settings.saveAccess({ modes: { plex: 'own' } }), /mode/);
});
