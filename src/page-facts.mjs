/**
 * What the new page shows that needs no judgement: the week with its clashes and
 * deadlines, one list of everything still open, and what could not be read.
 *
 * The list is complete by construction. An action item, an unanswered invitation
 * or a thread waiting on Ben that no story covers still gets its own row, so the
 * analysis step can group and reword things but cannot lose them. A message that asks
 * him nothing (asks.mjs) gets its row under "Set aside", with the reason.
 */
import { quietReason } from './asks.mjs';
import { eventKey } from './refs.mjs';
import { openAs, gmailThreadUrl } from './home-account.mjs';
import { addDays, clock, clockAt, daysBetween, dayWord, localDate, localTime, longDay, spokenWhen, weekday, weekdayShort } from './when.mjs';

const noRe = s => String(s || '').replace(/^((re|fwd?|fw)\s*:\s*)+/i, '').trim();
export const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; };
export const listNames = (names, max = 3) => {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  const all = more ? [...shown, `${more} other${more === 1 ? '' : 's'}`] : shown;
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
};
const ms = iso => Date.parse(iso) || 0;
const titleOf = e => String(e.title || '').replace(/ \(declined\)$/, '');

/** A brief written before stories existed still has items; give each a bare one. */
export function storyOf(item) {
  return item.story || {
    due: null, sources: { background: [], development: [], assessment: [] }, questions: [], people: [], trail: [], quiet: [],
    counts: { email: 0, text: 0, event: 0 }, size: 0, turnSince: '', events: [],
    threads: (item.conversationKeys || []).map(key => ({ key, aliases: [] })),
    steps: item.action && item.status !== 'resolved' ? [{ id: `step:${item.id}:main`, text: item.action, due: null, source: null, tasks: [], byReply: false, thread: '', aliases: [], asked: 0, account: '' }] : []
  };
}

/** His turn first, then others; the most pressing first; settled matters last. */
export function orderStories(items) {
  const dueKey = i => { const d = storyOf(i).due; return d ? `${d.date}T${d.time || '24:00'}` : '9999'; };
  return [...(items || [])].sort((a, b) => (a.status === 'resolved') - (b.status === 'resolved') ||
    (b.priority || 3) - (a.priority || 3) || dueKey(a).localeCompare(dueKey(b)));
}
export const isYours = item => item.status !== 'resolved' && (item.status === 'action_required' || storyOf(item).steps.length > 0);

// ── the week ─────────────────────────────────────────────────────────────────
export function hours(e) {
  if (e.allDay) return 'All day';
  const from = clockAt(ms(e.start));
  if (!ms(e.end) || ms(e.end) <= ms(e.start)) return from;
  const to = clockAt(ms(e.end));
  const half = from.slice(-2);
  return /[AP]M$/.test(from) && half === to.slice(-2) && ms(e.end) - ms(e.start) < 43200000 ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to.replace('Noon', 'noon')}`;
}

function place(location) {
  const s = String(location || '').trim();
  if (!s) return '';
  if (/zoom\.us/i.test(s)) return 'on Zoom';
  if (/meet\.google\.com/i.test(s)) return 'on Google Meet';
  if (/teams\.(microsoft|live)\.com/i.test(s)) return 'on Teams';
  return /^https?:/i.test(s) ? '' : clip(s.replace(/\n/g, ', '), 70);
}

const overlaps = (a, b) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

function daysOf(e) {
  const first = e.allDay ? String(e.start).slice(0, 10) : localDate(ms(e.start));
  const end = String(e.end || '').slice(0, 10);
  const last = e.allDay && end > first ? addDays(end, -1) : first; // all-day ends are exclusive
  return { first, last };
}

/** Google's "new event" form, filled in. Nothing is added until he saves it. */
export function calendarForm({ title, date, time, start, end, details = '', location = '', account = '' }) {
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title || 'New event', ctz: 'America/New_York' });
  if (account) p.set('authuser', account);
  const stamp = (d, t) => `${d.replaceAll('-', '')}T${t.replace(':', '')}00`;
  if (!date && ms(start)) {
    const until = ms(end) || ms(start) + 1800000;
    p.set('dates', `${stamp(localDate(ms(start)), localTime(ms(start)))}/${stamp(localDate(until), localTime(until))}`);
  } else if (date && time) p.set('dates', `${stamp(date, time)}/${stamp(date, time)}`);
  else if (date) p.set('dates', `${date.replaceAll('-', '')}/${addDays(date, 1).replaceAll('-', '')}`);
  if (details) p.set('details', details);
  if (location) p.set('location', location);
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function buildWeek(briefing, personal = '') {
  const { sections = {}, metadata: meta, brief } = briefing;
  const base = meta.date;
  const notes = brief?.dayNotes || {};
  const events = [];
  for (const e of [...(sections.weekSchedule || []), ...(sections.tomorrowSchedule || [])]) {
    if (e.start && !events.some(x => eventKey(x) === eventKey(e))) events.push(e);
  }
  const going = events.filter(e => e.benResponse !== 'declined');
  const timed = going.filter(e => !e.allDay && e.busy !== false);

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(base, i);
    const word = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekdayShort(date);
    return {
      date, name: i === 1 ? `Tomorrow, ${weekdayShort(date)} ${+date.slice(8)}` : `${word}${i === 0 ? ',' : ''} ${+date.slice(8)}`,
      title: i === 0 ? `Today, ${longDay(date).replace(/^\w+, /, '')}` : i === 1 ? `Tomorrow, ${longDay(date)}` : longDay(date), entries: [], declined: []
    };
  });
  const on = date => days.find(d => d.date === date);

  for (const e of events) {
    const { first, last } = daysOf(e);
    for (const d of days) {
      if (d.date < first || d.date > last) continue;
      if (e.benResponse === 'declined') { d.declined.push(titleOf(e)); continue; }
      const clash = timed.includes(e) ? timed.filter(x => x !== e && overlaps(x, e)) : [];
      const waiting = e.benResponse === 'needsAction';
      d.entries.push({
        sort: e.allDay ? '' : localTime(ms(e.start)), time: e.allDay ? 'All day' : clockAt(ms(e.start)), text: `${clash.length && (waiting || clash.every(x => x.benResponse !== 'needsAction' && ms(x.start) <= ms(e.start))) ? 'Clash: ' : ''}${titleOf(e)}`, before: [], hours: hours(e), title: titleOf(e),
        about: [listNames(e.who || []), place(e.location)].filter(Boolean).join(', '), waiting, clash: clash.map(titleOf), note: notes[eventKey(e)] || '',
        account: e.openAccount || e.calendarId || '', href: openAs(e.openAccount, e.htmlLink), link: waiting ? 'Answer in Calendar' : 'Open in Calendar'
      });
    }
  }

  // Deadlines that are only in a message. One that falls exactly when something
  // on the calendar begins is shown there, as what to do before it.
  const seen = new Set();
  const deadline = (due, title, steps, account) => {
    const d = due && on(due.date);
    const key = `${title}|${due?.date}|${due?.time}`;
    if (!d || seen.has(key)) return;
    seen.add(key);
    const then = due.time && d.entries.find(e => e.before && e.sort === due.time);
    if (then) { then.before.push(...(steps.length ? steps : [title])); return; }
    d.entries.push({
      sort: due.time || '23:59', time: due.time ? clock(due.time) : '', text: `Due: ${title}`, hours: due.time ? `By ${clock(due.time).replace('Noon', 'noon')}` : 'Any time that day',
      title: `Due: ${title}`, about: 'Not on your calendar.', waiting: false, clash: [], note: steps.join('. '), account,
      href: calendarForm({ title: `Due: ${title}`, ...due, account: personal }), link: 'Add to calendar'
    });
  };
  for (const item of brief?.items || []) {
    if (item.status === 'resolved') continue;
    const s = storyOf(item);
    for (const step of s.steps) if (step.due) deadline(step.due, item.title, s.steps.filter(x => x.due?.date === step.due.date && x.due?.time === step.due.time).map(x => x.text), item.account);
    if (!s.steps.length) deadline(s.due, item.title, [], item.account);
  }
  for (const step of brief?.extraSteps || []) deadline(step.due, step.text, [], step.account);

  for (const d of days) d.entries.sort((a, b) => a.sort.localeCompare(b.sort));
  return days;
}

// ── everything still open ────────────────────────────────────────────────────
export function buildActions(briefing, personal = '') {
  const { sections = {}, metadata: meta, brief, accounts = [] } = briefing;
  const now = ms(meta.generatedAt);
  const today = meta.date;
  const mine = accounts.map(a => a.email);
  const rows = [];
  const coveredTasks = new Set(), coveredThreads = new Set(), coveredEvents = new Set();
  const cover = threads => { for (const t of threads) for (const k of [t.key, ...t.aliases]) coveredThreads.add(k); };

  const todos = sections.todos || [];
  // What he ticked keeps its row, under "Done", where he can take the tick back.
  const tickedByHand = t => t.status === 'completed' && t.completedBy === 'ben';
  const open = todos.filter(t => t.status !== 'completed' || tickedByHand(t));
  const reported = new Set((sections.finished || []).flatMap(f => f.tasks || []));
  const byStory = new Map();
  // A step taken from the newest message of a chat is what that chat's to-do asks.
  const answers = (step, t) => Boolean(step.thread) && [t.conversationKey, ...(t.aliases || [])].includes(step.thread) && step.asked >= ms(t.askedAt);
  for (const item of orderStories(brief?.items)) {
    const s = storyOf(item);
    if (!isYours(item) || !s.steps.length) { if (item.status !== 'resolved') byStory.set(item.id, []); continue; }
    const names = new Set(s.threads.flatMap(t => [t.key, ...t.aliases]));
    // Everything open on the story's own threads is what its steps are about.
    const tasks = [...new Set([...s.steps.flatMap(x => x.tasks), ...open.filter(t => [t.conversationKey, ...(t.aliases || [])].some(k => names.has(k)) || s.steps.some(x => answers(x, t))).map(t => t.id)])];
    tasks.forEach(id => coveredTasks.add(id));
    cover(s.threads);
    s.events.forEach(k => coveredEvents.add(k));
    byStory.set(item.id, tasks);
    for (const step of s.steps) rows.push({ ...step, tasks: [], story: item.id, about: item.title, account: item.account || step.account || '' });
  }
  for (const step of brief?.extraSteps || []) {
    const tasks = [...new Set([...step.tasks, ...open.filter(t => answers(step, t)).map(t => t.id)])];
    tasks.forEach(id => coveredTasks.add(id));
    if (step.thread) cover([{ key: step.thread, aliases: step.aliases }]);
    if (step.event) coveredEvents.add(step.event);
    rows.push({ ...step, tasks, story: '', account: step.account || personal });
  }

  const series = new Set();
  for (const e of [...(sections.invitations || [])].sort((a, b) => ms(a.start) - ms(b.start))) {
    if (coveredEvents.has(eventKey(e)) || series.has(titleOf(e)) || ms(e.start) < now) continue;
    series.add(titleOf(e));
    rows.push({
      id: `invite:${eventKey(e)}`, text: `Answer the invite: ${titleOf(e)}`, due: { date: localDate(ms(e.start)), time: '' }, tasks: [], story: '', byReply: false, thread: '', aliases: [], asked: 0,
      account: e.openAccount || e.calendarId || personal, source: { kind: 'event', label: `On your calendar, ${spokenWhen(ms(e.start), now, { allDay: e.allDay })}`, href: openAs(e.openAccount, e.htmlLink) }
    });
  }

  // Whatever is left: tasks from earlier days, and threads waiting on him.
  const items = ['urgent', 'business', 'personal', 'financial'].flatMap(k => sections[k] || []);
  const itemFor = key => key && [...items, ...(sections.waiting || [])].find(i => i.conversationKey === key || (i.aliases || []).includes(key));
  const loose = [];
  const mail = (t, thread) => {
    const at = ms(t.askedAt || t.addedAt || t.date);
    const who = thread?.senderName || thread?.senderEmail || t.askedBy || '';
    const subject = noRe(thread?.subject || t.subject || '');
    const target = t.viewThreadId ? t : thread || t;
    const wrote = thread?.possibleAnswer ? ' You may have answered in another email.' : '';
    return {
      who, said: thread?.ask ? clip(thread.ask, 160) : '',
      text: subject ? `${/^Review:/.test(t.text || '') ? 'Look over' : 'Answer'}${who && !/^Review:/.test(t.text || '') ? ` ${who}` : ''}: ${clip(subject, 90)}` : t.text,
      source: { kind: 'email', label: `Email${who ? ` from ${who}` : ''}${at ? `, ${spokenWhen(at, now, { allDay: true })}` : ''}.${wrote}`.replace(/\.$/, ''), href: gmailThreadUrl(target.viewThreadAccount || t.account, target.viewThreadId) }
    };
  };
  for (const t of open) {
    if (coveredTasks.has(t.id) || (tickedByHand(t) && reported.has(t.id))) continue;
    const thread = itemFor(t.conversationKey);
    const at = ms(t.askedAt || t.addedAt);
    const text = t.origin === 'imessage';
    const from = text && (t.text.match(/^Reply to iMessage from (.+)$/) || [])[1];
    const look = text
      ? { who: from || '', text: from ? `Answer ${from}’s text` : t.text, source: { kind: 'text', label: [t.context ? `“${clip(t.context, 110)}”` : '', at ? spokenWhen(at, now, { allDay: true }) : ''].filter(Boolean).join(' '), href: '' } }
      : mail(t, thread);
    loose.push({ id: t.id, ...look, due: null, tasks: [], story: '', byReply: true, thread: t.conversationKey || '', aliases: [...(t.aliases || thread?.aliases || []), ...(from ? [`imsg:name:${from}`] : [])], quiet: quietReason(t, thread, now, mine), asked: at, high: t.priority === 'high', account: t.account || (text ? personal : ''), at, ticked: tickedByHand(t) });
    if (t.conversationKey) cover([{ key: t.conversationKey, aliases: t.aliases || thread?.aliases || [] }]);
  }
  // Mail reported under "Good to know" is on the page already.
  for (const d of brief?.otherDevelopments || []) cover([{ key: '', aliases: d.conversationKeys || [] }]);
  const subjects = new Set();
  for (const i of items) {
    const names = [i.conversationKey, ...(i.aliases || [])];
    const subject = noRe(i.subject).toLowerCase();
    if (i.status !== 'waiting_on_ben' || names.some(k => coveredThreads.has(k)) || (subject.length >= 8 && subjects.has(subject))) continue;
    subjects.add(subject);
    cover([{ key: i.conversationKey, aliases: i.aliases || [] }]);
    loose.push({ id: `todo-${i.conversationKey}`, ...mail(i, i), due: null, tasks: [], story: '', byReply: true, thread: i.conversationKey, aliases: i.aliases || [], quiet: quietReason(i, i, now, mine), asked: ms(i.askedAt || i.date), high: false, account: i.account, at: ms(i.askedAt || i.date), ticked: (sections.ticked || []).some(x => names.includes(x.thread) && ms(x.at) >= ms(i.askedAt || i.date)) });
  }
  const aboutRow = (x, r) => x.task === r.id || (x.thread && [r.thread, ...r.aliases].includes(x.thread));
  const why = r => (brief?.asideTasks || []).find(x => aboutRow(x, r) && (!x.at || r.asked <= ms(x.at)))?.why ||
    (sections.setAside || []).find(x => aboutRow(x, r) && r.asked <= ms(x.at))?.why || r.quiet;
  const ticked = loose.filter(r => r.ticked).sort((a, b) => b.at - a.at);
  loose.splice(0, loose.length, ...loose.filter(r => !r.ticked));
  const aside = loose.filter(why).map(r => ({ ...r, why: why(r) })).sort((a, b) => b.at - a.at);
  loose.splice(0, loose.length, ...loose.filter(r => !why(r)).sort((a, b) => b.high - a.high || b.at - a.at));

  // Grouped by when they fall due; without a date they go under "When you can".
  const groups = new Map();
  const put = (order, name, row) => { if (!groups.has(order)) groups.set(order, { name, rows: [] }); groups.get(order).rows.push(row); };
  for (const r of rows) {
    if (!r.due) { put('9', 'When you can', r); continue; }
    const n = daysBetween(today, r.due.date);
    if (n < 0) put('0', 'Overdue', r);
    else if (n === 0) put('1', 'Today', r);
    else if (n === 1) put('2', 'Tomorrow', r);
    else if (n < 7) put(`3${r.due.date}`, `By ${weekday(r.due.date)}`, r);
    else put('4', 'Later', r);
  }
  loose.forEach(r => put('9', 'When you can', r));

  const sorted = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => g);
  for (const g of sorted) g.rows.sort((a, b) => dueSort(a).localeCompare(dueSort(b)));
  // Actions the last brief asked for, with what showed each was done.
  // An update leaves some of them on the page, ticked there.
  const finished = (sections.finished || []).filter(f => !rows.some(r => r.id === f.id));
  const proven = finished.map(f => ({ account: f.account || personal, byHand: Boolean(f.byHand), text: `${f.text}. ${f.how}${f.at ? `, ${spokenWhen(ms(f.at), now)}` : ''}.` }));
  const doneForYou = [...proven, ...todos.filter(t => t.status === 'completed' && !tickedByHand(t) && !finished.some(f => (f.tasks || []).includes(t.id))).map(t => {
    const thread = itemFor(t.conversationKey);
    const from = (String(t.text).match(/^Reply to iMessage from (.+)$/) || [])[1];
    const what = from ? `${from}’s text` : `${thread?.askedByName || t.askedBy || 'the email'}${t.subject ? ` about “${clip(noRe(t.subject), 70)}”` : ''}`;
    return { account: t.account || personal, text: `You answered ${what}${t.completedAt ? ` ${spokenWhen(ms(t.completedAt), now, { allDay: true })}` : ''}.` };
  })];
  const carriedOn = items.filter(i => i.status === 'thread_continued' && !(brief?.items || []).some(x => (x.conversationKeys || []).some(k => k === i.conversationKey || (i.aliases || []).includes(k))));
  return { groups: sorted, aside, ticked, total: rows.length + loose.length, tasksByStory: byStory, doneForYou, carriedOn };
}
const dueSort = r => (r.due ? `${r.due.date}T${r.due.time || '24:00'}` : '9999');

/** "noon tomorrow", "6 PM Wednesday", "March 31". */
export function dueWords(due, today) {
  if (!due) return '';
  const day = dayWord(due.date, today);
  return due.time ? `${clock(due.time).replace('Noon', 'noon')} ${day}` : day;
}

// ── what could not be read ───────────────────────────────────────────────────
export function gaps(briefing, accountName) {
  const { metadata: meta, accounts = [] } = briefing;
  const s = meta.sources;
  if (!s) return [];
  const now = ms(meta.generatedAt);
  const out = [];
  const isPersonal = a => /@(gmail|googlemail)\.com$/i.test(a.email);
  for (const a of accounts) {
    const read = isPersonal(a) ? s.personalMail || s.mailboxes.includes(a.email) : s.mailboxes.includes(a.email);
    if (!read) out.push(`${accountName(a.email)} email could not be read, so nothing from it is here.`);
  }
  const sent = ms(s.texts?.exportedAt);
  if (s.texts?.status !== 'fresh') out.push(sent ? `Your Mac last sent your texts ${spokenWhen(sent, now)}, so none are here.` : 'Your texts could not be read, so none are here.');
  else if (now - sent > 6 * 3600000) out.push(`Your Mac last sent your texts ${spokenWhen(sent, now)}. Newer ones are not here.`);
  if (accounts.some(isPersonal) && !s.personalCalendar) out.push('Your personal calendar was not read, so the week may be missing things.');
  return out;
}

export function freshness(briefing) {
  const { metadata: meta, accounts = [] } = briefing;
  const at = clockAt(ms(meta.generatedAt));
  const sent = meta.sources?.texts?.status === 'fresh' && ms(meta.sources.texts.exportedAt);
  const s = meta.sources;
  const read = s ? s.mailboxes.length + (s.personalMail ? 1 : 0) : accounts.length;
  return `Read for this briefing: ${read} mailbox${read === 1 ? '' : 'es'} and your Google calendars up to ${at}` +
    `${sent ? `, and your texts up to ${localDate(sent) === meta.date ? clockAt(sent) : spokenWhen(sent, ms(meta.generatedAt))}, when your Mac last sent them` : ''}.`;
}
