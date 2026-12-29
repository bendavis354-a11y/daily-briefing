/**
 * Action kits: what {{NAME}} needs to carry out an item's action, one click away.
 *
 * "Correct the calendar entry" used to leave him to find the calendar, the
 * event and the right time himself. An item can now carry a small kit, and the
 * page opens it in place under the action:
 *
 *   calendar_change  an existing event, its current time and the proposed one
 *   calendar_add     a new event, shown against what that day already holds
 *   link             a page to visit (pay, print a label), with facts to copy
 *   call             a number to ring, with the points to settle
 *   checklist        steps or points to look at, nothing to open
 *
 * Nothing here acts for him: every button opens something for him to confirm.
 *
 * The agent names an event, a link or a number; this module looks each one up
 * in what the scan actually gathered. What it cannot find it refuses, unless
 * the kit says where the detail came from, which the page then shows.
 */
import { openAs } from './home-account.mjs';

export const KINDS = ['calendar_change', 'calendar_add', 'link', 'call', 'checklist'];
export const EVENTS_FILE = '/tmp/calendar-events.json';
export const SOURCES_FILE = '/tmp/mail-sources.json';

const BUTTON = {
  calendar_change: 'Show the fix', calendar_add: 'Add to calendar', link: 'Show details', call: 'Show details', checklist: 'Show steps'
};

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const at = iso => Date.parse(iso) || 0;

/**
 * A calendar subscribed to by address is a copy Google will not let him edit.
 * The original is in Apple Calendar, so that is where the change has to happen.
 */
export const isImported = calendarId => /@import\.calendar\.google\.com$/i.test(String(calendarId || ''));

// ── what the scan gathered ───────────────────────────────────────────────────

/** Every link and phone number in the gathered mail and texts, for checking. */
export function sourceIndex(texts) {
  const links = new Set(), phones = new Set();
  for (const text of texts) {
    for (const m of String(text || '').matchAll(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s<>"')\]]*)?/gi)) links.add(linkKey(m[0]));
    for (const m of String(text || '').matchAll(/\+?\(?\d[\d\s().-]{8,16}\d/g)) if (digits(m[0]).length === 10) phones.add(digits(m[0]));
  }
  return { links: [...links], phones: [...phones] };
}

function linkKey(url) {
  return String(url).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/[/.,;:]+$/, '');
}

// ── resolve and check one kit ────────────────────────────────────────────────

/**
 * Returns { kit, problems }. A kit with problems is not usable; each problem
 * says what to change.
 */
export function resolveKit(input, { events = [], links = [], phones = [] } = {}) {
  const problems = [];
  const kit = { ...input };
  if (!KINDS.includes(kit.kind)) return { kit, problems: [`kind "${kit.kind}" is not one of ${KINDS.join('/')}`] };
  if (kit.label && kit.label.length > 28) problems.push('label is over 28 characters');
  for (const f of kit.facts || []) if (!f.label || !f.value) problems.push('each fact needs "label" and "value"');
  if ((kit.facts || []).length > 6) problems.push('at most 6 facts');
  if ((kit.checklist || []).length > 7) problems.push('at most 7 checklist lines');

  if (kit.kind === 'calendar_change') {
    const event = findEvent(kit.event, events);
    if (!event) {
      problems.push(`no event "${kit.event?.title}" starting ${kit.event?.start} in ${EVENTS_FILE}`);
    } else {
      const to = { start: event.start, end: event.end, location: event.location, ...(kit.change || {}) };
      if (!at(to.start) || at(to.end) <= at(to.start)) problems.push('change needs a valid start and a later end');
      if (at(to.start) === at(event.start) && at(to.end) === at(event.end) && norm(to.location) === norm(event.location)) {
        problems.push('change is the same as the event it corrects');
      }
      kit.event = event;
      kit.change = to;
      kit.sameDay = sameDay(to.start, events, event);
    }
  }
  if (kit.kind === 'calendar_add') {
    const e = kit.event || {};
    if (!e.title || !at(e.start) || at(e.end) <= at(e.start)) problems.push('event needs title, start and a later end');
    else kit.sameDay = sameDay(e.start, events);
  }
  if (kit.kind === 'link') {
    if (!/^https:\/\//i.test(kit.link?.url || '')) problems.push('link.url must start with https://');
    else if (!kit.source && !links.includes(linkKey(kit.link.url))) problems.push(`${kit.link.url} is not in the gathered mail; use the link as written there, or set "source" to where it came from`);
  }
  if (kit.kind === 'call') {
    if (digits(kit.phone?.number).length < 10) problems.push('phone.number needs at least 10 digits');
    else if (!kit.source && !phones.includes(digits(kit.phone.number))) problems.push(`${kit.phone.number} is not in the gathered mail or texts; set "source" to where it came from`);
  }
  if (kit.kind === 'checklist' && !kit.checklist?.length) problems.push('checklist needs at least one line');
  return { kit, problems };
}

function findEvent(want, events) {
  if (!want?.title || !want?.start) return null;
  return events.find(e => norm(e.title) === norm(want.title) &&
    (at(e.start) === at(want.start) || String(e.start).slice(0, 10) === String(want.start))) || null;
}

const dayOf = (iso, tz = '{{TIME_ZONE}}') => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));

/** The day's other timed commitments. Declined ones do not occupy him. */
function sameDay(start, events, except) {
  const day = dayOf(start);
  return events
    .filter(e => e !== except && !e.allDay && at(e.start) && !/\(declined\)$/.test(e.title) && dayOf(e.start) === day)
    .sort((x, y) => at(x.start) - at(y.start))
    .map(({ title, start: s, end }) => ({ title, start: s, end }));
}

// ── render ───────────────────────────────────────────────────────────────────

/**
 * { button, panel } for one kit. `templateLink` builds the pre-filled Google
 * Calendar form; it is passed in because the renderer already owns it.
 */
export function kitParts(kit, id, { esc, tz = '{{TIME_ZONE}}', templateLink }) {
  if (!kit) return { button: '', panel: '' };
  const attr = v => esc(v).replace(/'/g, '&#39;');
  const time = iso => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  const range = e => `${time(e.start)} – ${time(e.end)}`;
  const day = iso => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso)).replace(',', '');
  const open = (href, label, extra = '') => `<a class="kit-btn" href="${attr(href)}" target="_blank" rel="noopener"${extra}>${esc(label)}</a>`;
  const copy = (text, label) => `<button type="button" class="kit-copy" data-copy="${attr(text)}">${esc(label)}</button>`;
  const rows = [], buttons = [];
  let timeline = '';

  if (kit.kind === 'calendar_change') {
    const { event: from, change: to } = kit;
    const moved = dayOf(from.start, tz) !== dayOf(to.start, tz);
    timeline = slot({ from: moved ? null : from, to, others: kit.sameDay, day: day(to.start), time, range, esc, tz });
    if (at(from.start) !== at(to.start) || at(from.end) !== at(to.end)) {
      const show = e => (moved ? `${day(e.start)}, ` : '') + range(e);
      rows.push(diff('Time', show(from), show(to), esc));
    }
    rows.push(norm(from.location) === norm(to.location)
      ? (to.location ? fact('Location', to.location, esc) : '')
      : diff('Location', from.location || 'none', to.location || 'none', esc));
    if (isImported(from.calendarId)) {
      rows.push(`<p class="kit-note">“${esc(from.calendarName)}” is kept in Apple Calendar. Google shows a copy that cannot be edited.</p>`);
      buttons.push(open('https://www.icloud.com/calendar/', `Open ${day(from.start).slice(4)} in Apple Calendar`, ` data-cal-start="${attr(new Date(from.start).toISOString())}" data-cal-day="${dayOf(from.start, tz)}"`));
    } else if (from.htmlLink) {
      buttons.push(open(openAs(from.openAccount, from.htmlLink), 'Open the event'));
    }
    buttons.push(copy([from.title, day(to.start), range(to), to.location].filter(Boolean).join(', '), 'Copy new details'));
  }

  if (kit.kind === 'calendar_add') {
    const e = kit.event;
    timeline = slot({ from: null, to: e, others: kit.sameDay, day: day(e.start), time, range, esc, tz });
    rows.push(fact('Event', e.title, esc), fact('Time', `${day(e.start)}, ${range(e)}`, esc), e.location ? fact('Location', e.location, esc) : '');
    buttons.push(open(templateLink(e), 'Review and save'));
  }

  for (const f of kit.facts || []) {
    rows.push(`<div class="kit-fact"><span class="kit-k">${esc(f.label)}</span><span class="kit-v">${esc(f.value)}</span>${copy(f.value, 'Copy')}</div>`);
  }
  if (kit.checklist?.length) {
    rows.push(`<ul class="kit-list">${kit.checklist.map((line, i) =>
      `<li><label><input type="checkbox" data-step="${attr(`${id}:${line}`)}"> <span>${esc(line)}</span></label></li>`).join('')}</ul>`);
  }
  if (kit.kind === 'link') buttons.push(open(kit.link.url, kit.link.label || 'Open the page'));
  if (kit.kind === 'call') {
    buttons.push(`<a class="kit-btn" href="tel:+1${digits(kit.phone.number)}">Call ${esc(kit.phone.name || '')} ${esc(kit.phone.number)}</a>`, copy(kit.phone.number, 'Copy number'));
  }
  if (kit.source) rows.push(`<p class="kit-note">Source: ${esc(kit.source)}</p>`);

  return {
    button: `<button type="button" class="kit-open" aria-expanded="false" aria-controls="${attr(id)}">${esc(kit.label || BUTTON[kit.kind])}</button>`,
    panel: `<div class="kit" id="${attr(id)}" inert><div class="kit-clip"><div class="kit-in">${timeline}${rows.filter(Boolean).join('')}<div class="kit-btns">${buttons.join('')}</div></div></div></div>`
  };
}

const fact = (k, v, esc) => `<div class="kit-fact"><span class="kit-k">${k}</span><span class="kit-v">${esc(v)}</span></div>`;
const diff = (k, a, b, esc) => `<div class="kit-fact"><span class="kit-k">${k}</span><span class="kit-v"><del>${esc(a)}</del> <span aria-hidden="true">→</span><span class="sr"> becomes </span> <ins>${esc(b)}</ins></span></div>`;

/**
 * The day as a strip of hours. When a time changes, the block starts where the
 * event is now and slides to where it should be; the old place stays outlined.
 */
function slot({ from, to, others = [], day, time, range, esc, tz }) {
  const H = 3600000;
  const near = [from, to].filter(Boolean);
  let lo = Math.floor(Math.min(...near.map(e => at(e.start))) / H) * H - H;
  let hi = Math.ceil(Math.max(...near.map(e => at(e.end))) / H) * H + H;
  const seen = others.filter(e => at(e.end) > lo - H && at(e.start) < hi + H);
  for (const e of seen) { lo = Math.min(lo, Math.floor(at(e.start) / H) * H); hi = Math.max(hi, Math.ceil(at(e.end) / H) * H); }
  const pct = ms => `${(((ms - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  const box = (e, a = '', b = '') => `--l${a}:${pct(at(e.start))};--w${b}:${(((at(e.end) - at(e.start)) / (hi - lo)) * 100).toFixed(2)}%`;
  const hours = Math.round((hi - lo) / H), step = Math.max(1, Math.ceil(hours / 7));
  const hour = ms => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric' }).format(new Date(ms));
  const ticks = Array.from({ length: Math.floor(hours / step) + 1 }, (_, i) => lo + i * step * H).filter(t => t < hi)
    .map(t => `<span class="slot-tick" style="left:${pct(t)}">${hour(t)}</span>`).join('');
  const clash = e => at(e.start) < at(to.end) && at(e.end) > at(to.start);
  return `
    <figure class="slot${from ? ' slot-moves' : ''}" aria-label="${esc(`${day}: ${range(to)}${from ? `, was ${range(from)}` : ''}`)}">
      <figcaption>${esc(day)}</figcaption>
      <div class="slot-track">${ticks}
        ${seen.map(e => `<span class="slot-other${clash(e) ? ' is-clash' : ''}" style="${box(e)}" title="${esc(`${e.title}, ${range(e)}`)}"></span>`).join('')}
        ${from ? `<span class="slot-old" style="${box(from)}"></span>` : ''}
        <span class="slot-new" style="${box(from || to, '0', '0')};${box(to, '1', '1')}"><b>${esc(time(to.start))}</b></span>
      </div>
      ${seen.length ? `<ul class="slot-also">${seen.map(e => `<li class="${clash(e) ? 'is-clash' : ''}">${clash(e) ? 'Overlaps' : 'Also that day'}: ${esc(e.title)}, ${esc(range(e))}</li>`).join('')}</ul>` : ''}
    </figure>`;
}

export function kitCss() {
  return `
/* ── action kits: the action opens in place ── */
.action-row { display:flex; justify-content:space-between; align-items:center; gap:8px 16px; flex-wrap:wrap; }
.kit-open { font-family:var(--sans); font-size:11.5px; font-weight:700; letter-spacing:.03em; padding:6px 12px; border:1px solid var(--action); background:transparent; color:var(--action); cursor:pointer; transition:background .15s, color .15s; }
.kit-open::after { content:''; display:inline-block; width:6px; height:6px; margin-left:8px; border-right:1.5px solid; border-bottom:1.5px solid; transform:translateY(-2px) rotate(45deg); transition:transform .3s cubic-bezier(.2,.8,.2,1); }
.kit-open[aria-expanded="true"]::after { transform:translateY(1px) rotate(225deg); }
.kit-open:hover, .kit-open[aria-expanded="true"] { background:var(--action); color:var(--paper); }
.kit { display:grid; grid-template-rows:0fr; transition:grid-template-rows .36s cubic-bezier(.2,.8,.2,1); }
.kit.is-open { grid-template-rows:1fr; }
.kit-clip { overflow:hidden; min-height:0; }
.kit-in { margin-top:12px; padding:14px 16px 16px; background:var(--paper); border:1px solid var(--rule-light); font-size:14px; }
.kit-in > * { opacity:0; transform:translateY(6px); }
.kit.is-open .kit-in > * { opacity:1; transform:none; transition:opacity .3s .1s, transform .3s .1s cubic-bezier(.2,.8,.2,1); }
.kit.is-open .kit-in > :nth-child(n+3) { transition-delay:.16s; }
.kit-fact { display:flex; align-items:baseline; gap:12px; padding:6px 0; border-bottom:1px dotted var(--rule-light); }
.kit-k { flex:none; width:92px; font-family:var(--sans); font-size:11px; color:var(--muted); }
.kit-v { flex:1; min-width:0; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
.kit-v del { color:var(--muted); }
.kit-v ins { text-decoration:none; font-weight:700; color:var(--new-c); }
.kit-note { font-size:12.5px; color:var(--muted); padding-top:8px; }
.kit-list { list-style:none; }
.kit-list li { padding:6px 0; border-bottom:1px dotted var(--rule-light); }
.kit-list label { display:flex; gap:10px; align-items:flex-start; cursor:pointer; }
.kit-list input { width:16px; height:16px; margin-top:3px; flex:none; accent-color:var(--hs); }
.kit-list input:checked + span { color:var(--muted); text-decoration:line-through; }
.kit-btns { display:flex; gap:10px 16px; align-items:center; flex-wrap:wrap; margin-top:14px; }
.kit-btns:empty { display:none; }
.kit-btn { font-family:var(--sans); font-size:12.5px; font-weight:700; padding:8px 14px; background:var(--ink); color:var(--paper); text-decoration:none; }
.kit-btn:hover { background:var(--action); }
.kit-copy { font-family:var(--sans); font-size:11.5px; color:var(--await); background:none; border:none; padding:2px 0; text-decoration:underline; text-underline-offset:2px; cursor:pointer; }
.kit-open:focus-visible, .kit-btn:focus-visible, .kit-copy:focus-visible { outline:2px solid var(--await); outline-offset:2px; }
.slot { margin-bottom:8px; }
.slot figcaption { font-family:var(--sans); font-size:11.5px; font-weight:700; margin-bottom:6px; }
.slot-track { position:relative; height:58px; border-bottom:1px solid var(--rule); overflow:hidden; }
.slot-tick { position:absolute; top:0; bottom:0; border-left:1px solid var(--rule-light); padding-left:4px; font-family:var(--sans); font-size:10px; color:var(--muted); white-space:nowrap; }
.slot-old, .slot-new, .slot-other { position:absolute; top:20px; height:30px; left:var(--l); width:var(--w); }
.slot-old { border:1.5px dashed #A9B5AB; z-index:1; }
.slot-other { background:var(--rule-light); }
.slot-other.is-clash { background:repeating-linear-gradient(135deg, var(--action-bg) 0 5px, #E9CFC7 5px 10px); }
.slot-new { left:var(--l1); width:var(--w1); background:var(--new-c); color:var(--paper); font-family:var(--sans); font-size:11px; padding:0 7px; display:flex; align-items:center; overflow:hidden; white-space:nowrap; opacity:.92; }
.is-open .slot-new { animation:slot-add .5s .22s cubic-bezier(.2,.8,.2,1) backwards; }
.is-open .slot-moves .slot-new { animation:slot-move .75s .38s cubic-bezier(.65,0,.2,1) backwards; }
@keyframes slot-move { from { left:var(--l0); width:var(--w0); } }
@keyframes slot-add { from { transform:scaleX(0); transform-origin:left; } }
.slot-also { list-style:none; margin-top:5px; font-size:12.5px; color:var(--muted); }
.slot-also .is-clash { color:var(--action); }
.sr { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
.devs .kit-open { padding:2px 8px; font-size:10.5px; border-color:var(--await); color:var(--await); margin-left:4px; }
.devs .kit-open:hover, .devs .kit-open[aria-expanded="true"] { background:var(--await); color:var(--paper); }
@media (max-width:640px){ .kit-k { width:70px; } }
@media (prefers-reduced-motion:reduce){ .kit, .kit-in > *, .kit-open::after { transition:none !important; } .slot-new { animation:none !important; } }
`;
}
