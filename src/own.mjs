/**
 * What comes from Ben and not from his mail: tasks he adds himself, and "remind me later".
 *
 * Both are kept with his ticks (page/sync.js) and taken into the memory by every run, so
 * they outlive the browser they were made in.
 *
 * - A task of his own stays until he ticks or removes it. Nothing ages it out, nothing sets
 *   it aside, and it is never merged with another. The page shows it in his words.
 * - A task he puts off is off the list until its day, or until someone writes about it. The
 *   next brief may drop the step he put off, and its email may leave the scan before the day
 *   comes. So it is copied to the open tasks, with the words it had.
 *
 * Not everyone uses these. Without them a run works exactly as it did before.
 */
import { monthDay, spokenWhen, weekdayShort } from './when.mjs';

const DAY = 86400000, REMEMBER_DAYS = 120;
const ms = x => (typeof x === 'number' ? x : Date.parse(x || '') || 0);
const iso = at => new Date(at).toISOString();
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
const askedAt = t => ms(t.askedAt || t.addedAt);

export const isOwn = t => t.origin === 'own';
/** Whether a "remind me later" still covers this: nobody has asked anew since he pressed it. */
export const holds = (later, asked) => Boolean(later?.until) && later.on >= (asked || 0);

/**
 * Bring his own tasks into the list. Mutates `tasks`.
 * @param record what is finished (done.mjs), so that an old entry does not open a task again
 * @param gone   the ones he removed, as the last run left them: [{ id, at }]
 * @returns the ones he removed, for the memory and for pages on other devices
 */
export function takeOwn(tasks, own, { record = [], gone = [], now = new Date() } = {}) {
  const out = new Map(gone.filter(g => now - g.at < REMEMBER_DAYS * DAY).map(g => [g.id, g.at]));
  for (const [id, o] of own) {
    if (!/^own-[a-z0-9]+$/.test(id)) continue;
    const at = tasks.findIndex(t => t.id === id);
    if (o.gone) {
      out.set(id, o.on);
      if (at >= 0) tasks.splice(at, 1);
      continue;
    }
    out.delete(id);
    const text = clip(o.text, 200), said = { text, due: isDay(o.due) ? o.due : '', project: o.project || '', saidAt: o.on || 0 };
    if (!text) continue;
    if (at >= 0) { if (tasks[at].status !== 'completed' && said.saidAt >= (tasks[at].saidAt || 0)) Object.assign(tasks[at], said); continue; }
    if (record.some(e => e.id === id)) continue;
    const made = iso(ms(o.made) || o.on || now.getTime());
    tasks.push({ id, ...said, origin: 'own', priority: 'medium', account: '', conversationKey: '', askedAt: made, addedAt: made, status: 'open' });
  }
  return [...out].map(([id, at]) => ({ id, at }));
}

const ORIGIN = { text: 'imessage', event: 'calendar' };

/**
 * Mark what he put off, and copy what would otherwise be forgotten. Mutates `tasks`.
 * @param later   id → { until: 'YYYY-MM-DD' or '', on: ms }; empty once he has brought it back
 * @param before  the open tasks as the last run left them
 * @param actions what the last briefs asked for, newest first
 * @param mail    the threads listed as waiting on him, which have no task of their own
 */
export function takeLater(tasks, later, { before = [], actions = [], mail = [] } = {}) {
  const known = new Map(before.filter(t => t.later).map(t => [t.id, t.later]));
  // The page puts off an action together with the to-dos behind it, all at one moment.
  const together = on => tasks.some(t => t.status !== 'completed' && later.get(t.id)?.on === on);
  for (const [id, l] of later) {
    if (!isDay(l.until) || tasks.some(t => t.id === id) || together(l.on)) continue;
    const a = actions.find(x => x.id === id && !x.done?.sure), i = !a && mail.find(x => `todo-${x.conversationKey}` === id && !x.settled);
    // An invitation is listed for as long as it is in the calendar.
    if (a && !id.startsWith('invite:') && (a.asked || 0) <= l.on) {
      tasks.push({ id, text: a.text, account: a.account || '', conversationKey: a.thread || '', aliases: a.aliases || [], origin: ORIGIN[a.kind] || 'email', priority: 'medium', askedAt: iso(a.asked || l.on), addedAt: iso(l.on), status: 'open', putBack: true });
    } else if (i && ms(i.askedAt || i.date) <= l.on) {
      tasks.push({ id, text: `Follow up: ${i.subject || ''}`, subject: i.subject || '', askedBy: i.senderEmail || '', account: i.account || '', conversationKey: i.conversationKey, aliases: i.aliases || [], origin: 'email', priority: 'medium', askedAt: iso(ms(i.askedAt || i.date)), addedAt: iso(l.on), status: 'open' });
    }
  }
  for (const t of tasks) {
    const best = [t.later || known.get(t.id), later.get(t.id)].filter(Boolean).sort((a, b) => b.on - a.on)[0];
    delete t.later;
    if (t.status !== 'completed' && best && isDay(best.until) && holds(best, askedAt(t))) t.later = { until: best.until, on: best.on };
  }
}

/** Everything he put off, by id, for the page: the tasks above and whatever is listed anew each run. */
export const putOff = (tasks, later) => Object.fromEntries([
  ...[...later].filter(([, l]) => isDay(l.until)).map(([id, l]) => [id, { until: l.until, on: l.on }]),
  ...tasks.filter(t => t.later).map(t => [t.id, t.later])
]);

const day = d => `${weekdayShort(d)}, ${monthDay(d)}`;

/**
 * For the analysis step: what he added, what he put off, and what he asked to hear of again.
 * @param about the day the briefing is about
 */
export function ownLines(tasks, { later = new Map(), actions = [], projects = [], about, now = new Date() }) {
  const at = now.getTime(), open = tasks.filter(t => t.status !== 'completed'), out = [];
  const mine = open.filter(t => isOwn(t) && !(t.later?.until > about));
  if (mine.length) {
    const home = t => projects.find(p => p.id === t.project && p.state === 'kept');
    out.push('', '## Tasks Ben added himself', '', 'The page lists these in his own words, so do not repeat one as a step or in "otherActions". Where mail, a text or the calendar bears on one, say so in the story it belongs to. One that is due on the day of this briefing may go in the bottom line.', '',
      ...mine.map(t => `- ${t.text}${t.due ? ` (by ${day(t.due)})` : ''}${home(t) ? ` [project ${home(t).id}]` : ''}, added ${spokenWhen(ms(t.addedAt), at)}`));
  }
  const known = id => (id.startsWith('step:') ? ` [action id ${id.split(':').at(-1)}]` : '');
  // An action and the to-dos behind it are one thing to him, in the words of the action.
  const seen = new Set(), put = [];
  const add = (id, text, l) => { if (l.until && !seen.has(l.on)) { seen.add(l.on); put.push({ id, text, until: l.until }); } };
  for (const [id, l] of later) { const a = actions.find(x => x.id === id && !x.done?.sure); if (a && holds(l, a.asked)) add(id, a.text, l); }
  for (const t of open) if (t.later) add(t.id, `${t.text}${t.context ? ` ("${clip(t.context, 140)}")` : ''}`, t.later);
  const due = put.filter(p => p.until <= about), wait = put.filter(p => p.until > about);
  if (due.length) out.push('', '## Ben asked to be reminded of these now', '', 'He put them off until today. Bring each back as a step or in "otherActions", under the same id, or leave it to the page, which lists it first. Weigh them for the bottom line.', '', ...due.map(p => `- ${p.text}${known(p.id)}`));
  if (wait.length) out.push('', '## Put off by Ben', '', 'He does not want to hear of these before their day: no step, no entry in "otherActions", nothing in the bottom line. A story may still say how things stand. If someone has written about one since, it is a new request.', '', ...wait.sort((a, b) => a.until.localeCompare(b.until)).map(p => `- until ${day(p.until)}: ${p.text}${known(p.id)}`));
  return out;
}
