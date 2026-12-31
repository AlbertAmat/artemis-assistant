import { request } from '../http.js';

const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const decode = (s) => s.replace(/&#13;/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export function contactTools({ nextcloud: nc, callAskLine }, { fetchFn, confirmations, dial }) {
  if (!nc.url || !nc.user || !nc.password) return [];
  const url = `${nc.url}/remote.php/dav/addressbooks/users/${encodeURIComponent(nc.user)}/contacts/`;
  const auth = `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}`;
  async function search(name) {
      const body = `<?xml version="1.0"?><c:addressbook-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">
<d:prop><c:address-data/></d:prop>
<c:filter><c:prop-filter name="FN"><c:text-match collation="i;unicode-casemap" match-type="contains">${xml(name)}</c:text-match></c:prop-filter></c:filter>
</c:addressbook-query>`;
      const res = await request(url, { method: 'REPORT', headers: { Authorization: auth, Depth: '1', 'Content-Type': 'application/xml' }, body }, fetchFn);
      const cards = decode(await res.text()).split('BEGIN:VCARD').slice(1, 6);
      const field = (card, key) => [...card.replace(/\r?\n[ \t]/g, '').matchAll(new RegExp(`^(?:[\\w-]+\\.)?${key}(?:;[^:\\n]*)?:(.+)$`, 'gmi'))]
        .map((m) => m[1].trim().slice(0, 100));
      return cards.map((card) => ({ name: field(card, 'FN')[0], phones: field(card, 'TEL'), emails: field(card, 'EMAIL') }));
  }

  const parameters = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
  return [{
    name: 'find_contact',
    description: 'Busca el teléfono y el correo de un contacto por su nombre',
    parameters,
    async run({ name }) {
      if (!String(name ?? '').trim()) return 'Falta el nombre.';
      const found = await search(name);
      return found.map((c) => `${c.name} | tel: ${c.phones.join(', ') || '-'} | correo: ${c.emails.join(', ') || '-'}`).join('\n') || 'No encontrado.';
    },
  }, {
    name: 'call_contact',
    description: 'Llama por teléfono a un contacto. Pide confirmación antes de marcar.',
    parameters: {
      ...parameters,
      properties: { ...parameters.properties, line: { type: 'string', enum: ['mio', 'servidor'], description: 'Solo si el usuario dice con qué móvil llamar: el suyo ("mio") o el del servidor' } },
    },
    // El número sale siempre de la libreta, nunca del LLM.
    async run({ name, line }) {
      if (!String(name ?? '').trim()) return 'Falta el nombre.';
      const found = (await search(name)).filter((c) => c.phones.length);
      const exact = found.filter((c) => c.name.toLowerCase() === String(name).trim().toLowerCase());
      const matches = exact.length ? exact : found;
      if (!matches.length) return { final: `No tengo ningún teléfono para ${name}.` };
      if (matches.length > 1) return { final: `Hay varios: ${matches.map((c) => c.name).join(', ')}. ¿A cuál llamo?` };
      const [contact] = matches;
      const number = contact.phones[0].replace(/[^+\d]/g, '');
      if (!/^\+?\d{3,15}$/.test(number)) return { final: 'El número de ese contacto no es válido.' };
      if (callAskLine && !['mio', 'servidor'].includes(line)) return { final: `¿Llamo a ${contact.name} con tu móvil o con el del servidor?` };
      const via = { mio: ' con tu móvil', servidor: ' con el móvil del servidor' }[line] ?? '';
      confirmations.create(`Llamar a ${contact.name} (${number})${via}`, async () => dial(number, via ? line : undefined));
      return { final: `¿Llamo a ${contact.name}${via}? Di "confirmo" o "cancela".` };
    },
  }];
}
