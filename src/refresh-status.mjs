/**
 * Background fact refresh.
 *
 * The briefing is written once a day at 5pm. Its analysis stays true all
 * evening — a Thursday call is still on Thursday — but its facts rot the moment
 * Ben answers something. This job re-reads the mailboxes every few minutes and
 * publishes just the volatile part, encrypted, next to the page. The page's
 * refresh button pulls it and reconciles in place.
 *
 * Deliberately NOT an agent run. It is plain deterministic code: scan, group,
 * infer status. It can say "this thread now has his reply on it" and "four
 * messages arrived since the brief was written". It cannot say whether any of
 * that matters — judgement stays with the daily run.
 *
 * Only the Workspace mailboxes are readable here, since the personal account's
 * consumer OAuth token expires weekly and needs an agent session holding the
 * Gmail connector. That covers less than it sounds: status is pooled per thread
 * (see groupConversations), so a reply sent from a Workspace address also
 * settles the personal copy of the same thread.
 *
 * It also looks for signs that an action the brief asked for has been done, using
 * the watch list the brief left in memory (proof.mjs): the same mailboxes, the
 * calendars they can see, and the texts the Mac last sent.
 *
 * Writes `status.enc` to the deploy branch, in the same BAS1 container as
 * state.enc, under the same key — so the password Ben has already typed opens
 * it with no second prompt.
 *
 * Commits only when the facts actually changed. Run this often and most
 * runs are a no-op; committing each one would add tens of thousands of commits
 * a year to a repo whose whole job is to hold three small files.
 *
 * Usage: node src/refresh-status.mjs [--dry-run <file>]   a dry run publishes
 * nothing and writes the facts, unencrypted, to <file>; keep that out of the repo.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { scanConfiguredMailboxes } from './gmail-api.mjs';
import { loadAccounts, oauthAccounts } from './accounts.mjs';
import { readUpcoming } from './calendar-api.mjs';
import { loadImessageExport } from './imessage-store.mjs';
import { displayName } from './refs.mjs';
import { wroteTo } from './tasks.mjs';
import { unescapeHtml } from './thread-digest.mjs';
import { checkWatch, gatherEvidence, needsCalendar } from './proof.mjs';
import { dedupeMessages, groupConversations, reconcileThreadStatus } from './continuity.mjs';
import { encryptState, decryptState, loadDurableState, STATE_BRANCH } from './state-store.mjs';

export const STATUS_FILE = 'status.enc';
const WT = '/tmp/briefing-status-wt';
const git = (args, opts = {}) => execFileSync('git', args, { stdio: 'pipe', ...opts }).toString();

/**
 * The payload the page reconciles against. Kept to what the browser needs:
 * every scanned thread's current standing, plus enough to describe anything
 * that arrived since the brief was written. The page decides what is new,
 * because it is the only side that knows what it is already showing.
 */
/**
 * The last few messages of a thread, so the page can show in a story what was said
 * after the brief was written. A count and not a time window: messages that aged
 * out by themselves would look like a change and be committed for nothing.
 */
function lastMessages(convo) {
  return (convo.messages || []).filter(m => m.internalDate).slice(-4).map(m => {
    const text = String(m.body || unescapeHtml(m.snippet)).replace(/\s+/g, ' ').trim();
    return { at: new Date(m.internalDate).toISOString(), me: Boolean(m.fromMe), from: m.fromMe ? '' : displayName(m.from), text: text.length > 600 ? `${text.slice(0, 600).trimEnd()}…` : text };
  });
}

export function buildStatusPayload(conversations, now = new Date(), { done = [], texts = [], briefAt = '' } = {}) {
  const threads = conversations.map(c => {
    const latest = c.latestMessage || {};
    return {
      key: c.conversationKey,
      // Other names for this thread, newest last: the brief may know it by one.
      aliases: (c.aliases || []).filter(k => k !== c.conversationKey).slice(-40),
      answeredAt: c.benAnsweredAt ? new Date(c.benAnsweredAt).toISOString() : '',
      account: latest.sourceAccount || '',
      status: c.status,
      latestFromMe: !!latest.fromMe,
      latestDate: latest.internalDate ? new Date(latest.internalDate).toISOString() : '',
      sender: String(latest.from || '').slice(0, 120),
      subject: String(latest.subject || '').slice(0, 200),
      threadId: latest.gmailThreadId || '',
      last: lastMessages(c)
    };
  });
  threads.sort((a, b) => String(a.key).localeCompare(String(b.key)));

  // When he last wrote in each chat. Kept apart from the mail threads: a text is
  // not new mail, and the classic page reads only those.
  const chats = {};
  for (const m of texts) {
    const at = m.is_from_me && Date.parse(m.date);
    const key = `imsg:${m.chat_id || m.handle || 'unknown'}`;
    if (at && at > Date.parse(chats[key] || 0)) chats[key] = new Date(at).toISOString();
  }
  // One person can have several chats, so his last text to each person counts too.
  for (const [name, at] of wroteTo(texts)) chats[`imsg:name:${name}`] = new Date(at).toISOString();
  // A calendar proof carries the time it was noticed, which is new every run, so
  // the hash leaves the times out.
  const proven = [...done].sort((a, b) => a.id.localeCompare(b.id)).map(d => ({ ...d, at: new Date(d.at).toISOString() }));

  // Hash the facts, not the envelope: generatedAt changes every run and the
  // ciphertext changes with every salt, so neither can answer "did anything
  // actually change?".
  const contentHash = crypto.createHash('sha256')
    .update(JSON.stringify([threads, chats, proven.map(({ at, ...d }) => d), briefAt])).digest('hex').slice(0, 32);

  return { version: 1, generatedAt: now.toISOString(), contentHash, briefAt, threads, chats, done: proven };
}

/** The contentHash of what is already published, or null. */
function publishedHash(cwd) {
  try {
    execFileSync('git', ['fetch', 'origin', STATE_BRANCH], { cwd, stdio: 'pipe' });
    const buf = execFileSync('git', ['show', `origin/${STATE_BRANCH}:${STATUS_FILE}`], {
      cwd, maxBuffer: 32 * 1024 * 1024
    });
    return decryptState(buf, undefined, STATUS_FILE).contentHash || null;
  } catch {
    return null;
  }
}

function publish(payload) {
  try { git(['worktree', 'remove', '--force', WT]); } catch {}
  git(['worktree', 'add', '--detach', WT, `origin/${STATE_BRANCH}`]);
  fs.writeFileSync(`${WT}/${STATUS_FILE}`, encryptState(payload));
  git(['-C', WT, 'add', STATUS_FILE]);
  git(['-C', WT, 'commit', '-m', `Fact refresh ${payload.generatedAt}`]);
  git(['-C', WT, 'push', 'origin', `HEAD:refs/heads/${STATE_BRANCH}`]);
  try { git(['worktree', 'remove', '--force', WT]); } catch {}
}

/**
 * What the last brief asked for that now looks done. Extra, so whatever goes wrong
 * here is reported and the mail facts are published without it.
 */
async function findDone({ watch = [], conversations, texts, accounts, benEmails, now }) {
  try {
    if (!watch.length) return [];
    const calendar = needsCalendar(watch)
      ? await readUpcoming({ accounts: oauthAccounts(accounts), clientId: process.env.GOOGLE_OAUTH_CLIENT_ID, clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET, benEmails, now })
      : {};
    const done = checkWatch(watch, gatherEvidence({ conversations, texts, ...calendar, now }));
    console.log(`Watching ${watch.length} actions: ${done.filter(d => d.sure).length} done, ${done.filter(d => !d.sure).length} to confirm`);
    return done;
  } catch (err) {
    console.warn(`WARN could not look for finished actions: ${err.message}`);
    return [];
  }
}

async function main() {
  const dryRun = process.argv.indexOf('--dry-run') > 0 && process.argv[process.argv.indexOf('--dry-run') + 1];
  const now = new Date();
  const accounts = loadAccounts();
  const benEmails = accounts.map(a => a.email.toLowerCase());
  if (!benEmails.length) throw new Error('GMAIL_ACCOUNTS_JSON is empty');

  const results = await scanConfiguredMailboxes({ bodies: true });
  const messages = results.flatMap(r => r.messages);
  console.log(`Scanned ${messages.length} messages from ${results.length} mailbox(es)`);

  const conversations = reconcileThreadStatus(
    groupConversations(dedupeMessages(messages), benEmails)
  );
  const sent = loadImessageExport({ now });
  const texts = sent.status === 'fresh' ? sent.data.messages || [] : [];
  let memory = {};
  try { memory = loadDurableState(); } catch (err) { console.warn(`WARN memory could not be read: ${err.message}`); }
  const done = await findDone({ watch: memory.watch, conversations, texts, accounts, benEmails, now });
  const payload = buildStatusPayload(conversations, now, { done, texts, briefAt: memory.lastBrief?.writtenAt || '' });
  const waiting = payload.threads.filter(t => t.status === 'waiting_on_ben').length;
  console.log(`${payload.threads.length} threads, ${waiting} awaiting Ben, hash=${payload.contentHash}`);

  if (dryRun) {
    fs.writeFileSync(dryRun, JSON.stringify(payload, null, 2));
    console.log(`Dry run: nothing published, facts written to ${dryRun}`);
    return;
  }

  const prior = publishedHash(process.cwd());
  if (prior === payload.contentHash) {
    console.log('Facts unchanged since the last publish — nothing to do.');
    return;
  }

  publish(payload);
  console.log(`Published ${STATUS_FILE} (was ${prior || 'absent'})`);
}

// Importable for tests; only scans when run directly.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error(`Fact refresh failed: ${err.message}`);
    process.exit(1);
  });
}
