/**
 * Which of {{NAME}}'s accounts a thread, or a file linked in it, belongs to.
 *
 * His personal inbox receives copies of most work mail, and the page used to
 * open that copy every time. Answering from it sends work mail from the wrong
 * address, and files linked in it open under an account they were never shared
 * with. So each thread has a home: the account it was addressed to. The
 * personal copy stays available as a second link.
 */
import { accountOf } from './person.mjs';
import { addressesIn, canonAddress } from './continuity.mjs';

const isPersonal = email => /@(gmail|googlemail)\.com$/i.test(email);
const domainOf = address => String(address || '').split('@')[1] || '';

function pick(candidates, { sender, answeredFrom }) {
  if (candidates.length < 2) return candidates[0];
  if (candidates.includes(answeredFrom)) return answeredFrom;
  const work = candidates.filter(c => !isPersonal(c));
  return work.find(c => domainOf(c) === domainOf(sender)) || work[0] || candidates[0];
}

/** The account one message belongs to: who it was sent to, or sent from. */
export function messageHome(msg, benEmails, answeredFrom = '') {
  const mine = field => {
    const seen = new Set(addressesIn(field));
    return benEmails.filter(e => seen.has(canonAddress(e)));
  };
  if (msg.fromMe) return mine(msg.from)[0] || msg.sourceAccount;
  const sender = addressesIn(msg.from).at(-1);
  const addressed = pick(mine(msg.to), { sender, answeredFrom }) || pick(mine(msg.cc), { sender, answeredFrom });
  if (addressed) return addressed;
  // Sent to a list or bcc'd: a work mailbox that received it is the reason he has it.
  const seen = benEmails.filter(e => (msg.accountsSeen?.length ? msg.accountsSeen : [msg.sourceAccount]).includes(e));
  return pick(seen, { sender, answeredFrom }) || msg.sourceAccount;
}

/** Decided by the newest message from someone else, since that is what he answers. */
export function homeAccount(convo, benEmails) {
  const answer = convo.benAnswer;
  const answeredFrom = answer ? messageHome(answer, benEmails) : '';
  const incoming = [...(convo.messages || [])].reverse().find(m => !m.fromMe && !m.isAside);
  const msg = incoming || convo.latestMessage;
  return msg ? messageHome(msg, benEmails, answeredFrom) : '';
}

/**
 * Where to open a thread. Gmail thread ids are per mailbox, so the home link
 * exists only if that mailbox's own id is known. `missingFrom` names the home
 * account when the thread could not be found there.
 */
export function threadLinks(convo, threadIds, benEmails) {
  const home = homeAccount(convo, benEmails);
  const personal = benEmails.find(e => isPersonal(e) && threadIds[e]);
  const open = threadIds[home] ? home : personal || Object.keys(threadIds)[0] || '';
  return {
    home,
    viewThreadAccount: open,
    viewThreadId: threadIds[open] || '',
    missingFrom: open && open !== home ? home : '',
    ...(personal && personal !== open ? { copyAccount: personal, copyThreadId: threadIds[personal] } : {})
  };
}

/** Drive files linked anywhere in the thread, newest first, each with its account. */
export function threadFiles(convo, benEmails, limit = 3) {
  const answeredFrom = convo.benAnswer ? messageHome(convo.benAnswer, benEmails) : '';
  const out = new Map();
  for (const m of [...(convo.messages || [])].reverse()) {
    for (const f of m.files || []) {
      const had = out.get(f.id);
      if (!had) out.set(f.id, { ...f, account: messageHome(m, benEmails, answeredFrom) });
      else if (!had.title && f.title) had.title = f.title;
    }
  }
  return [...out.values()].slice(0, limit);
}

/**
 * A link that opens under one particular account.
 *
 * `authuser` alone is not enough for the work accounts: if the browser is not
 * signed in to that one, Google drops him on the default account's home page.
 * The account chooser asks him to sign in instead, then continues to the link.
 */
export function openAs(account, url) {
  if (!url) return '';
  const target = new URL(url);
  // Only Google understands these. Anything else, such as Outlook, opens as it is.
  if (!/(^|\.)google\.com$/.test(target.hostname)) return target.toString();
  if (account) target.searchParams.set('authuser', account);
  if (!account || isPersonal(account)) return target.toString();
  return `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(account)}&continue=${encodeURIComponent(target)}`;
}

/** Where Microsoft shows mail, events and files. Nothing else may pass for a link of theirs. */
export const microsoftLink = url => (/^https:\/\/(?:[\w-]+\.)*(?:outlook\.com|live\.com|office\.com|office365\.com|sharepoint\.com|microsoft365\.com|cloud\.microsoft|1drv\.ms)\//i.test(String(url || '')) ? String(url) : '');

/** A conversation in Outlook is known by its address, one in Gmail by its id. */
export function gmailThreadUrl(account, threadId) {
  if (/^https:/i.test(threadId || '')) return microsoftLink(threadId);
  if (accountOf(account)?.kind === 'microsoft') return '';
  return threadId ? openAs(account, `https://mail.google.com/mail/u/#all/${encodeURIComponent(threadId)}`) : '';
}
