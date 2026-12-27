/**
 * An update says only what is different. Everything else in the last briefing stays
 * exactly as it was, with its sources, its links and the time it was written, so
 * the page can still tell what has been said since.
 */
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
  const items = [...(brief.items || []).map(i => ({ ...i, writtenAt }))];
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
    kept: { steps, aside: (before.asideTasks || []).map(a => ({ ...a, kept: true, at: a.at || last.writtenAt })), notes: before.dayNotes || {} },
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
  brief.extraSteps = [...(brief.extraSteps || []), ...kept.steps];
  brief.asideTasks = [...(brief.asideTasks || []), ...kept.aside];
  brief.dayNotes = { ...kept.notes, ...(brief.dayNotes || {}) };
}
