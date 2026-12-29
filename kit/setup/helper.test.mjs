/**
 * The helper for further Google accounts (template/src/helper/script.js), run as Google would run it,
 * with stand-ins for Gmail, for Google's own services and for GitHub. What it sends must open with the
 * briefing's own code. What this cannot show: Google's real screens, and how fast it is there.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { copyFor } from './new-person.mjs';

const HOUR = 3600000, DAY = 24 * HOUR, REPO = 'maria/daily-briefing', FARM = 'maria@farm.example', KEY = `github_pat_${'a1'.repeat(30)}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-helper-')), copy = path.join(dir, 'copy');
copyFor(copy, { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago', sources: ['mail', 'calendar', 'drive'], accounts: [{ email: FARM, through: 'helper', reads: ['mail', 'calendar', 'drive'] }] });
fs.symlinkSync(path.resolve(import.meta.dirname, '../node_modules'), path.join(copy, 'node_modules'));
const from = f => import(pathToFileURL(path.join(copy, 'src', f)).href);
const { helperText } = await from('helper/text.mjs'), { decryptState } = await from('state-store.mjs'), { branchOf, loadBoxes, mailIn } = await from('mailboxes.mjs');
const { loadConnectorMessages } = await from('gmail-api.mjs'), { dedupeMessages, groupConversations, reconcileThreadStatus } = await from('continuity.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const bytes = b => Array.from(b, x => (x > 127 ? x - 256 : x)), buffer = a => Buffer.from(a.map(x => x & 255));
/** A mail as Google hands it out. */
const mail = (id, thread, sender, to, subject, body, at, headers = {}, more = {}) => ({ id, thread, at, getId: () => id, getFrom: () => sender, getTo: () => to, getCc: () => '', getReplyTo: () => '', getSubject: () => subject, getDate: () => new Date(at), getPlainBody: () => body, getHeader: n => headers[n] || '', isDraft: () => Boolean(more.draft), isInTrash: () => false, getAttachments: () => [{ getName: () => 'quote.pdf' }] });

/** Google and GitHub for one account. `person` is what person.json holds there. */
function world({ mails, person, account = FARM, key = KEY, reads = ['mail', 'calendar', 'drive'] }) {
  const git = { blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map() }, calls = [], logs = [], triggers = [], read = new Set();
  const threads = () => [...new Set(mails.map(m => m.thread))].map(id => { const list = mails.filter(m => m.thread === id).sort((a, b) => a.at - b.at); return { getId: () => id, getLastMessageDate: () => new Date(list.at(-1).at), getMessageCount: () => list.length, getMessages: () => { read.add(id); return list; }, list }; });
  const search = (q, start, max) => threads().filter(t => (/category:promotions/.test(q) && !/-category/.test(q) ? t.getId() === 'offer' : /^category:/.test(q) ? false : /in:sent/.test(q) ? t.list.some(m => m.getFrom().includes(account)) : t.list.at(-1).at > Date.now() - Number(q.match(/newer_than:(\d+)d/)[1]) * DAY)).slice(start, start + max);
  const blob = data => ({ getBytes: () => bytes(data), getDataAsString: () => Buffer.from(data).toString('utf8') });
  const answer = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const sha = () => crypto.randomBytes(20).toString('hex');
  const context = {
    console: { log: x => logs.push(String(x)) }, Session: { getEffectiveUser: () => ({ getEmail: () => account }), getScriptTimeZone: () => 'America/Chicago' },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: name => { const t = { getHandlerFunction: () => name }, b = { timeBased: () => b, everyHours: n => { t.every = n; return b; }, after: () => b, create: () => triggers.push(t) }; return b; } },
    GmailApp: { search, getAliases: () => ['orders@farm.example'] },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: () => [{ isAllDayEvent: () => false, getTitle: () => 'Market', getStartTime: () => new Date(Date.now() + DAY), getEndTime: () => new Date(Date.now() + DAY + HOUR), getLocation: () => 'Square', getDescription: () => '', getMyStatus: () => 'INVITED', getGuestList: () => [{ getEmail: () => 'joan@seed.example', getName: () => 'Joan' }] }] }) },
    DriveApp: { searchFiles: () => { let n = 1; return { hasNext: () => n-- > 0, next: () => ({ getId: () => 'd9', getName: () => 'Prices', getMimeType: () => 'application/vnd.google-apps.spreadsheet', getLastUpdated: () => new Date(), getUrl: () => 'https://docs.google.com/spreadsheets/d/d9/edit' }) }; } },
    Utilities: {
      sleep() {}, getUuid: () => crypto.randomUUID(), formatDate: d => d.toISOString().slice(0, 10), base64Encode: a => buffer(a).toString('base64'), base64Decode: s => bytes(Buffer.from(s, 'base64')),
      newBlob: data => blob(typeof data === 'string' ? Buffer.from(data) : buffer(data)), gzip: b => blob(zlib.gzipSync(buffer(b.getBytes()))), ungzip: b => blob(zlib.gunzipSync(buffer(b.getBytes())))
    },
    UrlFetchApp: { fetch: (url, o) => {
      const at = url.replace(`https://api.github.com/repos/${REPO}`, ''), body = o.payload && JSON.parse(o.payload);
      assert.ok(url.startsWith(`https://api.github.com/repos/${REPO}/`), 'it talks to this one folder only');
      calls.push(`${o.method} ${at}`);
      if (o.headers.Authorization !== `Bearer ${KEY}`) return answer(401, {});
      const id = sha(), ref = at.match(/^\/git\/(?:refs|ref|trees)\/(?:heads\/)?(account-\w+)$/)?.[1];
      if (at === '/contents/person.json') return answer(200, JSON.stringify(person()));
      if (at === '/git/blobs') { git.blobs.set(id, body.content); return answer(201, { sha: id }); }
      if (at.startsWith('/git/blobs/')) return answer(200, { content: git.blobs.get(at.slice(11)).replace(/(.{60})/g, '$1\n') });
      if (at === '/git/trees') { git.trees.set(id, body.tree); return answer(201, { sha: id }); }
      if (at === '/git/commits') { assert.deepEqual(body.parents, []); git.commits.set(id, body); return answer(201, { sha: id }); }
      if (at === '/git/refs') { git.refs.set(body.ref.slice(11), body.sha); return answer(201, {}); }
      if (!git.refs.has(ref)) return answer(o.method === 'delete' ? 422 : 404, {});
      if (o.method === 'delete') { git.refs.delete(ref); return answer(204, ''); }
      if (o.method === 'patch') { assert.equal(body.force, true); git.refs.set(ref, body.sha); return answer(200, {}); }
      return answer(200, at.startsWith('/git/trees/') ? { tree: git.trees.get(git.commits.get(git.refs.get(ref)).tree) } : {});
    } }
  };
  vm.createContext(context);
  vm.runInContext(helperText({ email: FARM, reads }, REPO).replace('PASTE THE KEY HERE', key), context);
  const sent = () => { const at = git.refs.get(branchOf(FARM)); return at && Buffer.from(git.blobs.get(git.trees.get(git.commits.get(at).tree)[0].sha), 'base64'); };
  return { context, git, calls, logs, triggers, read, sent, run: name => vm.runInContext(`${name}()`, context) };
}

const now = Date.now(), person = JSON.parse(fs.readFileSync(path.join(copy, 'person.json'), 'utf8'));
const box = () => [
  mail('1', 't1', 'Joan Reyes <joan@seed.example>', FARM, 'Gate hinges', 'Which gate hinges do you want? 🌻', now - 5 * DAY, { 'Message-ID': '<ask@seed.example>' }),
  mail('2', 't1', `Maria <${FARM}>`, 'joan@seed.example', 'Re: Gate hinges', 'The long ones, please.', now - 4 * HOUR, { 'Message-ID': '<yes@farm.example>', 'In-Reply-To': '<ask@seed.example>', References: '<ask@seed.example>' }),
  mail('3', 't2', 'Tomas <tomas@seed.example>', FARM, 'Clover', 'Do you still want the clover?', now - 9 * HOUR, { 'Message-ID': '<clover@seed.example>' }),
  mail('4', 't3', 'Orders <orders@farm.example>', 'tomas@seed.example', 'Prices', 'Here they are.', now - 8 * HOUR),
  mail('5', 't3', `Maria <${FARM}>`, 'tomas@seed.example', 'Prices', 'Not finished', now - 2 * HOUR, {}, { draft: true }),
  mail('6', 'offer', 'Seed & Soil <news@soil.example>', FARM, 'Half price', 'Only today', now - 7 * HOUR)
];

test('what it sends opens with the briefing’s own key, and holds the answers too', () => {
  const w = world({ mails: box(), person: () => person }), began = Date.now();
  w.run('start');
  assert.ok(Date.now() - began < 20000, 'the scrambling is not too slow');
  assert.match(w.logs.at(-1), /^DONE\. 5 messages/);
  assert.deepEqual(w.triggers.map(t => [t.getHandlerFunction(), t.every]), [['send', 1]]);
  const raw = w.sent();
  assert.equal(raw.subarray(0, 4).toString(), 'BAS1');
  const data = decryptState(raw, person.memoryKey);
  assert.equal(data.email, FARM); assert.equal(data.complete, true);
  const all = data.threads.flatMap(t => t.messages);
  assert.deepEqual(all.filter(m => m.labelIds.includes('SENT')).map(m => m.id).sort(), ['2', '4'], 'answers count, from another address of theirs as well');
  assert.ok(!all.some(m => m.body === 'Not finished'), 'a draft was not sent to anyone');
  assert.deepEqual(all.find(m => m.id === '6').labelIds, ['INBOX', 'CATEGORY_PROMOTIONS']);
  assert.match(all.find(m => m.id === '1').body, /🌻/);
  assert.equal(data.events[0].summary, 'Market'); assert.equal(data.files[0].title, 'Prices');
  assert.throws(() => decryptState(Buffer.concat([raw.subarray(0, -1), Buffer.from([raw.at(-1) ^ 1])]), person.memoryKey), 'a changed file does not open');
  assert.throws(() => decryptState(raw, 'another key'));
});

test('an answer from the other mailbox settles the question in the main one', () => {
  const w = world({ mails: box(), person: () => person });
  w.run('start');
  const boxes = [{ email: FARM, data: decryptState(w.sent(), person.memoryKey) }];
  // The same question also reached the main mailbox, where nobody answered it.
  const main = { sourceAccount: person.email, threads: [{ id: 'x1', messageCount: 1, messages: [{ id: 'm1', threadId: 'x1', sender: 'Joan Reyes <joan@seed.example>', toRecipients: [FARM, person.email], subject: 'Gate hinges', snippet: 'Which gate hinges do you want? 🌻', plaintextBody: 'Which gate hinges do you want? 🌻', date: new Date(now - 5 * DAY).toISOString(), labelIds: ['INBOX'] }] }] };
  const threads = reconcileThreadStatus(groupConversations(dedupeMessages(loadConnectorMessages('', person.email, [main, ...mailIn(boxes)])), [person.email, FARM]));
  const gate = threads.filter(c => /Gate hinges/.test(c.latestMessage.subject));
  assert.equal(gate.length, 1, 'one conversation, not two');
  assert.deepEqual([...gate[0].accountsSeen].sort(), [FARM, person.email]);
  assert.match(gate[0].benAnswer.body, /long ones/);
  assert.notEqual(gate[0].status, 'waiting_on_ben');
  assert.equal(threads.find(c => c.latestMessage.subject === 'Clover').status, 'waiting_on_ben');
});

test('an hour later it reads only what is new, and leaves one version behind', () => {
  const mails = box(), w = world({ mails, person: () => person });
  w.run('start'); w.read.clear();
  mails.push(mail('7', 't2', 'Tomas <tomas@seed.example>', FARM, 'Re: Clover', 'Last chance!', Date.now()));
  assert.equal(w.run('send'), 6);
  assert.deepEqual([...w.read], ['t2']);
  assert.equal(w.git.refs.size, 1);
  assert.equal(decryptState(w.sent(), person.memoryKey).threads.flatMap(t => t.messages).length, 6);
  assert.equal(w.triggers.length, 1);
});

test('it stops by itself when the account is no longer wanted', () => {
  let wanted = person;
  const w = world({ mails: box(), person: () => wanted });
  w.run('start');
  wanted = { ...person, accounts: [] };
  assert.equal(w.run('send'), false);
  assert.equal(w.triggers.length, 0); assert.equal(w.git.refs.size, 0);
});

test('mistakes are said in words', () => {
  const says = (more, words) => assert.throws(() => world({ mails: box(), person: () => person, ...more }).run('start'), words);
  says({ key: 'PASTE THE KEY HERE' }, /The key is still missing/);
  says({ key: `github_pat_${'b2'.repeat(30)}` }, /does not know this key/);
  says({ account: 'someone@else.example' }, /This is the account someone@else\.example/);
  says({ person: () => ({ ...person, accounts: [] }) }, /does not want to read/);
});

test('the text asks Google for no more than was chosen, and names no key', () => {
  const only = helperText({ email: FARM, reads: ['mail'] }, REPO), files = helperText({ email: FARM, reads: ['drive'] }, REPO), all = helperText({ email: FARM, reads: ['mail', 'calendar', 'drive'] }, REPO);
  assert.doesNotMatch(only, /CalendarApp|DriveApp|__\w+__|\/\/#/); assert.doesNotMatch(files, /GmailApp|the mail of/); assert.match(all, /CalendarApp[\s\S]*DriveApp/); assert.doesNotMatch(all, /__\w+__|\/\/#/);
  for (const t of [only, files, all]) { assert.ok(!t.includes(person.memoryKey)); assert.doesNotMatch(t, /sendEmail|createDraft|\.reply|forward\(|moveTo|markRead|addLabel|setTrashed|deleteEvent|MailApp/); new vm.Script(t); }
  assert.match(only, /^\/\/ The key[^\n]*\nvar KEY = 'PASTE THE KEY HERE';/); assert.match(only, /^function start\(\)/m); assert.equal(only.match(/^function (\w+)/m)[1], 'start', 'Run starts the first one');
});

test('what was sent is judged by its age, and never trusted blindly', () => {
  const at = path.join(dir, 'boxes'); fs.mkdirSync(at);
  process.env.BRIEFING_BOXES = at;
  const state = (exportedAt, email = FARM) => { fs.writeFileSync(path.join(at, `${branchOf(FARM)}.json`), JSON.stringify({ email, exportedAt, threads: [] })); return loadBoxes()[0]; };
  assert.equal(loadBoxes()[0].status, 'missing');
  assert.equal(state(new Date(now - HOUR).toISOString()).status, 'fresh');
  assert.equal(state(new Date(now - 9 * HOUR).toISOString()).status, 'late');
  assert.deepEqual([state(new Date(now - 90 * HOUR).toISOString())].map(b => [b.status, b.data]), [['old', null]]);
  assert.equal(state('soon').status, 'error');
  assert.equal(state(new Date().toISOString(), 'someone@else.example').status, 'error');
  delete process.env.BRIEFING_BOXES;
});
