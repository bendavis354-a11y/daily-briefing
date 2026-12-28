/**
 * The new briefing page: one story per matter, whatever app it arrived in.
 *
 *   Bottom line, then the week (press a day for its details)
 *   Your turn        Background, Development, Assessment, Action items, and a
 *                    fold with the whole trail: what was asked, where people
 *                    stand, how it got here
 *   Tasks            what comes first, and the task page: everything still open, to
 *                    search, sort and filter, with what was done and set aside
 *   Projects         only if he uses them: what he keeps, each with a page of its own, and
 *                    one Claude suggests
 *   Good to know     minor matters, routine mail in one line
 *   Waiting on others
 *
 * Built beside the current page (render-briefing.mjs) from the same
 * briefing.json, and does not touch it. Links only: nothing here writes,
 * sends or schedules.
 *
 * Usage: node src/render-stories.mjs   (BRIEFING_JSON, PLAIN_STORIES_HTML)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitCss, kitParts } from './action-kit.mjs';
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { linkRoutingJs } from './link-routing.mjs';
import { buildActions, buildWeek, calendarForm, clip, dueWords, freshness, gaps, isYours, orderStories, storyOf } from './page-facts.mjs';
import { TICKS } from './ticks.mjs';
import { clock, clockAt, dayWord, daysBetween, localDate, localTime, longDay, monthDay, spokenWhen } from './when.mjs';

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

  // What an action needs, opened in place (action-kit.mjs). The ids match the
  // current page, so a line ticked on one is ticked on the other.
  const kitOf = (kit, id) => kitParts(kit, `kit-${id}`, { esc, tz: meta.timezone, templateLink: e => calendarForm({ ...e, account: e.account || personal }) });
  const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  // ── to-dos ─────────────────────────────────────────────────────────────────
  const actions = buildActions(page, personal);
  const tick = (r, id = '') => `<input type="checkbox" class="tick"${id ? ` id="${id}"` : ''} data-task-id="${esc(encodeURIComponent(r.id))}" data-asked="${r.event ? 0 : r.asked || 0}"${r.doneAt ? ` data-done="${r.doneAt}"` : ''}` +
    `${r.tasks?.length ? ` data-tasks="${names(r.tasks)}"` : ''}${r.byReply && r.thread ? ` data-thread="${names([r.thread, ...r.aliases])}"` : ''}>`;
  let boxes = 0;
  const row = (r, group = '') => {
    const id = `do-${++boxes}`;
    // The heading names the day, except where a group holds several.
    const when = !r.due ? '' : group === 'Overdue' ? `was due ${dueWords(r.due, today)}` : group === 'Later' ? `by ${dueWords(r.due, today)}` : r.due.time ? `by ${clock(r.due.time).replace('Noon', 'noon')}` : '';
    const by = when ? ` <span class="small">${esc(when)}</span>` : '';
    return `<li class="row"${owner(r.account)}>${tick(r, id)}<div><label for="${id}"><span class="what">${esc(r.text)}</span>${by}</label>${src(r.source)}${r.again ? `<p class="why">${esc(r.again)}</p>` : ''}</div></li>`;
  };
  // ── projects ───────────────────────────────────────────────────────────────
  // The page shows a project, its name and its rows by what he chose (page.js), so all of
  // it starts hidden here.
  const projects = actions.projects;
  const nameOf = p => `<span data-name="${p.id}">${esc(p.name)}</span>`;
  const inProject = id => `<button type="button" class="link-btn in-project" data-project-link="${id}" hidden>${nameOf(projects.find(p => p.id === id))}</button>`;
  const rename = (p, label) => `<form class="rename" data-rename="${p.id}" hidden><label><span>Name</span><input type="text" maxlength="40" required value="${esc(p.name)}" autocomplete="off"></label><button type="submit" class="kit-btn">${label}</button><button type="button" class="link-btn" data-cancel>Cancel</button></form>`;
  const projectRow = (r, where) => {
    const id = `part-${++boxes}`;
    return `<li class="row" data-in="${where}">${tick(r, id)}<div><label for="${id}"><span class="what">${esc(r.text)}</span>${r.due ? ` <span class="small">${r.due.date < today ? 'was due' : 'by'} ${esc(dueWords(r.due, today))}</span>` : ''}</label>${r.again ? `<p class="why">${esc(r.again)}</p>` : ''}${r.how ? `<p class="small how">${esc(r.how)}</p>` : ''}${src(r.source)}</div></li>`;
  };
  const projectPage = p => {
    const part = (title, body, more = '') => `<section class="project-part"${more}><h3>${title}</h3>${body}</section>`;
    const mail = p.threads.length + p.texts.length;
    return `<article class="project-body" data-project-page="${p.id}" data-state="${p.state}" data-at="${p.at}" hidden>
  <div class="task-top"><div class="wrap">
    <div class="bar"><h2>${nameOf(p)}</h2><button type="button" class="check" data-project-close>Back</button></div>
  </div></div>
  <div class="wrap task-body">
    ${part('Where it stands', `<p>${esc(p.stands)}</p>${p.sources.length ? `<div class="sources">${p.sources.map(src).join('')}</div>` : ''}<p class="small">Written ${esc(p.written)}.</p>
      <div data-about="${names([...new Set(p.threads.flatMap(t => [t.key, ...t.aliases]))])}" data-since="${new Date(p.writtenAt).toISOString()}"></div>`)}
    ${part('Waiting on you', `<ul data-rows="open">${[...p.open.map(r => projectRow(r, 'open')), ...p.aside.map(r => projectRow(r, 'aside')), ...p.done.map(r => projectRow(r, 'done'))].join('')}</ul><p class="none">Nothing in this project is waiting on you.</p>`)}
    ${part('Waiting on others', p.waiting.length ? `<ul>${p.waiting.map(w => `<li><p><b>${esc(w.who)}:</b> ${esc(w.what)}</p>${src(w.source)}</li>`).join('')}</ul>` : '<p>Nobody, as far as your mail and texts show.</p>')}
    ${p.dates.length ? part('Key dates', `<ul>${p.dates.map(d => `<li><p><b>${esc(dayTitle(d))}:</b> ${esc(d.what)}</p>${src(d.source)}</li>`).join('')}</ul>`) : ''}
    ${mail ? part('The emails and texts behind it', `<ul>${p.threads.map(t => `<li><p>${t.href ? ext(t.href, esc(t.subject || '(no subject)')) : esc(t.subject || '(no subject)')}</p><p class="meta"><span class="src">${icon('email')}<span>${esc([t.who, `${plural(t.count, 'email')}, last ${t.when}`].filter(Boolean).join('. '))}</span></span>${tag(t.account)}</p></li>`).join('')}
      ${p.texts.map(t => `<li><p>“${esc(t.text)}”</p><span class="src">${icon('text')}<span>${esc(t.who === 'You' ? `Your text to ${t.chat}` : `Text from ${t.who}`)}, ${esc(t.when)}</span></span></li>`).join('')}</ul>`) : ''}
    ${part('Finished', '<ul data-rows="done"></ul>', ' data-finished')}
    <div class="project-end"><button type="button" class="link-btn" data-rename-open="${p.id}">Rename</button><button type="button" class="link-btn" data-choose="no" data-for="${p.id}">Put this project away</button>${rename(p, 'Save')}
      <p class="small">Putting it away removes only the grouping. Your tasks stay on your list.</p></div>
  </div></article>`;
  };
  const dayTitle = d => { const n = daysBetween(today, d.date); return `${n >= 0 && n < 7 ? dayWord(d.date, today).replace(/^./, c => c.toUpperCase()) + ', ' : ''}${monthDay(d.date)}${d.time ? `, ${clock(d.time).replace('Noon', 'noon')}` : ''}`; };
  const holdsWords = p => {
    const parts = [p.open.length && plural(p.open.length, 'task'), p.threads.length && plural(p.threads.length, 'email conversation'), p.texts.length && plural(p.texts.length, 'text'), p.dates.length && plural(p.dates.length, 'date')].filter(Boolean);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
  };
  const projectPart = projects.length ? `
      <section class="rule" id="projects" hidden>
        <h2>Projects</h2>
        ${projects.map(p => {
          const next = [...p.dates.map(d => d.date), ...p.open.map(r => r.due?.date)].filter(d => d >= today).sort()[0];
          return `<button type="button" class="project" data-project-card="${p.id}" data-project-link="${p.id}" hidden><b>${nameOf(p)}</b><span class="small"><span data-open-in="${p.id}"></span>${next ? `. Next date: ${esc(dayWord(next, today))}` : ''}</span></button>`;
        }).join('')}
        ${projects.map(p => `<div class="idea" data-idea="${p.id}" hidden>
          <h3>Is “${nameOf(p)}” a project?</h3>
          <p>${esc(p.why)}</p><p class="small">It would bring together ${esc(holdsWords(p))}.</p>
          <div class="set"><button type="button" class="kit-btn" data-choose="kept" data-for="${p.id}">Keep</button><button type="button" class="link-btn" data-rename-open="${p.id}">Rename</button><button type="button" class="link-btn" data-choose="no" data-for="${p.id}">No thanks</button></div>
          ${rename(p, 'Keep with this name')}</div>`).join('')}
        <p id="project-said" role="status" hidden></p>
        <p class="small" id="project-local" hidden>Only this device knows what you chose here. Claude keeps a project going only if your ticks count everywhere. Otherwise it goes away after two weeks. <button type="button" class="link-btn">Show me how</button></p>
        <button type="button" class="link-btn small" id="project-off" hidden>Stop suggesting projects</button>
      </section>` : '';
  const projectPages = projects.length ? `\n<dialog id="project-page">${projects.map(projectPage).join('')}</dialog>` : '';
  // The full list is the task page, a dialog over this one. The side column shows
  // only what comes first; its boxes and the task page's are twins, ticked together.
  const KIND = { email: 'Email', text: 'Text', event: 'Calendar' };
  const kindOf = r => r.story ? 'story' : r.source?.kind || (r.thread?.startsWith('imsg:') ? 'text' : 'email');
  let place = 0;
  const task = (r, group, why = '') => {
    const id = `task-${++boxes}`, kind = kindOf(r);
    const due = r.due ? `${r.due.date < today ? 'was due' : 'by'} ${dueWords(r.due, today)}` : '';
    const from = r.who || String(r.source?.label || '').replace(/^(?:Email|Text) from |^Your .*|^On your .*|, [^,]*$/g, '');
    return `<li class="row"${owner(r.account)} data-kind="${kind}" data-group="${esc(group)}" data-place="${++place}" data-when="${r.asked || 0}" data-due="${r.due ? `${r.due.date}T${r.due.time || '24:00'}` : ''}" data-who="${esc(from)}"${r.project ? ` data-project="${r.project}"` : ''}${why ? ' data-aside' : ''}>
      ${tick(r, id)}<div><label for="${id}"><span class="what">${esc(r.text)}</span>${due ? ` <span class="small">${esc(due)}</span>` : ''}</label>
      ${r.said ? `<p class="said-short">“${esc(r.said)}”</p>` : ''}${[why, r.again].filter(Boolean).map(x => `<p class="why">${esc(x)}</p>`).join('')}${r.how ? `<p class="small how">${esc(r.how)}</p>` : ''}
      <p class="meta">${src(r.source)}${tag(r.account)}${r.about ? `<span>${esc(r.about)}</span>` : ''}${r.project ? inProject(r.project) : ''}</p></div>
      <button type="button" class="link-btn move"></button></li>`;
  };
  const choice = (name, label, options) => `<div class="pick" role="group" aria-label="${label}">${options.map(([v, text], i) => `<button type="button" data-${name}="${v}" aria-pressed="${!i}">${text}</button>`).join('')}</div>`;
  const inUse = [...new Set(accounts.map(a => acct(a.email)).map(a => `${a.id}|${a.name}`))].map(x => x.split('|'));
  const taskPage = `
<dialog id="task-page" aria-labelledby="task-title">
  <div class="task-top"><div class="wrap">
    <div class="bar"><h2 id="task-title">Tasks</h2><button type="button" class="check" id="task-close">Back to the briefing</button></div>
    ${choice('tab', 'Which tasks', [['open', 'To do <span class="n"></span>'], ['done', 'Done <span class="n"></span>'], ['aside', 'Set aside <span class="n"></span>']])}
    <div class="tools">
      <label><span>Search</span><input type="search" id="task-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Sort by</span><select id="task-sort"><option value="due">Due date</option><option value="new">Newest first</option><option value="old">Oldest first</option><option value="who">Person</option><option value="kind">Type</option></select></label>
      ${projects.length ? '<label id="task-project-pick" hidden><span>Project</span><select id="task-project"><option value="">All tasks</option></select></label>' : ''}
      <label><span>Type</span><select id="task-kind"><option value="">All types</option><option value="story">From the stories</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      ${inUse.length > 1 ? `<label><span>Account</span><select id="task-acct"><option value="">All accounts</option>${inUse.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('')}</select></label>` : ''}
    </div></div></div>
  <div class="wrap task-body">
    <p class="small" id="task-note"></p>
    <ul id="task-list">${actions.groups.flatMap(g => g.rows.map(r => task(r, g.name))).join('')}${actions.aside.map(r => task(r, 'When you can', r.why)).join('')}${actions.done.map(r => task(r, 'When you can')).join('')}</ul>
    <p id="task-none" hidden></p>
  </div>
</dialog>`;

  let room = 6;
  const first = [];
  for (const g of actions.groups) {
    const rows = g.rows.slice(0, room);
    room -= rows.length;
    if (rows.length) first.push({ name: g.name, rows });
  }
  // Optional, so it is one line until he asks for it (page/sync.js).
  const [repoOwner, repoName] = TICKS.repo.split('/');
  const keyForm = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Briefing ticks', description: 'Lets the daily briefing save which boxes are ticked. It can write issues and nothing else.', target_name: repoOwner, expires_in: '366', issues: 'write' })}`;
  const syncPart = `
      <div id="sync" data-repo="${esc(TICKS.repo)}" data-title="${esc(TICKS.title)}" hidden>
        <p class="small"><span id="sync-says" role="status"></span> <button type="button" class="link-btn" id="sync-open" aria-expanded="false" aria-controls="sync-setup"></button></p>
        <div id="sync-setup" hidden>
          <p>You do this once, on one device. A computer is easiest. It takes about three minutes.</p>
          <ol>
            <li><p>Press this button. GitHub opens in a new tab, mostly filled in. Sign in if it asks.</p>${ext(keyForm, 'Open GitHub', 'kit-btn')}</li>
            <li><p>Find <b>Repository access</b>. Choose <b>Only select repositories</b>, then pick <b>${esc(repoName)}</b> from the list.</p></li>
            <li><p>Scroll to the bottom and press the green <b>Generate token</b> button. If it asks again, press it again.</p></li>
            <li><p>GitHub shows one long line that starts with <b>github_pat_</b>. Copy it.</p></li>
            <li><p><label for="sync-key">Come back here and paste it:</label></p>
              <input type="password" id="sync-key" autocomplete="off" spellcheck="false" placeholder="github_pat_…"><button type="button" class="kit-btn" id="sync-save">Save</button>
              <p class="sync-wrong" id="sync-wrong" role="alert"></p></li>
          </ol>
          <p class="small">The key can only save your ticks. It cannot read your mail or change the briefing. Do not send it to anyone.</p>
        </div>
      </div>`;
  const actionList = `
    <section class="rule">
      <h2>Tasks, <span class="open-count">${actions.total}</span> open</h2>
      <p class="small">When your mail, texts or calendar show one is done, it is ticked for you, with the reason. Tick the rest yourself.</p>
      ${first.map(g => `<div class="group" data-holds=".row"><h3>${esc(g.name)}</h3><ul>${g.rows.map(r => row(r, g.name)).join('')}</ul></div>`).join('')}
      ${!actions.total ? '<p class="know-list">Nothing is waiting on you.</p>' : ''}
      <button type="button" class="open-tasks">Open the task page</button>
      ${syncPart}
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
    const trailId = `trail-${++folds}`;
    const partOf = projects.find(p => p.stories.includes(item.id));
    const head = `<div><div class="tags"><span class="turn">${yours ? 'Your turn' : TURN[item.status] || 'Watching'}</span>${tag(item.account)}<span>${esc(due)}</span>${partOf ? inProject(partOf.id) : ''}</div>
      ${yours ? `<h2>${esc(item.title)}</h2>` : `<h3 class="title">${esc(item.title)}</h3>`}</div>`;
    if (yours) {
      return `<article class="story" data-yours${owner(item.account)}${threadsOf(item)} data-tasks="${names(actions.tasksByStory.get(item.id) || [])}">${head}
      <div class="fields">${back}${dev}${read}</div>${steps}
      <div class="links">${t ? `<button type="button" class="link-btn" aria-expanded="false" data-opens="${trailId}" data-more="${esc(t.label)}" data-less="Hide the trail">${esc(t.label)}</button>` : ''}${openLinks(item)}</div>
      ${t ? `<section class="trail" id="${trailId}" aria-label="The whole trail" hidden>${t.body}</section>` : ''}</article>`;
    }
    const more = [back && 'background', read && 'assessment'].filter(Boolean).join(' and ');
    const ids = [back && `${trailId}-a`, read && `${trailId}-b`].filter(Boolean).join(' ');
    return `<article class="story"${owner(item.account)}${threadsOf(item)}>${head}
      ${back ? `<div id="${trailId}-a" hidden>${back}</div>` : ''}${dev}${read ? `<div id="${trailId}-b" hidden>${read}</div>` : ''}
      ${kit.button ? `<div class="todo">${item.action ? `<p>${esc(item.action)}</p>` : ''}${kit.button}${kit.panel}</div>` : ''}
      <div class="links">${more ? `<button type="button" class="link-btn" aria-expanded="false" data-opens="${ids}" data-more="Show ${more}" data-less="Show less">Show ${more}</button>` : ''}${openLinks(item)}</div></article>`;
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
      return `<div${owner(d.account)}${threadsOf(d)}><p>${esc(d.text)} ${label}</p>${kit.button}${kit.panel}</div>`;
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
      ${e.href ? ext(e.href, e.link, 'link') : ''}</div>`).join('')}</div>` : '<p>Nothing on your Google calendars.</p>'}
    ${d.declined.length ? `<p class="small">You said no to: ${esc(d.declined.join(', '))}.</p>` : ''}</section>`).join('');

  const missing = gaps(page, email => acct(email).name);
  const filters = [...new Map(accounts.map(a => [acct(a.email).id, acct(a.email).name]))];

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
    <div><span class="small" id="state" role="status">${meta.kind === 'update' ? 'Updated' : 'Written'} at ${esc(clockAt(Date.parse(meta.generatedAt)))}</span><button type="button" class="check open-tasks">Tasks (<span class="open-count">${actions.total}</span>)</button><button type="button" class="check" id="check">Check for updates</button></div></div>
  <div class="newer" id="newer" role="status" hidden><p>A newer briefing is ready.</p><button type="button" class="kit-btn" id="show-newer">Show it now</button></div>
  <div class="note"${missing.length ? '' : ' hidden'}><p id="late" hidden></p>${missing.map(m => `<p>${esc(m)}</p>`).join('')}</div>
  <div class="bottom-line"><p>Bottom line</p><h1>${esc(brief.bottomLine)}</h1></div>
  <div><div class="week" tabindex="0" role="group" aria-label="The week ahead. Pick a day."><div class="days">${strip}</div></div>${panels}</div>
</div></header>
<main>
  ${filters.length > 1 ? `<div class="filters" role="group" aria-label="Show one account"><button type="button" data-show="all" aria-pressed="true">All accounts</button>${filters.map(([id, name]) => `<button type="button" data-show="${id}" aria-pressed="false">${esc(name)}</button>`).join('')}</div>` : ''}
  <div class="columns">
    <div class="stories">${mine.map(i => story(i, true)).join('') || '<p class="rule empty">No story is waiting on you today.</p>'}${mine.length ? '<p class="rule empty" id="none-here" hidden>No story is waiting on you in this account.</p>' : ''}</div>
    <aside>
      <section class="rule" id="new-mail" hidden><h2>New since this was written</h2><div class="know-list" id="new-list"></div><p class="small">Not weighed in the briefing. Where a story covers it, the message is shown there too.</p></section>
      ${actionList}
      ${projectPart}
      ${proposals.length ? `<section class="rule"><h2>Maybe a plan</h2><p class="small">These messages seem to suggest a time. Nothing is added until you save it in Calendar.</p>${proposals.map(proposal).join('')}<p id="prop-none" hidden>None left to look at.</p></section>` : ''}
      ${known.length ? `<section class="rule"><h2>Good to know</h2><div class="know-list">${known.join('')}</div></section>` : ''}
    </aside>
  ${theirs.length ? `<section class="rule others" data-holds=".story"><h2>Waiting on others</h2><div class="grid">${theirs.map(i => story(i, false)).join('')}</div></section>` : ''}
  </div>
  <footer>${esc(freshness(page))} Nothing is sent or scheduled for you.<p id="link-pref" hidden></p>${sections.projects ? `<p id="project-on" data-off="${sections.projects.off ? 1 : ''}" data-off-at="${sections.projects.offAt || 0}" hidden>Claude does not suggest projects. <button type="button" class="link-btn">Let it suggest them again</button></p>` : ''}</footer>
</main>
${taskPage}${projectPages}
<script>${asset('page/sync.js')}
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
