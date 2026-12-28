/**
 * Action-item lifecycle + reply-pattern observation.
 *
 * Tasks persist in state until completed. Completion happens two ways:
 *   - manually, in the page (browser localStorage; invisible to the pipeline)
 *   - automatically, when the sent-mail scan shows {{NAME}} replied on the task's
 *     conversation AFTER the task was raised (`completedBy: 'reply'`)
 * Auto-completed tasks linger for one day under "Recently completed" before
 * being purged, so {{NAME}} sees the system noticed his reply.
 *
 * Reply patterns: each observed {{NAME}}-reply (correspondent, latency from their
 * message to his answer) is folded into a per-correspondent profile in state,
 * giving the analysis step grounded context about his habits — e.g. flagging
 * silence that is unusual for a correspondent he normally answers quickly.
 */

import { normalizeSubject, participantsOf, canonAddress } from './continuity.mjs';

const DAY_MS = 24 * 3600 * 1000;

/**
 * When a task was raised. Tasks are only stamped with `addedAt` once they are
 * persisted (run-state-update), so a task raised in the current run has none —
 * it is new, i.e. `now`.
 *
 * The subtlety this guards: `Date.parse(t.addedAt || 0)` reads as "epoch when
 * absent" but Date.parse takes a *string*, so 0 stringifies to "0" and parses
 * as the year 2000. Every unstamped task therefore looked 26 years old, and
 * retainTasks dropped all of them — which silently emptied the action-items
 * checklist for both email and iMessage todos.
 */
function taskAddedAt(task, now) {
  const parsed = Date.parse(task?.addedAt || '');
  return Number.isNaN(parsed) ? now.getTime() : parsed;
}

/** Merge prior tasks (any status) ahead of today's freshly raised todos, oldest first. */
export function carryForwardTasks(todayTodos, priorTasks) {
  const ids = new Set(todayTodos.map(t => t.id).filter(Boolean));
  const carried = [];
  for (const prior of priorTasks || []) {
    if (!prior.id || ids.has(prior.id)) continue;
    ids.add(prior.id);
    carried.push(prior.status === 'completed' ? { ...prior } : { ...prior, carriedForward: true });
  }
  carried.sort((a, b) => String(a.addedAt || '').localeCompare(String(b.addedAt || '')));
  return [...carried, ...todayTodos];
}

/**
 * Collapse open tasks that ask for the same thing: same conversation, or same
 * wording. First occurrence wins, so a carried-forward task (with its addedAt
 * and age) outranks a fresh duplicate, but it takes over the newer message date
 * so that only an answer to the LATEST ask can close it.
 *
 * Open and completed tasks never collapse into each other. A task {{NAME}} has just
 * answered would otherwise swallow the new question that arrived after it.
 */
export function dedupeTasks(tasks) {
  const seen = new Map();
  const out = [];
  for (const t of tasks || []) {
    // His own tasks stay as he wrote them.
    if (t?.origin === 'own') { out.push(t); continue; }
    // What he put off is not the same as what is open on that thread now.
    const state = t?.status === 'completed' ? 'done' : t?.later ? `later ${t.later.until}` : 'open';
    const text = String(t?.text || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const keys = [text && `${state}|t|${text}`, t?.conversationKey && `${state}|c|${t.conversationKey}`].filter(Boolean);
    const first = keys.map(k => seen.get(k)).find(Boolean);
    if (first) {
      if (t.askedAt && (!first.askedAt || t.askedAt > first.askedAt)) first.askedAt = t.askedAt;
      continue;
    }
    for (const k of keys) seen.set(k, t);
    out.push(t);
  }
  return out;
}

/** Whether a briefing has set this task aside, by itself or with its thread, and nobody has written since. */
export function isSetAside(task, setAside) {
  return (setAside || []).some(a => ((a.task && a.task === task.id) || (a.thread && [task.conversationKey, ...(task.aliases || [])].includes(a.thread))) &&
    !(Date.parse(task.askedAt || '') > Date.parse(a.at)));
}

/** Find a task's conversation by any identity the thread has ever had. */
export function conversationIndex(conversations) {
  const byKey = new Map();
  for (const c of conversations || []) {
    for (const k of [c.conversationKey, ...(c.aliases || [])]) if (k && !byKey.has(k)) byKey.set(k, c);
  }
  return byKey;
}

/**
 * The answer to a task whose question has left the scan. Mail that reached only
 * the personal inbox is out of view after two days; if {{NAME}} then answers it from
 * a work address, that answer arrives alone, under a key the task never had.
 * Accepted only as a reply with the same subject to the person who asked.
 */
function answerElsewhere(task, conversations) {
  const subject = normalizeSubject(task.subject);
  const person = task.askedBy && canonAddress(task.askedBy);
  const asked = Date.parse(task.askedAt || '');
  if (!subject || !person || Number.isNaN(asked)) return null;
  const hits = (conversations || []).filter(c => c.benAnswer?.internalDate > asked &&
    normalizeSubject(c.benAnswer.subject) === subject && /^\s*re\s*:/i.test(c.benAnswer.subject) &&
    participantsOf(c).has(person));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Auto-complete open tasks {{NAME}} has answered, from whichever account. Mutates
 * and returns the task list.
 *
 * With `askedAt` (the date of the message that raised the task) any answer
 * after it counts, even if others have written since. Tasks from before that
 * field existed fall back to the stricter old test: {{NAME}} spoke last, and after
 * the task was raised. One exception clears the backlog the split threads left
 * behind: when his work mailbox shows the thread no longer waits on him, the
 * task was raised only because his answer had not been seen.
 */
export function applyReplyCompletions(tasks, conversations, now = new Date()) {
  const byKey = conversationIndex(conversations);
  for (const t of tasks) {
    if (t.status === 'completed' || !t.conversationKey) continue;
    const convo = byKey.get(t.conversationKey) || answerElsewhere(t, conversations);
    if (!convo) continue;
    if (!t.conversationKey.startsWith('imsg:')) t.conversationKey = convo.conversationKey;

    const latest = convo.latestMessage;
    const asked = Date.parse(t.askedAt || '');
    const answer = convo.benAnswer || (latest?.fromMe ? latest : null);
    const legacy = Number.isNaN(asked);
    const misread = legacy && t.addedAt && convo.benAnswer && (convo.accountsSeen || []).length > 1 &&
      ['waiting_on_other', 'thread_continued'].includes(convo.status);
    const settled = legacy
      ? misread || (latest?.fromMe && latest.internalDate > taskAddedAt(t, now))
      : answer?.internalDate > asked;
    if (!settled) continue;

    const by = answer;
    t.status = 'completed';
    t.completedAt = new Date(by.internalDate).toISOString();
    t.completedBy = 'reply';
    t.completedFrom = by.sourceAccount || '';
    t.detectedAt = now.toISOString();
  }
  return tasks;
}

/** When he last wrote to each person by themselves, by the name in his contacts. */
export function wroteTo(texts) {
  const last = new Map();
  for (const m of texts || []) {
    const name = m.sender_name, at = Date.parse(m.date || '');
    // Only a chat with one person, and one whose name is known.
    if (!m.is_from_me || !at || !name || name === m.handle || m.chat_id !== m.handle) continue;
    if (at > (last.get(name) || 0)) last.set(name, at);
  }
  return last;
}

/**
 * One person can have several chats: a phone number, an address, a group. A text
 * asked in one is settled when he writes to that person in another. Mutates the tasks.
 */
export function answeredInAnotherChat(tasks, texts, now = new Date()) {
  const last = wroteTo(texts);
  for (const t of tasks) {
    if (t.status === 'completed' || !String(t.conversationKey || '').startsWith('imsg:')) continue;
    const at = last.get((String(t.text).match(/^Reply to iMessage from (.+)$/) || [])[1]);
    if (!(at > (Date.parse(t.askedAt || '') || taskAddedAt(t, now)))) continue;
    Object.assign(t, { status: 'completed', completedAt: new Date(at).toISOString(), completedBy: 'reply', completedFrom: '', detectedAt: now.toISOString() });
  }
  return tasks;
}

/**
 * Retention policy: open tasks live 45 days; completed tasks linger one day
 * past DETECTION (not past the reply itself, so a reply found today still
 * gets its day on the page), then drop. Capped to bound state growth.
 *
 * Text asks get 14 days, not 45. They auto-complete only while their chat is
 * inside the export's rolling window, so one older than that can never close
 * on its own, and a two-week-old "reply to this text" is no longer actionable.
 *
 * Over the cap, what to keep is decided by rank, never by position. The list
 * arrives oldest-first (carryForwardTasks puts prior tasks ahead so dedupe
 * keeps their original date), and a plain slice therefore dropped every task
 * raised today once the list filled: on 10/09 the newest of its 59 items was
 * from 10/03, and every text ask and follow-up raised since had been dropped.
 */
export function retainTasks(tasks, now = new Date(), { openMaxDays = 45, textMaxDays = 14, completedLingerDays = 1, cap = 60 } = {}) {
  const out = [];
  for (const t of tasks || []) {
    if (t.status === 'completed') {
      const anchor = Date.parse(t.detectedAt || t.completedAt || 0);
      if (anchor && now - anchor > completedLingerDays * DAY_MS) continue;
    } else {
      // His own stay until he ticks them, and what he put off until its day has come.
      if (t.origin === 'own') { out.push(t); continue; }
      const added = Math.max(taskAddedAt(t, now), Date.parse(t.later?.until || '') || 0);
      // Keyed on the chat key, not origin: system notices such as the token
      // warning also carry origin 'imessage' but are not replies to anyone.
      const isTextAsk = String(t.conversationKey || '').startsWith('imsg:');
      const maxDays = isTextAsk ? textMaxDays : openMaxDays;
      if (now - added > maxDays * DAY_MS) continue;
    }
    out.push(t);
  }
  // The cap bounds OPEN items only. A completed task must always survive: if
  // it were cut here, run-state-update would find no completed copy and keep
  // the stored open one, silently undoing the completion. Completed tasks
  // leave within a day anyway, so they cannot accumulate.
  const free = t => t.status === 'completed' || t.origin === 'own' || Boolean(t.later);
  const openCount = out.filter(t => !free(t)).length;
  if (openCount <= cap) return out;

  // Priority first, then newest; ties keep list order.
  const PRIORITY = { high: 0, medium: 1, low: 2 };
  const keep = new Set(
    out.map((t, i) => ({ t, i }))
      .filter(x => !free(x.t))
      .sort((a, b) =>
        (PRIORITY[a.t.priority] ?? 1) - (PRIORITY[b.t.priority] ?? 1) ||
        taskAddedAt(b.t, now) - taskAddedAt(a.t, now) ||
        a.i - b.i)
      .slice(0, cap)
      .map(x => x.i)
  );
  return out.filter((t, i) => free(t) || keep.has(i));
}

/**
 * Extract {{NAME}}-reply observations from full conversations (must carry message
 * lists with fromMe/internalDate/from): for each conversation whose latest
 * message is {{NAME}}'s, find the preceding other-party message and measure latency.
 */
export function extractReplyObservations(conversations) {
  const out = [];
  for (const c of conversations || []) {
    const msgs = (c.messages || []).filter(m => !m.isAside);
    const latest = msgs[msgs.length - 1];
    if (!latest?.fromMe || !latest.internalDate) continue;
    let prev = null;
    for (let i = msgs.length - 2; i >= 0; i--) {
      if (!msgs[i].fromMe) { prev = msgs[i]; break; }
    }
    if (!prev?.internalDate) continue;
    const { name, email } = parseAddress(prev.from);
    if (!email) continue;
    out.push({
      conversationKey: c.conversationKey,
      correspondent: email,
      name,
      repliedAt: new Date(latest.internalDate).toISOString(),
      latencyMs: latest.internalDate - prev.internalDate,
      account: latest.sourceAccount || ''
    });
  }
  return out;
}

/**
 * Fold reply observations into the persistent per-correspondent profile.
 * Idempotent per correspondent via the lastReplyAt guard, so re-observing the
 * same reply on consecutive runs does not double-count. Pruned by recency.
 */
export function updatePatterns(patterns, observations, now = new Date(), { cap = 100 } = {}) {
  const next = { correspondents: { ...(patterns?.correspondents || {}) }, updatedAt: now.toISOString() };
  for (const obs of observations || []) {
    const prior = next.correspondents[obs.correspondent];
    if (prior?.lastReplyAt && obs.repliedAt <= prior.lastReplyAt) continue; // already counted
    const replies = (prior?.replies || 0) + 1;
    const totalLatencyMs = (prior?.totalLatencyMs || 0) + obs.latencyMs;
    next.correspondents[obs.correspondent] = {
      name: obs.name || prior?.name || '',
      replies,
      totalLatencyMs,
      avgReplyHours: Math.round(totalLatencyMs / replies / 3600000 * 10) / 10,
      lastReplyAt: obs.repliedAt,
      lastAccount: obs.account || prior?.lastAccount || ''
    };
  }
  const entries = Object.entries(next.correspondents)
    .sort(([, a], [, b]) => String(b.lastReplyAt || '').localeCompare(String(a.lastReplyAt || '')))
    .slice(0, cap);
  next.correspondents = Object.fromEntries(entries);
  return next;
}

function parseAddress(from) {
  const s = String(from || '');
  const m = s.match(/^"?([^"<]*?)"?\s*<([^>]+)>/);
  if (m) return { name: m[1].trim(), email: m[2].trim().toLowerCase() };
  const bare = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+/i);
  return { name: '', email: bare ? bare[0].toLowerCase() : '' };
}
