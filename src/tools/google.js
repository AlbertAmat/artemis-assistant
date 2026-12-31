// The calendar tools answer from Google when that account is connected, from Nextcloud otherwise.
import { messages } from '../i18n.js';
import { stamp } from './nextcloud.js';

export function withGoogleCalendar(tools, config, google) {
  if (!google.configured) return tools;
  const say = messages(config.speech?.language);
  const date = { type: 'string', description: 'ISO 8601 with time zone' };
  const parse = (value) => {
    const d = new Date(value);
    if (!/(Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(d.getTime())) throw new Error(say.invalidDate);
    return d;
  };
  const nextcloud = (name) => tools.find((t) => t.name === name);
  const either = (name, run) => async (args) => (google.connected() || !nextcloud(name) ? run(args) : nextcloud(name).run(args));

  return [
    ...tools.filter((t) => t.name !== 'create_event' && t.name !== 'list_events'),
    {
      name: 'create_event',
      description: 'Creates an event in the calendar',
      parameters: { type: 'object', properties: { title: { type: 'string' }, start: date, minutes: { type: 'integer' } }, required: ['title', 'start'] },
      run: either('create_event', async ({ title, start, minutes = 60 }) => {
        const from = parse(start);
        await google.createEvent(String(title), from, new Date(from.getTime() + minutes * 60000));
        return say.eventCreated(title);
      }),
    },
    {
      name: 'list_events',
      description: 'Lists the events between two dates (times in UTC)',
      untrusted: true, // invitations are written by others
      parameters: { type: 'object', properties: { start: date, end: date }, required: ['start', 'end'] },
      run: either('list_events', async ({ start, end }) => {
        const events = await google.events(parse(start), parse(end));
        // The same shape as the CalDAV ones: "20270101T090000Z Title".
        return events.map((e) => `${e.start ? stamp(new Date(e.start)) : e.day.replaceAll('-', '')} ${e.title.replace(/\s+/g, ' ')}`).join('\n') || say.noEvents;
      }),
    },
  ];
}
