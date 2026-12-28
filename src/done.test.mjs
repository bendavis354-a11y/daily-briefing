/**
 * What happens to a thing once it is finished: who still hears of it, what brings it
 * back, and how he takes a tick back. Several briefings in a row, on the made-up days.
 * Run: node src/done.test.mjs
 */
import assert from 'node:assert';
import { BD, HS } from '../examples/rehearsal/day.mjs';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { askOfMail } from './asks.mjs';
import { keepRecord, readUpTo } from './done.mjs';
import { buildActions } from './page-facts.mjs';
import { applyTicks, readTicks } from './ticks.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

const TICK = '2027-03-15T22:30:00.000Z';
const at = (when = TICK) => [when, Date.parse(when)], gone = when => [null, Date.parse(when)];
const reply = (thread, from, box, subject, body, when) => ({ id: `${thread}-${Date.parse(when)}`, threadId: thread, box, from, to: box, subject: `Re: ${subject}`, body, at: Date.parse(when), labels: ['INBOX'], replyTo: `${thread}-1` });
const TUE_AM = '2027-03-16T11:00:00Z', TUE_PM = '2027-03-16T21:02:00Z', THU = '2027-03-18T11:00:00Z';
const nadia = reply('soil', 'Nadia Frost <nadia@soillab.example>', HS, 'Soil test results', 'Great talking with you today! I will send the lime rate Friday.', '2027-03-16T14:00:00Z');
const coral = reply('notes', 'Coral Dean <office@biodynamics.example>', BD, 'Field notes for the spring issue', 'Hi Ben, I still have not had your notes.', '2027-03-16T15:00:00Z');
const fund = { id: 'seed-fund', title: 'Board vote on the seed fund', account: BD, priority: 4, status: 'monitoring', due: 'Thursday', development: 'The board votes Thursday.', assessment: 'On track.', conversationKeys: ['<fund-1@mail.example>'], memory: 'Board votes Mar 18, 7 PM.' };
const quiet = (more = {}, actions = () => []) => ref => ({ bottomLine: 'Quiet.', keyPoints: [], items: [{ ...fund, ...more }], otherActions: actions(ref), otherDevelopments: [], routineTraffic: { count: 1, note: 'ads' } });

// He phoned Martin and Nadia, and handed Coral the notes in person.
const done = { 'step:seed-fund:grant-rule': at(), 'step:other:lime': at(), 'todo-<notes-1@mail.example>': at(), 'step:other:ari-dinner': at() };
const { days } = rehearse({ days: [
  { now: TUE_AM, ticks: { done }, write: quiet() },
  { now: TUE_PM, ticks: { done }, mail: [nadia, coral], write: quiet() },
  // By Thursday he finds that he never told Martin after all.
  { now: THU, ticks: { done: { ...done, 'step:seed-fund:grant-rule': gone('2027-03-17T12:00:00Z') }, undone: { 'step:seed-fund:grant-rule': [{ how: '', at: '2027-03-17T12:00:00.000Z' }, Date.parse('2027-03-17T12:00:00Z')] } }, mail: [nadia, coral], write: quiet() }
] });
const view = days.map(d => {
  const a = buildActions(d.briefing);
  return { open: a.groups.flatMap(g => g.rows), aside: a.aside, done: a.done, digest: d.digest };
});
const find = (rows, words) => rows.find(r => r.text.includes(words));

check('a tick is known to every briefing after it, not only the next', () => {
  for (const [i, v] of view.entries()) {
    assert.match(v.digest, /BEN TICKED IT[^\n]*Settle the lime rate with Nadia/, `briefing ${i + 2}`);
    assert.ok(find(v.done, 'Pick a night for dinner with Ari'), `briefing ${i + 2}`);
    assert.ok(!find(v.open, 'Ari'), `briefing ${i + 2}`);
  }
  assert.match(view[1].digest, /### seed-fund[\s\S]*?already done: Tell Martin which grant rule you meant \(BEN TICKED IT, Mon, Mar 15, 6:30 PM; they wrote Mon, Mar 15, 6:20 PM\)/);
});
check('the email behind a ticked step is not listed again under another name', () => {
  for (const v of view.slice(0, 2)) assert.ok(!v.open.some(r => /Nadia Frost/.test(r.text)), JSON.stringify(v.open.map(r => r.text)));
});
check('a question that came in after the briefing, but before the tick, is not swallowed', () => {
  // The page was written at 5:02 PM, Martin asked this at 6:20, and the tick is from 6:30.
  for (const v of view.slice(0, 2)) {
    const r = find(v.open, 'Martin Hale');
    assert.strictEqual(r.said, 'Can you live with $10,000?');
    assert.ok(r.asked > Date.parse(TICK), 'so the page does not take the old tick for an answer');
  }
});
check('a thank-you afterwards brings nothing back, and the old question is not quoted', () => {
  const r = find(view[1].aside, 'Nadia Frost');
  assert.deepStrictEqual([r.why, r.said, r.again], ['It asks nothing.', '', 'You ticked an earlier request here yesterday 6:30 PM. This message is newer.']);
});
check('a reminder brings it back, with the fact that he had ticked it', () => {
  const r = find(view[1].open, 'Coral Dean');
  assert.deepStrictEqual([r.said, r.again], ['Hi Ben, I still have not had your notes.', 'You ticked an earlier request here yesterday 6:30 PM. This message is newer.']);
  assert.match(view[1].digest, /key: <notes-1@mail\.example>[^\n]*BEN TICKED THIS AS DONE Mon, Mar 15, 6:30 PM; THERE IS A NEWER MESSAGE/);
  assert.match(days[1].page, /You ticked an earlier request here yesterday 6:30 PM\. This message is newer\./);
});
check('a tick taken back days later puts the thing on his list again, in the words it had', () => {
  assert.ok(find(view[1].done, 'Tell Martin which grant rule'), 'done until then');
  assert.ok(!find(view[2].done, 'Tell Martin which grant rule'));
  assert.ok(find(view[2].open, 'Tell Martin which grant rule you meant'), JSON.stringify(view[2].open.map(r => r.text)));
  const r = find(view[2].open, 'Tell Martin which grant rule'), other = find(view[2].open, 'Martin Hale');
  assert.deepStrictEqual([r.said, r.again, other.said], ['', '', 'Can you live with $10,000?'], 'and his newer question keeps a row of its own');
  assert.match(view[2].digest, /BEN SAYS NOT DONE, although it was marked as done: Tell Martin which grant rule you meant/);
  assert.ok(days[2].state.openTasks.some(t => t.id === 'step:seed-fund:grant-rule' && t.putBack), 'and stays there');
});
check('a later briefing may not ask again, by the old id or from the old message', () => {
  const ask = (id, words) => quiet({}, ref => [{ id, text: 'Pick a night for dinner', from: ref(words) }]);
  const run = write => () => rehearse({ days: [{ now: TUE_AM, ticks: { done }, write: quiet() }, { now: TUE_PM, ticks: { done }, mail: [nadia, coral], write }] });
  assert.throws(run(ask('ari-dinner', 'Dinner Wednesday')), /Ben ticked "ari-dinner" himself/);
  assert.throws(run(ask('supper-with-ari', 'Dinner Wednesday')), /rests on a message Ben ticked as done yesterday 6:30 PM/);
  assert.doesNotThrow(run(quiet({}, ref => [{ id: 'notes', text: 'Send Coral the notes', from: ref('still have not had your notes') }])), 'but the reminder is a new request');
});

// ── the rules by themselves ──────────────────────────────────────────────────
const NOW = new Date('2027-03-16T21:00:00Z'), T = Date.parse(TICK);
const mail = (key, ...list) => ({ conversationKey: key, aliases: [], status: 'waiting_on_ben', latestMessage: { subject: 'Fence', from: 'Gus <gus@x>' }, messages: list.map(([when, body, fromMe]) => ({ internalDate: when, body, fromMe: Boolean(fromMe), from: fromMe ? 'Ben <ben@x>' : 'Gus <gus@x>', to: 'ben@x', subject: 'Fence' })) });
const step = (id, asked, by) => ({ id, text: id, thread: '<f>', aliases: [], tasks: [], asked, done: by || null });
const settle = (actions, log, { threads = [mail('<f>', [T - 9000, 'Which day? And which wood?'])], ...more } = {}) => {
  const ticks = readTicks(log), tasks = more.tasks || [];
  applyTicks(ticks, { actions, tasks });
  if (more.past) applyTicks(ticks, { actions: more.past });
  return { ...keepRecord(more.before, { actions, tasks, ticks, threads, now: NOW, past: more.past }), tasks };
};
check('one of two things done on a thread leaves the thread open', () => {
  const half = settle([step('day', T - 9000), step('wood', T - 9000)], { done: { day: at() } });
  assert.deepStrictEqual([half.record.map(e => e.id), half.settled.size], [['day'], 0]);
  // The other one was dropped by the next brief, not done: the thread still waits.
  const later = settle([], { done: { day: at() } }, { before: half.record });
  assert.strictEqual(later.settled.size, 0);
  const both = settle([step('wood', T - 9000)], { done: { day: at(), wood: at() } }, { before: half.record });
  assert.deepStrictEqual([...both.settled.keys()], ['<f>']);
});
check('a tick on a copy of the page left open since an earlier briefing still counts', () => {
  const { record, settled } = settle([], { done: { old: at() } }, { past: [step('old', T - 9000)] });
  assert.deepStrictEqual([record[0].id, record[0].byHand, settled.has('<f>')], ['old', true, true]);
});
check('a tick reaches as far as the briefing it was made on had read', () => {
  const runs = [{ completedAt: iso(T - 3600000), writtenAt: iso(T - 3900000), textsAt: iso(T - 20000000) }, { completedAt: iso(T + 1), writtenAt: iso(T) }];
  assert.deepStrictEqual([readUpTo(runs)(T), readUpTo(runs)(T, true), readUpTo([])(T)], [T - 3900000, T - 20000000, T]);
  const log = { done: { 'todo-<f>': at() } }, task = asked => ({ id: 'todo-<f>', conversationKey: '<f>', text: 'Follow up: Fence', askedAt: iso(asked), status: 'open' });
  const seen = task(T - 5000000), unseen = task(T - 60000);
  applyTicks(readTicks(log), { tasks: [seen, unseen], upTo: readUpTo(runs) });
  assert.deepStrictEqual([seen.status, unseen.status], ['completed', 'open']);
});
check('what was found done by itself is on record too, and an Undo removes it', () => {
  const found = () => step('lime', T - 9000, { sure: true, how: 'You emailed Nadia', at: T });
  const auto = settle([found()], {});
  assert.deepStrictEqual([auto.record[0].how, auto.record[0].byHand, auto.settled.get('<f>').since], ['You emailed Nadia', false, false]);
  const no = { undone: { lime: [{ how: 'You emailed Nadia', at: TICK }, T + 5] } };
  const undone = settle([found()], no, { before: auto.record });
  assert.deepStrictEqual([undone.record.length, undone.settled.size, undone.tasks.map(t => [t.text, t.status])], [0, 0, [['lime', 'open']]]);
});
check('ticked, unticked and ticked again is done', () => {
  const log = { done: { day: at('2027-03-16T10:00:00.000Z') }, undone: { day: [{ how: '', at: '2027-03-16T09:00:00.000Z' }, 1] } };
  const { record } = settle([step('day', T - 9000)], log, { before: [{ ...step('day', T - 9000), at: T, how: 'You ticked it', byHand: true }] });
  assert.deepStrictEqual(record.map(e => [e.id, e.at]), [['day', Date.parse('2027-03-16T10:00:00Z')]]);
});
check('a to-do and the action that stands for it make one entry, and old ones make room', () => {
  const task = { id: 'todo-<f>', conversationKey: '<f>', text: 'Follow up: Fence', askedAt: iso(T - 9000), status: 'open' };
  const old = { id: 'ages-ago', text: 'x', at: NOW - 91 * 86400000, how: 'You ticked it', byHand: true };
  const { record, tasks } = settle([step('day', T - 9000)], { done: { day: at() } }, { tasks: [task], before: [old] });
  assert.deepStrictEqual([record.map(e => e.id), tasks[0].status, tasks[0].completedBy], [['day'], 'completed', 'ben']);
});
check('after a tick only what came later is weighed, and a nudge counts without a question mark', () => {
  const c = mail('<f>', [T - 9000, 'Which day suits you?'], [T + 9000, 'Thanks for the call.']);
  assert.deepStrictEqual([askOfMail(c).ask, askOfMail(c, T).ask], ['Which day suits you?', '']);
  for (const nudge of ['Just checking in on this.', 'I haven’t received it yet.', 'A gentle reminder about the fence.', 'We never got the form.']) assert.ok(askOfMail(mail('<f>', [T + 9000, nudge]), T).ask, nudge);
  assert.strictEqual(askOfMail(mail('<f>', [T + 9000, 'Got it, all good. See you Friday.']), T).ask, '');
});

function iso(x) { return new Date(x).toISOString(); }
console.log(`\n${passed} checks passed.`);
