/**
 * Does an open message ask {{NAME}} for anything?
 *
 * "Someone else wrote last" was the only test, so the list filled with thank-yous,
 * shipping notices and news sent to a group: 103 rows on Dec 27, of which about 20
 * asked him something. Here a message has to put a question or a request to him.
 * One that does not is never dropped. It moves to "Set aside" on the task page with
 * the reason given here, where he can take it back.
 *
 * Plain rules, so they err. They run only on what no story or step covers, and the
 * analysis step can still raise anything they miss.
 */
import { addressesIn, isBulkSender, participantsOf } from './continuity.mjs';
import { displayName, hasWords, isShortcode, isTapback } from './refs.mjs';
import { unescapeHtml } from './thread-digest.mjs';

const DAY = 24 * 3600 * 1000;
/** The Mac sends two days of texts, so an answer to an older one cannot be seen. */
export const TEXT_DAYS = 3;
export const MAIL_DAYS = 30;

const REQUEST = /\b(?:please|pls|kindly)\b|\b(?:can|could|would|will) you\b|\blet (?:me|us) know\b|\bneed (?:you|your)\b|\byour (?:thoughts|input|approval|signature|answer|reply)\b|\brsvp\b|\b(?:call|text|email) me\b|\bget back to (?:me|us)\b/i;
// Said out of courtesy, or pointing at something to read.
const COURTESY = /\bplease (?:find|see|note|accept|feel free|do(?: not|n.t) hesitate|contact|visit|view|read|join me in|give (?:my|our))\b|\bhesitate\b|\bif (?:you|there) (?:have|need|are|is) (?:any|further|more)\b|\banything else\b|\bdo not reply\b|\bhow are you\b|\bneed to reach me\b/i;
const MACHINE = /^(?:.*[-_.])?(?:no-?reply|do-?not-?reply|notifications?|alerts?|updates?|orders?|shipment-tracking|tracking|onlineservice|service|services|discover|myclaim|digital-no-reply|auto-confirm|mailer|postmaster|calendar-notification)$/i;
/** Notices a machine sends that do want something done. */
const TO_DO = /\b(?:invoices?|bill|past due|overdue|payment due|signature requested|approval needed|action (?:needed|required)|return request)\b/i;

/** Mail sent to a list: it says how to leave it, or comes from a shared address he never wrote to. */
const MAILING = /\bss_campaign_|\bmailchimp\b|\bunsubscribe\b|\bmanage (?:your )?preferences\b|\bview (?:this|it|email|in).{0,24}(?:browser|webpage)\b|\bread on our website\b/i;
function isMailing(m, benSpoke) {
  const [local, domain = ''] = (addressesIn(m.from).at(-1) || '').split('@');
  return MAILING.test(`${m.body || ''} ${m.snippet || ''}`) || (!benSpoke && !m.body && (/^(?:info|hello|team|office)$/.test(local) || local === domain.split('.')[0]));
}

/** What the sender wrote themselves: no quoted or forwarded mail, no links. */
function ownWords(m) {
  return String(m.body || unescapeHtml(m.snippet || ''))
    .split(/\bOn (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? /)[0]
    .split(/-{4,}\s*Forwarded message|Begin forwarded message|\n-{2,}|\bFrom: /i)[0]
    .replace(/<?https?:\/\/\S+/g, ' ');
}

/** The first sentence that asks for something, or ''. */
export function askIn(text) {
  const lines = String(text || '').replace(/https?:\/\/\S+/g, ' ').split(/(?<=[.!?])\s+|\n{2,}/).map(s => s.replace(/\s+/g, ' ').trim());
  return lines.find(s => hasWords(s) && !COURTESY.test(s) && (/\?/.test(s) || REQUEST.test(s))) || '';
}

const namesBen = text => /(?<![a-z\u00c0-\u024f]){{NAME_PATTERN}}(?![a-z\u00c0-\u024f])/i.test(text);

// Someone who has not had what he ticked as done often says so without a question.
const CHASE = /\bstill (?:need|waiting|have(?: not|n.t)|missing)\b|\b(?:have|has|did)(?: not|n.t) (?:yet |actually )?(?:had|heard|received|seen|got|gotten|get|arrived?|come)\b|\bnever (?:got|received|arrived|came)\b|\bnot (?:yet )?(?:received|arrived|here yet)\b|\b(?:checking in|follow(?:ing)?[- ]up|remind(?:er|ing)?|any (?:news|update|word))\b/i;
const chaseIn = text => String(text || '').split(/(?<=[.!?])\s+|\n{2,}/).map(s => s.replace(/\s+/g, ' ').trim()).find(s => CHASE.test(s)) || '';

/**
 * @param settledAt when he dealt with this thread: what was asked before that is settled
 * @returns {{ ask: string, quiet: string }} the asking sentence, or why nothing is asked.
 */
export function askOfMail(convo, settledAt = 0) {
  const speaking = (convo.messages || []).filter(m => !m.isAside);
  const since = speaking.slice(speaking.findLastIndex(m => m.fromMe) + 1).filter(m => !m.fromMe && !(m.internalDate <= settledAt));
  const latest = since.at(-1) || convo.latestMessage;
  if (!latest) return { ask: '', quiet: '' };
  const subject = String(latest.subject || '');
  const local = (addressesIn(latest.from).at(-1) || '').split('@')[0];
  if (/^\s*(?:updated )?invitation:|^\s*updated:.*<>/i.test(subject)) return { ask: '', quiet: 'A calendar invitation. The ones you have not answered are listed by themselves.' };
  if (/verification code/i.test(subject)) return { ask: '', quiet: 'A code that has expired.' };
  if (TO_DO.test(subject)) return { ask: '', quiet: '' };
  if (MACHINE.test(local) || isBulkSender(latest)) return { ask: '', quiet: 'An automatic notice.' };

  const benSpoke = speaking.some(m => m.fromMe);
  const letters = since.filter(m => !isMailing(m, benSpoke));
  if (!letters.length) return { ask: '', quiet: 'A mailing.' };

  // "Coree, are you free?" is for Coree, whoever else reads it.
  const others = (convo.messages || []).filter(m => !m.fromMe).map(m => displayName(m.from).split(/\s/)[0]).filter(n => /^\p{Lu}\p{L}+$/u.test(n) && !namesBen(n));
  const toOther = s => others.some(n => new RegExp(`^(?:hi |hello |dear )?${n}\\s*[,:]|\\b${n}\\?`, 'iu').test(s));

  const said = letters.map(m => ({ words: ownWords(m), cut: !m.body, only: m.onlyToBen }));
  // In a larger group a question is his when it names him or goes to him alone. On a
  // thread that was on his list before, one that names nobody may well be the next one.
  const group = participantsOf(convo).size > 4;
  for (const m of [...said].reverse()) {
    const ask = askIn(m.words) || (settledAt && chaseIn(m.words));
    if (ask && !toOther(ask) && (!group || settledAt || m.only || namesBen(m.words))) return { ask, quiet: '' };
  }
  if (group && said.some(m => askIn(m.words))) return { ask: '', quiet: 'It asks the group, not you by name.' };
  if (!said.some(m => hasWords(m.words))) return { ask: '', quiet: 'Passed on to you without a question.' };
  return { ask: '', quiet: said.some(m => m.cut) ? 'Its first lines ask nothing. The rest was not read.' : 'It asks nothing.' };
}

/** The same for a chat: everything sent since he last wrote, or the words kept with the item. */
export function askOfTexts({ texts, handle = '', name = '', mine = [], chased = false }) {
  const words = texts.filter(t => !isTapback(t));
  if (mine.some(m => m.toLowerCase() === String(handle).toLowerCase())) return { ask: '', quiet: 'A note to yourself.' };
  if (isShortcode(handle) || /\(filtered\)|@rbm\.goog$/i.test(handle) || /^\d{7,9}$/.test(handle) || /\breply stop\b/i.test(words.join(' '))) return { ask: '', quiet: 'An automatic text.' };
  const ask = [...words].reverse().map(w => askIn(w) || (chased && chaseIn(w))).find(Boolean) || '';
  // Someone outside his contacts who asks may be a real person; spam mostly brings a link or an offer.
  if (!ask) return { ask, quiet: 'It asks nothing.' };
  return name === handle && /@|\b(?:apply|offer|openings?|salary|remote)\b/i.test(`${handle} ${words.join(' ')}`) ? { ask: '', quiet: 'From someone who is not in your contacts.' } : { ask, quiet: '' };
}

/**
 * Why an open item needs nothing from him, or '' if it stays on the list.
 * `item` is a task or a thread; `thread` is the thread behind a task, when it was read.
 */
export function quietReason(item, thread, now, mine = []) {
  if (item.priority === 'high' || item.putBack) return '';
  const at = Date.parse(item.askedAt || item.addedAt || item.date || '');
  const age = at ? (now - at) / DAY : 0;
  if (String(item.conversationKey || '').startsWith('imsg:')) {
    const handle = item.conversationKey.slice(5);
    const name = (String(item.text || '').match(/^Reply to iMessage from (.+)$/) || [])[1] || '';
    const found = item.quiet !== undefined ? item : askOfTexts({ texts: [item.context || ''], handle, name, mine });
    return found.quiet || (age > TEXT_DAYS ? 'An older text. Your Mac sends only the last two days, so an answer to it would not show here.' : '');
  }
  if (age > MAIL_DAYS) return 'Over a month old, with nothing new since.';
  const quiet = thread?.quiet ?? item.quiet;
  if (quiet !== undefined) return quiet;
  // The thread has left the scan, so only its subject is left to judge by.
  const subject = String(item.subject || String(item.text || '').replace(/^(?:Review|Follow up): /, ''));
  return item.origin === 'email' && /^Review:/.test(item.text || '') && !TO_DO.test(subject) ? 'A notice, not a request.' : '';
}
