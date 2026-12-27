/**
 * Dates as {{NAME}} reads them: "today 1:05 PM", "Friday 2:10 PM", "Dec 4".
 *
 * Everything is {{CITY}} time, whatever machine the code runs on. Day arithmetic
 * is done on plain YYYY-MM-DD strings, so a clock change cannot move a day.
 */
export const TZ = '{{TIME_ZONE}}';

const part = (options, ms) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...options }).format(new Date(ms));

export function localDate(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function localTime(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.hour}:${p.minute}`;
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86400000);
}

/** "14:10" → "2:10 PM", "12:00" → "Noon", "09:00" → "9 AM". */
export function clock(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  if (h === 12 && m === 0) return 'Noon';
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
export const clockAt = ms => clock(localTime(ms));

const fromIso = (iso, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T12:00:00Z`));
export const weekday = iso => fromIso(iso, { weekday: 'long' });
export const weekdayShort = iso => fromIso(iso, { weekday: 'short' });
export const monthDay = iso => fromIso(iso, { month: 'short', day: 'numeric' });
export const longDay = iso => fromIso(iso, { weekday: 'long', month: 'long', day: 'numeric' });
export const yearOf = ms => part({ year: 'numeric' }, ms);

/** The day alone, relative to the day the briefing was written. */
export function dayWord(iso, todayIso) {
  const n = daysBetween(todayIso, iso);
  if (n === 0) return 'today';
  if (n === -1) return 'yesterday';
  if (n === 1) return 'tomorrow';
  return Math.abs(n) < 7 ? weekday(iso) : monthDay(iso);
}

export function spokenWhen(ms, nowMs, { allDay = false } = {}) {
  const iso = localDate(ms);
  const today = localDate(nowMs);
  const day = dayWord(iso, today);
  return allDay || Math.abs(daysBetween(today, iso)) >= 7 ? day : `${day} ${clockAt(ms).replace('Noon', 'noon')}`;
}

/**
 * A deadline as { date, time }. Accepts a day, a local date and time, or a time
 * with an offset. Anything else is null rather than a guess.
 */
export function parseDue(value) {
  const s = String(value || '').trim();
  if (/([zZ]|[+-]\d\d:?\d\d)$/.test(s) && s.includes('T')) {
    const ms = Date.parse(s);
    return Number.isNaN(ms) ? null : { date: localDate(ms), time: localTime(ms) };
  }
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?$/);
  if (!m || Number.isNaN(Date.parse(`${m[1]}T12:00:00Z`)) || (m[2] && (m[2] > '23:59' || m[2].slice(3) > '59'))) return null;
  return new Date(`${m[1]}T12:00:00Z`).toISOString().slice(0, 10) === m[1] ? { date: m[1], time: m[2] || '' } : null;
}
