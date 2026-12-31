import { request } from '../http.js';
import { messages } from '../i18n.js';
import { parts } from '../time.js';

const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const decode = (s) => s.replace(/&#13;/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Days from today to the next birthday in "19900131", "1990-01-31" or "--0131"; null if unreadable. */
export function daysToBirthday(value, today) {
  const found = String(value ?? '').match(/^(?:\d{4}|--)-?(\d\d)-?(\d\d)/);
  if (!found) return null;
  const [month, day] = [Number(found[1]) - 1, Number(found[2])];
  const start = Date.UTC(today.year, today.month - 1, today.day);
  let next = Date.UTC(today.year, month, day);
  if (next < start) next = Date.UTC(today.year + 1, month, day);
  return Math.round((next - start) / 86400000);
}

export function contactTools({ nextcloud: nc, callAskLine, speech, timezone }, { fetchFn, confirmations, dial, now = Date.now }) {
  if (!nc.url || !nc.user || !nc.password) return [];
  const say = messages(speech?.language);
  const url = `${nc.url}/remote.php/dav/addressbooks/users/${encodeURIComponent(nc.user)}/contacts/`;
  const auth = `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}`;
  const byName = (name) => `<c:prop-filter name="FN"><c:text-match collation="i;unicode-casemap" match-type="contains">${xml(name)}</c:text-match></c:prop-filter>`;
  async function search(name, { filter = byName(name), limit = 5 } = {}) {
    const body = `<?xml version="1.0"?><c:addressbook-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">
<d:prop><c:address-data/></d:prop>
<c:filter>${filter}</c:filter>
</c:addressbook-query>`;
    const res = await request(url, { method: 'REPORT', headers: { Authorization: auth, Depth: '1', 'Content-Type': 'application/xml' }, body }, fetchFn);
    const cards = decode(await res.text()).split('BEGIN:VCARD').slice(1, limit + 1);
    const field = (card, key) => [...card.replace(/\r?\n[ \t]/g, '').matchAll(new RegExp(`^(?:[\\w-]+\\.)?${key}(?:;[^:\\n]*)?:(.+)$`, 'gmi'))]
      .map((m) => m[1].trim().slice(0, 100));
    return cards.map((card) => ({ name: field(card, 'FN')[0], phones: field(card, 'TEL'), emails: field(card, 'EMAIL'), birthday: field(card, 'BDAY')[0] }));
  }

  const parameters = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
  return [{
    name: 'find_contact',
    description: 'Finds the phone number and email of a contact by name',
    parameters,
    async run({ name }) {
      if (!String(name ?? '').trim()) return say.missingName;
      const found = await search(name);
      return found.map((c) => say.contactLine(c.name, c.phones.join(', ') || '-', c.emails.join(', ') || '-')).join('\n') || say.notFound;
    },
  }, {
    name: 'call_contact',
    description: 'Phones a contact. Asks for confirmation before dialling.',
    parameters: {
      ...parameters,
      properties: { ...parameters.properties, line: { type: 'string', enum: ['mine', 'server'], description: 'Only if the user says which phone to use: their own ("mine") or the server one' } },
    },
    // The number always comes from the address book, never from the LLM.
    async run({ name, line }) {
      if (!String(name ?? '').trim()) return say.missingName;
      const found = (await search(name)).filter((c) => c.phones.length);
      const exact = found.filter((c) => c.name.toLowerCase() === String(name).trim().toLowerCase());
      const matches = exact.length ? exact : found;
      if (!matches.length) return { final: say.noPhone(name) };
      if (matches.length > 1) return { final: say.whichContact(matches.map((c) => c.name).join(', ')), ask: 'which' };
      const [contact] = matches;
      const number = contact.phones[0].replace(/[^+\d]/g, '');
      if (!/^\+?\d{3,15}$/.test(number)) return { final: say.badContactNumber };
      const chosen = ['mine', 'server'].includes(line) ? line : undefined;
      if (callAskLine && !chosen) return { final: say.askLine(contact.name), ask: 'line' };
      const via = say.via[chosen] ?? '';
      confirmations.create(say.callSummary(contact.name, number, via), async () => dial(number, chosen));
      return { final: say.askCall(contact.name, via) };
    },
  }, {
    name: 'birthdays',
    description: 'Birthdays in the next days, or the one of a contact',
    untrusted: true,
    parameters: { type: 'object', properties: { name: { type: 'string' }, days: { type: 'integer' } } },
    async run({ name, days = 30 } = {}) {
      const today = parts(new Date(now()), timezone);
      const found = name ? await search(name) : await search('', { filter: '<c:prop-filter name="BDAY"/>', limit: 500 });
      const list = found.map((c) => ({ name: c.name, days: daysToBirthday(c.birthday, today) }))
        .filter((c) => c.days !== null && (name || c.days <= days)).sort((a, b) => a.days - b.days).slice(0, 8);
      return list.map((c) => say.birthdayLine(c.name, c.days)).join('\n') || say.noBirthdays;
    },
  }];
}
