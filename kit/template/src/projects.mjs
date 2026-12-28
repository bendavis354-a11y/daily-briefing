/**
 * Projects: work that runs across several emails, texts and dates.
 *
 * The analysis step may suggest one ("Greenhouse"). {{NAME}} answers on the page: Keep, Rename
 * or No thanks. He can also start one himself, with a name and what it is about; the next
 * run then looks for what belongs to it. Nothing is grouped without his yes, and a no is
 * final. A project is the set of threads, texts, events and actions it holds, so a new
 * message on one of its threads belongs to it without anyone saying so. He can put any task
 * in one or take it out, and his word on that outranks the rest (`parts`).
 *
 * Each has an overview: where it stands, what waits on others, key dates, and the mail
 * and texts behind it. It stays on the page for days while things move, so it is held to
 * the same rules as the stories: it cites the messages it rests on (refs.mjs), a project
 * with new mail must be looked at again, and it cannot wait on someone who has answered.
 *
 * Not everyone uses this. Without a project nothing about it is on the page.
 *
 * Kept in the encrypted memory as { off, offAt, parts, list }. A project's `state` is
 * 'suggested', 'kept', 'done' (finished, still there to look at), 'no', or 'lapsed' (never
 * answered). `parts` is task id → { project, on, thread }, with project '' for one he took out.
 */
import { gmailThreadUrl } from './home-account.mjs';
import { linkOut, sameLink } from './links.mjs';
import { fileLabel } from './stories.mjs';
import { localDate, parseDue, spokenWhen } from './when.mjs';

const DAY = 86400000;
/** An unanswered suggestion goes away by itself, and may be made again much later. */
const ANSWER_DAYS = 14, LAPSED_DAYS = 90, PART_DAYS = 180, FINISHED_DAYS = 365;
const MOST_IDEAS = 2, MOST_NAME = 40, MOST_ABOUT = 200, MOST_TEXTS = 40, MOST_LINKS = 8;

const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; };
const plain = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const own = id => String(id || '').split(':').at(-1);
const namesOf = t => [t.key || t.thread, ...(t.aliases || [])].filter(Boolean);
const share = (a, b) => a.some(x => b.includes(x));
const byDate = (a, b) => `${a.date}T${a.time || '24'}`.localeCompare(`${b.date}T${b.time || '24'}`);
const isMessage = r => ['email', 'text'].includes(r.kind) && !r.aside;

export const isLive = p => p.state === 'kept' || p.state === 'suggested';
/** One he started himself that no run has looked into yet. */
export const isNew = p => p.state === 'kept' && Boolean(p.byHand) && !p.searched;
const empty = () => ({ stories: [], threads: [], texts: [], events: [], tasks: [], waiting: [], dates: [], links: [] });

/**
 * The projects at the start of a run: his choices taken in, and what is over left out.
 * @param saved   as the last run left them
 * @param choices id → { state, name, about, on }, from his page (ticks.mjs); "*" is all suggestions
 * @param parts   task id → { project, on }: what he put in a project, or took out
 * @param threadOf the mail thread a task is about, or ''
 */
export function startProjects(saved, choices = new Map(), now = new Date(), { parts = new Map(), threadOf = () => '' } = {}) {
  const { off = false, offAt = 0, list = [], parts: known = {} } = saved || {};
  const all = choices.get('*');
  const out = all?.on > offAt ? { off: all.state === 'no', offAt: all.on } : { off, offAt };
  const today = localDate(now.getTime());
  out.list = list.map(old => {
    const p = { ...empty(), ...structuredClone(old) }, c = choices.get(p.id);
    if (c?.on > p.at && ['kept', 'no', 'suggested', 'done'].includes(c.state)) {
      Object.assign(p, { state: c.state, at: c.on });
      if (c.name) p.name = clip(c.name, MOST_NAME);
    }
    // Its moment stays, so a "Keep" that reaches us late still counts.
    if (p.state === 'suggested' && (out.off || now - p.suggestedAt > ANSWER_DAYS * DAY)) p.state = 'lapsed';
    p.dates = p.dates.filter(d => d.date >= today);
    return p;
  }).filter(p => (p.state !== 'lapsed' || now - p.suggestedAt < LAPSED_DAYS * DAY) && (p.state !== 'done' || now - p.at < FINISHED_DAYS * DAY));
  for (const [id, c] of choices) {
    const name = clip(c.name, MOST_NAME);
    if (!/^mine-[a-z0-9]+$/.test(id) || !name || !['kept', 'done'].includes(c.state) || (list || []).some(p => p.id === id) || now - c.on > FINISHED_DAYS * DAY) continue;
    out.list.push({ ...empty(), id, name, about: clip(c.about, MOST_ABOUT), byHand: true, state: c.state, at: c.on, suggestedAt: c.on, stands: '', sources: [], writtenAt: 0, searched: 0 });
  }
  out.parts = { ...known };
  for (const [id, x] of parts) if (!(known[id]?.on > x.on)) out.parts[id] = { project: x.project || '', on: x.on, thread: threadOf(id) || known[id]?.thread || '' };
  for (const [id, x] of Object.entries(out.parts)) if (now - x.on > PART_DAYS * DAY || (x.project && !out.list.some(p => p.id === x.project))) delete out.parts[id];
  return out;
}

/** What was written on its mail threads since the overview last took them in, oldest first. */
export const newsOf = (p, refs) => Object.values(refs).filter(r => r.kind === 'email' && !r.aside && p.threads.some(t => namesOf(t).includes(r.thread) && r.at > t.read)).sort((a, b) => a.at - b.at);

/**
 * The newest message from someone the overview waits on, on the thread it cites. Whether it
 * is the answer or a thank-you is for the analysis step to say.
 */
const wroteSince = (w, { refs = {}, threads = {} }) => {
  const words = plain(w.who).split(' ').filter(x => x.length > 2 && x !== 'the');
  return Object.values(refs).filter(r => isMessage(r) && !r.fromMe && r.at > w.from.at && w.from.threads.includes(r.thread) &&
    (threads[r.thread]?.people <= 2 || plain(r.who).split(' ').some(x => words.includes(x)))).sort((a, b) => b.at - a.at)[0];
};

export const label = (s, now) => (s.kind === 'file' ? fileLabel({ title: s.title, fromMe: s.mine, who: s.who, at: s.at }, now) : s.kind === 'event' ? `On your calendar, ${spokenWhen(s.at, now, { allDay: s.allDay })}`
  : `${s.mine ? `Your ${s.kind}` : `${s.kind === 'email' ? 'Email' : 'Text'} from ${s.who}`}, ${spokenWhen(s.at, now)}`);

/** For the analysis step: each project as it stands, what is new in it, and what he does not want. */
export function projectLines({ off, list, parts = {} }, evidence, { now = new Date(), full = true, wordsOf = () => '' } = {}) {
  const { refs } = evidence;
  const live = list.filter(isLive), over = list.filter(p => p.state === 'done'), no = list.filter(p => !isLive(p) && p.state !== 'done'), ideas = live.filter(p => p.state === 'suggested');
  if (!live.length && !full) return [];
  const at = now.getTime(), out = ['## Projects', ''];
  if (live.length) out.push('{{NAME}} decides what is a project and what it is called. See "Projects" in the instructions. One marked NEW must be in "projects": rewrite what is no longer true, or give only its id if all of it still is.', '');
  for (const p of live) {
    out.push(`### ${p.id} — ${p.name} (${p.byHand ? 'STARTED by {{NAME}}' : p.state === 'kept' ? 'KEPT by {{NAME}}' : `suggested ${spokenWhen(p.suggestedAt, at, { allDay: true })}, he has not answered`})`);
    if (p.about) out.push(`he says it is about: ${p.about}`);
    if (isNew(p)) out.push('LOOK FOR IT NOW: he has just started this one, so it must be in "projects". Go through the mail, texts, calendar and open items for what belongs to it, and give "parts", "stands" and "sources". If there is nothing yet, give only its "id".' + (full ? '' : ' This file shows only what is new, so read /tmp/threads.md for this, and only for this: it has all threads, texts and events, under the same short names.'));
    else out.push(p.stands ? `stands: ${p.stands}` : `no overview yet, because nothing was found for it ${spokenWhen(p.searched, at, { allDay: true })}. If something belongs to it now, give "parts", "stands" and "sources".`);
    for (const w of p.waiting) out.push(`waiting on ${w.who}: ${w.what} (${label(w.from, at)})${wroteSince(w, evidence) ? ' — BUT THEY HAVE WRITTEN SINCE' : ''}`);
    for (const d of p.dates) out.push(`date: ${d.date}${d.time ? ` ${d.time}` : ''} ${d.what}`);
    const holds = [p.stories.length && `stories ${p.stories.join(', ')}`, p.threads.length && `mail ${p.threads.map(t => `"${clip(t.subject, 60)}"`).join(', ')}`, p.texts.length && `texts with ${[...new Set(p.texts.map(t => t.chat))].join(', ')}`, p.events.length && `events ${p.events.map(e => `"${e.title}"`).join(', ')}`, p.tasks.length && `actions ${p.tasks.map(own).join(', ')}`].filter(Boolean);
    if (holds.length) out.push(`holds: ${holds.join('; ')}`);
    const links = (p.links || []).filter(l => !l.gone);
    if (links.length) out.push(`files and pages: ${links.map(l => clip(linkOut(l).label, 70)).join('; ')}`);
    const his = Object.entries(parts).filter(([, x]) => x.project === p.id).map(([id, x]) => ({ words: wordsOf(id), fresh: x.on > (p.writtenAt || 0) })).filter(x => x.words);
    if (his.length) out.push(`{{NAME}} put in it himself: ${his.map(x => `"${clip(x.words, 80)}"${x.fresh ? ' (since the overview was written)' : ''}`).join(', ')}`);
    for (const r of newsOf(p, refs)) out.push(`NEW: [${r.ref}] ${r.fromMe ? '{{NAME_CAPS}}' : r.who}, ${spokenWhen(r.at, at)}, "${clip(r.subject, 80)}"`);
    out.push('');
  }
  if (no.length) out.push(`Not projects, so never suggest them again under any name: ${no.map(p => p.name).join('; ')}.`);
  if (over.length) out.push(`Finished, so leave them as they are and do not suggest them again: ${over.map(p => p.name).join('; ')}.`);
  if (full) out.push(off ? '{{NAME}} does not want projects suggested.' : ideas.length >= MOST_IDEAS ? 'He has suggestions to answer. Make no new one.' : 'You may suggest one project today, if there is a good one.');
  out.push('');
  return out;
}

/** What a project's actions, mail and texts have in common with a row of the task list. */
export const holdsRow = (p, r) => {
  const names = [r.thread, ...(r.aliases || [])].filter(Boolean);
  return (r.story && p.stories.includes(r.story)) || [r.id, ...(r.tasks || [])].some(id => p.tasks.includes(id)) || p.threads.some(t => share(namesOf(t), names)) ||
    p.texts.some(t => names.includes(t.thread) && t.at === r.asked) || p.events.some(e => e.key === r.event || `invite:${e.key}` === r.id);
};

// A relative day is wrong by tomorrow, and an overview stays for weeks. So is a weekday
// without its date, unless it is every one of them.
const RELATIVE = /\b(?:today|tonight|tomorrow|yesterday|(?:this|next|last) (?:morning|afternoon|evening|week|month))\b/i;
// "Saturday Market" is a name, so a capital after the day lets it pass.
const WEEKDAY = /(?<!\b(?:[Ee]very|[Ee]ach) )\b(?:[Mm]on|[Tt]ues|[Ww]ednes|[Tt]hurs|[Ff]ri|[Ss]atur|[Ss]un)day\b(?!,? (?:the )?\d)(?!,? (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d)(?! \p{Lu}\p{L})/u;

/**
 * Take in what the analysis step wrote under "projects", check it, and bring every live
 * project up to date with this run's mail.
 *
 * @param brief    after resolveStories(), so its stories know their threads
 * @param projects from startProjects()
 * @param evidence refs.json
 * @param links    thread-links.json, newest first
 * @returns {{ projects: object, errors: string[], warnings: string[] }}
 */
export function resolveProjects(brief, projects, evidence, links = [], { update = false } = {}) {
  const errors = [], warnings = [];
  const { refs = {}, threads = {} } = evidence;
  const now = Date.parse(evidence.now) || Date.now(), today = localDate(now);
  const list = projects.list.map(p => structuredClone(p));
  const threadKey = new Map();
  for (const [key, t] of Object.entries(threads)) for (const k of [key, ...(t.aliases || [])]) if (!threadKey.has(k)) threadKey.set(k, key);
  const linkOf = names => links.find(l => names.some(k => l.names.includes(k)))?.links;
  const cite = (ref, at, kinds = ['email', 'text', 'event', 'file']) => {
    const r = refs[ref];
    if (r && kinds.includes(r.kind)) return r;
    errors.push(r ? `${at}: "${ref}" is a ${r.kind}, but this needs ${kinds.join(' or ')}` : `${at}: "${ref}" is not one of the names in the file you read`);
    return null;
  };
  const hrefOf = r => { const l = r.kind === 'email' && linkOf([r.thread, ...(threads[r.thread]?.aliases || [])]); return l ? gmailThreadUrl(l.viewThreadAccount, l.viewThreadId) : r.link || ''; };
  // What is kept of a message, so that "today" can be worked out afresh each day.
  const source = r => ({ kind: r.kind, who: r.fromMe ? 'You' : r.kind === 'event' ? r.title : r.who, ...(r.kind === 'file' ? { title: r.title } : {}), mine: Boolean(r.fromMe), at: r.at, allDay: Boolean(r.allDay), href: hrefOf(r), ...(r.key ? { key: r.key, calendar: r.calendar || '' } : {}), threads: r.thread ? [r.thread, ...(threads[r.thread]?.aliases || [])] : [] });
  const written = (value, at, most) => {
    const said = String(value || '').trim();
    if (!said) errors.push(`${at}: missing`);
    if (said.length > most) errors.push(`${at} is ${said.length} characters (cap ${most}): tighten`);
    const passing = !at.endsWith('.name') && (said.match(RELATIVE) || said.match(WEEKDAY));
    if (passing) errors.push(`${at}: "${passing[0]}" will be wrong in a few days, and this stays on the page. Write the date`);
    return said;
  };

  const addThread = (p, key) => {
    const names = [key, ...(threads[key]?.aliases || [])];
    let t = p.threads.find(x => share(namesOf(x), names));
    if (!t) p.threads.push(t = { key, aliases: [], subject: '', who: '', account: '', href: '', last: 0, count: 0, read: 0 });
    t.aliases = [...new Set([...t.aliases, ...names])].filter(k => k !== t.key);
    return t;
  };
  const addText = (p, x) => { if (!p.texts.some(t => t.thread === x.thread && t.at === x.at)) p.texts.push(x); };
  const textOf = r => ({ thread: r.thread, chat: threads[r.thread]?.subject || r.who, who: r.fromMe ? 'You' : r.who, at: r.at, text: clip(r.text, 140) });
  const eventOf = r => ({ key: r.key, title: r.title, at: r.at, allDay: r.allDay, href: r.link || '', calendar: r.calendar || '' });
  const addEvent = (p, r) => { if (!p.events.some(e => e.key === r.key)) p.events.push(eventOf(r)); };
  const addTask = (p, id) => { if (!p.tasks.includes(id)) p.tasks.push(id); };
  /** The files and pages it is worked on in. What was named for it stays; what was only found gives way to newer. */
  const addLinks = (p, found, chosen = false) => {
    for (const l of found) {
      const at = p.links.findIndex(x => sameLink(x.url) === sameLink(l.url)), had = p.links[at];
      if (had?.gone && !chosen) continue;
      const is = { url: l.url, title: l.title || had?.title || '', app: l.app || '', kind: l.opens || l.kind, account: l.account || '', at: l.at || had?.at || now, ...(chosen || had?.chosen ? { chosen: true } : {}) };
      if (had) p.links[at] = is; else p.links.push(is);
    }
    const most = list => list.sort((a, b) => Boolean(b.chosen) - Boolean(a.chosen) || b.at - a.at).slice(0, MOST_LINKS);
    p.links = [...most(p.links.filter(l => !l.gone)), ...p.links.filter(l => l.gone).slice(-30)];
  };
  /** One name out of "parts": a message, an event, an open item, a story, an action or a thread. */
  const addPart = (p, name, at) => {
    const r = refs[name];
    if (r?.kind === 'email') return addThread(p, r.thread);
    if (r?.kind === 'text') return addText(p, textOf(r));
    if (r?.kind === 'event') return addEvent(p, r);
    if (r?.kind === 'file') return r.link ? addLinks(p, [{ url: r.link, title: r.title, kind: 'file', at: r.at }], true) : null;
    if (r?.kind === 'task') { addTask(p, r.task); return threadKey.has(r.thread) && threads[threadKey.get(r.thread)].kind === 'email' ? addThread(p, threadKey.get(r.thread)) : null; }
    if ((brief.items || []).some(i => i.id === name) || p.stories.includes(name)) return p.stories.includes(name) || p.stories.push(name);
    const step = (brief.extraSteps || []).find(s => own(s.id) === name);
    if (step) return addTask(p, step.id);
    if (threads[threadKey.get(name)]?.kind === 'email') return addThread(p, threadKey.get(name));
    errors.push(`${at}: "${name}" is not a name in the file you read, the id of a story in "items", or the id of one of "otherActions"`);
  };
  const removePart = (p, name) => {
    const link = { link: refs[name]?.url, file: refs[name]?.link }[refs[name]?.kind];
    if (link) {
      p.links = [...p.links.filter(l => sameLink(l.url) !== sameLink(link)), { url: link, gone: true }];
      return;
    }
    const r = refs[name], gone = { stories: x => x === name, threads: t => namesOf(t).includes(r?.kind === 'email' ? r.thread : name), texts: t => r?.kind === 'text' && t.thread === r.thread && t.at === r.at, events: e => r?.key === e.key, tasks: x => own(x) === name || x === r?.task };
    for (const [k, is] of Object.entries(gone)) p[k] = p[k].filter(x => !is(x));
    if (brief.items?.some(i => i.id === name)) for (const t of brief.items.find(i => i.id === name).story?.threads || []) p.threads = p.threads.filter(x => !share(namesOf(x), namesOf(t)));
  };
  /** Everything on the threads of its stories belongs to it, and the texts and events they cite. */
  const follow = p => {
    for (const { id, story } of brief.items || []) {
      if (!story || !p.stories.includes(id)) continue;
      for (const t of story.threads || []) addThread(p, threadKey.get(t.key) || t.key);
      for (const t of story.texts || []) addText(p, t);
      for (const key of story.events || []) { const r = Object.values(refs).find(x => x.key === key); if (r) addEvent(p, r); }
    }
    p.texts = p.texts.sort((a, b) => b.at - a.at).slice(0, MOST_TEXTS);
    p.events = p.events.filter(e => e.at > now - DAY);
  };
  // An event that is no longer where it was has moved, or is off. Said only of a calendar that was read.
  const calendars = new Set(evidence.calendars || []), events = Object.values(refs).filter(r => r.kind === 'event');
  const movedTo = e => {
    if (e.at < now || e.at > now + 28 * DAY || !calendars.has(e.calendar) || events.some(r => r.key === e.key)) return e;
    return events.filter(r => r.title === (e.title || e.who) && r.at > now).sort((a, b) => Math.abs(a.at - e.at) - Math.abs(b.at - e.at))[0] || null;
  };
  const checkCalendar = p => {
    p.events = p.events.map(e => { const r = movedTo(e); return r && r !== e ? eventOf(r) : r; }).filter((e, i, l) => e && l.findIndex(x => x.key === e.key) === i);
    p.dates = p.dates.map(d => {
      const r = d.from.kind === 'event' ? movedTo(d.from) : d.from;
      if (r === d.from) return d;
      warnings.push(`the project "${p.id}": "${d.what}" ${r ? `moved to ${spokenWhen(r.at, now, { allDay: r.allDay })} in his calendar, so its date is changed` : 'is no longer in his calendar, so it is left out'}`);
      return r && { ...d, ...parseDue(r.allDay ? localDate(r.at) : new Date(r.at).toISOString()), from: source(r) };
    }).filter(Boolean).sort(byDate);
  };
  /** The things a project is about, one name each. A chat covers many matters, so only its cited texts count. */
  const keysOf = p => [...p.threads.map(t => namesOf(t)), ...p.texts.map(t => [`${t.thread}@${t.at}`]), ...p.events.map(e => [e.key]), ...p.tasks.map(t => [t])];
  const common = (a, b) => { const mine = keysOf(a), theirs = keysOf(b).flat(); return mine.length ? mine.filter(n => share(n, theirs)).length / mine.length : 0; };

  const ideas = () => list.filter(p => p.state === 'suggested').length;
  /** Why a new project is not taken, or ''. Not an error: nothing is wrong with the rest of the brief. */
  const unwanted = p => {
    if (update) return 'only a full briefing suggests projects';
    if (projects.off) return '{{NAME}} does not want projects suggested';
    if (list.some(x => plain(x.name) === plain(p.name))) return 'there is, or was, one by that name';
    const other = list.find(x => common(p, x) >= 0.5);
    if (other) return isLive(other) ? `most of it is in "${other.id}": add the rest there as "parts"` : other.state === 'done' ? `it is much the same as "${other.name}", which is finished` : `it is much the same as "${other.name}", which he does not want`;
    if (ideas() >= MOST_IDEAS) return 'he has suggestions to answer first';
    const matters = new Set([...p.threads.map(t => t.key), ...p.texts.map(t => t.thread), ...p.events.map(e => e.key), ...p.tasks]);
    return matters.size < 2 ? 'it holds a single thread, which a story covers already' : '';
  };

  const told = new Set();
  (brief.projects || []).forEach((given, i) => {
    const at = `projects[${i}]`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(given.id || '')) { errors.push(`${at}: needs an "id" in small letters and dashes, like "greenhouse"`); return; }
    const known = list.find(p => p.id === given.id);
    if (known && !isLive(known)) { warnings.push(`${at}: "${given.id}" is left out, because ${known.state === 'done' ? 'it is finished' : '{{NAME}} does not want it as a project'}`); return; }
    const p = known || { ...empty(), id: given.id, state: 'suggested', at: now, suggestedAt: now };
    told.add(p.id);
    const before = errors.length;
    if (!known) { p.name = written(given.name, `${at}.name`, MOST_NAME); p.why = written(given.why, `${at}.why`, 200); }
    else if (given.name && given.name !== p.name) warnings.push(`${at}: the name stays "${p.name}". Only {{NAME}} changes it`);
    for (const x of given.remove || []) removePart(p, x);
    for (const x of given.parts || []) addPart(p, x, `${at}.parts`);
    addLinks(p, (given.links || []).map(x => cite(x, `${at}.links`, ['link'])).filter(Boolean), true);
    if (!known || given.stands !== undefined) {
      p.stands = written(given.stands, `${at}.stands`, 320);
      p.sources = (given.sources || []).map(r => cite(r, `${at}.sources`)).filter(Boolean).map(source);
      if (!p.sources.length) errors.push(`${at}: "stands" needs "sources", the messages it rests on`);
      p.writtenAt = now;
    }
    if (known) p.searched = now;
    if (given.waiting) {
      p.waiting = given.waiting.map((w, n) => {
        const where = `${at}.waiting[${n}]`, from = cite(w.from, `${where}.from`, ['email', 'text']);
        const what = written(w.what, `${where}.what`, 120);
        if (!w.who || {{NAMES_JSON}}.includes(String(w.who).toLowerCase().split(/[\s,]/)[0])) errors.push(`${where}: "who" is the other person. What waits on {{NAME}} is a step or one of "otherActions"`);
        return from && w.who && what ? { who: String(w.who), what, from: source(from), ...(w.checkedReply ? { checked: now } : {}) } : null;
      }).filter(Boolean);
    }
    if (given.dates) {
      p.dates = given.dates.map((d, n) => {
        const where = `${at}.dates[${n}]`, from = cite(d.from, `${where}.from`), when = parseDue(d.date), what = written(d.what, `${where}.what`, 90);
        if (!when) errors.push(`${where}: "${d.date}" is not a date. Write 2027-03-16 or 2027-03-16T12:00 (New York time)`);
        else if (when.date < today) { warnings.push(`${where}: ${d.date} is past, so it is left out`); return null; }
        return from && when && what ? { ...when, what, from: source(from) } : null;
      }).filter(Boolean).sort(byDate);
    }
    if (known) return;
    follow(p);
    const why = errors.length > before ? '' : unwanted(p);
    if (why) warnings.push(`${at}: "${p.name}" is not suggested: ${why}`);
    else list.push(p);
  });

  for (const p of list.filter(isLive)) {
    follow(p);
    if (isNew(p)) errors.push(`{{NAME}} has just started the project "${p.id}" (${p.name}). Look for the mail, texts, events and open items that belong to it and add it to "projects" with "parts", "stands" and "sources", or with only its "id" if there is nothing yet`);
    // What he put in himself brings its mail along.
    for (const x of Object.values(projects.parts || {})) if (x.project === p.id && threads[threadKey.get(x.thread)]?.kind === 'email') addThread(p, threadKey.get(x.thread));
    checkCalendar(p);
    const news = told.has(p.id) ? [] : newsOf(p, refs).filter(r => !r.fromMe && p.threads.some(t => t.read && namesOf(t).includes(r.thread)));
    if (news.length) errors.push(`the project "${p.id}" has new mail (${news.slice(-3).map(r => `[${r.ref}] ${r.who}, ${spokenWhen(r.at, now)}`).join('; ')}). Add it to "projects" with what is no longer true in it, or with only its "id" if all of it still is`);
    for (const w of p.waiting) {
      const wrote = wroteSince(w, evidence);
      if (wrote && !(w.checked >= wrote.at)) errors.push(`the project "${p.id}" waits on ${w.who} for "${w.what}", but ${wrote.who} wrote ${spokenWhen(wrote.at, now)}: "${clip(wrote.text, 200)}". Give its "waiting" again without this, or with "checkedReply": true on it if that did not settle it`);
    }
    for (const t of p.threads) {
      const names = namesOf(t), mail = Object.values(refs).filter(r => r.kind === 'email' && !r.aside && names.includes(r.thread)).sort((a, b) => a.at - b.at);
      if (!mail.length) continue;
      const others = [...new Set(mail.filter(r => !r.fromMe).map(r => r.who))], link = linkOf(names);
      Object.assign(t, { subject: clip((threads[mail[0].thread]?.subject || t.subject).replace(/^((re|fwd?|fw)\s*:\s*)+/i, ''), 110), who: (others.length ? others : mail.flatMap(r => r.to || [])).slice(0, 3).join(', '), last: mail.at(-1).at, count: Math.max(t.count, mail.length) });
      addLinks(p, (link?.best || []).map(l => ({ ...l, at: t.last })));
      if (link) Object.assign(t, { account: link.viewThreadAccount || t.account, href: gmailThreadUrl(link.viewThreadAccount, link.viewThreadId) || t.href });
      // Read up to here, unless it only has something new of his own that was not taken in.
      if (told.has(p.id) || !t.read) t.read = t.last;
    }
  }
  return { projects: { ...projects, list }, errors, warnings };
}

/**
 * The live projects as the page shows them. `actions` is what buildActions() made; each of
 * its rows gets the `project` it belongs to, one that he kept before one he has not answered.
 */
export function buildProjects({ list = [], parts = {} } = {}, actions, generatedAt) {
  const now = Date.parse(generatedAt) || Date.now(), today = localDate(now), RANK = ['kept', 'suggested', 'done'];
  const live = list.filter(p => RANK.includes(p.state)).map(p => ({ ...empty(), ...p })).sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state) || Math.max(0, ...b.threads.map(t => t.last)) - Math.max(0, ...a.threads.map(t => t.last)));
  const open = actions.groups.flatMap(g => g.rows);
  for (const r of [...open, ...actions.aside, ...actions.done]) {
    // His own word first. A chat covers many matters, so there it is only about what was asked by then.
    const x = [r.id, ...(r.tasks || [])].map(id => parts[id]).find(x => x && !(String(r.thread).startsWith('imsg:') && r.asked > x.on));
    r.project = (x ? live.find(p => p.id === x.project) : live.find(p => holdsRow(p, r)))?.id || '';
  }
  const src = s => ({ kind: s.kind, label: label(s, now), href: s.href });
  return live.map(p => {
    const of = rows => rows.filter(r => r.project === p.id);
    const told = new Set(p.dates.map(d => d.from.key).filter(Boolean));
    const dates = [...p.dates.map(d => ({ ...d, source: src(d.from) })),
      ...p.events.filter(e => e.at > now && !told.has(e.key)).map(e => ({ ...parseDue(e.allDay ? localDate(e.at) : new Date(e.at).toISOString()), what: e.title, source: { ...src({ ...e, kind: 'event' }), label: 'On your calendar' } }))]
      .filter(d => d.date >= today).sort(byDate);
    return {
      id: p.id, name: p.name, state: p.state, at: p.at, why: p.why || '', about: p.about || '', byHand: Boolean(p.byHand), searched: p.searched || 0, stands: p.stands || '', written: p.writtenAt ? spokenWhen(p.writtenAt, now) : '', writtenAt: p.writtenAt || 0, sources: (p.sources || []).map(src),
      open: of(open), aside: of(actions.aside), done: of(actions.done), dates, stories: p.stories,
      links: p.links.filter(l => !l.gone).map(linkOut),
      waiting: p.waiting.map(w => ({ who: w.who, what: w.what, source: src(w.from) })),
      threads: [...p.threads].filter(t => t.count).sort((a, b) => b.last - a.last).map(t => ({ ...t, when: spokenWhen(t.last, now) })),
      texts: [...p.texts].sort((a, b) => b.at - a.at).map(t => ({ ...t, when: spokenWhen(t.at, now) }))
    };
  });
}
