/**
 * What they tick, add and put off: the browser's part with several devices and one made-up
 * store, then what the next briefings do with what they find there.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { freshStart, workshop } from './practice.mjs';

let passed = 0;
const check = async (what, fn) => { await fn(); passed++; console.log(`  ok  ${what}`); };
const has = (text, re) => assert.ok(re.test(text), `not found: ${re}`), hasNot = (text, re) => assert.ok(!re.test(text), `should not be there: ${(text.match(re) || [])[0]}`);
const source = f => fs.readFileSync(new URL(`../template/src/page/${f}`, import.meta.url), 'utf8');
const { makeTickSync, makeShelf } = new Function(`${source('sync.js')}; return { makeTickSync, makeShelf };`)();
const makeFileBox = new Function(`${source('files.js')}; return makeFileBox;`)();
const NAME = { done: 'briefing.tasks.done.v1', own: 'briefing.tasks.own.v1', later: 'briefing.tasks.later.v1', projects: 'briefing.projects.v1', parts: 'briefing.projects.parts.v1' };
const HOUR = 3600000, DAY = 24 * HOUR, copy = x => JSON.parse(JSON.stringify(x));
const quiet = async () => { for (let i = 0; i < 25; i++) await new Promise(r => setImmediate(r)); };

// ── the browser's part ───────────────────────────────────────────────────────
let clock = Date.parse('2027-03-15T22:00:00Z');
const iso = at => new Date(at).toISOString();
/** The page's store. One that is `online: false` answers from memory and takes nothing. */
function madeUpStore(docs = {}) {
  const hub = { docs, writes: 0, online: true, refuse: '', all: [] };
  hub.open = () => {
    const seen = {}, mine = { heard: {} };
    const snap = (id, from = hub.docs) => ({ exists: id in from, data: () => Object.freeze(copy(from[id])), metadata: { fromCache: from !== hub.docs } });
    const now = id => { if (hub.online && id in hub.docs) seen[id] = copy(hub.docs[id]); return snap(id, hub.online ? hub.docs : seen); };
    mine.hear = () => Object.keys(mine.heard).forEach(id => mine.heard[id](now(id)));
    hub.all.push(mine);
    return { doc: id => ({
      get: async () => { await null; return now(id); },
      set: async d => {
        await null;
        if (!hub.online) throw Object.assign(new Error('offline'), { code: 'unavailable' });
        if (hub.refuse) throw Object.assign(new Error(hub.refuse), { code: hub.refuse });
        hub.docs[id] = copy(d); hub.writes++;
        hub.all.forEach(x => x.heard[id]?.(snap(id)));
      },
      onSnapshot: fn => { mine.heard[id] = fn; setImmediate(() => fn(now(id))); return () => { delete mine.heard[id]; }; }
    }) };
  };
  return hub;
}
/** One browser, with its own memory. */
function device(hub, { ahead = 0, start = {} } = {}) {
  const kept = new Map(Object.entries(start).map(([k, v]) => [k, JSON.stringify(v)])), said = [];
  const d = {
    said, drawn: 0, kept,
    read: k => JSON.parse(kept.get(NAME[k]) || '{}'), write: (k, v) => { kept.set(NAME[k], JSON.stringify(v)); d.sync.touched(); },
    tick(id) { clock += 1000; d.write('done', { ...d.read('done'), [id]: iso(clock) }); },
    untick(id) { clock += 1000; const m = d.read('done'); delete m[id]; d.write('done', m); },
    ticked: () => Object.keys(d.read('done')).sort(), settle: async () => { await d.sync.sync(); await quiet(); }
  };
  d.sync = makeTickSync({ db: hub && hub.open(), wait: 0, now: () => clock + ahead, changed: () => { d.drawn++; }, tell: s => said.push(s), storage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
  return d;
}
const settle = async (...all) => { for (let i = 0; i < 3; i++) for (const d of all) await d.settle(); };

await check('without a store nothing is lost, and the page says where it is kept', async () => {
  const d = device(null); await quiet(); d.tick('a'); await d.settle();
  assert.deepStrictEqual([d.said, d.ticked()], [['here'], ['a']]);
});
const hub = madeUpStore({ buckets: { list: [] } }), laptop = device(hub, { start: { [NAME.done]: { old: iso(clock - DAY) } } }), phone = device(hub);
await check('what was ticked before comes along, and a tick on one device is on the other', async () => {
  await quiet(); await settle(laptop, phone);
  assert.deepStrictEqual([laptop.said.at(-1), phone.said.at(-1), phone.ticked()], ['on', 'on', ['old']]);
  phone.tick('step:fence:answer'); await settle(phone);
  assert.deepStrictEqual([laptop.ticked(), laptop.drawn], [['old', 'step:fence:answer'], 1]);
  assert.deepStrictEqual(Object.keys(hub.docs), ['buckets', 'choices/log-done'], 'only what there is, beside the buckets');
});
await check('taking a tick back reaches the other device, and is not undone by it', async () => {
  laptop.untick('old'); await settle(laptop, phone);
  assert.deepStrictEqual([laptop.ticked(), phone.ticked()], [['step:fence:answer'], ['step:fence:answer']]);
});
await check('without a connection both keep their ticks, nothing old is written, and the later word counts', async () => {
  hub.online = false;
  laptop.tick('a'); laptop.tick('both'); phone.tick('b'); phone.tick('both'); phone.untick('both');
  await settle(laptop, phone);
  assert.deepStrictEqual([laptop.said.at(-1), laptop.ticked()], ['failed', ['a', 'both', 'step:fence:answer']]);
  hub.online = true; await settle(laptop, phone);
  assert.deepStrictEqual([laptop.ticked(), phone.ticked(), laptop.said.at(-1)], [['a', 'b', 'step:fence:answer'], ['a', 'b', 'step:fence:answer'], 'on']);
});
await check('two devices saving at the same moment lose nothing', async () => {
  laptop.tick('c'); phone.tick('d'); await Promise.all([laptop.sync.sync(), phone.sync.sync()]); await settle(laptop, phone);
  assert.deepStrictEqual([laptop.ticked(), phone.ticked()], [['a', 'b', 'c', 'd', 'step:fence:answer'], ['a', 'b', 'c', 'd', 'step:fence:answer']]);
});
await check('a device whose clock runs ahead does not have the last word', async () => {
  const early = device(hub, { ahead: 300000 }); await quiet(); early.untick('c'); await settle(early, phone);
  assert.ok(!phone.ticked().includes('c'));
  phone.tick('c'); await settle(phone, early, laptop);
  assert.ok([phone, early, laptop].every(d => d.ticked().includes('c')));
});
await check('with nothing new, nothing is written', async () => {
  const before = hub.writes; await settle(laptop, phone);
  for (const x of hub.all) x.hear(); await quiet(); await settle(laptop, phone);
  assert.strictEqual(hub.writes, before);
});
await check('hundreds of ticks fit, and the oldest give way first', async () => {
  const big = madeUpStore(), many = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`todo-<${String(i).padStart(60, 'x')}@mail.example>`, iso(clock - i * 60000)])), d = device(big, { start: { [NAME.done]: many } });
  await quiet(); await d.settle();
  const doc = big.docs['choices/log-done'], ids = doc.list.map(e => e.id);
  assert.ok(ids.length > 300 && ids.length < 1500 && JSON.stringify(doc).length < 110000 && ids.includes(Object.keys(many)[0]) && doc.from > 0, `${ids.length} kept`);
  const writes = big.writes; await d.settle(); await d.settle();
  assert.deepStrictEqual([big.writes, d.ticked().length], [writes, 1500], 'what stayed behind is not sent over and over');
});
await check('a full store is said to be full, and works again later', async () => {
  hub.refuse = 'quota_exceeded'; laptop.tick('e'); await laptop.settle(); assert.strictEqual(laptop.said.at(-1), 'full');
  hub.refuse = ''; await laptop.settle(); assert.strictEqual(laptop.said.at(-1), 'on'); assert.ok(phone.ticked().includes('e'));
});
await check('own tasks and projects come along however old they are, and what is put off stays until well after its day', async () => {
  const old = clock - 60 * DAY, s = madeUpStore(), a = device(s, { start: { [NAME.own]: { 'own-a1': { text: 'Order compost', on: old }, 'own-b2': { gone: true, on: old } }, [NAME.projects]: { 'mine-a': { state: 'kept', name: 'Plant sale', on: old } }, [NAME.done]: { x: iso(old) }, [NAME.later]: { y: { until: '2027-09-01', on: clock } } } });
  await quiet(); await a.settle(); const b = device(s); await quiet();
  assert.deepStrictEqual([Object.keys(b.read('own')), Object.keys(b.read('projects')), b.ticked(), Object.keys(b.read('later'))], [['own-a1'], ['mine-a'], [], ['y']]);
  clock += 150 * DAY; a.sync.touched(); assert.ok(JSON.parse(a.kept.get('briefing.sync.log.v1')).later.y);
  clock += 100 * DAY; a.sync.touched(); assert.ok(!JSON.parse(a.kept.get('briefing.sync.log.v1')).later.y);
});
await check('nonsense in the store is passed over', async () => {
  const s = madeUpStore({ 'choices/log-done': { list: [null, { id: 5 }, { id: 'z', at: 'soon' }, { id: 'ok', at: clock, value: iso(clock) }] }, 'choices/log-own': { list: 'none' } }), d = device(s);
  await quiet(); await d.settle(); assert.deepStrictEqual([d.ticked(), d.said.at(-1)], [['ok'], 'on']);
});
await check('a browser that keeps nothing still works while the page is open', () => {
  const shelf = makeShelf(() => { throw new Error('not allowed'); });
  shelf.setItem('a', '1'); assert.deepStrictEqual([shelf.getItem('a'), shelf.getItem('b')], ['1', null]);
});
await check('photos, PDFs and text are taken, and anything else says where it can go', async () => {
  const sent = [], box = makeFileBox(Promise.resolve({ upload: async (f, o) => { if (f.name === 'full.pdf') throw Object.assign(new Error('x'), { code: 'quota_or_state' }); sent.push([f.name, o.type]); return { id: 'a'.repeat(32) }; }, delete: async id => { if (id === 'no') throw new Error('later'); } }));
  assert.deepStrictEqual(await box.take(new File(['%PDF'], 'Quote.PDF', { type: '' })), { id: 'a'.repeat(32), name: 'Quote.PDF', type: 'application/pdf', size: 4 });
  has((await box.take(new File(['x'], 'plan.docx'))).problem, /not a photo, a PDF or plain text.*Google Drive/);
  has((await box.take(new File(['x'], 'full.pdf'))).problem, /no room left/);
  assert.deepStrictEqual([sent, await box.drop('yes'), await box.drop('no')], [[['Quote.PDF', 'application/pdf']], true, false]);
});

// ── the briefings after it ───────────────────────────────────────────────────
const maria = { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago', sources: ['mail', 'calendar', 'drive', 'texts'] }, me = maria.email, now = Date.now();
const mail = (id, thread, from, to, subject, body, at) => ({ id, threadId: thread, sender: from, toRecipients: [to], subject, snippet: body.slice(0, 90), plaintextBody: body, date: iso(at), labelIds: from.includes(me) ? ['SENT'] : ['INBOX'] });
const threads = [
  { id: 't1', messages: [mail('m1', 't1', 'Joan Reyes <joan@farm.example>', me, 'Fence quote', 'Hi Maria,\n\nThe fence comes to $1,250. Can you tell me by Friday if we should order it?\n\nJoan', now - 20 * HOUR)] },
  { id: 't2', messages: [mail('m2', 't2', 'Wes Cole <wes@tables.example>', me, 'Tables for the sale', 'How many tables do you need for the plant sale?', now - 30 * HOUR)] }];
const calendar = { summary: me, events: [{ summary: 'Planting day', status: 'confirmed', start: { dateTime: iso(now + 26 * HOUR) }, end: { dateTime: iso(now + 28 * HOUR) } }] };
const shop = workshop(maria), { node, received, read, page } = shop;
/** One run, from the mail to the memory. `write` gets a way to name what a message says. */
const run = (choices, write, ...how) => {
  received([{ threads }, calendar], choices);
  if (!choices) fs.rmSync(path.join(shop.tmp, 'connector-choices'), { recursive: true }); // a new session has nothing from the last one
  node('save-connector-results', '--fresh');
  const out = { log: node('run-full-briefing', ...how) };
  out.digest = read(how.includes('--update') ? 'update.md' : 'threads.md');
  const refs = Object.values(JSON.parse(read('refs.json')).refs), named = words => refs.find(r => `${r.title || ''} ${r.text || ''}`.includes(words)).ref;
  const file = path.join(shop.tmp, 'brief.json'), key = id => JSON.parse(read('thread-links.json')).find(l => l.threadIds.includes(id)).names[0];
  out.refused = [];
  for (const brief of write(named, key)) {
    fs.writeFileSync(file, JSON.stringify(brief));
    try { node('merge-narrative', file); out.refused.push(''); } catch (err) { out.refused.push(String(err.stderr)); }
  }
  assert.strictEqual(out.refused.at(-1), '', 'the last version of the brief is a good one');
  shop.run('npm', ['run', '--silent', 'build']); out.page = page();
  node('run-state-update'); node('save-memory');
  return out;
};
const fence = (named, key, more = {}) => ({ id: 'fence', title: 'Fence quote', account: me, status: 'action_required', synopsis: 'Joan needs a yes or no on the fence.', action: 'Tell Joan yes or no', development: 'Joan quoted $1,250.', conversationKeys: [key('t1')], sources: { development: [named('The fence comes')] }, steps: [{ id: 'answer-joan', text: 'Tell Joan yes or no', from: named('The fence comes'), byReply: true, reply: { to: named('The fence comes'), text: 'Hi Joan, [yes, please order it / not this year]. Maria' } }], ...more });
try {
  await check('a first briefing works before anything was ticked, and suggests words only to copy', () => {
    const r = run({}, (named, key) => [{ bottomLine: 'Joan needs an answer.', items: [fence(named, key)], otherDevelopments: [] }]);
    has(r.log, /^Ticks: /m); has(r.page, /data-task-id="[^"]*answer-joan/); has(r.page, /Copy it/); hasNot(r.page.replace(/<script[\s\S]*?<\/script>/g, ''), /mailto:|&su=|compose/i);
  });
  const step = decodeURIComponent(page().match(/data-task-id="([^"]*answer-joan)"/)[1]), later = Date.now() + 1000;
  const log = list => ({ from: 0, list });
  const own = { text: 'Order <b>compost</b>', due: '2099-03-19', project: '', note: 'Ask Wes', files: [{ id: 'b'.repeat(32), name: 'heap.jpg', type: 'image/jpeg', size: 9 }], made: later, on: later };
  const docs = {
    buckets: { list: [{ id: 'garden', name: 'Garden', about: 'Fences' }] },
    'log-done': log([{ id: step, at: later, value: iso(later) }]),
    'log-own': log([{ id: 'own-a1', at: later, value: own }]),
    'log-projects': log([{ id: 'mine-sale', at: later, value: { state: 'kept', name: 'Plant sale', about: 'the May sale, with Wes', on: later } }])
  };
  await check('an update sees what was ticked by hand, and may not ask for it again', () => {
    freshStart(shop);
    const again = (named, key) => ({ bottomLine: 'Joan has her answer.', items: [fence(named, key)], projects: [{ id: 'mine-sale' }] });
    const good = (named, key) => ({ bottomLine: 'Joan has her answer.', items: [fence(named, key, { status: 'awaiting_reply', development: 'You settled it with Joan.', steps: [], action: '' })], projects: [{ id: 'mine-sale', parts: [named('How many tables')], stands: 'Wes asks how many tables you need.', sources: [named('How many tables')] }] });
    const r = run(docs, (named, key) => [again(named, key), { ...good(named, key), projects: [] }, good(named, key)], '--update');
    has(r.log, /Ticks: \d+ known, 1 on actions/);
    has(r.digest, /MARIA TICKED IT/); has(r.digest, /Tasks Maria added himself[\s\S]*Order <b>compost<\/b>[\s\S]*Ask Wes[\s\S]*heap\.jpg/); has(r.digest, /Plant sale \(STARTED by Maria\)/);
    has(r.refused[0], /Maria ticked "answer-joan" himself/); has(r.refused[1], /has just started the project "mine-sale"/);
    has(r.page, /Wes asks how many tables you need/); hasNot(r.page, /<b>compost/);
    hasNot(r.page.match(/data-signs="[^"]*"/)[0], /You ticked it/);
    assert.deepStrictEqual(JSON.parse(r.page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]).choices.buckets.list.map(b => b.name), ['Garden'], 'the ticks are not taken for buckets');
  });
  await check('if the page could not be asked, the last ticks known still count', () => {
    freshStart(shop);
    const r = run(null, (named, key) => [{ bottomLine: 'Quiet.', items: [fence(named, key, { status: 'awaiting_reply', steps: [], action: '' })], otherDevelopments: [], projects: [{ id: 'mine-sale' }] }], '--full');
    has(r.log, /Ticks: 1 known/); has(r.digest, /Order <b>compost/); has(r.digest, /Plant sale/);
  });
  await check('a task taken away stays away, and its photo is given up two days later', async () => {
    freshStart(shop);
    const gone = { ...docs, 'log-own': log([{ id: 'own-a1', at: later + 5000, value: { gone: true, on: later + 5000 } }]) };
    const r = run(gone, (named, key) => [{ bottomLine: 'Quiet.', items: [fence(named, key, { status: 'awaiting_reply', steps: [], action: '' })], otherDevelopments: [], projects: [{ id: 'mine-sale' }] }], '--full');
    hasNot(r.digest, /compost/); hasNot(r.page, /b{32}/);
    const { oldFiles } = await import(pathToFileURL(path.join(shop.work, 'src/own.mjs')));
    const state = JSON.parse(read('next-state.json')), left = Object.values(state).flat().filter(x => x?.id === 'own-a1' && x.files);
    assert.deepStrictEqual([oldFiles(left, [], [], new Date()), oldFiles(left, [], [], new Date(Date.now() + 3 * DAY))], [[], ['b'.repeat(32)]]);
  });
} finally { shop.close(); }
console.log(`\n${passed} checks passed.`);
