/**
 * Who a text is from. The Mac sends the names in Contacts. Where it knows none, a name comes from,
 * in this order: what {{NAME}} typed on the page, the sender's own emails, and what they wrote
 * themselves ("Hi, it's Tom from the lumber yard").
 *
 * The last one is a guess. It is shown with a question mark and is never put in place of the
 * number, so nothing that goes by names (tasks.mjs, done.mjs) can finish anything because of it.
 */
import { addressesIn, isBulkSender } from './continuity.mjs';
import { displayName } from './refs.mjs';

const DAY = 86400000, KEEP_DAYS = 400, MOST = 600;
const oneLine = (s, n) => String(s || '').replace(/[\s<>{}|]+/g, ' ').trim().slice(0, n).trim();
const plain = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const digits = s => String(s || '').replace(/\D/g, '');
const wordsIn = s => plain(s).match(/[\p{L}\p{N}]+/gu) || [];

/** What a number or address is kept by. The page uses the same. */
export const keyOf = handle => (String(handle).includes('@') ? String(handle).trim().toLowerCase() : digits(handle));

/** With or without its country, or with the zero some countries put first. */
export function sameNumber(a, b) {
  const [long, short] = [digits(a), digits(b)].map(d => d.replace(/^0+/, '')).sort((x, y) => y.length - x.length);
  return short.length >= 9 && long.endsWith(short) && long.length - short.length <= 3;
}

/** As people write it: (555) 010-4477. */
export function showNumber(handle) {
  const us = !String(handle).includes('@') && digits(handle).match(/^1?(\d{3})(\d{3})(\d{4})$/);
  return us && (/^\+1/.test(handle) || !/^\+/.test(handle)) ? `(${us[1]}) ${us[2]}-${us[3]}` : String(handle);
}
export const showGuess = g => (g?.name ? `${g.name}${g.about ? `, ${g.about}` : ''}?` : '');

const NUMBER = /\+?\(?\d[\d ().\u00a0\u2011/-]{6,}\d/g;
/** Words that stand beside one's own number and belong to nobody else. */
const LABEL = /^(?:a|and|at|c|call|cell|cellphone|contact|d|direct|e|email|h|home|i|line|m|mail|main|me|mob|mobile|my|new|no|number|o|office|or|p|ph|phone|reach|t|tel|telephone|text|w|whatsapp|work|us)$/;

/** Is this number, in this mail, the writer's own? It stands under their name, or they say it is theirs. */
export function ownNumber(body, handle, name) {
  const lines = String(body || '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('>'));
  const theirs = new Set(wordsIn(name)), first = wordsIn(name)[0] || '';
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(NUMBER)) {
      if (!sameNumber(m[0], handle)) continue;
      const before = lines[i].slice(0, m.index), after = lines[i].slice(m.index + m[0].length);
      if (/\bfax\b|\bf:\s*$/i.test(before.split(/[|•·,;]/).at(-1))) continue;
      if (/\b(?:my|mine)\b[^.!?]{0,30}$|\b(?:call|text|reach|ring) (?:or (?:call|text) )?me\b[^.!?]{0,30}$/i.test(before)) return true;
      // Whatever else is said beside it must be a label, or their own name.
      const beside = wordsIn(`${before.split(/[|•·]/).at(-1)} ${after.split(/[|•·]/)[0]}`.replace(NUMBER, ' ').replace(/\S+@\S+|\S+\.(?:com|org|net|edu)\S*/gi, ' '));
      if (!beside.every(w => LABEL.test(w) || theirs.has(w))) continue;
      if (lines.length - i <= 10 && first && lines.slice(Math.max(0, i - 7), i + 1).some(l => l.length < 80 && !/^(?:hi|hello|hey|dear|thanks?|thank you)\b/i.test(l) && wordsIn(l)[0] === first)) return true;
    }
  }
  return false;
}

/** A name from the emails, for each of these numbers and addresses that has one there and only one. */
export function fromMail(handles, conversations, mine = []) {
  const found = new Map();
  const mails = conversations.flatMap(c => c.messages || []).filter(m => m.from && !m.fromMe && !isBulkSender(m));
  for (const m of mails) {
    const email = addressesIn(m.from).at(-1) || '', name = oneLine(displayName(m.from), 60);
    if (!email || mine.includes(email) || !name || name.includes('@') || /no.?reply|notification/i.test(m.from)) continue;
    for (const h of handles) {
      if (h.includes('@') ? addressesIn(h)[0] !== email : !ownNumber(m.body, h, name)) continue;
      if (!found.has(h)) found.set(h, new Map());
      found.get(h).set(plain(name), { name, email });
    }
  }
  // One number under two people is an office, and says nothing.
  return new Map([...found].filter(([, names]) => names.size === 1).map(([h, names]) => [h, [...names.values()][0]]));
}

/** What was typed on the page, by key. */
const typedOn = map => Object.fromEntries(Object.entries(map || {}).flatMap(([k, v]) => (v && typeof v.name === 'string' ? [[k, { name: oneLine(v.name, 60), at: String(v.at || '') }]] : [])));

/**
 * Gives every text its sender's name, where there is one that is sure. Changes `texts` in place.
 *
 * @param known  state.names: { key: { h, seen, you, mail: { name, email }, guess: { name, about } } }
 * @param typed  the page's `names.map`
 * @returns {{ names: object, people: object[], say: (text: string) => string }} what to remember, those the
 *          page lists, and `say`, which puts a name in place of a number written earlier
 */
export function nameTexts({ texts = [], known = {}, typed = {}, conversations = [], mine = [], now = new Date() }) {
  const names = {}, hand = typedOn(typed), inContacts = new Set();
  for (const [k, e] of Object.entries(known)) if (e?.h && now - Date.parse(e.seen) < KEEP_DAYS * DAY) names[k] = { ...e };
  for (const m of texts) {
    if (!m.handle) continue;
    const k = keyOf(m.handle);
    if (m.sender_name && m.sender_name !== m.handle) inContacts.add(k);
    const seen = [names[k]?.seen, new Date(Date.parse(m.date) || now).toISOString()].filter(Boolean).sort().at(-1);
    names[k] = { ...names[k], h: m.handle, seen };
  }
  for (const [k, e] of Object.entries(names)) {
    // Taking a name away is typed too, as an empty one. If the page's store was not read, what is remembered counts.
    const said = hand[k] || e.you;
    if (said?.name) e.you = said; else delete e.you;
    // Whoever is in Contacts by now needs nothing else kept, unless {{NAME}} calls them something else.
    if (inContacts.has(k) && !e.you) delete names[k];
  }
  const found = fromMail(Object.values(names).filter(e => !e.you).map(e => e.h), conversations, mine);
  for (const e of Object.values(names)) if (found.has(e.h)) e.mail = found.get(e.h);
  const sure = e => e?.you?.name || e?.mail?.name || '';
  for (const e of Object.values(names)) if (sure(e)) delete e.guess;
  for (const m of texts) if (m.handle && sure(names[keyOf(m.handle)])) m.sender_name = sure(names[keyOf(m.handle)]);

  const kept = Object.fromEntries(Object.entries(names).sort(([, a], [, b]) => String(b.seen).localeCompare(String(a.seen))).slice(0, MOST));
  const named = Object.values(kept).filter(sure);
  return {
    names: kept, people: listed(kept),
    say: text => replaceNumbers(text, named, e => sure(e))
  };
}

/** For the page: { k, h, shown, name, by, email, guess }, the newest first. */
export const listed = names => Object.entries(names || {}).map(([k, e]) => ({
  k, h: e.h, shown: showNumber(e.h), name: e.you?.name || e.mail?.name || '', by: e.you ? 'you' : e.mail ? 'mail' : '', email: e.mail?.email || '', guess: showGuess(e.guess).replace(/\?$/, '')
}));

/** Numbers in running text that belong to one of these. One to be called stays a number: `call` may only write it nicer. */
function replaceNumbers(text, people, put, call = (e, hit) => hit) {
  if (!people.length || !/\d{3}|@/.test(text)) return text;
  const isTo = before => /(?:\b(?:call|phone|cell|mobile|number|ring|dial|tel|at|on|is)\b\.?|\w:)\s*$/i.test(before);
  const addresses = people.filter(e => e.h.includes('@'));
  let out = text.replace(NUMBER, (hit, at) => {
    const e = people.find(x => !x.h.includes('@') && sameNumber(x.h, hit)), before = text.slice(Math.max(0, at - 24), at);
    if (!e || /(?:[\w@=]|\w:|[\w-]-)$/.test(before) || /^[\w@]/.test(text.slice(at + hit.length))) return hit;
    return (isTo(before) ? call : put)(e, hit);
  });
  if (addresses.length) out = out.replace(/[\w.%+'-]+@[\w-]+(?:\.[\w-]+)+/g, (hit, at) => {
    const e = addresses.find(x => x.h.toLowerCase() === hit.toLowerCase());
    return e && !isTo(out.slice(Math.max(0, at - 24), at)) ? put(e, hit) : hit;
  });
  return out;
}

/** The memory as it reads once a number has a name: tasks, what is done, the last briefing. Names of things stay. */
export function sayNames(value, say, key = '') {
  if (typeof value === 'string') {
    if (/^(?:id|h|k|key|thread|phone|number|href|link|conversationKey|handle|email|account)$/.test(key)) return value;
    // A number alone is a fact, not a sentence, unless it stands where a name would.
    return /^(?:\+?[\d ().-]+|\S+@\S+)$/.test(value) && !/^(?:who|name|chat)$/.test(key) ? value : say(value);
  }
  if (Array.isArray(value)) return value.map(x => sayNames(x, say, key));
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sayNames(v, say, k)])) : value;
}

/** What there is to do about a text. */
export const answerText = from => (/^\+?[\d ().-]+$|^\S+@\S+$/.test(from) ? `Answer the text from ${from}` : `Answer ${from}’s text`);

/** A text to answer is listed under its sender's name, also if that name has changed since. */
export function renameTasks(tasks, names) {
  for (const t of tasks || []) {
    const k = String(t?.conversationKey || '').startsWith('imsg:') && /^Reply to iMessage from /.test(t.text || '') && keyOf(t.conversationKey.slice(5)), e = k && names[k];
    if (e?.you?.name || e?.mail?.name) t.text = `Reply to iMessage from ${e.you?.name || e.mail.name}`;
  }
}

/** For the agent, beside a chat: who has no name yet, what was guessed, and which mail is the same person's. */
export function aboutSenders(chat, names) {
  const seen = [...new Set(chat.messages.filter(m => !m.is_from_me && m.handle).map(m => m.handle))];
  return seen.flatMap(h => {
    const e = names[keyOf(h)];
    if (!e) return [];
    if (e.you || e.mail) return e.mail?.email ? [`${e.you?.name || e.mail.name} also writes from ${e.mail.email}`] : [];
    return [e.guess ? `${h} may be ${showGuess(e.guess).replace(/\?$/, '')}: a guess, from their own words` : `NO NAME for ${h}: see "whoIs"`];
  }).map(x => ` | ${x}`).join('');
}

/**
 * Takes in what the agent read out of the texts: whoIs: [{ from: "t5", name: "Tom", about: "lumber yard" }].
 * Every word of the name must stand in that chat. Changes `names`.
 * @returns what is wrong with it, for the agent
 */
export function takeGuesses(whoIs, { refs = {} }, names) {
  const errors = [];
  for (const [i, w] of (Array.isArray(whoIs) ? whoIs : []).entries()) {
    const at = `whoIs[${i}]`, ref = refs[w?.from], name = oneLine(w?.name, 40), about = oneLine(w?.about, 40);
    if (ref?.kind !== 'text' || ref.fromMe || !ref.handle) { errors.push(`${at}: "from" must be a text that person sent, such as "t5"`); continue; }
    const e = names[keyOf(ref.handle)];
    if (!e || e.you || e.mail) continue; // has a name that is sure
    const said = Object.values(refs).filter(r => r.kind === 'text' && r.thread === ref.thread).map(r => r.text).join(' ');
    const there = new Set(wordsIn(said)), missing = [...wordsIn(name), ...wordsIn(about).filter(x => x.length > 3)].filter(x => !there.has(x));
    if (!wordsIn(name).length || missing.length) { errors.push(`${at}: ${name ? `"${missing.join('", "')}" is not in the texts of that chat` : 'it needs a "name"'}. Use only words that are there, or leave the entry out`); continue; }
    e.guess = { name, ...(about && { about }) };
  }
  return errors;
}

/** The finished page, with every number that has no name marked, so that a name typed there shows at once (page/names.js). */
export function markNumbers(html, people) {
  const open = (people || []).filter(p => !p.name);
  if (!open.length) return html;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const mark = p => `<span class="num" data-num="${esc(p.k)}">${esc(p.guess ? `${p.guess}?` : p.shown)}</span>`, plainly = p => p.shown;
  const who = (all, words) => { let p = null; replaceNumbers(words, open, x => (p ||= x, '')); return p ? ` data-who="${esc(p.shown)}" data-who-num="${esc(p.k)}"` : all; };
  // Scripts, styles and what someone types into stay as they are. In a tag only what is read out is written nicer.
  const out = html.split(/(<(script|style|textarea|option|title)\b[\s\S]*?<\/\2>)/).filter((x, i) => i % 3 !== 2).map((piece, i) => (i % 2 ? piece : piece.split(/(<[^>]+>)/).map(part => (part.startsWith('<')
    ? part.replace(/ data-who="([^"]*)"/, who).replace(/(aria-label=")([^"]*)"/g, (all, name, words) => `${name}${replaceNumbers(words, open, plainly, plainly)}"`)
    : replaceNumbers(part, open, mark, plainly))).join(''))).join('');
  // Asked once in a story or a task, however many texts stand there.
  return out.split(/(?=<article class="story"|<li class="row")/).map(piece => {
    const asked = new Set();
    return piece.replace(/<button type="button" class="link-btn who-is" data-who-is="([^"]*)">[^<]*<\/button>/g, (b, k) => (asked.has(k) ? '' : asked.add(k) && b));
  }).join('');
}
/** The button beside words that name a sender only by number. */
export const whoIs = (words, people) => {
  let p = null;
  replaceNumbers(String(words || ''), (people || []).filter(x => !x.name), x => (p ||= x, ''));
  return p ? `<button type="button" class="link-btn who-is" data-who-is="${p.k.replace(/[^\w@.+-]/g, '')}">Who is this?</button>` : '';
};

/**
 * Whether the names stopped coming from the Mac: "closed" (it may not look in Contacts), "empty"
 * (nobody is in Contacts there) or "none" (none of several people was found). `sent` is what the Mac counted.
 */
export function namesMissing(sent, unnamed = 1) {
  if (!sent?.people || !unnamed) return '';
  if (sent.contacts === 'closed' || sent.contacts === 'empty') return sent.contacts;
  return sent.people > 2 && !sent.named ? 'none' : '';
}
