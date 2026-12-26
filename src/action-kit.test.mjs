/** Checks for the kits that open under an action. Run: node src/action-kit.test.mjs */
import assert from 'node:assert';
import { isImported, kitParts, resolveKit, sourceIndex } from './action-kit.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const draw = kit => kitParts(kit, 'k', { esc, templateLink: e => `https://calendar.google.com/x?${e.title}` });

const board = { title: 'Garden planning ', start: '2027-02-08T17:30:00-05:00', end: '2027-02-08T18:30:00-05:00', location: 'Barn', calendarName: 'Gardens', readOnly: true };
const talk = { title: 'Choir', start: '2027-02-08T19:00:00-05:00', end: '2027-02-08T21:00:00-05:00' };
const off = { title: 'Call (declined)', start: '2027-02-08T17:00:00-05:00', end: '2027-02-08T18:00:00-05:00' };
const events = [board, talk, off];
const fix = { kind: 'calendar_change', event: { title: 'Garden planning', start: board.start }, change: { start: '2027-02-08T17:00:00-05:00', end: '2027-02-08T19:00:00-05:00' } };

check('a correction is filled in from the event it names', () => {
  const { kit, problems } = resolveKit(fix, { events });
  assert.deepStrictEqual(problems, []);
  assert.strictEqual(kit.event.end, board.end);
  assert.strictEqual(kit.change.location, 'Barn');
  assert.deepStrictEqual(kit.sameDay.map(e => e.title), ['Choir']); // declined ones do not count
});

check('an event that was not gathered, or a change that changes nothing, is refused', () => {
  assert.match(resolveKit({ ...fix, event: { title: 'Garden planning', start: '2027-02-09T17:30:00-05:00' } }, { events }).problems[0], /no event/);
  assert.match(resolveKit({ ...fix, change: {} }, { events }).problems[0], /same as the event/);
  assert.match(resolveKit({ ...fix, change: { end: '2027-02-08T17:00:00-05:00' } }, { events }).problems[0], /later end/);
});

check('a subscribed calendar opens in Apple Calendar, not in Google', () => {
  assert(isImported('t7@import.calendar.google.com') && !isImported('ben@example.org'));
  const { panel } = draw(resolveKit(fix, { events }).kit);
  assert.match(panel, /Open Feb 8 in Apple Calendar/);
  assert.match(panel, /<del>5:30\sPM – 6:30\sPM<\/del>.*<ins>5:00\sPM – 7:00\sPM<\/ins>/s);
  const google = { ...board, readOnly: false, htmlLink: 'https://www.google.com/calendar/event?eid=x', openAccount: '' };
  assert.match(draw(resolveKit(fix, { events: [google] }).kit).panel, /Open the event/);
});

check('links and numbers must have been gathered, or say where they came from', () => {
  const src = sourceIndex(['Pay at (https://www.firm.com/payments) today.', 'office: (413)555-3700 order 12-345678901234567']);
  assert.deepStrictEqual(src.phones, ['4135553700']);
  const pay = url => resolveKit({ kind: 'link', link: { label: 'Pay', url } }, src).problems;
  assert.deepStrictEqual(pay('https://www.firm.com/payments'), []);
  assert.strictEqual(pay('https://www.firm.com/other').length, 1);
  assert.strictEqual(pay('javascript:alert(1)').length, 1);
  const call = (number, source) => resolveKit({ kind: 'call', phone: { name: 'Jo', number }, source }, src).problems.length;
  assert.deepStrictEqual([call('413-555-3700'), call('413-555-0000'), call('413-555-0000', 'his signature')], [0, 1, 0]);
});

check('text is escaped, and no kit draws nothing', () => {
  const { panel } = draw(resolveKit({ kind: 'checklist', checklist: ['<img src=x>'], facts: [{ label: 'A', value: '"><b>' }] }).kit);
  assert(!/<img|"><b>/.test(panel));
  assert.deepStrictEqual(draw(undefined), { button: '', panel: '' });
});

console.log(`${passed} checks passed.`);
