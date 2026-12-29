/**
 * Short names for every piece of evidence the analysis step may cite.
 *
 * The new page says where each fact came from: "Email from Lena Ortiz, Friday
 * 2:10 PM". Written by the analysis step, such a label could be wrong and nobody
 * would know. So the digest gives each message, text, calendar event, open action
 * item, link and file in Drive a short name (e12, t3, c2, k4, l7, f2), the brief cites the name, and
 * the label is filled in from the message itself (stories.mjs).
 *
 * The result holds private mail. It is written to /tmp only, never to the repo.
 */
import { addressesIn, canonAddress } from './continuity.mjs';
import { messageHome, openAs } from './home-account.mjs';
import { sameLink } from './links.mjs';
import { unescapeHtml } from './thread-digest.mjs';

const TAPBACK = [
  /^(?:Loved|Liked|Disliked|Laughed at|Emphasized|Questioned) (?:[“"]|an? (?:image|attachment|photo|video|movie|sticker|audio message|link|location)\b)/,
  /^Reacted \S{1,12} to (?:[“"]|an? )/u,
  /^Removed (?:a|an) .{1,30} from (?:[“"]|an? )/u
];
/** Classic tapbacks, iOS 18 emoji reactions, and their removals. */
export const isTapback = text => TAPBACK.some(re => re.test(String(text || '')));
export const hasWords = text => /[\p{L}\p{N}]/u.test(String(text || ''));
/** Bank codes and alerts: a number nobody can be replied to on. */
export const isShortcode = handle => /^\d{3,6}$/.test(String(handle || ''));

export function displayName(from) {
  const s = String(from || '').trim();
  const m = s.match(/^"?([^"<]*?)"?\s*<([^>]+)>/);
  const name = (m ? m[1].trim() || m[2].trim() : s).replace(/^'|'$/g, '');
  // "Ortiz, Lena" is how some address books send a name.
  const flipped = name.match(/^([\p{L}'’-]+), ([\p{L}'’. -]+)$/u);
  return flipped ? `${flipped[2]} ${flipped[1]}` : name || 'an unknown sender';
}

/** Address → name, from everyone who has written, for calendar guest lists. */
function addressBook(conversations) {
  const book = new Map();
  for (const m of (conversations || []).flatMap(c => c.messages || [])) {
    const address = addressesIn(m.from).at(-1);
    const name = displayName(m.from);
    if (address && !name.includes('@') && !book.has(address)) book.set(address, name);
  }
  return book;
}

export function guestNames(event, benEmails, book) {
  const mine = new Set(benEmails.map(canonAddress));
  return (event.guests || []).filter(g => g.email && !mine.has(canonAddress(g.email)))
    .map(g => g.name || book.get(canonAddress(g.email)) || g.email);
}

export const eventKey = e => `${String(e.title || '').replace(/ \(declined\)$/, '')}|${Date.parse(e.start) || e.start}`;

/**
 * @returns {{ refs: Record<string, object>, threads: Record<string, object>, tagOf: (x: object) => string }}
 *   `tagOf` finds the short name of a message, text, event or task object, for
 *   the digest. The rest is plain data and goes to refs.json.
 */
export function buildRefs({ conversations = [], texts = [], events = [], tasks = [], files = [], benEmails = [] }) {
  const refs = {};
  const threads = {};
  const tags = new Map();
  const add = (letter, source, record) => {
    const ref = `${letter}${(add[letter] = (add[letter] || 0) + 1)}`;
    refs[ref] = { ref, ...record };
    tags.set(source, ref);
    return refs[ref];
  };
  // The links of a message, each once however often it was sent.
  const known = new Map();
  const addLinks = (r, { links = [] }, account = '') => {
    for (const l of links) {
      const same = known.get(sameLink(l.url)) || add('l', l, { kind: 'link', url: l.url, title: l.title || '', app: l.app || '', opens: l.kind, thread: r.thread || '', at: r.at, account });
      known.set(sameLink(l.url), same);
      tags.set(l, same.ref);
      same.title ||= l.title || '';
      (r.links ||= []).push(same.ref);
    }
  };

  const newestFirst = [...conversations].sort((a, b) => (b.latestMessage?.internalDate || 0) - (a.latestMessage?.internalDate || 0));
  for (const c of newestFirst) {
    threads[c.conversationKey] = { kind: 'email', aliases: c.aliases || [], subject: c.latestMessage?.subject || '', people: (c.others || []).length + 1 };
    for (const m of c.messages || []) {
      const r = add('e', m, {
        kind: 'email', id: m.rfcMessageId || `${m.sourceAccount}:${m.gmailMessageId}`, thread: c.conversationKey,
        at: m.internalDate || 0, fromMe: Boolean(m.fromMe), aside: Boolean(m.isAside), who: m.fromMe ? 'You' : displayName(m.from),
        from: addressesIn(m.from).at(-1) || '', to: addressesIn(`${m.to || ''}, ${m.cc || ''}`), subject: m.subject || '',
        text: String(m.body || unescapeHtml(m.snippet)).trim(), ...(m.body ? {} : { cut: true })
      });
      if (m.links?.length) addLinks(r, m, messageHome(m, benEmails));
    }
  }

  for (const chat of groupTexts(texts)) {
    threads[chat.key] = { kind: 'text', aliases: [chat.key], subject: chat.name, people: chat.people + 1 };
    for (const m of chat.messages) {
      const r = add('t', m, {
        kind: 'text', id: `imsg:${m.id ?? `${chat.id}:${m.date}`}`, thread: chat.key,
        at: Date.parse(m.date) || 0, fromMe: Boolean(m.is_from_me), aside: isTapback(m.text), who: m.is_from_me ? 'You' : m.sender_name || m.handle || chat.name,
        text: String(m.text || '').trim(), ...(chat.people === 1 && /^\+?\d{10,}$/.test(m.handle || '') ? { phone: m.handle } : {}), ...(m.handle && !m.is_from_me ? { handle: m.handle } : {})
      });
      addLinks(r, m);
    }
  }

  const book = addressBook(conversations);
  for (const e of events) {
    const r = add('c', e, {
      kind: 'event', id: eventKey(e), key: eventKey(e), at: Date.parse(e.allDay ? `${e.start}T12:00:00Z` : e.start) || 0, allDay: Boolean(e.allDay),
      title: String(e.title || '').replace(/ \(declined\)$/, ''), who: guestNames(e, benEmails, book), answer: e.benResponse || '', calendar: e.calendarId || '', link: openAs(e.openAccount, e.htmlLink)
    });
    addLinks(r, e, e.openAccount || '');
  }
  for (const f of files) add('f', f, { kind: 'file', id: f.id, at: f.at, fromMe: f.mine, who: f.mine ? 'You' : f.who || 'someone', title: f.title, place: f.place, link: openAs(f.account || benEmails[0], f.link), text: '' });
  for (const t of tasks) {
    if (t.status === 'completed') continue;
    add('k', t, { kind: 'task', id: t.id, task: t.id, thread: t.conversationKey || '', at: Date.parse(t.askedAt || t.addedAt || '') || 0, title: t.text || '', text: t.context || '' });
  }
  return { refs, threads, tagOf: source => tags.get(source) || '' };
}

/** The Mac's flat list of texts as chats, oldest message first, quietest chat last. */
export function groupTexts(texts) {
  const chats = new Map();
  for (const m of texts || []) {
    const id = m.chat_id || m.handle || 'unknown';
    if (!chats.has(id)) chats.set(id, []);
    chats.get(id).push(m);
  }
  return [...chats].map(([id, messages]) => {
    messages = [...messages].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const others = new Map(messages.filter(m => !m.is_from_me).map(m => [m.handle, m.sender_name || m.handle]));
    const named = messages.find(m => m.chat_name)?.chat_name;
    return { id, key: `imsg:${id}`, messages, people: others.size || 1, name: named || [...others.values()].slice(0, 3).join(', ') || id };
  }).filter(c => !isShortcode(c.id) && c.messages.some(m => hasWords(m.text)))
    .sort((a, b) => Date.parse(b.messages.at(-1).date) - Date.parse(a.messages.at(-1).date));
}
