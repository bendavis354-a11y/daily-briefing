/**
 * What {{NAME}} ticked, added and put off on the page, as the runs see it.
 *
 * The page keeps all of it in its own private store, beside the buckets (page/sync.js says
 * how). Every run reads the store before anything is written, because it is the one sign of
 * what was settled by phone or in person. {{NAME}}'s own word outranks what the mail seems to
 * show, both ways: a tick closes an action, and an "Undo" keeps one open that was ticked by
 * itself by mistake.
 *
 * Where the page has no store, a run works without it.
 */
import fs from 'node:fs';
import { CHOICES_FILE } from './buckets.mjs';
import { reopen } from './done.mjs';

/** What is kept, one document each: `choices/log-done` and so on, { from, list: [{ id, at, value }] }. */
export const LOGS = ['done', 'undone', 'auto', 'aside', 'steps', 'dropped', 'projects', 'own', 'later', 'parts'];

const ms = iso => Date.parse(iso || '') || 0;

/** The documents as one log: { done: { id: [value or null, moment] } }. */
export function logOf(docs = {}) {
  const log = {};
  for (const name of LOGS) {
    const list = docs[`log-${name}`]?.list;
    if (!Array.isArray(list)) continue;
    log[name] = Object.fromEntries(list.filter(e => typeof e?.id === 'string' && Number.isFinite(e.at)).map(e => [e.id, [e.value ?? null, e.at]]));
  }
  return log;
}

/**
 * @param last the entries as an earlier run read them, for when they cannot be read now
 * @returns {{ status: 'read'|'off'|'failed', log: object }}
 */
export function loadTicks(last = {}, file = process.env.TICKS_FILE || CHOICES_FILE) {
  let got;
  try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { status: 'failed', log: last, error: 'the page was not asked (db_list, collection "choices")' }; }
  if (got.state === 'off') return { status: 'off', log: last };
  if (got.state !== 'ok' && got.state !== 'new') return { status: 'failed', log: last, error: 'the answer of the page could not be read' };
  return { status: 'read', log: logOf(got.docs) };
}

/** The entries by what they mean. A tick made for him is left out: the run finds that sign itself. */
export function readTicks(log = {}) {
  const live = name => Object.entries(log[name] || {}).filter(([, [value]]) => value !== null);
  const auto = new Set(live('auto').map(([id]) => id));
  return {
    ticked: new Map(live('done').filter(([id]) => !auto.has(id)).map(([id, [at]]) => [id, ms(at)])),
    // Taken back: not the same as never ticked, or no longer kept.
    unticked: new Map(Object.entries(log.done || {}).filter(([, [value]]) => value === null).map(([id, [, at]]) => [id, at])),
    undone: new Map(live('undone').map(([id, [sign]]) => [id, sign])),
    // What he added himself, and what he put off (own.mjs). Taken away means brought back.
    own: new Map(live('own').map(([id, [task, at]]) => [id, { ...task, on: Math.max(task.on || 0, at) }])),
    later: new Map(Object.entries(log.later || {}).map(([id, [value, at]]) => [id, { until: value?.until || '', on: value?.on || at }])),
    // What he said to each suggested project (projects.mjs).
    projects: new Map(live('projects').map(([id, [choice]]) => [id, choice])),
    parts: new Map(live('parts').map(([id, [part]]) => [id, part])),
    moved: new Map(live('aside').map(([id, [put]]) => [id, { aside: put.aside, at: ms(put.at) }]))
  };
}

/** Whether he has already said that this very sign does not mean it is done. The page decides the same way. */
const refused = (no, sign) => Boolean(no) && ((no.how === sign.how && sign.calendar) || ms(no.at) >= sign.at);

/**
 * Settle the actions of the last brief and the open to-dos by what he ticked. Mutates
 * both. A tick counts for what was asked before it, so a new question opens it again. A
 * to-do stands for a whole thread: there it counts for what the briefing had read
 * (`upTo`, see done.mjs).
 */
export function applyTicks({ ticked, unticked, undone }, { actions = [], tasks = [], upTo = at => at }) {
  for (const a of actions) {
    if (a.done && refused(undone.get(a.id), a.done)) { a.done = null; a.notDone = true; }
    const at = ticked.get(a.id);
    if (!a.done?.sure && at && at >= (a.asked || 0)) a.done = { sure: true, how: 'You ticked it', at, byHand: true };
  }
  for (const t of tasks) {
    const at = ticked.get(t.id), asked = ms(t.askedAt || t.addedAt);
    if (t.status === 'completed' && t.completedBy === 'hand' && unticked.get(t.id) >= ms(t.completedAt)) reopen(t);
    if (t.status === 'completed' && t.completedBy === 'reply' && refused(undone.get(t.id), { how: 'You answered', at: ms(t.completedAt) })) reopen(t);
    if (t.status !== 'completed' && at && (t.putBack || t.origin === 'own' ? at : upTo(at, t.id.startsWith('todo-imsg-'))) >= asked) {
      const when = new Date(at).toISOString();
      Object.assign(t, { status: 'completed', completedAt: when, completedBy: 'hand', completedFrom: '', detectedAt: when });
    }
  }
}
