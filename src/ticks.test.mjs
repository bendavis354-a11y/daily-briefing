/**
 * Ticks on every device, and in the next briefing: the browser part against a made-up
 * GitHub, then what a run does with what it finds there.
 * Run: node src/ticks.test.mjs
 */
import assert from 'node:assert';
import fs from 'node:fs';
import { GOOD_KEY, NARROW_KEY, OTHER_KEY, REPO, madeUpGitHub } from '../examples/rehearsal/github.mjs';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { updateBrief } from '../examples/rehearsal/day.mjs';
import { TICKS, applyTicks, loadTicks, openTicks, readTicks, tickedThreads } from './ticks.mjs';
import { buildActions } from './page-facts.mjs';

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const makeTickSync = new Function(`${fs.readFileSync(new URL('./page/sync.js', import.meta.url), 'utf8')}; return makeTickSync;`)();
const DONE = 'briefing.tasks.done.v1';

let clock = Date.parse('2027-03-15T22:00:00Z');
const iso = at => new Date(at).toISOString();
/** One browser, with its own storage. */
function device(hub, { password = 'made-up', ahead = 0 } = {}) {
  const kept = new Map(), said = [];
  const d = {
    said, redrawn: 0,
    read: name => JSON.parse(kept.get(name) || '{}'), write: (name, v) => kept.set(name, JSON.stringify(v)),
    tick(id) { clock += 1000; d.write(DONE, { ...d.read(DONE), [id]: iso(clock) }); d.sync.touched(); },
    untick(id) { clock += 1000; const m = d.read(DONE); delete m[id]; d.write(DONE, m); d.sync.touched(); },
    ticked: () => Object.keys(d.read(DONE)).sort()
  };
  d.sync = makeTickSync({
    repo: REPO, title: TICKS.title, fetch: hub.fetch, crypto: globalThis.crypto, now: () => clock + ahead, password: () => password,
    storage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, changed: () => { d.redrawn++; }, tell: s => said.push(s)
  });
  return d;
}

const hub = madeUpGitHub(), laptop = device(hub), phone = device(hub);
await check('until it is set up, nothing is sent and ticks work as before', async () => {
  laptop.tick('old');
  await laptop.sync.sync();
  assert.deepStrictEqual([laptop.said.at(-1), hub.writes, laptop.ticked()], ['off', 0, ['old']]);
});
await check('a wrong key is turned away with a reason he can act on', async () => {
  assert.match(await laptop.sync.setUp('hello'), /starts with github_pat_/);
  assert.match(await laptop.sync.setUp(`ghp_${'x'.repeat(36)}`), /different kind of key/);
  assert.match(await laptop.sync.setUp(`github_pat_${'z'.repeat(30)}`), /does not know that key/);
  assert.match(await laptop.sync.setUp(NARROW_KEY), /pick briefing/);
  hub.online = false;
  assert.match(await laptop.sync.setUp(GOOD_KEY), /could not be reached/);
  hub.online = true;
  assert.strictEqual(hub.issues.length, 0);
});
await check('one paste on one device sets up the others, and old ticks come along', async () => {
  assert.strictEqual(await laptop.sync.setUp(`  ${GOOD_KEY}\n`), '');
  assert.strictEqual(laptop.said.at(-1), 'on');
  assert.ok(hub.issues[0].locked);
  await phone.sync.sync();
  assert.deepStrictEqual([phone.said.at(-1), phone.ticked(), phone.redrawn], ['on', ['old'], 1]);
  phone.tick('step:fund:rule');
  await phone.sync.sync();
  await laptop.sync.sync();
  assert.deepStrictEqual(laptop.ticked(), ['old', 'step:fund:rule']);
});
await check('neither the ticks nor the key can be read off the page', () => {
  assert.ok(!/step:fund|github_pat/.test(JSON.stringify(hub.issues)));
  assert.throws(() => openTicks(hub.issues[0].body, 'wrong password'));
  assert.ok(!JSON.stringify(openTicks(hub.issues[0].body, 'made-up')).includes('github_pat'), 'a run is not handed the key');
});
await check('taking a tick back reaches the other device, and is not undone by it', async () => {
  laptop.untick('old');
  await laptop.sync.sync();
  await phone.sync.sync();
  await laptop.sync.sync();
  assert.deepStrictEqual([laptop.ticked(), phone.ticked()], [['step:fund:rule'], ['step:fund:rule']]);
});
await check('both devices without a connection: both keep their ticks, and the later word counts', async () => {
  hub.online = false;
  laptop.tick('a'); laptop.tick('both'); phone.tick('b'); phone.tick('both'); phone.untick('both');
  await Promise.all([laptop.sync.sync(), phone.sync.sync()]);
  assert.strictEqual(laptop.said.at(-1), 'failed');
  hub.online = true;
  for (const d of [laptop, phone, laptop]) await d.sync.sync();
  assert.deepStrictEqual([laptop.ticked(), phone.ticked()], [['a', 'b', 'step:fund:rule'], ['a', 'b', 'step:fund:rule']]);
});
await check('two devices writing at the same moment lose nothing', async () => {
  laptop.tick('c'); phone.tick('d');
  await Promise.all([laptop.sync.sync(), phone.sync.sync()]);
  for (const d of [laptop, phone, laptop]) await d.sync.sync();
  assert.deepStrictEqual(laptop.ticked(), phone.ticked());
  assert.ok(['c', 'd'].every(id => laptop.ticked().includes(id)));
});
await check('a device whose clock runs ahead does not have the last word', async () => {
  const early = device(hub, { ahead: 300000 });
  await early.sync.sync();
  early.untick('c');
  await early.sync.sync(); await phone.sync.sync();
  assert.ok(!phone.ticked().includes('c'));
  phone.tick('c');
  for (const d of [phone, early, laptop]) await d.sync.sync();
  assert.ok([phone, early, laptop].every(d => d.ticked().includes('c')));
});
await check('with nothing new, nothing is written', async () => {
  const before = hub.writes;
  for (const d of [laptop, phone, laptop, phone]) await d.sync.sync();
  assert.strictEqual(hub.writes, before);
});
await check('a key that has run out is said so, and a new one pasted anywhere mends all', async () => {
  hub.known.delete(GOOD_KEY); hub.keys = new Set([OTHER_KEY]);
  laptop.tick('e'); phone.tick('f');
  await laptop.sync.sync(); await phone.sync.sync();
  assert.deepStrictEqual([laptop.said.at(-1), phone.said.at(-1)], ['expired', 'expired']);
  assert.strictEqual(await phone.sync.setUp(OTHER_KEY), '');
  await laptop.sync.sync(); await phone.sync.sync();
  assert.deepStrictEqual([laptop.said.at(-1), phone.said.at(-1)], ['on', 'on']);
  assert.ok(['e', 'f'].every(id => laptop.ticked().includes(id) && phone.ticked().includes(id)));
});
await check('an issue somebody else opened under the same name is ignored', async () => {
  const other = madeUpGitHub();
  other.issues.push({ number: 1, state: 'open', title: TICKS.title, user: { login: 'stranger' }, body: hub.issues[0].body });
  const fresh = device(other);
  await fresh.sync.sync();
  assert.deepStrictEqual([fresh.said.at(-1), fresh.ticked()], ['off', []]);
});
await check('after a change of password he is asked to set it up again', async () => {
  const later = device(hub, { password: 'a new one' });
  await later.sync.sync();
  assert.strictEqual(later.said.at(-1), 'off');
});
await check('hundreds of ticks still fit, and the oldest give way first', async () => {
  const big = madeUpGitHub(), d = device(big);
  const id = () => Array.from(crypto.getRandomValues(new Uint8Array(60)), x => String.fromCharCode(97 + x % 26)).join('');
  d.write(DONE, Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`todo-<${id()}@mail.example>`, iso(clock - i * 60000)])));
  const newest = Object.keys(d.read(DONE))[0];
  assert.strictEqual(await d.sync.setUp(GOOD_KEY), '');
  const stored = openTicks(big.issues[0].body, 'made-up').done;
  assert.ok(Object.keys(stored).length > 300 && stored[newest], `${Object.keys(stored).length} kept`);
  const writes = big.writes;
  await d.sync.sync();
  assert.deepStrictEqual([big.writes, d.ticked().length], [writes, 1500], 'what stayed behind is not sent over and over');
  const same = device(madeUpGitHub());
  same.write(DONE, Object.fromEntries(Array.from({ length: 1500 }, () => [id(), iso(clock)])));
  assert.strictEqual(await same.sync.setUp(GOOD_KEY), '', 'even when all were made at one moment');
});

// ── what a run makes of it ───────────────────────────────────────────────────
const entry = (value, at) => [value, Date.parse(at)];
await check('a tick closes, a tick made for him is not his word, and his Undo keeps an action open', () => {
  const T = '2027-03-15T23:00:00.000Z', at = Date.parse(T);
  const ticks = readTicks({
    done: { mine: entry(T, T), byItself: entry(T, T), gone: entry(null, T), early: entry(T, T), 'todo-1': entry(T, T) },
    auto: { byItself: entry({ how: 'You answered', at: T }, T) },
    undone: { wrong: entry({ how: 'You answered', at: T }, T), 'todo-2': entry({ how: 'You answered', at: T }, T) }
  });
  const actions = [{ id: 'mine', asked: at - 5 }, { id: 'byItself' }, { id: 'gone' }, { id: 'early', asked: at + 5 }, { id: 'wrong', done: { sure: true, how: 'You answered', at } }];
  const tasks = [{ id: 'todo-1', askedAt: iso(at - 5), status: 'open' }, { id: 'todo-2', status: 'completed', completedBy: 'reply', completedAt: T }, { id: 'todo-3', status: 'completed', completedBy: 'ben', completedAt: T }];
  applyTicks(ticks, { actions, tasks });
  assert.deepStrictEqual(actions.map(a => [a.id, a.done?.byHand || false, a.notDone || false]), [['mine', true, false], ['byItself', false, false], ['gone', false, false], ['early', false, false], ['wrong', false, true]]);
  assert.deepStrictEqual(tasks.map(t => [t.status, t.completedBy]), [['completed', 'ben'], ['open', undefined], ['open', undefined]], 'the last one: he took his tick back');
});
await check('a thread he ticked counts as dealt with until someone writes there again', () => {
  const ticks = readTicks({ done: { 'todo-<old@x>': entry(iso(1000), iso(1000)), 'todo-imsg-+1': entry(iso(1000), iso(1000)) } });
  const convo = at => [{ conversationKey: '<new@x>', aliases: ['<old@x>'], messages: [{ internalDate: at }] }];
  const chat = at => [{ key: 'imsg:+1', messages: [{ date: iso(at) }] }];
  assert.deepStrictEqual([...tickedThreads(ticks, convo(900), chat(900)).keys()], ['<new@x>', 'imsg:+1']);
  assert.strictEqual(tickedThreads(ticks, convo(1100), chat(1100)).size, 0);
});
await check('if they cannot be read, the last ones known are used', () => {
  const last = { done: { x: entry(iso(1), iso(1)) } };
  assert.deepStrictEqual(loadTicks(last, () => []), { status: 'off', log: {} });
  const failed = loadTicks(last, () => { throw new Error('no answer'); });
  assert.deepStrictEqual([failed.status, failed.log, failed.error], ['failed', last, 'no answer']);
});

const LATER = '2027-03-15T22:20:00.000Z';
const ticksFor = ids => ({ done: Object.fromEntries(ids.map(id => [id, entry(LATER, LATER)])) });
const mine = ['step:seed-fund:grant-rule', 'step:greenhouse-plastic:answer-lena', 'step:other:ari-dinner', 'todo-<notes-1@mail.example>'];
await check('the next briefing is told, closes the to-do and still lets him take the tick back', () => {
  const { nextDay } = rehearse({ later: true, ticks: ticksFor(mine) });
  assert.match(nextDay.digest, /BEN TICKED IT \(Mon, Mar 15, 6:20 PM\): Pick a night for dinner with Ari/);
  assert.match(nextDay.digest, /What Ben did on his task page[\s\S]*BEN TICKED IT \(Mon, Mar 15, 6:20 PM\): "Field notes for the spring issue" from Coral Dean/);
  assert.match(nextDay.digest, /key: <notes-1@mail\.example> \| status: waiting_on_ben \| BEN TICKED THIS AS DONE Mon, Mar 15, 6:20 PM/);
  const ari = nextDay.briefing.sections.todos.find(t => /Ari Stone/.test(t.text));
  assert.deepStrictEqual([ari.status, ari.completedBy], ['completed', 'ben'], 'the text behind the action is closed with it');
  const bare = buildActions({ ...nextDay.briefing, brief: { items: [] } });
  assert.ok(bare.ticked.some(r => /Field notes/.test(r.text)) && !bare.groups.some(g => g.rows.some(r => /Field notes|Ari Stone/.test(r.text))));
  assert.ok(bare.doneForYou.some(d => d.byHand && /Pick a night for dinner with Ari\. You ticked it, yesterday/.test(d.text)), JSON.stringify(bare.doneForYou));
});
await check('an update may not ask again for what he ticked, nor from a thread he ticked', () => {
  const ticks = ticksFor(mine), again = step => ref => ({ ...updateBrief(ref), drop: [], otherActions: [step(ref)] });
  assert.throws(() => rehearse({ ticks, update: again(ref => ({ id: 'ari-dinner', text: 'Pick a night', from: ref('Dinner Wednesday') })) }), /Ben ticked "ari-dinner" himself/);
  assert.throws(() => rehearse({ ticks, update: again(ref => ({ id: 'notes', text: 'Read the field notes', from: ref('look over the field notes') })) }), /rests on a message Ben ticked as done today 6:20 PM/);
  const day = rehearse({ ticks, update: updateBrief });
  assert.match(day.updateDigest, /step grant-rule: .*\(BEN TICKED IT\)/);
  assert.deepStrictEqual(day.updatedState.ticks, ticks, 'kept for a run that cannot reach them');
  assert.ok(!/You ticked it/.test(day.updated.match(/data-signs="[^"]*"/)[0]), 'the page does not call it ticked for him');
});

console.log(`\n${passed} checks passed.`);
