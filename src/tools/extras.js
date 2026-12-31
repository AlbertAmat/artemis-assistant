import { request } from '../http.js';
import { messages } from '../i18n.js';

const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const clean = (s) => s.replace(/<!\[CDATA\[|\]\]>|<[^>]*>/g, '').trim();

export function newsTools({ news, speech }, { fetchFn }) {
  if (!news.feeds.length) return [];
  const say = messages(speech?.language);
  return [{
    name: 'news',
    description: 'Cybersecurity news headlines',
    untrusted: true,
    parameters: { type: 'object', properties: {} },
    async run() {
      const all = await Promise.all(news.feeds.map(async (url) => {
        try {
          const body = await (await request(url, {}, fetchFn)).text();
          return body.split(/<(?:item|entry)[\s>]/).slice(1, 6).map((i) => clean(i.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '')).filter(Boolean);
        } catch { return [say.feedFailed(url)]; }
      }));
      return all.flat().join('\n') || say.noNews;
    },
  }];
}

export function fileTools({ nextcloud: nc, speech }, { fetchFn }) {
  if (!nc.url || !nc.user || !nc.password) return [];
  const say = messages(speech?.language);
  const auth = `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}`;
  return [{
    name: 'search_files',
    description: 'Searches files and photos in Nextcloud by name',
    untrusted: true,
    parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    async run({ name }) {
      const body = `<?xml version="1.0"?><d:searchrequest xmlns:d="DAV:"><d:basicsearch>
<d:select><d:prop><d:displayname/></d:prop></d:select>
<d:from><d:scope><d:href>/files/${xml(nc.user)}</d:href><d:depth>infinity</d:depth></d:scope></d:from>
<d:where><d:like><d:prop><d:displayname/></d:prop><d:literal>%${xml(name)}%</d:literal></d:like></d:where>
<d:limit><d:nresults>10</d:nresults></d:limit></d:basicsearch></d:searchrequest>`;
      const res = await request(`${nc.url}/remote.php/dav/`, { method: 'SEARCH', headers: { Authorization: auth, 'Content-Type': 'text/xml' }, body }, fetchFn);
      const hits = [...(await res.text()).matchAll(/<d:href>([^<]+)<\/d:href>/g)].map((m) => decodeURIComponent(m[1]).split(`/files/${nc.user}/`)[1]);
      return hits.filter(Boolean).join('\n') || say.notFound;
    },
  }];
}

export function briefingTool(tools) {
  const parts = ['weather', 'list_events', 'birthdays', 'unread_mail', 'news'].map((n) => tools.find((t) => t.name === n)).filter(Boolean);
  if (!parts.length) return [];
  return [{
    name: 'daily_briefing',
    description: 'Daily briefing: weather, calendar, birthdays, unread mail and news',
    untrusted: true,
    parameters: { type: 'object', properties: {} },
    async run() {
      const day = new Date().setHours(0, 0, 0, 0);
      const args = { start: new Date(day).toISOString(), end: new Date(day + 86400000).toISOString() };
      const out = await Promise.all(parts.map((t) => t.run(args).then((r) => `## ${t.name}\n${r}`, (e) => `## ${t.name}: ${e.message}`)));
      return out.join('\n');
    },
  }];
}
