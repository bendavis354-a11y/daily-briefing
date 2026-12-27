/**
 * Several runs in one day: which kind each is, what an update reads and keeps, and
 * what is remembered.
 * Run: node src/update.test.mjs
 */
import assert from 'node:assert';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { updateBrief } from '../examples/rehearsal/day.mjs';
import { runKind, scheduleFor } from './run-kind.mjs';
import { calendarChanges } from './update-digest.mjs';
import { decryptState, encryptState } from './state-store.mjs';
import { buildActions } from './page-facts.mjs';
import { personalToRead } from './gmail-api.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const at = s => new Date(`${s}:00-05:00`);

check('the time and what is already written decide the kind of run', () => {
  const after = s => ({ lastBrief: { brief: {}, fullAt: at(s).toISOString() } });
  const kind = (state, s) => runKind(state, at(s)).kind;
  assert.strictEqual(kind({}, '2027-01-20T10:00'), 'full', 'nothing to update');
  assert.strictEqual(kind(after('2027-01-19T16:00'), '2027-01-20T07:30'), 'full', 'the first run of the day');
  assert.strictEqual(kind(after('2027-01-20T07:35'), '2027-01-20T09:30'), 'update');
  assert.strictEqual(kind(after('2027-01-20T07:35'), '2027-01-20T16:02'), 'full', 'the afternoon briefing');
  assert.strictEqual(kind(after('2027-01-20T16:05'), '2027-01-20T18:00'), 'update');
  assert.strictEqual(kind(after('2027-01-20T16:05'), '2027-01-21T01:00'), 'full', 'past midnight is another day');
  assert.strictEqual(kind(after('2027-01-19T16:00'), '2027-01-20T16:02'), 'full', 'one run a day stays as it was');
  assert.deepStrictEqual([scheduleFor(at('2027-01-20T07:30')), scheduleFor(at('2027-01-20T16:00'))], ['today', 'tomorrow']);
});
check('memory is compressed, and files written before that still open', () => {
  const state = { conversations: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`<${i}@mail.example>`, { status: 'waiting_on_other', accountsSeen: ['ben@heartspring.example'] }])) };
  const small = encryptState(state, 'x', { compress: true }), plain = encryptState(state, 'x');
  assert.ok(small.length < plain.length / 5);
  assert.deepStrictEqual([decryptState(small, 'x'), decryptState(plain, 'x')], [state, state]);
});
check('the calendar is compared as a person would', () => {
  const now = at('2027-01-20T10:00');
  const e = (title, start, more = {}) => ({ title, start: `${start}:00-05:00`, end: `${start.slice(0, 11)}23:00:00-05:00`, location: '', benResponse: '', ...more });
  const before = [e('Past', '2027-01-20T09:00'), e('Call', '2027-01-21T14:00'), e('Supper', '2027-01-22T18:00', { benResponse: 'needsAction' }), e('Off', '2027-01-23T10:00')];
  const after = [e('Call', '2027-01-21T15:00'), e('Supper', '2027-01-22T18:00', { benResponse: 'accepted' }), e('New', '2027-01-24T10:00'), e('Far', '2027-02-18T10:00')];
  assert.deepStrictEqual(calendarChanges(before, after, now), ['moved: Call, from tomorrow 2 PM to tomorrow 3 PM', 'changed: Supper, Friday 6 PM (Ben: accepted)', 'added: New, Sunday 10 AM', 'removed: Off, Saturday 10 AM']);
});

const day = rehearse({ update: updateBrief });
check('an update is given what is new, story by story, and nothing else', () => {
  const d = day.updateDigest;
  assert.match(day.updateLog, /UPDATE: \d+ new\. READ/);
  assert.match(d, /### seed-fund[\s\S]*NEW:[\s\S]*Martin Hale: Found it: the grant caps transfers/);
  assert.match(d, /\[t\d+\] .*BEN: Yes, going with the 4-year|DONE \(You texted Rosa Lind\)/);
  assert.match(d, /changed: Supper planning, Thursday 7 PM \(Ben: accepted\)/);
  assert.match(d, /DONE \(You said yes in Calendar\): Answer Dana’s invite/);
  assert.ok(!/Pot Barn|Coral Dean|Priya/.test(d), 'old mail and adverts are left out');
  assert.ok(d.length < day.digest.length, `${d.length} against ${day.digest.length}`);
});
check('a story with new messages cannot be passed over', () => {
  assert.throws(() => rehearse({ update: () => ({}) }), /"seed-fund" has new messages \(Martin Hale, today 6:20 PM\)\. Rewrite it/);
  assert.throws(() => rehearse({ update: () => ({ unaffected: ['seed-fund'], drop: ['no-such'] }) }), /"no-such" is not in the briefing/);
});
check('what the update does not mention stays, with its sources and its own time', () => {
  const { brief } = day.updatedBriefing;
  assert.deepStrictEqual(brief.items.map(i => i.id).sort(), ['community-supper', 'county-grant', 'greenhouse-plastic', 'seed-fund']);
  const plastic = brief.items.find(i => i.id === 'greenhouse-plastic'), fund = brief.items.find(i => i.id === 'seed-fund');
  assert.deepStrictEqual(plastic.story, { ...day.briefing.brief.items[0].story, steps: plastic.story.steps });
  assert.strictEqual(plastic.writtenAt, day.briefing.metadata.generatedAt);
  assert.strictEqual(fund.writtenAt, day.updatedBriefing.metadata.generatedAt);
  assert.match(fund.development, /caps transfers/);
  assert.deepStrictEqual(brief.extraSteps.map(s => s.id), ['step:other:ari-dinner', 'step:other:supper-invite', 'step:other:lime'], 'the clover was dropped');
  assert.strictEqual(brief.otherDevelopments[0].text, day.briefing.brief.otherDevelopments[0].text);
  assert.match(day.updated, /Updated at 6:40 PM/);
});
check('a rewrite may name only what changes in a story', () => {
  const brief = rehearse({ update: ref => ({ items: [{ id: 'seed-fund', development: 'The grant caps transfers at $10,000.', sources: { development: [ref('grant caps transfers')] }, trail: [{ from: ref('grant caps transfers'), text: 'found the rule.' }] }] }) }).updatedBriefing.brief;
  const was = day.briefing.brief.items.find(i => i.id === 'seed-fund'), is = brief.items.find(i => i.id === 'seed-fund');
  assert.deepStrictEqual([is.title, is.background, is.action, is.memory], [was.title, was.background, was.action, was.memory]);
  assert.deepStrictEqual(is.story.sources.background, was.story.sources.background);
  assert.match(is.story.sources.development[0].label, /Martin Hale, today 6:20 PM/);
  assert.deepStrictEqual(is.story.steps.map(s => s.id), was.story.steps.map(s => s.id));
  assert.deepStrictEqual(is.actionKit, was.actionKit);
  assert.deepStrictEqual(is.story.due, was.story.due);
  assert.strictEqual(is.story.trail.length, was.story.trail.length + 1);
  assert.strictEqual(is.story.trail.at(-2).text, 'found the rule.', 'in its place in time, before Thursday\u2019s call');
});
check('finished actions left on the page are ticked there and not listed twice', () => {
  const signs = JSON.parse(day.updated.match(/data-signs="([^"]*)"/)[1].replaceAll('&quot;', '"').replaceAll('&#39;', "'"));
  assert.ok(signs.some(s => s.id === 'step:greenhouse-plastic:choose-plastic' && s.sure));
  const said = buildActions(day.updatedBriefing).doneForYou.map(d => d.text).join('\n');
  assert.ok(!/Choose 4-year/.test(said));
  assert.match(said, /Tell Elise how much clover seed/, 'one taken off the page is reported');
});
check('actions carried over are still watched, from the same moment', () => {
  const was = Object.fromEntries(day.state.watch.map(w => [w.id, w])), is = Object.fromEntries(day.updatedState.watch.map(w => [w.id, w]));
  assert.deepStrictEqual(is['step:other:lime'], was['step:other:lime']);
  assert.ok(is['step:seed-fund:accept-cap'] && !is['step:seed-fund:grant-rule'] && !is['step:other:clover']);
});
check('two runs in a day leave one note for that day, and last week stays', () => {
  const notes = day.updatedState.storylines['seed-fund'].history;
  assert.deepStrictEqual(notes, ['2027-03-15: Grant caps transfers at $10,000. Martin waits on Ben. Vote Mar 18, 7 PM.']);
  assert.deepStrictEqual(day.updatedState.recentRuns.slice(0, 2).map(r => r.kind), ['update', 'full']);
  assert.strictEqual(day.updatedState.lastBrief.fullAt, day.state.lastBrief.writtenAt);
});
check('what was set aside is remembered, but only until someone writes again', () => {
  const kept = day.updatedState.setAside.find(a => /sharing news/.test(a.why));
  assert.strictEqual(kept.at, day.briefing.metadata.generatedAt, 'an update does not make it newer');
  const dana = todos => todos.some(t => /Dana Whit/.test(t.text) && t.status !== 'completed');
  assert.ok(!dana(day.updatedBriefing.sections.todos), 'the to-do is not raised a second time');
  const b = JSON.parse(JSON.stringify(day.updatedBriefing));
  const nadia = b.sections.business.find(i => /Soil test/.test(i.subject));
  b.brief.extraSteps = [];
  b.sections.setAside = [{ thread: nadia.conversationKey, why: 'Nothing to do.', at: '2027-03-14T00:00:00Z' }];
  assert.ok(buildActions(b).aside.some(r => r.why === 'Nothing to do.'));
  b.sections.setAside[0].at = '2027-03-01T00:00:00Z';
  assert.ok(!buildActions(b).aside.some(r => r.why === 'Nothing to do.'), 'she has written since');
});
check('a storyline that is not a story can still be put right', () => {
  const run = id => rehearse({ update: ref => ({ ...updateBrief(ref), drop: ['clover', 'county-grant'], corrections: [{ id, memory: 'Granted.', closed: true }] }) });
  const grant = run('county-grant').updatedState.storylines['county-grant'];
  assert.deepStrictEqual([grant.memory, grant.status, grant.history], ['Granted.', 'resolved', ['2027-03-15: Granted.']]);
  assert.throws(() => run('seed-fund'), /is one of the items/);
});
check('only mail the work accounts do not have needs reading one by one', () => {
  const m = (id, more = {}) => ({ gmailThreadId: id, internalDate: 100, body: '', rfcMessageId: '', ...more });
  const c = (...messages) => ({ messages });
  const list = [c(m('new')), c(m('copy'), m('w', { rfcMessageId: '<1>' })), c(m('old', { internalDate: 5 })), c(m('read', { body: 'x' })), c(m('short', { body: 'x' })), c(m('advert', { bulk: true }))];
  assert.deepStrictEqual(personalToRead(list, ['short', 'copy', 'old'], 50, x => x.messages[0].bulk), ['new', 'short']);
});
check('with nothing new, the run is told to stop', () => assert.match(day.quietLog, /NOTHING NEW\. Stop here: publish nothing/));

console.log(`\n${passed} checks passed.`);
