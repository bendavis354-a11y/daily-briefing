/** Sets the briefing up for two made-up people and checks what practice.mjs did with it. */
import assert from 'node:assert';
import { copyFor } from './new-person.mjs';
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
    hasNot(r.page.replace(/base64,[A-Za-z0-9+/=]+/g, ''), /bendavis|heartspring|biodynamic|\bBen\b/i);
  });
  ok('the memory is saved to its own branch and opens with their key alone', () => {
    has(r.memory, /saved to claude\/briefing/);
    assert.strictEqual(r.branch, 'state.enc');
    assert.ok(r.person.memoryKey.length >= 40);
    has(r.memoryAgain, /saved to claude\/briefing/);
    has(r.unreachable, /could not be reached, and starting without it would replace it/);
  });
  ok('an update sees their answer and rewrites the story', () => {
    has(r.update, /go ahead/i);
    has(r.updated, /told Joan to go ahead/);
  });
  ok('three in the afternoon is three where they live', () => assert.strictEqual(new Date(r.proposal.start).toISOString(), threePm));
  ok('the instructions name them, their mailbox and calendars, and nothing of the original', () => {
    const all = Object.values(r.prompts).join('\n');
    has(all, new RegExp(person.email));
    for (const c of person.calendars || []) assert.strictEqual(all.split(c).length - 1, 2);
    hasNot(all, /deploy-briefing|refresh-status|index\.html and|Workspace|OAuth|classic|three accounts|bendavis|iMessage\) arrive/i);
  });
}
assert.throws(() => copyFor('/nowhere', { name: `D'Arcy`, email: 'a@b.example', timezone: 'America/Chicago' }), /letters only/);
assert.throws(() => copyFor('/nowhere', { name: 'Ann', email: 'a@b.example', timezone: 'Central' }), /timezone/);
passed++;
console.log(`\n${passed} checks passed.`);
