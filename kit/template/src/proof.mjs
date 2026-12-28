/**
 * What shows that an action has been done, and whether it has happened yet.
 *
 * The analysis step says, per action, what would prove it ("doneWhen"): {{NAME}}
 * writes to someone, a confirmation arrives, the calendar changes. This module
 * checks that request when the brief is merged, and later looks for the proof
 * in the mail, texts and calendars. It is plain matching, run nightly and by the
 * background refresh, and it never decides that something does not matter.
 *
 * Two strengths. "Sure" ticks the box. Anything weaker only asks "Looks done?",
 * because a box ticked wrongly hides a real deadline. So a doubtful match always
 * goes the weaker way, and a calendar that could not be read proves nothing.
 */
import { addressesIn, canonAddress } from './continuity.mjs';
import { displayName, eventKey, isTapback } from './refs.mjs';

const DAY = 86400000;
const norm = s => String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const ms = iso => Date.parse(iso) || 0;
const titleOf = e => String(e?.title || '').replace(/ \(declined\)$/, '');
const sameEvent = (a, b) => norm(titleOf(a)) === norm(titleOf(b));
const list = v => [].concat(v ?? []).map(x => String(x).trim()).filter(Boolean);

/** Anyone can have an address here, so the domain alone names nobody. */
const SHARED = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'pm.me', 'proton.me', 'protonmail.com', 'earthlink.net', 'comcast.net', 'verizon.net']);

/** Words that turn "payment received" into its opposite, or into a promise. */
const DOUBT = /\b(?:(?:did|have|has|had|was|were|is|could|can)(?:n't| not)|cannot|can't|won't|not yet|never|once we|when we|if (?:we|you)|unable|declined|failed|unsuccessful|reminder|overdue|past due|scheduled|pending|will be)\b/;

// ── what the brief asks for ──────────────────────────────────────────────────

/**
 * Turn a step's `doneWhen` into something that can be looked for.
 * @returns {{ proof: object[], problems: string[] }}
 */
export function resolveProof(doneWhen, { refs = {}, events = [], kit = null, mine = [] } = {}) {
  const problems = [];
  const own = new Set(mine.map(canonAddress));
  const known = new Set(Object.values(refs).flatMap(r => [r.from, ...(r.to || [])]).filter(Boolean));

  /** A person: a message that names them, an address, or an organization's domain. */
  const person = (value, side) => {
    const who = String(value || '').trim();
    const r = refs[who];
    if (r?.kind === 'text') return { chat: r.thread, name: r.fromMe ? '' : r.who };
    if (r?.kind === 'email') {
      const addresses = (r.fromMe ? r.to || [] : [r.from]).filter(a => a && !own.has(a));
      if (addresses.length) return { addresses, name: r.fromMe ? '' : r.who };
      problems.push(`"${side}": ${who} does not show who the other person is`);
      return null;
    }
    if (who.includes('@')) {
      const address = canonAddress(who);
      if (own.has(address)) problems.push(`"${side}": ${who} is {{NAME}}'s own address`);
      else if (!known.has(address)) problems.push(`"${side}": ${who} is not in the gathered mail; copy the address, or cite a message from that person`);
      else return { addresses: [address], name: '' };
      return null;
    }
    const domain = who.toLowerCase().replace(/^www\./, '');
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
      if (SHARED.has(domain)) problems.push(`"${side}": anyone can write from ${domain}; give the full address`);
      else if (![...known].some(a => at(a, domain))) problems.push(`"${side}": nobody at ${domain} is in the gathered mail`);
      else return { domain, name: '' };
      return null;
    }
    problems.push(`"${side}": "${who}" must be the short name of an email or text, an address, or a domain`);
    return null;
  };

  const findEvent = value => {
    const key = refs[value]?.kind === 'event' ? refs[value].key : value?.title ? eventKey(value) : '';
    const hit = key && events.find(e => eventKey(e) === key || (sameEvent(e, value) && ms(e.start) === ms(value.start)));
    if (!hit) problems.push(`"event": no such event in the next 30 days; give its short name (c1), or its title and start`);
    return hit || null;
  };

  const proof = [].concat(doneWhen || []).map(want => {
    const kinds = ['to', 'from', 'calendar'].filter(k => want?.[k]);
    if (kinds.length !== 1) { problems.push('each entry needs exactly one of "to", "from" or "calendar"'); return null; }
    const maybe = want.maybe === true;

    if (want.to) {
      const who = person(want.to, 'to');
      return who && { kind: 'sent', ...who, words: list(want.about), maybe };
    }
    if (want.from) {
      const says = list(want.says);
      // One word is never enough: "receipt" is in many a firm's small print.
      const short = says.find(s => !/\S\s+\S/.test(s));
      if (short) problems.push(`"says": "${short}" is one word; give the phrase a confirmation would use, such as "payment received"`);
      if (want.amount && !/\d/.test(want.amount)) problems.push(`"amount": "${want.amount}" is not an amount`);
      const who = person(want.from, 'from');
      return who && { kind: 'received', ...who, words: says, amount: want.amount ? String(want.amount) : '', maybe };
    }

    const what = want.calendar;
    if (what === 'changed') {
      if (!['calendar_change', 'calendar_add'].includes(kit?.kind)) { problems.push('"calendar": "changed" needs an actionKit of kind calendar_change or calendar_add on the same item'); return null; }
      const target = kit.kind === 'calendar_change' ? kit.change : kit.event;
      const moved = kit.kind === 'calendar_change' && ['start', 'end'].some(k => ms(kit.event[k]) !== ms(target[k]));
      const place = kit.kind === 'calendar_change' && norm(target.location) !== norm(kit.event.location) ? target.location : '';
      return { kind: 'event', state: 'shown', title: titleOf(kit.event), start: target.start, end: kit.kind === 'calendar_add' || !moved ? '' : target.end, location: place, maybe };
    }
    if (what === 'answered' || what === 'moved') {
      const e = findEvent(want.event);
      return e && { kind: 'event', state: what, title: titleOf(e), start: e.start, calendarId: e.calendarId || '', maybe };
    }
    problems.push(`"calendar": "${what}" is not one of changed/answered/moved`);
    return null;
  }).filter(Boolean);
  return { proof, problems };
}

// ── looking for it ───────────────────────────────────────────────────────────

const at = (address, domain) => address.endsWith(`@${domain}`) || address.endsWith(`.${domain}`);
const isThem = (p, addresses) => p.domain ? addresses.some(a => at(a, p.domain)) : addresses.some(a => (p.addresses || []).includes(a));

/**
 * The mail, texts and calendars in the one shape the matching below reads.
 * `calendars` lists the ones that were read: absence from any other says nothing.
 */
export function gatherEvidence({ conversations = [], texts = [], events = [], calendars = [], now = new Date() }) {
  const messages = [];
  for (const c of conversations) {
    const names = [c.conversationKey, ...(c.aliases || [])];
    for (const m of c.messages || []) {
      if (!m.internalDate) continue;
      messages.push({ channel: 'email', names, at: m.internalDate, fromMe: Boolean(m.fromMe), aside: Boolean(m.isAside), from: m.from, others: `${m.to || ''}, ${m.cc || ''}`, subject: m.subject || '', text: m.body || m.snippet || '' });
    }
  }
  for (const m of texts) {
    if (!Date.parse(m.date)) continue;
    messages.push({ channel: 'text', names: [`imsg:${m.chat_id || m.handle || 'unknown'}`], at: Date.parse(m.date), fromMe: Boolean(m.is_from_me), aside: isTapback(m.text), from: m.sender_name || m.handle || '', others: '', subject: '', text: m.text || '' });
  }
  return { messages: messages.sort((a, b) => a.at - b.at), events, calendars: new Set(calendars), now: now.getTime() };
}

/** The recipient as the message named them: "Lena Ortiz", or the bare address. */
const recipient = (p, m) => displayName(m.others.split(/,(?![^<]*>)(?=[^"]*(?:"[^"]*"[^"]*)*$)/).find(x => isThem(p, addressesIn(x))) || '');

const amounts = text => [...String(text).matchAll(/\d[\d,]*(?:\.\d{2})?/g)].map(x => Number(x[0].replace(/,/g, '')));

/** The first proof of one kind, as { sure, how, at }, or null. `calendar` marks a time that is only when it was noticed. */
function look(p, watch, evidence) {
  const asked = watch.since || 0;
  // A weak sign counts only if the brief was written without knowing of it.
  const fresh = Math.max(asked, watch.briefedAt || 0);
  const result = (m, sure, how) => {
    const found = { sure: sure && !p.maybe, how, at: m.at, ...(m.calendar ? { calendar: true } : {}) };
    return found.sure || m.at > fresh ? found : null;
  };
  const best = found => { const all = found.filter(Boolean); return all.find(x => x.sure) || all.at(-1) || null; };

  if (p.kind === 'reply') {
    return best(evidence.messages.filter(m => m.fromMe && m.at > asked && m.names.some(n => p.names.includes(n)) && (m.channel === 'text' || !m.aside))
      .map(m => result(m, true, 'You answered')));
  }
  if (p.kind === 'sent') {
    return best(evidence.messages.filter(m => m.fromMe && m.at > asked && (p.chat ? m.names.includes(p.chat) : m.channel === 'email' && isThem(p, addressesIn(m.others)))).map(m => {
      if (m.channel === 'text' && m.aside) return null;
      const said = norm(`${m.subject} ${m.text}`);
      // A forward may carry the words without his having said them.
      return result(m, p.words.some(w => said.includes(norm(w))) && !m.aside, m.channel === 'text' ? `You texted${p.name ? ` ${p.name}` : ''}` : `You emailed ${recipient(p, m)}`);
    }));
  }
  if (p.kind === 'received') {
    return best(evidence.messages.filter(m => !m.fromMe && !m.aside && m.at > asked && (p.chat ? m.names.includes(p.chat) : m.channel === 'email' && isThem(p, addressesIn(m.from).slice(-1)))).map(m => {
      const body = norm(m.text), subject = norm(m.subject), all = `${subject} | ${body}`;
      const phrase = p.words.map(norm).find(w => all.includes(w));
      if (p.words.length && !phrase) return null;
      const i = phrase ? all.indexOf(phrase) : 0;
      const doubtful = DOUBT.test(subject) || DOUBT.test(all.slice(Math.max(0, i - 120), i + (phrase || '').length + 120));
      const paid = !p.amount || amounts(all).includes(amounts(p.amount)[0]);
      return result(m, Boolean(phrase) && !doubtful && paid, `${m.channel === 'text' ? 'Text' : 'Email'} from ${displayName(m.from)}`);
    }));
  }

  // Calendar. There is no record of when it was changed, only that it is so now.
  const seen = { at: evidence.now, calendar: true };
  const start = ms(p.start);
  if (p.state === 'shown') {
    const hit = evidence.events.some(e => sameEvent(e, p) && ms(e.start) === start && (!p.end || ms(e.end) === ms(p.end)) && (!p.location || norm(e.location) === norm(p.location)));
    return hit ? result(seen, true, 'Your calendar shows it') : null;
  }
  const there = evidence.events.filter(e => sameEvent(e, p) && ms(e.start) === start);
  if (p.state === 'answered') {
    const answer = there.map(e => e.benResponse).find(r => ['accepted', 'tentative', 'declined'].includes(r));
    return answer ? result(seen, true, { accepted: 'You said yes in Calendar', tentative: 'You said maybe in Calendar', declined: 'You said no in Calendar' }[answer]) : null;
  }
  // Gone from its old time. Only a calendar that was read can show that, and
  // only while the event would still be listed: a past one drops out by itself.
  if (!evidence.calendars.has(p.calendarId) || start <= evidence.now || start >= evidence.now + 29 * DAY) return null;
  if (there.some(e => e.benResponse !== 'declined')) return null;
  return result(seen, true, there.length ? 'You said no in Calendar' : 'No longer at that time in your calendar');
}

/** Everything on the watch list that now looks done. */
export function checkWatch(watch, evidence) {
  return (watch || []).map(w => {
    const found = (w.proof || []).map(p => look(p, w, evidence)).filter(Boolean);
    const hit = found.find(x => x.sure) || found[0];
    return hit ? { id: w.id, ...hit } : null;
  }).filter(Boolean);
}

/** Whether the calendars need reading at all. */
export const needsCalendar = watch => (watch || []).some(w => (w.proof || []).some(p => p.kind === 'event'));

/**
 * What to keep watching until the next brief: each of its steps and every invitation
 * still unanswered. A step nothing could prove is kept too, since he may tick it.
 * `asked` is the moment the page counts a tick from. The rest is what the record of
 * finished things needs once it is done (done.mjs).
 */
export function buildWatch(brief, invitations = [], now = new Date()) {
  const briefedAt = now.getTime();
  const steps = [
    ...(brief?.items || []).filter(i => i.status !== 'resolved').flatMap(i => (i.story?.steps || []).map(s => ({ ...s, account: i.account || s.account, story: i.id, about: i.title }))),
    ...(brief?.extraSteps || [])
  ];
  const watch = steps.map(s => ({
    id: s.id, text: s.text, account: s.account || '', tasks: s.tasks || [], story: s.story || '', about: s.about || '',
    thread: s.thread || '', aliases: s.aliases || [], kind: s.source?.kind || '', href: s.source?.href || '', asked: s.event ? 0 : s.asked || 0, since: s.since || 0, briefedAt: s.briefedAt || briefedAt,
    proof: [...(s.byReply && s.thread ? [{ kind: 'reply', names: [...new Set([s.thread, ...(s.aliases || [])])] }] : []), ...(s.proof || [])]
  }));
  const asked = new Set(steps.filter(s => (s.proof || []).some(p => p.kind === 'event' && p.state === 'answered')).map(s => s.event));
  for (const e of invitations) {
    if (asked.has(eventKey(e))) continue; // one of the steps looks for that already
    watch.push({ id: `invite:${eventKey(e)}`, text: `Answer the invite: ${titleOf(e)}`, account: e.openAccount || e.calendarId || '', tasks: [], since: 0, briefedAt, proof: [{ kind: 'event', state: 'answered', title: titleOf(e), start: e.start, calendarId: e.calendarId || '' }] });
  }
  return watch;
}
