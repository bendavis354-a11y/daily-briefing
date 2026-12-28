/**
 * What Ben ticked on the page, as the runs see it.
 *
 * The page keeps his ticks, encrypted, in the text of one GitHub issue
 * (page/sync.js says why and how). Every run reads them before anything is written,
 * because they are the one sign of what he settled by phone or in person. His own word
 * outranks what the mail seems to show, both ways: a tick closes an action, and an
 * "Undo" keeps one open that was ticked for him by mistake.
 *
 * Not everyone sets this up. Without it a run works exactly as it did before.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { reopen } from './done.mjs';
import { decryptState } from './state-store.mjs';

export const TICKS = { repo: process.env.BRIEFING_REPO || 'bendavis354-a11y/daily-briefing', title: 'Daily briefing: saved ticks (encrypted, please do not edit)' };

const ms = iso => Date.parse(iso || '') || 0;

/** Ask GitHub through its own tool, which carries the run's sign-in. Unsigned requests from a shared address are refused. */
function issues() {
  const owner = TICKS.repo.split('/')[0];
  const out = execFileSync('gh', ['api', '-X', 'GET', `repos/${TICKS.repo}/issues`, '-f', 'state=open', '-f', `creator=${owner}`, '-f', 'sort=created', '-f', 'direction=asc', '-f', 'per_page=100'],
    { stdio: 'pipe', timeout: 60000, maxBuffer: 32 * 1024 * 1024 }).toString();
  // Anyone can open an issue on a public page, so only one of his own counts.
  return JSON.parse(out).filter(i => i.title === TICKS.title && !i.pull_request && i.user?.login?.toLowerCase() === owner.toLowerCase());
}

/** The entries in the text of the issue. The key kept beside them stays here. */
export function openTicks(body, password = process.env.BRIEFING_PASSWORD || undefined) {
  const text = String(body || '').match(/QkFTM[A-Za-z0-9+/]{60,}=*/)?.[0];
  if (!text) throw new Error('the issue holds no ticks');
  return decryptState(Buffer.from(text, 'base64'), password, 'the saved ticks').log || {};
}

/**
 * @param last the entries as an earlier run read them, for when they cannot be read now
 * @returns {{ status: 'read'|'off'|'failed', log: object }}
 */
export function loadTicks(last = {}, list = issues) {
  try {
    if (process.env.TICKS_FILE) return { status: 'read', log: JSON.parse(fs.readFileSync(process.env.TICKS_FILE, 'utf8')) };
    const issue = list().sort((a, b) => a.number - b.number)[0];
    return issue ? { status: 'read', log: openTicks(issue.body) } : { status: 'off', log: {} };
  } catch (err) {
    return { status: 'failed', log: last, error: String(err.stderr || err.message).trim().split('\n')[0] };
  }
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
    files: new Map(live('files').map(([id, [file]]) => [id, (file.parts || []).filter(Number.isInteger)])),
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
    if (t.status === 'completed' && t.completedBy === 'ben' && unticked.get(t.id) >= ms(t.completedAt)) reopen(t);
    if (t.status === 'completed' && t.completedBy === 'reply' && refused(undone.get(t.id), { how: 'You answered', at: ms(t.completedAt) })) reopen(t);
    if (t.status !== 'completed' && at && (t.putBack || t.origin === 'own' ? at : upTo(at, t.id.startsWith('todo-imsg-'))) >= asked) {
      const when = new Date(at).toISOString();
      Object.assign(t, { status: 'completed', completedAt: when, completedBy: 'ben', completedFrom: '', detectedAt: when });
    }
  }
}
