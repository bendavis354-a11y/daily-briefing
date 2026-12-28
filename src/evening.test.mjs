/**
 * What Ben does after the briefing is written, on the invented day: the refresh
 * that evening and the run the next afternoon.
 * Run: node src/evening.test.mjs
 */
import assert from 'node:assert';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { buildActions } from './page-facts.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const day = rehearse({ later: true });
const done = Object.fromEntries(day.facts.done.map(d => [d.id, d]));

check('the evening refresh finds what he did, and says how it knows', () => {
  assert.deepStrictEqual(Object.fromEntries(Object.entries(done).filter(([, d]) => d.sure).map(([id, d]) => [id, d.how])), {
    'step:greenhouse-plastic:choose-plastic': 'You texted Rosa Lind', 'step:greenhouse-plastic:answer-lena': 'You answered',
    'step:seed-fund:call-end': 'Your calendar shows it', 'step:other:clover': 'You answered'
  });
  assert.match(day.refreshLog, /Watching \d+ actions: 4 done, 1 to confirm/);
});
check('an email that may not settle it is only asked about', () => {
  assert.deepStrictEqual([done['step:other:lime'].sure, done['step:other:lime'].how], [false, 'You emailed Nadia Frost']);
});
check('what the refresh cannot open or has not seen stays open', () => {
  for (const id of ['step:other:supper-invite', 'step:seed-fund:grant-rule', 'step:other:ari-dinner']) assert.ok(!done[id], id);
});
check('a message sent after the briefing comes with its words, for the story it belongs to', () => {
  const fund = day.facts.threads.find(t => /Seed fund/.test(t.subject));
  assert.deepStrictEqual(fund.last.at(-1), { at: '2027-03-15T22:20:00.000Z', me: false, from: 'Martin Hale', text: 'Found it: the grant caps transfers at $10,000. Can you live with $10,000?' });
  const story = day.page.match(/<article class="story"[^>]*>(?=(?:(?!<\/article>)[\s\S])*Board vote on the seed fund)/)[0];
  assert.ok(decodeURIComponent(story.match(/data-about="([^"]+)"/)[1]).includes(fund.key), 'the story knows its thread');
});
check('texts are kept apart from mail, so none is listed as a new email', () => {
  assert.ok(day.facts.chats['imsg:+15550100003']);
  assert.ok(!day.facts.threads.some(t => t.key.startsWith('imsg:')));
});
check('the next run also reads his personal calendar, and reports what is done', () => {
  const { digest, briefing } = day.nextDay;
  assert.match(digest, /- DONE \(You said yes in Calendar\): Answer Dana’s invite for Thursday \[step:other:supper-invite\]/);
  assert.match(digest, /- LOOKS DONE \(You emailed Nadia Frost, .*\): Settle the lime rate/);
  assert.match(digest, /- no sign yet: Tell Martin which grant rule you meant/);
  const said = buildActions(briefing).done.map(d => `${d.text}. ${d.how}`);
  assert.ok(said.includes('Answer Dana’s invite for Thursday. You said yes in Calendar.'), said.join('\n'));
  assert.ok(said.includes('Tell Elise how much clover seed. You answered, yesterday 5:40 PM.'), said.join('\n'));
  assert.ok(!said.some(t => /Elise Moor/.test(t)), 'the to-do behind it is not reported a second time');
});
check('the to-do behind a finished action is closed with it', () => {
  const todo = day.nextDay.briefing.sections.todos.find(t => t.id === 'todo-imsg-+15550100003');
  assert.strictEqual(todo?.status, 'completed');
});

console.log(`\n${passed} checks passed.`);
