/**
 * The new briefing page: one story per matter, whatever app it arrived in. It has three
 * places, each with the full width, under one row of names at the top:
 *
 *   Briefing    the bottom line and the week, then every story as one closed row: what it
 *               is, the next thing to do, by when. Opened, it holds Background, Development,
 *               Assessment, Action items and the whole trail. First his turn, then what waits
 *               on others, then what is good to know
 *   Tasks       everything still open, to search, sort and filter, with what was done and
 *               set aside
 *   Projects    only if he uses them: what he keeps or started himself, each with its
 *               overview, one Claude suggests, and what is finished
 *   Search      looks through all of it, and through stories of earlier briefings
 *
 * Built beside the current page (render-briefing.mjs) from the same
 * briefing.json, and does not touch it. Nothing here writes, sends or
 * schedules: it opens links and forms, and a suggested reply is his to copy.
 *
 * Usage: node src/render-stories.mjs   (BRIEFING_JSON, PLAIN_STORIES_HTML)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitCss, kitParts } from './action-kit.mjs';
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { linkRoutingJs } from './link-routing.mjs';
import { appOf } from './links.mjs';
import { buildActions, buildWeek, calendarForm, clip, dueWords, freshness, gaps, isYours, orderStories, storyOf } from './page-facts.mjs';
import { TICKS } from './ticks.mjs';
import { clock, clockAt, dayWord, daysBetween, localDate, localTime, longDay, monthDay, spokenWhen } from './when.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const asset = p => fs.readFileSync(path.join(here, p));

const ICON = {
  email: 'M3 6h18v12H3z M3.5 7l8.5 6 8.5-6', text: 'M4 5h16v11H11l-5 4v-4H4z', own: 'M4 20l1-5L16 4l4 4L9 19z M13 7l4 4',
  event: 'M4 6h16v14H4z M4 10.5h16 M8 3.5v4 M16 3.5v4', file: 'M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6',
  page: 'M13 4h7v7 M20 4l-9 9 M18 14v6H4V6h6', app: 'M13 4h7v7 M20 4l-9 9 M18 14v6H4V6h6', call: 'M3 7h12v10H3z M15 11l6-3v8l-6-3'
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = kind => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[kind]}"/></svg>`;
const ext = (href, label, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
const src = s => s && s.label ? `<span class="src">${icon(s.kind)}<span>${s.href ? ext(s.href, esc(s.label)) : esc(s.label)}</span></span>` : '';
// What it is worked on in: a file, some other software, a page or a call (links.mjs).
const go = l => ext(l.href, `${icon(l.kind)}<span>${esc(l.label)}</span>`, 'open-link');
const gos = list => (list || []).map(go).join('');
const enclosed = files => (files?.length ? `<span class="small attached">Attached to the email: ${esc(files.join(', '))}</span>` : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const CHEVRON = '<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const names = list => esc(list.map(encodeURIComponent).join(' '));

export function renderStories(briefing, { schedule = process.env.BRIEFING_SCHEDULE_DAY || briefing.metadata?.schedule } = {}) {
  const { metadata: meta, accounts = [], sections = {} } = briefing;
  const brief = briefing.brief || { bottomLine: 'The write-up did not run today. Everything still open is listed below.', items: [], otherDevelopments: [] };
  const page = { ...briefing, brief };
  const today = meta.date;

  const acct = email => {
    const e = String(email || '').toLowerCase();
    if (!e) return { id: '', name: '' };
    if (e.includes('biodynamics')) return { id: 'bd', name: 'Biodynamics' };
    if (e.includes('heartspring')) return { id: 'hs', name: 'Heartspring' };
    if (/@(gmail|googlemail)\.com$/.test(e)) return { id: 'me', name: 'Personal' };
    return { id: 'other', name: accounts.find(a => a.email.toLowerCase() === e)?.label || email };
  };
  const personal = accounts.find(a => acct(a.email).id === 'me')?.email || '';
  const owner = email => { const a = acct(email); return a.id ? ` data-acct="${a.id}"` : ''; };
  const tag = email => { const a = acct(email); return a.id ? `<span class="acct ${a.id}">${esc(a.name)}</span>` : ''; };

  let folds = 0;
  /** A button and the part it opens. */
  const fold = (label, body, { less = '', cls = 'link-btn', wrap = 'fold' } = {}) => {
    const id = `fold-${++folds}`;
    return `<button type="button" class="${cls}" aria-expanded="false" data-opens="${id}"${less ? ` data-more="${esc(label)}" data-less="${esc(less)}"` : ''}>${esc(label)}</button><div id="${id}" class="${wrap}" hidden>${body}</div>`;
  };

  // A reply he could send, folded away. He can change it, copies it, and sends it himself.
  const suggested = r => {
    if (!r) return '';
    const id = `reply-${++folds}`, text = r.kind === 'text';
    return `<div class="suggested"><button type="button" class="link-btn" aria-expanded="false" data-opens="${id}" data-more="Suggest a reply" data-less="Hide the suggested reply">Suggest a reply</button><div class="reply" id="${id}" hidden>
      <label for="${id}-text">To ${esc(r.who)}. Change anything you like:</label><textarea id="${id}-text" rows="${Math.min(12, r.text.split('\n').length + Math.ceil(r.text.length / 70))}">${esc(r.text)}</textarea>
      <div class="set"><button type="button" class="kit-btn" data-copy-from="${id}-text">Copy it</button>${r.href ? ext(r.href, text ? 'Open the text' : 'Open the email', 'link') : ''}</div>
      <p class="small">${/\[[^\]]+\]/.test(r.text) ? 'Fill in what stands in [brackets]. ' : ''}Nothing is sent from here. Copy it, open the ${text ? 'text' : 'email'}, press Reply and paste.</p></div></div>`;
  };

  // What an action needs, opened in place (action-kit.mjs). The ids match the
  // current page, so a line ticked on one is ticked on the other.
  const kitOf = (kit, id) => kitParts(kit, `kit-${id}`, { esc, tz: meta.timezone, templateLink: e => calendarForm({ ...e, account: e.account || personal }) });
  const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  // ── to-dos ─────────────────────────────────────────────────────────────────
  const actions = buildActions(page, personal);
  // The box ticks, the rest of the line opens (page.js). The label only makes the box easier to hit.
  const tick = r => `<label class="tick-box"><input type="checkbox" class="tick" aria-label="Done: ${esc(r.text)}" data-task-id="${esc(encodeURIComponent(r.id))}" data-asked="${r.event ? 0 : r.asked || 0}"${r.doneAt ? ` data-done="${r.doneAt}"` : ''}${r.later ? ` data-until="${esc(r.later.until)}" data-put="${r.later.on}"` : ''}` +
    `${r.tasks?.length ? ` data-tasks="${names(r.tasks)}"` : ''}${r.byReply && r.thread ? ` data-thread="${names([r.thread, ...r.aliases])}"` : ''}></label>`;
  const opens = (r, by = '') => `<button type="button" class="open-task" aria-expanded="false"><span class="what">${esc(r.text)}</span>${by ? ` <span class="small">${esc(by)}</span>` : ''}${CHEVRON}</button>`;
  // ── projects ───────────────────────────────────────────────────────────────
  // The page shows a project, its name and its rows by what he chose (page.js), so all of
  // it starts hidden here.
  const projects = actions.projects;
  // One he starts on the page is drawn there from these two, under a new id.
  const BLANK = { id: 'mine-blank', name: '', state: 'kept', at: 0, why: '', about: '', byHand: true, searched: 0, stands: '', written: '', writtenAt: 0, sources: [], open: [], aside: [], done: [], dates: [], stories: [], waiting: [], threads: [], texts: [], links: [] };
  const nameOf = p => `<span data-name="${p.id}">${esc(p.name)}</span>`;
  const inProject = id => `<a class="in-project" href="#project-${id}" data-project-link="${id}" hidden>${nameOf(projects.find(p => p.id === id))}</a>`;
  const rename = (p, label) => `<form class="rename" data-rename="${p.id}" hidden><label><span>Name</span><input type="text" maxlength="40" required value="${esc(p.name)}" autocomplete="off"></label><button type="submit" class="kit-btn">${label}</button><button type="button" class="link-btn" data-cancel>Cancel</button></form>`;
  const projectRow = (r, where) => {
    return `<li class="row" data-in="${where}">${tick(r)}<div>${opens(r, r.due ? `${r.due.date < today ? 'was due' : 'by'} ${dueWords(r.due, today)}` : '')}${r.again ? `<p class="why">${esc(r.again)}</p>` : ''}${r.how ? `<p class="small how">${esc(r.how)}</p>` : ''}${src(r.source)}${gos(r.links)}</div></li>`;
  };
  const projectPage = p => {
    const part = (title, body, more = '') => `<section class="project-part"${more}><h3>${title}</h3>${body}</section>`;
    const mail = p.threads.length + p.texts.length;
    return `<article class="project-body" data-project-page="${p.id}" data-state="${p.state}" data-at="${p.at}" hidden>
  <div class="band"><div class="wrap">
    <a class="link" href="#projects">All projects</a>
    <h2 tabindex="-1">${nameOf(p)}</h2>
    <p class="over small" data-over="${p.id}" hidden></p>
    <div class="stands"><h3 class="vh">Where it stands</h3>${p.stands ? `<p>${esc(p.stands)}</p>` : `<p data-no-overview="${p.searched ? 'searched' : ''}">${p.searched ? 'Claude has not found emails, texts or dates for this yet. It keeps looking.' : ''}</p>`}${p.sources.length ? `<div class="sources">${p.sources.map(src).join('')}</div>` : ''}${p.about ? `<p class="small">What you said about it: “${esc(p.about)}”</p>` : `<p class="small" data-about-words hidden></p>`}${p.written ? `<p class="small">Written ${esc(p.written)}.</p>` : ''}</div>
    ${p.threads.length ? `<div data-about="${names([...new Set(p.threads.flatMap(t => [t.key, ...t.aliases]))])}" data-since="${new Date(p.writtenAt || Date.parse(meta.generatedAt)).toISOString()}"></div>` : ''}
  </div></div>
  <div class="wrap body halves">
    <div>${part('Waiting on you', `<ul data-rows="open">${[...p.open.map(r => projectRow(r, 'open')), ...p.aside.map(r => projectRow(r, 'aside')), ...p.done.map(r => projectRow(r, 'done'))].join('')}</ul><p class="none">Nothing in this project is waiting on you.</p>
      <div class="add-here"><button type="button" class="link-btn" data-add-in="${p.id}">Add a task</button><button type="button" class="link-btn" data-choose-tasks="${p.id}" aria-expanded="false">Choose from your tasks</button><div data-form-in="${p.id}"></div><div class="chooser" data-chooser="${p.id}" hidden></div></div>`)}
    ${part('Waiting on others', p.waiting.length ? `<ul>${p.waiting.map(w => `<li><p><b>${esc(w.who)}:</b> ${esc(w.what)}</p>${src(w.source)}</li>`).join('')}</ul>` : '<p>Nobody, as far as your mail and texts show.</p>', p.waiting.length || p.stands ? '' : ' hidden')}
    ${part('Finished', '<ul data-rows="done"></ul>', ' data-finished')}</div>
    <div>${p.dates.length ? part('Key dates', `<ul>${p.dates.map(d => `<li><p><b>${esc(dayTitle(d))}:</b> ${esc(d.what)}</p>${src(d.source)}</li>`).join('')}</ul>`) : ''}
    ${p.links.length ? part('Files and pages', `<div class="open-links">${gos(p.links)}</div>`) : ''}
    ${mail ? part('The emails and texts behind it', `<ul>${p.threads.map(t => `<li><p>${t.href ? ext(t.href, esc(t.subject || '(no subject)')) : esc(t.subject || '(no subject)')}</p><p class="meta"><span class="src">${icon('email')}<span>${esc([t.who, `${plural(t.count, 'email')}, last ${t.when}`].filter(Boolean).join('. '))}</span></span>${tag(t.account)}</p></li>`).join('')}
      ${p.texts.map(t => `<li><p>“${esc(t.text)}”</p><span class="src">${icon('text')}<span>${esc(t.who === 'You' ? `Your text to ${t.chat}` : `Text from ${t.who}`)}, ${esc(t.when)}</span></span></li>`).join('')}</ul>`) : ''}</div>
    <div class="project-end"><button type="button" class="link-btn" data-rename-open="${p.id}">Rename</button><button type="button" class="link-btn" data-choose="done" data-for="${p.id}">This project is finished</button><button type="button" class="link-btn" data-choose="no" data-for="${p.id}">Put it away</button><button type="button" class="link-btn" data-choose="kept" data-for="${p.id}" data-reopen hidden>Open it again</button>${rename(p, 'Save')}
      <p class="small">A finished project stays under Projects, where you can look things up. Putting one away removes the grouping. Either way your tasks stay on your list.</p></div>
  </div></article>`;
  };
  const dayTitle = d => { const n = daysBetween(today, d.date); return `${n >= 0 && n < 7 ? dayWord(d.date, today).replace(/^./, c => c.toUpperCase()) + ', ' : ''}${monthDay(d.date)}${d.time ? `, ${clock(d.time).replace('Noon', 'noon')}` : ''}`; };
  const holdsWords = p => {
    const parts = [p.open.length && plural(p.open.length, 'task'), p.threads.length && plural(p.threads.length, 'email conversation'), p.texts.length && plural(p.texts.length, 'text'), p.dates.length && plural(p.dates.length, 'date')].filter(Boolean);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
  };
  const projectCard = p => {
    const next = [...p.dates.map(d => d.date), ...p.open.map(r => r.due?.date)].filter(d => d >= today).sort()[0];
    return `<a class="project line" href="#project-${p.id}" data-project-card="${p.id}" data-project-link="${p.id}" hidden><span class="gist"><b>${nameOf(p)}</b><span class="next">${esc(p.stands || p.about)}</span></span><span class="side"><b data-open-in="${p.id}"></b>${next ? `<span>Next date: ${esc(dayWord(next, today))}</span>` : ''}</span>${CHEVRON}</a>`;
  };
  const projectView = `
<div class="view" id="view-projects" hidden>
  <div id="project-list"><div class="wrap body">
    <h2 class="vh">Projects</h2>
    <p id="project-said" role="status" hidden></p>
    <div class="rows" id="project-rows">${projects.map(projectCard).join('')}</div>
    <button type="button" class="kit-btn" id="project-start" aria-expanded="false" aria-controls="project-form">Start a project</button>
    <form id="project-form" class="own-form" hidden>
      <label class="wide"><span>Name of the project</span><input type="text" id="project-name" maxlength="40" required autocomplete="off" placeholder="For example: Greenhouse"></label>
      <label class="wide"><span>What is it about? (you can leave this empty)</span><textarea id="project-about" maxlength="200" rows="2" placeholder="For example: new plastic for both hoop houses, with Lena and Rosa"></textarea></label>
      <p class="small">This helps Claude find the emails, texts and dates that belong to it.</p>
      <div class="set"><button type="submit" class="kit-btn">Start it</button><button type="button" class="link-btn" id="project-cancel">Cancel</button></div></form>
    ${projects.filter(p => p.state !== 'done').map(p => `<div class="idea" data-idea="${p.id}" hidden>
      <h3>Is “${nameOf(p)}” a project?</h3>
      <p>${esc(p.why)}</p><p class="small">It would bring together ${esc(holdsWords(p))}.</p>
      <div class="set"><button type="button" class="kit-btn" data-choose="kept" data-for="${p.id}">Keep</button><button type="button" class="link-btn" data-rename-open="${p.id}">Rename</button><button type="button" class="link-btn" data-choose="no" data-for="${p.id}">No thanks</button></div>
      ${rename(p, 'Keep with this name')}</div>`).join('')}
    <p class="small" id="project-local" hidden>Only this device knows what you chose here. Claude keeps a project going only if your ticks count everywhere. Otherwise it goes away after two weeks. <button type="button" class="link-btn">Show me how</button></p>
    <button type="button" class="link-btn" id="project-off" hidden>Stop suggesting projects</button>
    <section id="project-over" hidden><h3>Finished</h3><div class="rows" id="project-rows-over"></div></section>
  </div></div>${projects.map(projectPage).join('')}
  <template id="project-blank">${projectCard(BLANK)}${projectPage(BLANK)}</template>
</div>`;
  /** What a task opens to: what was written, how the matter stands, and by when. The page borrows it for the same task in a story or a project. */
  const more = (r, kind) => {
    const item = r.story && brief.items.find(i => i.id === r.story && i.status !== 'resolved'), from = r.source?.kind;
    const part = (name, body, attr = '') => `<div class="field"${attr}><h4>${name}</h4><div>${body}</div></div>`;
    const said = (r.words || []).map(w => `<p class="who">${esc(w.who)}, ${esc(spokenWhen(w.at, Date.parse(meta.generatedAt)))}</p><p class="wrote">${esc(w.text)}</p>`).join('');
    const rest = r.words?.some(w => w.cut) && r.source?.href && from === 'email' ? `<p>${ext(r.source.href, 'Read the rest in the email', 'link')}</p>` : '';
    const parts = [
      said ? part(`The ${from === 'text' ? 'text' : 'email'}${r.words.length > 1 ? 's' : ''}`, said + rest) : '',
      r.happens ? part('The event', `<p><b>${esc(r.happens.title)}</b></p><p>${esc(r.happens.when)}</p>${r.happens.about ? `<p>${esc(r.happens.about)}</p>` : ''}`) : '',
      item ? part('The story', `<p>${esc([item.development, item.assessment].filter(Boolean).join(' '))}</p><p><a class="link" href="#briefing" data-to-story="${slug(item.id)}">Open the whole story</a></p>`, ' data-from-story') : '',
      r.due ? part('Due', `<p>${esc(longDay(r.due.date))}${r.due.time ? `, ${esc(clock(r.due.time).replace('Noon', 'noon'))}` : ''}</p>`) : '',
      r.since && localDate(r.since) < today ? part('On your list', `<p>Since ${esc(monthDay(localDate(r.since)))}</p>`) : ''
    ].join('');
    if (said || r.happens || item) return parts;
    // A thread the briefing no longer reads: say so, rather than open to nothing.
    return part(from === 'event' ? 'The event' : from === 'text' ? 'The text' : 'The email', `<p>Its words are not kept here.${r.source?.href ? ` ${ext(r.source.href, from === 'event' ? 'Open it in Calendar' : 'Open the email', 'link')}` : ''}</p>`) + parts;
  };
  const KIND = { email: 'Email', text: 'Text', event: 'Calendar', own: 'Your own' };
  const kindOf = r => r.story ? 'story' : r.source?.kind || (r.thread?.startsWith('imsg:') ? 'text' : 'email');
  let place = 0;
  const task = (r, group, why = '') => {
    const kind = kindOf(r);
    const due = r.due ? `${r.due.date < today ? 'was due' : 'by'} ${dueWords(r.due, today)}` : '';
    const from = r.who || String(r.source?.label || '').replace(/^(?:Email|Text) from |^Your .*|^On your .*|, [^,]*$/g, '');
    return `<li class="row"${owner(r.account)} data-kind="${kind}" data-group="${esc(group)}" data-place="${++place}" data-when="${r.asked || 0}" data-due="${r.due ? `${r.due.date}T${r.due.time || '24:00'}` : ''}" data-who="${esc(from)}"${r.project ? ` data-project="${r.project}"` : ''}${why ? ' data-aside' : ''}>
      ${tick(r)}<div>${opens(r, due)}
      ${r.said ? `<p class="said-short">“${esc(r.said)}”</p>` : ''}${[why, r.again].filter(Boolean).map(x => `<p class="why">${esc(x)}</p>`).join('')}${r.how ? `<p class="small how">${esc(r.how)}</p>` : ''}${suggested(r.reply)}</div>
      <div class="about" hidden>${r.source?.kind === 'own' ? '' : more(r, kind)}</div>
      <p class="meta">${src(r.source)}${gos(r.links)}${enclosed(r.attached)}${tag(r.account)}${r.about ? `<span>${esc(r.about)}</span>` : ''}<a class="in-project" hidden></a></p>
      <div class="acts"><button type="button" class="link-btn put-off"></button><button type="button" class="link-btn move"></button></div></li>`;
  };
  // His own tasks have the same row, filled in by the page.
  const ownRow = `<template id="own-blank">${task({ id: 'own-blank', text: '', source: { kind: 'own' }, tasks: [], aliases: [] }, 'When you can')}</template>`;
  const choice = (name, label, options) => `<div class="pick" role="group" aria-label="${label}">${options.map(([v, text], i) => `<button type="button" data-${name}="${v}" aria-pressed="${!i}">${text}</button>`).join('')}</div>`;
  const inUse = [...new Set(accounts.map(a => acct(a.email)).map(a => `${a.id}|${a.name}`))].map(x => x.split('|'));
  // Optional, so it is one line until he asks for it (page/sync.js).
  const [repoOwner, repoName] = TICKS.repo.split('/');
  const keyForm = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Briefing ticks', description: 'Lets the daily briefing save what you tick and add. It can write issues and nothing else.', target_name: repoOwner, expires_in: 'none', issues: 'write' })}`;
  const syncPart = `
      <div id="sync" data-repo="${esc(TICKS.repo)}" data-title="${esc(TICKS.title)}" hidden>
        <p class="small"><span id="sync-says" role="status"></span> <button type="button" class="link-btn" id="sync-open" aria-expanded="false" aria-controls="sync-setup"></button></p>
        <div id="sync-setup" hidden>
          <p>You do this once, on one device. A computer is easiest. It takes about three minutes. The key does not run out.</p>
          <ol>
            <li><p>Press this button. GitHub opens in a new tab, mostly filled in. Sign in if it asks.</p>${ext(keyForm, 'Open GitHub', 'kit-btn')}</li>
            <li><p>Find <b>Repository access</b>. Choose <b>Only select repositories</b>, then pick <b>${esc(repoName)}</b> from the list.</p></li>
            <li><p>Scroll to the bottom and press the green <b>Generate token</b> button. If it asks again, press it again.</p></li>
            <li><p>GitHub shows one long line that starts with <b>github_pat_</b>. Copy it.</p></li>
            <li><p><label for="sync-key">Come back here and paste it:</label></p>
              <input type="password" id="sync-key" autocomplete="off" spellcheck="false" placeholder="github_pat_…"><button type="button" class="kit-btn" id="sync-save">Save</button>
              <p class="sync-wrong" id="sync-wrong" role="alert"></p></li>
          </ol>
          <p class="small">The key can only save your ticks, tasks and files. It cannot read your mail or change the briefing. Do not send it to anyone. To stop it, delete it on GitHub. Have you changed the briefing’s password, or does GitHub say the name is taken? ${ext('https://github.com/settings/personal-access-tokens', 'Delete the old “Briefing ticks” key')} first.</p>
        </div>
      </div>`;
  const extra = `<label class="extra" id="task-project-pick" hidden><span>Project</span><select id="task-project"><option value="">All tasks</option></select></label>
        <label class="extra"><span>Type</span><select id="task-kind"><option value="">All types</option><option value="story">From the stories</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        ${inUse.length > 1 ? `<label class="extra"><span>Account</span><select id="task-acct"><option value="">All accounts</option>${inUse.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('')}</select></label>` : ''}`;
  const taskView = `
<div class="view" id="view-tasks" hidden>
  <div class="band"><div class="wrap">
    <h2 class="vh">Tasks</h2>
    ${choice('tab', 'Which tasks', [['open', 'To do <span class="n"></span>'], ['later', 'Put off <span class="n"></span>'], ['done', 'Done <span class="n"></span>'], ['aside', 'Set aside <span class="n"></span>']])}
    <div class="tools" id="task-tools">
      <label class="find"><span>Search</span><input type="search" id="task-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Sort by</span><select id="task-sort"><option value="due">Due date</option><option value="new">Newest first</option><option value="old">Oldest first</option><option value="who">Person</option><option value="kind">Type</option></select></label>
      <button type="button" class="check" id="task-more" aria-expanded="false" aria-controls="task-tools">Filter</button>
      ${extra}
    </div></div></div>
  <div class="wrap body">
    ${syncPart}
    <div class="add-task" id="add-task"><button type="button" class="kit-btn" id="own-open" aria-expanded="false" aria-controls="own-form">Add a task</button></div>
    <form id="own-form" class="own-form" data-calendar="${esc(calendarForm({ title: 'Task', account: personal }))}" hidden>
      <label class="wide"><span id="own-label">What do you want to do?</span><input type="text" id="own-text" maxlength="200" required autocomplete="off" placeholder="For example: order compost"></label>
      <label><span>By which day? (optional)</span><input type="date" id="own-due"></label>
      <label id="own-project-pick" hidden><span>Project</span><select id="own-project"></select></label>
      <button type="button" class="link-btn" id="own-more" aria-expanded="false" aria-controls="own-extra">Add a time, notes, a link or a file</button>
      <div class="extra-fields" id="own-extra" hidden>
        <label><span>What time?</span><input type="time" id="own-time"></label>
        <label><span>Does it come back?</span><select id="own-repeat"><option value="">Just once</option>${[['day', 'Every day'], ['week', 'Every week'], ['weeks', 'Every two weeks'], ['month', 'Every month'], ['year', 'Every year']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <label class="wide"><span>Notes and links</span><textarea id="own-note" maxlength="1200" rows="3" placeholder="Paste a link here and it becomes a button"></textarea></label>
        <div class="wide"><ul class="file-list" id="own-files"></ul>
          <label class="kit-btn pick-file"><input type="file" id="own-file" class="vh" multiple>Attach a file or photo</label> <span class="small" id="own-file-says" role="status"></span></div>
        <label class="cal"><input type="checkbox" id="own-cal"><span>Also put it in my calendar <span class="small">Google Calendar opens, filled in. You press Save there.</span></span></label>
      </div>
      <div class="set"><button type="submit" class="kit-btn" id="own-save">Add it</button><button type="button" class="link-btn" id="own-cancel">Close</button><button type="button" class="link-btn" id="own-remove" hidden>Remove this task</button></div></form>
    <div id="later-form" class="later-form" role="group" aria-label="Remind me later" hidden>
      <p><b>Take it off my list until:</b> <span class="small" id="later-due"></span></p>
      <div class="set"><button type="button" class="day-btn" data-until-in="day"></button><button type="button" class="day-btn" data-until-in="week"></button><button type="button" class="day-btn" data-until-in="month"></button>
        <label class="small">Another day <input type="date" id="later-day"></label><button type="button" class="kit-btn" id="later-ok" hidden>OK</button><button type="button" class="link-btn" id="later-cancel">Cancel</button></div>
      <p class="small">It comes back by itself that day, or sooner if someone writes to you about it.</p></div>
    <p class="small" id="task-note"></p>
    <ul id="task-list" data-own="${esc(JSON.stringify({ list: actions.own, old: sections.oldPieces || [], gone: [...(sections.ownGone || []).map(({ id, at }) => ({ id, at })), ...(sections.done || []).filter(e => e.kind === 'own').map(e => ({ id: e.id, at: e.at }))].filter(g => !actions.own.some(t => t.id === g.id)) }))}">${actions.groups.flatMap(g => g.rows.map(r => task(r, g.name))).join('')}${actions.aside.map(r => task(r, 'When you can', r.why)).join('')}${actions.done.map(r => task(r, 'When you can')).join('')}</ul>
    <p id="task-none" hidden></p>
    <p class="small" id="start-line" hidden>Do several of these belong together? <button type="button" class="link-btn" id="start-first">Start a project</button></p>
    ${ownRow}
    <template id="icons">${['page', 'app', 'file', 'call', 'email', 'text', 'event'].map(k => `<span data-icon="${k}">${icon(k)}</span>`).join('')}</template>
  </div>
</div>`;
  // ── search ─────────────────────────────────────────────────────────────────
  // It reads the page itself. Only the stories of earlier briefings are here for it alone.
  const shownNow = new Set(brief.items.map(i => i.id));
  const earlier = (sections.earlier || []).filter(s => !shownNow.has(s.id) && s.notes?.length).map(s => {
    const href = gmailThreadUrl(s.account, s.viewThreadId);
    return `<article class="old" hidden><h4>${esc(s.title)}</h4>${s.notes.map(n => `<p>${esc(n)}</p>`).join('')}<p class="meta"><span>Last in a briefing ${esc(spokenWhen(Date.parse(s.last), Date.parse(meta.generatedAt), { allDay: true }))}</span>${href ? ext(href, `Open in ${esc(acct(s.account).name)}`) : tag(s.account)}</p></article>`;
  }).join('');
  const searchView = `
<div class="view" id="view-search" hidden>
  <div class="band"><div class="wrap"><h2 class="vh">Search</h2>
    <div class="tools"><label class="find"><span>Search everything</span><input type="search" id="find-all" placeholder="Name or word" autocomplete="off"></label></div></div></div>
  <div class="wrap body"><p id="find-says" role="status"></p><div id="find-list"></div>
    <section class="hits" id="earlier" hidden><h3>From earlier briefings</h3>${earlier}</section></div>
</div>`;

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
      gos(storyOf(item).links), enclosed(item.attached),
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
    const part = (title, body) => body ? `<div><h4>${title}</h4><div class="stack">${body}</div></div>` : '';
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
    const due = s.due ? `${s.due.date < today ? 'Was due' : 'Due'} ${dueWords(s.due, today)}` : item.due ? item.due.charAt(0).toUpperCase() + item.due.slice(1) : '';
    const dev = field(4, 'Development', item.development, { cls: ' dev', sources: s.sources.development });
    const back = field(4, 'Background', item.background, { sources: s.sources.background });
    const read = field(4, 'Assessment', item.assessment, { sure: item.sure, sources: s.sources.assessment });
    const kit = kitOf(item.actionKit, slug(item.id));
    const same = s.steps.length && s.steps.every(x => x.due && x.due.date === s.steps[0].due?.date && x.due.time === s.steps[0].due?.time);
    const steps = s.steps.length ? `
      <div class="todo"><h4>Action items${same ? ` <span>by ${esc(dueWords(s.steps[0].due, today))}</span>` : ''}</h4>
        ${s.steps.map(x => `<div class="step"><div class="step-line">${tick({ ...x, tasks: [] })}${opens(x, !same && x.due ? `by ${dueWords(x.due, today)}` : '')}</div>${x.links?.length || x.reply ? `<div class="step-more">${gos(x.links)}${suggested(x.reply)}</div>` : ''}</div>`).join('')}${kit.button}${kit.panel}</div>` : '';
    const t = trail(item);
    const trailId = `trail-${++folds}`;
    const partOf = projects.find(p => p.stories.includes(item.id));
    // Closed, a story is one row: its name, the next thing to do (page.js keeps that up to
    // date) or else the news, and by when.
    const next = yours && s.steps.length ? `To do: ${s.steps[0].text}${s.steps.length > 1 ? `, and ${s.steps.length - 1} more` : ''}` : item.development || item.background || '';
    const kitBox = !steps && kit.button ? `<div class="todo">${item.action ? `<p>${esc(item.action)}</p>` : ''}${kit.button}${kit.panel}</div>` : '';
    const links = openLinks(item) + (partOf ? inProject(partOf.id) : '');
    return `<article class="story" data-story="${slug(item.id)}"${yours ? ' data-yours' : ''}${owner(item.account)}${threadsOf(item)}${yours ? ` data-tasks="${names(actions.tasksByStory.get(item.id) || [])}"` : ''}>
      <div class="line"><div class="gist"><h3><button type="button" class="toggle" aria-expanded="false" data-opens="${trailId}-in">${esc(item.title)}</button> <span class="badge" hidden></span></h3><p class="next">${esc(next)}</p></div>
        <p class="side">${due ? `<b>${esc(due)}</b>` : ''}<span><span class="turn"${yours ? ' hidden' : ''}>${yours ? 'Done' : TURN[item.status] || 'Watching'}</span>${tag(item.account)}</span></p>${CHEVRON}</div>
      <div class="inside" id="${trailId}-in" hidden>
        <div class="fields">${back}${dev}${read}</div>
        ${steps || kitBox || links ? `<div class="do">${steps}${kitBox}<div class="links">${links}</div></div>` : ''}
        ${t ? `<div class="whole"><button type="button" class="link-btn" aria-expanded="false" data-opens="${trailId}" data-more="${esc(t.label)}" data-less="Hide the trail">${esc(t.label)}</button><section class="trail" id="${trailId}" aria-label="The whole trail" hidden>${t.body}</section></div>` : ''}
      </div></article>`;
  };
  // Every name of the threads a part of the page is about, so that a message sent
  // after this was written can be shown there and not only as new mail.
  const scanned = ['urgent', 'business', 'personal', 'financial', 'waiting', 'newsletter'].flatMap(k => sections[k] || []);
  const about = keys => {
    const all = new Set((keys || []).filter(Boolean));
    for (const i of scanned) { const own = [i.conversationKey, ...(i.aliases || [])]; if (own.some(k => all.has(k))) own.forEach(k => all.add(k)); }
    return all.size ? ` data-about="${names([...all])}"` : '';
  };
  const threadsOf = item => (item.writtenAt ? ` data-since="${esc(item.writtenAt)}"` : '') + about([...(item.conversationKeys || []), ...storyOf(item).threads.flatMap(t => [t.key, ...t.aliases])]);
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
    return `<div class="proposal" data-prop="${key}"${owner(p.account)}><b>${esc(p.title)}</b>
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
      return `<div${owner(d.account)}${threadsOf(d)}><p>${esc(d.text)} ${label}</p>${gos(d.open)}${kit.button}${kit.panel}</div>`;
    }),
    actions.carriedOn.length ? `<div>${fold(`${plural(actions.carriedOn.length, 'thread')} carried on after you replied`, actions.carriedOn.map(i => {
      const href = gmailThreadUrl(i.viewThreadAccount || i.account, i.viewThreadId);
      const label = esc(clip(i.subject, 90));
      return `<p${owner(i.account)}><b>${esc(i.senderName || i.sender)}:</b> ${href ? ext(href, label) : label}</p>`;
    }).join(''))}</div>` : '',
    routineCount || routine?.note ? `<p class="small">${routineCount ? `${plural(routineCount, 'other message')} did not need you.` : ''} ${esc(routine?.note || '')}</p>` : ''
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
      ${e.links?.length ? `<div class="open-links">${gos(e.links)}</div>` : ''}${e.href ? ext(e.href, e.link, 'link') : ''}</div>`).join('')}</div>` : '<p>Nothing on your Google calendars.</p>'}
    ${d.declined.length ? `<p class="small">You said no to: ${esc(d.declined.join(', '))}.</p>` : ''}</section>`).join('');

  const missing = gaps(page, email => acct(email).name);
  const filters = [...new Map(accounts.map(a => [acct(a.email).id, acct(a.email).name]))];
  const planNames = proposals.map(p => p.title);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Daily briefing, ${esc(longDay(today))}</title>
<style>@font-face{font-family:'Schibsted Grotesk';font-weight:400 900;src:url(data:font/woff2;base64,${asset('../assets/schibsted-grotesk.woff2').toString('base64')}) format('woff2')}
${kitCss()}
${asset('page/page.css')}</style>
</head>
<body data-written="${esc(meta.generatedAt)}" data-date="${esc(today)}" data-schedule="${esc(schedule || '')}" data-signs="${esc(JSON.stringify((sections.signs || []).filter(s => !s.byHand)))}">
<header><div class="wrap">
  <div class="bar"><div><span class="name">Daily briefing</span><span class="date">${esc(longDay(today))}</span></div>
    <div><span class="small" id="state" role="status">${meta.kind === 'update' ? 'Updated' : 'Written'} at ${esc(clockAt(Date.parse(meta.generatedAt)))}</span><button type="button" class="check" id="check">Check for updates</button></div></div>
  <div class="newer" id="newer" role="status" hidden><p>A newer briefing is ready.</p><button type="button" class="kit-btn" id="show-newer">Show it now</button></div>
</div></header>
<nav class="places" aria-label="Parts of this page"><div class="wrap">
  <a href="#briefing" data-place="briefing" aria-current="page">Briefing</a>
  <a href="#tasks" data-place="tasks">Tasks <span class="n open-count">${actions.total}</span></a>
  <a href="#projects" data-place="projects" hidden>Projects <span class="n" id="project-count"></span><span class="badge" id="project-new" hidden></span></a>
  <a href="#search" data-place="search" class="to-search" aria-label="Search everything"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13z M15.5 15.5L21 21"/></svg><span>Search</span></a>
</div></nav>
<main>
<div class="view" id="view-briefing">
  <div class="band"><div class="wrap">
    <div class="note"${missing.length ? '' : ' hidden'}><p id="late" hidden></p>${missing.map(m => `<p>${esc(m)}</p>`).join('')}</div>
    <div class="bottom-line"><p>Bottom line</p><h1>${esc(brief.bottomLine)}</h1></div>
    <div><div class="week" tabindex="0" role="group" aria-label="The week ahead. Pick a day."><div class="days">${strip}</div></div>${panels}
      ${proposals.length ? `<section class="plans" id="plans"><h2><button type="button" aria-expanded="false" data-opens="plans-in"><span><b>Maybe a plan:</b> <span id="plan-names">${esc(planNames.join(', '))}</span></span>${CHEVRON}</button></h2>
        <div id="plans-in" hidden><p class="small">These messages seem to suggest a time. Nothing is added until you save it in Calendar.</p><div class="proposals">${proposals.map(proposal).join('')}</div><p id="prop-none" hidden>None left to look at.</p></div></section>` : ''}</div>
  </div></div>
  <div class="wrap body">
    <section class="new-mail" id="new-mail" hidden><h2>New since this was written</h2><div id="new-list"></div><p class="small">Not weighed in the briefing. Where a story covers it, the message is shown there too.</p></section>
    <section class="group">
      <div class="group-top"><h2><span class="gold">Your turn</span></h2><div class="group-tools">
        ${filters.length > 1 ? `<label><span class="vh">Show one account</span><select id="show-acct"><option value="all">All accounts</option>${filters.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('')}</select></label>` : ''}
        ${mine.length + theirs.length > 1 ? '<button type="button" class="check" id="open-all">Open all</button>' : ''}</div></div>
      <div class="rows stories">${mine.map(i => story(i, true)).join('') || '<p class="empty">No story is waiting on you today.</p>'}${mine.length ? '<p class="empty" id="none-here" hidden>No story is waiting on you in this account.</p>' : ''}</div>
      <p class="more-tasks" id="more-tasks" hidden><span></span> <a class="link" href="#tasks">See all your tasks</a></p>
    </section>
    ${theirs.length ? `<section class="group others" data-holds=".story"><div class="group-top"><h2>Waiting on others</h2></div><div class="rows">${theirs.map(i => story(i, false)).join('')}</div></section>` : ''}
    ${known.length ? `<section class="group"><div class="group-top"><h2>Good to know</h2></div><div class="know-list">${known.join('')}</div></section>` : ''}
  </div>
</div>
${taskView}${projectView}${searchView}
  <footer class="wrap">${esc(freshness(page))} Nothing is sent or scheduled for you.<p id="link-pref" hidden></p>${sections.projects ? `<p id="project-on" data-off="${sections.projects.off ? 1 : ''}" data-off-at="${sections.projects.offAt || 0}" hidden>Claude does not suggest projects. <button type="button" class="link-btn">Let it suggest them again</button></p>` : ''}</footer>
</main>
<script>${appOf}
${asset('page/sync.js')}
${asset('page/files.js')}
${asset('page/page.js')}</script>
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
