/**
 * Checks for which account a thread or linked file opens in.
 * Run: node src/home-account.test.mjs
 */
import assert from 'node:assert';
import { driveFiles } from './gmail-api.mjs';
import { gmailThreadUrl, homeAccount, openAs, threadFiles, threadLinks } from './home-account.mjs';

const HS = 'ben@heartspringgardens.org', BDA = 'benjamin@biodynamics.com', ME = 'bendavis354@gmail.com';
const BEN = [ME, HS, BDA];
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const m = (from, to, o = {}) => ({ from, to, cc: o.cc || '', sourceAccount: o.box || ME, accountsSeen: o.seen, fromMe: !!o.me, files: o.files });
const home = (...messages) => homeAccount({ messages, benAnswer: messages.findLast(x => x.fromMe) || null }, BEN);

check('work mail read in the personal inbox belongs to the work account', () => {
  assert.strictEqual(home(m('coree@biodynamics.com', BDA)), BDA);
  assert.strictEqual(home(m('phil@example.com', ME)), ME);
});

check('answering from the wrong account does not move the thread', () => {
  assert.strictEqual(home(m('coree@biodynamics.com', BDA), m(ME, 'coree@biodynamics.com', { me: true })), BDA);
});

check('sent to several of his addresses: where he answered, then the sender\'s organisation, then work', () => {
  const both = `${HS}, ${BDA}, ${ME}`;
  assert.strictEqual(home(m('x@y.org', both), m(HS, 'x@y.org', { me: true })), HS);
  assert.strictEqual(home(m('dorothy@biodynamics.com', both)), BDA);
  assert.strictEqual(home(m('x@y.org', `${ME}, ${HS}`)), HS);
});

check('a direct address outranks a copy, and list mail follows its work mailbox', () => {
  assert.strictEqual(home(m('x@y.org', ME, { cc: HS })), ME);
  assert.strictEqual(home(m('x@y.org', 'board@biodynamics.com', { seen: [ME, BDA] })), BDA);
});

check('opens in the home account and keeps the personal copy', () => {
  const c = { messages: [m('coree@biodynamics.com', BDA)] };
  const l = threadLinks(c, { [ME]: 'p1', [BDA]: 'b1' }, BEN);
  assert.deepStrictEqual([l.viewThreadAccount, l.viewThreadId, l.copyThreadId, l.missingFrom], [BDA, 'b1', 'p1', '']);
});

check('never pairs one mailbox with another mailbox\'s thread id', () => {
  const l = threadLinks({ messages: [m('coree@biodynamics.com', BDA)] }, { [ME]: 'p1' }, BEN);
  assert.deepStrictEqual([l.viewThreadAccount, l.viewThreadId, l.missingFrom], [ME, 'p1', BDA]);
});

check('work links ask for the right sign-in; personal links stay direct', () => {
  const u = new URL(gmailThreadUrl(BDA, 'b1'));
  assert.strictEqual(u.host, 'accounts.google.com');
  assert.strictEqual(u.searchParams.get('Email'), BDA);
  const next = new URL(u.searchParams.get('continue'));
  assert.strictEqual(next.searchParams.get('authuser'), BDA);
  assert.strictEqual(next.hash, '#all/b1');
  assert.strictEqual(new URL(gmailThreadUrl(ME, 'p1')).host, 'mail.google.com');
  assert.strictEqual(new URL(new URL(openAs(HS, 'https://drive.google.com/open?id=abc')).searchParams.get('continue')).searchParams.get('id'), 'abc');
});

const html = h => ({ mimeType: 'text/html', body: { data: Buffer.from(h).toString('base64url') } });
const ID = '1AbCdEfGhIjKlMnOpQrStUv';
check('finds linked files by name and ignores look-alike hosts', () => {
  const files = driveFiles(html(`<a href="https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing&amp;ouid=1"><b>2027 Budget</b></a>
    <a href="https://docs.google.com/spreadsheets/d/${ID}/edit">Open</a><a href="https://docs.google.com/abuse?id=${ID}xyz">Report</a><a href="https://docs.google.com.evil.io/d/${ID}/edit">Budget</a>`));
  assert.deepStrictEqual(files, [{ id: ID, url: `https://docs.google.com/spreadsheets/d/${ID}/edit`, title: '2027 Budget' }]);
});

check('a file opens as the account it was sent to', () => {
  const files = [{ id: ID, url: 'https://docs.google.com/x', title: 'Budget' }];
  const [f] = threadFiles({ messages: [m('coree@biodynamics.com', BDA, { files })] }, BEN);
  assert.strictEqual(f.account, BDA);
});

console.log(`\n${passed} checks passed.`);
