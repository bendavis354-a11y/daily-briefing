/**
 * Checks for what counts as proof that an action is done.
 * Run: node src/proof.test.mjs
 */
import assert from 'node:assert';
import { buildRefs } from './refs.mjs';
import { buildWatch, checkWatch, gatherEvidence, resolveProof } from './proof.mjs';
import { resolveStories } from './stories.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

const HS = 'ben@heartspring.example', ME = 'ben.sample@gmail.com';
const at = s => Date.parse(`${s}:00-05:00`);
const NOW = at('2027-01-20T16:00'), LATER = at('2027-01-21T10:00');
const msg = (from, to, when, body, more = {}) => ({ from, to, body, subject: 'Hello', internalDate: at(when), fromMe: from.includes(HS) || from.includes(ME), sourceAccount: HS, ...more });
const convo = (key, ...messages) => ({ conversationKey: key, aliases: [key], latestMessage: messages.at(-1), messages });
const FIRM = 'Law Firm Billing <billing@lawfirm.example>', JO = '"Cole, Jo" <jo.cole@gmail.com>';
const asked = [
  convo('<bill>', msg(FIRM, ME, '2027-01-18T09:00', 'Your invoice for $4,499.00 is attached. We are not liable for any delay in its receipt.', { subject: 'Invoice 104' })),
  convo('<tractor>', msg(`Ben <${HS}>`, JO, '2027-01-18T11:00', 'Shall we settle the tractor price?', { subject: 'Tractor' })),
  convo('<ask>', msg('Dee <dee@farm.example>', HS, '2027-01-19T08:00', 'Can you come Friday?'))
];
const texts = [{ chat_id: '+15550100001', handle: '+15550100001', sender_name: 'Rosa Lind', is_from_me: false, date: new Date(at('2027-01-19T12:00')).toISOString(), text: 'Which plastic?' }];
const event = (title, start, end, more = {}) => ({ title, start: `${start}:00-05:00`, end: `${end}:00-05:00`, location: '', calendarId: 'work', benResponse: '', ...more });
const BOARD = event('Board meeting', '2027-01-25T17:30', '2027-01-25T18:30');
const CALL = event('Nick call', '2027-01-26T14:00', '2027-01-26T15:00', { benResponse: 'needsAction' });
const events = [BOARD, CALL];
const { refs, threads } = buildRefs({ conversations: asked, texts, events, benEmails: [HS, ME] });
const ref = words => Object.values(refs).find(r => `${r.title || ''} ${r.text || ''}`.includes(words)).ref;
const resolve = (want, more = {}) => resolveProof(want, { refs, events, mine: [HS, ME], ...more });
const refusal = (want, pattern, more) => assert.match(resolve(want, more).problems.join('\n'), pattern);

/** What one proof finds once these things have happened. */
const find = (want, { mail = [], sent = [], calendar = events, read = ['work'], now = LATER, since = at('2027-01-18T12:00'), kit } = {}) => {
  const { proof, problems } = resolve(want, { kit });
  assert.deepStrictEqual(problems, []);
  return checkWatch([{ id: 'x', since, briefedAt: NOW, proof }], gatherEvidence({ conversations: [...asked, ...mail], texts: [...texts, ...sent], events: calendar, calendars: read, now: new Date(now) }))[0] || null;
};
const bill = { from: ref('Your invoice'), says: ['payment received', 'thank you for your payment'], amount: '$4,499.00' };
const receipt = (body, more) => [convo('<r>', msg(FIRM, ME, '2027-01-21T09:00', body, { subject: 'Your account', ...more }))];

check('a receipt for the right amount ticks the bill, and says where it came from', () => {
  assert.deepStrictEqual(find(bill, { mail: receipt('Payment received: $4,499.00. Thank you!') }), { id: 'x', sure: true, how: 'Email from Law Firm Billing', at: at('2027-01-21T09:00') });
});
check('nothing ticks a bill by itself: not the invoice, another firm or an unrelated note', () => {
  assert.strictEqual(find(bill), null);
  assert.strictEqual(find(bill, { mail: receipt('Happy new year from all of us.') }), null);
  assert.strictEqual(find(bill, { mail: [convo('<o>', msg('Shop <x@shop.example>', ME, '2027-01-21T09:00', 'Payment received: $4,499.00'))] }), null);
  assert.strictEqual(find(bill, { mail: [convo('<o>', msg('Law Firm Billing <x@lawfirm.example.evil.example>', ME, '2027-01-21T09:00', 'Payment received: $4,499.00'))] }), null);
});
check('a reminder, a refusal or a part payment only asks', () => {
  for (const words of ['We have not had your payment received yet. $4,499.00 is overdue.', 'Payment received $4,499.00 was declined by the bank.', 'Payment received: $275.00.']) {
    assert.strictEqual(find(bill, { mail: receipt(words) })?.sure, false, words);
  }
});
check('writing to the right person about the right thing counts; anything else asks', () => {
  const want = { to: ref('settle the tractor'), about: ['tractor'] };
  const wrote = (body, more) => ({ mail: [convo('<new>', msg(`Ben <${ME}>`, `Dee <dee@farm.example>, ${JO}`, '2027-01-21T08:00', body, { subject: 'Hi', ...more }))] });
  assert.deepStrictEqual(find(want, wrote('I will take the tractor for $14,500.')), { id: 'x', sure: true, how: 'You emailed Jo Cole', at: at('2027-01-21T08:00') });
  assert.strictEqual(find(want, wrote('Happy new year!')).sure, false);
  assert.strictEqual(find(want, wrote('The tractor', { isAside: true })).sure, false, 'a forward may only quote the word');
  assert.strictEqual(find({ ...want, maybe: true }, wrote('I will take the tractor.')).sure, false, 'the brief can ask for a question instead of a tick');
  assert.strictEqual(find(want), null, 'his earlier email is what the action follows from');
});
check('texts count both ways, and a thumbs-up is not an answer', () => {
  const from = (mine, text) => ({ sent: [{ chat_id: '+15550100001', handle: '+15550100001', sender_name: 'Rosa Lind', is_from_me: mine, date: new Date(at('2027-01-21T08:00')).toISOString(), text }] });
  const want = { to: ref('Which plastic'), about: ['4-year', '1-year'] };
  assert.strictEqual(find(want, from(true, 'Let us take the 4-year')).how, 'You texted Rosa Lind');
  assert.strictEqual(find(want, from(true, 'Liked “the 4-year”')), null);
  assert.strictEqual(find({ from: ref('Which plastic'), says: ['it is ordered'] }, from(false, 'It is ordered!')).sure, true);
});
const kit = { kind: 'calendar_change', event: BOARD, change: { ...BOARD, start: '2027-01-25T17:00:00-05:00', end: '2027-01-25T19:00:00-05:00' } };
check('a corrected event is done only when all of the correction shows', () => {
  const now = (start, end) => ({ kit, calendar: [event('Board meeting ', start, end)] });
  assert.strictEqual(find({ calendar: 'changed' }, now('2027-01-25T17:00', '2027-01-25T19:00')).sure, true);
  assert.strictEqual(find({ calendar: 'changed' }, now('2027-01-25T17:00', '2027-01-25T18:30')), null);
  assert.strictEqual(find({ calendar: 'changed' }, { kit }), null);
  assert.strictEqual(find({ calendar: 'changed' }, { kit: { kind: 'calendar_add', event: event('Supper', '2027-01-30T17:00', '2027-01-30T19:00') }, calendar: [event('Supper', '2027-01-30T17:00', '2027-01-30T18:00')] }).sure, true, 'an added event may be any length');
});
check('an invitation is done once he has answered it, either way', () => {
  const want = { calendar: 'answered', event: ref('Nick call') };
  assert.strictEqual(find(want), null);
  assert.strictEqual(find(want, { calendar: [{ ...CALL, title: 'Nick call (declined)', benResponse: 'declined' }] }).how, 'You said no in Calendar');
});
check('an event that has gone proves it was moved, but only where that can be seen', () => {
  const want = { calendar: 'moved', event: { title: 'Nick call', start: CALL.start } };
  assert.strictEqual(find(want), null, 'still there');
  assert.strictEqual(find(want, { calendar: [event('Nick call', '2027-01-27T14:00', '2027-01-27T15:00')] }).sure, true);
  assert.strictEqual(find(want, { calendar: [], read: [] }), null, 'the calendar could not be read');
  assert.strictEqual(find(want, { calendar: [], now: at('2027-01-26T16:00') }), null, 'it is simply over');
});
check('a vague or unknown proof is refused, with what to do instead', () => {
  refusal({ from: ref('Your invoice'), says: ['receipt'] }, /"receipt" is one word/);
  refusal({ from: 'gmail.com', says: ['payment received'] }, /anyone can write from gmail\.com/);
  refusal({ from: 'pay@elsewhere.example', says: ['payment received'] }, /not in the gathered mail/);
  refusal({ to: HS }, /Ben's own address/);
  refusal({ to: 'e99' }, /must be the short name/);
  refusal({ calendar: 'changed' }, /needs an actionKit/);
  refusal({ calendar: 'moved', event: 'c9' }, /no such event/);
  refusal({ calendar: 'answered', event: { title: 'Nick call', start: '2027-01-27T14:00:00-05:00' } }, /no such event/);
  refusal({}, /exactly one of/);
  assert.deepStrictEqual(resolve({ from: 'lawfirm.example', says: ['payment received'] }).problems, []);
});

const merge = step => {
  const brief = { items: [{ id: 'bill', title: 'Bill', development: 'D', status: 'action_required', action: 'Pay', conversationKeys: ['<bill>'], steps: [{ id: 'pay', text: 'Pay the bill', from: ref('Your invoice'), doneWhen: [bill], ...step }] }] };
  return { brief, ...resolveStories(brief, { now: new Date(NOW).toISOString(), refs, threads, upcoming: events, mine: [HS, ME] }) };
};
check('the brief is watched: its proofs, its replies and the open invitations', () => {
  const { brief, errors } = merge({ byReply: true, checkedReply: true });
  assert.deepStrictEqual(errors, []);
  const watch = buildWatch(brief, [CALL], new Date(NOW));
  assert.deepStrictEqual(watch.map(w => [w.id, w.proof.map(p => p.kind)]), [['step:bill:pay', ['reply', 'received']], [`invite:Nick call|${at('2027-01-26T14:00')}`, ['event']]]);
  const evidence = mail => gatherEvidence({ conversations: [...asked, ...mail], texts, events, calendars: ['work'], now: new Date(LATER) });
  assert.deepStrictEqual(checkWatch(watch, evidence([])), []);
  const answer = { ...asked[0], messages: [...asked[0].messages, msg(`Ben <${ME}>`, FIRM, '2027-01-21T09:30', 'Paid today.')] };
  assert.strictEqual(checkWatch(watch, evidence([answer]))[0].how, 'You answered');
  // A phone call leaves no trace, but he can still tick it, so the next run has to know of it.
  const bare = buildWatch(merge({ doneWhen: undefined }).brief, []);
  assert.deepStrictEqual(bare.map(w => [w.id, w.proof]), [['step:bill:pay', []]]);
  assert.deepStrictEqual(checkWatch(bare, evidence([answer])), [], 'and nothing is taken for a sign of it');
});
check('an action that is already done cannot be asked for', () => {
  const paid = convo('<paid>', msg(FIRM, ME, '2027-01-19T09:00', 'Payment received: $4,499.00.'));
  const more = buildRefs({ conversations: [...asked, paid], texts, events, benEmails: [HS, ME] });
  const step = { id: 'pay', text: 'Pay the bill', from: Object.values(more.refs).find(r => r.text?.includes('Your invoice')).ref };
  const run = extra => resolveStories({ items: [{ id: 'bill', title: 'B', status: 'action_required', steps: [{ ...step, doneWhen: [{ ...bill, from: step.from }], ...extra }] }] }, { now: new Date(NOW).toISOString(), refs: more.refs, threads: more.threads, mine: [HS, ME] }).errors;
  assert.match(run().join(), /"Pay the bill" is already done: Email from Law Firm Billing, yesterday 9 AM/);
  assert.deepStrictEqual(run({ checkedReply: true }), []);
});

console.log(`\n${passed} checks passed.`);
