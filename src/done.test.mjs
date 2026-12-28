/**
 * What happens to a thing once it is finished: who still hears of it, what brings it
 * back, and how he takes a tick back. Several briefings in a row, on the made-up days.
 * Run: node src/done.test.mjs
 */
import assert from 'node:assert';
import { BD, HS, eveningTexts } from '../examples/rehearsal/day.mjs';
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

// Ari wrote again at 6:20 PM, ten minutes before he ticked the dinner on a page from 5:02 PM.
const ARI = 'todo-imsg-+15550100004', DANA = 'todo-imsg-+15550100001';
const sent = (exportedAt, late = true) => ({ exportedAt, messages: [...eveningTexts.messages, ...(late ? [{ ...eveningTexts.messages.find(m => m.sender_name === 'Ari Stone'), id: 90, date: '2027-03-15T22:20:00.000Z', text: 'Also, can you lend me the tiller this week?' }] : [])] });
const ariTicks = { done: { 'step:other:ari-dinner': at(), [ARI]: at() } };
const listed = d => buildActions(d.briefing).groups.flatMap(g => g.rows);
check('a text that came in just before the tick stays on his list, also when the Mac sends it late', () => {
  const inTime = rehearse({ days: [{ now: TUE_AM, ticks: ariTicks, texts: sent('2027-03-16T10:40:00Z'), write: quiet() }, { now: TUE_PM, ticks: ariTicks, texts: sent('2027-03-16T20:40:00Z'), write: quiet() }] });
  const late = rehearse({ days: [{ now: '2027-03-16T01:00:00Z', ticks: ariTicks, texts: sent('2027-03-15T22:10:00Z', false), write: quiet() }, { now: TUE_AM, ticks: ariTicks, texts: sent('2027-03-16T10:40:00Z'), write: quiet() }, { now: TUE_PM, ticks: ariTicks, texts: sent('2027-03-16T20:40:00Z'), write: quiet() }] });
  assert.ok(!listed(late.days[0]).some(r => /Ari/.test(r.text)), 'nothing new yet');
  for (const d of [...inTime.days, ...late.days.slice(1)]) {
    const r = listed(d).find(x => /Ari Stone/.test(x.text));
    assert.ok(r && /tiller/.test(r.source.label) && r.asked > Date.parse(TICK), JSON.stringify(r));
    assert.notStrictEqual(d.state.openTasks.find(t => t.id === ARI).status, 'completed');
  }
});
check('what he moved back to his list stays there, though Claude had set it aside', () => {
  const ticks = { aside: { [DANA]: [{ aside: false, at: TICK }, Date.parse(TICK)] } }, none = { exportedAt: '2027-03-18T10:40:00Z', messages: [] };
  const run = t => rehearse({ days: [{ now: TUE_AM, ticks: t, write: quiet() }, { now: THU, ticks: t, texts: none, write: quiet() }] }).days;
  for (const d of run(ticks)) {
    assert.ok(listed(d).some(r => r.id === DANA), JSON.stringify(listed(d).map(r => r.id)));
    assert.match(d.digest, /PUT BACK ON HIS LIST[^\n]*Dana Whit/);
  }
  for (const d of run({})) assert.ok(!listed(d).some(r => r.id === DANA), 'and otherwise it stays away');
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
check('the other of two things stays open once a later brief lists neither', () => {
  const both = () => [step('day', T - 9000), step('wood', T - 9000)], log = { done: { day: at() } };
  const first = settle(both(), log);
  assert.strictEqual(settle([], log, { before: first.record, past: both() }).settled.size, 0);
  assert.strictEqual(settle([], log, { past: both() }).settled.size, 0, 'also if the tick is first seen then');
  assert.strictEqual(settle([], { done: { day: at(), wood: at() } }, { before: first.record, past: both() }).settled.size, 1);
});
check('ticked again by a slip, it does not answer what was asked since', () => {
  const late = '2027-03-16T20:00:00.000Z', before = [{ ...step('day', T - 9000), at: T, upTo: T, how: 'You ticked it', byHand: true, whole: true }];
  const { settled } = settle([], { done: { day: at(late) } }, { before, threads: [mail('<f>', [T - 9000, 'Which day?'], [T + 9000, 'And which wood?'])] });
  assert.strictEqual(settled.get('<f>').since, true);
});
check('a text or a calendar action comes back as what it was', () => {
  const entry = (id, kind) => ({ ...step(id, T - 9000), kind, thread: kind === 'text' ? 'imsg:+1' : '', at: T, upTo: T, how: 'You ticked it', byHand: true });
  const { tasks, record } = settle([], { done: { rosa: gone('2027-03-16T10:00:00Z'), call: gone('2027-03-16T10:00:00Z') } }, { before: [entry('rosa', 'text'), entry('call', 'event')], threads: [] });
  const page = buildActions({ metadata: { generatedAt: iso(NOW), date: '2027-03-16' }, sections: { todos: tasks, done: record } });
  assert.deepStrictEqual(page.groups.flatMap(g => g.rows).map(r => [r.id, r.source.kind]).sort(), [['call', 'event'], ['rosa', 'text']]);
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
