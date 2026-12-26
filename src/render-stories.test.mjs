/**
 * The whole evening run on an invented day, then the page it makes.
 * Run: node src/render-stories.test.mjs
 */
import assert from 'node:assert';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { HS, brief, texts } from '../examples/rehearsal/day.mjs';
import { renderStories } from './render-stories.mjs';
import { buildActions, buildWeek } from './page-facts.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const words = html => html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const has = (text, re, why = '') => assert.ok(re.test(text), `${why || 'Expected the page to say'} ${re}`);
const hasNot = (text, re) => assert.ok(!re.test(text), `Did not expect ${re}: ${(text.match(re) || [])[0]}`);
const copy = x => JSON.parse(JSON.stringify(x));

const day = rehearse();
const seen = words(day.page);
const rows = b => { const a = buildActions(b); return [...a.groups.flatMap(g => [...g.rows, ...g.more])].map(r => r.text); };

check('both pages are made from the one brief', () => {
  has(seen, /Greenhouse plastic order/);
  has(words(day.current), /Greenhouse plastic order/);
  hasNot(seen, /undefined|\[object|NaN|Invalid Date|\bnull\b/);
});
check('nothing waiting on him is missing', () => {
  for (const who of ['June Alder', 'Nadia Frost', 'Coral Dean', 'Fence estimate', 'Hillside|Seed potatoes']) has(seen, new RegExp(who));
  const bare = copy(day.briefing);
  bare.brief = { bottomLine: 'x', items: [] };
  const all = rows(bare).join('\n');
  for (const who of ['Lena Ortiz', 'Martin Hale', 'June Alder', 'Nadia Frost', 'Coral Dean', 'Fence', 'Rosa', 'Elise', 'Ari', 'Dana', 'invite: Supper planning']) has(all, new RegExp(who), `${who} was lost`);
});
check('nothing is listed twice', () => {
  const list = rows(day.briefing);
  assert.strictEqual(new Set(list).size, list.length);
  assert.ok(!list.some(t => /Rosa Lind’s text|Answer Lena|Answer Martin|Answer Elise|Answer Ari|Supper planning/.test(t)), list.join('\n'));
});
check('a text that was only news is folded away with the reason, not dropped', () => {
  assert.ok(!rows(day.briefing).some(t => /Dana Whit/.test(t)));
  has(seen, /Answer Dana Whit’s text: Dana was sharing news, not asking\./);
});
check('what he answered is reported as done', () => has(seen, /Done for you: You answered Wes Cole about “Tables for the plant sale” today\./));
check('the week shows the clash, the note, the deadline and what he declined', () => {
  const week = buildWeek(day.briefing);
  assert.deepStrictEqual(week[1].entries.map(e => e.text), ['Greenhouse planning call', 'Due: Greenhouse plastic order', 'Pick up seed order']);
  assert.deepStrictEqual(week[1].entries[2].before, ['Tell Elise how much clover seed']);
  has(week[1].entries[0].note, /Settle the plastic/);
  assert.deepStrictEqual(week[3].entries.map(e => e.text), ['Board call and seed fund vote', 'Clash: Supper planning']);
  assert.deepStrictEqual([week[4].entries.length, week[4].declined], [0, ['Pruning webinar']]);
});
check('texts and calendar reach the analysis step with short names, bank codes do not', () => {
  has(day.digest, /\[t\d+\] .*Rosa Lind: Both ends tore/);
  has(day.digest, /\[c\d+\] .*Supper planning .*needsAction/);
  hasNot(day.digest, /000000/);
});
check('step ids are kept for tomorrow, so ticks stay in place', () => {
  assert.deepStrictEqual(day.update.arcs[0].actions.map(a => a.id), ['choose-plastic', 'answer-lena']);
  has(day.digest, /action ids used last time: answer-lena/);
});
check('a wrong statement stops the merge', () => {
  assert.throws(() => rehearse({ write: ref => { const b = brief(ref); b.items[0].questions[0].text = 'Will you pay double?'; return b; } }), /is not in e\d+/);
});
check('old texts are left out, and the page says so', () => {
  const late = rehearse({ texts: { ...texts, exportedAt: '2027-03-12T15:00:00Z' }, write: () => ({ bottomLine: 'Martin needs an answer.', items: [{ id: 'fund', title: 'Seed fund', status: 'action_required', development: 'Martin shared the budget.', action: 'Answer Martin', account: HS, conversationKeys: ['<fund-1@mail.example>'] }] }) });
  has(words(late.page), /Your Mac last sent your texts Friday 10 AM, so none are here\./);
  has(words(late.page), /Answer Martin/, 'a brief without the new fields still renders');
});
check('late and far-off dates are spelled out', () => {
  const b = copy(day.briefing);
  Object.assign(b.brief.extraSteps[0], { due: { date: '2027-03-12', time: '' } });
  Object.assign(b.brief.extraSteps[1], { due: { date: '2027-03-31', time: '' } });
  const page = words(renderStories(b));
  has(page, /Overdue Tell Elise how much clover seed was due Friday/);
  has(page, /Later Pick a night for dinner with Ari by Mar 31/);
});
check('without a write-up the page still lists everything', () => {
  const bare = copy(day.briefing);
  delete bare.brief;
  has(words(renderStories(bare)), /The write-up did not run today[\s\S]*Lena Ortiz/);
});
check('mail cannot put code on the page', () => {
  const bad = copy(day.briefing);
  const evil = '<img src=x onerror=alert(1)>"\'</script>';
  bad.brief.items[0].title = evil;
  bad.brief.items[0].files = [{ title: evil, url: 'https://docs.google.com/document/d/abcdefghijklmnop/edit', account: HS }];
  bad.sections.weekSchedule[0].title = evil;
  for (const i of bad.sections.business) { i.subject = evil; i.senderName = evil; i.conversationKey = `${i.conversationKey}"><u>`; }
  hasNot(renderStories(bad), /<img|<u>/);
});

console.log(`\n${passed} checks passed.`);
