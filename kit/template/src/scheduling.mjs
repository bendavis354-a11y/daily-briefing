/**
 * Texts that propose a time to meet.
 *
 * The first version joined two days of a chat into one string and looked for a
 * meeting word and a time word anywhere in it. "Visit" in one
 * message and "tonight" in another made a proposal nobody had made, and the
 * page could not show which message it came from, because there was none.
 *
 * This reads one message at a time and keeps the message, so the page can quote
 * it. A date or time is taken only from what was written; without one the time
 * is left for {{NAME}} to fill in.
 */
const TZ = '{{TIME_ZONE}}';
const DAY = 86400000;

const MEETING = /\b(meet|meeting|call|zoom|facetime|lunch|dinner|coffee|brunch|supper|hang out|(?:come|coming|came|stop|stopping|swing) (?:over|by)|get together|visit|appointment|catch up)\b/i;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const localDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms));
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = iso => new Date(`${iso}T12:00:00Z`).getUTCDay();
const pad = n => String(n).padStart(2, '0');

/** A local wall-clock time as an instant, whatever zone this runs in. */
function instant(day, hour, minute) {
  const wanted = Date.parse(`${day}T${pad(hour)}:${pad(minute)}:00Z`);
  const shownAt = ms => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  };
  let at = wanted;
  for (let i = 0; i < 2; i++) at += wanted - shownAt(at); // twice, for a clock change in between
  return new Date(at).toISOString();
}

function statedDay(text, sentAt) {
  const sent = localDay(sentAt), t = text.toLowerCase();
  if (/\b(today|tonight|this (?:morning|afternoon|evening))\b/.test(t)) return sent;
  if (/\btomorrow\b/.test(t)) return addDays(sent, 1);
  const w = t.match(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b/);
  if (w) return addDays(sent, (DAYS.findIndex(d => d.startsWith(w[1].slice(0, 3))) - weekday(sent) + 7) % 7);
  const future = (month, day) => {
    if (month > 12 || day < 1 || day > 31) return '';
    const year = Number(sent.slice(0, 4));
    const first = `${year}-${pad(month)}-${pad(day)}`;
    return first >= sent ? first : `${year + 1}-${pad(month)}-${pad(day)}`;
  };
  const named = t.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:st|nd|rd|th)?\b(?!:)/);
  if (named) return future(MONTHS.indexOf(named[1].slice(0, 3)) + 1, Number(named[2]));
  const slash = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (slash) return future(Number(slash[1]), Number(slash[2]));
  const nth = t.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
  if (nth) {
    const d = Number(nth[1]), month = Number(sent.slice(5, 7));
    if (d < 1 || d > 31) return '';
    return d >= Number(sent.slice(8, 10)) ? future(month, d) : future((month % 12) + 1, d);
  }
  return '';
}

function statedTime(text) {
  if (/\bnoon\b/i.test(text)) return { hour: 12, minute: 0 };
  const m = text.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i) || text.match(/\b(\d{1,2})()\s*([ap])\.?m\b/i) || text.match(/\b(?:at|around|by) (\d{1,2})()()\b(?!\s*(?:st|nd|rd|th|\/|%))/i);
  if (!m) return null;
  let hour = Number(m[1]);
  if (hour > 23 || Number(m[2] || 0) > 59) return null;
  const half = (m[3] || '').toLowerCase();
  if (half === 'p' && hour < 12) hour += 12;
  else if (half === 'a' && hour === 12) hour = 0;
  else if (!half && hour >= 1 && hour <= 7) hour += 12; // nobody texts about 4:00 AM
  return { hour, minute: Number(m[2] || 0) };
}

/** What a message says about when: { day, start } or null. */
export function statedWhen(text, sentAt) {
  const clean = String(text || '').replace(/https?:\/\/\S+/g, ' ');
  const day = statedDay(clean, sentAt), time = statedTime(clean);
  if (!day && !time) return null;
  const on = day || localDay(sentAt);
  return { day: on, hasDay: Boolean(day), start: time ? instant(on, time.hour, time.minute) : null };
}

/**
 * The latest message in a chat that proposes a time still ahead, with its
 * neighbours for context, or null. `messages` are in order, tapbacks removed.
 */
export function findProposal(messages, now = new Date()) {
  const text = m => String(m.text || m.body || '').replace(/\ufffc/g, '').trim();
  const when = m => Date.parse(m.date || m.timestamp || '') || 0;
  const today = localDay(now);
  for (let i = messages.length - 1; i >= 0; i--) {
    const body = text(messages[i]).replace(/https?:\/\/\S+/g, ' ');
    const said = statedWhen(body, when(messages[i]));
    if (!said) continue;
    if (said.start ? Date.parse(said.start) < now : said.day < today) continue;
    const prev = messages[i - 1];
    const asked = prev && when(messages[i]) - when(prev) < 6 * 3600000 && MEETING.test(text(prev)) && /\?/.test(text(prev));
    if (!(MEETING.test(body) || asked || (said.hasDay && said.start))) continue;
    return {
      ...said,
      messages: messages.slice(Math.max(0, i - 1), i + 2).filter(m => text(m)).map(m => ({
        from: m.is_from_me ? '{{NAME}}' : (m.sender_name || m.handle || ''),
        at: new Date(when(m)).toISOString(), text: text(m).slice(0, 400), match: m === messages[i]
      }))
    };
  }
  return null;
}
