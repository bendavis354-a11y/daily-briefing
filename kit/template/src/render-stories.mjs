/**
 * The new briefing page: one story per matter, whatever app it arrived in.
 *
 *   Bottom line, then the week (press a day for its details)
 *   One bucket       buttons that show only what belongs to one of the buckets
 *   Your turn        each story closed, with what it comes down to in a line or two.
 *                    Open: Background, Development, Assessment, Action items, and a
 *                    fold with the whole trail: what was asked, where people
 *                    stand, how it got here
 *   Mail             how many new messages each bucket holds, and the mail page
 *   Tasks            what comes first, and the task page: everything still open, to
 *                    search, sort and filter, with what was done and set aside
 *   Good to know     minor matters, routine mail in one line
 *   Waiting on others
 *
 * Built beside the current page (render-briefing.mjs) from the same
 * briefing.json, and does not touch it. Links only: nothing here writes,
 * sends or schedules.
 *
 * Usage: node src/render-stories.mjs   (BRIEFING_JSON, PLAIN_STORIES_HTML)
 */
import './trouble.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitCss, kitParts } from './action-kit.mjs';
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { linkRoutingJs } from './link-routing.mjs';
import { mailFinder } from './buckets.mjs';
import { buildActions, buildWeek, calendarForm, clip, dueWords, freshness, gaps, isYours, orderStories, storyOf } from './page-facts.mjs';
import { anyTrouble, bucketFilter, calendarPage, footerButtons, mailPage, mailSide, pageData, startPage, supportCard, talkPage, troubleNote, watchErrors } from './page-extras.mjs';
import { version } from './person.mjs';
import { storySynopsis } from './synopsis.mjs';
import { clock, clockAt, localDate, localTime, longDay, monthDay, spokenWhen } from './when.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const asset = p => fs.readFileSync(path.join(here, p));

const ICON = {
  email: 'M3 6h18v12H3z M3.5 7l8.5 6 8.5-6', text: 'M4 5h16v11H11l-5 4v-4H4z',
  event: 'M4 6h16v14H4z M4 10.5h16 M8 3.5v4 M16 3.5v4', file: 'M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6'
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = kind => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[kind]}"/></svg>`;
const ext = (href, label, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
const src = s => s && s.label ? `<span class="src">${icon(s.kind)}<span>${s.href ? ext(s.href, esc(s.label)) : esc(s.label)}</span></span>` : '';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const names = list => esc(list.map(encodeURIComponent).join(' '));

export function renderStories(briefing, { schedule = process.env.BRIEFING_SCHEDULE_DAY || briefing.metadata?.schedule } = {}) {
  const { metadata: meta, accounts = [], sections = {} } = briefing;
  const brief = briefing.brief || { bottomLine: 'The write-up did not run today. Everything still open is listed below.', items: [], otherDevelopments: [] };
  const page = { ...briefing, brief };
  const today = meta.date;

  const acct = email => {
    const e = String(email || '').toLowerCase();
    if (!e) return { id: '', name: '' };
    if (e === accounts[0]?.email.toLowerCase()) return { id: 'me', name: accounts[0].label || 'Mail' };
    return { id: 'other', name: accounts.find(a => a.email.toLowerCase() === e)?.label || email };
  };
  const personal = accounts[0]?.email || '';
  // With one mailbox its name says nothing; the page names the bucket instead (page/filter.js).
  const tag = email => { const a = acct(email); return a.id && accounts.length > 1 ? `<span class="acct ${a.id}">${esc(a.name)}</span>` : ''; };

  // Every name of the threads a part of the page is about: with them the page knows its buckets, and a
  // message sent after this was written can be shown there and not only as new mail.
  const scanned = ['urgent', 'business', 'personal', 'financial', 'waiting', 'newsletter'].flatMap(k => sections[k] || []);
  const everyName = keys => {
    const all = new Set((keys || []).filter(Boolean));
    for (const i of scanned) { const own = [i.conversationKey, ...(i.aliases || [])]; if (own.some(k => all.has(k))) own.forEach(k => all.add(k)); }
    return [...all];
  };
  const finder = mailFinder(sections.mail);
  /** The mail something is about. Empty: it does not come from mail, and shows only under "All". */
  const from = keys => ` data-in="${finder.about(everyName(keys)).join(' ')}"`;
  const threadsIn = item => [...(item.conversationKeys || []), ...storyOf(item).threads.flatMap(t => [t.key, ...t.aliases])];

  let folds = 0;
  /** A button and the part it opens. */
  const fold = (label, body, { less = '', cls = 'link-btn', wrap = 'fold' } = {}) => {
    const id = `fold-${++folds}`;
    return `<button type="button" class="${cls}" aria-expanded="false" data-opens="${id}"${less ? ` data-more="${esc(label)}" data-less="${esc(less)}"` : ''}>${esc(label)}</button><div id="${id}" class="${wrap}" hidden>${body}</div>`;
  };

  // What an action needs, opened in place (action-kit.mjs). The ids match the
  // current page, so a line ticked on one is ticked on the other.
  const kitOf = (kit, id) => kitParts(kit, `kit-${id}`, { esc, tz: meta.timezone, templateLink: e => calendarForm({ ...e, account: e.account || personal }) });
  const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  // ── to-dos ─────────────────────────────────────────────────────────────────
  const actions = buildActions(page, personal);
  const storyMail = new Map((brief.items || []).map(i => [i.id, threadsIn(i)]));
  // A step goes where its story goes, so that neither stands there without the other.
  const fromRow = r => from([...(storyMail.get(r.story) || []), ...(r.thread ? [r.thread, ...(r.aliases || [])] : [])]);
  const tick = (r, id = '') => `<input type="checkbox" class="tick"${id ? ` id="${id}"` : ''} data-task-id="${esc(encodeURIComponent(r.id))}" data-asked="${r.event ? 0 : r.asked || 0}"` +
    `${r.tasks?.length ? ` data-tasks="${names(r.tasks)}"` : ''}${r.byReply && r.thread ? ` data-thread="${names([r.thread, ...r.aliases])}"` : ''}>`;
  let boxes = 0;
  const row = (r, group = '', shown = true) => {
    const id = `do-${++boxes}`;
    // The heading names the day, except where a group holds several.
    const when = !r.due ? '' : group === 'Overdue' ? `was due ${dueWords(r.due, today)}` : group === 'Later' ? `by ${dueWords(r.due, today)}` : r.due.time ? `by ${clock(r.due.time).replace('Noon', 'noon')}` : '';
    const by = when ? ` <span class="small">${esc(when)}</span>` : '';
    return `<li class="row"${fromRow(r)}${shown ? '' : ' hidden'}>${tick(r, id)}<div><label for="${id}"><span class="what">${esc(r.text)}</span>${by}</label>${src(r.source)}</div></li>`;
  };
  // The full list is the task page, a dialog over this one. The side column shows
  // only what comes first; its boxes and the task page's are twins, ticked together.
  const KIND = { email: 'Email', text: 'Text', event: 'Calendar' };
  const kindOf = r => r.story ? 'story' : r.source?.kind || (r.thread?.startsWith('imsg:') ? 'text' : 'email');
  let place = 0;
  const task = (r, group, why = '') => {
    const id = `task-${++boxes}`, kind = kindOf(r);
    const due = r.due ? `${r.due.date < today ? 'was due' : 'by'} ${dueWords(r.due, today)}` : '';
    const who = r.who || String(r.source?.label || '').replace(/^(?:Email|Text) from |^Your .*|^On your .*|, [^,]*$/g, '');
    return `<li class="row"${fromRow(r)} data-kind="${kind}" data-group="${esc(group)}" data-place="${++place}" data-when="${r.asked || 0}" data-due="${r.due ? `${r.due.date}T${r.due.time || '24:00'}` : ''}" data-who="${esc(who)}"${why ? ' data-aside' : ''}>
      ${tick(r, id)}<div><label for="${id}"><span class="what">${esc(r.text)}</span>${due ? ` <span class="small">${esc(due)}</span>` : ''}</label>
      ${r.said ? `<p class="said-short">“${esc(r.said)}”</p>` : ''}${why ? `<p class="why">${esc(why)}</p>` : ''}
      <p class="meta">${src(r.source)}${tag(r.account)}${r.about ? `<span>${esc(r.about)}</span>` : ''}</p></div>
      <button type="button" class="link-btn move"></button></li>`;
  };
  const choice = (name, label, options) => `<div class="pick" role="group" aria-label="${label}">${options.map(([v, text], i) => `<button type="button" data-${name}="${v}" aria-pressed="${!i}">${text}</button>`).join('')}</div>`;
  const taskPage = `
<dialog id="task-page" aria-labelledby="task-title">
  <div class="task-top"><div class="wrap">
    <div class="bar"><h2 id="task-title" tabindex="-1" autofocus>Tasks</h2><button type="button" class="check" data-close>Back to the briefing</button></div>
    ${choice('tab', 'Which tasks', [['open', 'To do <span class="n"></span>'], ['done', 'Done <span class="n"></span>'], ['aside', 'Set aside <span class="n"></span>']])}
    <div class="tools">
      <label><span>Search</span><input type="search" id="task-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Sort by</span><select id="task-sort"><option value="due">Due date</option><option value="new">Newest first</option><option value="old">Oldest first</option><option value="who">Person</option><option value="kind">Type</option></select></label>
      <label><span>Type</span><select id="task-kind"><option value="">All types</option><option value="story">From the stories</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label><span>Bucket</span><select id="task-bucket"><option value="">All buckets</option></select></label>
    </div></div></div>
  <div class="wrap task-body">
    <p class="small" id="task-note"></p>
    <ul id="task-list">${actions.groups.flatMap(g => g.rows.map(r => task(r, g.name))).join('')}${actions.aside.map(r => task(r, 'When you can', r.why)).join('')}</ul>
    <div class="know-list small" id="task-proven" hidden>${actions.doneForYou.map(d => `<p><b>Done for you:</b> ${esc(d.text)}</p>`).join('')}</div>
    <p id="task-none" hidden></p>
  </div>
</dialog>`;

  // All of them are there and the first six show: with one bucket chosen, those are others (page.js).
  let room = 6;
  const actionList = `
    <section class="rule">
      <h2>Tasks, <span class="open-count">${actions.total}</span> open</h2>
      <p class="small">When your mail or calendar shows one is done, it is ticked for you, with the reason. Tick the rest yourself.</p>
      ${actions.groups.map(g => `<div class="group${room > 0 ? '' : ' off'}" data-holds=".row"><h3>${esc(g.name)}</h3><ul>${g.rows.map(r => row(r, g.name, room-- > 0)).join('')}</ul></div>`).join('')}
      <p class="know-list" id="side-none"${actions.total ? ' hidden' : ''}>Nothing is waiting on you.</p>
      <button type="button" class="big-btn open-tasks">Open the task page</button>
    </section>`;

  // ── stories ────────────────────────────────────────────────────────────────
  const TURN = { awaiting_reply: 'Their turn', monitoring: 'Watching', new: 'New', resolved: 'Settled' };
  const field = (level, label, text, { cls = '', sources = [], sure = '' } = {}) => text ? `
      <div class="field${cls}"><h${level}>${label}</h${level}><div><p>${esc(text)}</p>${sure ? `<p class="sure">${esc(sure)}</p>` : ''}
        ${sources.length ? `<div class="sources">${sources.map(src).join('')}</div>` : ''}</div></div>` : '';
  const openLinks = item => {
    const href = gmailThreadUrl(item.viewThreadAccount || item.account, item.viewThreadId);
    const cal = item.calendarSuggestion;
    return [
      href ? ext(href, `Open in ${esc(acct(item.viewThreadAccount || item.account).name)}`, 'link') : '',
      href && item.missingFrom ? `<span class="small">Sent to ${esc(acct(item.missingFrom).name)}, but only this copy was found.</span>` : '',
      cal && !item.actionKit ? ext(calendarForm({ ...cal, account: personal }), 'Add to calendar', 'link') : ''
    ].join('');
  };

  const trail = item => {
    const s = storyOf(item);
    const files = item.files || [];
    const counts = [s.counts.email && plural(s.counts.email, 'email'), s.counts.text && plural(s.counts.text, 'text'),
      s.counts.event && plural(s.counts.event, 'calendar event'), files.length && plural(files.length, 'file')].filter(Boolean);
    if (!counts.length || !(s.questions.length || s.trail.length || s.quiet.length || files.length)) return null;
    const joined = counts.length > 1 ? `${counts.slice(0, -1).join(', ')} and ${counts.at(-1)}` : counts[0];
    const quiet = s.quiet.length ? `<div class="quiet">${fold(`${s.trail.length ? `${s.quiet.length} more` : 'The'} email${s.quiet.length === 1 ? '' : 's'}`,
      s.quiet.map(q => `<p><b>${esc(q.day)}, ${esc(q.who)}:</b> ${esc(q.text)}</p>`).join(''), { cls: '', wrap: '' })}</div>` : '';
    // The folded emails sit where they belong in time: before the first step
    // that came after all of them.
    const lastQuiet = s.quiet.at(-1)?.at || 0;
    const at = s.trail.findIndex(t => t.at > lastQuiet);
    const steps = s.trail.map(t => `<p><span class="src">${icon(t.kind)}<span>${esc(t.when.charAt(0).toUpperCase() + t.when.slice(1))}</span></span><br><b>${esc(t.who)}</b> ${esc(t.text)}</p>`);
    if (quiet) steps.splice(at < 0 ? steps.length : at, 0, quiet);
    const part = (title, body) => body ? `<div><h3>${title}</h3><div class="stack">${body}</div></div>` : '';
    return {
      label: `Show the whole trail: ${counts.join(', ')}`,
      body: `
        <p>${esc(joined)}${s.size > 2 ? `, between ${s.size} people` : ''}.${isYours(item) && s.turnSince ? ` It has been your turn since ${esc(s.turnSince)}.` : ''}</p>
        <div class="parts">
          ${part('Asked of you', s.questions.sort((a, b) => b.open - a.open).map(q => `<div class="ask${q.open ? ' open' : ''}"><span class="state">${q.open ? 'Still open' : 'Answered'}</span>
            <p class="quote">“${esc(q.text)}”</p>${q.open ? src(q.source) : `<span class="src">${icon(q.source.kind)}<span>You answered ${esc(q.answeredWhen)}</span></span>`}</div>`).join(''))}
          ${part('Where people stand', s.people.map(p => `<p><b>${esc(p.name)}:</b> ${esc(p.view)}</p>`).join(''))}
          ${part('How it got here', steps.join(''))}
          ${part('Shared files', files.map(f => `<p class="src">${icon('file')}<span>${ext(openAs(f.account, f.url), esc(clip(f.title || 'Linked file', 70)))}</span></p>`).join(''))}
        </div>`
    };
  };

  const story = (item, yours) => {
    const s = storyOf(item);
    const h = yours ? 3 : 4;
    const due = s.due ? `${s.due.date < today ? 'Was due' : 'Due'} ${dueWords(s.due, today)}` : item.due ? item.due.charAt(0).toUpperCase() + item.due.slice(1) : '';
    const dev = field(h, 'Development', item.development, { cls: ' dev', sources: s.sources.development });
    const back = field(h, 'Background', item.background, { sources: s.sources.background });
    const read = field(h, 'Assessment', item.assessment, { sure: item.sure, sources: s.sources.assessment });
    const kit = kitOf(item.actionKit, slug(item.id));
    const same = s.steps.length && s.steps.every(x => x.due && x.due.date === s.steps[0].due?.date && x.due.time === s.steps[0].due?.time);
    const steps = s.steps.length ? `
      <div class="todo"><h3>Action items${same ? ` <span>by ${esc(dueWords(s.steps[0].due, today))}</span>` : ''}</h3>
        ${s.steps.map(x => `<label>${tick({ ...x, tasks: [] })}<span><span class="what">${esc(x.text)}</span>${!same && x.due ? ` <span class="small">by ${esc(dueWords(x.due, today))}</span>` : ''}</span></label>`).join('')}${kit.button}${kit.panel}</div>` : '';
    const t = trail(item);
    const trailId = `trail-${++folds}`, bodyId = `story-${folds}`;
    const open = s.steps.length > 1 ? `<span>${s.steps.length} things to do</span>` : '';
    // The title is the button, and the whole top of the story presses it.
    const title = `<button type="button" class="story-open" aria-expanded="false" aria-controls="${bodyId}">${esc(item.title)}</button>`;
    const head = `<div class="story-top"><div class="tags"><span class="turn">${yours ? 'Your turn' : TURN[item.status] || 'Watching'}</span>${tag(item.account)}<span class="in-bucket"></span><span>${esc(due)}</span>${open}</div>
      ${yours ? `<h2>${title}</h2>` : `<h3 class="title">${title}</h3>`}<p class="synopsis">${esc(storySynopsis(item))}</p></div>`;
    if (yours) {
      return `<article class="story" data-yours${threadsOf(item)} data-tasks="${names(actions.tasksByStory.get(item.id) || [])}">${head}
      <div class="story-body" id="${bodyId}" hidden><div class="fields">${back}${dev}${read}</div>${steps}
      <div class="links">${t ? `<button type="button" class="link-btn" aria-expanded="false" data-opens="${trailId}" data-more="${esc(t.label)}" data-less="Hide the trail">${esc(t.label)}</button>` : ''}${openLinks(item)}</div>
      ${t ? `<section class="trail" id="${trailId}" aria-label="The whole trail" hidden>${t.body}</section>` : ''}</div></article>`;
    }
    return `<article class="story"${threadsOf(item)}>${head}
      <div class="story-body" id="${bodyId}" hidden>${back}${dev}${read}
      ${kit.button ? `<div class="todo">${item.action ? `<p>${esc(item.action)}</p>` : ''}${kit.button}${kit.panel}</div>` : ''}
      <div class="links">${openLinks(item)}</div></div></article>`;
  };
  const about = keys => {
    const all = everyName(keys);
    return `${from(keys)}${all.length ? ` data-about="${names(all)}"` : ''}`;
  };
  const threadsOf = item => (item.writtenAt ? ` data-since="${esc(item.writtenAt)}"` : '') + about(threadsIn(item));
  const ordered = orderStories(brief.items);
  const mine = ordered.filter(isYours), theirs = ordered.filter(i => !isYours(i));

  // ── good to know ───────────────────────────────────────────────────────────
  const routine = brief.routineTraffic;
  const routineCount = routine?.count ?? ((sections.newsletter?.length || 0) + (sections.spam?.length || 0));
  const proposals = sections.calendarProposals || [];
  const proposal = p => {
    const quote = p.quote?.length ? p.quote : p.detail ? [{ from: p.context || '', at: '', text: p.detail, match: true }] : [];
    const said = quote.find(q => q.match);
    // Only a time someone wrote is filled in. Without one the form has none.
    const at = Date.parse(p.start), value = at ? `${localDate(at)}T${localTime(at)}` : '';
    const href = calendarForm({ title: p.title, start: p.start, end: p.end, date: p.start ? '' : p.day, details: said?.text || '', location: p.location, account: personal });
    const thread = gmailThreadUrl(p.viewThreadAccount || p.account, p.viewThreadId);
    const id = `plan-${++folds}`, key = esc(`${p.id}|${said?.at || p.detail || ''}`);
    return `<div class="proposal" data-prop="${key}"${from([p.conversationKey])}><b>${esc(p.title)}</b>
      ${quote.map(q => `<div class="said${q.match ? ' match' : ''}"><p class="small">${esc([q.from, q.at && spokenWhen(Date.parse(q.at), Date.parse(meta.generatedAt))].filter(Boolean).join(', '))}</p><p>“${esc(q.text)}”</p></div>`).join('')}
      <div class="set"><label for="${id}" class="small">${at ? 'Time read from the message. Check it.' : p.day ? `${esc(monthDay(p.day))}, no time given` : 'No time given'}</label>
        <input type="datetime-local" id="${id}" value="${value}">${ext(href, 'Add to calendar', 'link')}<button type="button" class="link-btn prop-drop" data-prop="${key}">Not a plan</button>${thread ? ext(thread, 'Open the email', 'link') : ''}</div></div>`;
  };
  const known = [
    ...(brief.otherDevelopments || []).map((d, i) => {
      const href = gmailThreadUrl(d.viewThreadAccount || d.account, d.viewThreadId);
      const a = acct(d.account);
      const label = href ? ext(href, `<span class="acct ${a.id}">Open in ${esc(acct(d.viewThreadAccount || d.account).name)}</span>`) : tag(d.account);
      const kit = kitOf(d.actionKit, `dev-${i}`);
      return `<div${threadsOf(d)}><p>${esc(d.text)} ${label}</p>${kit.button}${kit.panel}</div>`;
    }),
    actions.carriedOn.length ? `<div data-holds="p">${fold(`Carried on after you replied: ${actions.carriedOn.length}`, actions.carriedOn.map(i => {
      const href = gmailThreadUrl(i.viewThreadAccount || i.account, i.viewThreadId);
      const label = esc(clip(i.subject, 90));
      return `<p${from([i.conversationKey, ...(i.aliases || [])])}><b>${esc(i.senderName || i.sender)}:</b> ${href ? ext(href, label) : label}</p>`;
    }).join(''))}</div>` : '',
    routineCount || routine?.note ? `<p class="small" data-in="">${routineCount ? `${plural(routineCount, 'other message')} did not need you.` : ''} ${esc(routine?.note || '')}</p>` : ''
  ].filter(Boolean);

  // ── the week ───────────────────────────────────────────────────────────────
  const week = buildWeek(page, personal);
  const picked = week[schedule === 'today' ? 0 : 1].date;
  const strip = week.map(d => `<button type="button" class="day" data-day="${d.date}" aria-pressed="${d.date === picked}"><b>${esc(d.name)}</b>
    ${d.entries.slice(0, 4).map(e => `<span>${e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(clip(e.text, 60))}</span>`).join('') || '<span>Nothing set</span>'}
    ${d.entries.length > 4 ? `<span>and ${d.entries.length - 4} more</span>` : ''}</button>`).join('');
  const panels = week.map(d => `<section class="day-panel" data-day="${d.date}" aria-label="${esc(d.title)}"${d.date === picked ? '' : ' hidden'}><h2>${esc(d.title)}</h2>
    ${d.entries.length ? `<div class="events">${d.entries.map(e => `<div class="event"><p class="hours">${esc(e.hours)}</p><h3>${esc(e.title)}</h3>
      ${e.about ? `<p class="small">${esc(e.about)}</p>` : ''}${e.waiting ? '<p class="small">You have not answered this invite.</p>' : ''}
      ${e.clash.length ? `<p class="know"><b>Clash:</b> same time as ${esc(e.clash.join(' and '))}.</p>` : ''}${e.before?.length ? `<p class="know"><b>Before this:</b> ${esc(e.before.join('. '))}.</p>` : ''}${e.note ? `<p class="know">${esc(e.note)}</p>` : ''}
      ${e.href ? ext(e.href, e.link, 'link') : ''}</div>`).join('')}</div>` : '<p>Nothing on your Google calendars.</p>'}
    ${d.declined.length ? `<p class="small">You said no to: ${esc(d.declined.join(', '))}.</p>` : ''}
    <p class="day-do"><button type="button" class="link-btn open-event">Add an event</button><button type="button" class="link-btn">Open the calendar</button></p></section>`).join('');

  const missing = gaps(page, email => acct(email).name);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Daily briefing</title>
<meta name="claude:search" content="A private daily briefing: the bottom line, the week ahead, one story for each open matter with its sources, a list of tasks to tick off, and the week's mail sorted into buckets.">
<style>@font-face{font-family:'Schibsted Grotesk';font-weight:400 900;src:url(data:font/woff2;base64,${asset('../assets/schibsted-grotesk.woff2').toString('base64')}) format('woff2')}
${kitCss()}
${asset('page/page.css')}</style>
</head>
<body data-written="${esc(meta.generatedAt)}" data-date="${esc(today)}" data-schedule="${esc(schedule || '')}" data-signs="${esc(JSON.stringify(sections.signs || []))}">
${watchErrors}
<header><div class="wrap">
  <div class="bar"><div><span class="name">Daily briefing</span><span class="date">${esc(longDay(today))}</span></div>
    <div><span class="small" id="state" role="status">${meta.kind === 'update' ? 'Updated' : 'Written'} at ${esc(clockAt(Date.parse(meta.generatedAt)))}</span><span class="nav"><button type="button" class="check open-calendar">Calendar</button><button type="button" class="check open-mail">Mail (<span class="mail-count">0</span>)</button><button type="button" class="check open-tasks">Tasks (<span class="open-count">${actions.total}</span>)</button><button type="button" class="check open-start" data-at="read">Settings</button><button type="button" class="check open-talk">Feedback</button></span><button type="button" id="check" hidden></button></div></div>
  <div class="newer" id="newer" role="status" hidden><p>A newer briefing is ready.</p><button type="button" class="kit-btn" id="show-newer">Show it now</button></div>
  <div class="note"${missing.length || anyTrouble() ? '' : ' hidden'}><p id="late" hidden></p>${missing.map(m => `<p>${esc(m)}</p>`).join('')}${troubleNote()}</div>
  <div class="bottom-line"><p>Bottom line</p><h1>${esc(brief.bottomLine)}</h1></div>
  <div><div class="week" tabindex="0" role="group" aria-label="The week ahead. Pick a day."><div class="days">${strip}</div></div>${panels}</div>
</div></header>
<main>
  ${bucketFilter()}
  <div class="columns">
    <div class="stories">${ordered.length ? '<p class="story-tools"><button type="button" class="link-btn" id="stories-all">Open all</button></p>' : ''}${mine.map(i => story(i, true)).join('') || '<p class="rule empty">No story is waiting on you today.</p>'}${mine.length ? '<p class="rule empty" id="none-here" hidden>No story in this bucket is waiting on you.</p>' : ''}</div>
    <aside>
      <section class="rule" id="new-mail" hidden><h2>New since this was written</h2><div class="know-list" id="new-list"></div><p class="small">Not weighed in the briefing. Where a story covers it, the message is shown there too.</p></section>
      ${actionList}${mailSide()}
      ${proposals.length ? `<section class="rule" data-holds=".proposal"><h2>Maybe a plan</h2><p class="small">These messages seem to suggest a time. Nothing is added until you save it in Calendar.</p>${proposals.map(proposal).join('')}<p id="prop-none" hidden>None left to look at.</p></section>` : ''}
      ${known.length ? `<section class="rule" data-holds="[data-in]"><h2>Good to know</h2><div class="know-list">${known.join('')}</div></section>` : ''}
    </aside>
  ${theirs.length ? `<section class="rule others" data-holds=".story"><h2>Waiting on others</h2><div class="grid">${theirs.map(i => story(i, false)).join('')}</div></section>` : ''}
  </div>
  ${supportCard()}
  <footer>${esc(freshness(page))} By itself this page only reads. Your calendar changes only when you save something in it. Version ${version}.${footerButtons()}</footer>
</main>
${taskPage}${mailPage()}${calendarPage()}${startPage()}${talkPage()}
${pageData(page, personal, week, finder.older())}
<script>${asset('page/page.js')}</script>
${['choices', 'mail', 'filter', 'cal-live', 'calendar', 'start', 'talk'].map(f => `<script>${asset(`page/${f}.js`)}</script>`).join('\n')}
<script>${linkRoutingJs(personal).replaceAll('</', '<\\/')}</script>
</body>
</html>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.env.PLAIN_STORIES_HTML || 'dist/stories.plain.html';
  const html = renderStories(JSON.parse(fs.readFileSync(process.env.BRIEFING_JSON || 'briefing.json', 'utf8')));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`Rendered ${out}`);
}
