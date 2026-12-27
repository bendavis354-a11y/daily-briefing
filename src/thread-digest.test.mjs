/**
 * Checks for the analysis digest and the "Ben has not answered" fact check.
 * Run: node src/thread-digest.test.mjs
 */
import assert from 'node:assert';
import { groupConversations } from './continuity.mjs';
import { fetchWithTimeout, listMessageIds, visibleText } from './gmail-api.mjs';
import { answerIndex, buildDigest, contradictions, lookupIds } from './thread-digest.mjs';

const NOW = new Date('2026-12-25T21:00:00Z');
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

const HS = 'ben@heartspringgardens.org';
const convos = groupConversations([
  { sourceAccount: HS, gmailMessageId: '1', gmailThreadId: 'hs1', rfcMessageId: '<a@n>', from: 'Henrike <h@n.org>', to: HS, subject: 'Building project', snippet: 'Both work', internalDate: Date.parse('2026-12-18T18:06:00Z'), labelIds: [], gmailThreadIdByAccount: { 'bendavis354@gmail.com': 'p1' } },
  { sourceAccount: HS, gmailMessageId: '2', gmailThreadId: 'hs1', rfcMessageId: '<b@h>', references: ['<a@n>'], from: HS, to: 'h@n.org', subject: 'Re: Building project', body: 'I am confirming Monday, January 4th.', internalDate: Date.parse('2026-12-18T20:23:00Z'), labelIds: ['SENT'] }
], [HS]);
const answers = answerIndex(convos);
const storylines = { g: { id: 'greenhouse', title: 'Greenhouse', status: 'action_required', memory: 'Confirmation not seen', lastBriefedAt: '2026-12-24T21:00:00Z', conversationKeys: ['gthread:bendavis354@gmail.com:p1'] } };

check('the sentence that ran on 12/25 is rejected, with his answer quoted', () => {
  const brief = { items: [], otherDevelopments: [{ text: "Greenhouse meeting Mon 4/1 17:00: Ben's confirmation still not seen.", viewThreadId: 'p1' }] };
  const [hit] = contradictions(brief, answers);
  assert.ok(hit.answer.text.includes('January 4th'));
  assert.strictEqual(hit.answer.account, HS);
});

check('others being silent, and unrelated threads, are left alone', () => {
  const brief = { items: [{ id: 'x', development: "Koch's estimate unanswered since Ben's 18/12 email.", conversationKeys: ['<a@n>'] }],
    otherDevelopments: [{ text: "Ben's reply not seen.", viewThreadId: 'other' }, { text: "Ben's reply not seen.", viewThreadId: 'p1', checkedReply: true }] };
  assert.strictEqual(contradictions(brief, answers).length, 0);
});

check('a storyline finds its thread by the personal key and shows the answer', () => {
  const md = buildDigest(convos, { storylines, now: NOW, lastBriefAt: 0 });
  assert.match(md, /### greenhouse[\s\S]*Ben last wrote Fri, Dec 18.*from ben@heartspringgardens\.org: I am confirming Monday/);
});

check('only header ids of open work are looked up', () => {
  const ids = lookupIds([{ status: 'open', conversationKey: '<t@x>' }, { status: 'completed', conversationKey: '<d@x>' }, { conversationKey: 'imsg:1' }], storylines, NOW);
  assert.deepStrictEqual(ids, ['<t@x>']);
});

check('quoted history is dropped from replies and kept in forwards', () => {
  assert.strictEqual(visibleText('Yes, Monday.\n\nOn Fri, Dec 18, 2026 at 1:06 PM Henrike <\nh@n.org> wrote:\n> Both work'), 'Yes, Monday.');
  assert.match(visibleText('FYI\n---------- Forwarded message ---------\nFrom: A\nDate: B\n\nFuneral Saturday'), /Funeral Saturday/);
});

// The daily run and the ten-minute refresh share one Gmail quota per user.
const replies = (...codes) => { const calls = []; return { calls, fetcher: async () => { const [status, text] = codes[calls.length]; calls.push(status); return new Response(text, { status }); } }; };
const limited = replies([403, '{"reason":"rateLimitExceeded"}'], [429, ''], [200, 'ok']);
assert.strictEqual((await fetchWithTimeout('u', {}, { waits: [1, 1, 1], fetcher: limited.fetcher })).status, 200);
const refused = replies([403, 'insufficient scope'], [200, 'ok']);
assert.strictEqual((await fetchWithTimeout('u', {}, { waits: [1, 1], fetcher: refused.fetcher })).status, 403);
assert.strictEqual(refused.calls.length, 1);
check('rate limits are waited out, real refusals are not retried', () => {});

// A search that Gmail cuts short says so; one that ends exactly at the limit does not.
const realFetch = globalThis.fetch;
try {
  for (const [total, capped] of [[250, []], [251, [250]], [40, []]]) {
    globalThis.fetch = async url => {
      const from = Number(url.searchParams.get('pageToken') || 0), to = Math.min(total, from + Number(url.searchParams.get('maxResults')));
      return Response.json({ messages: Array.from({ length: to - from }, (_, i) => ({ id: `${from + i}` })), ...(to < total && { nextPageToken: `${to}` }) });
    };
    const seen = [];
    const ids = await listMessageIds({ accessToken: 'x', query: 'q', onCapped: max => seen.push(max) });
    assert.deepStrictEqual([ids.length, seen], [Math.min(total, 250), capped], `${total} messages`);
  }
} finally { globalThis.fetch = realFetch; }
passed++; console.log('  ok  a search cut short at the limit is reported');

check('a balance that is outstanding, or a question of his nobody answered, is not his silence', () => {
  const answers = [{ key: '<x>', aliases: [], threadIds: [], benSpokeLast: true, at: '', account: '', text: '' }];
  const claims = text => contradictions({ items: [{ id: 'x', development: text, conversationKeys: ['<x>'] }] }, answers).length;
  assert.strictEqual(claims('Ben told Koch the outstanding balance would be paid before year-end.'), 0);
  assert.strictEqual(claims('Ben\'s Dec 22 question about the slip has no answer.'), 0);
  assert.strictEqual(claims('Ben has not answered Koch.'), 1);
  assert.strictEqual(claims('Ben\'s confirmation still not seen.'), 1);
  assert.strictEqual(claims('Ben\'s reply is outstanding.'), 1);
});

console.log(`\n${passed} checks passed.`);
