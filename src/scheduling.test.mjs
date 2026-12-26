/** Checks for reading proposed times out of texts. Run: node src/scheduling.test.mjs */
import assert from 'node:assert';
import { findProposal, statedWhen } from './scheduling.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const now = new Date('2026-12-26T18:53:00Z'); // 1:53 PM in New York
const m = (text, date = '2026-12-26T14:00:00Z', me = false) => ({ text, date, is_from_me: me, sender_name: 'Pat' });
const start = (...a) => findProposal(a, now)?.start;

check('two words in different messages are not a proposal', () => {
  assert.strictEqual(findProposal([m('Still hoping to visit the coast one of these days'), m('The bread turned out well'), m('Friday was so cold')], now), null);
  assert.strictEqual(findProposal([m('Happy birthday from all of us!'), m('https://example.com/call/friday/4pm')], now), null);
});

check('a plan whose time has passed is dropped', () => {
  assert.strictEqual(findProposal([m('Shall we get together tonight?', '2026-12-24T20:07:00Z', true), m('Big dinner tomorrow', '2026-12-24T20:44:00Z')], now), null);
  assert.strictEqual(findProposal([m('Lunch is at 12:30', '2026-12-25T18:42:00Z')], now), null);
});

check('a bare time and date is a proposal, read in New York time', () => {
  assert.strictEqual(start(m('Either is fine'), m('Maybe 3:00 5th', '2026-12-25T03:10:00Z')), '2027-01-05T20:00:00.000Z');
});

check('the message itself is kept, with its neighbours', () => {
  const p = findProposal([m('Can you meet this week?', '2026-12-26T14:00:00Z', true), m('Tuesday at 10am works'), m('Great', '2026-12-26T14:01:00Z', true)], now);
  assert.strictEqual(p.start, '2026-12-29T15:00:00.000Z');
  assert.deepStrictEqual(p.messages.map(x => [x.from, x.match]), [['Ben', false], ['Pat', true], ['Ben', false]]);
});

check('no stated time stays empty', () => {
  const p = findProposal([m('Want to get together Wednesday?')], now);
  assert.deepStrictEqual([p.day, p.start], ['2026-12-30', null]);
});

check('dates and clock changes', () => {
  const at = Date.parse('2026-12-26T18:00:00Z');
  assert.strictEqual(statedWhen('call July 9 at 2pm', at).start, '2027-07-09T18:00:00.000Z'); // summer time
  assert.strictEqual(statedWhen('1/8 at noon', at).start, '2027-01-08T17:00:00.000Z');
  assert.strictEqual(statedWhen('lunch September 9th', at).day, '2027-09-09');
  assert.strictEqual(statedWhen('8:30 tomorrow', at).start, '2026-12-27T13:30:00.000Z');
  assert.strictEqual(statedWhen('12:30 am Jan 1st', at).start, '2027-01-01T05:30:00.000Z');
  assert.strictEqual(statedWhen('that cost $40 for 4.5 hours of driving', at), null);
});

console.log(`${passed} checks passed.`);
