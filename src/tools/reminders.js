import { randomUUID } from 'node:crypto';
import { messages } from '../i18n.js';
import { nextRepeat } from '../time.js';

const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function reminderTools(config, { store, now = Date.now, confirmations, alarms, house, user }) {
  const say = messages(config.speech?.language);
  const all = () => store.get('reminders', []);
  // A reminder of one user is hidden from the others; timers and alarms belong to the house.
  const mine = () => all().filter((r) => !r.user || r.user === user);
  const named = (name) => mine().filter((r) => !name || flat(`${r.name ?? ''} ${r.text}`).includes(flat(name)));
  const label = (r) => (r.name ? `${r.text} ${r.name}` : r.text);
  return [{
    name: 'remind',
    description: 'Creates a timer, alarm or reminder. Use "minutes" from now, or "repeat" for a recurring one.',
    parameters: {
      type: 'object', required: ['text'],
      properties: {
        text: { type: 'string' }, minutes: { type: 'number' }, kind: { type: 'string', enum: ['timer', 'alarm', 'reminder'] }, name: { type: 'string' },
        repeat: { type: 'object', description: 'days: 0 (Sunday) to 6', properties: { days: { type: 'array', items: { type: 'integer' } }, hour: { type: 'integer' }, minute: { type: 'integer' } } },
      },
    },
    async run({ text, minutes, kind = 'reminder', name, repeat }) {
      let at = now() + minutes * 60000;
      if (repeat) {
        const valid = Array.isArray(repeat.days) && repeat.days.length && repeat.hour >= 0 && repeat.hour < 24 && repeat.minute >= 0 && repeat.minute < 60;
        const next = valid && nextRepeat(new Date(now()), repeat, config.timezone);
        if (!next) return say.invalidMinutes;
        at = next.getTime();
      } else if (!(minutes > 0 && minutes <= 525600)) return say.invalidMinutes;
      const speaker = house?.().origin();
      store.set('reminders', [...all(), { id: randomUUID(), text: String(text), kind, ...(name && { name: String(name) }), ...(repeat && { repeat }), ...(speaker && { speaker }), ...(user && kind === 'reminder' && { user }), created: now(), at }]);
      return say.reminderCreated(Math.round((at - now()) / 60000));
    },
  }, {
    name: 'list_reminders',
    description: 'Lists the pending reminders, alarms and timers, optionally only those with a name',
    parameters: { type: 'object', properties: { name: { type: 'string' } } },
    async run({ name } = {}) {
      return named(name).sort((a, b) => a.at - b.at)
        .map((r) => say.reminderLine(label(r) + (r.repeat ? ` (${say.repeats})` : ''), say.left(Math.max(1, Math.round((r.at - now()) / 60000))))).join('\n') || say.noReminders;
    },
  }, {
    name: 'cancel_reminders',
    description: 'Stops a ringing alarm, or deletes reminders (all, or those with a name). Deleting asks for confirmation.',
    parameters: { type: 'object', properties: { name: { type: 'string' } } },
    async run({ name } = {}) {
      if (alarms?.stop()) return { final: say.ok };
      const ids = named(name).map((r) => r.id);
      if (!ids.length) return { final: say.noReminders };
      // Only those that existed when asking are deleted.
      confirmations.create(say.cancelRemindersSummary(ids.length), async () => store.set('reminders', all().filter((r) => !ids.includes(r.id))));
      return { final: say.askCancelReminders(ids.length) };
    },
  }, {
    name: 'snooze',
    description: 'Repeats in some minutes the alarm or reminder that has just sounded',
    parameters: { type: 'object', properties: { minutes: { type: 'integer' } } },
    async run({ minutes = 5 } = {}) {
      const time = Math.min(Math.max(Math.round(minutes) || 5, 1), 180);
      return alarms?.snooze(time) ? say.snoozed(time) : say.nothingToSnooze;
    },
  }];
}
