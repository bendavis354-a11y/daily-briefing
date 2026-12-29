/** Sets the briefing up for two made-up people and checks what practice.mjs did with it, and the lock. */
import assert from 'node:assert';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { copyFor, maker } from './new-person.mjs';
import { contactsPage, startText } from './page.mjs';
import { essentials, practise } from './practice.mjs';

// Scripts are tried in a copy made for someone, since the template itself has blanks.
const sample = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'briefing-sample-')), 'copy');
copyFor(sample, { name: 'Maria', email: 'maria@gmail.com', timezone: 'America/Chicago', sources: ['mail', 'calendar'] });
const from = f => import(pathToFileURL(path.join(sample, 'src', f)));
const { applySorted, mailFinder, remember, sortMail } = await from('buckets.mjs'), { describe, scrub } = await from('trouble.mjs');
process.removeAllListeners('uncaughtExceptionMonitor'); // a failed check here is nobody's trouble
let passed = 0;
// Pages are large, so a failed check says which words it was about and not the whole page.
const has = (text, words) => assert.ok(words.test(text), `not found: ${words}`);
const hasNot = (text, words) => assert.ok(!words.test(text), `should not be there: ${(text.match(words) || [])[0]} … ${text.slice(Math.max(0, text.search(words) - 80), text.search(words) + 80)}`);
const ok = (what, fn) => { fn(); passed++; console.log(`  ok  ${what}`); };

const file = f => fileURLToPath(new URL(f, import.meta.url));
const settings = JSON.parse(fs.readFileSync(file('project.json'), 'utf8'));
const people = [
  { person: { name: 'Maria', otherNames: ['Mari'], email: 'maria@gmail.com', timezone: 'America/Chicago', pronouns: 'she/her' }, threePm: '2027-07-14T20:00:00.000Z' },
  { person: { name: 'José', email: 'jose@school.example', timezone: 'Asia/Kolkata', calendars: ['family@group.calendar.google.com'] }, threePm: '2027-07-14T09:30:00.000Z' }
];
for (const { person, threePm } of people) {
  const r = await practise(person, { keep: process.argv[2] && `${process.argv[2]}-${person.timezone.split('/')[1]}.html` });
  console.log(`${person.name}, ${person.timezone}`);
  essentials(r);
  ok('the first run is a full briefing and the next one an update', () => {
    has(r.firstKind, /RUN: full/);
    if (!/RUN: update/.test(r.secondKind)) has(r.secondKind, /afternoon|first run of the day/);
  });
  ok('mail and calendar are taken from a session started in the folder above', () => {
    const n = 1 + (person.calendars || []).length;
    has(r.saved, new RegExp(`Saved 1 mail and ${n} calendar`));
    if (n > 1) has(r.page, /School play/);
  });
  ok('a question that names them, or goes to them alone, waits on them', () => has(r.digest, new RegExp(`${person.name.toUpperCase()} \\(${person.email}\\)`)));
  ok('a claim that they have not answered is refused when they have', () => has(r.refused, new RegExp(`${person.name} has not answered`)));
  ok('the page is theirs, needs no password and reports nothing missing', () => {
    has(r.page, /Joan needs a yes or no on the fence/);
    has(r.page, /<title>Daily briefing<\/title>/);
    has(r.page, /Read for this briefing: 1 mailbox /);
    hasNot(r.page.replace(/<script[\s\S]*?<\/script>/g, ''), /Read for this briefing: [^<]*texts|sent (?:any|your) texts|email could not be read|Check for updates|Mac helper/);
    hasNot(r.page.replace(/base64,[A-Za-z0-9+/=]+/g, ''), /\{\{|undefined/);
  });
  ok('the memory is saved to its own branch and opens with their key alone', () => {
    has(r.memory, /saved to claude\/briefing/);
    assert.strictEqual(r.branch, 'health.json\nstate.enc');
    assert.ok(r.person.memoryKey.length >= 40);
    has(r.memoryAgain, /saved to claude\/briefing/);
    has(r.unreachable, /could not be reached, and starting without it would replace it/);
  });
  ok('the check says what is in order, and that the lock was off in a run without it', () => {
    has(r.check, /^OK +The memory opens\. It knows 2 conversations/m);
    has(r.check, /^OK +The last run finished on .*with version 0/m);
    has(r.check, /^FIX +The lock on sending mail was OFF in that run/m);
    has(r.check, /^TO DO +There is no page yet/m);
    has(r.checkAfterLock, /^OK +The lock on sending mail was on in that run/m);
    hasNot(r.check + r.checkAfterLock, /fence|Joan|memoryKey|undefined/i);
  });
  ok('an update sees their answer and rewrites the story', () => {
    has(r.update, /go ahead/i);
    has(r.updated, /told Joan to go ahead/);
  });
  ok('mail is sorted into their buckets: rules first, then what the run decided', () => {
    has(r.log, /^SORT 1 message/m);
    has(r.sort, /^- garden: Garden\. Seeds and fences|garden: /m);
    hasNot(r.sort.split('# Conversations that need their line')[0], /Tomas|clover/);
    has(r.sortRefused, /gardn/);
    has(r.sorted, /Sorted 1 of 1/);
    const given = JSON.parse(r.page.match(/<script type="application\/json" id="briefing-data">([\s\S]*?)<\/script>/)[1]);
    assert.deepStrictEqual(given.choices.buckets.list.map(b => b.name), ['Garden', 'Letters']); // the nameless one is left out
    assert.ok(given.rows.length === 2 && given.rows.every(x => x[7] === 'garden'), JSON.stringify(given.rows));
  });
  ok('a closed conversation says where it stands, in a line that is checked and written once', () => {
    has(r.sort, /^## s\w+ Fence quote\nJoan Reyes, .*The fence comes to \$1,250/m);
    has(r.lineRefused, /says 1350, which is not in that mail/);
    has(r.sorted, /Lines for 2 of 2 conversations/);
    const rows = JSON.parse(r.page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]).rows, fence = rows.find(x => x[4] === 'Fence quote');
    assert.strictEqual(fence[8], 'Joan asks $1,250 for the fence and needs a yes or no by Friday.');
    has(fence[9][0][2], /^Hi .*The fence comes to \$1,250/);
    // Only the conversation with a new message needs another one.
    const again = r.updateSort.split('# Conversations that need their line')[1];
    has(again, /Fence quote/); hasNot(again, /Seed order/);
  });
  ok('a story is closed at first and says what it is about', () => {
    has(r.page, /<button type="button" class="toggle" aria-expanded="false" aria-controls="[\w-]+"[^>]*>Fence quote<\/button>/);
    has(r.page, /<p class="synopsis">Joan quoted \$1,250 for the fence\.<\/p><p class="next">To do: Tell Joan yes or no/);
    has(r.page, /<div class="inside" id="[\w-]+" hidden>/);
  });
  ok('each part of the page knows the mail it is about, so that one bucket can be shown alone', () => {
    const { rows, older } = JSON.parse(r.page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]);
    const fence = rows.find(x => x[4] === 'Fence quote')[0];
    has(r.page, new RegExp(`<article class="story"[^>]* data-yours[^>]* data-in="${fence}"`));
    has(r.page, new RegExp(`<li class="row" data-in="${fence}" data-kind="story"`));
    assert.deepStrictEqual(older, []);
    has(r.updated, new RegExp(`<article class="story"[^>]* data-in="${fence}"`));
  });
  ok('the calendar page knows the calendars, and the page asks for them by the names Google has', () => {
    const { calendar } = JSON.parse(r.page.match(/id="briefing-data">([\s\S]*?)<\/script>/)[1]);
    assert.strictEqual(calendar.me, person.email);
    assert.ok(calendar.events.some(e => e[0] === 'Planting day') && calendar.week.length === 7, JSON.stringify(calendar).slice(0, 300));
    has(r.page, new RegExp(`TZ = '${person.timezone}'`));
  });
  ok('what they asked for on the page reaches the run', () => has(r.digest, new RegExp(`What ${person.name} asked for on the page\\n- Always tell about: Anything about the fence`)));
  ok('the page has its introduction, a way to report a problem, and asks for nothing', () => {
    has(r.page, new RegExp(`Hello ${person.name}\\.`));
    has(r.page, /github\.com\/[\w.-]+\/[\w.-]+\/issues\/new/);
    if (!settings.support && !settings.maker) hasNot(r.page, /class="made-by"|id="donate"/);
  });
  ok('three in the afternoon is three where they live', () => assert.strictEqual(new Date(r.proposal.start).toISOString(), threePm));
  ok('the instructions name them, their mailbox and calendars, and leave no blank', () => {
    const all = Object.values(r.prompts).join('\n');
    has(all, new RegExp(person.email));
    for (const c of person.calendars || []) assert.strictEqual(all.split(c).length - 1, 2);
    hasNot(all, /\{\{|undefined/i);
  });
}
ok('mail that left the list keeps its bucket, for the stories that are still about it', () => {
  // As offers they need no line of their own, which a template without a time zone could not write.
  const DAY = 86400000, now = Date.now(), me = 'maria@gmail.com';
  const talk = (id, days, ...said) => { const messages = said.map(([from, to]) => ({ from, to, fromMe: from === me, subject: id, body: 'Hello', internalDate: now - days * DAY, labelIds: ['CATEGORY_PROMOTIONS'] })); return { conversationKey: `gthread:${me}:${id}`, aliases: [`gthread:${me}:${id}`, `also-${id}`], messages, latestMessage: messages.at(-1) }; };
  const choices = { buckets: [{ id: 'work', name: 'Work', about: '', from: ['@farm.example'] }, { id: 'home', name: 'Home', about: '', from: [] }], moves: {}, docs: {} };
  const week = talk('week', 1, ['Ann <ann@home.example>', me]), old = talk('old', 9, ['Bo <bo@home.example>', me]), rule = talk('rule', 9, ['Joan <joan@farm.example>', me]), mine = talk('mine', 9, [me, 'Ann <ann@home.example>']);
  const threadOf = c => c.conversationKey.split(':').at(-1), args = { conversations: [week], read: [week, old, rule, mine], choices, threadOf, now };
  const sorted = sortMail({ ...args, conversations: [week, talk('gone', 1, ['Cy <cy@home.example>', me])] }), first = { ...sorted, open: sorted.open.map(x => x.k) };
  assert.deepStrictEqual(applySorted(first, { home: first.open }).problems, []);
  const memory = remember(first);
  memory.rows.find(x => x.t === 'gone').at -= 9 * DAY;
  const second = sortMail({ ...args, memory }), finder = mailFinder({ ...second, past: second.memory.past });
  assert.deepStrictEqual(second.rows.map(x => x.t), ['week']);
  assert.strictEqual(second.memory.past[finder.about([`gthread:${me}:gone`])[0]], 'home');
  assert.deepStrictEqual(finder.about(['also-week']), [second.rows[0].k]);
  for (const id of ['old', 'rule', 'mine', 'never-read']) finder.about([`also-${id}`, `gthread:${me}:${id}`]);
  assert.deepStrictEqual(finder.about(['a text or an event', '']), []);
  assert.deepStrictEqual(finder.older().map(x => [x[1], x[3]]), [['gone', 'home'], ['old', 'rest'], ['rule', 'work'], ['mine', 'home'], ['never-read', 'rest']]);
});
ok('a note about a crash says where, and nothing of what was being read', () => {
  for (const [words, gone] of [["Cannot read properties of undefined (reading 'Joan Reyes')", /Joan/], ['maria@gmail.com is not a function', /maria/], ['Invalid time value 1354819', /135/], ['"Dinner at Ana\u00f1a" is not iterable', /Dinner|Ana/]]) hasNot(scrub(words), gone);
  has(scrub("Cannot read properties of undefined (reading 'length')"), /reading 'length'/);
  assert.strictEqual(describe(new Error('Letter from Joan')), 'Error');
  hasNot(describe(new SyntaxError('Unexpected token J, "Joan writes" is not valid JSON')), /Joan/);
});
ok('the maker, the link for support and the address are optional and checked', () => {
  assert.deepStrictEqual(maker({}), { MAKER: '', SUPPORT: '', CONTACT: '' });
  assert.strictEqual(maker({ maker: "Ana's son Robin" }).MAKER, 'Ana’s son Robin');
  assert.strictEqual(maker({ support: 'https://ko-fi.com/robin' }).SUPPORT, 'https://ko-fi.com/robin');
  for (const bad of [{ support: 'http://ko-fi.com/robin' }, { support: 'javascript:alert(1)' }, { support: 'https://ko-fi.com/"><b>' }, { maker: "x', y: '" }, { contact: 'robin' }]) assert.throws(() => maker(bad), /setup\/project\.json/);
});
ok('the lock lets reading through and nothing that changes, sends or deletes', () => {
  const guard = input => spawnSync(process.execPath, [path.join(sample, '.claude/guard.mjs')], { input }).status;
  const status = tool => guard(JSON.stringify({ tool_name: tool }));
  for (const t of ['mcp__Gmail__search_threads', 'mcp__Gmail__get_thread', 'mcp__Google_Calendar__list_events', 'mcp__claude_ai_Gmail__search_threads', 'mcp__claude-artifacts__publish_files', 'mcp__claude-code-remote__send_later']) assert.strictEqual(status(t), 0, t);
  for (const t of ['mcp__Gmail__send_message', 'mcp__Gmail__reply', 'mcp__Gmail__create_draft', 'mcp__Gmail__untrash_thread', 'mcp__claude_ai_Gmail__send_message', 'mcp__Google_Calendar__respond_to_event', 'mcp__Google_Drive__share_file', 'mcp__Slack__post_message', 'mcp__Gmail__budget_', '']) assert.strictEqual(status(t), 2, t);
  assert.strictEqual(guard('not json'), 2);
  const { hooks: { PreToolUse: [hook] } } = JSON.parse(fs.readFileSync(file('files/settings.json'), 'utf8'));
  assert.ok(new RegExp(hook.matcher).test('mcp__Gmail__send_message'));
  assert.strictEqual(hook.hooks[0].onFailure, 'block');
});
ok('it says who owns it, in the kit and in each copy, and leaves the lettering to its authors', () => {
  const notice = fs.readFileSync(file('../LICENSE.md'), 'utf8');
  has(notice, /^Copyright © \d{4} \S.*All rights reserved/m);
  has(fs.readFileSync(file('files/README.md'), 'utf8'), /LICENSE\.md/);
  assert.ok(fs.existsSync(file(`../${notice.match(/`(template\/assets\/[\w.-]+)`/)[1]}`)));
});
ok('the text the setup button opens is the present one', () => {
  hasNot(startText(), /\{\{/);
  if (fs.existsSync(file('START.md'))) assert.ok(fs.readFileSync(file('START.md'), 'utf8') === startText(), 'setup/START.md is old: npm run page, and commit it');
  assert.ok(fs.readFileSync(file('mac/contacts.html'), 'utf8') === contactsPage(), 'setup/mac/contacts.html is old: npm run page, and commit it');
});
assert.throws(() => copyFor('/nowhere', { name: `D'Arcy`, email: 'a@b.example', timezone: 'America/Chicago' }), /letters only/);
assert.throws(() => copyFor('/nowhere', { name: 'Ann', email: 'a@b.example', timezone: 'Central', sources: ['mail'] }), /timezone/);
passed++;
fs.rmSync(path.dirname(sample), { recursive: true, force: true });
console.log(`\n${passed} checks passed.`);
