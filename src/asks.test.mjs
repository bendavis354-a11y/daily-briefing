/**
 * What stays on the task list and what is set aside. Every message is invented.
 * Run: node src/asks.test.mjs
 */
import assert from 'node:assert';
import { askIn, askOfMail, askOfTexts, quietReason } from './asks.mjs';
import { answeredInAnotherChat } from './tasks.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const BEN = 'ben@farm.example', NOW = Date.parse('2027-03-15T21:00:00Z');
const msg = (from, body, more = {}) => ({ from, to: BEN, subject: 'Garden', body, fromMe: from === BEN, internalDate: NOW, ...more });
const mail = (...messages) => askOfMail({ messages, latestMessage: messages.at(-1) });
const crowd = { to: `${BEN}, a@x.example, b@x.example, c@x.example` };
const text = (texts, more = {}) => askOfTexts({ texts: [texts].flat(), handle: '+15550100001', name: 'Dana Whit', mine: [BEN], ...more });

check('a question or a request is an ask, a courtesy is not', () => {
  for (const s of ['Which one should I frame?', 'Please sign and return it.', 'Let me know which day works.', 'I need your signature on this.']) assert.strictEqual(askIn(`Hello. ${s} Thanks.`), s);
  for (const s of ['Thank you!', 'Please find the minutes attached.', 'Let me know if you have any questions.', 'Please don’t hesitate to write.', 'See https://x.example/a?b=1']) assert.strictEqual(askIn(s), '', s);
});
check('mail that asks him stays, with the question', () => {
  assert.deepStrictEqual(mail(msg('June <june@x.example>', 'Here are the photos. Which one is yours?')), { ask: 'Which one is yours?', quiet: '' });
  assert.strictEqual(mail(msg('June <june@x.example>', 'Can you come?'), msg('June <june@x.example>', 'We start at five.')).ask, 'Can you come?', 'an earlier question still stands');
  assert.strictEqual(mail(msg('June <june@x.example>', 'Can you come?'), msg(BEN, 'Yes.'), msg('June <june@x.example>', 'Lovely.')).quiet, 'It asks nothing.');
});
check('thanks, notices, codes, mailings and forwards are set aside with the reason', () => {
  assert.strictEqual(mail(msg('June <june@x.example>', 'Thank you!')).quiet, 'It asks nothing.');
  assert.strictEqual(mail(msg('Shop <shipment-tracking@shop.example>', 'Did you like it?')).quiet, 'An automatic notice.');
  assert.match(mail(msg('Post <info@post.example>', '123', { subject: 'Your verification code' })).quiet, /expired/);
  assert.strictEqual(mail(msg('Club <club@club.example>', 'Are we bored yet? Unsubscribe here.')).quiet, 'A mailing.');
  assert.match(mail(msg('June <june@x.example>', '---------- Forwarded message ---------\nFrom: Al\n\nCan you all come?')).quiet, /Passed on/);
});
check('a bill or a signature is never judged by its wording', () => {
  for (const subject of ['Invoice 12', 'Signature requested on "Letter"', 'Approval needed: seeds']) assert.strictEqual(mail(msg('Firm <notifications@firm.example>', 'See attached.', { subject })).quiet, '');
});
check('in a group a question is his only when it names him', () => {
  assert.match(mail(msg('Al <al@x.example>', 'What do you all think?', crowd)).quiet, /the group/);
  assert.strictEqual(mail(msg('Al <al@x.example>', 'Ben, what do you think?', crowd)).quiet, '');
  assert.strictEqual(mail(msg('Cora <cora@x.example>', 'Hello.'), msg('Al <al@x.example>', 'Cora, are you free today?')).quiet, 'It asks nothing.');
});
check('texts: questions stay; news, spam and notes to himself do not', () => {
  assert.strictEqual(text(['How many chairs?', 'We start at five.']).ask, 'How many chairs?');
  assert.strictEqual(text('Hall is booked!').quiet, 'It asks nothing.');
  assert.strictEqual(text('Want 40% off? Reply STOP to quit').quiet, 'An automatic text.');
  assert.strictEqual(text('Can you read this?', { handle: BEN }).quiet, 'A note to yourself.');
  assert.match(text('20 openings available, can you start?', { handle: 'x@mail.example', name: 'x@mail.example' }).quiet, /contacts/);
  assert.strictEqual(text('This is the plumber. Are you home today?', { handle: '+15550109999', name: '+15550109999' }).quiet, '', 'a stranger may be a real person');
});
check('old texts and month-old mail step aside; what is urgent never does', () => {
  const day = n => new Date(NOW - n * 86400000).toISOString();
  const t = { conversationKey: 'imsg:+15550100001', text: 'Reply to iMessage from Dana Whit', context: 'How many chairs?' };
  assert.strictEqual(quietReason({ ...t, askedAt: day(1) }, null, NOW), '');
  assert.match(quietReason({ ...t, askedAt: day(5) }, null, NOW), /older text/);
  assert.strictEqual(quietReason({ ...t, askedAt: day(5), priority: 'high' }, null, NOW), '');
  assert.match(quietReason({ origin: 'email', text: 'Follow up: Fence', askedAt: day(40) }, null, NOW), /month old/);
  assert.strictEqual(quietReason({ origin: 'email', text: 'Follow up: Fence', askedAt: day(20) }, null, NOW), '');
});
check('a text is settled when he writes to that person in another chat', () => {
  const task = () => [{ conversationKey: 'imsg:dana@x.example', text: 'Reply to iMessage from Dana Whit', askedAt: '2027-03-15T10:00:00Z' }];
  const wrote = (date, more = {}) => [{ is_from_me: true, sender_name: 'Dana Whit', handle: '+15550100001', chat_id: '+15550100001', date, ...more }];
  assert.strictEqual(answeredInAnotherChat(task(), wrote('2027-03-15T11:00:00Z'))[0].status, 'completed');
  assert.strictEqual(answeredInAnotherChat(task(), wrote('2027-03-15T09:00:00Z'))[0].status, undefined, 'he wrote before the question');
  assert.strictEqual(answeredInAnotherChat(task(), wrote('2027-03-15T11:00:00Z', { chat_id: 'chat9' }))[0].status, undefined, 'a group is not an answer to her');
});

console.log(`\n${passed} checks passed.`);
