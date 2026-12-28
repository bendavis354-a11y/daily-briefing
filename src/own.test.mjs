/**
 * His own tasks, "remind me later", and projects he starts, fills and finishes himself:
 * the parts one by one, then several briefings in a row on made-up days.
 * Run: node src/own.test.mjs
 */
import assert from 'node:assert';
import fs from 'node:fs';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { HS, brief, updateBrief } from '../examples/rehearsal/day.mjs';
import { keepRecord } from './done.mjs';
import { holds, oldPieces, ownLines, ownWords, putOff, takeLater, takeOwn, takeRelated } from './own.mjs';
import { projectLines, resolveProjects, startProjects } from './projects.mjs';
import { applyTicks, readTicks } from './ticks.mjs';
import { dedupeTasks, retainTasks } from './tasks.mjs';

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const has = (text, re, why = '') => assert.ok(re.test(text), `${why || 'Expected'} ${re}`);
const hasNot = (text, re) => assert.ok(!re.test(text), `Did not expect ${re}: ${(text.match(re) || [])[0]}`);
const at = s => Date.parse(s), DAY = 86400000;
const now = new Date('2027-03-16T11:00:00Z');
const compost = { text: 'Order compost', due: '2027-03-19', project: '', made: at('2027-03-15T22:00:00Z'), on: at('2027-03-15T22:00:00Z') };

const mine = { state: 'kept', name: 'Plant sale', about: 'the May sale, with Wes', on: +now - 1000 };

// ── his own tasks ────────────────────────────────────────────────────────────
await check('a task he adds joins the list in his words, once', () => {
  const tasks = [], own = new Map([['own-a1', compost], ['step:x', compost], ['own-b2', { ...compost, text: ' ' }]]);
  takeOwn(tasks, own, { now }); takeOwn(tasks, own, { now });
  assert.deepStrictEqual(tasks.map(t => [t.id, t.text, t.due, t.origin, t.addedAt]), [['own-a1', 'Order compost', '2027-03-19', 'own', '2027-03-15T22:00:00.000Z']]);
});
await check('what he changes is changed, and what he removes stays away', () => {
  const tasks = []; takeOwn(tasks, new Map([['own-a1', compost]]), { now });
  takeOwn(tasks, new Map([['own-a1', { ...compost, text: 'Order compost, 2 yards', due: '' }]]), { now });
  assert.deepStrictEqual([tasks[0].text, tasks[0].due], ['Order compost, 2 yards', '']);
  let gone = takeOwn(tasks, new Map([['own-a1', { gone: true, on: +now }]]), { now });
  assert.deepStrictEqual([tasks, gone], [[], [{ id: 'own-a1', at: +now }]]);
  gone = takeOwn(tasks, new Map(), { gone, now: new Date(+now + 100 * DAY) });
  assert.strictEqual(gone.length, 1, 'still known to be removed when the shared list has forgotten it');
});
await check('ticked, it goes to the record and does not come back; unticked, it does', () => {
  const tasks = [], own = new Map([['own-a1', compost]]), t = '2027-03-16T09:00:00Z';
  takeOwn(tasks, own, { now });
  const ticks = readTicks({ own: { 'own-a1': [compost, compost.on] }, done: { 'own-a1': [t, at(t)] } });
  applyTicks(ticks, { tasks });
  const { record } = keepRecord([], { tasks, ticks, now });
  assert.deepStrictEqual(record.map(e => [e.id, e.text, e.kind, e.byHand, e.due]), [['own-a1', 'Order compost', 'own', true, '2027-03-19']]);
  const later = []; takeOwn(later, own, { record, now }); assert.deepStrictEqual(later, []);
  const back = readTicks({ done: { 'own-a1': [null, at(t) + 1000] } });
  const again = keepRecord(record, { tasks: later, ticks: back, now });
  assert.deepStrictEqual([again.record, later.map(x => [x.id, x.origin, x.due, x.status])], [[], [['own-a1', 'own', '2027-03-19', 'open']]]);
});
await check('it does not age, is not merged with another, and does not push others off the list', () => {
  const old = { id: 'own-a1', text: 'Order compost', origin: 'own', status: 'open', addedAt: '2026-09-01T00:00:00Z' };
  const twin = { ...old, id: 'own-b2' };
  assert.strictEqual(dedupeTasks([old, twin]).length, 2);
  assert.strictEqual(retainTasks([old, twin], now).length, 2);
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `t${i}`, text: `x${i}`, status: 'open', addedAt: now.toISOString() }));
  assert.strictEqual(retainTasks([old, twin, ...many], now).length, 62);
});

const file = { id: 'fabc123', name: 'fence.jpg', type: 'image/jpeg', size: 90000 };
await check('a time, notes, files and coming back stay with it, and can be taken away again', () => {
  const tasks = [], full = { ...compost, time: '15:00', repeat: 'week', note: 'Ask Wes\nhttps://a.example/x', files: [{ ...file, extra: 1 }] };
  takeOwn(tasks, new Map([['own-a1', full]]), { files: new Map([['fabc123', [11, 12]]]), now });
  assert.deepStrictEqual([tasks[0].time, tasks[0].repeat, tasks[0].note, tasks[0].files], ['15:00', 'week', full.note, [{ ...file, parts: [11, 12] }]]);
  has(ownLines(tasks, { about: '2027-03-16', now }).join('\n'), /- Order compost \(by Fri, Mar 19, 3 PM, every week\) — his note: "Ask Wes https:\/\/a\.example\/x" \[he attached: fence\.jpg\], added [^\n]* \[own-a1\]/);
  takeOwn(tasks, new Map([['own-a1', { ...compost, on: compost.on + 1 }]]), { now });
  assert.deepStrictEqual(['time', 'repeat', 'note', 'files'].filter(k => k in tasks[0]), []);
  assert.deepStrictEqual(ownWords({ due: '', time: '15:00', repeat: 'week', files: [{ id: '../x' }] }), { due: '', project: '' }, 'without a day it has no time, and only a real file is one');
});
await check('the pieces of a file are given up once nobody needs them', () => {
  const tasks = []; takeOwn(tasks, new Map([['own-a1', { ...compost, files: [file] }]]), { files: new Map([['fabc123', [11, 12]]]), now });
  const gone = takeOwn(tasks, new Map([['own-a1', { gone: true, on: +now }]]), { now });
  assert.deepStrictEqual(gone, [{ id: 'own-a1', at: +now, parts: [11, 12] }]);
  assert.deepStrictEqual(oldPieces(gone, [], [], now), [], 'he may still press Undo');
  const later = new Date(+now + 3 * DAY), same = { id: 'own-a1x20270326', origin: 'own', files: [{ ...file, parts: [11, 12] }] };
  assert.deepStrictEqual([oldPieces(gone, [], [], later), oldPieces(gone, [], [same], later)], [[11, 12], []], 'the next one of a task that comes back has the same file');
  const done = [{ id: 'own-b2', kind: 'own', at: +now, files: [{ ...file, parts: [13] }] }];
  assert.deepStrictEqual([oldPieces([], done, [], later), oldPieces([], done, [], new Date(+now + 40 * DAY))], [[], [13]]);
});
await check('a brief can name the email his task is about, and nothing that is not there', () => {
  const refs = { e1: { kind: 'email', thread: '<c@x>', who: 'Gus Ames', at: 5, links: ['l1'] }, l1: { kind: 'link', opens: 'file', url: 'https://a.example/q', title: 'Prices', app: 'Dropbox', account: '' } };
  const tasks = () => [{ id: 'own-a1', origin: 'own', status: 'open', text: 'Order compost' }], links = [{ names: ['<c@x>'], links: { viewThreadAccount: HS, viewThreadId: 't9' } }];
  const t = tasks(); assert.deepStrictEqual(takeRelated([{ task: 'own-a1', from: 'e1' }], t, { refs, threads: {} }, links), []);
  assert.deepStrictEqual([t[0].help.who, t[0].help.links.map(l => l.title), /t9/.test(t[0].help.href)], ['Gus Ames', ['Prices'], true]);
  has(takeRelated([{ task: 'own-zz', from: 'e9', links: ['l7'] }], tasks(), { refs, threads: {} }).join('\n'), /"own-zz" is not one of the tasks[\s\S]*"e9" is not a message[\s\S]*"l7" is not one of the links/);
});

// ── remind me later ──────────────────────────────────────────────────────────
const ask = { id: 'todo-<notes@x>', text: 'Follow up: Field notes', subject: 'Field notes', conversationKey: '<notes@x>', origin: 'email', status: 'open', askedAt: '2027-03-11T18:00:00Z', addedAt: '2027-03-11T18:00:00Z' };
await check('what he puts off is marked until its day, and a newer message ends that', () => {
  const later = new Map([[ask.id, { until: '2027-05-01', on: +now }]]);
  const a = { ...ask }, b = { ...ask, askedAt: new Date(+now + 1000).toISOString() };
  takeLater([a], later); takeLater([b], later);
  assert.deepStrictEqual([a.later, b.later], [{ until: '2027-05-01', on: +now }, undefined]);
  assert.ok(holds(a.later, +now - 1) && !holds(a.later, +now + 1) && !holds({ until: '', on: +now }, 0));
});
await check('it is remembered when the shared list has forgotten it, and given up when he brings it back', () => {
  const kept = { ...ask, later: { until: '2027-08-01', on: +now } }, june = new Date('2027-06-20T11:00:00Z');
  const t = { ...ask }; takeLater([t], new Map(), { before: [kept] }); assert.ok(t.later);
  assert.strictEqual(retainTasks([t], june).length, 1, 'three months on it is still there');
  assert.strictEqual(retainTasks([{ ...ask }], june).length, 0);
  takeLater([t], new Map([[ask.id, { until: '', on: +now + 5 }]]), { before: [kept] });
  assert.deepStrictEqual([t.later, putOff([t], new Map([[ask.id, { until: '', on: +now + 5 }]]))], [undefined, {}]);
});
await check('an action the next brief no longer lists is copied, but not beside the to-do behind it', () => {
  const step = { id: 'step:other:lime', text: 'Settle the lime rate', thread: '<soil@x>', kind: 'email', asked: at('2027-03-13T16:00:00Z') };
  const one = []; takeLater(one, new Map([[step.id, { until: '2027-04-01', on: +now }]]), { actions: [step] });
  assert.deepStrictEqual(one.map(t => [t.id, t.text, t.later.until]), [['step:other:lime', 'Settle the lime rate', '2027-04-01']]);
  const two = [{ ...ask }]; takeLater(two, new Map([[step.id, { until: '2027-04-01', on: +now }], [ask.id, { until: '2027-04-01', on: +now }]]), { actions: [step] });
  assert.strictEqual(two.length, 1);
  const done = []; takeLater(done, new Map([[step.id, { until: '2027-04-01', on: +now }]]), { actions: [{ ...step, done: { sure: true } }] });
  assert.strictEqual(done.length, 0);
});
await check('Claude is told what to leave alone, and what is due today', () => {
  const tasks = [{ ...ask, later: { until: '2027-04-01', on: 5 } }, { id: 'own-a1', text: 'Order compost', due: '2027-03-19', origin: 'own', status: 'open', addedAt: '2027-03-15T22:00:00Z' }];
  const before = ownLines(tasks, { about: '2027-03-16', now }).join('\n'), then = ownLines(tasks, { about: '2027-04-01', now }).join('\n');
  has(before, /## Tasks Ben added himself[\s\S]*- Order compost \(by Fri, Mar 19\)/); has(before, /## Put off by Ben[\s\S]*- until Thu, Apr 1: Follow up: Field notes/);
  has(then, /## Ben asked to be reminded of these now[\s\S]*- Follow up: Field notes/); hasNot(then, /Put off by Ben/);
  assert.deepStrictEqual(ownLines([], { about: '2027-03-16', now }), []);
});
const syncOf = clock => {
  const kept = {}, storage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const make = new Function('env', `${fs.readFileSync(new URL('./page/sync.js', import.meta.url), 'utf8')}; return makeTickSync(env);`);
  return { kept, sync: make({ repo: 'a/b', title: 't', storage, crypto, fetch: () => Promise.reject(new Error('offline')), now: () => clock.at, password: () => 'x', changed() {}, tell() {} }) };
};
await check('an old copy of a task does not undo a later change', () => {
  const tasks = []; takeOwn(tasks, new Map([['own-a1', { ...compost, text: 'Order compost, 2 yards', on: compost.on + 9 }]]), { now });
  takeOwn(tasks, new Map([['own-a1', compost]]), { now });
  assert.strictEqual(tasks[0].text, 'Order compost, 2 yards');
  const own = readTicks({ own: { 'own-a1': [compost, compost.on + 20] } }).own;
  assert.strictEqual(own.get('own-a1').on, compost.on + 20, 'taking a change back is the later word');
});
await check('turning the sharing on sends his own tasks and projects, however old', () => {
  const clock = { at: +now }, { kept, sync } = syncOf(clock), log = () => JSON.parse(kept['briefing.sync.log.v1']);
  const old = +now - 60 * DAY;
  kept['briefing.tasks.own.v1'] = JSON.stringify({ 'own-a1': { ...compost, on: old }, 'own-b2': { gone: true, on: old } });
  kept['briefing.projects.v1'] = JSON.stringify({ 'mine-a': { ...mine, on: old } });
  kept['briefing.tasks.done.v1'] = JSON.stringify({ x: new Date(old).toISOString() });
  sync.touched(); assert.deepStrictEqual([log().own, log().projects, log().done], [{}, {}, {}]);
  return sync.setUp(`github_pat_${'x'.repeat(30)}`).then(() => {
    assert.deepStrictEqual([Object.keys(log().own), Object.keys(log().projects), log().done], [['own-a1'], ['mine-a'], {}]);
  });
});
await check('the shared list keeps what is put off for months until well after its day', () => {
  const clock = { at: +now }, { kept, sync } = syncOf(clock), log = () => JSON.parse(kept['briefing.sync.log.v1']);
  kept['briefing.tasks.later.v1'] = JSON.stringify({ a: { until: '2027-09-01', on: +now }, b: { until: '2027-03-20', on: +now } });
  sync.touched(); assert.deepStrictEqual(Object.keys(log().later), ['a', 'b']);
  clock.at = at('2027-08-15T12:00:00Z'); sync.touched(); assert.deepStrictEqual(Object.keys(log().later), ['a']);
  clock.at = at('2027-11-15T12:00:00Z'); sync.touched(); assert.deepStrictEqual(Object.keys(log().later), []);
});

// ── projects of his own ──────────────────────────────────────────────────────
const evidence = { now: now.toISOString(), refs: { e1: { ref: 'e1', kind: 'email', thread: '<tables@x>', who: 'Wes Cole', at: at('2027-03-13T14:00:00Z'), text: 'How many tables?' } }, threads: { '<tables@x>': { kind: 'email', subject: 'Tables', people: 2, aliases: [] } } };
await check('a project he starts must be looked into once, and may turn out empty', () => {
  const p = startProjects(null, new Map([['mine-a', mine], ['mine-b', { state: 'kept', on: 5 }], ['other', { ...mine }]]), now);
  assert.deepStrictEqual(p.list.map(x => [x.id, x.name, x.about, x.state]), [['mine-a', 'Plant sale', 'the May sale, with Wes', 'kept']]);
  has(projectLines(p, evidence, { now }).join('\n'), /mine-a — Plant sale \(STARTED by Ben\)\nhe says it is about: the May sale, with Wes\nLOOK FOR IT NOW/);
  has(resolveProjects({ items: [] }, p, evidence).errors.join(), /has just started the project "mine-a"/);
  const empty = resolveProjects({ items: [], projects: [{ id: 'mine-a' }] }, p, evidence);
  assert.deepStrictEqual(empty.errors, []);
  const next = startProjects(empty.projects, new Map([['mine-a', mine]]), new Date(+now + DAY));
  has(projectLines(next, evidence, { now }).join('\n'), /no overview yet, because nothing was found/);
  assert.deepStrictEqual([next.list.length, resolveProjects({ items: [] }, next, evidence).errors], [1, []]);
});
await check('found, it has an overview like any other', () => {
  const p = startProjects(null, new Map([['mine-a', mine]]), now);
  const out = resolveProjects({ items: [], projects: [{ id: 'mine-a', parts: ['e1'], stands: 'Wes asks how many tables you need.', sources: ['e1'] }] }, p, evidence, [], { update: true });
  assert.deepStrictEqual([out.errors, out.projects.list[0].threads.map(t => t.key), out.projects.list[0].stands], [[], ['<tables@x>'], 'Wes asks how many tables you need.']);
});
await check('what he puts in a project brings its mail along, and what he takes out stays out', () => {
  const put = startProjects(null, new Map([['mine-a', mine]]), now, { parts: new Map([['todo-<tables@x>', { project: 'mine-a', on: +now }]]), threadOf: () => '<tables@x>' });
  const out = resolveProjects({ items: [], projects: [{ id: 'mine-a' }] }, put, evidence).projects;
  assert.deepStrictEqual(out.list[0].threads.map(t => t.key), ['<tables@x>']);
  has(projectLines(put, evidence, { now, wordsOf: () => 'Answer Wes' }).join('\n'), /Ben put in it himself: "Answer Wes" \(since the overview was written\)/);
  const back = startProjects(out, new Map(), now, { parts: new Map([['todo-<tables@x>', { project: '', on: +now + 5 }]]) });
  assert.strictEqual(back.parts['todo-<tables@x>'].project, '');
});
await check('a finished project is kept to look at, asks for nothing, and is not suggested again', () => {
  const p = startProjects({ list: [{ id: 'greenhouse', name: 'Greenhouse', state: 'kept', at: 5, suggestedAt: 5, stands: 'x', sources: [], threads: [{ key: '<tables@x>', aliases: [], read: 1, last: 1, count: 1 }] }] }, new Map([['greenhouse', { state: 'done', on: +now }]]), now);
  assert.strictEqual(p.list[0].state, 'done');
  const lines = projectLines(p, evidence, { now }).join('\n');
  has(lines, /Finished, so leave them as they are and do not suggest them again: Greenhouse/); hasNot(lines, /### greenhouse|Not projects/);
  assert.deepStrictEqual(resolveProjects({ items: [] }, p, evidence).errors, [], 'new mail on it is no reason to write about it');
  assert.strictEqual(startProjects(p, new Map(), new Date(+now + 400 * DAY)).list.length, 0, 'after a year it is let go');
});

// ── several briefings in a row ───────────────────────────────────────────────
const evening = '2027-03-15T22:25:00Z', E = at(evening);
const ticks = {
  own: { 'own-a1': [{ ...compost, on: E }, E], 'own-b2': [{ text: 'Print the price signs', due: '', project: 'mine-a', made: E, on: E }, E] },
  later: { 'step:other:ari-dinner': [{ until: '2027-03-18', on: E }, E], 'todo-<notes-1@mail.example>': [{ until: '2027-03-29', on: E + 4000 }, E + 4000] },
  projects: { 'mine-a': [{ ...mine, on: E }, E] },
  parts: { 'todo-gthread:ben.sample@gmail.com:photos': [{ project: 'mine-a', on: E }, E] }
};
const quiet = { bottomLine: 'A quiet day.', items: [{ id: 'county-grant', title: 'County soil grant', status: 'awaiting_reply', development: 'No word yet.', account: HS, conversationKeys: ['<grant-1@mail.example>'] }] };
const first = ref => ({ ...brief(ref), projects: undefined });
const run = rehearse({ write: first, days: [
  { now: '2027-03-16T11:00:00Z', ticks, write: () => ({ ...quiet, projects: [{ id: 'mine-a' }] }) },
  // The shared list cannot be told apart from an empty one here: only the memory is left.
  { now: '2027-03-17T11:00:00Z', ticks: {}, write: () => quiet },
  { now: '2027-03-18T11:00:00Z', ticks: { done: { 'own-a1': ['2027-03-17T20:00:00Z', at('2027-03-17T20:00:00Z')] } }, write: () => quiet }
] });
const ownOf = page => JSON.parse(page.match(/<ul id="task-list" data-own="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
const row = (page, id) => page.match(new RegExp(`<li class="row"(?:(?!</li>)[\\s\\S])*data-task-id="${encodeURIComponent(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"(?:(?!</li>)[\\s\\S])*</li>`))?.[0] || '';
await check('the next briefing knows his tasks, what he put off, and his project', () => {
  const [d] = run.days;
  has(d.digest, /## Tasks Ben added himself[\s\S]*- Order compost \(by Fri, Mar 19\)[\s\S]*- Print the price signs \[project mine-a\]/);
  has(d.digest, /## Put off by Ben[\s\S]*- until Thu, Mar 18: Pick a night for dinner with Ari \[action id ari-dinner\][\s\S]*- until Mon, Mar 29: Follow up: Field notes/);
  has(d.digest, /mine-a — Plant sale \(STARTED by Ben\)/);
  has(d.digest, /Ben put in it himself: "[^"]*[Pp]hotos/);
  assert.deepStrictEqual(ownOf(d.page).list.map(t => [t.id, t.due, t.project]), [['own-a1', '2027-03-19', ''], ['own-b2', '', 'mine-a']]);
  has(row(d.page, 'step:other:ari-dinner'), /data-until="2027-03-18"/, 'the brief dropped it, the page still has it');
  has(row(d.page, 'todo-<notes-1@mail.example>'), /data-until="2027-03-29"/);
  has(row(d.page, 'todo-gthread:ben.sample@gmail.com:photos'), /data-project="mine-a"/);
});
await check('a day later all of it is still there, from the memory alone', () => {
  const [, d] = run.days;
  assert.strictEqual(ownOf(d.page).list.length, 2);
  has(row(d.page, 'step:other:ari-dinner'), /data-until="2027-03-18"/); has(row(d.page, 'todo-<notes-1@mail.example>'), /data-until="2027-03-29"/);
  has(d.page, /data-project-page="mine-a" data-state="kept"/); has(row(d.page, 'todo-gthread:ben.sample@gmail.com:photos'), /data-project="mine-a"/);
  hasNot(d.digest, /LOOK FOR IT NOW/);
});
await check('on its day the reminder is due, and his ticked task is done', () => {
  const [, , d] = run.days;
  has(d.digest, /## Ben asked to be reminded of these now[\s\S]*Pick a night for dinner with Ari \[action id ari-dinner\]/);
  has(row(d.page, 'step:other:ari-dinner'), /data-until="2027-03-18"/);
  assert.deepStrictEqual(ownOf(d.page).list.map(t => [t.id, Boolean(t.doneAt)]), [['own-b2', false], ['own-a1', true]]);
  assert.deepStrictEqual(d.state.openTasks.filter(t => t.origin === 'own' && t.status !== 'completed').map(t => t.id), ['own-b2']);
});
await check('earlier stories are on the page for the search, without the ones it shows', () => {
  has(run.days[0].page, /<article class="old" hidden><h4>Greenhouse plastic order<\/h4>/);
  hasNot(run.page, /<article class="old" hidden><h4>Greenhouse plastic order<\/h4>/);
});
await check('the week shows a task of his own on the day it is due', () => has(run.days[0].page, /Due: Order compost/));

// ── a project started between two versions of one day ─────────────────────────
const noon = give => rehearse({ ticks: { projects: { 'mine-a': [{ ...mine, on: E }, E] }, own: { 'own-a1': [{ ...compost, on: E }, E] } }, update: ref => ({ ...updateBrief(ref), ...give(ref) }) });
await check('an update looks for it in everything, not only in what is new', () => {
  assert.throws(() => noon(() => ({})), /has just started the project "mine-a"/);
  const d = noon(ref => ({ projects: [{ id: 'mine-a', parts: [ref('How many tables')], stands: 'Wes asked how many tables you need.', sources: [ref('How many tables')] }] }));
  has(d.updateDigest, /mine-a — Plant sale \(STARTED by Ben\)[\s\S]*LOOK FOR IT NOW[^\n]*threads\.md for this/);
  has(d.updateDigest, /## Tasks Ben added himself[\s\S]*Order compost/);
  has(d.updated, /data-project-page="mine-a"[\s\S]*Wes asked how many tables you need\./);
  assert.deepStrictEqual(ownOf(d.updated).list.map(t => t.id), ['own-a1']);
  has(d.quietLog, /NOTHING NEW/, 'once looked into, it is no news');
});

console.log(`\n${passed} checks passed.`);
