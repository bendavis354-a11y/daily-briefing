/**
 * Checks for the evidence the new layout rests on, and its dates.
 * Run: node src/stories.test.mjs
 */
import assert from 'node:assert';
import { buildRefs, displayName, isTapback } from './refs.mjs';
import { quoted, resolveStories } from './stories.mjs';
import { calendarForm, dueWords, hours, listNames } from './page-facts.mjs';
import { clock, parseDue, spokenWhen } from './when.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

const HS = 'ben@heartspring.example';
const at = s => Date.parse(`${s}:00-04:00`);
const msg = (id, from, when, body, more = {}) => ({ rfcMessageId: `<${id}>`, gmailMessageId: id, sourceAccount: HS, from, body, internalDate: at(when), fromMe: from === HS, subject: 'Quote', ...more });
const conversations = [
  { conversationKey: '<a1>', aliases: ['<a1>', 'gthread:x:1'], others: ['lena@n.example'], latestMessage: { subject: 'Quote', internalDate: 3 }, messages: [
    msg('a1', 'Lena Ortiz <lena@n.example>', '2027-03-15T09:00', 'Are both houses 30 by 72? Do you want the “4-year” plastic?'), msg('a2', HS, '2027-03-15T10:00', 'Yes, both are.')] },
  { conversationKey: '<b1>', aliases: ['<b1>'], others: ['joan@n.example'], latestMessage: { subject: 'Vote', internalDate: 2 }, messages: [msg('b1', '"Reyes, Joan" <joan@n.example>', '2027-03-15T11:00', 'I am for it.')] }
];
const texts = [{ id: 1, chat_id: '+1', handle: '+1', sender_name: 'Rosa Lind', is_from_me: false, date: '2027-03-15T17:05:00Z', text: 'Can we settle it on the call?' }];
const events = [{ title: 'Planning call', start: '2027-03-16T09:00:00-04:00', guests: [{ email: 'lena@n.example', name: '' }, { email: HS, name: 'Ben' }] }];
const tasks = [{ id: 'todo-1', conversationKey: '<b1>', text: 'Follow up: Vote' }, { id: 'todo-2', status: 'completed', text: 'Done' }];
const built = buildRefs({ conversations, texts, events, tasks, benEmails: [HS] });
const evidence = { now: '2027-03-15T21:00:00Z', refs: built.refs, threads: built.threads };
const run = (item = {}, rest = {}) => {
  const brief = { items: [{ id: 'x', title: 'X', development: 'D', status: 'action_required', action: 'Do it', conversationKeys: ['gthread:x:1'], ...item }], ...rest };
  return { ...resolveStories(brief, evidence, [{ names: ['<a1>'], links: { viewThreadAccount: HS, viewThreadId: 't1' } }]), brief, story: brief.items[0].story };
};
const fails = (item, pattern, rest) => assert.match(run(item, rest).errors.join('\n'), pattern);

check('every message, text, event and open item gets a name; finished items do not', () => {
  assert.deepStrictEqual(Object.keys(built.refs), ['e1', 'e2', 'e3', 't1', 'c1', 'k1']);
  assert.strictEqual(built.refs.e3.who, 'Joan Reyes');
  assert.deepStrictEqual(built.refs.c1.who, ['Lena Ortiz'], 'a guest without a name takes it from the mail');
});
check('labels and links come from the message, not from the brief', () => {
  const { errors, story } = run({ sources: { development: ['e1', 't1', 'c1'] } });
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(story.sources.development.map(s => s.label), ['Email from Lena Ortiz, today 9 AM', 'Text from Rosa Lind, today 1:05 PM', 'On your calendar, tomorrow 9 AM']);
  assert.match(story.sources.development[0].href, /t1/);
});
check('a name that does not exist is refused', () => fails({ sources: { development: ['e99'] } }, /"e99" is not one of the names/));
check('a quote nobody wrote is refused, and the real words are shown', () => fails({ questions: [{ text: 'Can you pay today?', from: 'e1', checkedReply: true }] }, /is not in e1[\s\S]*Are both houses/));
check('curly quotes, case and left-out words do not break a real quote', () => {
  assert.ok(quoted('do you want the "4-year" plastic?', conversations[0].messages[0].body));
  assert.ok(quoted('Are both houses … the "4-year" plastic', conversations[0].messages[0].body));
  assert.ok(!quoted('the "4-year" plastic … are both houses', conversations[0].messages[0].body));
  assert.ok(!quoted('…', 'anything'));
});
check('a question he has answered cannot be listed as open', () => {
  fails({ questions: [{ text: 'Are both houses 30 by 72?', from: 'e1' }] }, /Ben wrote today 10 AM: "Yes, both are\."[\s\S]*"answered": "e2"/);
  const { errors, story } = run({ questions: [{ text: 'Are both houses 30 by 72?', from: 'e1', answered: 'e2' }] });
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(story.questions[0].answeredWhen, 'today 10 AM');
  assert.deepStrictEqual(run({ questions: [{ text: 'Are both houses 30 by 72?', from: 'e1', checkedReply: true }] }).errors, []);
});
check('an answer must be his own, and come after the question', () => fails({ questions: [{ text: 'I am for it.', from: 'e3', answered: 'e2' }] }, /not a message Ben wrote after/));
check('a view cannot be pinned on someone who did not write it', () => {
  fails({ people: [{ name: 'Tomas', view: 'against it.', from: 'e3' }] }, /written by Joan Reyes, not Tomas/);
  assert.deepStrictEqual(run({ people: [{ name: 'Joan', view: 'for it.', from: 'e3' }] }).errors, []);
});
check('a step must say what asked for it, once, with a real date', () => {
  fails({ steps: [{ id: 'a', text: 'Call' }] }, /needs "from"/);
  fails({ steps: [{ id: 'a', text: 'Call', from: 't1' }, { id: 'a', text: 'Write', from: 't1' }] }, /share the id "a"/);
  fails({ dueAt: 'soon' }, /"soon" is not a date/);
  fails({ steps: [{ id: 'a', text: 'Answer Lena', from: 'e1', byReply: true }] }, /waits for a reply, but Ben wrote/);
});
check('a brief in the old format still gets its one action', () => {
  const { errors, story } = run();
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(story.steps.map(s => [s.id, s.text]), [['step:x:main', 'Do it']]);
});
check('setting something aside needs a reason', () => fails({}, /setAside\[0\]: missing "why"/, { setAside: [{ ref: 'k1' }] }));
check('names and reactions are read as people write them', () => {
  assert.strictEqual(displayName('"Lena Ortiz" <l@x.example>'), 'Lena Ortiz');
  assert.strictEqual(displayName('<l@x.example>'), 'l@x.example');
  assert.ok(isTapback('Loved “See you then”') && !isTapback('Loved the photos'));
});

check('dates read the way he says them, across the clock change on March 14', () => {
  const now = at('2027-03-15T17:02');
  assert.strictEqual(spokenWhen(Date.parse('2027-03-13T23:30:00-05:00'), now), 'Saturday 11:30 PM');
  assert.strictEqual(spokenWhen(at('2027-03-08T12:00') + 3600000, now), 'Mar 8');
  assert.strictEqual(clock('00:30'), '12:30 AM');
  assert.deepStrictEqual(parseDue('2027-03-16T16:00:00Z'), { date: '2027-03-16', time: '12:00' });
  for (const bad of ['2027-02-30', '2027-03-16T25:00', 'Friday', '']) assert.strictEqual(parseDue(bad), null);
  assert.strictEqual(dueWords({ date: '2027-03-16', time: '12:00' }, '2027-03-15'), 'noon tomorrow');
});
check('event hours', () => {
  const span = (a, b) => hours({ start: `2027-03-16T${a}:00-04:00`, end: `2027-03-16T${b}:00-04:00` });
  assert.deepStrictEqual([span('09:00', '10:00'), span('08:00', '12:00'), span('11:30', '13:00'), span('12:00', '13:00'), hours({ allDay: true })], ['9 to 10 AM', '8 AM to noon', '11:30 AM to 1 PM', 'Noon to 1 PM', 'All day']);
});
check('the calendar form carries New York times and never a past end', () => {
  const dates = o => new URL(calendarForm({ title: 'T', ...o })).searchParams.get('dates');
  assert.strictEqual(dates({ date: '2027-03-16', time: '12:00' }), '20270316T120000/20270316T120000');
  assert.strictEqual(dates({ date: '2027-03-31', time: '' }), '20270331/20270401');
  assert.strictEqual(dates({ start: '2027-03-16T13:00:00Z' }), '20270316T090000/20270316T093000');
});
check('lists of names', () => assert.deepStrictEqual([listNames([]), listNames(['A']), listNames(['A', 'B']), listNames(['A', 'B', 'C', 'D', 'E'])], ['', 'A', 'A and B', 'A, B, C and 2 others']));

console.log(`\n${passed} checks passed.`);
