/**
 * Focused checks for continuity/dedup across OAuth (header-ful) and connector
 * (header-less) message sources. Run: node src/continuity.test.mjs
 */
import assert from 'node:assert';
import { dedupeMessages, groupConversations, buildConversationKey, inferStatus, reconcileThreadStatus, possibleAnswer } from './continuity.mjs';

const BEN = ['ben@heartspringgardens.org', 'benjamin@biodynamics.com', 'bendavis354@gmail.com'];
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

// A message addressed to Ben at BOTH a personal and a Workspace address:
// one copy comes from the Workspace mailbox (OAuth, has RFC headers), the
// other from the personal mailbox (connector, no RFC headers).
const oauthCopy = {
  sourceAccount: 'ben@heartspringgardens.org',
  gmailMessageId: 'm-hs-1', gmailThreadId: 't-hs-1',
  rfcMessageId: '<abc@mail.gmail.com>', references: [], inReplyTo: '',
  from: 'Client <client@example.com>',
  to: 'ben@heartspringgardens.org, bendavis354@gmail.com',
  cc: '', subject: 'Project kickoff', snippet: 'Can we start Monday?',
  internalDate: 1700000000000, labelIds: ['INBOX']
};
const connectorCopy = {
  sourceAccount: 'bendavis354@gmail.com',
  gmailMessageId: 'm-pers-1', gmailThreadId: 't-pers-1',
  rfcMessageId: '', references: [], inReplyTo: '',
  from: 'Client <client@example.com>',
  to: 'ben@heartspringgardens.org, bendavis354@gmail.com',
  cc: '', subject: 'Project kickoff', snippet: 'Can we start Monday?',
  internalDate: 1700000000000, labelIds: ['INBOX']
};

check('cross-account duplicate collapses to one message', () => {
  const out = dedupeMessages([oauthCopy, connectorCopy]);
  assert.strictEqual(out.length, 1, `expected 1 message, got ${out.length}`);
});

check('merged representative keeps the RFC Message-ID', () => {
  const [rep] = dedupeMessages([connectorCopy, oauthCopy]);
  assert.strictEqual(rep.rfcMessageId, '<abc@mail.gmail.com>');
});

check('merged representative preserves both mailbox thread ids', () => {
  const [rep] = dedupeMessages([oauthCopy, connectorCopy]);
  assert.strictEqual(rep.gmailThreadIdByAccount['ben@heartspringgardens.org'], 't-hs-1');
  assert.strictEqual(rep.gmailThreadIdByAccount['bendavis354@gmail.com'], 't-pers-1');
});

check('cross-account copies land in ONE conversation (no split)', () => {
  const deduped = dedupeMessages([oauthCopy, connectorCopy]);
  const convos = groupConversations(deduped, BEN);
  assert.strictEqual(convos.length, 1, `expected 1 conversation, got ${convos.length}`);
});

// A personal-only thread that never touches a Workspace mailbox: two messages,
// no RFC headers, but the connector gives them the same Gmail thread id.
const personalA = {
  sourceAccount: 'bendavis354@gmail.com', gmailMessageId: 'p1', gmailThreadId: 'pt-9',
  rfcMessageId: '', references: [], inReplyTo: '',
  from: 'Elizabeth <elizabeth@mettabeefarm.com>', to: 'bendavis354@gmail.com',
  cc: '', subject: 'Clover??', snippet: 'Do you have extra seed?',
  internalDate: 1700000100000, labelIds: ['INBOX']
};
const personalB = {
  sourceAccount: 'bendavis354@gmail.com', gmailMessageId: 'p2', gmailThreadId: 'pt-9',
  rfcMessageId: '', references: [], inReplyTo: '',
  from: 'bendavis354@gmail.com', to: 'elizabeth@mettabeefarm.com',
  cc: '', subject: 'Re: Clover??', snippet: 'Yes, on the desk in the Hive.',
  internalDate: 1700000200000, labelIds: ['SENT']
};

check('header-less personal thread stays intact (grouped by thread id)', () => {
  const deduped = dedupeMessages([personalA, personalB]);
  assert.strictEqual(deduped.length, 2, 'distinct messages must not be deduped');
  const convos = groupConversations(deduped, BEN);
  assert.strictEqual(convos.length, 1, `expected 1 conversation, got ${convos.length}`);
  assert.strictEqual(convos[0].status, 'waiting_on_other', 'last msg is from Ben');
});

check('distinct messages in a thread are NOT collapsed by content key', () => {
  // personalA and personalB share subject family + participants but differ in
  // time/snippet, so the tight dedup key must keep them separate.
  assert.notStrictEqual(buildConversationKey(personalA), personalA.gmailMessageId);
  const out = dedupeMessages([personalA, personalB]);
  assert.strictEqual(out.length, 2);
});

check('unrelated messages remain separate conversations', () => {
  const deduped = dedupeMessages([oauthCopy, personalA]);
  const convos = groupConversations(deduped, BEN);
  assert.strictEqual(convos.length, 2);
});

// ── who the thread is actually waiting on ────────────────────────────────────
// "The newest message is not Ben's" is sound for a two-person exchange and
// wrong for a committee: he votes, colleagues reply to each other, and the
// thread reads as though it were waiting on him.
const msg = (from, opts = {}) => ({
  from, to: opts.to || '', cc: opts.cc || '',
  internalDate: opts.at || 0, subject: opts.subject || 'Re: something',
  fromMe: BEN.some(e => from.toLowerCase().includes(e)),
  labelIds: opts.labelIds || []
});

check('two-person thread with their message last still waits on Ben', () => {
  const convo = { messages: [
    msg('sarah@demeter-usa.org', { to: 'ben@heartspringgardens.org', at: 1 }),
    msg('ben@heartspringgardens.org', { to: 'sarah@demeter-usa.org', at: 2 }),
    msg('sarah@demeter-usa.org', { to: 'ben@heartspringgardens.org', at: 3 })
  ] };
  assert.strictEqual(inferStatus(convo), 'waiting_on_ben');
});

check('committee thread he has answered reads as continued, not waiting', () => {
  // The real case: Ben votes, then two colleagues approve to each other.
  const cc = 'carin@biodynamics.com, mmueller@biodynamics.com, dorothy@biodynamics.com';
  const convo = { messages: [
    msg('coree@biodynamics.com', { to: 'benjamin@biodynamics.com', cc, at: 1 }),
    msg('benjamin@biodynamics.com', { to: 'coree@biodynamics.com', cc, at: 2 }),
    msg('dorothy@biodynamics.com', { to: 'benjamin@biodynamics.com', cc, at: 3 }),
    msg('coree@biodynamics.com', { to: 'carin@biodynamics.com', cc, at: 4 })
  ] };
  assert.strictEqual(inferStatus(convo), 'thread_continued');
});

check('a group thread he has NEVER answered still waits on him', () => {
  const cc = 'carin@biodynamics.com, mmueller@biodynamics.com';
  const convo = { messages: [
    msg('coree@biodynamics.com', { to: 'benjamin@biodynamics.com', cc, at: 1 }),
    msg('dorothy@biodynamics.com', { to: 'benjamin@biodynamics.com', cc, at: 2 })
  ] };
  assert.strictEqual(inferStatus(convo), 'waiting_on_ben', 'silence on a group ask is still his to answer');
});

check('his own message last still reads as waiting on them', () => {
  const convo = { messages: [
    msg('coree@biodynamics.com', { to: 'benjamin@biodynamics.com', cc: 'carin@biodynamics.com', at: 1 }),
    msg('benjamin@biodynamics.com', { to: 'coree@biodynamics.com', cc: 'carin@biodynamics.com', at: 2 })
  ] };
  assert.strictEqual(inferStatus(convo), 'waiting_on_other');
});

check('newsletters are still fyi, never continued', () => {
  const convo = { messages: [
    msg('benjamin@biodynamics.com', { to: 'list@x.org', cc: 'a@x.org, b@x.org', at: 1 }),
    msg('newsletter@x.org', { to: 'list@x.org', cc: 'a@x.org, b@x.org', at: 2, subject: 'The weekly newsletter' })
  ] };
  assert.strictEqual(inferStatus(convo), 'fyi');
});

check('an empty conversation is unknown, not waiting', () => {
  assert.strictEqual(inferStatus({ messages: [] }), 'unknown');
});

// ── pooling evidence across mailboxes ────────────────────────────────────────
// The same thread can survive as two conversations (Workspace copy + personal
// copy). When he answers from the Workspace address, only that copy holds the
// reply, and the other keeps asking for what he has already sent.
check('a reply in one mailbox silences the copy in another', () => {
  const workspace = {
    conversationKey: '<abc@mail>', status: 'waiting_on_other',
    latestMessage: { subject: 'Re: Garden extract order delivery' },
    messages: [msg('andrea@urielpharmacy.com', { at: 1 }), msg('ben@heartspringgardens.org', { at: 2 })]
  };
  const personal = {
    conversationKey: 'gthread:bendavis354@gmail.com:123', status: 'waiting_on_ben',
    latestMessage: { subject: 'Garden extract order delivery' },
    messages: [msg('andrea@urielpharmacy.com', { at: 1 })]
  };
  reconcileThreadStatus([workspace, personal]);
  assert.strictEqual(personal.status, 'thread_continued', 'the personal copy stops nagging');
  assert.strictEqual(workspace.status, 'waiting_on_other', 'the answered copy is untouched');
});

check('a thread he has answered nowhere keeps asking', () => {
  const a = {
    status: 'waiting_on_ben', latestMessage: { subject: 'Re: payment processing protocols' },
    messages: [msg('coree@biodynamics.com', { at: 1 })]
  };
  const b = {
    status: 'waiting_on_ben', latestMessage: { subject: 'payment processing protocols' },
    messages: [msg('coree@biodynamics.com', { at: 1 })]
  };
  reconcileThreadStatus([a, b]);
  assert.strictEqual(a.status, 'waiting_on_ben');
  assert.strictEqual(b.status, 'waiting_on_ben');
});

check('reconciliation never promotes a thread to needing attention', () => {
  const answered = {
    status: 'waiting_on_other', latestMessage: { subject: 'Re: Demeter Reach Out!' },
    messages: [msg('ben@heartspringgardens.org', { at: 2 })]
  };
  const fyi = {
    status: 'fyi', latestMessage: { subject: 'Demeter Reach Out!' },
    messages: [msg('sarah@demeter-usa.org', { at: 1 })]
  };
  reconcileThreadStatus([answered, fyi]);
  assert.strictEqual(fyi.status, 'fyi', 'only waiting_on_ben is ever downgraded');
});

check('short subjects never pool, since they collide across threads', () => {
  const a = { status: 'waiting_on_ben', latestMessage: { subject: 'Hi' }, messages: [msg('x@y.com', { at: 1 })] };
  const b = { status: 'waiting_on_other', latestMessage: { subject: 'Hi' }, messages: [msg('ben@heartspringgardens.org', { at: 2 })] };
  reconcileThreadStatus([a, b]);
  assert.strictEqual(a.status, 'waiting_on_ben', 'an unrelated "Hi" must not be silenced');
});

// ── Ben reads in one account and answers from another ────────────────────────
// 12/25: mail read in the personal inbox, answered from Heartspring. The answer
// sat in its own conversation and the brief said it had not been sent.
const HS = 'ben@heartspringgardens.org', ME = 'bendavis354@gmail.com', BDA = 'benjamin@biodynamics.com';
const T0 = Date.parse('2026-12-18T18:06:00Z'), MIN = 60000, DAYS = 24 * 3600000;
let n = 0;
const mail = (box, from, to, at, o = {}) => ({
  sourceAccount: box, gmailMessageId: `m${++n}`, gmailThreadId: o.tid || `t-${box}`,
  rfcMessageId: o.id || '', references: o.refs || [], inReplyTo: o.re || '',
  from, to, cc: o.cc || '', subject: o.subject || 'Re: Meeting on our building project',
  snippet: o.snippet || `text ${from} ${at}`, internalDate: at, labelIds: o.labels || []
});
const run = msgs => groupConversations(dedupeMessages(msgs), BEN);
const HENRIKE = 'Henrike <henrike@natureinstitute.org>';

check('a Heartspring answer joins the thread read in the personal inbox', () => {
  const text = 'Yes, both times will work for me on January 4.';
  const [c, ...rest] = run([
    mail(ME, 'jeandavid@example.com', ME, T0 - DAYS, { snippet: 'older, personal only' }),
    mail(ME, HENRIKE, HS, T0, { snippet: text }),
    mail(HS, HENRIKE, HS, T0 + 4000, { snippet: text, id: '<h1@n>' }),
    mail(HS, `Ben <${HS}>`, HENRIKE, T0 + 137 * MIN, { id: '<b1@h>', re: '<h1@n>', refs: ['<h1@n>'], labels: ['SENT'] })
  ]);
  assert.strictEqual(rest.length, 0, 'one thread, not two');
  assert.strictEqual(c.messages.length, 3, 'the two copies count once');
  assert.strictEqual(c.status, 'waiting_on_other');
  assert.strictEqual(c.benAnswer.sourceAccount, HS);
  assert.ok(c.aliases.includes(`gthread:${ME}:t-${ME}`), 'still found under its personal key');
});

check('halves with no shared identity join on subject and correspondent', () => {
  const out = run([
    mail(ME, HENRIKE, ME, T0, { subject: 'Request' }),
    mail(HS, HS, HENRIKE, T0 + DAYS, { subject: 'Re: Request', id: '<b2@h>', labels: ['SENT'] })
  ]);
  assert.strictEqual(out.length, 1, 'short subjects too, since a correspondent must match');
  assert.strictEqual(out[0].status, 'waiting_on_other');
});

check('same subject, different people: never joined', () => {
  const out = run([
    mail(ME, 'Ann <ann@a.org>', ME, T0, { subject: 'Invoice' }),
    mail(HS, HS, 'bob@b.org', T0 + DAYS, { subject: 'Re: Invoice', id: '<b3@h>', labels: ['SENT'] })
  ]);
  assert.strictEqual(out.length, 2);
  assert.ok(out.some(c => c.status === 'waiting_on_ben'), "Ann's question stays open");
});

check('two candidate threads: left apart rather than guessed', () => {
  const out = run([
    mail(ME, HENRIKE, ME, T0, { subject: 'Invoice', tid: 'p1' }),
    mail(ME, HENRIKE, ME, T0 + DAYS, { subject: 'Invoice', tid: 'p2' }),
    mail(HS, HS, HENRIKE, T0 + 2 * DAYS, { subject: 'Re: Invoice', id: '<b4@h>', labels: ['SENT'] })
  ]);
  assert.strictEqual(out.length, 3);
});

check('a question asked after his answer is open again', () => {
  const ask = { status: 'waiting_on_ben', latestMessage: { subject: 'Re: Garden extract order', internalDate: 20 }, messages: [msg('andrea@urielpharmacy.com', { at: 20 })] };
  const old = { status: 'waiting_on_other', latestMessage: { subject: 'Re: Garden extract order', internalDate: 10 }, messages: [msg(HS, { to: 'andrea@urielpharmacy.com', at: 10 })] };
  reconcileThreadStatus([ask, old]);
  assert.strictEqual(ask.status, 'waiting_on_ben');
});

check('forwarding a question to himself or an outsider is not answering it', () => {
  for (const to of [ME, 'jonas@example.com']) {
    const [c] = run([
      mail(BDA, 'Coree <coree@biodynamics.com>', BDA, T0, { subject: 'Budget question', id: '<c1@b>' }),
      mail(BDA, BDA, to, T0 + MIN, { subject: 'Fwd: Budget question', id: '<c2@b>', refs: ['<c1@b>'], labels: ['SENT'] })
    ]);
    assert.strictEqual(c.status, 'waiting_on_ben', `forward to ${to}`);
    assert.strictEqual(c.benAnswer, null);
  }
});

check('copies match despite dropped dots, entities and invisible padding', () => {
  const out = dedupeMessages([
    mail(BDA, 'John <john.bloom@x.org>', BDA, T0, { id: '<j@x>', snippet: 'I can&#39;t make it\u034f \u200c \ufeff on Wednesday' }),
    mail(ME, 'johnbloom@x.org', BDA, T0 + 3 * MIN, { snippet: "I can't make it on Wednesday" })
  ]);
  assert.strictEqual(out.length, 1);
});

check('identical short replies in one mailbox stay separate messages', () => {
  const out = dedupeMessages([
    mail(BDA, 'Carin <carin@b.org>', BDA, T0, { id: '<y1@b>', snippet: 'Yes!' }),
    mail(BDA, 'Carin <carin@b.org>', BDA, T0 + MIN, { id: '<y2@b>', snippet: 'Yes!' }),
    mail(ME, 'Carin <carin@b.org>', BDA, T0, { snippet: 'Yes!' }),
    mail(ME, 'Carin <carin@b.org>', BDA, T0 + MIN, { snippet: 'Yes!' })
  ]);
  assert.strictEqual(out.length, 2, 'each pairs with its own copy');
});

check('ruben@ is not ben@, and a SENT alias is Ben', () => {
  const [a] = run([mail(HS, 'ruben@heartspringgardens.org', HS, T0, { id: '<r@h>' })]);
  assert.strictEqual(a.status, 'waiting_on_ben');
  const [b] = run([mail(HS, 'info@heartspringgardens.org', 'x@y.org', T0, { id: '<i@h>', labels: ['SENT'] })]);
  assert.strictEqual(b.status, 'waiting_on_other');
});

check("Ben's own addresses do not make a one-to-one thread a group", () => {
  const [c] = run([
    mail(HS, HS, HENRIKE, T0, { cc: ME, id: '<g1@h>', labels: ['SENT'] }),
    mail(HS, HENRIKE, HS, T0 + MIN, { cc: ME, id: '<g2@n>', refs: ['<g1@h>'] })
  ]);
  assert.strictEqual(c.status, 'waiting_on_ben');
});

check('a donor writing back on a receipt thread waits on Ben; marketing does not', () => {
  const subject = 'Your donation receipt';
  const [c] = run([
    mail(HS, HS, 'barbara@mac.com', T0, { subject, id: '<d1@h>', labels: ['SENT'] }),
    mail(HS, 'barbara@mac.com', HS, T0 + MIN, { subject: `Re: ${subject}`, id: '<d2@h>', refs: ['<d1@h>'] })
  ]);
  assert.strictEqual(c.status, 'waiting_on_ben');
  assert.strictEqual(run([mail(ME, 'SoFi <SoFi@m.sofi.org>', ME, T0, { subject: 'Loans' })])[0].status, 'fyi');
});

// ── things that arrive after his answer ──────────────────────────────────────
const answered = (extra, cc = '') => run([
  mail(HS, 'Ann <ann@a.org>', HS, T0, { subject: 'Plan', id: '<p1@a>', cc }),
  mail(HS, HS, 'ann@a.org', T0 + MIN, { subject: 'Re: Plan', id: '<p2@h>', refs: ['<p1@a>'], cc, labels: ['SENT'] }),
  mail(HS, extra.from || 'ann@a.org', extra.to || HS, T0 + 9 * MIN, { subject: extra.subject || 'Re: Plan', id: '<p3@a>', refs: ['<p1@a>', '<p2@h>'], cc, snippet: extra.text })
])[0].status;

check('a reaction, out-of-office or RSVP does not reopen an answered thread', () => {
  assert.strictEqual(answered({ text: '❤️ Ann Lee reacted via Gmail On Fri, Dec 18, 2026 Ben wrote' }), 'waiting_on_other');
  assert.strictEqual(answered({ subject: 'Automatic reply: Plan', text: 'I am away' }), 'waiting_on_other');
  assert.strictEqual(run([mail(HS, 'ann@a.org', HS, T0, { subject: 'Accepted: Plan @ Thu Dec 17', id: '<v@a>' })])[0].status, 'fyi');
  assert.strictEqual(answered({ text: 'I reacted badly to that, can we talk?' }), 'waiting_on_ben');
});

check('in a group, a direct question to Ben reopens it; chatter does not', () => {
  const cc = 'bob@b.org';
  const after = text => answered({ from: 'bob@b.org', text }, cc);
  assert.strictEqual(after('Ben, can you send me the budget by Friday?'), 'waiting_on_ben');
  assert.strictEqual(after('Hi Ben, thanks. Is Monday still good?'), 'waiting_on_ben');
  assert.strictEqual(after('Ann, shall we bring the chairs?'), 'thread_continued');
  assert.strictEqual(after('Agree with Ben! On Fri, Dec 18, 2026 Ben Davis wrote: ok?'), 'thread_continued');
});

check('a separate new email is offered as a possible answer, never as proof', () => {
  const all = run([
    mail(ME, 'ann@a.org', ME, T0, { subject: 'Which dates?' }),
    mail(HS, HS, 'ann@a.org', T0 + DAYS, { subject: 'Dates for January', id: '<n1@h>', labels: ['SENT'] })
  ]);
  const open = all.find(c => c.status === 'waiting_on_ben');
  assert.strictEqual(possibleAnswer(open, all).subject, 'Dates for January');
});

console.log(`\n${passed} checks passed.`);
