import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getAccessToken } from './google-auth.mjs';
import { oauthAccounts, loadAccounts } from './accounts.mjs';
import { canonAddress } from './continuity.mjs';
import { linksInMail } from './links.mjs';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const HEADERS = [
  'Message-ID',
  'References',
  'In-Reply-To',
  'From',
  'To',
  'Cc',
  'Subject',
  'Date',
  'Delivered-To',
  'X-Original-To',
  'Reply-To'
];

export async function scanConfiguredMailboxes({ bodies = false, lookup = [], days = 2, unansweredDays = 0 } = {}) {
  const accounts = loadAccounts();
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const results = [];

  // Only OAuth mailboxes are scanned here. Connector accounts (consumer gmail.com
  // with a weekly-expiring token) are read by the agent and merged separately via
  // loadConnectorMessages(), so a dead personal token can never halt the scan.
  for (const account of oauthAccounts(accounts)) {
    results.push(await scanMailbox({ account, clientId, clientSecret, bodies, lookup, days, unansweredDays }));
  }

  return results;
}

/**
 * Load personal-mailbox messages the agent fetched through the Gmail connector
 * and dumped to a JSON file (path in CONNECTOR_MESSAGES_FILE). Normalizes the
 * connector's field names to the pipeline message shape. Connector messages have
 * no RFC822 headers, so rfcMessageId/references/inReplyTo are empty and
 * continuity falls back to Gmail thread ids + content keys.
 *
 * Accepts, per file: { sourceAccount, messages: [ { id, threadId, sender,
 * toRecipients, ccRecipients, subject, snippet, date, labelIds } ] }, a bare
 * array of such messages, or a connector result saved as it came back
 * ({ threads: [ { messages } ] } or a single { id, messages } thread).
 *
 * CONNECTOR_MESSAGES_FILE may be one file, a comma-separated list, or a
 * directory of .json files. Saving results as-is beats retyping them. `more` holds what
 * did not come from a file: the mailboxes in mailboxes.mjs.
 */
export function loadConnectorMessages(filePath = process.env.CONNECTOR_MESSAGES_FILE, defaultAccount = loadAccounts()[0].email, more = []) {
  if (!filePath && !more.length) return Object.assign([], { incomplete: [] });
  const files = String(filePath || '').split(',').map(f => f.trim()).filter(Boolean).flatMap(f =>
    existsSync(f) && statSync(f).isDirectory()
      ? readdirSync(f).filter(n => n.endsWith('.json')).sort().map(n => join(f, n))
      : [f]);

  const byId = new Map(), partial = new Map(), bodies = new Map();
  for (const file of [...files, ...more]) {
    let raw;
    try {
      raw = typeof file === 'string' ? JSON.parse(readFileSync(file, 'utf8')) : file;
    } catch (err) {
      console.warn(`Connector messages unavailable (${file}): ${err.message}`);
      continue;
    }
    const account = raw.sourceAccount || defaultAccount;
    // The words of one message in Outlook, read apart from it (microsoft.mjs).
    for (const [uri, text] of Object.entries(raw.bodies || {})) bodies.set(uri, text);
    const lists = Array.isArray(raw) ? [raw] : raw.threads ? raw.threads.map(t => t.messages || []) : [raw.messages || []];
    for (const m of lists.flat()) {
      const next = normalizeConnectorMessage(m, account), key = next.gmailMessageId ? `${next.sourceAccount} ${next.gmailMessageId}` : `anon-${byId.size}`;
      const prior = byId.get(key);
      // Search previews carry no body; the full thread does. Keep the fuller one.
      byId.set(key, prior && !next.body ? prior : next);
    }
    for (const t of raw.threads || (raw.messageCount ? [raw] : [])) {
      if (t.messageCount) partial.set(t.id, Math.max(partial.get(t.id) || 0, t.messageCount));
    }
  }

  const messages = [...byId.values()];
  for (const m of messages) if (m.uri && bodies.has(m.uri)) m.body = visibleText(bodies.get(m.uri));
  // Search previews stop at five messages a thread, and the one left out can be
  // {{NAME}}'s own answer. The caller learns which are short; see personalToRead.
  const short = [];
  for (const [threadId, count] of partial) {
    const have = messages.filter(m => m.gmailThreadId === threadId).length;
    if (have < count) short.push(threadId);
  }
  // On the list itself, so that callers who only want messages are not disturbed.
  return Object.assign(messages, { incomplete: short });
}

/**
 * Personal threads the agent should read in full, as thread ids. The work accounts
 * are scanned whole, and much of his personal mail is a copy of theirs, so what is
 * left is mail only the personal mailbox has: threads the search cut short, and new
 * ones of which it gave only the first words. Bulk mail is not worth a call.
 */
export function personalToRead(conversations, incomplete, since, isBulk) {
  const short = new Set(incomplete || []);
  const ids = new Set();
  for (const c of conversations) {
    // What a helper or an address says about itself came in full. Outlook gives the id, and only the first words.
    if (isBulk(c) || c.messages.some(m => m.rfcMessageId && !m.live)) continue;
    const fresh = m => m.internalDate > since;
    for (const m of c.messages) if (m.live) { if (m.uri && fresh(m) && (!m.body || m.body.length < 260)) ids.add(m.uri); } else if (m.gmailThreadId && ((short.has(m.gmailThreadId) && c.messages.some(fresh)) || (!m.body && fresh(m)))) ids.add(m.gmailThreadId);
  }
  return [...ids];
}

/** The connector gives an address and, apart from it, the name that goes with it. */
function named(from, names) {
  const name = !from.includes('<') && (names || []).find(n => canonAddress(n.emailAddress) === canonAddress(from))?.displayName;
  return name && !name.includes('@') ? `"${name.replace(/["<>]/g, '')}" <${from}>` : from;
}

export function normalizeConnectorMessage(m, defaultAccount = '') {
  const list = v => (Array.isArray(v) ? v.join(', ') : String(v || ''));
  const ms = m.internalDate
    ? Number(m.internalDate)
    : (m.date ? Date.parse(m.date) || null : null);

  return {
    sourceAccount: (m.sourceAccount || defaultAccount || '').toLowerCase(),
    gmailMessageId: m.id || m.gmailMessageId || '',
    gmailThreadId: m.threadId || m.gmailThreadId || '',
    labelIds: m.labelIds || [],
    snippet: m.snippet || '',
    internalDate: ms,
    // Gmail's connection never gives these. A helper does, and Outlook the first.
    rfcMessageId: normalizeMessageId(m.messageId),
    references: parseReferences(m.references),
    inReplyTo: normalizeMessageId(m.inReplyTo),
    from: named(m.from || m.sender || '', m.addressDisplayNames),
    to: m.to || list(m.toRecipients),
    cc: m.cc || list(m.ccRecipients),
    subject: m.subject || '',
    date: m.date || '',
    deliveredTo: '',
    originalTo: '',
    replyTo: m.replyTo || '',
    body: visibleText(m.body || m.plaintextBody || ''),
    attachments: (m.attachments || []).map(a => a.filename || a.name || '').filter(Boolean),
    ...(m.link && { openAt: m.link }), ...(m.uri && { uri: m.uri }), ...(m.live && { live: true }), ...(m.files && { files: m.files }),
    links: linksInMail({ html: m.htmlBody || '', text: m.body || m.plaintextBody || '', from: m.from || m.sender || '' })
  };
}

/**
 * Read a mailbox: everything new in two days plus {{NAME}}'s sent mail for two weeks.
 *
 * Each hit pulls in its WHOLE thread. The two-week window covers only what he
 * sent, so on its own it returned his answers without the questions, and an
 * answer with no question could not be matched to the copy in another inbox.
 *
 * `unansweredDays` also reads inbox mail that old. Without it a message {{NAME}} had
 * not answered within two days dropped out of the brief as if it were settled.
 * Promotions are skipped, and anything he archived is taken as dealt with.
 *
 * `lookup` lists Message-IDs of older threads something still depends on (open
 * action items, live storylines). Those come back marked `backfill`: evidence
 * for "has he answered?", never fresh traffic.
 */
export async function scanMailbox({ account, clientId, clientSecret, bodies = false, lookup = [], days = 2, unansweredDays = 0 }) {
  const refreshToken = process.env[account.refreshTokenEnv];
  const accessToken = await getAccessToken({ clientId, clientSecret, refreshToken });
  const threadIds = new Set();
  const queries = [`newer_than:${days}d`, 'in:sent newer_than:14d'];
  if (unansweredDays) queries.push(`in:inbox newer_than:${unansweredDays}d -category:promotions -category:social`);
  for (const query of queries) {
    const onCapped = max => console.warn(`WARN ${account.email}: more than ${max} messages match "${query}", and the oldest were not read. Say so in the brief`);
    for (const msg of await listMessageIds({ accessToken, query, max: 250, onCapped })) threadIds.add(msg.threadId);
  }

  const older = new Set();
  await mapLimit(lookup, 8, async rfcId => {
    const query = `rfc822msgid:${String(rfcId).replace(/[<>\s"]/g, '')}`;
    try {
      for (const msg of await listMessageIds({ accessToken, query, max: 1 })) {
        if (!threadIds.has(msg.threadId)) older.add(msg.threadId);
      }
    } catch (err) {
      console.warn(`Lookup skipped for one older thread in ${account.email}: ${err.message.slice(0, 120)}`);
    }
  });

  // Bounded concurrency: fetching one by one can exceed the agent's command
  // timeout and make the whole run appear hung.
  const threads = await mapLimit([...threadIds, ...older], 8, id =>
    getThreadMessages({ accessToken, id, sourceAccount: account.email, bodies })
  );
  const messages = threads.flat().map(m => (older.has(m.gmailThreadId) ? { ...m, backfill: true } : m));

  return { account, accessToken, messages };
}

/** Every sent or received message of one thread. Drafts are not replies. */
export async function getThreadMessages({ accessToken, id, sourceAccount, bodies = false }) {
  const url = new URL(`${GMAIL}/threads/${id}`);
  url.searchParams.set('format', bodies ? 'full' : 'metadata');
  if (!bodies) for (const header of HEADERS) url.searchParams.append('metadataHeaders', header);

  const res = await fetchWithTimeout(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (res.status === 404) return []; // deleted between the listing and now
  if (!res.ok) throw new Error(`Gmail get thread failed: ${res.status} ${await res.text()}`);

  const skip = ['DRAFT', 'TRASH', 'SPAM'];
  return ((await res.json()).messages || [])
    .filter(m => !(m.labelIds || []).some(l => skip.includes(l)))
    .map(m => normalizeApiMessage(m, sourceAccount));
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

// Per-request timeout so a blocked or blackholed connection fails loudly
// instead of hanging the pipeline indefinitely.
const FETCH_TIMEOUT_MS = 30000;
/**
 * Gmail allows each user a fixed budget per minute, and the daily run and the
 * ten-minute refresh draw on the same one. When they coincide, wait for the
 * window to roll over rather than failing the run. Google reports this as 429
 * or as 403 with a rate-limit reason; any other 403 is a real refusal.
 */
export async function fetchWithTimeout(url, options = {}, { waits = [5000, 15000, 30000, 45000], fetcher = fetch } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetcher(url, { ...options, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.ok || attempt >= waits.length) return res;
    const limited = res.status === 429 || res.status >= 500 ||
      (res.status === 403 && /rateLimitExceeded|RATE_LIMIT_EXCEEDED/i.test(await res.clone().text()));
    if (!limited) return res;
    await new Promise(done => setTimeout(done, waits[attempt] * (1 + Math.random() / 4)));
  }
}

/**
 * Message ids matching a query, newest first, up to `max`. `onCapped` is called when
 * Gmail has more than that, so a full mailbox is not mistaken for a complete reading.
 */
export async function listMessageIds({ accessToken, query, max = 250, onCapped = () => {} }) {
  const out = [];
  let pageToken;

  while (out.length < max) {
    const url = new URL(`${GMAIL}/messages`);
    url.searchParams.set('q', query);
    url.searchParams.set('maxResults', String(Math.min(100, max - out.length)));
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetchWithTimeout(url, { headers: { authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`Gmail list failed: ${res.status} ${await res.text()}`);

    const json = await res.json();
    out.push(...(json.messages || []));
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }

  if (pageToken) onCapped(max);
  return out;
}

export async function getMessageMetadata({ accessToken, id, sourceAccount }) {
  const url = new URL(`${GMAIL}/messages/${id}`);
  url.searchParams.set('format', 'metadata');
  for (const header of HEADERS) url.searchParams.append('metadataHeaders', header);

  const res = await fetchWithTimeout(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Gmail get metadata failed: ${res.status} ${await res.text()}`);

  return normalizeApiMessage(await res.json(), sourceAccount);
}

function normalizeApiMessage(msg, sourceAccount) {
  const headers = Object.fromEntries((msg.payload?.headers || []).map(h => [h.name.toLowerCase(), h.value]));

  return {
    sourceAccount,
    gmailMessageId: msg.id,
    gmailThreadId: msg.threadId,
    labelIds: msg.labelIds || [],
    snippet: msg.snippet || '',
    internalDate: msg.internalDate ? Number(msg.internalDate) : null,
    rfcMessageId: normalizeMessageId(headers['message-id']),
    references: parseReferences(headers.references),
    inReplyTo: normalizeMessageId(headers['in-reply-to']),
    from: headers.from || '',
    to: headers.to || '',
    cc: headers.cc || '',
    subject: headers.subject || '',
    date: headers.date || '',
    deliveredTo: headers['delivered-to'] || '',
    originalTo: headers['x-original-to'] || '',
    replyTo: headers['reply-to'] || '',
    body: visibleText(extractPlainText(msg.payload)),
    attachments: attachmentNames(msg.payload),
    files: driveFiles(msg.payload),
    links: linksInMail({ html: findText(msg.payload, 'text/html'), text: findText(msg.payload, 'text/plain'), from: headers.from })
  };
}

/** Drive files a message links to, with the name shown on the link if it has one. */
export function driveFiles(payload) {
  const out = new Map();
  const add = (url, label) => {
    let u;
    try { u = new URL(url.replace(/&amp;/g, '&')); } catch { return; }
    if (!/^(docs|drive)\.google\.com$/.test(u.hostname) || /\/abuse\b/.test(u.pathname)) return;
    const id = (u.pathname.match(/\/(?:d|folders)\/([\w-]{15,})/) || [])[1] || u.searchParams.get('id');
    if (!id) return;
    const name = label.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const title = /^https?:|^(open|view|click here|here|link|reply)$/i.test(name) ? '' : name.slice(0, 90);
    const had = out.get(id);
    if (!had) out.set(id, { id, url: `${u.origin}${u.pathname}${u.pathname.includes(id) ? '' : `?id=${id}`}`, title });
    else if (!had.title) had.title = title;
  };
  for (const a of findText(payload, 'text/html').matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(a[1], a[2]);
  for (const m of findText(payload, 'text/plain').matchAll(/https:\/\/(?:docs|drive)\.google\.com\/[^\s<>")\]]+/g)) add(m[0], '');
  return [...out.values()];
}

function attachmentNames(part, out = []) {
  if (part?.filename && part.body?.attachmentId && !/^image\d*\.(png|jpe?g|gif)$/i.test(part.filename)) out.push(part.filename);
  for (const child of part?.parts || []) attachmentNames(child, out);
  return out;
}

/**
 * What the sender actually wrote: the quoted history below a reply is dropped,
 * so a thread's timeline shows each message once. Forwards keep theirs, since
 * there the quoted part IS the message.
 */
export function visibleText(text, maxChars = 4000) {
  const full = String(text || '').replace(/\r\n/g, '\n');
  const cut = [
    /^[ \t>]*On [^\n]{5,120}(?:\n[^\n]{0,120}){0,2}?wrote:[ \t]*$/m,
    /^[ \t]*-{2,}\s*Original Message\s*-{2,}/mi,
    /^_{10,}\s*\n\s*From:/m,
    /^From: [^\n]+\n(?:Sent|Date): /m
  ].map(re => full.search(re)).filter(i => i > 0);
  const forwarded = full.search(/^-+ ?Forwarded message ?-+|^Begin forwarded message:/m);
  const end = Math.min(...cut, full.length);
  const kept = forwarded >= 0 && forwarded < end ? full : full.slice(0, end);
  return kept.replace(/^>.*$/gm, '').replace(/[\u034f\u200b-\u200d\u2007\ufeff\u00ad]/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*(\n\s*)*/g, '\n\n').trim().slice(0, maxChars);
}

export async function getMessageBody({ accessToken, id, maxChars = 4000 }) {
  const url = new URL(`${GMAIL}/messages/${id}`);
  url.searchParams.set('format', 'full');

  const res = await fetchWithTimeout(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Gmail get body failed: ${res.status} ${await res.text()}`);

  const msg = await res.json();
  return extractPlainText(msg.payload).slice(0, maxChars);
}

function extractPlainText(root) {
  return findText(root, 'text/plain') || stripHtml(findText(root, 'text/html'));
}

function stripHtml(html) {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*$/i, '')
    .replace(/<(br|\/p|\/div|\/li|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/gi, '&');
}

function findText(part, type) {
  if (!part) return '';
  if (part.mimeType === type && !part.filename && part.body?.data) return decodeBody(part.body.data);
  for (const child of part.parts || []) {
    const text = findText(child, type);
    if (text) return text;
  }
  return '';
}

function decodeBody(data) {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function normalizeMessageId(value) {
  if (!value) return '';
  const match = String(value).match(/<[^>]+>/);
  return (match ? match[0] : value).trim().toLowerCase();
}

function parseReferences(value) {
  if (!value) return [];
  return [...String(value).matchAll(/<[^>]+>/g)].map(m => m[0].toLowerCase());
}
