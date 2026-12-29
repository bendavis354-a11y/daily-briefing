/** The setup page's three answers: what each person is told to do, and what their Claude is told. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { choice, forOwner, inShort, offered, steps } from './steps.mjs';
import { guides } from './guides.mjs';
import { message, startText } from './page.mjs';
import { IDS, SOURCES } from '../template/src/sources.mjs';

const names = Object.fromEntries(SOURCES.map(s => [s.id, s.name]));
const told = a => steps(a, names).map(s => s.title);
const all = a => JSON.stringify(steps(a, names));

const WAY = ['Make a free GitHub account', 'Connect GitHub to Claude', 'Connect Google', 'Open Claude and press send'];
test('one Gmail on a personal plan: four steps, and not a word about anything else', () => {
  const a = { plan: 'personal', google: 1, microsoft: 0, reads: ['mail', 'calendar'] };
  assert.deepEqual(told(a), WAY);
  assert.doesNotMatch(all(a), /Microsoft|Outlook|texts|Mac\b|business|other|Drive/i);
  assert.deepEqual(told({ ...a, fresh: true }), ['Get Claude', ...WAY]);
});

test('several Google accounts and texts on a business plan', () => {
  const a = { plan: 'business', google: 3, microsoft: 0, reads: ['mail', 'calendar', 'texts'], mail: ['a@x.example', 'b@x.example', 'c@x.example'] };
  assert.deepEqual(told(a), ['Have two things switched on', ...WAY, 'Connect your other two accounts', 'Switch on your texts']);
  assert.match(all(a), /A business plan holds one Google account, so your others come later/);
  assert.match(all(a), /Your other calendars are part of it/);
  assert.match(forOwner(a, names), /add GitHub, Gmail and Google Calendar\./);
  assert.match(choice(a, names), /Google accounts: 3, the one I use most first: a@x\.example, b@x\.example, c@x\.example/);
  assert.doesNotMatch(JSON.stringify(guides(a, names).connect), /Add another account/);
  assert.equal(inShort(a, names), 'Business Claude plan · 3 Google accounts · Gmail, Google Calendar and Text messages');
});

test('several on a personal plan are connected in Claude itself', () => {
  const a = { plan: 'personal', google: 2, microsoft: 1, reads: ['mail', 'calendar', 'outlook'] };
  assert.deepEqual(told(a), [WAY[0], WAY[1], 'Connect Google and Microsoft', WAY[3], 'Share your other calendar']);
  assert.match(JSON.stringify(guides(a, names).connect), /press \*\*Gmail\*\*, then \*\*Add another account/);
});

/** What guide.js can draw, and a place for the pointer where something is to be pressed. */
const drawn = scenes => { for (const s of scenes) {
  assert.ok(s.say && s.body.length && (s.say.split('**').length % 2), s.say);
  assert.doesNotMatch(JSON.stringify(s), /undefined|null/);
  assert.ok(s.body.filter(b => b.hit || b.type).length <= 1, s.say);
  for (const b of s.body) assert.ok(['h', 'p', 'field', 'btn', 'row', 'pick', 'tick', 'switch', 'code', 'keys'].includes(b.t) && b.x);
} };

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
      const pictures = guides(a, names);
      for (const s of list) if (s.guide) drawn(pictures[s.guide]);
      const says = choice(a, names);
      for (const id of IDS) assert.equal(says.includes(`(${id})`), a.reads.includes(id));
      n++;
    }
  }
  assert.ok(n > 500);
});

test('the message fits in a link, and the instructions know its first line', () => {
  const a = { plan: 'business', google: 9, microsoft: 1, reads: IDS, mail: Array.from({ length: 9 }, (_, i) => `someone.with.a.long.name${i}@company.example`) }, first = 'What I have chosen on the setup page';
  const text = message().replace('{{CHOICE}}', choice(a, names));
  assert.doesNotMatch(text, /\{\{/);
  assert.ok(`https://claude.ai/code?prompt=${encodeURIComponent(text)}`.length < 6000);
  assert.ok(choice(a, names).startsWith(first) && startText().includes(first));
  const page = fs.readFileSync(new URL('./page.html', import.meta.url), 'utf8');
  assert.ok(page.includes('{{STEPS}}') && page.includes('{{DATA}}'));
});
