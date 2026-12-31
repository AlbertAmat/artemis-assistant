import { randomUUID } from 'node:crypto';
import { request } from '../http.js';

const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, '\\n').replace(/[,;]/g, '\\$&');

function parseDate(value) {
  const d = new Date(value);
  if (!/(Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(d.getTime())) {
    throw new Error('Fecha no válida: usa ISO 8601 con zona, p. ej. 2027-01-05T10:00:00+01:00');
  }
  return d;
}

export function nextcloudTools({ nextcloud: nc }, { fetchFn }) {
  if (!nc.url || !nc.user || !nc.password) return [];
  const base = `${nc.url}/remote.php/dav/calendars/${encodeURIComponent(nc.user)}/${encodeURIComponent(nc.calendar)}/`;
  const auth = `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}`;
  const date = { type: 'string', description: 'ISO 8601 con zona horaria' };

  return [
    {
      name: 'create_event',
      description: 'Crea un evento en el calendario de Nextcloud',
      parameters: { type: 'object', properties: { title: { type: 'string' }, start: date, minutes: { type: 'integer' } }, required: ['title', 'start'] },
      async run({ title, start, minutes = 60 }) {
        const from = parseDate(start);
        const uid = randomUUID();
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//asistente//ES', 'BEGIN:VEVENT', `UID:${uid}`,
          `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(from)}`, `DTEND:${stamp(new Date(from.getTime() + minutes * 60000))}`,
          `SUMMARY:${escape(title)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
        await request(`${base}${uid}.ics`, {
          method: 'PUT', headers: { Authorization: auth, 'Content-Type': 'text/calendar; charset=utf-8', 'If-None-Match': '*' }, body: ics,
        }, fetchFn);
        return `Evento "${title}" creado.`;
      },
    },
    {
      name: 'list_events',
      description: 'Lista los eventos entre dos fechas (horas en UTC)',
      parameters: { type: 'object', properties: { start: date, end: date }, required: ['start', 'end'] },
      async run({ start, end }) {
        const range = `start="${stamp(parseDate(start))}" end="${stamp(parseDate(end))}"`;
        const body = `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
<d:prop><c:calendar-data><c:expand ${range}/></c:calendar-data></d:prop>
<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range ${range}/></c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;
        const res = await request(base, { method: 'REPORT', headers: { Authorization: auth, Depth: '1', 'Content-Type': 'application/xml' }, body }, fetchFn);
        const events = (await res.text()).split('BEGIN:VEVENT').slice(1).map((e) =>
          `${e.match(/^DTSTART[^:\n]*:(\S+)/m)?.[1]} ${e.match(/^SUMMARY[^:\n]*:(.*)$/m)?.[1]?.trim()}`);
        return events.sort().join('\n') || 'No hay eventos.';
      },
    },
  ];
}
