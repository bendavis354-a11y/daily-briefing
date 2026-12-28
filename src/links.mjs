/**
 * The links in his mail, texts and calendar: which are worth a button, and what to call them.
 *
 * Most of the time the email itself is what he needs. But when the work happens in a file,
 * on a web page or in some other software, the message nearly always links to it. So every
 * message is searched for links, what nobody would open for the work is dropped
 * (unsubscribe, social media, the sender's home page), and the rest get a name: "2027 Budget
 * (Google Sheet)", "RFI 12 (Procore)". That works for any software that sends email, without
 * being connected to it.
 *
 * Nothing here makes up an address. A link is always one that somebody sent him.
 */
import { visibleText } from './gmail-api.mjs';
import { openAs } from './home-account.mjs';

/**
 * What a link opens: { app, kind } with kind file | app | call | page. It also runs in the page
 * (render-stories.mjs copies its text), so it uses nothing from outside itself.
 * @param sender the address it came from, which tells the software where the link itself is a
 *               counting address of a mailing service. Not for software that handles money
 *               or signatures: a sender can be faked, and there the name has to be earned.
 */
export function appOf(url, sender) {
  var KNOWN = [
    ['docs.google.com/document', 'Google Doc', 'file'], ['docs.google.com/spreadsheets', 'Google Sheet', 'file'], ['docs.google.com/presentation', 'Google Slides', 'file'],
    ['docs.google.com/forms', 'Google Form', 'app'], ['forms.gle', 'Google Form', 'app'], ['drive.google.com', 'Google Drive', 'file'], ['photos.google.com', 'Google Photos', 'file'], ['photos.app.goo.gl', 'Google Photos', 'file'],
    ['dropbox.com', 'Dropbox', 'file'], ['1drv.ms', 'OneDrive', 'file'], ['onedrive.live.com', 'OneDrive', 'file'], ['sharepoint.com', 'SharePoint', 'file'], ['box.com', 'Box', 'file'], ['icloud.com', 'iCloud', 'file'],
    ['wetransfer.com', 'WeTransfer', 'file'], ['we.tl', 'WeTransfer', 'file'], ['canva.com', 'Canva', 'file'], ['figma.com', 'Figma', 'file'], ['notion.so', 'Notion', 'file'], ['airtable.com', 'Airtable', 'file'],
    ['zoom.us', 'Zoom', 'call'], ['meet.google.com', 'Google Meet', 'call'], ['teams.microsoft.com', 'Teams', 'call'], ['teams.live.com', 'Teams', 'call'], ['webex.com', 'Webex', 'call'],
    ['procore.com', 'Procore', 'app'], ['buildertrend.net', 'Buildertrend', 'app'], ['buildertrend.com', 'Buildertrend', 'app'], ['jobtread.com', 'JobTread', 'app'], ['coconstruct.com', 'CoConstruct', 'app'],
    ['autodesk.com', 'Autodesk', 'app'], ['plangrid.com', 'PlanGrid', 'app'], ['fieldwire.com', 'Fieldwire', 'app'], ['companycam.com', 'CompanyCam', 'app'], ['houzz.com', 'Houzz', 'app'], ['contractorforeman.com', 'Contractor Foreman', 'app'],
    ['jobber.com', 'Jobber', 'app'], ['getjobber.com', 'Jobber', 'app'], ['servicetitan.com', 'ServiceTitan', 'app'], ['bluebeam.com', 'Bluebeam', 'app'],
    ['monday.com', 'monday.com', 'app'], ['asana.com', 'Asana', 'app'], ['trello.com', 'Trello', 'app'], ['clickup.com', 'ClickUp', 'app'], ['basecamp.com', 'Basecamp', 'app'], ['slack.com', 'Slack', 'app'], ['atlassian.net', 'Jira', 'app'],
    ['docusign.net', 'DocuSign', 'app'], ['docusign.com', 'DocuSign', 'app'], ['hellosign.com', 'Dropbox Sign', 'app'], ['adobesign.com', 'Adobe Sign', 'app'], ['echosign.com', 'Adobe Sign', 'app'], ['pandadoc.com', 'PandaDoc', 'app'],
    ['intuit.com', 'QuickBooks', 'app'], ['quickbooks.com', 'QuickBooks', 'app'], ['bill.com', 'BILL', 'app'], ['stripe.com', 'Stripe', 'app'], ['squareup.com', 'Square', 'app'], ['paypal.com', 'PayPal', 'app'],
    ['signupgenius.com', 'SignUpGenius', 'app'], ['doodle.com', 'Doodle', 'app'], ['calendly.com', 'Calendly', 'app'], ['eventbrite.com', 'Eventbrite', 'app'], ['submittable.com', 'Submittable', 'app']
  ];
  var u, find = function (address) {
    for (var i = 0; i < KNOWN.length; i++) {
      var host = KNOWN[i][0].split('/')[0], path = KNOWN[i][0].slice(host.length), at = address.split('/')[0];
      if ((at === host || at.slice(-host.length - 1) === '.' + host) && address.slice(at.length).indexOf(path) === 0) return { app: KNOWN[i][1], kind: KNOWN[i][2] };
    }
    return null;
  };
  try { u = new URL(url); } catch (e) { return { app: '', kind: 'page' }; }
  var by = sender && find(String(sender).toLowerCase().split('@').pop() + '/');
  if (by && /Sign$|PandaDoc|QuickBooks|BILL|Stripe|Square|PayPal/.test(by.app)) by = null;
  return find(u.hostname.toLowerCase() + u.pathname) || by || { app: '', kind: 'page' };
}

const JUNK_HOST = /(?:^|\.)(?:facebook|fb|instagram|linkedin|twitter|x|tiktok|pinterest|threads)\.(?:com|net)$|^(?:support|accounts|myaccount|policies|mail|maps|calendar|www)\.google\.com$|(?:^|\.)(?:apple\.co|apps\.apple\.com|play\.google\.com|aka\.ms|w3\.org|schema\.org|gravatar\.com)$/i;
const JUNK_WORD = /unsubscribe|opt[ -]?out|manage (?:your )?(?:preferences|subscription|notifications)|(?:email|notification|communication) (?:preferences|settings)|privacy|terms of|view (?:this |it )?(?:email )?in (?:your |a )?(?:web )?browser|web version|update your profile|forgot|reset (?:your )?password|help cent(?:er|re)|contact (?:us|support)|download (?:the|our) app/i;
const JUNK_PATH = /unsubscribe|optout|opt-out|email-?preferences|\/abuse\b|\.(?:png|jpe?g|gif|svg|webp|ico|css|js)$/i;
const EMPTY = /^(?:https?:|www\.)|^(?:open|view|click here|click|here|link|this link|reply|read more|learn more|see more|more|go|details|view details|open in browser|sign in|log in)$/i;
const tidy = s => String(s || '').replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&#0?39;|&rsquo;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();

/** The address behind the ones mail systems wrap around a link. */
export function unwrap(url) {
  try {
    const u = new URL(url);
    if (/safelinks\.protection\.outlook\.com$/.test(u.hostname) && u.searchParams.get('url')) return unwrap(u.searchParams.get('url'));
    if (u.hostname === 'www.google.com' && u.pathname === '/url' && (u.searchParams.get('q') || u.searchParams.get('url'))) return unwrap(u.searchParams.get('q') || u.searchParams.get('url'));
    const guarded = /^urldefense\.(?:com|proofpoint\.com)$/.test(u.hostname) && url.match(/\/v3\/__(https?:.+?)__;/);
    if (guarded) return unwrap(guarded[1].replace(/^(https?:)\/(?!\/)/, '$1//'));
  } catch { /* not an address at all */ }
  return url;
}

/** The same thing opened from two emails is one link. */
export function sameLink(url) {
  const file = String(url).match(/^https:\/\/(?:docs|drive)\.google\.com\/.*?(?:\/(?:d|folders)\/|[?&]id=)([\w-]{15,})/);
  return file ? `drive:${file[1]}` : String(url).replace(/#.*$/, '').replace(/([?&])(?:utm_\w+|usp|ouid|rtpof|sd|fbclid|gclid|mc_[ce]id)=[^&]*/g, '$1').replace(/\?&+/, '?').replace(/&&+/g, '&').replace(/[?&]+$/, '').replace(/^http:/, 'https:').replace(/\/$/, '');
}

/** One link cleaned up, or null if nobody would open it for the work. */
function useful(raw, label, sender) {
  const url = unwrap(String(raw || '').replace(/&amp;/g, '&').trim()).replace(/[.,;:!?]+$/, '');
  let u;
  try { u = new URL(url); } catch { return null; }
  // Some mailing services still count clicks at an http address.
  if (!/^https?:$/.test(u.protocol) || url.length > 1500 || JUNK_HOST.test(u.hostname) || JUNK_PATH.test(u.pathname)) return null;
  // A bare address is the sender's own site, from the lines under their name.
  if (u.pathname.length < 2 && !u.search) return null;
  const said = tidy(label);
  if (JUNK_WORD.test(said)) return null;
  const { app, kind } = appOf(url, sender);
  return { url, title: said && !EMPTY.test(said) && said.length > 2 ? said.slice(0, 90) : '', app, kind };
}

/** All of them once, each with the best name it was given. */
function once(found) {
  const out = new Map();
  for (const l of found.filter(Boolean)) {
    const key = sameLink(l.url), had = out.get(key);
    if (!had) out.set(key, l); else if (!had.title && l.title) had.title = l.title;
  }
  return [...out.values()].slice(0, 12);
}

const BARE = /https?:\/\/[^\s<>"'\])}]+/g;
export const linksInText = (text, sender = '') => once([...String(text || '').matchAll(BARE)].map(m => useful(m[0], '', sender)));

/**
 * The links of one email. Those in the message quoted below a reply belong to that message, and
 * a forward keeps its own, as with the words (visibleText).
 */
export function linksInMail({ html = '', text = '', from = '' }) {
  const sender = (String(from).match(/[^\s<>"]+@[^\s<>"]+/) || [''])[0];
  const quote = html.search(/<(?:div|blockquote)[^>]*class=["'][^"']*(?:gmail_quote|yahoo_quoted|moz-cite-prefix)|<div[^>]*id=["'](?:divRplyFwdMsg|appendonsend)/i);
  const own = quote > 0 && !/Forwarded message|Begin forwarded/i.test(html.slice(quote, quote + 900)) ? html.slice(0, quote) : html;
  const named = [...own.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(a => useful(a[1], a[2], sender));
  return once([...named, ...linksInText(visibleText(text), sender)]);
}

/** Where to join, and what is attached to a calendar entry (Google's own fields). */
export function linksInEvent(ev = {}) {
  const join = (ev.conferenceData?.entryPoints || []).find(p => p.entryPointType === 'video')?.uri || ev.hangoutLink || '';
  const words = `${ev.location || ''}\n${tidy(String(ev.description || '').replace(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>/gi, ' $1 '))}`;
  return once([useful(join, '', ''), ...(ev.attachments || []).map(a => useful(a.fileUrl, a.title, '')), ...linksInText(words)]);
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
/** What the button says: "2027 Budget (Google Sheet)", "Join on Zoom", "Open in Procore", "hillside.example". */
export function linkLabel({ url, title, app, kind }) {
  if (kind === 'call') return `Join on ${app}`;
  if (title) {
    const name = clip(title, 60), shown = name[0].toUpperCase() + name.slice(1);
    return app ? `${shown} (${app})` : shown;
  }
  if (app) return kind === 'file' ? app : `Open in ${app}`;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Open the link'; }
}

/** What the page needs of a link. A Google file opens in the account it was sent to. */
export const linkOut = l => ({ label: linkLabel(l), href: l.account && /^https:\/\/[a-z]+\.google\.com\//.test(l.url) ? openAs(l.account, l.url) : l.url, kind: l.kind || 'page', url: l.url });

/**
 * What to offer without being told: the files and software of a thread, newest first. A web page
 * may be anything, so only the analysis step chooses one of those. Nor is a call: it may be over.
 */
export function bestLinks(messages, accountOf = () => '', most = 2) {
  const out = new Map();
  for (const m of [...messages].reverse()) for (const l of m.links || []) {
    const key = sameLink(l.url), had = out.get(key);
    if (had) { if (!had.title) had.title = l.title; continue; }
    if (['file', 'app'].includes(l.kind)) out.set(key, { ...l, account: accountOf(m) });
  }
  return [...out.values()].sort((a, b) => (b.kind === 'file') - (a.kind === 'file')).slice(0, most);
}

/** For the analysis step: each link of a message with the short name it is chosen by. */
export function linkNames(m, tagOf, kinds = null) {
  const said = (m.links || []).filter(l => tagOf(l) && (!kinds || kinds.includes(l.kind))).slice(0, 6).map(l => {
    const where = !l.title || !l.app ? clip(l.url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/[?#].*$/, ''), 60) : '';
    return `${tagOf(l)} ${[l.title && clip(l.title, 60), l.app && `(${l.app})`, where].filter(Boolean).join(' ')}`;
  });
  return said.length ? ` [links: ${said.join('; ')}]` : '';
}

/** Attached files worth naming beside the email they are in: no logos, no calendar notices. */
export const attachedTo = (messages, most = 2) => [...new Set([...messages].reverse().flatMap(m => m.attachments || []))]
  .filter(n => !/^(?:image|img|logo|icon|outlook-|~)[^/]*\.(?:png|jpe?g|gif)$|\.(?:ics|vcf|p7s|asc)$|^(?:noname|smime)/i.test(n)).slice(0, most);
