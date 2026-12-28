/**
 * Which kind of run this is: a full briefing, or an update of today's.
 *
 * The schedule decides only when a run starts. What it does follows from the time
 * and from what has been written already, so a run that is late, missed or started
 * by hand still does the sensible thing:
 *
 *   - the first run of a day writes a full briefing, and so does the first one
 *     from 3:30 PM on, which is about tomorrow;
 *   - any run after those updates the latest one.
 *
 * Usage: node src/run-kind.mjs [--full]   prints "full" or "update" and the reason
 */
import './trouble.mjs';
import { fileURLToPath } from 'node:url';
import { localDate, localTime, clockAt } from './when.mjs';
import { loadDurableState } from './state-store.mjs';

const AFTERNOON = '15:30';

/** A briefing written before mid-afternoon is about that day, later ones about the next. */
export const scheduleFor = (now = new Date()) => (localTime(now.getTime()) < '15:00' ? 'today' : 'tomorrow');

export function runKind(state, now = new Date()) {
  const last = state?.lastBrief;
  const at = Date.parse(last?.fullAt || '');
  if (!last?.brief || !at) return { kind: 'full', why: 'no earlier briefing to update' };
  if (localDate(at) !== localDate(now.getTime())) return { kind: 'full', why: 'the first run of the day' };
  if (localTime(now.getTime()) >= AFTERNOON && localTime(at) < AFTERNOON) return { kind: 'full', why: 'the afternoon briefing, about tomorrow' };
  return { kind: 'update', why: `the full briefing was written at ${clockAt(at)}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { kind, why } = process.argv.includes('--full') ? { kind: 'full', why: 'asked for' } : runKind(loadDurableState());
  console.log(`RUN: ${kind} (${why})`);
}
