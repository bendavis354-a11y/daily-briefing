/**
 * Projects: what is suggested, what Ben answers, and an overview that stays true.
 * Run: node src/projects.test.mjs
 */
import assert from 'node:assert';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { BD, HS, brief } from '../examples/rehearsal/day.mjs';
import { buildActions } from './page-facts.mjs';
import { newsOf, projectLines, resolveProjects, startProjects } from './projects.mjs';
import { readTicks } from './ticks.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const has = (text, re) => assert.ok(re.test(text), `Expected ${re} in:\n${String(text).slice(0, 1500)}`);
const hasNot = (text, re) => assert.ok(!re.test(text), `Did not expect ${re}: ${(text.match(re) || [])[0]}`);
const words = html => html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const at = s => Date.parse(s);

// ── by hand: two threads, a chat and an event ────────────────────────────────
const NOW = '2027-03-15T21:00:00Z';
const email = (ref, thread, who, when, text, fromMe = false) => ({ ref, kind: 'email', thread, who: fromMe ? 'You' : who, fromMe, at: at(when), text, subject: 'S', to: ['lena@covercrop.example'], aside: false });
const evidence = (extra = {}) => ({
  now: NOW, calendars: [HS],
  threads: { p1: { kind: 'email', aliases: ['p1', 'gthread:9'], subject: 'Re: Plastic', people: 2 }, b1: { kind: 'email', aliases: ['b1'], subject: 'Benches', people: 3 }, x1: { kind: 'email', aliases: ['x1'], subject: 'Tractor', people: 2 }, 'imsg:1': { kind: 'text', aliases: ['imsg:1'], subject: 'Rosa Lind', people: 2 } },
  refs: Object.fromEntries([
    email('e1', 'p1', 'Lena Ortiz', '2027-03-12T18:00:00Z', 'Here is the quote'), email('e2', 'p1', '', '2027-03-13T18:00:00Z', 'When can it ship?', true),
    email('e3', 'b1', 'Omar Reed', '2027-03-14T18:00:00Z', 'The benches can be built in April'), email('e4', 'x1', 'Gus', '2027-03-14T19:00:00Z', 'Tractor is ready'),
    { ref: 't1', kind: 'text', thread: 'imsg:1', who: 'Rosa Lind', fromMe: false, at: at('2027-03-15T17:00:00Z'), text: 'Both ends tore again' },
    { ref: 'c1', kind: 'event', key: `Planning|${at('2027-03-18T13:00:00Z')}`, title: 'Planning', at: at('2027-03-18T13:00:00Z'), allDay: false, calendar: HS },
    { ref: 'k1', kind: 'task', task: 'todo-b1', thread: 'b1', at: 0 }, ...(extra.refs || [])
  ].map(r => [r.ref, r])), ...extra.over
});
const idea = (more = {}) => ({ id: 'greenhouse', name: 'Greenhouse', why: 'The plastic and the benches are one job.', parts: ['e1', 'k1', 't1', 'c1'], stands: 'The plastic is quoted. Omar can build the benches in April.', sources: ['e1', 'e3'], waiting: [{ who: 'Lena', what: 'a shipping date', from: 'e2' }], dates: [{ date: '2027-04-01', what: 'Omar can start', from: 'e3' }], ...more });
const none = () => startProjects(undefined, new Map(), new Date(NOW));
const run = (projects, given, ev = evidence(), options) => resolveProjects({ items: [], extraSteps: [], projects: given }, projects, ev, [], options);
const choice = (state, when, name) => new Map([['greenhouse', { state, on: at(when), ...(name ? { name } : {}) }]]);

check('a suggestion holds its threads, texts, events and tasks', () => {
  const { projects, errors, warnings } = run(none(), [idea()]);
  assert.deepStrictEqual([errors, warnings], [[], []]);
  const [p] = projects.list;
  assert.deepStrictEqual([p.state, p.threads.map(t => [t.key, t.count, t.who]), p.texts.length, p.events.length, p.tasks], ['suggested', [['p1', 2, 'Lena Ortiz'], ['b1', 1, 'Omar Reed']], 1, 1, ['todo-b1']]);
});
check('what is not a project is not suggested, and nothing else is held up by it', () => {
  const said = (projects, given, options) => { const r = run(projects, given, evidence(), options); assert.deepStrictEqual(r.errors, []); return [r.projects.list.filter(p => p.state === 'suggested').length, r.warnings.join()]; };
  const [n, why] = said(none(), [idea({ parts: ['e1'], waiting: [], dates: [] })]);
  assert.strictEqual(n, 0); has(why, /single thread/);
  has(said(none(), [idea()], { update: true })[1], /only a full briefing/);
  has(said({ ...none(), off: true }, [idea()])[1], /does not want projects suggested/);
  const two = run(none(), [idea(), idea({ id: 'yard', name: 'Yard', parts: ['e4', 'x1', 'e4'], waiting: [], dates: [] })]);
  has(two.warnings.join(), /single thread/);
});
check('no means no, also under another name', () => {
  const asked = run(none(), [idea()]).projects;
  const after = startProjects(asked, choice('no', '2027-03-15T23:00:00Z'), new Date('2027-03-16T11:00:00Z'));
  assert.strictEqual(after.list[0].state, 'no');
  for (const again of [idea(), idea({ id: 'houses', name: 'Hoop houses' }), idea({ id: 'houses', parts: ['e4', 'c1'] })]) {
    const r = run(after, [again]);
    assert.deepStrictEqual([r.errors, r.projects.list.length], [[], 1]);
    has(r.warnings.join(), /does not want|by that name/);
  }
  has(projectLines(after, evidence(), {}).join('\n'), /never suggest them again under any name: Greenhouse/);
});
check('unanswered, it goes away after two weeks; a late yes still counts', () => {
  const asked = run(none(), [idea()]).projects, later = new Date('2027-03-31T11:00:00Z');
  const lapsed = startProjects(asked, new Map(), later);
  assert.strictEqual(lapsed.list[0].state, 'lapsed');
  assert.strictEqual(startProjects(lapsed, choice('kept', '2027-03-16T00:00:00Z'), later).list[0].state, 'kept');
  assert.strictEqual(startProjects(lapsed, new Map(), new Date('2027-08-01T11:00:00Z')).list.length, 0, 'and may be made again much later');
});
check('suggestions can be turned off and on again', () => {
  const asked = run(none(), [idea()]).projects;
  const off = startProjects(asked, new Map([['*', { state: 'no', on: at('2027-03-16T00:00:00Z') }]]), new Date('2027-03-16T11:00:00Z'));
  assert.deepStrictEqual([off.off, off.list[0].state], [true, 'lapsed']);
  has(projectLines(off, evidence(), {}).join('\n'), /does not want projects suggested/);
  assert.strictEqual(startProjects(off, new Map([['*', { state: 'kept', on: at('2027-03-17T00:00:00Z') }]]), new Date('2027-03-17T11:00:00Z')).off, false);
  const kept = startProjects(asked, new Map([...choice('kept', '2027-03-15T22:00:00Z'), ['*', { state: 'no', on: at('2027-03-16T00:00:00Z') }]]), new Date('2027-03-16T11:00:00Z'));
  assert.strictEqual(kept.list[0].state, 'kept', 'what he keeps is not touched');
});

const mine = startProjects(run(none(), [idea()]).projects, choice('kept', '2027-03-15T22:00:00Z', 'Hoop houses'), new Date('2027-03-16T11:00:00Z'));
const next = (refs, over) => ({ ...evidence({ refs, over }), now: '2027-03-16T11:00:00Z' });
const answer = email('e9', 'p1', 'Lena Ortiz', '2027-03-16T10:00:00Z', 'It ships on March 24.');
check('the name he gave it stays', () => {
  const r = run(mine, [{ id: 'greenhouse', name: 'Greenhouse 2' }]);
  assert.strictEqual(r.projects.list[0].name, 'Hoop houses');
  has(r.warnings.join(), /Only Ben changes it/);
});
check('a project with new mail has to be looked at', () => {
  assert.deepStrictEqual(newsOf(mine.list[0], next([answer]).refs).map(r => r.ref), ['e9']);
  has(projectLines(mine, next([answer]), {}).join('\n'), /KEPT by Ben[\s\S]*waiting on Lena[^\n]*WRITTEN SINCE[\s\S]*NEW: \[e9\] Lena Ortiz/);
  has(run(mine, [], next([answer])).errors.join(), /"greenhouse" has new mail \(\[e9\] Lena Ortiz/);
  assert.deepStrictEqual(run(mine, [], next([])).errors, [], 'and one without is left alone');
  assert.deepStrictEqual(run(mine, [], next([email('e9', 'p1', '', '2027-03-16T10:00:00Z', 'Thanks', true)])).errors, [], 'his own message holds nothing up');
});
check('it cannot wait on someone who has written since', () => {
  has(run(mine, [{ id: 'greenhouse' }], next([answer])).errors.join(), /waits on Lena for "a shipping date", but Lena Ortiz wrote today 6 AM: "It ships/);
  const ok = run(mine, [{ id: 'greenhouse', stands: 'The plastic ships Mar 24.', sources: ['e9'], waiting: [{ who: 'Omar', what: 'a price for the benches', from: 'e3' }] }], next([answer]));
  assert.deepStrictEqual(ok.errors, []);
  assert.deepStrictEqual(run(ok.projects, [], next([answer])).errors, [], 'read once is read');
  const checked = run(mine, [{ id: 'greenhouse', waiting: [{ who: 'Lena', what: 'the invoice', from: 'e2', checkedReply: true }] }], next([answer]));
  assert.deepStrictEqual(checked.errors, []);
  assert.deepStrictEqual(run(checked.projects, [], next([answer])).errors, [], 'and stays checked');
  has(run(mine, [{ id: 'greenhouse' }], next([answer, { ref: 't2', kind: 'text', thread: 'imsg:1', who: 'Rosa Lind', at: at('2027-03-16T10:00:00Z'), text: 'ok' }])).errors.join(), /waits on Lena/);
});
check('every line of the overview is checked', () => {
  const bad = more => run(none(), [idea(more)]).errors.join('\n');
  has(bad({ stands: 'Lena answers tomorrow.' }), /"tomorrow" will be wrong in a few days/);
  has(bad({ stands: 'The board votes Thursday.' }), /"Thursday" will be wrong/);
  has(bad({ stands: 'Lena calls Thursday at 3 PM.' }), /"Thursday" will be wrong/);
  for (const stands of ['The Saturday Market is on Mar 20.', 'The board votes Thursday, Mar 18.', 'Rosa comes every Friday.']) assert.ok(!/will be wrong/.test(bad({ stands })), stands);
  assert.strictEqual(bad({ stands: 'The board votes Thursday, Mar 18, and meets every Thursday.' }), '');
  has(bad({ sources: [] }), /needs "sources"/);
  has(bad({ sources: ['e77'] }), /"e77" is not one of the names/);
  has(bad({ parts: ['e1', 'nothing'] }), /"nothing" is not a name/);
  has(bad({ waiting: [{ who: 'Ben', what: 'an answer', from: 'e1' }] }), /"who" is the other person/);
  has(bad({ dates: [{ date: 'soon', what: 'Start', from: 'e3' }] }), /"soon" is not a date/);
  has(bad({ id: 'Green house' }), /small letters and dashes/);
  has(run(none(), [idea({ dates: [{ date: '2027-03-01', what: 'Start', from: 'e3' }] })]).warnings.join(), /is past/);
});
check('a date that moved in his calendar moves here, and one that is off goes', () => {
  const p = run(none(), [idea({ dates: [{ date: '2027-03-18T09:00', what: 'Settle the order', from: 'c1' }] })]).projects;
  const later = { ref: 'c1', kind: 'event', key: `Planning|${at('2027-03-19T14:00:00Z')}`, title: 'Planning', at: at('2027-03-19T14:00:00Z'), allDay: false, calendar: HS };
  const moved = run(p, [], next([later])).projects.list[0];
  assert.deepStrictEqual([moved.dates.map(d => [d.date, d.time]), moved.events.map(e => e.at)], [[['2027-03-19', '10:00']], [later.at]]);
  const gone = next([]); delete gone.refs.c1;
  assert.deepStrictEqual(run(p, [], gone).projects.list[0].dates, []);
  assert.strictEqual(run(p, [], { ...gone, calendars: [] }).projects.list[0].dates.length, 1, 'but not because a calendar could not be read');
});
check('a part put in by mistake can be taken out', () => {
  const p = run(mine, [{ id: 'greenhouse', remove: ['k1', 'e3', 't1'] }]).projects.list[0];
  assert.deepStrictEqual([p.threads.map(t => t.key), p.texts, p.tasks], [['p1'], [], []]);
});
check('his choices are read from the shared ticks', () => {
  assert.deepStrictEqual([...readTicks({ projects: { a: [{ state: 'kept', on: 5 }, 5], b: [null, 6] } }).projects], [['a', { state: 'kept', on: 5 }]]);
});

// ── the whole run, over three days ───────────────────────────────────────────
const reply = { id: 'plastic-11', threadId: 'plastic', box: HS, from: 'Lena Ortiz <lena@covercrop.example>', to: HS, subject: 'Re: Greenhouse plastic', body: 'Ordered. It ships on March 24.', at: at('2027-03-16T10:30:00Z'), labels: ['INBOX'], replyTo: 'plastic-10' };
const bench = { id: 'bench-1', threadId: 'bench', box: HS, from: 'Omar Reed <omar@wood.example>', to: HS, subject: 'Benches for the hoop houses', body: 'I can build the benches in April. How many do you want?', at: at('2027-03-16T10:40:00Z'), labels: ['INBOX'], replyTo: '' };
const kept = { projects: { greenhouse: [{ state: 'kept', name: 'Hoop houses', on: at('2027-03-15T22:30:00Z') }, at('2027-03-15T22:30:00Z')] } };
const quiet = more => ref => ({ bottomLine: 'The plastic is ordered.', keyPoints: [], items: [{ id: 'seed-fund', title: 'Board vote on the seed fund', account: BD, priority: 4, status: 'monitoring', development: 'The board votes Thursday.', conversationKeys: ['<fund-1@mail.example>'], memory: 'Vote Mar 18.' }], otherActions: [], otherDevelopments: [], routineTraffic: { count: 1, note: 'ads' }, ...more(ref) });
const tuesday = { now: '2027-03-16T11:00:00Z', ticks: kept, mail: [reply, bench], write: quiet(ref => ({ projects: [{ id: 'greenhouse', parts: [ref('I can build the benches')], stands: 'The 4-year plastic is ordered and ships Mar 24. Omar offers to build benches in April.', sources: [ref('It ships on March 24'), ref('I can build the benches')], waiting: [{ who: 'Lena', what: 'the plastic, shipping Mar 24', from: ref('It ships on March 24') }], dates: [{ date: '2027-03-24', what: 'Plastic ships', from: ref('It ships on March 24') }] }] })) };
const out = rehearse({ days: [tuesday, { now: '2027-03-17T11:00:00Z', ticks: kept, mail: [reply, bench], write: quiet(() => ({})) }] });
const [tue, wed] = out.days;

check('the first page only asks', () => {
  has(words(out.page), /Is “ Greenhouse ” a project\?/);
  assert.match(out.page, /id="view-projects"[^>]* hidden/);
  assert.match(out.page, /data-place="projects" hidden/, 'its name at the top waits for page.js');
  assert.strictEqual(buildActions(out.briefing).projects[0].state, 'suggested');
  has(out.digest, /You may suggest one project today/);
});
check('the next briefing knows his name for it, and what is new in it', () => {
  has(tue.digest, /### greenhouse — Hoop houses \(KEPT by Ben\)/);
  has(tue.digest, /NEW: \[e\d+\] BEN, yesterday 5:30 PM[\s\S]*NEW: \[e\d+\] Lena Ortiz, today 6:30 AM/);
});
check('mail that joins it brings its tasks along', () => {
  const [p] = buildActions(tue.briefing).projects;
  assert.deepStrictEqual([p.name, p.state, p.open.map(r => r.text)], ['Hoop houses', 'kept', ['Answer Omar Reed: Benches for the hoop houses']]);
  assert.deepStrictEqual(p.done.map(r => r.text).sort(), ['Choose 4-year or 1-year plastic with Rosa', 'Tell Lena yes or no on the quote'], 'and what he finished in it is there to look up');
  assert.deepStrictEqual(p.threads.map(t => t.subject), ['Benches for the hoop houses', 'Greenhouse plastic']);
  has(words(tue.page), /Wednesday, Mar 24: Plastic ships|Mar 24: Plastic ships/);
});
check('left alone, the overview is carried on', () => {
  const [p] = buildActions(wed.briefing).projects;
  assert.deepStrictEqual([p.name, p.stands.slice(0, 30), p.written], ['Hoop houses', 'The 4-year plastic is ordered ', 'yesterday 7 AM']);
  assert.strictEqual(wed.state.projects.list.length, 1);
});
check('without a project there is only the way to start one', () => {
  const bare = rehearse({ write: ref => ({ ...brief(ref), projects: undefined }) });
  const page = bare.page.replace(/<(template|script|style)[\s\S]*?<\/\1>/g, '');
  hasNot(page, /href="#project-|data-project="|data-project-page|data-idea/);
  has(page, /<a href="#projects" data-place="projects" hidden>/, 'the name at the top waits for the first project');
  has(page, /<p class="small" id="start-line" hidden>/);
});
console.log(`${passed} checks passed.`);
