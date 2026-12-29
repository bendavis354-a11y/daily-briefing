/** The setup page's three answers: what each person is told to do, and what their Claude is told. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { choice, inShort, offered, steps } from './steps.mjs';
import { message, startText } from './page.mjs';
import { IDS, SOURCES } from '../template/src/sources.mjs';

const names = Object.fromEntries(SOURCES.map(s => [s.id, s.name]));
const told = a => steps(a, names).map(s => s.title);
const all = a => JSON.stringify(steps(a, names));

test('one Gmail on a personal plan: three steps, and not a word about anything else', () => {
  const a = { plan: 'personal', google: 1, microsoft: 0, reads: ['mail', 'calendar'] };
  assert.deepEqual(told(a), ['Get a free GitHub account', 'Connect Google', 'Open Claude and press send']);
  assert.doesNotMatch(all(a), /Microsoft|Outlook|texts|Mac|business|other|Drive/i);
});

test('several Google accounts and texts on a business plan', () => {
  const a = { plan: 'business', google: 3, microsoft: 0, reads: ['mail', 'calendar', 'texts'] };
  assert.deepEqual(told(a), ['Get a free GitHub account', 'Connect Google', 'Open Claude and press send', 'Connect your other two accounts', 'Switch on your texts']);
  assert.match(all(a), /A business plan holds one Google account, so your others come later/);
  assert.match(all(a), /Your other calendars are part of it/);
  assert.doesNotMatch(all(a), /Add another account/);
  assert.equal(inShort(a, names), 'Business Claude plan · 3 Google accounts · Gmail, Google Calendar and Text messages');
});

test('several on a personal plan are connected in Claude itself', () => {
  const a = { plan: 'personal', google: 2, microsoft: 1, reads: ['mail', 'calendar', 'outlook'] };
  assert.deepEqual(told(a), ['Get a free GitHub account', 'Connect Google and Microsoft', 'Open Claude and press send', 'Share your other calendar']);
  assert.match(all(a), /“Add another account” for the other one/);
});

test('any answers give steps that fit, in order, and a message that says the same', () => {
  let n = 0;
  for (const plan of ['personal', 'business']) for (const google of [0, 1, 2, 9]) for (const microsoft of [0, 1]) {
    const can = offered({ google, microsoft });
    assert.equal(can.includes('mail'), google > 0); assert.equal(can.includes('outlook'), microsoft > 0); assert.ok(can.includes('texts'));
    for (let bits = 1; bits < 2 ** can.length; bits++) {
      const a = { plan, google, microsoft, reads: can.filter((_, i) => bits & 2 ** i) }, list = steps(a, names);
      assert.equal(list.filter(s => s.open).length, 1);
      assert.ok(list.findIndex(s => s.open) < (list.findIndex(s => s.later) + 1 || 99));
      assert.doesNotMatch(JSON.stringify(list), /undefined|null|\b(?:no|one) accounts|  /);
      const says = choice(a, names);
      for (const id of IDS) assert.equal(says.includes(`(${id})`), a.reads.includes(id));
      n++;
    }
  }
  assert.ok(n > 500);
});

test('the message fits in a link, and the instructions know its first line', () => {
  const a = { plan: 'business', google: 9, microsoft: 1, reads: IDS }, first = 'What I have chosen on the setup page';
  const text = message().replace('{{CHOICE}}', choice(a, names));
  assert.doesNotMatch(text, /\{\{/);
  assert.ok(`https://claude.ai/code?prompt=${encodeURIComponent(text)}`.length < 6000);
  assert.ok(choice(a, names).startsWith(first) && startText().includes(first));
  const page = fs.readFileSync(new URL('./page.html', import.meta.url), 'utf8');
  assert.ok(page.includes('{{STEPS}}') && page.includes('{{DATA}}'));
});
