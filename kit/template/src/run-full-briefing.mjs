/**
 * Full daily briefing gather — Steps 1–6 + iMessage + weekSchedule
 * Writes briefing.json and /tmp/briefing-state.json for the state update step.
 */

import './trouble.mjs';
import fs from 'node:fs';
import { getAccessToken } from './google-auth.mjs';
import { emptyState } from './drive-state.mjs';
import { loadDurableState } from './state-store.mjs';
import { scanConfiguredMailboxes, loadConnectorMessages, personalToRead } from './gmail-api.mjs';
import { dedupeMessages, groupConversations, reconcileThreadStatus, isBulkSender, possibleAnswer } from './continuity.mjs';
import { isConnectorAccount, loadAccounts } from './accounts.mjs';
import { onlyChosen } from './chosen.mjs';
import { loadDriveFiles } from './drive-files.mjs';
import { loadImessageExport, LAGGING_AFTER_HOURS } from './imessage-store.mjs';
import { eventsIn, filesIn, loadBoxes, mailIn } from './mailboxes.mjs';
import { aboutSenders, listed as texterList, nameTexts, namesMissing, renameTasks, sayNames } from './names.mjs';
import { mailboxes, reads, sources } from './person.mjs';
import { isSetAside, carryForwardTasks, answeredInAnotherChat, applyReplyCompletions, retainTasks, dedupeTasks, extractReplyObservations, conversationIndex } from './tasks.mjs';
import { messageHome, threadLinks, threadFiles } from './home-account.mjs';
import { attachedTo, bestLinks, linksInEvent, linksInText } from './links.mjs';
import { excerpts } from './words.mjs';
import { buildDigest, answerIndex, isBulk, lookupIds, unescapeHtml } from './thread-digest.mjs';
import { askOfMail, askOfTexts } from './asks.mjs';
import { buildRefs, displayName, eventKey, groupTexts, guestNames, hasWords, isShortcode, isTapback } from './refs.mjs';
import { EVENTS_FILE, SOURCES_FILE, isImported, sourceIndex } from './action-kit.mjs';
import { findProposal } from './scheduling.mjs';
import { benResponseTo, listCalendars, listEvents, loadConnectorEvents } from './calendar-api.mjs';
import { checkWatch, gatherEvidence } from './proof.mjs';
import { scheduleFor } from './run-kind.mjs';
import { buildUpdate } from './update-digest.mjs';
import { SORT_FILE, readChoices, sortMail, sortText, wishesText } from './buckets.mjs';
import { applyTicks, loadTicks, readTicks } from './ticks.mjs';
import { keepRecord, readUpTo } from './done.mjs';
import { isNew, projectLines, startProjects } from './projects.mjs';
import { holds, isOwn, oldFiles, ownLines, putOff, takeLater, takeOwn } from './own.mjs';

// ── STEP 1: Dates ─────────────────────────────────────────────────────────────
const TZ = '{{TIME_ZONE}}';
const now = new Date();

function localDate(date, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const obj = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${obj.year}-${obj.month}-${obj.day}`;
}

function formatDateLabel(date, tz) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  }).format(date);
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

// Detect current NY offset (EDT = -4, EST = -5)
function nyOffset(date) {
  const utcHour = date.getUTCHours();
  const nyDate = new Date(date.toLocaleString('en-US', { timeZone: TZ }));
  const diff = Math.round((nyDate - date) / 3600000);
  return diff >= 0 ? `+0${diff}:00` : `-0${Math.abs(diff)}:00`;
}

const todayISO = localDate(now, TZ);
const tomorrowISO = localDate(addDays(now, 1), TZ);
const NY_OFFSET = nyOffset(now);

// The brief is written at 5pm for an evening read, so section 5 covers
// TOMORROW — by the time he opens it, today's commitments are behind him. It
// covered today while the run was at 7am. The briefing JSON keys stay
// `tomorrowSchedule` / `eventsTomorrow` / `tomorrowLabel` throughout, because
// the schema and five other consumers read those names; only the day they
// describe has moved. A run before 3 PM covers today instead, and an update keeps
// to the day of the briefing it updates. BRIEFING_SCHEDULE_DAY overrides both.
const updating = process.argv.includes('--update');
const assistantState = onlyChosen(loadState());
if (updating && !assistantState.lastBrief?.brief) {
  console.error('There is no briefing to update. Write a full one: see prompts/routine-prompt.md');
  process.exit(1);
}
const schedule = process.env.BRIEFING_SCHEDULE_DAY || (updating && assistantState.lastBrief.schedule) || scheduleFor(now);
const scheduleISO = schedule === 'today' ? todayISO : tomorrowISO;
const scheduleMin = `${scheduleISO}T00:00:00${NY_OFFSET}`;
const scheduleMax = `${scheduleISO}T23:59:59${NY_OFFSET}`;
const weekMin = `${todayISO}T00:00:00${NY_OFFSET}`;  // the week always starts today
const weekMax = `${localDate(addDays(now, 6), TZ)}T23:59:59${NY_OFFSET}`;

console.log(`STEP 1: today=${todayISO}  schedule day=${scheduleISO}  offset=${NY_OFFSET}  week window=${weekMin} to ${weekMax}`);

// ── Credentials ───────────────────────────────────────────────────────────────
const accounts = loadAccounts();
const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
const liveUrl = process.env.GITHUB_PAGES_URL || '';

if (accounts.some(a => !isConnectorAccount(a)) && (!clientId || !clientSecret)) throw new Error('Missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET');
if (!accounts.length) throw new Error('GMAIL_ACCOUNTS_JSON is empty');

// ── STEP 2: Load durable state ────────────────────────────────────────────────
// Memory lives encrypted in the repo (state.enc on claude/briefing) — no Google
// token or connector involved. See state-store.mjs for the precedence order.
function loadState() {
  try {
    return loadDurableState();
  } catch (err) {
    console.error('ERROR loading state:', err.message);
    process.exit(1);
  }
}
// Plaintext copy for the agent's analysis step (storylines, patterns, tasks).
fs.writeFileSync('/tmp/current-state.json', JSON.stringify(assistantState, null, 2));

const priorConvos = assistantState.conversations || {};
const ignoredKeys = new Set(Object.keys(assistantState.ignoredConversations || {}));
const snoozedKeys = new Set(
  Object.entries(assistantState.snoozedConversations || {})
    .filter(([, v]) => v.until && v.until > todayISO)
    .map(([k]) => k)
);

// ── STEP 2B: Texts ───────────────────────────────────────────────────────────
// Sent by the Mac to a branch of this repository, if {{NAME}} chose to have them read.
console.log(`This briefing may read: ${sources.join(', ')}`);
const imessageResult = reads('texts') ? loadImessageExport({ now }) : { data: null, status: 'off', ageHours: null };
const imessageData = imessageResult.data;
const imessageStatus = imessageResult.status;
const imessageAgeHours = imessageResult.ageHours;

if (imessageStatus === 'fresh') {
  console.log(`Texts: ${imessageData.messages?.length || 0}, sent by the Mac ${imessageAgeHours.toFixed(1)} hours ago`);
} else if (imessageStatus === 'stale') {
  console.log(`WARN the Mac last sent texts ${imessageData?.exportedAt || 'at an unknown time'}, too long ago to use them`);
} else if (imessageStatus === 'error') {
  console.error(`WARN the texts could not be opened: ${imessageResult.error}`);
} else if (imessageStatus === 'missing') {
  console.log('WARN the Mac has not sent any texts yet');
}

// ── STEP 3: Scan Gmail ────────────────────────────────────────────────────────
console.log('STEP 3: Scanning Gmail…');
const benEmails = accounts.map(a => a.email.toLowerCase());
let mailboxResults;
try {
  // After a missed day the window stretches to cover it, or that mail is never read.
  const lastRun = Math.max(0, ...(assistantState.recentRuns || []).map(r => Date.parse(r.completedAt) || 0));
  const days = lastRun ? Math.min(14, Math.max(2, Math.ceil((now - lastRun) / 86400000) + 1)) : 2;
  if (days > 2) console.warn(`WARN last run was ${days - 1} days ago — search the personal mailbox with newer_than:${days}d too`);
  mailboxResults = await scanConfiguredMailboxes({
    bodies: true,
    days,
    unansweredDays: 14,
    lookup: lookupIds(assistantState.openTasks, assistantState.storylines, now)
  });
} catch (err) {
  console.error('ERROR scanning Gmail:', err.message);
  process.exit(1);
}

const accessTokensByAccount = Object.fromEntries(
  mailboxResults.map(r => [r.account.email, r.accessToken])
);

for (const r of mailboxResults) {
  const sent = r.messages.filter(m => m.labelIds.includes('SENT') && !m.backfill).length;
  console.log(`  ${r.account.email}: ${r.messages.length} messages, ${sent} sent by {{NAME}}`);
}
const oauthMessages = mailboxResults.flatMap(r => r.messages);
// Further accounts send theirs themselves (mailboxes.mjs).
const boxes = loadBoxes({ now });
for (const b of boxes) console.log(b.status === 'fresh' ? `  ${b.email}: sent ${b.sentAt}` : `WARN ${b.email}: ${({ late: `the helper there last sent mail ${b.sentAt}`, old: `the helper there has not sent mail since ${b.sentAt}, so none of it is used`, missing: 'the helper there has not sent anything yet', error: `what the helper there sent could not be opened: ${b.error}` })[b.status]}`);
const connectorMessages = reads('mail') ? loadConnectorMessages(undefined, undefined, mailIn(boxes)) : Object.assign([], { incomplete: [] });
// What a helper sent after the last briefing is news now, even if it was written before it.
for (const m of connectorMessages) {
  const box = boxes.find(b => b.email === m.sourceAccount), had = box && Date.parse(assistantState.boxesAt?.[box.email]);
  if (had && m.internalDate > had) m.arrivedAt = Date.parse(box.sentAt);
}
for (const a of mailboxes) console.log(`  ${a.email}: ${connectorMessages.filter(m => m.sourceAccount === a.email).length} messages`);
if (reads('mail') && !connectorMessages.length) console.warn('WARN no personal mail was supplied — say so in the bottom line');
const allMessages = [...oauthMessages, ...connectorMessages];
console.log(`Raw messages: ${allMessages.length} (oauth=${oauthMessages.length}, connector=${connectorMessages.length})`);

const deduped = dedupeMessages(allMessages);
console.log(`After dedupe: ${deduped.length}`);

const conversations = reconcileThreadStatus(groupConversations(deduped, benEmails));
console.log(`Conversations: ${conversations.length}`);
const continued = conversations.filter(c => c.status === 'thread_continued').length;
console.log(`Already answered by {{NAME}} (thread continued without him): ${continued}`);

const mixed = conversations.filter(c => c.benAnswer && c.messages.some(m => !m.fromMe) && c.accountsSeen.length > 1).length;
console.log(`Threads joined across accounts that include an answer from {{NAME}}: ${mixed}`);

// Filter out ignored / snoozed, and older threads fetched only as evidence.
const activeConvos = conversations.filter(c => {
  if (c.messages.every(m => m.backfill)) return false;
  return !c.aliases.some(k => ignoredKeys.has(k) || snoozedKeys.has(k));
});

// A thread's key can change once its header-ful copy turns up, so remembered
// facts are looked up under every key it has had.
const priorFor = convo => convo.aliases.map(k => priorConvos[k]).find(Boolean);
console.log(`Active conversations: ${activeConvos.length}`);

// ── STEP 4: Scan Calendar ─────────────────────────────────────────────────────
console.log('STEP 4: Scanning calendar…');
const allCalendars = [];
const scheduleEvents = [];
const weekEvents = [];
const seenCalIds = new Set();
const invitations = []; // next 30 days, with his answer
const upcoming = []; // everything in the next 30 days, for the actions the brief proposes
const calendarsRead = new Set(); // only these can show that an event has gone

for (const account of accounts) {
  // Connector accounts have no usable OAuth token; their calendar is supplied by
  // the agent through the Calendar connector and added after this loop.
  if (isConnectorAccount(account)) continue;
  const refreshToken = process.env[account.refreshTokenEnv];
  let accessToken;
  try {
    accessToken = await getAccessToken({ clientId, clientSecret, refreshToken });
  } catch (err) {
    console.error(`Calendar auth error for ${account.email}: ${err.message}`);
    continue;
  }

  try {
    const cals = await listCalendars({ accessToken });
    for (const cal of cals) {
      if (!seenCalIds.has(cal.id)) {
        seenCalIds.add(cal.id);
        allCalendars.push({ id: cal.id, name: cal.summary || cal.id, color: cal.backgroundColor || '#3A7556' });
      }
    }

    // Tomorrow events
    for (const cal of cals) {
      try {
        const evts = await listEvents({ accessToken, calendarId: cal.id, timeMinISO: scheduleMin, timeMaxISO: scheduleMax });
        for (const ev of evts) {
          const key = `${ev.summary || '(no title)'}${benResponse(ev) === 'declined' ? ' (declined)' : ''}|${ev.start?.dateTime || ev.start?.date}`;
          if (!scheduleEvents.find(e => `${e.title}|${e.start}` === key)) {
            scheduleEvents.push(buildEvent(ev, cal));
          }
        }
      } catch (_) {}
    }

    for (const cal of cals) {
      try {
        const until = addDays(now, 30).toISOString();
        for (const ev of await listEvents({ accessToken, calendarId: cal.id, timeMinISO: now.toISOString(), timeMaxISO: until })) {
          const e = buildEvent(ev, cal);
          if (!upcoming.some(x => x.title === e.title && x.start === e.start)) upcoming.push({ ...e, readOnly: isImported(cal.id) });
          if (e.benResponse && !invitations.some(x => x.title === e.title && x.start === e.start)) invitations.push(e);
        }
        calendarsRead.add(cal.id);
      } catch (_) {}
    }

    // Week events
    for (const cal of cals) {
      try {
        const evts = await listEvents({ accessToken, calendarId: cal.id, timeMinISO: weekMin, timeMaxISO: weekMax });
        for (const ev of evts) {
          const key = `${ev.summary || '(no title)'}${benResponse(ev) === 'declined' ? ' (declined)' : ''}|${ev.start?.dateTime || ev.start?.date}`;
          if (!weekEvents.find(e => `${e.title}|${e.start}` === key)) {
            weekEvents.push(buildEvent(ev, cal));
          }
        }
      } catch (_) {}
    }
  } catch (err) {
    console.error(`Calendar scan error for ${account.email}: ${err.message}`);
  }
}

// His personal calendar, saved by the agent from the Calendar connector. The same
// meeting is often on a work calendar too, so only what is missing is added.
const connectorEvents = reads('calendar') ? loadConnectorEvents(undefined, eventsIn(boxes)) : [];
for (const { event, calendar } of connectorEvents) {
  const e = buildEvent(event, calendar);
  calendarsRead.add(calendar.id);
  const missingFrom = list => !list.some(x => eventKey(x) === eventKey(e));
  const from = String(e.start || '').slice(0, 10), until = String(e.end || e.start || '').slice(0, 10);
  const lastDay = e.allDay && until > from ? localDate(new Date(Date.parse(`${until}T12:00:00Z`) - 86400000), TZ) : from;
  const day = e.allDay ? null : localDate(new Date(e.start), TZ);
  const on = (first, last) => e.allDay ? from <= last && lastDay >= first : day >= first && day <= last;
  if (on(scheduleISO, scheduleISO) && missingFrom(scheduleEvents)) scheduleEvents.push(e);
  if (on(todayISO, localDate(addDays(now, 6), TZ)) && missingFrom(weekEvents)) weekEvents.push(e);
  if (e.benResponse && Date.parse(e.end || e.start) > now && missingFrom(invitations)) invitations.push(e);
  if (Date.parse(e.end || e.start) > now && Date.parse(e.start) < addDays(now, 30) && missingFrom(upcoming)) upcoming.push({ ...e, readOnly: isImported(calendar.id) || Boolean(calendar.readOnly) });
}
console.log(`Personal calendar: ${connectorEvents.length} events supplied`);

// ── STEP 4B: Files in Google Drive and OneDrive ───────────────────────────────
const drive = reads('drive') ? loadDriveFiles({ mine: benEmails, more: filesIn(boxes), now }) : { read: false, from: [], files: [] };
if (reads('drive')) console.log(drive.read ? `Files: ${drive.files.length} changed lately or with a comment waiting` : 'WARN no list of files was read — say so in the bottom line');

scheduleEvents.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
weekEvents.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
console.log(`Calendar: ${scheduleEvents.length} events on ${scheduleISO}, ${weekEvents.length} this week`);

function benResponse(ev) {
  return benResponseTo(ev, benEmails);
}

// A declined meeting stays listed, so its absence is never a puzzle, but says so.
function buildEvent(ev, cal) {
  return {
    benResponse: benResponse(ev),
    title: `${ev.summary || '(no title)'}${benResponse(ev) === 'declined' ? ' (declined)' : ''}`,
    start: ev.start?.dateTime || ev.start?.date || null,
    end: ev.end?.dateTime || ev.end?.date || null,
    allDay: Boolean(ev.start?.date),
    location: ev.location || '',
    calendarName: cal.summary || cal.id,
    calendarId: cal.id,
    color: cal.backgroundColor || '',
    htmlLink: ev.htmlLink || '',
    links: linksInEvent(ev),
    busy: ev.transparency !== 'transparent',
    openAccount: benEmails.includes(String(cal.id).toLowerCase()) ? cal.id : '',
    ...(cal.readOnly && { lookOnly: true }),
    attendees: (ev.attendees || []).map(a => a.email).filter(Boolean),
    guests: (ev.attendees || []).filter(a => a.email && !a.resource).map(a => ({ email: a.email, name: a.displayName || '' }))
  };
}

// ── STEP 5: Classify emails ───────────────────────────────────────────────────
console.log('STEP 5: Classifying emails…');

const urgent = [], business = [], personal = [], financial = [], newsletter = [], waiting = [], spam = [];
const calendarProposals = [], suggestedReplies = [], todos = [];

const accountIndex = Object.fromEntries(accounts.map((a, i) => [a.email, i]));

// Build gmailLinks for a conversation's latest message. Cross-account duplicates
// are merged during dedup, so per-account thread ids live on
// latestMessage.gmailThreadIdByAccount as well as on individual messages.
function threadIdsByAccount(convo) {
  const byAccount = {};
  for (const msg of convo.messages) {
    for (const [acct, tid] of Object.entries(msg.gmailThreadIdByAccount || {})) {
      if (acct && tid && !byAccount[acct]) byAccount[acct] = tid;
    }
    if (msg.sourceAccount && msg.gmailThreadId && !byAccount[msg.sourceAccount]) {
      byAccount[msg.sourceAccount] = msg.gmailThreadId;
    }
  }
  return byAccount;
}

function buildGmailLinks(convo) {
  return Object.entries(threadIdsByAccount(convo))
    .map(([sourceAccount, gmailThreadId]) => ({ sourceAccount, gmailThreadId }));
}

// Every thread's links, including older ones fetched only as evidence, so the
// merge step can point brief items at the right account whatever they cite.
// Outlook opens a conversation by an address, not by the id it is known by.
const opens = c => Object.fromEntries(Object.entries(threadIdsByAccount(c)).map(([a, id]) => [a, [...c.messages].reverse().find(m => m.sourceAccount === a && m.openAt)?.openAt || id]));
const linksFor = new Map(conversations.map(c => [c, {
  ...threadLinks(c, opens(c), benEmails),
  files: threadFiles(c, benEmails),
  // The file or the software it is about, besides the email itself (links.mjs).
  best: bestLinks(c.messages, m => messageHome(m, benEmails)),
  attached: attachedTo(c.messages)
}]));
fs.writeFileSync('/tmp/thread-links.json', JSON.stringify([...linksFor].map(([c, links]) => ({
  names: c.aliases, threadIds: Object.values(threadIdsByAccount(c)), at: c.latestMessage?.internalDate || 0, links
}))));
const strayed = activeConvos.filter(c => linksFor.get(c).missingFrom).length;
console.log(`Threads opening in the account they were sent to: ${activeConvos.length - strayed} of ${activeConvos.length}`);

// An invitation he has answered in the calendar no longer waits on him.
const answeredEvents = new Set(invitations.filter(e => e.benResponse !== 'needsAction').map(e => e.title.replace(/ \(declined\)$/, '').toLowerCase()));

for (const convo of activeConvos) {
  const latest = convo.latestMessage;
  if (!latest) continue;
  const invited = String(latest.subject || '').match(/^\s*(?:updated )?invitation:\s*(.+?)\s*@ /i);
  if (invited && convo.status === 'waiting_on_ben' && answeredEvents.has(invited[1].toLowerCase())) convo.status = 'fyi';

  const labels = latest.labelIds || [];
  const subject = String(latest.subject || '').toLowerCase();
  const from = String(latest.from || '').toLowerCase();
  const snippet = String(latest.snippet || '');
  const sender = parseSender(latest.from || '');
  const prior = priorFor(convo);
  const answer = convo.benAnswer;
  const elsewhere = possibleAnswer(convo, conversations);

  const latestMsgId = latest.rfcMessageId;
  const priorLatestMsgId = prior?.latestRfcMessageId;
  const hasNewActivity = !prior || latestMsgId !== priorLatestMsgId;

  if (prior?.status === 'done' && !hasNewActivity) continue;
  if (prior?.status === 'ignored' && !hasNewActivity) continue;

  const gmailLinks = buildGmailLinks(convo);
  const links = linksFor.get(convo);
  const { viewThreadAccount, viewThreadId } = links;

  const item = {
    id: convo.conversationKey,
    conversationKey: convo.conversationKey,
    sourceAccount: latest.sourceAccount,
    account: links.home || latest.sourceAccount,
    gmailThreadId: latest.gmailThreadId,
    gmailMessageId: latest.gmailMessageId,
    gmailLinks,
    viewThreadAccount,
    viewThreadId,
    missingFrom: links.missingFrom,
    copyAccount: links.copyAccount || '',
    copyThreadId: links.copyThreadId || '',
    files: links.files,
    links: links.best,
    attached: links.attached,
    sender: latest.from || '',
    senderName: sender.name,
    senderEmail: sender.email,
    // The other side, also when the newest message is {{NAME}}'s own.
    askedByName: displayName([...convo.messages].reverse().find(m => !m.fromMe && !m.isAside)?.from),
    subject: latest.subject || '(no subject)',
    snippet: snippet.slice(0, 200),
    summary: prior?.summary || snippet.slice(0, 200),
    date: latest.date || '',
    askedAt: isoOf(latest.internalDate),
    benAnsweredAt: isoOf(answer?.internalDate),
    benAnsweredFrom: answer?.sourceAccount || '',
    benAnswer: (answer?.body || unescapeHtml(answer?.snippet)).replace(/\s+/g, ' ').slice(0, 200),
    aliases: convo.aliases,
    ...(convo.status === 'waiting_on_ben' ? askOfMail(convo) : {}),
    possibleAnswer: elsewhere ? { at: isoOf(elsewhere.internalDate), from: elsewhere.sourceAccount, subject: elsewhere.subject } : null,
    status: convo.status
  };

  // Spam / Trash
  if (labels.includes('SPAM') || labels.includes('TRASH')) {
    spam.push(item);
    continue;
  }

  // Promotions / Social → newsletter
  if (labels.includes('CATEGORY_PROMOTIONS') || labels.includes('CATEGORY_SOCIAL')) {
    newsletter.push(item);
    continue;
  }

  // Newsletter heuristics
  if (
    subject.includes('newsletter') || subject.includes('unsubscribe') || subject.includes('digest') ||
    from.includes('no-reply') || from.includes('noreply') || from.includes('newsletter') ||
    from.includes('mailchimp') || from.includes('do-not-reply') || from.includes('donotreply') ||
    from.includes('updates@') || from.includes('notifications@') ||
    subject.includes('weekly update') || subject.includes('monthly update')
  ) {
    newsletter.push(item);
    continue;
  }

  // Financial
  const isFinancial =
    subject.includes('invoice') || subject.includes('payment') || subject.includes('receipt') ||
    subject.includes('billing') || subject.includes('statement') || subject.includes('bank') ||
    subject.includes('payroll') || subject.includes('tax') || subject.includes('refund') ||
    subject.includes('donation') || subject.includes('order confirmation') ||
    from.includes('stripe') || from.includes('quickbooks') || from.includes('paypal') ||
    from.includes('venmo') || from.includes('zelle');

  // Urgent
  const isUrgentEmail = isUrgent(latest);
  if (isUrgentEmail) {
    urgent.push(item);
    if (convo.status === 'waiting_on_ben' && hasNewActivity && !isAutoReply(latest)) {
      suggestedReplies.push({
        id: `reply-${convo.conversationKey}`,
        conversationKey: convo.conversationKey,
        account: item.account,
        sourceAccount: item.sourceAccount,
        sender: latest.from,
        senderName: sender.name,
        senderEmail: sender.email,
        to: sender.email,
        subject: latest.subject,
        title: `Reply to: ${latest.subject}`,
        detail: `Urgent message from ${sender.name || sender.email}`,
        body: buildReplyBody(sender.name, latest.subject),
        gmailThreadId: latest.gmailThreadId,
        gmailLinks,
        viewThreadAccount,
        viewThreadId
      });
    }
    continue;
  }

  if (isFinancial) {
    financial.push(item);
    if (convo.status === 'waiting_on_ben' && !isBulkSender(latest)) {
      todos.push({
        id: `todo-fin-${convo.conversationKey}`,
        conversationKey: convo.conversationKey,
        account: item.account,
        sourceAccount: item.sourceAccount,
        priority: 'medium',
        text: `Review: ${latest.subject}`,
        askedAt: item.askedAt,
        askedBy: sender.email,
        subject: latest.subject,
        status: 'open',
        origin: 'email'
      });
    }
    continue;
  }

  // Waiting on other
  if (convo.status === 'waiting_on_other') {
    waiting.push(item);
    continue;
  }
  if (labels.includes('CATEGORY_UPDATES') && convo.status !== 'waiting_on_ben') {
    waiting.push(item);
    continue;
  }

  // Business vs personal
  const isBusiness = isBusinessEmail(latest, accounts);
  if (isBusiness) {
    business.push(item);
  } else {
    personal.push(item);
  }

  // Suggested replies (waiting_on_ben)
  if (convo.status === 'waiting_on_ben' && !isAutoReply(latest) && !latest.fromMe) {
    if (!sender.email.includes('no-reply') && !sender.email.includes('noreply') && sender.email) {
      suggestedReplies.push({
        id: `reply-${convo.conversationKey}`,
        conversationKey: convo.conversationKey,
        account: item.account,
        sourceAccount: item.sourceAccount,
        sender: latest.from,
        senderName: sender.name,
        senderEmail: sender.email,
        to: sender.email,
        subject: latest.subject,
        title: `Reply to: ${latest.subject}`,
        detail: hasNewActivity
          ? `New message from ${sender.name || sender.email}`
          : `Awaiting your reply — from ${sender.name || sender.email}`,
        body: buildReplyBody(sender.name, latest.subject),
        gmailThreadId: latest.gmailThreadId,
        gmailLinks,
        viewThreadAccount,
        viewThreadId,
        _isNew: hasNewActivity
      });
    }
  }

  // Calendar proposals
  if (looksLikeMeeting(latest)) {
    calendarProposals.push({
      id: `proposal-${convo.conversationKey}`,
      conversationKey: convo.conversationKey,
      account: item.account,
      sourceAccount: item.sourceAccount,
      viewThreadAccount,
      viewThreadId,
      title: (latest.subject || 'Meeting').replace(/^(re:|fwd:|fw:)\s*/i, '').trim(),
      start: null,
      end: null,
      location: '',
      detail: snippet.slice(0, 200),
      context: `From: ${sender.name || sender.email}`,
      sourceSender: latest.from,
      sourceSubject: latest.subject,
      calendarId: 'primary'
    });
  }

  // Todos
  if (needsTodo(latest, convo.status, prior)) {
    todos.push({
      id: `todo-${convo.conversationKey}`,
      conversationKey: convo.conversationKey,
      account: item.account,
      sourceAccount: item.sourceAccount,
      priority: 'medium',
      text: `Follow up: ${latest.subject}`,
      askedAt: item.askedAt,
      askedBy: sender.email,
      subject: latest.subject,
      status: 'open',
      origin: 'email'
    });
  }
}

// Sort and cap suggested replies
suggestedReplies.sort((a, b) => (b._isNew ? 1 : 0) - (a._isNew ? 1 : 0));
const trimmedReplies = suggestedReplies.slice(0, 8).map(r => { delete r._isNew; return r; });

// ── STEP 5A: Who the texts are from (names.mjs) ───────────────────────────────
const choices = readChoices(assistantState.sorting);
const { names, people: texters, say } = nameTexts({
  texts: imessageStatus === 'fresh' ? imessageData.messages || [] : [], known: assistantState.names, typed: choices.docs.names?.map, conversations, mine: benEmails, now
});
// What was written while there was only a number reads with the name from now on.
for (const k of ['openTasks', 'setAside', 'done', 'watch', 'pastWatch', 'lastBrief', 'storylines', 'projects']) if (assistantState[k]) assistantState[k] = sayNames(assistantState[k], say);
renameTasks([...(assistantState.openTasks || []), ...(assistantState.setAside || []).map(a => a.item)], names);
const nameless = imessageStatus === 'fresh' ? texters.filter(p => !p.name && (imessageData.messages || []).some(m => m.handle === p.h)).length : 0;
const noNames = namesMissing(imessageStatus === 'fresh' && imessageData.names, nameless);
if (imessageStatus === 'fresh') console.log(`Names: ${nameless ? `${nameless} of those who texted have none yet` : 'everyone who texted has one'}`);
if (noNames) console.warn(`WARN the Mac found names for ${imessageData.names.named} of ${imessageData.names.people} people (Contacts: ${imessageData.names.contacts}). The page says so by itself; see "Numbers instead of names" in prompts/help.md`);

// ── STEP 5B: Process iMessages ────────────────────────────────────────────────
const imessageSection = [];
// Chat-shaped records handed to the reply detector alongside email
// conversations; populated only from a FRESH export, never a stale one.
const imessageConversations = [];
let imessagesScanned = 0;
let imessagesActionable = 0;

// Only a fresh export is processed. A stale one used to fall into this branch
// too (the stale else-if below was unreachable), so a dead Mac exporter kept
// resurfacing weeks-old chats as new todos and meeting proposals every day.
if (imessageData && imessageStatus === 'fresh') {
  const messages = imessageData.messages || [];
  imessagesScanned = messages.length;
  console.log(`Processing ${imessagesScanned} iMessages…`);

  // Fresh enough to use, but texts from the last several hours are missing.
  // The id carries 'notice' so the renderer keeps it out of the chat list; it
  // is here for the analysis step, which must say in the bottom line that
  // texts lag rather than imply the inbox is complete.
  if (imessageAgeHours > LAGGING_AFTER_HOURS) {
    imessageSection.push({
      id: 'imsg-lagging-notice',
      sender: 'System',
      handle: '',
      chat: 'system',
      date: now.toISOString(),
      summary: `The Mac last sent texts ${imessageAgeHours.toFixed(1)} hours ago (${imessageData.exportedAt}). Later ones are not in this brief. It may be asleep.`,
      priority: 'low',
      needsReply: false,
      todoText: null
    });
  }

  // Group by chat
  const chatMap = new Map();
  for (const msg of messages) {
    const chatKey = msg.chat_id || msg.handle || 'unknown';
    if (!chatMap.has(chatKey)) chatMap.set(chatKey, []);
    chatMap.get(chatKey).push(msg);
  }

  for (const [chatKey, chatMsgs] of chatMap.entries()) {
    chatMsgs.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    // A chat that ends in a tapback ("Loved “…”"), from anyone, has been
    // acknowledged: in a 1:1 it is the other side answering {{NAME}}, in a group it
    // is usually one member accepting another's question. Either way it is not
    // waiting on {{NAME}}. The tapback is skipped for what the chat says, and
    // {{NAME}}'s own tapback still counts as his response for auto-completion.
    const rawLatest = chatMsgs[chatMsgs.length - 1];
    const endsInTapback = isTapback(rawLatest.text || rawLatest.body);
    const real = chatMsgs.filter(m => !isTapback(m.text || m.body));
    const latest = real.length ? real[real.length - 1] : rawLatest;
    const isFromMe = latest.is_from_me || false;
    // A shortcode (bank codes, alerts) cannot be replied to, and a message with
    // no words (a lone emoji, an attachment placeholder) asks nothing.
    // Exception: someone else's tapback on a message that names {{NAME}} ("{{NAME}}, can
    // you bring the chairs?") is a third party agreeing, not {{NAME}} answering.
    const acknowledged = endsInTapback &&
      (rawLatest.is_from_me || !/(?<![a-z\u00c0-\u024f]){{NAME_PATTERN}}(?![a-z\u00c0-\u024f])/i.test(String(latest.text || latest.body || '')));
    const needsReply = !isFromMe && !acknowledged &&
      hasWords(latest.text || latest.body) && !isShortcode(latest.handle || chatKey);
    const msgDate = latest.date || latest.timestamp || '';
    const senderName = latest.sender_name || latest.handle || chatKey;

    // Determine priority
    const text = String(latest.text || latest.body || '').toLowerCase();
    // Requests for help, not the word: a bare 'help' fired on "happy to help",
    // while "please help" and "can you help?" must still rank high.
    const isUrgentMsg = !isFromMe && (
      /\b(?:urgent|asap|emergency|911|sos|call me|right away)\b/.test(text) ||
      /\b(?:help me|helping me|(?:need|needs|needed) (?:your |some )?help|(?:please|pls|can you|could you|would you) help)\b/.test(text) ||
      /\bhelp!/.test(text));
    const priority = isUrgentMsg ? 'high' : (needsReply ? 'medium' : 'low');

    const proposal = findProposal(real, now);

    let isActionable = needsReply || isUrgentMsg || Boolean(proposal);
    if (isActionable) imessagesActionable++;

    // Build todo if needs reply
    let todoText = null;
    if (needsReply && !isFromMe) {
      todoText = `Reply to iMessage from ${senderName}`;
    }

    imessageSection.push({
      id: `imsg-${chatKey}`,
      sender: senderName,
      handle: latest.handle || chatKey,
      chat: chatKey,
      date: msgDate,
      summary: String(latest.text || latest.body || `${chatMsgs.length} messages`).slice(0, 160),
      priority,
      needsReply,
      todoText
    });

    // A pseudo-conversation per chat, shaped like an email conversation, so the
    // reply detector in STEP 5C can close text items the same way it closes
    // email ones. The export carries {{NAME}}'s own outgoing messages, so "he
    // answered" is observable here — it just needs to be expressed in the shape
    // applyReplyCompletions already understands.
    imessageConversations.push({
      conversationKey: `imsg:${chatKey}`,
      latestMessage: {
        // {{NAME}}'s last act in the chat, tapback included, is what closes an ask.
        fromMe: rawLatest.is_from_me || false,
        internalDate: Date.parse(rawLatest.date || rawLatest.timestamp || '') || null
      }
    });

    // iMessage-derived todo. The conversationKey is what lets it auto-complete;
    // the context excerpt is what keeps it meaningful once the message itself
    // drops out of the export's rolling window (48h by default) while the item
    // lives on for up to 14 days.
    if (todoText) {
      const excerpt = String(latest.text || latest.body || '').trim();
      const unanswered = real.slice(real.findLastIndex(m => m.is_from_me) + 1).map(m => String(m.text || m.body || ''));
      const asks = askOfTexts({
        texts: unanswered,
        handle: latest.handle || chatKey, name: senderName, mine: benEmails
      });
      todos.push({
        id: `todo-imsg-${chatKey}`,
        conversationKey: `imsg:${chatKey}`,
        priority,
        text: todoText,
        // The question itself where there is one: the last words may be an aside.
        context: (asks.ask || excerpt).slice(0, 140),  // non-empty: needsReply requires words
        quiet: asks.quiet,
        // A link in a text is what the text is about.
        links: unanswered.flatMap(t => linksInText(t)).slice(-1),
        askedAt: isoOf(Date.parse(msgDate)),
        status: 'open',
        origin: 'imessage'
      });
    }

    // iMessage-derived calendar proposal
    if (proposal) {
      calendarProposals.push({
        id: `proposal-imsg-${chatKey}`,
        title: `Meet with ${senderName}`,
        start: proposal.start,
        end: null,
        day: proposal.day,
        location: '',
        quote: proposal.messages,
        sourceSender: senderName,
        sourceSubject: `iMessage from ${senderName}`,
        calendarId: 'primary'
      });
    }
  }
}

console.log(`iMessages: scanned=${imessagesScanned}, actionable=${imessagesActionable}`);

// ── STEP 5C: Action item lifecycle ───────────────────────────────────────────
// Carry prior tasks forward (open items keep appearing until completed, even
// after their source message ages out of the scan window), then auto-complete
// any task whose conversation shows {{NAME}} replied after it was raised — the
// sent-mail scan is the evidence. Auto-completed items linger one day on the
// page under "Recently completed". Detection uses the full conversation list
// (pre-ignore/snooze) so a reply on a snoozed thread still completes its task.
// What he ticked himself, on whichever device. It is the only sign of a phone call.
const saved = loadTicks(assistantState.ticks);
if (saved.status === 'failed') console.warn(`WARN his ticks could not be read, so the last ones known are used: ${saved.error}`);
const ticks = readTicks(saved.log);
// What he moved back to his list stays there until someone writes again, whoever set it aside.
const wanted = (id, asked) => { const m = ticks.moved.get(id); return Boolean(m) && !m.aside && m.at >= (Date.parse(asked || '') || 0); };
const merged = carryForwardTasks(todos, assistantState.openTasks || []);
for (const { item } of assistantState.setAside || []) if (item && wanted(item.id, item.askedAt) && !merged.some(t => t.id === item.id)) merged.push({ ...item, carriedForward: true });
for (const t of merged) t.wanted = wanted(t.id, t.askedAt);
const ownGone = takeOwn(merged, ticks.own, { record: assistantState.done, gone: assistantState.ownGone, now });
const putBack = new Set((assistantState.openTasks || []).filter(t => t.putBack).map(t => t.id));
for (const t of merged) if (putBack.has(t.id)) t.putBack = true;
// Email conversations plus the text chats, so a reply by either medium closes
// its item. extractReplyObservations below deliberately sees only the email
// list: the habit profile is built from addressed correspondence.
applyReplyCompletions(merged, [...conversations, ...imessageConversations], now);
if (imessageStatus === 'fresh') answeredInAnotherChat(merged, imessageData.messages || [], now);

// The actions the last brief asked for, against everything read tonight. This is
// the only look at his personal mail and calendar, which the refresh cannot open.
const watched = assistantState.watch || [];
const proven = new Map(checkWatch(watched, gatherEvidence({
  conversations, texts: imessageStatus === 'fresh' ? imessageData.messages || [] : [], events: upcoming, calendars: [...calendarsRead], now
})).map(d => [d.id, d]));
const asAction = w => ({ ...Object.fromEntries(['id', 'text', 'account', 'story', 'about', 'thread', 'kind', 'href'].map(k => [k, w[k] || ''])), aliases: w.aliases || [], tasks: w.tasks || [], asked: w.asked ?? w.since ?? 0, briefedAt: w.briefedAt || 0, done: proven.get(w.id) || null });
const lastActions = watched.map(asAction);
// Earlier briefs' actions, for a tick made on a copy of the page that was left open.
const pastActions = (assistantState.pastWatch || []).map(asAction);
const upTo = readUpTo(assistantState.recentRuns);
applyTicks(ticks, { actions: lastActions, tasks: merged, upTo });
applyTicks(ticks, { actions: pastActions });
console.log(saved.status === 'off' ? 'Ticks: the page has no store, so they stay in the browser' : `Ticks: ${ticks.ticked.size} known, ${lastActions.filter(a => a.done?.byHand).length} on actions of the last brief`);
for (const a of lastActions.filter(x => x.done?.sure)) {
  for (const t of merged) {
    if (!a.tasks.includes(t.id) || t.status === 'completed') continue;
    // A question asked after the proof is a new one. So is one that came in after the
    // page he ticked was written: he had not seen it there.
    const reach = a.done.byHand && !t.putBack ? upTo(a.done.at, String(t.conversationKey || '').startsWith('imsg:')) : a.done.at;
    if (Date.parse(t.askedAt || '') > reach) continue;
    Object.assign(t, { status: 'completed', completedAt: isoOf(a.done.at), completedBy: a.done.byHand ? 'hand' : 'proof', detectedAt: a.done.byHand ? isoOf(a.done.at) : now.toISOString() });
  }
}
// What is finished stays known, and settles the threads it was about (done.mjs).
const freshTexts = imessageStatus === 'fresh' ? imessageData.messages || [] : [];
for (const m of freshTexts) m.links = linksInText(m.text);
const chats = groupTexts(freshTexts);
for (const c of conversations) c.account = linksFor.get(c)?.home || c.latestMessage?.sourceAccount || '';
const { record, settled } = keepRecord(assistantState.done, { actions: lastActions, past: pastActions, tasks: merged, ticks, upTo, threads: [...conversations, ...chats], now });
// Where someone wrote after that, only what they wrote since is weighed.
const listed = [urgent, business, personal, financial].flat();
for (const c of conversations) {
  const hit = settled.get(c.conversationKey);
  for (const i of listed) if (i.conversationKey === c.conversationKey) i.wanted = wanted(`todo-${c.conversationKey}`, i.askedAt || i.date);
  for (const item of hit ? listed.filter(i => i.conversationKey === c.conversationKey) : []) {
    if (!hit.since) item.settled = true;
    else if (c.status === 'waiting_on_ben') Object.assign(item, askOfMail(c, hit.upTo), { again: hit });
  }
}
takeLater(merged, ticks.later, { before: assistantState.openTasks, actions: [...lastActions, ...pastActions], mail: listed });
const later = putOff(merged, ticks.later);
for (const t of merged) if (isOwn(t) || t.later) t.wanted = true;
for (const i of listed) if (holds(later[`todo-${i.conversationKey}`], Date.parse(i.askedAt || i.date || ''))) i.wanted = true;
for (const c of chats) {
  const hit = settled.get(c.key), t = hit?.since && merged.find(x => x.conversationKey === c.key && x.status !== 'completed');
  if (!t) continue;
  const said = c.messages.filter(m => !m.is_from_me && Date.parse(m.date) > hit.upTo).map(m => String(m.text || ''));
  const asks = askOfTexts({ texts: said, handle: c.id, name: c.name, mine: benEmails, chased: true });
  Object.assign(t, { quiet: asks.quiet, context: (asks.ask || said.at(-1) || '').trim().slice(0, 140), again: hit });
}
console.log(`Finished things on record: ${record.length}`);
console.log(`Actions from the last brief: ${lastActions.length} watched, ${lastActions.filter(a => a.done?.sure).length} done, ${lastActions.filter(a => a.done && !a.done.sure).length} to confirm`);
// The words themselves, for when he opens a task: what came in since he last wrote.
const mailWords = c => {
  const said = c.messages.filter(m => !m.isAside), since = said.slice(said.findLastIndex(m => m.fromMe) + 1);
  return excerpts((since.length ? since : said).slice(-3).map(m => ({ who: displayName(m.from), at: m.internalDate || 0, text: m.body || unescapeHtml(m.snippet), mine: m.fromMe, cut: !m.body })));
};
for (const c of conversations) for (const i of listed) if (i.conversationKey === c.conversationKey) i.words = mailWords(c);
for (const c of chats) {
  const words = excerpts(c.messages.filter(m => !isTapback(m.text)).slice(-6).map(m => ({ who: m.sender_name || m.handle || c.name, at: Date.parse(m.date) || 0, text: m.text, mine: Boolean(m.is_from_me) })));
  for (const t of merged) if (t.conversationKey === c.key && t.status !== 'completed') t.words = words;
}
const convoByKey = conversationIndex(conversations);
for (const t of merged) {
  const convo = convoByKey.get(t.conversationKey);
  t.aliases = convo?.aliases;
  if (!linksFor.has(convo)) continue;
  // Remembered with the task, which outlives the scan that found its thread.
  const { home, viewThreadAccount, viewThreadId, missingFrom, copyAccount, copyThreadId, best, attached } = linksFor.get(convo);
  Object.assign(t, { account: home || t.account, viewThreadAccount, viewThreadId, missingFrom, copyAccount, copyThreadId, links: best, attached, words: mailWords(convo) });
}
todos.length = 0;
// Dedupe before capping: dedupe keeps the first (carried, dated) copy of an
// ask, and the cap ranks by recency, so capping first could cut that original
// in favour of a fresh duplicate and lose its age.
// What a briefing set aside stays aside, until someone writes again.
const setAside = assistantState.setAside || [];
todos.push(...retainTasks(dedupeTasks(merged.filter(t => t.status === 'completed' || t.wanted || !isSetAside(t, setAside))), now));
const completedNow = todos.filter(t => t.status === 'completed').length;
console.log(`Action items: ${todos.length} total, ${completedNow} auto-completed by replies`);

// ── STEP 5D: What the analysis step reads ────────────────────────────────────
// Full timelines, plus the evidence merge-narrative checks the finished brief
// against. All of it holds private mail and texts, so /tmp only.
// The week comes first and keeps its names; what is further off can be cited too.
const laterEvents = upcoming.filter(e => !weekEvents.some(x => eventKey(x) === eventKey(e))).sort((a, b) => String(a.start).localeCompare(String(b.start)));
// ── The buckets {{NAME}} sorts mail into, and what the page was asked for ─────────
const sectionOf = new Map(Object.entries({ urgent, business, personal, financial, waiting, newsletter, spam }).flatMap(([name, list]) => list.map(i => [i.conversationKey, { name, waits: i.status === 'waiting_on_ben' && !i.quiet && !isSetAside(i, setAside) }])));
const mail = sortMail({
  conversations: activeConvos.filter(c => sectionOf.get(c.conversationKey)?.name !== 'spam'),
  read: conversations, choices, memory: assistantState.sorting,
  sectionOf: c => sectionOf.get(c.conversationKey)?.name,
  needsAnswer: c => sectionOf.get(c.conversationKey)?.waits,
  // The id stays the same as a conversation goes on, and what was moved by hand is kept by it.
  threadOf: c => threadIdsByAccount(c)[linksFor.get(c)?.viewThreadAccount] || '',
  viewOf: c => { const l = linksFor.get(c); return { a: l?.viewThreadAccount || '', ...(/^https:/.test(l?.viewThreadId || '') && { l: l.viewThreadId }) }; }
});
fs.writeFileSync(SORT_FILE, sortText(mail, choices.moves));
const cite = buildRefs({ conversations, texts: freshTexts, events: [...weekEvents, ...laterEvents], tasks: todos.filter(t => !isOwn(t) && !(t.later?.until > scheduleISO)), files: drive.files, benEmails });
// An update is a small change to a briefing, not the briefing he last read.
const lastBriefAt = Math.max(0, ...(assistantState.recentRuns || []).filter(r => r.kind !== 'update').map(r => Date.parse(r.completedAt) || 0));
const partOf = id => [...lastActions, ...pastActions].find(a => a.id === id) || todos.find(t => t.id === id) || listed.find(i => `todo-${i.conversationKey}` === id);
const projects = startProjects(assistantState.projects, ticks.projects, now, { parts: ticks.parts, threadOf: id => { const x = partOf(id); return x?.thread || x?.conversationKey || ''; } });
console.log(`Projects: ${projects.list.filter(p => p.state === 'kept').length} kept, ${projects.list.filter(p => p.state === 'suggested').length} suggested`);
const projectPart = projectLines(projects, cite, { now, full: !updating, wordsOf: id => partOf(id)?.text || partOf(id)?.subject || '' });
const ownPart = ownLines(todos, { later: ticks.later, actions: [...lastActions, ...pastActions], projects: projects.list, about: scheduleISO, now });
fs.writeFileSync('/tmp/threads.md', wishesText(choices) + buildDigest(conversations, {
  storylines: assistantState.storylines, lastBriefAt, now, invitations, lastActions, record, settled, projectPart, ownPart,
  onPage: {
    notDone: todos.filter(t => t.notDone),
    aside: todos.filter(t => ticks.moved.get(t.id)?.aside && ticks.moved.get(t.id).at >= (Date.parse(t.askedAt || '') || 0)),
    back: todos.filter(t => t.wanted && !isOwn(t) && !t.later && t.status !== 'completed')
  },
  cite: { ...cite, chats, events: weekEvents, later: laterEvents, tasks: todos, files: drive.files, reads, about: chat => aboutSenders(chat, names) }
}));
fs.writeFileSync('/tmp/refs.json', JSON.stringify({ now: now.toISOString(), refs: cite.refs, threads: cite.threads, mine: benEmails, settled: Object.fromEntries(settled), calendars: [...calendarsRead] }));
fs.writeFileSync('/tmp/own-answers.json', JSON.stringify(answerIndex(conversations)));
// What merge-narrative checks a proposed action against: the event it corrects,
// the page it opens, the number it rings.
fs.writeFileSync(EVENTS_FILE, JSON.stringify(upcoming, null, 1));
fs.writeFileSync(SOURCES_FILE, JSON.stringify(sourceIndex([...allMessages.map(m => m.body), ...(imessageData?.messages || []).map(m => m.text), ...drive.files.map(f => f.link)])));
for (const e of [...weekEvents, ...scheduleEvents, ...invitations]) e.who = cite.refs[cite.tagOf(e)]?.who || guestNames(e, benEmails, new Map());
// ── What to read before writing ──────────────────────────────────────────────
const toRead = personalToRead(activeConvos, connectorMessages.incomplete, updating ? Date.parse(assistantState.lastBrief.writtenAt) - 600000 : lastBriefAt || now - 2 * 86400000, isBulk);
if (toRead.length) {
  const outlook = toRead.filter(id => connectorMessages.some(m => m.uri === id)), gmail = toRead.filter(id => !outlook.includes(id));
  const where = id => { const a = connectorMessages.find(m => m.gmailThreadId === id)?.sourceAccount; return mailboxes.length > 1 && a ? `${id} (${a})` : id; };
  console.log(`READ IN FULL ${[gmail.length && `with get_thread: ${gmail.map(where).join(', ')}`, outlook.length && `with read_resource: ${outlook.join(', ')}`].filter(Boolean).join('; and ')}. Then save and run this step once more.`);
}
if (updating) {
  const update = buildUpdate({ last: assistantState.lastBrief, conversations, texts: freshTexts, files: drive.files, upcoming, calendars: [...calendarsRead], lastActions, settled, projectPart, ownPart, started: projects.list.filter(isNew).length, alerts: assistantState.alerts, tagOf: cite.tagOf, about: chat => aboutSenders(chat, names), now });
  fs.writeFileSync('/tmp/update.md', wishesText(choices) + update.text);
  fs.writeFileSync('/tmp/update.json', JSON.stringify({ last: assistantState.lastBrief, watch: watched, changed: update.changed }));
  const changed = reads('mail') && mail.memory.mark !== assistantState.sorting?.mark;
  console.log(update.news ? `UPDATE: ${update.news} new. READ /tmp/update.md, then follow prompts/update-prompt.md`
    : changed ? 'UPDATE: ONLY THE BUCKETS CHANGED. Sort the mail as below, then write {} as the brief and go on from step 4.' : 'UPDATE: NOTHING NEW. Stop here: publish nothing.');
} else {
  fs.rmSync('/tmp/update.json', { force: true });
  console.log('READ /tmp/threads.md BEFORE WRITING THE BRIEF: {{NAME}}\'s answers from every account, the storyline check, texts, the week\'s calendar, and full thread timelines.');
}

if (mail.open.length || mail.tell.length) console.log(`SORT ${mail.open.length} messages into the buckets and write a line for ${mail.tell.length} conversations: read ${SORT_FILE}, write /tmp/sorted.json, run src/sort-mail.mjs`);
else if (reads('mail')) console.log('SORT: every message has its bucket and its line.');
if (choices.state === 'unread' || choices.state === 'off') console.warn(`WARN the choices made on the page were ${choices.state === 'off' ? 'not kept: the page has no store. See "The page does not keep choices" in prompts/help.md' : 'not read, so the ones from last time count'}`);

// Observed {{NAME}}-replies (correspondent + latency) for the habit profile.
const replyObservations = extractReplyObservations(conversations);
console.log(`Reply observations: ${replyObservations.length}`);

// ── STEP 6: Write briefing.json ───────────────────────────────────────────────
console.log('STEP 6: Writing briefing.json…');

const generatedAt = now.toISOString();
const lastSuccessfulBuildAt = assistantState.recentRuns?.find(r => r.success)?.completedAt ||
  assistantState.recentRuns?.slice(-1)[0]?.completedAt || generatedAt;

const briefing = {
  metadata: {
    generatedAt,
    date: todayISO,
    timezone: TZ,
    kind: updating ? 'update' : 'full',
    schedule,
    lastSuccessfulBuildAt,
    dataFreshThrough: generatedAt,
    liveUrl,
    // How far each source was read, for the line at the foot of the page.
    sources: {
      chosen: sources,
      drive: { read: drive.read, files: drive.files.length },
      mailboxes: mailboxResults.map(m => m.account.email),
      personalMail: connectorMessages.length > 0,
      personalCalendar: connectorEvents.length > 0,
      // Of each account that is read, whether that worked, and how old it is if it was sent here.
      accounts: mailboxes.map(a => { const b = boxes.find(x => x.email === a.email); return { email: a.email, read: connectorMessages.some(m => m.sourceAccount === a.email) || Boolean(b?.data), ...(b && { status: b.status, sentAt: b.sentAt }) }; }),
      calendars: [...calendarsRead], filesFrom: drive.from,
      texts: { status: imessageStatus, exportedAt: imessageData?.exportedAt || '', ...(noNames && { noNames }) }
    },
    todayLabel: formatDateLabel(now, TZ),
    tomorrowLabel: formatDateLabel(scheduleISO === todayISO ? now : addDays(now, 1), TZ)
  },
  stats: {
    emailsScanned: deduped.length,
    urgent: urgent.length,
    eventsTomorrow: scheduleEvents.length,
    eventsThisWeek: weekEvents.length,
    proposedEvents: calendarProposals.length,
    suggestedReplies: trimmedReplies.length,
    todos: todos.length,
    imessagesScanned,
    imessagesActionable
  },
  accounts: accounts.map(a => ({ email: a.email, label: a.label || a.email, type: a.type || 'Personal' })),
  calendars: allCalendars.length ? allCalendars : [{ id: 'primary', name: 'Primary Calendar', color: '#3A7556' }],
  sections: {
    urgent,
    tomorrowSchedule: scheduleEvents,
    weekSchedule: weekEvents,
    // For the calendar page, until it shows the calendar live.
    upcoming,
    invitations: invitations.filter(e => e.benResponse === 'needsAction'),
    calendarProposals,
    suggestedReplies: trimmedReplies,
    todos,
    // What is finished, each with how that is known. He can take it back on the page.
    done: record,
    projects,
    // What he put off, by id, and the tasks of his own that he has removed (own.mjs).
    later,
    ownGone,
    oldFiles: oldFiles(ownGone, record, todos, now),
    // Earlier stories, so that the search finds them.
    earlier: earlierStories(),
    // Threads set aside earlier, with the reason, so they are not listed as waiting.
    setAside: setAside.filter(a => a.thread),
    // The same signs as the refresh publishes, for the actions an update leaves on the page.
    signs: updating ? lastActions.filter(a => a.done).map(a => ({ ...a.done, at: isoOf(a.done.at) })) : [],
    business,
    personal,
    financial,
    waiting,
    newsletter,
    spam,
    imessage: imessageSection,
    // Who texted without being in Contacts, for the question on the page.
    texters: texterList(names),
    mail: { buckets: mail.buckets, rows: mail.rows, older: mail.older, named: mail.named, past: mail.memory.past }
  },
  // What the page was told so far, for as long as its own store has not answered.
  choices: { ...choices.docs, names: { map: Object.fromEntries(Object.entries(names).filter(([, e]) => e.you).map(([k, e]) => [k, e.you])) }, buckets: { list: mail.buckets } },
  // What counts as new on the mail page: since the briefing before this one.
  since: updating ? Date.parse(assistantState.lastBrief.fullAt) - 86400000 : Math.min(lastBriefAt || now, now - 20 * 3600000)
};

fs.writeFileSync(new URL('../briefing.json', import.meta.url), JSON.stringify(briefing, null, 2));
console.log('briefing.json written');
console.log(`Stats: urgent=${urgent.length} business=${business.length} personal=${personal.length} financial=${financial.length} waiting=${waiting.length} newsletter=${newsletter.length} spam=${spam.length}`);
console.log(`Actions: replies=${trimmedReplies.length} todos=${todos.length} calProposals=${calendarProposals.length}`);

// Export state payload for update step
const statePayload = {
  conversations: activeConvos.map(c => ({
    conversationKey: c.conversationKey,
    status: c.status,
    accountsSeen: c.accountsSeen,
    aliases: c.aliases,
    benAnsweredAt: isoOf(c.benAnsweredAt),
    latestRfcMessageId: c.latestMessage?.rfcMessageId || '',
    latestGmailThreadId: c.latestMessage?.gmailThreadId || '',
    latestSubject: c.latestMessage?.subject || '',
    latestDate: c.latestMessage?.date || '',
    sourceAccount: c.latestMessage?.sourceAccount || '',
    gmailThreadIdByAccount: Object.fromEntries(
      c.messages.flatMap(m => [[m.sourceAccount, m.gmailThreadId], ...Object.entries(m.gmailThreadIdByAccount || {})]).filter(([a, t]) => a && t)
    )
  })),
  briefing,
  assistantState,
  imessageStatus,
  replyObservations
};
fs.writeFileSync('/tmp/briefing-state-full.json', JSON.stringify(statePayload, null, 2));
console.log('State payload written to /tmp/briefing-state-full.json');

// run-state-update.mjs consumes this exact filename and shape (conversations + todos).
fs.writeFileSync('/tmp/briefing-state-update.json', JSON.stringify({
  conversations: statePayload.conversations,
  todos,
  mail: { ...mail, open: mail.open.map(r => r.k) },
  ticks: saved.log,
  names,
  done: record,
  projects,
  ownGone,
  textsAt: imessageStatus === 'fresh' ? imessageData.exportedAt || '' : '',
  boxesAt: Object.fromEntries(boxes.filter(b => b.data).map(b => [b.email, b.sentAt])),
  replyObservations
}, null, 2));
console.log('State update payload written to /tmp/briefing-state-update.json');

// ── Helpers ───────────────────────────────────────────────────────────────────
/** Stories of the last weeks with what the memory says of each. The page leaves out those it still shows. */
function earlierStories() {
  return Object.values(assistantState.storylines || {}).sort((a, b) => String(b.lastBriefedAt).localeCompare(String(a.lastBriefedAt))).slice(0, 150).map(s => {
    const ids = (s.conversationKeys || []).map(k => priorConvos[k]?.gmailThreadIdByAccount?.[s.account]).filter(Boolean);
    return { id: s.id, title: s.title, account: s.account || '', last: s.lastBriefedAt || '', notes: [...new Set([...(s.history || []).slice(-3).map(x => x.replace(/^\d{4}-\d\d-\d\d: /, '')), s.memory])].filter(Boolean).slice(-3), viewThreadId: ids.at(-1) || '' };
  });
}

function isoOf(ms) { return ms ? new Date(ms).toISOString() : ''; }

function parseSender(from) {
  const match = String(from || '').match(/^"?([^"<]+?)"?\s*<([^>]+)>/) ||
                String(from || '').match(/^([^@\s]+@[^\s]+)$/);
  if (match && match[2]) return { name: match[1].trim(), email: match[2].trim().toLowerCase() };
  if (match && match[1]) return { name: '', email: match[1].trim().toLowerCase() };
  return { name: '', email: from || '' };
}

function isUrgent(msg) {
  const subject = String(msg.subject || '').toLowerCase();
  return (
    subject.includes('urgent') || subject.includes('asap') || subject.includes('action required') ||
    subject.includes('time sensitive') || subject.includes('deadline') || subject.includes('overdue') ||
    subject.includes('past due') || subject.includes('final notice') || subject.includes('immediately')
  );
}

function isAutoReply(msg) {
  const subject = String(msg.subject || '').toLowerCase();
  return (
    subject.startsWith('re: out of office') || subject.includes('auto-reply') ||
    subject.includes('automatic reply') || subject.includes('out of office')
  );
}

function isBusinessEmail(msg, accounts) {
  const acct = accounts.find(a => a.email === msg.sourceAccount);
  if (acct?.type === 'business') return true;
  const acctEmail = String(msg.sourceAccount || '');
  const from = String(msg.from || '').toLowerCase();
  const domainMatch = from.match(/@([a-z0-9.-]+)(?:>|$)/);
  const domain = domainMatch ? domainMatch[1] : '';
  const personalDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'me.com', 'aol.com', 'protonmail.com'];
  if (domain && !personalDomains.some(d => domain.endsWith(d))) return true;
  return false;
}

function looksLikeMeeting(msg) {
  const subject = String(msg.subject || '').toLowerCase();
  const snippet = String(msg.snippet || '').toLowerCase();
  return (
    (subject.includes('meeting') || subject.includes('call') || subject.includes('schedule') ||
     subject.includes('appointment') || subject.includes('zoom') || subject.includes('conference')) &&
    (snippet.includes('availability') || snippet.includes('are you free') || snippet.includes('pick a time') ||
     snippet.includes('calendar') || snippet.includes('when') || snippet.includes('schedule'))
  );
}

function needsTodo(msg, status, prior) {
  if (status !== 'waiting_on_ben') return false;
  if (prior?.todoAdded) return false;
  if (isBulkSender(msg)) return false;
  const subject = String(msg.subject || '').toLowerCase();
  return (
    subject.includes('follow up') || subject.includes('action') || subject.includes('please') ||
    subject.includes('can you') || subject.includes('request') || subject.includes('reminder')
  );
}

function buildReplyBody(senderName, subject) {
  const greeting = senderName ? `Hi ${senderName.split(' ')[0]},` : 'Hi,';
  return `${greeting}\n\nThank you for your message regarding "${subject}".\n\n[Add your response here.]\n\nBest,\n{{NAME}}`;
}
