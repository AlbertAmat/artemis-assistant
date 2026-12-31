// Timers, alarms and reminders. Timers and alarms keep ringing until somebody stops them.
import { randomUUID } from 'node:crypto';
import { messages } from './i18n.js';
import { nextRepeat } from './time.js';

const RING_EVERY = 10000;
const RINGS = 12;

/** ring(text, speaker) sounds where it was asked for; tell(text) notifies once (phone and activity log). */
export function createAlarms({ store, timeZone, language, ring, tell, now = Date.now }) {
  const say = messages(language);
  let ringing = null; // { item, left, next }
  let last = null;

  return {
    ringing: () => Boolean(ringing),
    ringingText: () => ringing?.text ?? '',
    stop() {
      const was = Boolean(ringing);
      ringing = null;
      return was;
    },
    /** Rings again in some minutes what has just rung. */
    snooze(minutes) {
      if (!last || now() - last.rang > 30 * 60000) return null;
      ringing = null;
      const { rang, repeat, ...item } = last;
      last = null;
      store.set('reminders', [...store.get('reminders', []), { ...item, id: randomUUID(), created: now(), at: now() + minutes * 60000 }]);
      return item;
    },
    async tick() {
      const all = store.get('reminders', []);
      const due = all.filter((r) => r.at <= now());
      if (due.length) {
        // Saved before anything else, so two ticks never fire the same one.
        const again = due.filter((r) => r.repeat).map((r) => ({ ...r, created: now(), at: nextRepeat(new Date(now()), r.repeat, timeZone).getTime() }));
        store.set('reminders', [...all.filter((r) => r.at > now()), ...again]);
        for (const item of due) {
          last = { ...item, rang: now() };
          const text = say.reminderDue(item.name ? `${item.text} ${item.name}` : item.text);
          if (item.kind === 'timer' || item.kind === 'alarm') {
            ringing = { text, speaker: item.speaker, left: RINGS, next: 0 };
            await tell(text, { speak: false });
          } else await tell(text, { speaker: item.speaker, user: item.user });
        }
      }
      if (ringing && now() >= ringing.next) {
        ringing.next = now() + RING_EVERY;
        const { text, speaker } = ringing;
        if (--ringing.left <= 0) ringing = null;
        await ring(text, speaker);
      }
    },
  };
}
