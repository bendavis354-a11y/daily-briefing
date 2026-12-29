/**
 * Mail, events and files as the Microsoft 365 connection gives them, in the shapes the rest of
 * this program knows from Google.
 *
 * Microsoft says which tools the connection has, but not how their answers look. So this looks
 * for what it needs by its usual names (those of Microsoft Graph), wherever it stands. What it
 * cannot make out it says, and then the run writes it down by hand (prompts/routine-prompt.md).
 */
import crypto from 'node:crypto';
import { addressesIn, canonAddress, normalizeSubject } from './continuity.mjs';
import { microsoftLink } from './home-account.mjs';

const TZ = '{{TIME_ZONE}}';
const first = (o, names) => { for (const n of names) if (o[n] !== undefined && o[n] !== null && o[n] !== '') return o[n]; };
const words = v => (v && typeof v === 'object' ? String(first(v, ['content', 'text', 'displayName', 'name', 'value']) ?? '') : String(v ?? ''));
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

/** "Joan Reyes <joan@farm.example>" of a person written in any of the usual ways. */
export function personIn(v) {
  if (!v) return '';
  if (Array.isArray(v)) return v.map(personIn).filter(Boolean).join(', ');
  if (typeof v !== 'object') return String(v);
  const o = v.emailAddress && typeof v.emailAddress === 'object' ? v.emailAddress : v.sender && typeof v.sender === 'object' ? v.sender : v;
  const address = words(first(o, ['address', 'email', 'emailAddress', 'mail', 'userPrincipalName'])), name = words(first(o, ['name', 'displayName'])).replace(/["<>]/g, '');
  return address ? (name && !name.includes('@') ? `"${name}" <${address}>` : address) : name;
}

export function plain(html) {
  const s = String(html || '');
  if (!/<[a-z!/][^>]*>/i.test(s)) return s;
  return s.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/div|\/li|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#(\d+);/g, (all, n) => (n < 0x110000 ? String.fromCodePoint(Number(n)) : '')).replace(/&amp;/gi, '&');
}

/** Windows has its own names for time zones. The ones people here are likely to meet. */
const ZONES = { utc: 'UTC', 'eastern standard time': 'America/New_York', 'central standard time': 'America/Chicago', 'mountain standard time': 'America/Denver', 'us mountain standard time': 'America/Phoenix', 'pacific standard time': 'America/Los_Angeles', 'alaskan standard time': 'America/Anchorage', 'hawaiian standard time': 'Pacific/Honolulu', 'atlantic standard time': 'America/Halifax', 'gmt standard time': 'Europe/London', 'w. europe standard time': 'Europe/Berlin', 'romance standard time': 'Europe/Paris', 'central europe standard time': 'Europe/Budapest', 'aus eastern standard time': 'Australia/Sydney', 'new zealand standard time': 'Pacific/Auckland' };
const offsetAt = (ms, zone) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - Math.floor(ms / 60000) * 60000;
};
/** "2027-03-14T09:00:00.0000000" in some zone, as a moment. Without a zone, {{NAME}}'s own counts. */
export function moment(value, zone = '') {
  const s = String(value || '').trim();
  if (!s) return '';
  if (/(?:Z|[+-]\d\d:?\d\d)$/i.test(s)) { const at = Date.parse(s); return at ? new Date(at).toISOString() : ''; }
  const as = Date.parse(`${s.replace(/\.\d+$/, '').replace(' ', 'T')}${/T|\d \d/.test(s) ? '' : 'T00:00:00'}Z`);
  if (!as) return '';
  let tz = ZONES[String(zone).toLowerCase()] || zone || TZ;
  try { offsetAt(as, tz); } catch { tz = TZ; }
  let at = as - offsetAt(as, tz);
  at = as - offsetAt(at, tz);
  return new Date(at).toISOString();
}

/** All JSON in a text: the whole of it, or line by line, or block by block. */
function jsonIn(texts) {
  const out = [];
  for (const t of texts) {
    const s = String(t).trim();
    try { out.push(JSON.parse(s)); continue; } catch { /* not in one piece */ }
    for (const line of s.split('\n')) if (/^\s*[[{].*[\]}],?\s*$/.test(line)) try { out.push(JSON.parse(line.trim().replace(/,$/, ''))); } catch { /* not a line of it */ }
  }
  return out;
}

const WHEN = ['receivedDateTime', 'sentDateTime', 'receivedAt', 'sentAt', 'received', 'dateReceived', 'dateTimeReceived', 'lastModifiedDateTime', 'date'];
const LINK = ['webLink', 'webUrl', 'webURL', 'url', 'link'];
const TITLE = ['name', 'fileName', 'filename', 'title'];
const isMail = o => 'subject' in o && !o.start && first(o, ['from', 'sender', 'fromAddress']) && first(o, WHEN);
const isEvent = o => first(o, ['start', 'startDateTime', 'startTime']) && first(o, ['end', 'endDateTime', 'endTime']) && first(o, ['subject', 'title', 'summary']) !== undefined;
const isFile = o => !('subject' in o) && first(o, TITLE) && first(o, LINK) && first(o, ['lastModifiedDateTime', 'lastModified', 'modifiedDateTime', 'modified', 'lastModifiedTime']);

/** Everything of one kind in an answer, however deep. */
function find(roots, is) {
  const out = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 8) return;
    if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
    if (is(o)) { out.push(o); return; }
    for (const [k, x] of Object.entries(o)) if (typeof x === 'string' && /^\s*[[{]/.test(x) && x.length > 20) { try { walk(JSON.parse(x), depth + 1); } catch { /* only words */ } } else walk(x, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  return out;
}

function mailOf(o, me) {
  const from = personIn(first(o, ['from', 'sender', 'fromAddress'])), to = personIn(first(o, ['toRecipients', 'to', 'recipients'])), cc = personIn(first(o, ['ccRecipients', 'cc']));
  const mine = addressesIn(from).some(a => a === canonAddress(me)), subject = words(o.subject), link = microsoftLink(first(o, LINK));
  const body = plain(words(first(o, ['body', 'uniqueBody', 'content', 'textBody']))), preview = plain(words(first(o, ['bodyPreview', 'preview', 'snippet', 'summary'])));
  const at = moment(first(o, mine ? ['sentDateTime', ...WHEN] : WHEN), 'UTC');
  // Without the id of its conversation it goes with the same subject among the same people.
  const others = [...new Set([...addressesIn(from), ...addressesIn(to), ...addressesIn(cc)])].filter(a => a !== canonAddress(me)).sort().join();
  const uri = String(first(o, ['uri', 'resourceUri', 'resource_uri']) || '');
  return {
    id: String(first(o, ['id', 'messageId', 'itemId']) || uri || hash(`${from}|${subject}|${at}`)), threadId: String(first(o, ['conversationId', 'threadId']) || `s-${hash(`${normalizeSubject(subject)}|${others}`)}`),
    from, to, cc, subject, date: at, snippet: (preview || body).replace(/\s+/g, ' ').trim().slice(0, 300), body, labelIds: [mine ? 'SENT' : 'INBOX'],
    messageId: String(o.internetMessageId || ''), attachments: (Array.isArray(o.attachments) ? o.attachments : []).map(a => ({ filename: words(first(a || {}, TITLE)) })), link, uri, live: true
  };
}

const SAYS = { accepted: 'accepted', tentativelyaccepted: 'tentative', tentative: 'tentative', declined: 'declined', notresponded: 'needsAction', none: 'needsAction' };
function eventOf(o, me) {
  const side = (names, zoneName) => { const v = first(o, names); return v && typeof v === 'object' ? { at: v.dateTime || v.date || '', zone: v.timeZone || '' } : { at: String(v || ''), zone: String(o[zoneName] || o.timeZone || '') }; };
  const start = side(['start', 'startDateTime', 'startTime'], 'startTimeZone'), end = side(['end', 'endDateTime', 'endTime'], 'endTimeZone');
  const day = o.isAllDay === true || /^\d{4}-\d\d-\d\d$/.test(start.at), as = s => (day ? { date: s.at.slice(0, 10) } : { dateTime: moment(s.at, s.zone) });
  const says = SAYS[String(first(o.responseStatus && typeof o.responseStatus === 'object' ? o.responseStatus : { response: o.responseStatus }, ['response']) || '').toLowerCase()];
  const people = (Array.isArray(o.attendees) ? o.attendees : []).map(a => { const p = personIn(a); return { email: addressesIn(p).at(-1) || '', displayName: (p.match(/^"([^"]+)"/) || [])[1] || '', responseStatus: SAYS[String(a?.status?.response || '').toLowerCase()] || 'needsAction' }; }).filter(a => a.email);
  const host = addressesIn(personIn(o.organizer)).at(-1), mine = canonAddress(me);
  const others = people.filter(a => a.email !== mine);
  return {
    summary: words(first(o, ['subject', 'title', 'summary'])) || '(no title)', status: o.isCancelled ? 'cancelled' : 'confirmed', start: as(start), end: as(end),
    location: words(typeof o.location === 'object' ? first(o.location || {}, ['displayName', 'name']) : o.location), description: plain(words(first(o, ['body', 'bodyPreview', 'description']))).slice(0, 3000),
    htmlLink: microsoftLink(first(o, LINK)), attendees: host && host !== mine && says ? [...others, { email: me, responseStatus: says }] : others, ...(o.showAs === 'free' && { transparency: 'transparent' })
  };
}

const TYPE = [[/\.(docx?|odt|rtf)$/i, 'application/msword'], [/\.(xlsx?|xlsm|csv|ods)$/i, 'application/vnd.ms-excel'], [/\.(pptx?|odp)$/i, 'application/vnd.ms-powerpoint'], [/\.pdf$/i, 'application/pdf'], [/\.(png|jpe?g|heic|gif)$/i, 'image/x']];
function fileOf(o) {
  const title = words(first(o, TITLE)), by = first(o, ['lastModifiedBy', 'modifiedBy', 'lastModifiedByUser', 'author']), who = personIn(by?.user || by);
  return {
    id: String(first(o, ['uri', 'resourceUri', 'id', 'driveItemId']) || hash(title + first(o, LINK))), title, mimeType: TYPE.find(([re]) => re.test(title))?.[1] || String(o.mimeType || ''),
    modifiedTime: moment(first(o, ['lastModifiedDateTime', 'lastModified', 'modifiedDateTime', 'modified', 'lastModifiedTime']), 'UTC'),
    lastModifyingUserEmail: addressesIn(who).at(-1) || '', lastModifyingUserName: (who.match(/^"([^"]+)"/) || [])[1] || (who.includes('@') ? '' : who), viewUrl: microsoftLink(first(o, LINK))
  };
}

const KIND = { outlook_email_search: 'mail', outlook_calendar_search: 'calendar', sharepoint_search: 'drive', sharepoint_folder_search: 'drive' };
/**
 * What one answer holds: { dir: 'mail' | 'calendar' | 'drive', data } to be saved, `unknown: true` if
 * something came that could not be made out, or null if it is not for us.
 * @param tool   the name of the tool, without its connection
 * @param input  what was asked
 * @param texts  the answer, block by block
 */
export function fromMicrosoft({ tool, input = {}, texts, me }) {
  const said = texts.join('\n').trim(), found = jsonIn(texts);
  if (tool === 'read_resource') {
    const uri = String(input.uri || input.url || ''), [m] = find(found, o => isMail(o));
    if (m) return { dir: 'mail', data: { sourceAccount: me, messages: [{ ...mailOf(m, me), ...(uri && { uri }) }] } };
    // Only the words of a message: they belong to the one this address was given for.
    return /^mail|\/messages\//i.test(uri) && said ? { dir: 'mail', data: { sourceAccount: me, bodies: { [uri]: plain(said).slice(0, 20000) } } } : null;
  }
  const dir = KIND[tool];
  if (!dir) return null;
  const list = dir === 'mail' ? find(found, isMail).map(o => mailOf(o, me)).filter(m => m.date) : dir === 'calendar' ? find(found, isEvent).map(o => eventOf(o, me)).filter(e => e.start.date || e.start.dateTime) : find(found, isFile).map(fileOf);
  const none = !said || /"(?:value|results|items|messages|events|emails|files)"\s*:\s*\[\s*\]|"(?:count|total|totalCount|totalResults)"\s*:\s*0\b|\bno (?:\w+ ){0,3}(?:results|emails|messages|events|files|matches)\b/i.test(said);
  if (!list.length && !none) return { dir, unknown: true };
  return { dir, count: list.length, data: dir === 'mail' ? { sourceAccount: me, messages: list } : dir === 'calendar' ? { summary: me, calendarId: me, readOnly: true, events: list } : { asked: 'modifiedTime', account: me, files: list } };
}
