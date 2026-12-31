// Do not disturb: by schedule or on request. Notices are held and the speaker is turned down;
// alarms and timers still ring at the normal volume.
import { parts, zoned } from './time.js';

/** "23:00-07:30" -> minutes of the day; null if it is not a schedule. */
export function parseHours(text) {
  const found = String(text ?? '').match(/^\s*(\d{1,2}):(\d\d)\s*-\s*(\d{1,2}):(\d\d)\s*$/);
  if (!found) return null;
  const [from, to] = [Number(found[1]) * 60 + Number(found[2]), Number(found[3]) * 60 + Number(found[4])];
  return from < 1440 && to < 1440 && from !== to ? { from, to } : null;
}

export function createQuiet(config, { store, now = Date.now }) {
  const hours = parseHours(config.quiet?.hours);
  const timeZone = config.timezone;
  const low = Math.min(Math.max(config.quiet?.volume ?? 20, 0), 100) / 100;

  function scheduled() {
    if (!hours) return false;
    const p = parts(new Date(now()), timeZone);
    const minute = p.hour * 60 + p.minute;
    return hours.from < hours.to ? minute >= hours.from && minute < hours.to : minute >= hours.from || minute < hours.to;
  }

  /** The next time the clock shows that minute of the day. */
  const next = (minute) => [0, 1].map((d) => zoned(new Date(now()), d, Math.floor(minute / 60), minute % 60, timeZone).getTime()).find((at) => at > now());

  /** What the user asked for wins over the schedule until it expires. */
  const asked = () => {
    const value = store.get('quiet', null);
    return value && value.until > now() ? value : null;
  };

  const api = {
    active: () => asked()?.on ?? scheduled(),
    /** When it ends by itself; null if it is not active. */
    until: () => (!api.active() ? null : asked()?.until ?? next(hours.to)),
    enable({ minutes, at } = {}) {
      let until = now() + 12 * 3600000; // without a limit it still ends some day
      if (minutes > 0) until = now() + Math.min(minutes, 1440) * 60000;
      else if (Number.isInteger(at)) until = next(at);
      else if (scheduled()) until = next(hours.to);
      store.set('quiet', { on: true, until });
      return until;
    },
    disable() {
      // Inside the schedule it stays off until the schedule ends.
      store.set('quiet', scheduled() ? { on: false, until: next(hours.to) } : null);
    },
    hold(text) { store.set('held', [...store.get('held', []), text].slice(-10)); },
    /** Called every second: moves the volume and, when it ends, tells what was held. */
    async tick({ ringing, speaker, rooms = [{ id: 1, satellite: speaker }], intro }) {
      let connected = false;
      for (const { id, satellite } of rooms) {
        if (!satellite.status.connected) continue;
        connected = true;
        const key = id > 1 ? `normalVolume_${id}` : 'normalVolume';
        const lowered = store.get(key, null);
        const wanted = api.active() && !ringing;
        if (wanted && lowered === null && satellite.status.volume > low) {
          store.set(key, satellite.status.volume);
          satellite.player.volume({ level: low });
        } else if (!wanted && lowered !== null) {
          store.set(key, null);
          satellite.player.volume({ level: lowered });
        }
      }
      const held = store.get('held', []);
      if (connected && held.length && !api.active()) {
        store.set('held', []);
        await speaker.say(`${intro} ${held.join(' ')}`);
      }
    },
  };
  return api;
}
