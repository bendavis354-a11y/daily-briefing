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
const rows = b => { const a = buildActions(b); return a.groups.flatMap(g => g.rows).map(r => r.text); };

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
  // Dana's text only gave news and the seed shop's mail is automatic: set aside with the reason, not lost.
  assert.deepStrictEqual(buildActions(bare).aside.map(a => [a.text, a.why]), [['Answer Dana Whit’s text', 'It asks nothing.'], ['Answer Hillside Seed: Your seed potatoes have shipped', 'An automatic notice.']]);
  for (const who of ['Lena Ortiz', 'Martin Hale', 'June Alder', 'Nadia Frost', 'Coral Dean', 'Fence', 'Rosa', 'Elise', 'Ari', 'invite: Supper planning']) has(all, new RegExp(who), `${who} was lost`);
});
check('nothing is listed twice', () => {
  const list = rows(day.briefing);
  assert.strictEqual(new Set(list).size, list.length);
  assert.ok(!list.some(t => /Rosa Lind’s text|Answer Lena|Answer Martin|Answer Elise|Answer Ari|Supper planning/.test(t)), list.join('\n'));
});
check('a text that was only news is folded away with the reason, not dropped', () => {
  assert.ok(!rows(day.briefing).some(t => /Dana Whit/.test(t)));
  has(seen, /Answer Dana Whit’s text Dana was sharing news, not asking\./);
});
const view = name => day.page.split('<div class="view" id="view-').find(v => v.startsWith(`${name}"`));
check('Tasks holds every task once', () => {
  const list = view('tasks').match(/<ul id="task-list"[\s\S]*?<\/ul>/)[0], a = buildActions(day.briefing);
  const ids = html => [...html.matchAll(/data-task-id="([^"]+)"/g)].map(m => m[1]);
  assert.strictEqual(ids(list).length, a.total + a.aside.length + a.done.length);
  assert.strictEqual(new Set(ids(list)).size, ids(list).length);
  has(words(list), /Answer June Alder: Photos from the barn raising “Which one should I frame for you\?”/, 'a row quotes the question');
});
check('the box of a task ticks it, its line opens to what was written and how it stands', () => {
  const rows = [...view('tasks').match(/<ul id="task-list"[\s\S]*?<\/ul>/)[0].matchAll(/<li class="row"[\s\S]*?<\/li>/g)].map(m => m[0]);
  for (const r of rows) {
    // The words must not be a label: pressing them would tick the box.
    has(r, /<label class="tick-box"><input type="checkbox" class="tick" aria-label="Done: [^"]+"[^>]*><\/label><div><button type="button" class="open-task" aria-expanded="false"><span class="what">/);
    hasNot(r.replace(/<label class="tick-box">/, '').replace(/<label for="reply[\s\S]*?<\/label>/g, ''), /<label/);
    has(r, /<div class="about" hidden><div class="field"/);
  }
  const about = name => words(rows.find(r => words(r).includes(name)).match(/<div class="about" hidden>([\s\S]*?)<p class="meta">/)[1]);
  has(about('Answer June Alder'), /The email June Alder, .*Here are the photos: .*Which one should I frame for you\?/);
  has(about('Tell Martin which grant rule'), /The email Martin Hale, [\s\S]*The story [\s\S]*Open the whole story[\s\S]*Due [A-Z][a-z]+day, March \d+/);
  has(about('Answer Dana’s invite'), /The event Supper planning Thursday, March 18, 7 to 7:30 PM Dana Whit/);
  has(about('Answer Dana Whit’s text'), /The texts Dana Whit, .*How many chairs .* You, .*I can bring 20\./);
  has(about('Fence estimate'), /Its words are not kept here\./);
  hasNot(rows.map(words).join(' '), /undefined|\[object|NaN|Invalid Date|\bnull\b/);
  for (const m of view('briefing').matchAll(/<div class="step">[\s\S]*?class="what"/g)) has(m[0], /<label class="tick-box">[\s\S]*<\/label><button type="button" class="open-task"/);
});
check('the briefing shows each story as one closed row, his turn first, and leaves tasks and projects to their own places', () => {
  const briefing = view('briefing'), rows = [...briefing.matchAll(/<article class="story"[\s\S]*?<\/article>/g)].map(m => m[0]);
  assert.strictEqual(rows.length, day.briefing.brief.items.length);
  for (const r of rows) has(r, /class="toggle" aria-expanded="false" data-opens="(trail-\d+-in)"[\s\S]*<div class="inside" id="\1" hidden>/);
  const line = r => words(r.split('<div class="inside"')[0]);
  has(line(rows[0]), /Greenhouse plastic order To do: Choose 4-year or 1-year plastic with Rosa, and 1 more Due .* Heartspring/);
  assert.ok(rows.findIndex(r => !/data-yours/.test(r)) > rows.findLastIndex(r => /data-yours/.test(r)), 'his turn comes first');
  has(words(briefing), /Your turn[\s\S]*Waiting on others[\s\S]*Good to know/);
  hasNot(briefing, /id="task-list"|class="idea"|id="sync"/);
  hasNot(day.page, /<aside|<dialog/);
  for (const place of ['briefing', 'tasks', 'projects']) has(day.page, new RegExp(`href="#${place}" data-place="${place}"`));
});
check('what he answered is reported as done', () => has(seen, /Answer Wes Cole: Tables for the plant sale You answered, today 9:30 AM\./));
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
check('each action opens in place, on both pages', () => {
  for (const html of [day.page, day.current]) {
    const page = words(html);
    has(page, /Fix the call time[\s\S]*7:00 PM – 8:00 PM → becomes 7:00 PM – 8:30 PM/);
    has(page, /Overlaps: Supper planning/);
    has(page, /Call Lena \(207\) 555-0142/);
    has(html, /href="tel:\+12075550142"/);
    has(html, /href="https:\/\/hillside\.example\/track\/1042"/);
    has(page, /Community supper Copy|Grange hall/);
  }
  const ids = html => [...html.matchAll(/data-step="([^"]+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(ids(day.page), ids(day.current), 'a line ticked on one page must be ticked on the other');
  const drop = html => [...html.matchAll(/class="proposal" data-prop="([^"]+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(drop(day.page), drop(day.current));
});
check('an action may only use events, links and numbers that were gathered', () => {
  const kit = k => () => rehearse({ write: ref => { const b = brief(ref); b.items[0].actionKit = k; return b; } });
  assert.throws(kit({ kind: 'call', phone: { number: '(207) 555-0199' } }), /not in the gathered mail or texts/);
  assert.throws(kit({ kind: 'link', link: { url: 'https://elsewhere.example/pay' } }), /not in the gathered mail/);
  assert.throws(kit({ kind: 'calendar_change', event: { title: 'No such call', start: '2027-03-18T19:00:00-04:00' }, change: {} }), /no event "No such call"/);
  // His personal calendar comes in another way, and can be corrected too.
  has(words(rehearse({ write: ref => { const b = brief(ref); b.items[0].actionKit = { kind: 'calendar_change', event: { title: 'Winter market', start: '2027-03-20T08:00:00-04:00' }, change: { start: '2027-03-20T07:00:00-04:00' } }; return b; } }).page), /8:00 AM – 12:00 PM → becomes 7:00 AM – 12:00 PM/);
});
check('a possible plan quotes the message and never makes up a time', () => {
  has(seen, /Maybe a plan[\s\S]*Meet with Ari Stone Ari Stone, today 3:10 PM “Dinner Wednesday or Thursday\?” Mar 17, no time given/);
  has(day.page, /dates=20270317%2F20270318/);
  const timed = copy(day.briefing);
  Object.assign(timed.sections.calendarProposals[0], { start: '2027-03-17T22:00:00.000Z' });
  const html = renderStories(timed);
  has(html, /value="2027-03-17T18:00"/);
  has(html, /dates=20270317T180000%2F20270317T183000/);
});
check('late and far-off dates are spelled out', () => {
  const b = copy(day.briefing);
  Object.assign(b.brief.extraSteps[0], { due: { date: '2027-03-12', time: '' } });
  Object.assign(b.brief.extraSteps[1], { due: { date: '2027-03-31', time: '' } });
  const html = renderStories(b), page = words(html);
  has(html, /data-group="Overdue"[^>]*>(?:(?!<\/li>)[\s\S])*Tell Elise how much clover seed/);
  has(page, /Tell Elise how much clover seed was due Friday/);
  has(page, /Pick a night for dinner with Ari by Mar 31/);
  assert.deepStrictEqual(buildActions(b).groups.find(g => g.name === 'Later').rows.map(r => r.text), ['Pick a night for dinner with Ari']);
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
  Object.assign(bad.brief.items[0].actionKit, { label: evil, checklist: [evil], source: evil });
  Object.assign(bad.sections.calendarProposals[0], { title: evil, quote: [{ from: evil, at: '', text: evil, match: true }] });
  hasNot(renderStories(bad), /<img|<u>/);
});

console.log(`\n${passed} checks passed.`);
