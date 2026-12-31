import { randomUUID } from 'node:crypto';
import { request } from '../http.js';

const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const clean = (s) => s.replace(/<!\[CDATA\[|\]\]>|<[^>]*>/g, '').trim();

export function reminderTools(_config, { store, now = Date.now, confirmations }) {
  return [{
    name: 'remind',
    description: 'Crea un aviso o temporizador dentro de N minutos',
    parameters: { type: 'object', properties: { text: { type: 'string' }, minutes: { type: 'number' } }, required: ['text', 'minutes'] },
    async run({ text, minutes }) {
      if (!(minutes > 0 && minutes <= 525600)) return 'Minutos no válidos.';
      store.set('reminders', [...store.get('reminders', []), { id: randomUUID(), text: String(text), at: now() + minutes * 60000 }]);
      return `Aviso creado para dentro de ${minutes} minutos.`;
    },
  }, {
    name: 'list_reminders',
    description: 'Lista los avisos y temporizadores pendientes',
    parameters: { type: 'object', properties: {} },
    async run() {
      const all = [...store.get('reminders', [])].sort((a, b) => a.at - b.at);
      return all.map((r) => `${r.text}: faltan ${Math.max(1, Math.round((r.at - now()) / 60000))} min`).join('\n') || 'No hay avisos pendientes.';
    },
  }, {
    name: 'cancel_reminders',
    description: 'Borra todos los avisos y temporizadores. Pide confirmación.',
    parameters: { type: 'object', properties: {} },
    async run() {
      const ids = store.get('reminders', []).map((r) => r.id);
      if (!ids.length) return { final: 'No hay avisos pendientes.' };
      // Solo se borran los que había al preguntar.
      confirmations.create(`Borrar ${ids.length} avisos`, async () => store.set('reminders', store.get('reminders', []).filter((r) => !ids.includes(r.id))));
      return { final: `¿Borro ${ids.length === 1 ? 'el aviso pendiente' : `los ${ids.length} avisos pendientes`}? Di "confirmo" o "cancela".` };
    },
  }];
}

export function newsTools({ news }, { fetchFn }) {
  if (!news.feeds.length) return [];
  return [{
    name: 'news',
    description: 'Titulares de noticias de ciberseguridad',
    untrusted: true,
    parameters: { type: 'object', properties: {} },
    async run() {
      const all = await Promise.all(news.feeds.map(async (url) => {
        try {
          const body = await (await request(url, {}, fetchFn)).text();
          return body.split(/<(?:item|entry)[\s>]/).slice(1, 6).map((i) => clean(i.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '')).filter(Boolean);
        } catch { return [`(no se pudo leer ${url})`]; }
      }));
      return all.flat().join('\n') || 'Sin noticias.';
    },
  }];
}

export function fileTools({ nextcloud: nc }, { fetchFn }) {
  if (!nc.url || !nc.user || !nc.password) return [];
  const auth = `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}`;
  return [{
    name: 'search_files',
    description: 'Busca ficheros y fotos en Nextcloud por nombre',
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
      return hits.filter(Boolean).join('\n') || 'No encontrado.';
    },
  }];
}

export function briefingTool(tools) {
  const parts = ['list_events', 'unread_mail', 'news'].map((n) => tools.find((t) => t.name === n)).filter(Boolean);
  if (!parts.length) return [];
  return [{
    name: 'daily_briefing',
    description: 'Resumen del día: agenda, correos sin leer y noticias',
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
