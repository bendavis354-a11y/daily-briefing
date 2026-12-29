/**
 * Turn what the analysis step wrote into stories the page can show.
 *
 * The brief cites its evidence by short name (e12, t3, c2, k4, f2; see refs.mjs).
 * Here each name becomes "Email from Lena Ortiz, Friday 2:10 PM" with a link,
 * taken from the message itself. A link (l7) is a button to what somebody sent
 * him, never an address the brief wrote. A name that does not exist, a quote nobody
 * wrote, a view pinned on the wrong person or a question he has already answered
 * is an error, reported so the analysis step can correct it and run again.
 *
 * Everything here is optional: a brief without these fields still merges, and
 * the page shows what it has.
 */
import { gmailThreadUrl } from './home-account.mjs';
import { linkOut, sameLink } from './links.mjs';
import { wordsAround } from './words.mjs';
import { clockAt, parseDue, spokenWhen, localDate, longDay, monthDay } from './when.mjs';
import { checkWatch, resolveProof } from './proof.mjs';

const FIELDS = ['background', 'development', 'assessment'];
const KIND_WORD = { email: 'Email', text: 'Text' };
/** "Google Drive: “Budget 2027”, changed by Joan, Monday 3 PM" */
export const fileLabel = (r, now) => `${r.place || 'Google Drive'}: “${clip(r.title, 60)}”, changed${r.fromMe ? ' by you' : r.who === 'someone' ? '' : ` by ${r.who}`}, ${spokenWhen(r.at, now)}`;
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; };
const plain = s => String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/** True if the words are in the message. "…" may stand for words left out. */
export function quoted(quote, message) {
  const text = plain(message);
  const parts = plain(quote).split(/\s*(?:…|\.\.\.)\s*/).map(p => p.replace(/^["']|["'.,;:?!]+$/g, '')).filter(Boolean);
  let from = 0;
  return parts.length > 0 && parts.every(p => {
    const at = text.indexOf(p, from);
    from = at + p.length;
    return at >= 0;
  });
}

/**
 * @param brief    the parsed brief; its items gain a `story`, and the brief gains
 *                 `extraSteps`, `asideTasks` and `dayNotes`
 * @param evidence refs.json: { now, refs, threads }
 * @param links    thread-links.json, newest first
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function resolveStories(brief, evidence, links = []) {
  const errors = [], warnings = [];
  const refs = evidence.refs || {};
  const threads = evidence.threads || {};
  const now = Date.parse(evidence.now) || Date.now();

  const threadKey = new Map();
  for (const [key, t] of Object.entries(threads)) for (const k of [key, ...(t.aliases || [])]) if (!threadKey.has(k)) threadKey.set(k, key);
  const linkOf = key => links.find(l => [key, ...(threads[key]?.aliases || [])].some(k => l.names.includes(k)))?.links;

  /** The cited piece of evidence, or null with an error on record. */
  const cite = (ref, at, kinds = ['email', 'text', 'event', 'file']) => {
    const r = refs[ref];
    if (!r) errors.push(`${at}: "${ref}" is not one of the names in /tmp/threads.md`);
    else if (!kinds.includes(r.kind)) errors.push(`${at}: "${ref}" is a ${r.kind}, but this needs ${kinds.join(' or ')}`);
    else return r;
    return null;
  };

  const source = r => {
    if (r.kind === 'event') return { kind: 'event', label: `On your calendar, ${spokenWhen(r.at, now, { allDay: r.allDay })}`, href: r.link || '' };
    if (r.kind === 'file') return { kind: 'file', label: fileLabel(r, now), href: r.link || '' };
    const link = r.kind === 'email' ? linkOf(r.thread) : null;
    return {
      kind: r.kind,
      label: `${r.fromMe ? `Your ${r.kind}` : `${KIND_WORD[r.kind]} from ${r.who}`}, ${spokenWhen(r.at, now)}`,
      href: link ? gmailThreadUrl(link.viewThreadAccount, link.viewThreadId) : ''
    };
  };
  /**
   * What to open for the work. The analysis step names the links; without that it is the
   * newest file or software page of the same messages, and [] means the email itself will do.
   */
  const buttons = (given, at, most, other = []) => {
    if (given === undefined) return other.slice(0, most).map(linkOut);
    const found = [].concat(given || []).map(ref => cite(ref, at, ['link'])).filter(Boolean);
    if (found.length > most) warnings.push(`${at}: ${found.length} links, only the first ${most === 1 ? 'is' : `${most} are`} shown`);
    return found.slice(0, most).map(r => linkOut({ ...r, kind: r.opens }));
  };
  const linksOf = r => (r?.links || []).map(ref => ({ ...refs[ref], kind: refs[ref].opens })).filter(l => ['file', 'app'].includes(l.kind));
  /** A reply he could send. It is only ever shown to him, and only while nothing was sent. */
  const suggestion = (given, at) => {
    if (!given) return null;
    const to = cite(given.to, `${at}.to`, ['email', 'text']), text = String(given.text || '').trim();
    if (!text) errors.push(`${at}: missing "text"`);
    if (text.length > 900) errors.push(`${at}.text is ${text.length} characters (cap 900): tighten`);
    if (!to || !text) return null;
    if (to.fromMe) errors.push(`${at}.to: ${given.to} was written by {{NAME}}. Name the message he would answer`);
    const wrote = !given.checkedReply && answeredAfter(to);
    if (wrote) errors.push(`${at}: {{NAME}} has answered ${spokenWhen(wrote.at, now)}: "${clip(wrote.text, 200)}". Remove it, or set "checkedReply": true if that did not settle it`);
    const label = source(to);
    return { text, who: to.who, kind: to.kind, label: label.label, href: to.phone ? `sms:${to.phone}` : label.href, at: to.at };
  };
  /** What {{NAME}} wrote on the same thread after this message, if anything. */
  const answeredAfter = r => Object.values(refs).filter(x => x.thread && x.thread === r.thread && x.fromMe && !x.aside && x.at > r.at).sort((a, b) => b.at - a.at)[0];
  const due = (value, at) => {
    if (!value) return null;
    const d = parseDue(value);
    if (!d) errors.push(`${at}: "${value}" is not a date. Write 2027-03-16 or 2027-03-16T12:00 ({{CITY}} time)`);
    return d;
  };

  // Mail, texts and calendar as the brief saw them, to catch a step that is
  // already done. Texts carry their chat's name, so both match alike.
  const seen = {
    messages: Object.values(refs).filter(r => ['email', 'text'].includes(r.kind)).sort((a, b) => a.at - b.at).map(r => ({
      channel: r.kind, names: [r.thread, ...(threads[r.thread]?.aliases || [])], at: r.at, fromMe: r.fromMe, aside: r.aside,
      from: r.kind === 'email' ? `${r.who} <${r.from}>` : r.who, others: (r.to || []).join(', '), subject: r.subject || '', text: r.text
    })),
    events: evidence.upcoming || [], calendars: new Set(), now
  };

  const step = (s, at, prefix, fallback, kit) => {
    if (!s.id || !s.text) { errors.push(`${at}: needs "id" (short and stable) and "text"`); return null; }
    if (s.text.length > 90) warnings.push(`${at}.text is ${s.text.length} characters (cap ~90): tighten`);
    if (!s.from && !s.task) errors.push(`${at}: needs "from" (the message or event that asks for it) or "task" (an open action item, k1, k2, …)`);
    const task = s.task ? cite(s.task, `${at}.task`, ['task']) : null;
    const from = s.from ? cite(s.from, `${at}.from`)
      : task && Object.values(refs).filter(r => r.thread && r.thread === (threadKey.get(task.thread) || task.thread) && ['email', 'text'].includes(r.kind) && !r.fromMe).sort((a, b) => b.at - a.at)[0];
    const byReply = s.byReply ?? Boolean(task);
    if (from && byReply && !s.checkedReply && from.kind !== 'event') {
      const wrote = answeredAfter(from);
      if (wrote) errors.push(`${at}: "${s.text}" waits for a reply, but {{NAME}} wrote ${spokenWhen(wrote.at, now)}: "${clip(wrote.text, 200)}". Remove it, or set "checkedReply": true if this is still open`);
    }
    // He has dealt with that thread since, perhaps by phone, whatever it shows.
    const settled = from && evidence.settled?.[from.thread];
    if (settled?.upTo >= from?.at && !s.checkedReply) errors.push(`${at}: "${s.text}" rests on a message ${settled.byHand ? '{{NAME}} ticked as done' : `that is dealt with (${settled.how}),`} ${spokenWhen(settled.at, now)}. Remove it, or set "checkedReply": true if it is another matter that is still open`);
    const thread = from?.thread || (task && threadKey.get(task.thread)) || '';
    // What he did before the message that asked cannot be the answer to it. An
    // event has no such moment, and "checkedReply" says the past was looked at.
    const since = s.checkedReply || !from || from.kind === 'event' ? now : from.at;
    const { proof, problems } = resolveProof(s.doneWhen, { refs, events: evidence.upcoming, kit, mine: evidence.mine });
    errors.push(...problems.map(p => `${at}.doneWhen: ${p}`));
    const done = checkWatch([{ id: s.id, since, briefedAt: now, proof }], seen).find(x => x.sure);
    if (done) errors.push(`${at}: "${s.text}" is already done: ${done.how}, ${spokenWhen(done.at, now)}. Remove it, or set "checkedReply": true if it is still open`);
    return {
      id: `step:${prefix}:${s.id}`, text: s.text, due: due(s.dueAt, `${at}.dueAt`) || fallback || null,
      source: from ? source(from) : null, tasks: task ? [task.task] : [], byReply, since, proof,
      thread, aliases: threads[thread]?.aliases || [], asked: from?.at || task?.at || 0, event: from?.kind === 'event' ? from.key : '',
      account: s.account || linkOf(thread)?.viewThreadAccount || '',
      ...(from?.kind === 'event' ? { happens: { title: from.title, when: `${longDay(localDate(from.at))}${from.allDay ? '' : `, ${clockAt(from.at).replace('Noon', 'noon')}`}`, who: [].concat(from.who || []) } } : {}),
      words: wordsAround(from, Object.values(refs).filter(r => r.thread && r.thread === from?.thread)),
      links: buttons(s.links, `${at}.links`, 1, linksOf(from)), reply: suggestion(s.reply, `${at}.reply`)
    };
  };
  const steps = (list, at, prefix, fallback, kit = null) => {
    const out = (list || []).map((s, i) => step(s, `${at}[${i}]`, prefix, fallback, kit)).filter(Boolean);
    const twice = out.find((s, i) => out.findIndex(x => x.id === s.id) !== i);
    if (twice) errors.push(`${at}: two entries share the id "${twice.id.split(':').at(-1)}"`);
    return out;
  };

  (brief.items || []).forEach((item, i) => {
    if (item.kept) return; // from the last briefing, already resolved
    const at = `items[${i}]`;
    const itemDue = due(item.dueAt, `${at}.dueAt`);
    const cited = new Map();
    const remember = r => { if (r) cited.set(r.ref, r); return r; };

    const sources = {};
    for (const f of FIELDS) sources[f] = [].concat(item.sources?.[f] || []).map(ref => remember(cite(ref, `${at}.sources.${f}`))).filter(Boolean).map(source);

    const questions = (item.questions || []).map((q, n) => {
      const where = `${at}.questions[${n}]`;
      const from = remember(cite(q.from, `${where}.from`, ['email', 'text']));
      if (!q.text) errors.push(`${where}: missing "text", the question in the words it was asked`);
      if (!from || !q.text) return null;
      if (!quoted(q.text, from.text)) errors.push(`${where}: "${q.text}" is not in ${q.from}. Copy the words exactly. It says: "${clip(from.text, 300)}"`);
      const answer = q.answered ? remember(cite(q.answered, `${where}.answered`, ['email', 'text'])) : null;
      if (answer && (!answer.fromMe || answer.at <= from.at)) errors.push(`${where}.answered: ${q.answered} is not a message {{NAME}} wrote after the question`);
      const wrote = !q.answered && !q.checkedReply && answeredAfter(from);
      if (wrote) errors.push(`${where}: listed as open, but {{NAME}} wrote ${spokenWhen(wrote.at, now)}: "${clip(wrote.text, 200)}". Set "answered": "${wrote.ref}", or "checkedReply": true if that did not answer it`);
      return { text: q.text, open: !q.answered, source: source(from), answeredWhen: answer ? spokenWhen(answer.at, now) : '', at: from.at };
    }).filter(Boolean);

    const people = (item.people || []).map((p, n) => {
      const where = `${at}.people[${n}]`;
      const from = remember(cite(p.from, `${where}.from`, ['email', 'text']));
      if (!p.name || !p.view) errors.push(`${where}: needs "name" and "view"`);
      if (!from || !p.name || !p.view) return null;
      const first = plain(p.name).split(' ')[0];
      if (from.fromMe ? !{{NAMES_JSON}}.includes(first) : !plain(from.who).includes(first)) errors.push(`${where}: ${p.from} was written by ${from.fromMe ? '{{NAME}}' : from.who}, not ${p.name}`);
      return { name: from.fromMe ? 'You' : p.name, view: p.view, source: source(from) };
    }).filter(Boolean);

    const trail = (item.trail || []).map((t, n) => {
      const r = remember(cite(t.from, `${at}.trail[${n}].from`));
      if (r && !t.text) errors.push(`${at}.trail[${n}]: missing "text"`);
      return r && t.text ? { kind: r.kind, at: r.at, when: spokenWhen(r.at, now, { allDay: r.allDay }), who: r.kind === 'event' ? r.title : r.who, text: t.text } : null;
    }).filter(Boolean).sort((a, b) => a.at - b.at);

    let list = steps(item.steps, `${at}.steps`, item.id, itemDue, item.actionKit);
    if (!list.length && item.action && item.status !== 'resolved') {
      list = [{ id: `step:${item.id}:main`, text: item.action, due: itemDue, source: null, tasks: [], byReply: false, thread: '', aliases: [], asked: 0, account: '' }];
    }

    // Every email on the story's threads belongs to it. A chat covers many
    // matters, so only the texts that were cited do.
    const keys = [...new Set((item.conversationKeys || []).map(k => threadKey.get(k)).filter(Boolean))];
    const emails = Object.values(refs).filter(r => r.kind === 'email' && !r.aside && (keys.includes(r.thread) || cited.has(r.ref)));
    const inTrail = new Set((item.trail || []).map(t => t.from));
    const quiet = emails.filter(r => !inTrail.has(r.ref)).sort((a, b) => a.at - b.at)
      .map(r => ({ at: r.at, day: monthDay(localDate(r.at)), who: r.fromMe ? 'you' : r.who, text: clip(r.text, 90) }));
    // A link that stands beside one of the steps is not repeated below them, nor is the kit's.
    const beside = new Set([...list.flatMap(s => s.links || []).map(l => l.url), item.actionKit?.link?.url || ''].map(sameLink));
    const files = keys.map(k => linkOf(k)).flatMap(l => l?.best || []);
    const shown = buttons(item.links, `${at}.links`, 3, files.filter((l, n) => files.findIndex(x => sameLink(x.url) === sameLink(l.url)) === n && !beside.has(sameLink(l.url))).slice(0, 2)).filter(l => !beside.has(sameLink(l.url)));
    const count = kind => [...cited.values()].filter(r => r.kind === kind).length;
    const open = questions.filter(q => q.open).map(q => q.at);
    const asked = open.length ? Math.min(...open) : Math.max(0, ...list.map(s => s.asked));

    item.story = {
      due: itemDue, sources, steps: list, links: shown, questions, people: people.length > 2 ? people : [], trail, quiet,
      counts: { email: emails.length, text: count('text'), event: count('event'), file: count('file') },
      size: Math.max(0, ...keys.map(k => threads[k]?.people || 0)),
      turnSince: asked ? spokenWhen(asked, now, { allDay: true }) : '',
      threads: keys.map(k => ({ key: k, aliases: threads[k].aliases || [] })),
      events: [...cited.values()].filter(r => r.kind === 'event').map(r => r.key),
      texts: [...cited.values()].filter(r => r.kind === 'text').map(r => ({ thread: r.thread, chat: threads[r.thread]?.subject || r.who, who: r.fromMe ? 'You' : r.who, at: r.at, text: clip(r.text, 140) }))
    };
    if (people.length && people.length < 3) warnings.push(`${at}.people: only for three or more people; not shown`);
  });

  brief.extraSteps = steps(brief.otherActions, 'otherActions', 'other', null);
  (brief.otherDevelopments || []).forEach((d, i) => {
    if (!d.kept) d.open = buttons(d.links, `otherDevelopments[${i}].links`, 1, (d.conversationKeys || []).map(k => linkOf(threadKey.get(k) || k)).flatMap(l => l?.best || []));
  });
  // To-dos the scan raised that need nothing, each with the reason. They move to
  // a fold on the page rather than disappearing.
  brief.asideTasks = (brief.setAside || []).map((x, i) => {
    const r = cite(x.ref, `setAside[${i}].ref`, ['task', 'email', 'text']);
    if (!x.why) errors.push(`setAside[${i}]: missing "why"`);
    return r && x.why ? { task: r.task || '', thread: threadKey.get(r.thread) || r.thread || '', why: x.why } : null;
  }).filter(Boolean);

  brief.dayNotes = {};
  (brief.eventNotes || []).forEach((n, i) => {
    const r = cite(n.event, `eventNotes[${i}].event`, ['event']);
    if (r?.answer === 'declined') warnings.push(`eventNotes[${i}]: {{NAME}} declined "${r.title}", so its note is not shown`);
    if (!n.note) errors.push(`eventNotes[${i}]: missing "note"`);
    else if (r) brief.dayNotes[r.key] = n.note;
  });
  return { errors, warnings };
}
