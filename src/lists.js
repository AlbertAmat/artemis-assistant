// Where the shopping and to-do lists live: in the encrypted state, or in a Nextcloud task list
// (CalDAV) so they can be read and ticked from a phone. The state then keeps a copy for the dashboard.
import { randomUUID } from 'node:crypto';
import { request } from './http.js';
import { messages } from './i18n.js';
import { stamp, escape } from './tools/nextcloud.js';

export const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const entities = (s) => s.replace(/&#13;/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const tag = (xml, name) => entities(xml.match(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`))?.[1] ?? '').trim();
const responses = (xml) => xml.split(/<(?:[\w-]+:)?response(?:\s[^>]*)?>/).slice(1);
const unescape = (s) => s.replace(/\\n/gi, ' ').replace(/\\([\\,;])/g, '$1');
const summaryOf = (ics) => unescape(ics.replace(/\r?\n[ \t]/g, '').match(/^SUMMARY(?:;[^:\n]*)?:(.*)$/m)?.[1]?.trim() ?? '');

/** The same task, ticked. */
export function completed(ics, date) {
  const lines = ics.split(/\r?\n/).filter((l) => !/^(?:STATUS|PERCENT-COMPLETE|COMPLETED)[:;]/.test(l));
  lines.splice(lines.indexOf('END:VTODO'), 0, 'STATUS:COMPLETED', 'PERCENT-COMPLETE:100', `COMPLETED:${stamp(date)}`);
  return lines.join('\r\n');
}

export function createLists({ nextcloud: nc = {}, speech }, { store, fetchFn, google }) {
  const say = messages(speech?.language);
  const names = { list_shopping: nc.shoppingList, list_todo: nc.todoList };
  /** A connected Google account holds the to-do list. */
  const onGoogle = (key) => key === 'list_todo' && Boolean(google?.connected());
  const synced = (key) => onGoogle(key) || Boolean(nc.url && nc.user && nc.password && names[key]);
  /** Where the list is kept now, to know when the local one has to be uploaded. */
  const place = (key) => (onGoogle(key) ? 'google' : names[key]);
  const headers = () => ({ Authorization: `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}` });
  const dav = (url, method, extra = {}, body) => request(url, {
    method, redirect: 'error', signal: AbortSignal.timeout(15000), headers: { ...headers(), ...extra }, ...(body && { body }),
  }, fetchFn);
  const addresses = new Map();

  /** The list is named as in the Tasks app; its address is looked up once. */
  async function address(key) {
    if (!addresses.has(key)) {
      const home = `${nc.url}/remote.php/dav/calendars/${encodeURIComponent(nc.user)}/`;
      const res = await dav(home, 'PROPFIND', { Depth: '1', 'Content-Type': 'application/xml' },
        '<d:propfind xmlns:d="DAV:"><d:prop><d:displayname/></d:prop></d:propfind>');
      const wanted = flat(names[key]);
      const found = responses(await res.text()).map((r) => ({ href: tag(r, 'href'), name: tag(r, 'displayname') }))
        .find((c) => flat(c.name) === wanted || flat(decodeURIComponent(c.href.split('/').filter(Boolean).pop() ?? '')) === wanted);
      if (!found) throw new Error(say.noTaskList(names[key]));
      addresses.set(key, new URL(found.href, home).href);
    }
    return addresses.get(key);
  }

  async function open(key) {
    if (onGoogle(key)) return google.tasks();
    const res = await dav(await address(key), 'REPORT', { Depth: '1', 'Content-Type': 'application/xml' },
      '<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop>'
      + '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO"/></c:comp-filter></c:filter></c:calendar-query>');
    return responses(await res.text()).map((r) => ({ href: tag(r, 'href'), etag: tag(r, 'getetag'), ics: tag(r, 'calendar-data') }))
      .filter((t) => t.ics && !/^(?:STATUS:(?:COMPLETED|CANCELLED)|COMPLETED[:;])/m.test(t.ics))
      .map((t) => ({ ...t, summary: summaryOf(t.ics) })).filter((t) => t.summary);
  }

  async function create(key, summary) {
    if (onGoogle(key)) return google.addTask(summary);
    const uid = randomUUID();
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//assistant//EN', 'BEGIN:VTODO', `UID:${uid}`,
      `DTSTAMP:${stamp(new Date())}`, `SUMMARY:${escape(summary)}`, 'STATUS:NEEDS-ACTION', 'END:VTODO', 'END:VCALENDAR', ''].join('\r\n');
    await dav(new URL(`${uid}.ics`, await address(key)).href, 'PUT', { 'Content-Type': 'text/calendar; charset=utf-8', 'If-None-Match': '*' }, ics);
  }

  const local = (key) => store.get(key, []);
  const keep = (key, items) => { if (JSON.stringify(items) !== JSON.stringify(local(key))) store.set(key, items); return items; };

  async function items(key) {
    if (!synced(key)) return local(key);
    let tasks = await open(key);
    // The first time, what was already on the local list is uploaded, so nothing is lost.
    if (store.get(`${key}_synced`) !== place(key)) {
      const there = new Set(tasks.map((t) => flat(t.summary)));
      const missing = local(key).filter((i) => !there.has(flat(i)));
      for (const item of missing) await create(key, item);
      store.set(`${key}_synced`, place(key));
      if (missing.length) tasks = await open(key);
    }
    return keep(key, tasks.map((t) => t.summary));
  }

  return {
    synced,
    items,
    async add(key, item) {
      if ((await items(key)).some((i) => flat(i) === flat(item))) return;
      if (synced(key)) await create(key, item);
      keep(key, [...local(key), item]);
    },
    /** Takes off exactly these: ticked in Nextcloud, never erased there. */
    async remove(key, gone) {
      if (onGoogle(key)) {
        for (const task of (await open(key)).filter((t) => gone.includes(t.summary))) await google.completeTask(task.id);
      } else if (synced(key)) {
        const base = await address(key);
        for (const task of (await open(key)).filter((t) => gone.includes(t.summary))) {
          await dav(new URL(task.href, base).href, 'PUT',
            { 'Content-Type': 'text/calendar; charset=utf-8', ...(task.etag && { 'If-Match': task.etag }) }, completed(task.ics, new Date()));
        }
      }
      keep(key, local(key).filter((i) => !gone.includes(i)));
    },
    /** Brings the dashboard copy up to date with what was done on the phone. */
    async refresh() {
      for (const key of Object.keys(names)) if (synced(key)) await items(key);
    },
  };
}
