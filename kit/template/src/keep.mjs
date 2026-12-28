/**
 * An update says only what is different. Everything else in the last briefing stays
 * exactly as it was, with its sources, its links and the time it was written, so
 * the page can still tell what has been said since.
 */

/** What a rewritten story keeps of the old one if the rewrite does not mention it. */
const FIELDS = ['title', 'account', 'priority', 'status', 'background', 'development', 'assessment', 'sure', 'action', 'due', 'memory', 'conversationKeys', 'calendarSuggestion'];

const own = id => String(id || '').split(':').at(-1);

/**
 * Fill an update's brief up with what it leaves alone. Entries carried over are
 * marked `kept`: they were checked when they were written and their short names
 * (e12) mean something else today, so nothing looks them up again.
 *
 * @param brief    what the analysis step wrote
 * @param update   /tmp/update.json: { last, watch, changed }
 * @param writtenAt this run's time, given to whatever is new
 * @returns {{ brief: object, kept: { steps: object[], aside: object[], notes: object }, problems: string[] }}
 */
export function fillUp(brief, { last, watch = [], changed = {} }, writtenAt) {
  const problems = [];
  const before = last.brief;
  const drop = new Set(brief.drop || []);
  const unaffected = new Set(brief.unaffected || []);
  const wasAt = x => x.writtenAt || last.writtenAt;
  const watched = new Map(watch.map(w => [w.id, w.briefedAt]));
  const keepStep = s => ({ ...s, briefedAt: s.briefedAt || watched.get(s.id) });

  const rewritten = new Set((brief.items || []).map(i => i.id));
  const bases = new Map((before.items || []).filter(i => rewritten.has(i.id)).map(i => [i.id, i]));
  const items = (brief.items || []).map(i => {
    const base = bases.get(i.id) || {};
    // The line of the closed story was about what is now rewritten, so it goes unless a new one is given.
    const same = ['development', 'action', 'status'].every(f => i[f] === undefined);
    return { ...Object.fromEntries((same ? [...FIELDS, 'synopsis'] : FIELDS).filter(f => base[f] !== undefined).map(f => [f, base[f]])), ...i, writtenAt };
  });
  const given = new Map((brief.items || []).map(i => [i.id, new Set(Object.keys(i))]));
  for (const item of before.items || []) {
    if (rewritten.has(item.id) || drop.has(item.id)) continue;
    // Left as it is, a story could go on saying "no reply" under the reply.
    if (changed[item.id] && !unaffected.has(item.id)) {
      problems.push(`"${item.id}" has new messages (${changed[item.id].join('; ')}). Rewrite it in "items", or list it in "unaffected" if they change nothing in it`);
    }
    items.push({ ...item, kept: true, writtenAt: wasAt(item), ...(item.story ? { story: { ...item.story, steps: (item.story.steps || []).map(keepStep) } } : {}) });
  }

  const developments = (before.otherDevelopments || []).map((d, i) => ({ ...d, name: `d${i + 1}` }));
  const actions = new Set((brief.otherActions || []).map(a => a.id));
  const steps = (before.extraSteps || []).filter(s => !actions.has(own(s.id)) && !drop.has(own(s.id))).map(keepStep);

  const names = new Set([...(before.items || []).map(i => i.id), ...developments.map(d => d.name), ...(before.extraSteps || []).map(s => own(s.id))]);
  for (const id of [...drop, ...unaffected]) if (!names.has(id)) problems.push(`"${id}" is not in the briefing being updated; the names are in /tmp/update.md`);

  return {
    problems,
    kept: { bases: [...bases].map(([id, base]) => ({ id, base, given: given.get(id), keepStep })), steps, aside: (before.asideTasks || []).map(a => ({ ...a, kept: true, at: a.at || last.writtenAt })), notes: before.dayNotes || {} },
    brief: {
      ...brief, items,
      bottomLine: brief.bottomLine || before.bottomLine,
      keyPoints: brief.keyPoints || before.keyPoints,
      routineTraffic: brief.routineTraffic || before.routineTraffic,
      otherDevelopments: [
        ...(brief.otherDevelopments || []).map(d => ({ ...d, writtenAt })),
        ...developments.filter(d => !drop.has(d.name)).map(({ name, ...d }) => ({ ...d, kept: true, writtenAt: wasAt(d) }))
      ]
    }
  };
}

/** After the new parts have been resolved, put back what was resolved last time. */
export function restore(brief, kept) {
  for (const { id, base, given, keepStep } of kept.bases) {
    const item = brief.items.find(i => i.id === id);
    const was = base.story;
    if (!given.has('actionKit') && base.actionKit && item.status !== 'resolved') item.actionKit = base.actionKit;
    if (!was || !item.story) continue;
    const now = item.story;
    for (const f of ['background', 'development', 'assessment']) if (!given.has(f)) now.sources[f] = was.sources[f];
    if (!given.has('steps') && item.status !== 'resolved') now.steps = (was.steps || []).map(keepStep);
    if (!given.has('dueAt')) now.due = was.due;
    if (!given.has('questions')) { now.questions = was.questions; now.turnSince = was.turnSince; }
    if (!given.has('people')) now.people = was.people;
    // The way it got here only grows.
    now.trail = [...was.trail, ...now.trail.filter(t => !was.trail.some(x => x.at === t.at && x.who === t.who))].sort((a, b) => a.at - b.at);
    const told = new Set(now.trail.map(t => t.at));
    now.quiet = now.quiet.filter(q => !told.has(q.at));
  }
  brief.extraSteps = [...(brief.extraSteps || []), ...kept.steps];
  brief.asideTasks = [...(brief.asideTasks || []), ...kept.aside];
  brief.dayNotes = { ...kept.notes, ...(brief.dayNotes || {}) };
}
