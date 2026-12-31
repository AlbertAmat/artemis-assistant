import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGoogle } from '../src/google.js';
import { createLists } from '../src/lists.js';
import { withGoogleCalendar } from '../src/tools/google.js';

const config = { google: { clientId: 'id', clientSecret: 'secret' }, speech: { language: 'en' }, nextcloud: {} };
const memory = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) }; };

/** Google, with one event and one task. */
function fake() {
  const calls = [];
  let tasks = [{ id: 't1', title: 'Call the plumber', status: 'needsAction' }];
  const fetchFn = async (url, options) => {
    calls.push({ url, ...options });
    const json = (data) => new Response(JSON.stringify(data), { status: 200 });
    if (url.includes('oauth2')) return json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 });
    if (url.includes('/events') && options.method === 'GET') return json({ items: [{ summary: 'Dentist', start: { dateTime: '2027-01-02T10:00:00+01:00' } }, { summary: 'Holiday', start: { date: '2027-01-06' } }] });
    if (options.method === 'POST' && url.includes('/tasks')) tasks.push({ id: 't2', title: JSON.parse(options.body).title, status: 'needsAction' });
    if (options.method === 'PATCH') tasks = tasks.filter((t) => !url.endsWith(t.id));
    return json({ items: tasks });
  };
  return { calls, fetchFn };
}

test('Google: connect, read the calendar and keep the to-do list in Tasks', async () => {
  const { calls, fetchFn } = fake();
  const store = memory();
  const google = createGoogle(config, { store, fetchFn, pending: {} });
  const nextcloud = [{ name: 'list_events', run: async () => 'from nextcloud' }];
  const list = () => withGoogleCalendar(nextcloud, config, google).find((t) => t.name === 'list_events');
  const range = { start: '2027-01-01T00:00:00Z', end: '2027-01-07T00:00:00Z' };
  assert.equal(await list().run(range), 'from nextcloud');

  const url = new URL(google.authorizeUrl());
  assert.equal(url.searchParams.get('access_type'), 'offline');
  await assert.rejects(google.finish('http://127.0.0.1:8787/google?code=c&state=wrong'));
  await google.finish(`http://127.0.0.1:8787/google?code=c&state=${url.searchParams.get('state')}`);
  assert.equal(store.get('google').refresh, 'r');
  assert.equal(await list().run(range), '20270102T090000Z Dentist\n20270106 Holiday');
  assert.equal(list().untrusted, true);

  store.set('list_todo', ['Water the plants']);
  const lists = createLists(config, { store, fetchFn, google });
  assert.deepEqual(await lists.items('list_todo'), ['Call the plumber', 'Water the plants'], 'what was local is uploaded');
  await lists.remove('list_todo', ['Call the plumber']);
  assert.ok(calls.some((c) => c.method === 'PATCH' && JSON.parse(c.body).status === 'completed'), 'ticked, not deleted');
  assert.ok(!calls.some((c) => c.method === 'DELETE'));
  assert.equal(lists.synced('list_shopping'), false);
});
