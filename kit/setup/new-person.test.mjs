/** Sets the briefing up for two made-up people and checks what practice.mjs did with it, and the lock. */
import assert from 'node:assert';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyFor } from './new-person.mjs';
import { startText } from './page.mjs';
import { essentials, practise } from './practice.mjs';

let passed = 0;
// Pages are large, so a failed check says which words it was about and not the whole page.
const has = (text, words) => assert.ok(words.test(text), `not found: ${words}`);
const hasNot = (text, words) => assert.ok(!words.test(text), `should not be there: ${(text.match(words) || [])[0]} … ${text.slice(Math.max(0, text.search(words) - 80), text.search(words) + 80)}`);
const ok = (what, fn) => { fn(); passed++; console.log(`  ok  ${what}`); };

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
    hasNot(r.page.replace(/<script[\s\S]*?<\/script>/g, ''), /\btexts\b|email could not be read|Check for updates|Mac helper/);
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
  ok('three in the afternoon is three where they live', () => assert.strictEqual(new Date(r.proposal.start).toISOString(), threePm));
  ok('the instructions name them, their mailbox and calendars, and leave no blank', () => {
    const all = Object.values(r.prompts).join('\n');
    has(all, new RegExp(person.email));
    for (const c of person.calendars || []) assert.strictEqual(all.split(c).length - 1, 2);
    hasNot(all, /\{\{|undefined/i);
  });
}
const file = f => fileURLToPath(new URL(f, import.meta.url));
ok('the lock lets reading through and nothing that changes, sends or deletes', () => {
  const guard = input => spawnSync(process.execPath, [file('files/guard.mjs')], { input }).status;
  const status = tool => guard(JSON.stringify({ tool_name: tool }));
  for (const t of ['mcp__Gmail__search_threads', 'mcp__Gmail__get_thread', 'mcp__Google_Calendar__list_events', 'mcp__claude_ai_Gmail__search_threads', 'mcp__claude-artifacts__publish_files', 'mcp__claude-code-remote__send_later']) assert.strictEqual(status(t), 0, t);
  for (const t of ['mcp__Gmail__send_message', 'mcp__Gmail__reply', 'mcp__Gmail__create_draft', 'mcp__Gmail__untrash_thread', 'mcp__claude_ai_Gmail__send_message', 'mcp__Google_Calendar__respond_to_event', 'mcp__Google_Drive__share_file', 'mcp__Slack__post_message', 'mcp__Gmail__budget_', '']) assert.strictEqual(status(t), 2, t);
  assert.strictEqual(guard('not json'), 2);
  const { hooks: { PreToolUse: [hook] } } = JSON.parse(fs.readFileSync(file('files/settings.json'), 'utf8'));
  assert.ok(new RegExp(hook.matcher).test('mcp__Gmail__send_message'));
  assert.strictEqual(hook.hooks[0].onFailure, 'block');
});
ok('the text the setup button opens is the present one', () => {
  hasNot(startText(), /\{\{/);
  if (fs.existsSync(file('START.md'))) assert.ok(fs.readFileSync(file('START.md'), 'utf8') === startText(), 'setup/START.md is old: npm run page, and commit it');
});
assert.throws(() => copyFor('/nowhere', { name: `D'Arcy`, email: 'a@b.example', timezone: 'America/Chicago' }), /letters only/);
assert.throws(() => copyFor('/nowhere', { name: 'Ann', email: 'a@b.example', timezone: 'Central' }), /timezone/);
passed++;
console.log(`\n${passed} checks passed.`);
