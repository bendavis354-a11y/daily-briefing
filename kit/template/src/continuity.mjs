/**
 * Cross-account conversation continuity + dedup.
 *
 * Messages arrive from two kinds of source:
 *   - OAuth mailboxes (Workspace): carry full RFC822 headers
 *     (rfcMessageId / references / inReplyTo). These key threading exactly.
 *   - Connector mailbox (personal gmail.com): read through the Gmail connector,
 *     which does NOT expose RFC822 headers. These carry a per-account Gmail
 *     thread id instead. They key threading by `gmailThreadId`, and merge with
 *     an OAuth copy of the same message via a tight content key.
 *
 * Because a single message can land in two of {{NAME}}'s mailboxes (e.g. addressed
 * to both his personal and work addresses), dedup unions messages that
 * share EITHER an RFC Message-ID OR a tight content key. The surviving
 * representative prefers the header-ful copy, so downstream threading keeps
 * working on real Message-IDs while the personal copy's Gmail thread id is
 * preserved for "view in Gmail" links.
 *
 * Threading then unions messages on every identity they carry (Message-ID,
 * References, In-Reply-To, and each mailbox's Gmail thread id), so an answer
 * {{NAME}} sends from work lands in the same conversation as the mail he read
 * in his personal inbox. Keying each message on ONE identity is what used to
 * split them: the question sat in one conversation, his answer in another.
 */

export function buildConversationKey(message) {
  if (message.references?.length) return message.references[0];
  if (message.inReplyTo) return message.inReplyTo;
  if (message.rfcMessageId) return message.rfcMessageId;
  // Header-less (connector) message: keep the thread intact via Gmail's own
  // per-account thread id. Scoped by account so it never collides across
  // mailboxes.
  if (message.gmailThreadId) return `gthread:${clean(message.sourceAccount)}:${message.gmailThreadId}`;
  return fallbackMessageKey(message);
}

// Copies of one message can carry timestamps minutes apart: each mailbox stamps
// its own receipt time, and mail forwarded between accounts arrives later.
const COPY_WINDOW_MS = 10 * 60000;

/**
 * Collapse copies of one message seen in several mailboxes.
 *
 * Same Message-ID is proof. Without one (the personal copy never has it), two
 * messages match when they come from DIFFERENT mailboxes with the same sender,
 * subject and opening words, minutes apart. Within one mailbox only the Gmail
 * message id counts, so two genuinely separate messages never merge.
 */
export function dedupeMessages(messages) {
  const uf = unionFind(messages.length);
  const accounts = messages.map(m => new Set([lower(m.sourceAccount)]));
  const join = (i, j) => {
    const [a, b] = [uf.find(i), uf.find(j)];
    if (a === b) return;
    uf.union(a, b);
    accounts[uf.find(a)] = new Set([...accounts[a], ...accounts[b]]);
  };

  const byId = new Map();
  messages.forEach((msg, i) => {
    const ids = [];
    if (msg.rfcMessageId) ids.push(`rfc:${msg.rfcMessageId}`);
    if (msg.gmailMessageId) ids.push(`gm:${lower(msg.sourceAccount)}:${msg.gmailMessageId}`);
    for (const id of ids) {
      if (byId.has(id)) join(i, byId.get(id));
      else byId.set(id, i);
    }
  });

  const buckets = new Map();
  messages.forEach((msg, i) => {
    const from = addressesIn(msg.from).at(-1); // the last is the <address>, not one quoted in the name
    if (!from || !msg.internalDate) return;
    const key = `${from}|${normalizeSubject(msg.subject)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(i);
  });
  for (const idxs of buckets.values()) {
    const pairs = [];
    for (let x = 0; x < idxs.length; x++) {
      for (let y = x + 1; y < idxs.length; y++) {
        const [a, b] = [messages[idxs[x]], messages[idxs[y]]];
        const gap = Math.abs(a.internalDate - b.internalDate);
        if (gap > COPY_WINDOW_MS || !sameOpening(a.snippet, b.snippet)) continue;
        if (a.rfcMessageId && b.rfcMessageId && a.rfcMessageId !== b.rfcMessageId) continue;
        pairs.push([gap, idxs[x], idxs[y]]);
      }
    }
    // Nearest first, one copy per mailbox: two identical "Yes" replies sent
    // minutes apart must pair up with their own copies, not with each other.
    pairs.sort((p, q) => p[0] - q[0]);
    for (const [, i, j] of pairs) {
      const [a, b] = [accounts[uf.find(i)], accounts[uf.find(j)]];
      if ([...a].some(acct => b.has(acct))) continue;
      join(i, j);
    }
  }

  return uf.clusters().map(idxs => mergeCluster(idxs.map(i => messages[i])));
}

/** Every identity by which a message can be recognised as part of a thread. */
function threadIdentities(msg) {
  const out = new Set();
  if (msg.rfcMessageId) out.add(msg.rfcMessageId);
  if (msg.inReplyTo) out.add(msg.inReplyTo);
  for (const ref of msg.references || []) out.add(ref);
  const threads = { ...(msg.gmailThreadIdByAccount || {}) };
  if (msg.sourceAccount && msg.gmailThreadId) threads[msg.sourceAccount] = msg.gmailThreadId;
  for (const [acct, tid] of Object.entries(threads)) if (tid) out.add(`gthread:${clean(acct)}:${tid}`);
  return [...out];
}

export function groupConversations(messages, benAccounts) {
  const owner = new Set((benAccounts || []).map(canonAddress));
  const marked = messages.map(m => ({ ...m, fromMe: isFromBen(m, owner) }));

  const uf = unionFind(marked.length);
  const byIdentity = new Map();
  marked.forEach((msg, i) => {
    for (const id of threadIdentities(msg)) {
      if (byIdentity.has(id)) uf.union(i, byIdentity.get(id));
      else byIdentity.set(id, i);
    }
  });

  let groups = uf.clusters().map(idxs => idxs.map(i => marked[i]).sort(byDate));
  groups = linkAcrossMailboxes(groups, owner);
  return groups.map(msgs => buildConversation(msgs, owner));
}

function buildConversation(messages, owner) {
  // A message to himself, or a forward to an outsider, is {{NAME}}'s but answers
  // nobody on the thread. Counting it as a reply would bury the open question.
  const others = new Set();
  for (const m of messages) {
    const to = [...addressesIn(m.to), ...addressesIn(m.cc)];
    m.onlyToBen = !m.fromMe && to.length > 0 && to.every(a => owner.has(a));
    if (!m.fromMe && isAcknowledgement(m)) m.isAside = true;
    else if (m.fromMe) m.isAside = isAside(m, others, owner);
    else for (const a of [...addressesIn(m.from), ...addressesIn(m.to), ...addressesIn(m.cc)]) if (!owner.has(a)) others.add(a);
  }

  const accountsSeen = new Set();
  const aliases = new Set();
  for (const m of messages) {
    for (const acct of m.accountsSeen?.length ? m.accountsSeen : [m.sourceAccount]) if (acct) accountsSeen.add(acct);
    for (const id of threadIdentities(m)) aliases.add(id);
  }

  const convo = { conversationKey: threadKey(messages), accountsSeen: [...accountsSeen], messages };
  convo.aliases = [...new Set([convo.conversationKey, ...aliases])];
  const speaking = messages.filter(m => !m.isAside);
  convo.latestMessage = (speaking.length ? speaking : messages).at(-1);
  const answers = speaking.filter(m => m.fromMe);
  convo.benAnswer = answers.at(-1) || null;
  convo.benAnsweredAt = convo.benAnswer?.internalDate || null;
  // {{NAME}} counts once however many of his addresses are on the thread. Counted
  // separately, a one-to-one exchange touching two of them passed for a group
  // and an open question in it was filed as "continued without him".
  convo.others = [...participantsOf(convo)].filter(a => !owner.has(a));
  convo.status = inferStatus(convo);
  return convo;
}

/** Prefer an RFC root, so the page and the header-only refresh job agree on it. */
function threadKey(messages) {
  const withRefs = messages.find(m => m.references?.length);
  if (withRefs) return withRefs.references[0];
  const withParent = messages.find(m => m.inReplyTo);
  if (withParent) return withParent.inReplyTo;
  const withId = messages.find(m => m.rfcMessageId);
  return withId ? withId.rfcMessageId : buildConversationKey(messages[0]);
}

/**
 * An emoji reaction, an out-of-office notice or a calendar RSVP asks nothing. Read as a message,
 * it reopened every one-to-one thread it landed on after {{NAME}} had answered.
 */
function isAcknowledgement(msg) {
  return /^\S{1,16}\s.{1,80}\breacted via gmail\b/iu.test(String(msg.body || msg.snippet || '').trim()) ||
    /^\s*(automatic reply|auto-?reply|out of (the )?office)\b/i.test(String(msg.subject || '')) ||
    /^\s*(accepted|declined|tentative|tentatively accepted|canceled event|cancelled event)\s*:/i.test(String(msg.subject || ''));
}

/** A question put to {{NAME}} by name, or sent to him alone. */
function asksBen(msg) {
  const text = String(msg.body || msg.snippet || '').split(/\bOn (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? /)[0].split(/\n-{2,}|\bFrom: /)[0];
  if (!text.includes('?')) return false;
  if (/^\s*(?:(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))[ ,]+)?{{NAME_PATTERN}}\s*[,:!\n–-]/i.test(text)) return true;
  if (text.split(/(?<=[.!?])\s+|\n+/).some(line => line.includes('?') && /(?<![a-z\u00c0-\u024f]){{NAME_PATTERN}}(?![a-z\u00c0-\u024f])/i.test(line))) return true;
  return msg.onlyToBen === true;
}

function isAside(msg, others, owner) {
  const to = [...addressesIn(msg.to), ...addressesIn(msg.cc)];
  if (!to.length) return false;
  const outside = to.filter(a => !owner.has(a));
  if (!outside.length) return true;
  const forwarded = /^\s*(fwd?|fw)\s*:/i.test(String(msg.subject || ''));
  return forwarded && others.size > 0 && !outside.some(a => others.has(a));
}

const LINK_WINDOW_MS = 45 * 24 * 3600 * 1000;

/**
 * Join the two halves of a thread that share no identity.
 *
 * Happens when mail reached only the personal inbox (no headers there) and {{NAME}}
 * answered from a work address. All of these must hold, because a wrong join
 * would mark a real question as answered:
 *   - same subject, and the later half opens as a reply
 *   - a correspondent in common who is not {{NAME}}
 *   - no mailbox in both halves (within one mailbox Gmail already decided that
 *     they are separate threads)
 *   - at most 45 days between them, as long as an action item lives, and no second candidate
 */
function linkAcrossMailboxes(groups, owner) {
  const describe = msgs => {
    const people = new Set();
    const boxes = new Set();
    for (const m of msgs) {
      for (const a of [...addressesIn(m.from), ...addressesIn(m.to), ...addressesIn(m.cc)]) if (!owner.has(a)) people.add(a);
      for (const acct of m.accountsSeen?.length ? m.accountsSeen : [m.sourceAccount]) boxes.add(lower(acct));
    }
    return { msgs, people, boxes, subject: normalizeSubject(msgs[0].subject), start: msgs[0].internalDate || 0, end: msgs.at(-1).internalDate || 0 };
  };
  const linkable = (a, b) => {
    const [first, second] = a.start <= b.start ? [a, b] : [b, a];
    if (second.start - first.end > LINK_WINDOW_MS) return false;
    if ([...a.boxes].some(x => b.boxes.has(x))) return false;
    if (![...a.people].some(x => b.people.has(x))) return false;
    const opener = second.msgs[0];
    return Boolean(opener.inReplyTo) || /^\s*(re|aw|sv)\s*:/i.test(String(opener.subject || ''));
  };

  const bySubject = new Map();
  const out = [];
  for (const g of groups) {
    const d = describe(g);
    if (!d.subject) { out.push(g); continue; }
    if (!bySubject.has(d.subject)) bySubject.set(d.subject, []);
    bySubject.get(d.subject).push(d);
  }
  for (let set of bySubject.values()) {
    for (let merged = true; merged && set.length > 1;) {
      merged = false;
      for (const d of set) {
        const hits = set.filter(o => o !== d && linkable(d, o));
        // Ambiguous either way round: leave them apart rather than guess.
        if (hits.length !== 1 || set.filter(o => o !== hits[0] && linkable(hits[0], o)).length !== 1) continue;
        set = set.filter(o => o !== d && o !== hits[0]);
        set.push(describe([...d.msgs, ...hits[0].msgs].sort(byDate)));
        merged = true;
        break;
      }
    }
    for (const d of set) out.push(d.msgs);
  }
  return out;
}

/** Distinct addresses across a conversation's From, To and Cc. */
function participantCount(convo) {
  return convo.others ? convo.others.length + 1 : participantsOf(convo).size;
}

export function participantsOf(convo) {
  const seen = new Set();
  for (const m of convo.messages || []) {
    for (const a of [...addressesIn(m.from), ...addressesIn(m.to), ...addressesIn(m.cc)]) seen.add(a);
  }
  return seen;
}

/**
 * Where a conversation stands.
 *
 * The subtlety is `thread_continued`. "The newest message is not {{NAME}}'s" is a
 * sound test for a two-person exchange and a bad one for a committee: he votes,
 * two colleagues then reply to each other, and the thread reads as though it
 * were waiting on him. That is why the work accounts looked broken while the
 * personal one looked fine — nothing differed but the mail. He participates in
 * most work threads and few personal ones, and this only misfires on threads he
 * has already spoken in.
 *
 * Deliberately narrow. Two-party threads keep reading as waiting on {{NAME}} even
 * when the last word was an acknowledgement, because "thanks, will do" and "so
 * can you send it?" are not reliably distinguishable, and the cost of wrongly
 * hiding a real ask is much higher than the cost of listing one he can ignore.
 */
export function inferStatus(convo) {
  const all = convo.messages || [];
  const speaking = all.filter(m => !m.isAside);
  const messages = speaking.length ? speaking : all;
  const latest = messages[messages.length - 1];
  if (!latest) return 'unknown';
  if (latest.fromMe) return 'waiting_on_other';
  if (looksNoReplyNeeded(latest, messages.some(m => m.fromMe))) return 'fyi';
  if (messages.some(m => m.fromMe) && participantCount(convo) > 2) {
    // Others carrying on is not his to answer, unless one of them has since
    // asked him something directly.
    const after = messages.slice(messages.findLastIndex(m => m.fromMe) + 1);
    return after.some(asksBen) ? 'waiting_on_ben' : 'thread_continued';
  }
  return 'waiting_on_ben';
}

/**
 * Reconcile one thread's status across the mailboxes it landed in.
 *
 * A message reaching both a Workspace mailbox and the personal one can survive
 * dedupe as two conversations — the copies carry different Gmail ids and no
 * shared Message-ID. When {{NAME}} then answers from the Workspace address, only
 * that copy holds his reply; the personal copy still looks unanswered and keeps
 * asking him to do what he has already done.
 *
 * groupConversations now joins those halves outright; this is the backstop for
 * a pair it declined to join. Matched on normalized subject plus a shared
 * correspondent, and only an answer sent AFTER the copy's newest message counts.
 * Ignoring the dates silenced real follow-ups: he answered on the 10th, they
 * wrote again on the 20th, and the thread still read as dealt with. Short
 * subjects are skipped, as "Hi" or "Thanks" collide across unrelated threads.
 */
export function reconcileThreadStatus(convos) {
  const bySubject = new Map();
  for (const c of convos) {
    const subject = normalizeSubject(c.latestMessage?.subject);
    if (subject.length < 8) continue;
    if (!bySubject.has(subject)) bySubject.set(subject, []);
    bySubject.get(subject).push(c);
  }

  for (const group of bySubject.values()) {
    if (group.length < 2) continue;
    for (const c of group) {
      if (c.status !== 'waiting_on_ben') continue;
      const asked = c.latestMessage?.internalDate || Math.max(0, ...(c.messages || []).map(m => m.internalDate || 0));
      const people = participantsOf({ messages: (c.messages || []).filter(m => !m.fromMe) });
      const answered = group.some(o => o !== c &&
        (o.messages || []).some(m => m.fromMe && !m.isAside && (m.internalDate || 0) > asked) &&
        [...participantsOf(o)].some(p => people.has(p)));
      if (answered) c.status = 'thread_continued';
    }
  }
  return convos;
}

/**
 * Gmail's SENT label is the better evidence: it survives aliases and display
 * names. The address test is exact, so ruben@… never passes for owner@….
 */
function isFromBen(msg, owner) {
  return (msg.labelIds || []).includes('SENT') || owner.has(addressesIn(msg.from).at(-1));
}

function looksNoReplyNeeded(msg, benSpoke) {
  const labels = msg.labelIds || [];
  const subject = String(msg.subject || '').toLowerCase();
  const from = String(msg.from || '').toLowerCase();
  return (
    isAcknowledgement(msg) ||
    labels.includes('CATEGORY_PROMOTIONS') ||
    labels.includes('CATEGORY_SOCIAL') ||
    // Subject words judge a thread only until {{NAME}} joins it: a donor answering
    // his "donation receipt" mail is a person writing back, not a receipt.
    (!benSpoke && (subject.includes('newsletter') || subject.includes('receipt'))) ||
    from.includes('no-reply') || from.includes('noreply') || from.includes('newsletter') ||
    (!benSpoke && isBulkSender(msg))
  );
}

/**
 * Marketing mail sends from a dedicated subdomain (m.sofi.org, e.lowes.com,
 * iluv.southwest.com), a list address (news@) or a newsletter host. Its subjects
 * are written to trip keyword rules ("Reminder: …", "…your payment"). It still
 * appears in its section; it just never becomes something {{NAME}} owes an answer to.
 * Deliberately excludes notification./services. subdomains, which carry real
 * bills such as QuickBooks invoices.
 * The subdomain must sit on a full domain (m.sofi.org, not mail.com, which is
 * a consumer mailbox provider), and .edu/.gov/.mil are exempt because
 * universities and agencies host people's mailboxes on mail./email. hosts.
 */
export function isBulkSender(msg) {
  const from = String(msg?.from || '').toLowerCase();
  const domain = (from.match(/@([a-z0-9.-]+)/) || [])[1] || '';
  if (/\.(?:edu|gov|mil)$/.test(domain)) return false;
  const bulkHost = /^(?:e|em|m|o|email|emails|mail|mailer|mailing|member|news|newsletter|newsletters|mkt|mktg|marketing|promo|offers|iluv|eg)\.[a-z0-9-]+\.[a-z0-9.-]+$/.test(domain);
  return bulkHost || /(?:^|\.)substack\.com$/.test(domain) ||
    /(?:^|<|\s)(?:news|offers|deals|promotions|promo|marketing|campaigns|store-news|account-update|do[-_]?not[-_]?reply)@/.test(from);
}

/**
 * Merge a cluster of duplicate messages into one representative.
 * Prefers a non-forwarded, header-ful copy so RFC threading survives, while
 * preserving every mailbox's Gmail thread id for links.
 */
function mergeCluster(cluster) {
  const rep = cluster.reduce((best, msg) => preferOriginal(best, msg));

  // Preserve per-account Gmail thread ids from every copy in the cluster.
  const threadIds = { ...(rep.gmailThreadIdByAccount || {}) };
  for (const msg of cluster) {
    if (msg.sourceAccount && msg.gmailThreadId) threadIds[msg.sourceAccount] = msg.gmailThreadId;
  }

  // Backfill RFC identity from any copy that has it (connector copy may lack it).
  const withRfc = cluster.find(m => m.rfcMessageId);
  const withRefs = cluster.find(m => m.references?.length);

  return {
    ...rep,
    rfcMessageId: rep.rfcMessageId || withRfc?.rfcMessageId || '',
    references: rep.references?.length ? rep.references : (withRefs?.references || []),
    inReplyTo: rep.inReplyTo || cluster.find(m => m.inReplyTo)?.inReplyTo || '',
    body: rep.body || cluster.find(m => m.body)?.body || '',
    attachments: rep.attachments?.length ? rep.attachments : (cluster.find(m => m.attachments?.length)?.attachments || []),
    files: rep.files?.length ? rep.files : (cluster.find(m => m.files?.length)?.files || []),
    // The copy read through the connector has the words only, so its links have no names.
    links: [...cluster].map(m => m.links || []).sort((a, b) => b.filter(l => l.title).length - a.filter(l => l.title).length || b.length - a.length)[0] || [],
    backfill: cluster.every(m => m.backfill),
    gmailThreadIdByAccount: threadIds,
    accountsSeen: [...new Set(cluster.map(m => m.sourceAccount).filter(Boolean))]
  };
}

function preferOriginal(a, b) {
  // Prefer the copy delivered to its own mailbox over a forwarded copy.
  if (looksForwarded(a) && !looksForwarded(b)) return b;
  if (looksForwarded(b) && !looksForwarded(a)) return a;
  // Otherwise prefer the header-ful copy (real RFC Message-ID).
  if (a.rfcMessageId && !b.rfcMessageId) return a;
  if (b.rfcMessageId && !a.rfcMessageId) return b;
  return a;
}

function looksForwarded(msg) {
  const delivered = `${msg.deliveredTo || ''} ${msg.originalTo || ''}`.toLowerCase();
  if (!delivered) return false;
  return !delivered.includes(String(msg.sourceAccount || '').toLowerCase());
}

/** Same opening words, ignoring entities, invisible padding and punctuation. */
function sameOpening(a, b) {
  const [x, y] = [snippetText(a), snippetText(b)];
  if (!x || !y) return x === y;
  const n = Math.min(40, x.length, y.length);
  return x.slice(0, n) === y.slice(0, n) && (n >= 12 || x === y);
}

function snippetText(value) {
  return String(value || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/gi, ' ')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

export function addressesIn(field) {
  return [...String(field || '').matchAll(/[a-z0-9._%+'-]+@[a-z0-9.-]+/gi)].map(m => canonAddress(m[0]));
}

/**
 * Comparison form of an address. Dots and +tags in the local part are dropped
 * because the Gmail connector's previews drop dots themselves, so the same
 * person reads as john.bloom@ in one mailbox and johnbloom@ in another.
 */
export function canonAddress(address) {
  const [local = '', domain = ''] = String(address || '').trim().toLowerCase().split('@');
  return `${local.split('+')[0].replace(/\./g, '')}@${domain.replace(/\.+$/, '')}`;
}

export function normalizeSubject(subject) {
  return clean(subject).replace(/^((re|fwd?|fw|aw|sv)\s*:\s*)+/i, '').trim();
}

/**
 * {{NAME}} sometimes answers with a new email rather than a reply. Nothing ties the
 * two together, so this never settles a thread. It only finds the message, so
 * that the page and the analysis can point at it. Kept to a new email sent to
 * that person within three days: with colleagues he writes to daily, anything
 * looser points at every other thing he sent them.
 */
export function possibleAnswer(convo, conversations) {
  if (convo.status !== 'waiting_on_ben') return null;
  const asked = convo.latestMessage;
  const sender = addressesIn(asked?.from).at(-1);
  if (!sender) return null;
  return conversations.filter(c => c !== convo).flatMap(c => c.messages)
    .filter(m => m.fromMe && !m.isAside && m.internalDate > asked.internalDate &&
      m.internalDate - asked.internalDate < 3 * 24 * 3600 * 1000 && !/^\s*(re|fwd?|fw)\s*:/i.test(m.subject) &&
      addressesIn(m.to).length <= 2 && addressesIn(m.to).includes(sender))
    .sort((a, b) => a.internalDate - b.internalDate)[0] || null;
}

function byDate(a, b) { return (a.internalDate || 0) - (b.internalDate || 0); }
function lower(value) { return String(value || '').toLowerCase(); }

function unionFind(n) {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = i => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  return {
    find,
    union: (a, b) => { parent[find(a)] = find(b); },
    clusters: () => {
      const out = new Map();
      for (let i = 0; i < n; i++) {
        const root = find(i);
        if (!out.has(root)) out.set(root, []);
        out.get(root).push(i);
      }
      return [...out.values()];
    }
  };
}

function fallbackMessageKey(msg) {
  const dateBucket = msg.internalDate ? Math.floor(msg.internalDate / 60000) : '';
  return [
    clean(msg.from),
    clean(msg.subject),
    dateBucket,
    clean(msg.snippet).slice(0, 120)
  ].join('|');
}

function clean(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
