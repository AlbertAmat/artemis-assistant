// Routines: one phrase (or a time of day) that runs several orders.
import { parts, weekday } from './time.js';

const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[¿?¡!.,]/g, '').trim();
const DAYS = [[/laborables|feiners|weekdays|lunes a viernes|mon-?fri/, [1, 2, 3, 4, 5]], [/fin|cap de setmana|weekends?/, [6, 0]]];

export const orders = (routine) => String(routine.orders ?? '').split(';').map((o) => o.trim()).filter(Boolean).slice(0, 10);

export const findRoutine = (routines, text) => routines?.find((r) => r.phrase && flat(r.phrase) === flat(text) && orders(r).length);

/** Routines to start in this minute; "at" is "07:00" or "07:00 weekdays". */
export function dueRoutines(routines, date, timeZone) {
  const { hour, minute } = parts(date, timeZone);
  return (routines ?? []).filter((r) => {
    const at = flat(r.at).match(/^(\d{1,2}):(\d\d)\s*(.*)$/);
    if (!at || Number(at[1]) !== hour || Number(at[2]) !== minute || !orders(r).length) return false;
    const days = DAYS.find(([words]) => words.test(at[3]))?.[1];
    return !days || days.includes(weekday(date, timeZone));
  });
}
