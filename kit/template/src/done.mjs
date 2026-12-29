/**
 * The record of what is finished, and what that settles.
 *
 * What the last brief asked for used to be compared with his ticks once and then
 * replaced, so a tick was known to one briefing and forgotten by the next, which could
 * ask again. Finished things are kept here instead, whether he ticked them or the mail,
 * texts or calendar showed them, each with how it is known.
 *
 * A thread is settled up to the last message he can have seen: the briefing he ticked it
 * on was written before the tick, and a question that came in between is still open. What
 * was asked before that is not asked again. What is newer is judged on its own words, so
 * a thank-you brings nothing back and a reminder does, with the fact that he had ticked it.
 * Taking a tick back removes the entry and puts the item on his list again.
 */
import { answerText } from './names.mjs';
import { ownWords } from './own.mjs';
const DAY = 86400000;
/** Long enough for "did I already do that?", without the memory growing for ever. */
export const RECORD_DAYS = 90, RECORD_MOST = 300;

const ms = iso => (typeof iso === 'number' ? iso : Date.parse(iso || '') || 0);
const iso = at => new Date(at).toISOString();
const namesOf = x => [x.thread || x.conversationKey || x.key, ...(x.aliases || [])].filter(Boolean);
const share = (a, b) => a.some(x => b.includes(x));

/**
 * How far the newest briefing before a given moment had read, for mail or for texts (the
 * Mac may have sent those hours earlier).
 */
export const readUpTo = (runs = []) => (at, text = false) => {
  const run = runs.filter(r => ms(r.completedAt) <= at).sort((a, b) => ms(b.completedAt) - ms(a.completedAt))[0];
  return run ? Math.min(at, ms((text && run.textsAt) || run.writtenAt || run.completedAt)) : at;
};
const isText = x => String(namesOf(x)[0] || '').startsWith('imsg:');

/** The last thing someone else wrote on a mail thread or in a chat. */
const lastIn = c => Math.max(0, ...(c.messages || []).filter(m => !m.fromMe && !m.is_from_me && !m.isAside).map(m => m.arrivedAt || m.internalDate || ms(m.date)));

/**
 * Bring the record up to date. Closes, reopens and adds to `tasks` in place.
 *
 * @param before   the record as the last run left it
 * @param actions  what the last brief asked for, each with `done` once it is
 * @param past     what earlier briefs asked for, for a tick made on an old copy of the page
 * @param ticks    readTicks()
 * @param upTo     readUpTo() of the runs so far
 * @param threads  mail conversations and text chats ({ key, name, messages }) of this run
 * @returns {{ record: object[], settled: Map<string, {at: number, upTo: number, last: number, how: string, byHand: boolean, since: boolean}> }}
 *          `since`: someone wrote there after `upTo`; `last`: the newest tick or sign there
 */
export function keepRecord(before = [], { actions = [], past = [], tasks = [], ticks, upTo = at => at, threads = [], now = new Date() }) {
  const record = new Map(before.filter(e => now - e.at < RECORD_DAYS * DAY).map(e => [e.id, { ...e }]));

  // ── what he took back ──────────────────────────────────────────────────────
  for (const e of [...record.values()]) {
    const again = ticks.ticked.get(e.id) || 0, no = ticks.undone.get(e.id);
    // Ticked once more: that says it is done, not that he has seen what was asked since.
    if (e.byHand && again > e.at) e.at = again;
    const taken = Math.max(ms(no?.at), e.byHand ? ticks.unticked.get(e.id) || 0 : 0, no && e.calendar && no.how === e.how ? e.at : 0);
    if (!taken || taken < e.at || again >= taken) continue;
    record.delete(e.id);
    const his = tasks.filter(t => t.id === e.id || (e.tasks || []).includes(t.id));
    his.filter(t => t.status === 'completed').forEach(reopen);
    // Its message may have left the scan long ago, so the words are kept with it.
    if (!his.length) tasks.push({ id: e.id, text: e.text, account: e.account || '', conversationKey: e.thread || '', priority: 'medium', ...(e.kind === 'own' ? ownWords(e) : {}), origin: { text: 'imessage', event: 'calendar', own: 'own' }[e.kind] || (e.id.startsWith('invite:') ? 'calendar' : 'email'), askedAt: iso(e.asked || e.at), addedAt: iso(taken), status: 'open', putBack: true, notDone: true });
  }

  // ── what the briefs asked for ──────────────────────────────────────────────
  for (const a of [...past, ...actions]) {
    if (!a.done?.sure) continue;
    const { done, ...rest } = a, was = record.get(a.id);
    // A calendar does not say when it was changed, so the first look counts.
    const at = done.calendar ? was?.at || now.getTime() : done.at;
    // One of two things done on a thread leaves the other to do, also once a later brief
    // lists neither. "You answered" needs nothing here: a thread he wrote on last does not
    // wait for him.
    const beside = [...actions, ...past.filter(x => (x.briefedAt || 0) >= (a.briefedAt || 0))];
    const alone = Boolean(a.thread) && done.how !== 'You answered' && !beside.some(x => !x.done?.sure && x.thread && share(namesOf(x), namesOf(a)));
    const seen = Math.min(upTo(at, isText(a)), (past.includes(a) && a.briefedAt) || at);
    record.set(a.id, { ...rest, at, upTo: was?.at === at ? was.upTo : seen, how: done.how, byHand: Boolean(done.byHand), calendar: Boolean(done.calendar), whole: was?.at === at ? Boolean(was.whole) : alone });
  }

  // ── the threads that settles ───────────────────────────────────────────────
  const settled = new Map();
  const todoIds = k => (k.startsWith('imsg:') ? [`todo-imsg-${k.slice(5)}`] : [`todo-${k}`, `todo-fin-${k}`]);
  const settle = names => {
    const found = [...record.values()].filter(e => e.whole && share(namesOf(e), names)).map(e => ({ at: e.at, upTo: e.upTo, how: e.how, byHand: e.byHand }));
    for (const id of names.flatMap(todoIds)) if (ticks.ticked.has(id)) found.push({ at: ticks.ticked.get(id), upTo: upTo(ticks.ticked.get(id), id.startsWith('todo-imsg-')), how: 'You ticked it', byHand: true });
    const best = found.sort((a, b) => b.upTo - a.upTo || b.byHand - a.byHand || b.at - a.at)[0];
    return best && { ...best, last: Math.max(...found.map(f => f.at)) };
  };
  for (const c of threads) {
    const hit = settle(namesOf(c));
    if (hit) settled.set(namesOf(c)[0], { ...hit, since: lastIn(c) > hit.upTo });
  }

  // ── the to-dos behind them, and those closed in another way ────────────────
  const how = new Map();
  const threadOf = t => t.conversationKey && threads.find(c => namesOf(c).includes(t.conversationKey));
  for (const t of tasks) {
    const c = threadOf(t), hit = t.status !== 'completed' && !t.putBack && t.conversationKey && (c ? settled.get(namesOf(c)[0]) : settle([t.conversationKey]));
    if (!hit || hit.upTo < ms(t.askedAt || t.addedAt)) continue;
    how.set(t.id, hit.how);
    Object.assign(t, { status: 'completed', completedAt: iso(hit.at), completedBy: hit.byHand ? 'hand' : 'proof', completedFrom: '', detectedAt: hit.byHand ? iso(hit.at) : iso(now) });
  }
  const covered = (id, names, at) => [...record.values()].some(e => e.id !== id && ((e.tasks || []).includes(id) || share(namesOf(e), names)) && Math.abs(e.at - at) < DAY);
  for (const t of tasks) {
    const at = ms(t.completedAt), c = threadOf(t);
    if (t.status !== 'completed' || !at || now - at > RECORD_DAYS * DAY || covered(t.id, namesOf(t), at)) continue;
    record.set(t.id, {
      id: t.id, text: titleOf(t, c), account: t.account || '', kind: t.origin === 'own' ? 'own' : namesOf(t)[0]?.startsWith('imsg:') ? 'text' : 'email', ...(t.origin === 'own' ? ownWords(t) : {}), thread: t.conversationKey || '', aliases: c?.aliases || [], tasks: [], asked: ms(t.askedAt || t.addedAt),
      at, upTo: upTo(at, isText(t)), how: t.completedBy === 'hand' ? 'You ticked it' : how.get(t.id) || record.get(t.id)?.how || 'You answered', byHand: t.completedBy === 'hand'
    });
  }
  // Rows of the page that were never a to-do of their own.
  for (const c of threads) {
    const hit = settled.get(namesOf(c)[0]), id = namesOf(c).flatMap(todoIds).find(x => ticks.ticked.has(x));
    if (!hit?.byHand || !id || record.has(id) || covered(id, namesOf(c), hit.at)) continue;
    record.set(id, { id, text: titleOf({}, c), account: c.account || '', kind: c.key ? 'text' : 'email', thread: namesOf(c)[0], aliases: c.aliases || [], tasks: [], asked: 0, at: hit.at, upTo: hit.upTo, how: hit.how, byHand: true });
  }
  return { record: [...record.values()].sort((a, b) => b.at - a.at).slice(0, RECORD_MOST), settled };
}

export function reopen(t) {
  for (const k of ['completedAt', 'completedBy', 'completedFrom', 'detectedAt']) delete t[k];
  Object.assign(t, { status: 'open', putBack: true, notDone: true });
}

/** What the row said while it was still to do. */
function titleOf(t, c) {
  const texter = (String(t.text).match(/^Reply to iMessage from (.+)$/) || [])[1] || (c?.key && c.name);
  if (texter) return answerText(texter);
  const subject = String(c?.latestMessage?.subject || t.subject || '').replace(/^(?:(?:re|fwd?):\s*)+/i, '');
  if (!subject || t.putBack) return t.text || subject;
  const from = String([...(c?.messages || [])].reverse().find(m => !m.fromMe && !m.isAside)?.from || t.askedBy || '').replace(/^"?([^"<]*?)"?\s*<([^>]+)>.*$/, (_, n, e) => n.trim() || e);
  return `Answer${from ? ` ${from}` : ''}: ${subject}`;
}
