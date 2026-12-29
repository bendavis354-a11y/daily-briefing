/**
 * What the new page shows that needs no judgement: the week with its clashes and
 * deadlines, one list of everything still open, and what could not be read.
 *
 * The list is complete by construction. An action item, an unanswered invitation
 * or a thread waiting on {{NAME}} that no story covers still gets its own row, so the
 * analysis step can group and reword things but cannot lose them. A message that asks
 * him nothing (asks.mjs) gets its row under "Set aside", with the reason.
 */
import { quietReason } from './asks.mjs';
import { eventKey } from './refs.mjs';
import { openAs, gmailThreadUrl } from './home-account.mjs';
import { linkOut } from './links.mjs';
import { answerText } from './names.mjs';
import { ownWords } from './own.mjs';
import { buildProjects, label } from './projects.mjs';
import { addDays, clock, clockAt, daysBetween, dayWord, localDate, localTime, longDay, spokenWhen, weekday, weekdayShort } from './when.mjs';
import { accountOf } from './person.mjs';
import { includes } from './sources.mjs';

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
    counts: { email: 0, text: 0, event: 0, file: 0 }, size: 0, turnSince: '', events: [],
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
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title || 'New event', ctz: '{{TIME_ZONE}}' });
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
        key: `${titleOf(e)}|${e.allDay ? first : ms(e.start)}`, sort: e.allDay ? '' : localTime(ms(e.start)), time: e.allDay ? 'All day' : clockAt(ms(e.start)), text: `${clash.length && (waiting || clash.every(x => x.benResponse !== 'needsAction' && ms(x.start) <= ms(e.start))) ? 'Clash: ' : ''}${titleOf(e)}`, before: [], hours: hours(e), title: titleOf(e),
        about: [listNames(e.who || []), place(e.location)].filter(Boolean).join(', '), waiting, clash: clash.map(titleOf), note: notes[eventKey(e)] || '',
        account: e.openAccount || e.calendarId || '', href: openAs(e.openAccount, e.htmlLink), link: waiting ? 'Answer in Calendar' : 'Open in Calendar',
        links: (e.links || []).slice(0, 3).map(l => linkOut({ ...l, account: e.openAccount }))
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
  for (const t of ownTasks(sections, meta.date)) if (t.due && !t.doneAt && !(t.until > meta.date)) deadline({ date: t.due, time: t.time || '' }, t.text, [], personal);

  for (const d of days) d.entries.sort((a, b) => a.sort.localeCompare(b.sort));
  return days;
}

// ── what he added himself ────────────────────────────────────────────────────
/** His own tasks, open and lately done. The page draws them itself, together with those added since (page.js). */
export function ownTasks(sections, today, now = Date.now()) {
  const help = t => (t.help ? { help: { label: label(t.help, now), href: t.help.href, kind: t.help.kind, links: (t.help.links || []).map(linkOut) } } : {});
  const later = t => sections.later?.[t.id] || t.later;
  return [
    ...(sections.todos || []).filter(t => t.origin === 'own' && t.status !== 'completed').map(t => ({ id: t.id, text: t.text, ...ownWords(t), ...help(t), made: ms(t.addedAt), on: t.saidAt || 0, ...(later(t) ? { until: later(t).until, put: later(t).on } : {}) })),
    ...(sections.done || []).filter(e => e.kind === 'own' && daysBetween(localDate(e.at), today) < DONE_DAYS).map(e => ({ id: e.id, text: e.text, ...ownWords(e), made: e.asked || e.at, doneAt: e.at }))
  ];
}

// ── everything still open ────────────────────────────────────────────────────
// The record goes back further than the page shows.
const DONE_DAYS = 30, DONE_ROWS = 100;
export function buildActions(briefing, personal = '') {
  const { sections = {}, metadata: meta, brief, accounts = [] } = briefing;
  const now = ms(meta.generatedAt);
  const today = meta.date;
  const mine = accounts.map(a => a.email);
  const rows = [];
  const coveredTasks = new Set(), coveredThreads = new Set(), coveredEvents = new Set();
  const cover = threads => { for (const t of threads) for (const k of [t.key, ...t.aliases]) coveredThreads.add(k); };

  const todos = sections.todos || [];
  const open = todos.filter(t => t.status !== 'completed' && t.origin !== 'own'), own = ownTasks(sections, today, now);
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

  // When, where and with whom, for a task that is about something on the calendar.
  const calendar = [...(sections.invitations || []), ...(sections.weekSchedule || []), ...(sections.tomorrowSchedule || [])];
  const happens = e => (e ? { title: titleOf(e), when: `${longDay(e.allDay ? String(e.start).slice(0, 10) : localDate(ms(e.start)))}, ${hours(e).replace(/^All/, 'all').replace(/^Noon/, 'noon')}`, about: [listNames(e.who || []), place(e.location)].filter(Boolean).join(', ') } : null);
  for (const r of rows) if (r.event) r.happens = happens(calendar.find(e => eventKey(e) === r.event)) || (r.happens ? { ...r.happens, about: listNames(r.happens.who) } : null);

  const series = new Set();
  for (const e of [...(sections.invitations || [])].sort((a, b) => ms(a.start) - ms(b.start))) {
    if (coveredEvents.has(eventKey(e)) || series.has(titleOf(e)) || ms(e.start) < now) continue;
    series.add(titleOf(e));
    rows.push({
      id: `invite:${eventKey(e)}`, text: `Answer the invite: ${titleOf(e)}`, due: { date: localDate(ms(e.start)), time: '' }, tasks: [], story: '', byReply: false, thread: '', aliases: [], asked: 0, happens: happens(e),
      account: e.openAccount || e.calendarId || personal, source: { kind: 'event', label: `On your calendar, ${spokenWhen(ms(e.start), now, { allDay: e.allDay })}`, href: openAs(e.openAccount, e.htmlLink) }
    });
  }

  // Whatever is left: tasks from earlier days, and threads waiting on him.
  const items = ['urgent', 'business', 'personal', 'financial'].flatMap(k => sections[k] || []);
  const itemFor = key => key && [...items, ...(sections.waiting || [])].find(i => i.conversationKey === key || (i.aliases || []).includes(key));
  const loose = [];
  // The message may have come before the tick, after the page was written: it is newer than the request.
  const again = x => (x ? `${x.byHand ? `You ticked an earlier request here ${spokenWhen(x.at, now)}` : `An earlier request here is done (${x.how})`}. This message is newer.` : '');
  // The page counts a tick from when a thing was asked. That tick was for something else.
  const newer = (x, at) => (x ? Math.max(at, x.last + 1) : at);
  // One button: the file or the software it is about. The email itself is always there.
  const firstLink = (t, thread) => (t.links?.length ? t.links : thread?.links || []).slice(0, 1).map(linkOut);
  const mail = (t, thread) => {
    const at = ms(t.askedAt || t.addedAt || t.date);
    const who = thread?.senderName || thread?.senderEmail || t.askedBy || '';
    const subject = noRe(thread?.subject || t.subject || '');
    const target = t.viewThreadId ? t : thread || t;
    const wrote = thread?.possibleAnswer ? ' You may have answered in another email.' : '';
    return {
      who, said: thread?.ask && !(t.putBack && !t.subject) ? clip(thread.ask, 160) : '',
      text: t.putBack && !t.subject ? t.text : subject ? `${/^Review:/.test(t.text || '') ? 'Look over' : 'Answer'}${who && !/^Review:/.test(t.text || '') ? ` ${who}` : ''}: ${clip(subject, 90)}` : t.text,
      source: { kind: 'email', label: `Email${who ? ` from ${who}` : ''}${at ? `, ${spokenWhen(at, now, { allDay: true })}` : ''}.${wrote}`.replace(/\.$/, ''), href: gmailThreadUrl(target.viewThreadAccount || t.account, target.viewThreadId) }
    };
  };
  for (const t of open) {
    if (coveredTasks.has(t.id) || rows.some(r => r.id === t.id)) continue;
    const thread = itemFor(t.conversationKey);
    const at = ms(t.askedAt || t.addedAt);
    const text = t.origin === 'imessage';
    // Taken back in its own words: what else is new on that thread has its own row.
    const back = t.putBack && !t.subject, newest = back ? null : t.again || thread?.again;
    const from = text && (t.text.match(/^Reply to iMessage from (.+)$/) || [])[1];
    const look = text
      ? { who: from || '', text: from ? answerText(from) : t.text, source: { kind: 'text', label: [t.context ? `“${clip(t.context, 110)}”` : '', at ? spokenWhen(at, now, { allDay: true }) : ''].filter(Boolean).join(' '), href: '' } }
      : t.origin === 'calendar' ? { who: '', text: t.text, source: { kind: 'event', label: 'From your calendar', href: '' } } : mail(t, thread);
    loose.push({ id: t.id, wanted: t.wanted, ...look, due: null, tasks: [], story: '', byReply: true, thread: t.conversationKey || '', aliases: [...(t.aliases || thread?.aliases || []), ...(from ? [`imsg:name:${from}`] : [])], links: firstLink(t, thread), attached: t.attached || thread?.attached || [], words: t.words || thread?.words || [], since: ms(t.addedAt), quiet: quietReason(t, thread, now, mine), asked: newer(newest, at), high: t.priority === 'high', account: t.account || (text ? personal : ''), at, again: again(newest) });
    if (t.conversationKey && !(back && thread?.again)) cover([{ key: t.conversationKey, aliases: t.aliases || thread?.aliases || [] }]);
  }
  // Mail reported under "Good to know" is on the page already.
  for (const d of brief?.otherDevelopments || []) cover([{ key: '', aliases: d.conversationKeys || [] }]);
  const subjects = new Set();
  for (const i of items) {
    const names = [i.conversationKey, ...(i.aliases || [])];
    const subject = noRe(i.subject).toLowerCase();
    if (i.status !== 'waiting_on_ben' || i.settled || names.some(k => coveredThreads.has(k)) || (subject.length >= 8 && subjects.has(subject))) continue;
    subjects.add(subject);
    cover([{ key: i.conversationKey, aliases: i.aliases || [] }]);
    loose.push({ id: `todo-${i.conversationKey}`, wanted: i.wanted, ...mail(i, i), due: null, tasks: [], story: '', byReply: true, thread: i.conversationKey, aliases: i.aliases || [], links: firstLink(i), attached: i.attached || [], words: i.words || [], quiet: quietReason(i, i, now, mine), asked: newer(i.again, ms(i.askedAt || i.date)), high: false, account: i.account, at: ms(i.askedAt || i.date), again: again(i.again) });
  }
  const aboutRow = (x, r) => x.task === r.id || (x.thread && [r.thread, ...r.aliases].includes(x.thread));
  // His own word outranks the reasons: what he moved back to his list stays there.
  const why = r => r.wanted ? '' : (brief?.asideTasks || []).find(x => aboutRow(x, r) && (!x.at || r.asked <= ms(x.at)))?.why ||
    (sections.setAside || []).find(x => aboutRow(x, r) && r.asked <= ms(x.at))?.why || r.quiet;
  const aside = loose.filter(why).map(r => ({ ...r, why: why(r) })).sort((a, b) => b.at - a.at);
  loose.splice(0, loose.length, ...loose.filter(r => !why(r)).sort((a, b) => b.high - a.high || b.at - a.at));
  // Put off until a day he picked, unless someone has written since (own.mjs).
  for (const r of [...rows, ...loose]) r.later = [r.id, ...(r.tasks || [])].map(id => sections.later?.[id]).find(l => l && l.on >= (r.event ? 0 : r.asked || 0)) || null;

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
  // What is finished stays under "Done", where he can look it up or take it back.
  const shown = new Set([...rows, ...loose, ...aside].flatMap(r => [r.id, ...(r.tasks || [])]));
  const done = (sections.done || []).filter(e => e.kind !== 'own' && now - e.at < DONE_DAYS * 86400000 && !shown.has(e.id)).slice(0, DONE_ROWS).map(e => {
    const thread = e.kind === 'email' && itemFor(e.thread);
    const href = e.href || (thread ? gmailThreadUrl(thread.viewThreadAccount || thread.account, thread.viewThreadId) : '');
    return {
      id: e.id, text: e.text, how: `${e.how}${e.calendar ? '' : `, ${spokenWhen(e.at, now)}`}.`, doneAt: e.at, due: null, asked: e.asked || 0, story: e.story || '', about: e.about || '', byReply: false, thread: e.thread || '',
      // Taking it back frees what was ticked together with it.
      tasks: [...new Set([...(e.tasks || []), ...(e.thread && e.kind !== 'event' ? [e.thread.startsWith('imsg:') ? `todo-imsg-${e.thread.slice(5)}` : `todo-${e.thread}`] : [])])].filter(id => id !== e.id && !shown.has(id)),
      words: (thread && thread.words) || [], aliases: e.aliases || [], account: e.account || personal, source: { kind: e.kind || 'email', label: !href ? '' : e.kind === 'event' ? 'Open in Calendar' : 'Open the email', href }
    };
  });
  const carriedOn = items.filter(i => i.status === 'thread_continued' && !(brief?.items || []).some(x => (x.conversationKeys || []).some(k => k === i.conversationKey || (i.aliases || []).includes(k))));
  const waits = [...rows, ...loose].filter(r => !(r.later?.until > today)).length + own.filter(t => !t.doneAt && !(t.until > today)).length;
  const actions = { groups: sorted, aside, done, own, total: waits, tasksByStory: byStory, carriedOn };
  return { ...actions, projects: buildProjects(sections.projects, actions, meta.generatedAt) };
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
  const chosen = s.chosen || ['mail', 'calendar'];
  const has = what => includes(chosen, what);
  for (const a of has('mail') ? s.accounts || accounts.slice(0, 1).map(x => ({ email: x.email, read: s.personalMail })) : []) {
    const name = accountName(a.email), sent = ms(a.sentAt);
    if (a.status === 'late') out.push(`The mail from ${name} is as it was ${spokenWhen(sent, now)}. Newer mail is not here.`);
    else if (a.status && a.status !== 'fresh') out.push(`${name}: ${a.status === 'missing' ? 'its helper has not sent any mail yet' : a.status === 'old' ? `its helper last sent mail ${spokenWhen(sent, now)}` : 'its mail came, but could not be opened'}, so none of it is here. See “Help” under Settings.`);
    else if (!a.read) out.push(`${name} email could not be read, so nothing from it is here.`);
  }
  const sent = ms(s.texts?.exportedAt);
  if (!chosen.includes('texts')) { /* nothing is missing */ }
  else if (s.texts?.status === 'error') out.push('Your texts arrived, but could not be opened. See “Help” under Settings.');
  else if (s.texts?.status !== 'fresh') out.push(sent ? `Your Mac last sent your texts ${spokenWhen(sent, now)}, so none are here.` : 'Your Mac has not sent any texts yet, so none are here.');
  else if (now - sent > 6 * 3600000) out.push(`Your Mac last sent your texts ${spokenWhen(sent, now)}. Newer ones are not here.`);
  if (s.texts?.noNames) out.push(`Your Mac ${{ closed: 'may not look in your contacts', empty: 'has no contacts on it' }[s.texts.noNames] || 'found none of these people in your contacts'}, so your texts show numbers instead of names. See “Names” under Settings.`);
  const kinds = ids => (ids || []).map(id => accountOf(id)?.kind || 'google');
  for (const [id, name, kind] of [['drive', 'Google Drive', 'google'], ['onedrive', 'OneDrive', 'microsoft']]) if (chosen.includes(id) && !kinds(s.filesFrom).includes(kind)) out.push(`Your ${name} was not read, so changed files may be missing.`);
  if (has('calendar') && !s.personalCalendar) out.push('Your calendar was not read, so the week may be missing things.');
  else if (chosen.includes('outlookcal') && !kinds(s.calendars).includes('microsoft')) out.push('Nothing came from your Outlook calendar, so the week may be missing things.');
  return out.filter(Boolean);
}

export function freshness(briefing) {
  const { metadata: meta, accounts = [] } = briefing;
  const at = clockAt(ms(meta.generatedAt));
  const sent = meta.sources?.texts?.status === 'fresh' && ms(meta.sources.texts.exportedAt);
  const s = meta.sources;
  const read = !s ? accounts.length : s.accounts ? s.accounts.filter(a => a.read).length : s.mailboxes.length + (s.personalMail ? 1 : 0);
  const chosen = s?.chosen || ['mail', 'calendar'];
  const list = [includes(chosen, 'mail') && `${read} mailbox${read === 1 ? '' : 'es'}`, includes(chosen, 'calendar') && 'your calendar', s?.drive?.read && 'the list of your files'].filter(Boolean);
  const now = list.length ? `${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]} up to ${at}` : '';
  if (!now && !sent) return 'Nothing new could be read for this briefing.';
  return `Read for this briefing: ${now}` +
    `${sent ? `${now ? ', and ' : ''}your texts up to ${localDate(sent) === meta.date ? clockAt(sent) : spokenWhen(sent, ms(meta.generatedAt))}, when your Mac last sent them` : ''}.`;
}
