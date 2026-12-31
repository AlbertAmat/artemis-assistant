/** Local date and time in the configured zone. */
export const parts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).formatToParts(date).map((p) => [p.type, Number(p.value)]));

/** The instant at which the clock of the zone shows that time, "days" from now. */
export function zoned(now, days, hour, minute, timeZone) {
  const today = parts(now, timeZone);
  const wall = Date.UTC(today.year, today.month - 1, today.day + days, hour, minute);
  const offset = (at) => { const p = parts(new Date(at), timeZone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at; };
  return new Date(wall - offset(wall - offset(wall)));
}

export const weekday = (date, timeZone) => {
  const p = parts(date, timeZone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
};

/** Next time after "now" that is one of those weekdays (0 = Sunday) at that time. */
export function nextRepeat(now, { days, hour, minute }, timeZone) {
  for (let d = 0; d <= 7; d++) {
    const at = zoned(now, d, hour, minute, timeZone);
    if (at > now && days.includes(weekday(at, timeZone))) return at;
  }
  return null;
}
