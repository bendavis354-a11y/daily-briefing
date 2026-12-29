/**
 * Merge the agent-written brief into briefing.json and carry item memory
 * into the state-update payload.
 *
 * The daily routine's analysis step writes /tmp/brief.json following the
 * `brief` block of schemas/briefing.schema.json (BLUF + numbered priority
 * items). This script:
 *   1. validates it (clear errors so the agent can self-correct and rerun),
 *   2. backfills thread links from the gathered sections by conversationKey,
 *   3. sets briefing.brief and rewrites briefing.json,
 *   4. appends each item's `memory` to /tmp/briefing-state-update.json so
 *      run-state-update.mjs persists storylines for tomorrow's run.
 *
 * Suggested wording for a reply has one place, the `reply` of a step (stories.mjs). It is
 * shown to be copied; nothing here sends or saves it.
 *
 * Usage: node src/merge-narrative.mjs [/tmp/brief.json]
 */
import './trouble.mjs';
import fs from 'node:fs';
import { contradictions } from './thread-digest.mjs';
import { resolveStories } from './stories.mjs';
import { buildWatch } from './proof.mjs';
import { fillUp, restore } from './keep.mjs';
import { takeRelated } from './own.mjs';
import { listed, takeGuesses } from './names.mjs';
import { resolveProjects } from './projects.mjs';
import { signKey } from './update-digest.mjs';
import { EVENTS_FILE, KINDS, SOURCES_FILE, resolveKit } from './action-kit.mjs';

const briefPath = process.argv[2] || process.env.BRIEF_JSON || '/tmp/brief.json';
const briefingPath = process.env.BRIEFING_JSON || 'briefing.json';
const stateUpdatePath = '/tmp/briefing-state-update.json';
const updatePath = '/tmp/update.json'; // written by the gather step of an update

const fail = msg => { console.error(`BRIEF INVALID: ${msg}`); process.exit(1); };

let brief;
try {
  brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'));
} catch (err) {
  fail(`cannot read ${briefPath}: ${err.message}`);
}

// ── An update names only what is different; the rest comes from the last brief ─
const run = JSON.parse(fs.readFileSync(briefingPath, 'utf8')).metadata || {};
let kept = null;
if (run.kind === 'update') {
  const filled = fillUp(brief, JSON.parse(fs.readFileSync(updatePath, 'utf8')), run.generatedAt);
  if (filled.problems.length) fail(`the update leaves something open:\n  ${filled.problems.join('\n  ')}`);
  ({ brief, kept } = filled);
  brief.quiet ||= !brief.items?.length; // nothing was waiting before, and nothing is now
}

// ── Structural validation (friendly errors for the agent) ────────────────────
if (!brief.bottomLine || typeof brief.bottomLine !== 'string') fail('missing "bottomLine" (1–3 sentence BLUF)');
if (brief.bottomLine.length > 320) fail('"bottomLine" over 320 chars — this is a BLUF, tighten it');
for (const [i, it] of (brief.items || []).entries()) {
  if (it.kept) continue;
  for (const [f, cap] of [['synopsis', 240], ['background', 220], ['development', 220], ['assessment', 220], ['action', 90]]) {
    if (it[f] && it[f].length > cap) console.warn(`WARN items[${i}].${f} is ${it[f].length} chars (cap ~${cap}) — tighten`);
  }
}
if (brief.keyPoints && (!Array.isArray(brief.keyPoints) || brief.keyPoints.length > 5)) fail('"keyPoints" must be an array of at most 5 strings');
if (!Array.isArray(brief.items) || (!brief.items.length && brief.quiet !== true)) fail('"items" must be a non-empty array (3–6 priority items). If nothing at all needs {{NAME}}, say so in "bottomLine" and add "quiet": true');
if (brief.items.length > 6) fail(`${brief.items.length} items — cap is 6; demote the extras to otherDevelopments`);

const plain = brief.items.filter(it => !it.kept && it.development && !it.synopsis);
if (plain.length) console.warn(`WARN ${plain.map(it => `"${it.id}"`).join(', ')}: no "synopsis", the line a closed story shows. Without it the page takes the development.`);
const STATUSES = ['action_required', 'awaiting_reply', 'monitoring', 'new', 'resolved'];
brief.items.forEach((item, i) => {
  const at = `items[${i}]`;
  if (!item.id) fail(`${at}: missing "id" (stable slug, e.g. "seed-order")`);
  if (!item.title) fail(`${at}: missing "title"`);
  if (!item.development) fail(`${at}: missing "development" (what changed since the last brief)`);
  if (!item.status) fail(`${at}: missing "status"`);
  if (!STATUSES.includes(item.status)) fail(`${at}: status "${item.status}" not one of ${STATUSES.join('/')}`);
  if (item.status === 'action_required' && !item.action) fail(`${at}: status is action_required but "action" is empty`);
  if (item.calendarSuggestion && !item.calendarSuggestion.title) fail(`${at}.calendarSuggestion: needs "title"`);
  // Wording for a reply belongs in a step's `reply`, where it is checked against the thread.
  if (item.actions || item.replyDraft || item.body) fail(`${at}: reply drafts / action buttons do not go here. Suggested wording belongs in the "reply" of a step, everything else in "actionKit"`);
});

// Priority runs 5 = most urgent; the page sorts descending. On 10/09 the scale
// was read as 1 = most urgent, which reversed the whole page. The renderer now
// always sorts resolved items last, so that alone cannot top the page again;
// this only warns, since a hard failure would stall an unattended run over a
// judgement call. A resolved item with an explicit priority above EVERY
// action_required item is the tell that the scale itself is backwards.
brief.items.forEach((item, i) => {
  const p = item.priority;
  if (p !== undefined && (!Number.isInteger(p) || p < 1 || p > 5)) {
    fail(`items[${i}]: priority ${JSON.stringify(p)} must be an integer 1–5 (5 = most urgent)`);
  }
});
const openPriorities = brief.items
  .filter(it => it.status === 'action_required' && Number.isInteger(it.priority))
  .map(it => it.priority);
if (openPriorities.length) {
  const highestOpen = Math.max(...openPriorities);
  const inverted = brief.items.filter(it =>
    it.status === 'resolved' && Number.isInteger(it.priority) && it.priority > highestOpen);
  if (inverted.length) {
    console.warn(`WARN priority may be inverted: ${inverted.map(it => `"${it.id}" (resolved, ${it.priority})`).join(', ')} ` +
      `outranks every action_required item (highest ${highestOpen}). Priority is 5 = most urgent; ` +
      `if you meant 1 = most urgent, the whole page is in reverse order.`);
  }
}

for (const [i, c] of (brief.corrections || []).entries()) {
  if (!c.id || !c.memory) fail(`corrections[${i}]: needs the storyline's "id" and its corrected "memory"`);
  if (brief.items.some(it => it.id === c.id)) fail(`corrections[${i}]: "${c.id}" is one of the items; correct its "memory" there`);
}
for (const [i, d] of (brief.otherDevelopments || []).entries()) {
  if (!d.text) fail(`otherDevelopments[${i}]: missing "text"`);
}

// ── Fact check: never report {{NAME}} as silent on a thread he answered ───────────
// Fails rather than warns. This is the error that costs the brief its reader's
// trust, and the fix is always the same: read what he sent and say so.
const answersPath = process.env.BEN_ANSWERS_JSON || '/tmp/own-answers.json';
if (fs.existsSync(answersPath)) {
  const wrong = contradictions(brief, JSON.parse(fs.readFileSync(answersPath, 'utf8')));
  if (wrong.length) {
    fail('the brief says {{NAME}} has not answered, but he spoke last on the thread:\n' + wrong.map(w =>
      `  ${w.label}: "${w.claim}"\n    {{NAME}} wrote ${w.answer.at} from ${w.answer.account} on "${w.answer.subject}": ${w.answer.text}`).join('\n') +
      '\nCorrect the statement (see /tmp/threads.md). If it concerns a different matter he really has left open, set "checkedReply": true on that entry.');
  }
}

// ── Action kits: look up what each one names, refuse what was not gathered ───
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const gathered = { events: readJson(EVENTS_FILE, []), ...readJson(SOURCES_FILE, {}) };
const kitProblems = [];
for (const [where, list] of [['items', brief.items], ['otherDevelopments', brief.otherDevelopments || []]]) {
  list.forEach((entry, i) => {
    if (!entry.actionKit || entry.kept) return;
    const { kit, problems } = resolveKit(entry.actionKit, gathered);
    kitProblems.push(...problems.map(p => `  ${where}[${i}].actionKit: ${p}`));
    entry.actionKit = kit;
  });
}
if (kitProblems.length) fail(`an action kit cannot be used:\n${kitProblems.join('\n')}\nFix it or remove it; see prompts/action-kits.md.`);
const bare = brief.items.filter(it => !it.kept && it.action && !it.actionKit && !it.calendarSuggestion && it.status !== 'resolved');
if (bare.length) {
  console.warn(`WARN ${bare.map(it => `"${it.id}"`).join(', ')}: action without an "actionKit", so {{NAME}} has to find the event, page or number himself. ` +
    `Read prompts/action-kits.md, add one (${KINDS.join('/')}) where it helps, and merge again.`);
}

// ── Merge into briefing.json ─────────────────────────────────────────────────
const briefing = JSON.parse(fs.readFileSync(briefingPath, 'utf8'));

// Point every entry at its thread in the account it belongs to. Resolved from
// the scan, not from what the brief supplies: the analysis step often holds only
// the personal copy's id, and that copy is the wrong place to answer work mail.
const linksPath = process.env.THREAD_LINKS_JSON || '/tmp/thread-links.json';
const known = fs.existsSync(linksPath) ? JSON.parse(fs.readFileSync(linksPath, 'utf8')).sort((x, y) => y.at - x.at) : [];
for (const entry of [...brief.items, ...(brief.otherDevelopments || [])]) {
  if (entry.kept) continue;
  const keys = entry.conversationKeys || [];
  const hit = (entry.viewThreadId && known.find(k => k.threadIds.includes(entry.viewThreadId))) ||
    known.find(k => k.names.some(n => keys.includes(n)));
  if (!hit?.links.viewThreadId) continue;
  const { home, files, best, attached, ...links } = hit.links;
  Object.assign(entry, links, files.length ? { files } : {}, attached?.length ? { attached } : {});
}

// ── Stories: sources, questions, steps and the trail (see stories.mjs) ───────
const refsPath = process.env.REFS_JSON || '/tmp/refs.json';
const names = readJson(stateUpdatePath, {}).names;
if (fs.existsSync(refsPath)) {
  const evidence = { ...JSON.parse(fs.readFileSync(refsPath, 'utf8')), upcoming: gathered.events };
  const { errors, warnings } = resolveStories(brief, evidence, known);
  errors.push(...askedAgain(brief, briefing.sections?.done));
  if (names) {
    errors.push(...takeGuesses(brief.whoIs, evidence, names));
    briefing.sections.texters = listed(names);
  }
  for (const w of warnings) console.warn(`WARN ${w}`);
  if (kept && !errors.length) restore(brief, kept);
  // An update's older actions are back only once the rest is right.
  if (briefing.sections?.projects && !(kept && errors.length)) {
    const done = resolveProjects(brief, briefing.sections.projects, evidence, known, { update: Boolean(kept) });
    errors.push(...done.errors);
    done.warnings.forEach(w => console.warn(`WARN ${w}`));
    briefing.sections.projects = done.projects;
  }
  // The email behind a task of his own goes on the page and into the memory.
  errors.push(...takeRelated(brief.related, briefing.sections?.todos || [], evidence, known));
  if (errors.length) fail(`the evidence does not check out:\n  ${errors.join('\n  ')}`);
}

/** Steps that are on record as done. Asking for one again under its old id would undo the tick. */
function askedAgain(b, done = []) {
  const lists = [...b.items.map((it, i) => [`items[${i}].steps`, it.id, it.kept ? [] : it.steps]), ['otherActions', 'other', b.otherActions]];
  return lists.flatMap(([where, prefix, steps]) => (steps || []).flatMap((s, n) => {
    const f = done.find(x => x.id === `step:${prefix}:${s.id}` && (x.byHand || !s.checkedReply));
    if (f?.byHand) return [`${where}[${n}]: {{NAME}} ticked "${s.id}" himself. Remove it; a new request needs a new id`];
    return f ? [`${where}[${n}]: "${s.id}" was asked for before and is done (${f.how}). Remove it, give a new request a new id, or set "checkedReply": true if it is still open`] : [];
  }));
}

delete brief.whoIs; // kept with the numbers
briefing.brief = brief;
delete briefing.narrative; // retire the old block if a stale one is present
fs.writeFileSync(briefingPath, JSON.stringify(briefing, null, 2));
console.log(`Brief merged into ${briefingPath} (${brief.items.length} items, ${(brief.otherDevelopments || []).length} other developments)`);

// ── Carry item memory into the state-update payload ──────────────────────────
try {
  const update = JSON.parse(fs.readFileSync(stateUpdatePath, 'utf8'));
  update.arcs = brief.items.map(it => ({
    id: it.id,
    title: it.title,
    account: it.account || '',
    status: it.status,
    priority: it.priority || 3,
    memory: it.memory || it.development || '',
    // So tomorrow's run can reuse the ids, which keep his ticks in place.
    actions: (it.steps || []).map(s => ({ id: s.id, text: s.text })),
    conversationKeys: it.conversationKeys || []
  }));
  update.projects = briefing.sections?.projects;
  if (names) update.names = names;
  for (const t of briefing.sections?.todos || []) if (t.help) Object.assign(update.todos?.find(x => x.id === t.id) || {}, { help: t.help });
  update.kind = run.kind || 'full';
  update.schedule = run.schedule;
  update.writtenAt = run.generatedAt;
  update.brief = brief;
  update.calendar = gathered.events.map(({ title, start, end, allDay, location, calendarId, benResponse }) => ({ title, start, end, allDay, location, calendarId, benResponse }));
  update.signs = (briefing.sections?.signs || []).map(signKey);
  update.setAside = (brief.asideTasks || []).filter(a => !a.kept && (a.task || a.thread));
  update.corrections = brief.corrections || [];
  if (brief.alert) update.alert = String(brief.alert);
  // What would show each action is done, for the refresh and tomorrow's run.
  update.watch = buildWatch(brief, briefing.sections?.invitations, new Date(briefing.metadata?.generatedAt || Date.now()));
  fs.writeFileSync(stateUpdatePath, JSON.stringify(update, null, 2));
  console.log(`Watching ${update.watch.length} actions for signs that they are done`);
  console.log(`Item memory staged for state update (${update.arcs.length} storylines)`);
} catch (err) {
  console.warn(`Could not stage item memory (${err.message}) — run the gather step before merge-narrative.`);
}
