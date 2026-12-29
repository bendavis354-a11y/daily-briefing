/** The memory without what came from something {{NAME}} no longer wants read. */
import { reads } from './person.mjs';

const CAME_FROM = { email: 'mail', imessage: 'texts', calendar: 'calendar' };

export function onlyChosen(state) {
  const out = { ...state, openTasks: (state.openTasks || []).filter(t => !CAME_FROM[t.origin] || reads(CAME_FROM[t.origin])) };
  if (!reads('texts')) out.names = {};
  else if (!reads('mail')) out.names = Object.fromEntries(Object.entries(state.names || {}).map(([k, { mail, ...e }]) => [k, e]));
  if (!reads('mail')) Object.assign(out, { conversations: {}, sorting: undefined, patterns: undefined });
  if (!reads('calendar') && state.lastBrief) out.lastBrief = { ...state.lastBrief, calendar: [] };
  return out;
}
