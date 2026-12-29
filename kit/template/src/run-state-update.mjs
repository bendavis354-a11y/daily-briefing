/**
 * Merge this run's results into the assistant state and write the encrypted
 * state.enc for the deploy step to commit to claude/briefing. Reads the current
 * state from the same repo store (see state-store.mjs); no Google credentials
 * are involved anywhere in state persistence.
 */
import './trouble.mjs';
import fs from 'node:fs';
import { remember } from './buckets.mjs';
import { onlyChosen } from './chosen.mjs';
import { isSetAside, retainTasks, updatePatterns } from './tasks.mjs';
import { loadDurableState, saveStateLocal, STATE_FILE } from './state-store.mjs';
import { ownWords } from './own.mjs';
import { localDate } from './when.mjs';

const now = new Date();
const nextStateOut = process.env.NEXT_STATE_FILE || '/tmp/next-state.json';

// Load cached state update data (conversations + todos) from the gather step.
const updateData = JSON.parse(fs.readFileSync('/tmp/briefing-state-update.json', 'utf8'));

// Load the current state to merge onto (encrypted repo store; see state-store.mjs).
const currentState = onlyChosen(loadDurableState());

// Rebuild conversations map (durable memory for ignore/snooze/done + continuity).
const newConversations = { ...currentState.conversations };
for (const c of updateData.conversations) {
  const key = c.conversationKey;
  const prior = [key, ...(c.aliases || [])].map(k => currentState.conversations[k]).find(Boolean) || {};
  newConversations[key] = {
    conversationKey: key,
    status: c.status,
    accountsSeen: c.accountsSeen,
    latestRfcMessageId: c.latestRfcMessageId || prior.latestRfcMessageId,
    subject: c.latestSubject || prior.subject,
    from: prior.from,
    gmailThreadIdByAccount: {
      ...(prior.gmailThreadIdByAccount || {}),
      ...(c.gmailThreadIdByAccount || {}),
      ...(c.sourceAccount && c.latestGmailThreadId ? { [c.sourceAccount]: c.latestGmailThreadId } : {})
    },
    lastSeenAt: now.toISOString(),
    summary: prior.summary || '',
    gmailThreadIds: prior.gmailThreadIds || []
  };
}

// Persist storylines — the narrative memory that lets tomorrow's briefing tell
// a continuing story instead of starting cold. Each arc carries a compact
// `memory` line ("what to remember for tomorrow"). Keep arcs briefed within the
// last 45 days; stale storylines age out.
const CUTOFF_MS = 45 * 24 * 3600 * 1000;
const today = localDate(now.getTime());
/**
 * One dated note a day, seven in all. There can be several runs in a day, and a
 * note for each would leave no room for last week: a later run replaces the day's.
 */
const keepNotes = (history, note) => {
  const byDay = new Map();
  for (const line of [...(history || []), ...(note ? [`${today}: ${note}`] : [])]) {
    const day = line.slice(0, 10);
    byDay.delete(day);
    byDay.set(day, line);
  }
  return [...byDay.values()].slice(-7);
};
const storylines = {};
for (const [id, s] of Object.entries(currentState.storylines || {})) {
  const last = Date.parse(s.lastBriefedAt || 0);
  if (last && now - last < CUTOFF_MS) storylines[id] = { ...s, history: keepNotes(s.history) };
}
for (const arc of updateData.arcs || []) {
  const prior = storylines[arc.id] || {};
  storylines[arc.id] = {
    ...prior,
    id: arc.id,
    title: arc.title,
    account: arc.account || prior.account || '',
    status: arc.status,
    priority: arc.priority,
    memory: arc.memory,
    actions: arc.actions || [],
    // Rolling history of the last few briefed beats, oldest → newest.
    history: keepNotes(prior.history, arc.memory),
    conversationKeys: [...new Set([...(prior.conversationKeys || []), ...(arc.conversationKeys || [])])].slice(-20),
    lastBriefedAt: now.toISOString()
  };
  // Stamp member conversations with their arc so continuity survives re-keying.
  for (const key of arc.conversationKeys || []) {
    if (newConversations[key]) newConversations[key].arcId = arc.id;
  }
}

// What the brief found out about a storyline it did not make a story of.
for (const fix of updateData.corrections || []) {
  const s = storylines[fix.id];
  if (!s) continue;
  Object.assign(s, { memory: fix.memory, history: keepNotes(s.history, fix.memory), ...(fix.closed ? { status: 'resolved' } : {}) });
}

// What it set aside, so the next run does not have to. An item comes back by itself
// when someone writes again (askedAt is then later than "at").
const setAside = new Map((currentState.setAside || []).filter(a => now - Date.parse(a.at) < CUTOFF_MS).map(a => [a.task || a.thread, a]));
for (const a of updateData.setAside || []) setAside.set(a.task || a.thread, { ...setAside.get(a.task || a.thread), task: a.task || '', thread: a.thread || '', why: a.why, at: updateData.writtenAt || now.toISOString() });

// Prune conversations nobody has seen in 90 days. The map only ever grew (2,612
// entries, about two thirds of state.enc by 10/09), and each daily commit adds
// a full copy of the encrypted file to the branch's history. An entry is a
// cache, not a decision (ignore/snooze live in their own lists): the scans
// look back 2 and 14 days, open tasks expire at 45, so a 90-day-silent thread
// that revives is simply rediscovered. Members of a live storyline are kept,
// as are legacy entries with no lastSeenAt, which can no longer grow in number.
const CONVERSATION_MAX_MS = 90 * 24 * 3600 * 1000;
let prunedConversations = 0;
for (const [key, c] of Object.entries(newConversations)) {
  const seen = Date.parse(c.lastSeenAt || '');
  if (Number.isNaN(seen) || now - seen <= CONVERSATION_MAX_MS) continue;
  if (c.arcId && storylines[c.arcId]) continue;
  delete newConversations[key];
  prunedConversations++;
}

// Build the action-item set. Items accumulate rather than being replaced: an
// item stays in memory until completed, so it keeps appearing in the briefing
// across days. Completion state from the gather step (auto-completed when the
// sent-mail scan shows {{NAME}} replied) is preserved; completed items linger one
// day past detection, open items age out after 45 days (retainTasks).
const tasksById = new Map();
for (const prior of currentState.openTasks || []) {
  if (prior.id) tasksById.set(prior.id, prior);
}
for (const t of updateData.todos || []) {
  const id = t.id || `task-${t.account || ''}-${t.text || ''}`;
  let prior = tasksById.get(id);
  // A new message on a thread {{NAME}} had answered is a new ask, not the old one.
  // Nor does it stay closed if he took his tick back, or said a sign was wrong. How far a
  // tick of his reaches was worked out by this run: the Mac may have sent an older text since.
  if (prior?.status === 'completed' && t.status !== 'completed' && (t.askedAt > (prior.completedAt || '') || t.notDone || prior.completedBy === 'hand')) prior = undefined;
  tasksById.set(id, {
    id,
    text: t.text || prior?.text || '',
    priority: t.priority || prior?.priority || 'medium',
    account: t.account || prior?.account || '',
    conversationKey: t.conversationKey || prior?.conversationKey || '',
    origin: t.origin || prior?.origin || 'email',
    // Kept deliberately: a text item outlives the rolling export window, and
    // without this the checklist line loses all trace of what was asked.
    context: t.context || prior?.context || '',
    askedAt: t.askedAt || prior?.askedAt || '',
    askedBy: t.askedBy || prior?.askedBy || '',
    subject: t.subject || prior?.subject || '',
    ...Object.fromEntries(['viewThreadAccount', 'viewThreadId', 'missingFrom', 'copyAccount', 'copyThreadId']
      .map(k => [k, (t.viewThreadId ? t[k] : prior?.[k]) || ''])),
    ...Object.fromEntries(['links', 'attached', 'words'].map(k => [k, t[k] || prior?.[k]]).filter(([, v]) => v?.length)),
    addedAt: t.addedAt || prior?.addedAt || now.toISOString(),
    lastSeenAt: now.toISOString(),
    ...(t.putBack && t.status !== 'completed' ? { putBack: true } : {}),
    // His own words on it (own.mjs).
    ...(t.origin === 'own' ? { ...ownWords(t), saidAt: t.saidAt || 0, ...(t.help || prior?.help ? { help: t.help || prior.help } : {}) } : {}),
    ...(t.later && t.status !== 'completed' ? { later: t.later } : {}),
    ...(t.status === 'completed' || prior?.status === 'completed'
      ? {
          status: 'completed',
          completedAt: t.completedAt || prior?.completedAt,
          completedBy: t.completedBy || prior?.completedBy || 'reply',
          completedFrom: t.completedFrom || prior?.completedFrom || '',
          detectedAt: t.detectedAt || prior?.detectedAt
        }
      : {})
  });
}
for (const g of updateData.ownGone || []) tasksById.delete(g.id);
// It is kept with the reason, in case he wants it back. What he moved back himself stays.
const wanted = new Set((updateData.todos || []).filter(t => t.wanted).map(t => t.id));
for (const [id, t] of tasksById) {
  const a = t.status !== 'completed' && !wanted.has(id) && [...setAside.values()].find(x => isSetAside(t, [x]));
  if (!a) continue;
  a.item = t;
  tasksById.delete(id);
}
const openTasks = retainTasks([...tasksById.values()], now);

// Fold observed {{NAME}}-replies into the per-correspondent habit profile. The
// lastReplyAt guard inside updatePatterns keeps re-observed replies (sent mail
// stays in the scan window for 14 days) from double-counting.
const patterns = updatePatterns(currentState.patterns, updateData.replyObservations || [], now);

// Build recent runs
const kind = updateData.kind || 'full';
const thisRun = {
  date: today,
  kind,
  completedAt: now.toISOString(),
  // How far it had read, to tell what a tick on it can have meant (done.mjs).
  writtenAt: updateData.writtenAt || '',
  textsAt: updateData.textsAt || '',
  success: true,
  emailsScanned: updateData.conversations.length,
  todos: (updateData.todos || []).length
};
// Longer than a tick is kept (45 days, up to four runs a day): what it reaches is told from them.
const recentRuns = [thisRun, ...(currentState.recentRuns || [])].slice(0, 200);

function pastWatch() {
  const fresh = new Set(updateData.watch.map(w => w.id)), seen = new Set();
  return [...(currentState.watch || []), ...(currentState.pastWatch || [])]
    .filter(w => !fresh.has(w.id) && !w.id.startsWith('invite:') && now - w.briefedAt < 14 * 86400000 && !seen.has(w.id) && seen.add(w.id))
    .map(({ proof, ...w }) => w).slice(0, 100);
}

const updatedState = {
  ...currentState,
  updatedAt: now.toISOString(),
  conversations: newConversations,
  storylines,
  openTasks,
  setAside: [...setAside.values()],
  patterns,
  // Who sends what where, the last week's mail by bucket, and what was chosen on the page.
  sorting: updateData.mail ? remember(updateData.mail) : currentState.sorting,
  // As they were last read, for a run that cannot reach them.
  ticks: updateData.ticks || currentState.ticks || {},
  // Who has which number, for those who are not in Contacts (names.mjs).
  names: updateData.names || currentState.names || {},
  // The newest brief's actions replace the last one's. With no brief, keep looking.
  watch: updateData.watch || currentState.watch || [],
  // A page left open can still be ticked for a while after that.
  pastWatch: updateData.watch ? pastWatch() : currentState.pastWatch || [],
  // What is finished (done.mjs).
  done: updateData.done || currentState.done || [],
  // What he keeps as a project, what was suggested, and what he said no to (projects.mjs).
  projects: updateData.projects || currentState.projects,
  // Tasks of his own that he removed, so that no old copy of the page brings one back (own.mjs).
  ownGone: updateData.ownGone || currentState.ownGone || [],
  // The finished brief and the calendar it was written on, for an update to build on.
  lastBrief: updateData.brief ? {
    kind, schedule: updateData.schedule, writtenAt: updateData.writtenAt, fullAt: kind === 'full' ? updateData.writtenAt : currentState.lastBrief?.fullAt,
    brief: updateData.brief, calendar: updateData.calendar || [], signs: updateData.signs || []
  } : currentState.lastBrief,
  // Up to when the mail of further accounts had come in (mailboxes.mjs).
  boxesAt: { ...currentState.boxesAt, ...updateData.boxesAt },
  // What his phone was told, so no run tells him twice.
  alerts: [...(currentState.alerts || []), ...(updateData.alert ? [{ at: now.toISOString(), text: updateData.alert }] : [])].slice(-10),
  recentRuns
};

// Persist: encrypted state file at the repo root, committed to claude/briefing
// by the deploy step. A plaintext copy goes to /tmp for inspection only.
saveStateLocal(updatedState);
fs.writeFileSync(nextStateOut, JSON.stringify(updatedState, null, 2));
console.log(`State written to ${STATE_FILE} (conversations=${Object.keys(newConversations).length}` +
  `${prunedConversations ? `, ${prunedConversations} pruned` : ''}, ` +
  `storylines=${Object.keys(storylines).length}, tasks=${openTasks.length}). Deploy step commits it.`);
