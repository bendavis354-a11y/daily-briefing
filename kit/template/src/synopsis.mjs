/**
 * What a conversation or a story says while it is closed.
 *
 * Gmail shows the first words of the last message. Here the run writes a line that knows the
 * whole conversation: who wants what, where it stands, by when. Where it wrote none, the first
 * words are shown, without the greeting and the quoted mail below.
 */
import { unescapeHtml } from './thread-digest.mjs';
import { clockAt, localDate, monthDay, weekdayShort } from './when.mjs';

/** Signs that are not seen: advertising fills the preview with them. */
const UNSEEN = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2800\ufeff]/g;
const HELLO = /^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\b[^,.!?\n]{0,40}[,.!–-]+\s*/i;
export const LONGEST = 220;

const short = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '').trimEnd() || t.slice(0, n)}…` : t);

/** The words of one message, without what it quotes, on one line. */
export function opening(raw, n = 400) {
  const text = unescapeHtml(raw).replace(/&(?:nbsp|zwnj|zwj|shy|#8199|#847);/g, ' ').replace(UNSEEN, '');
  const own = text.split(/\n\s*(?:-{2,}\s*(?:original|forwarded) message|_{10,}\s*\n|from: [^\n]+\n)|\bOn [^\n]{6,120}(?:\n[^\n]{0,80})?\bwrote:/i)[0]
    .split('\n').filter(l => !/^\s*>/.test(l)).join('\n');
  const line = (own.trim() ? own : text).replace(/[<([]?https?:\/\/[^\s>)\]]+[>)\]]?/g, ' ').replace(/[\s|]+/g, ' ').trim();
  return short(line, n);
}

const real = c => (c.messages || []).filter(m => !m.isAside);
const words = m => m.body || m.snippet;

/** The last messages of a conversation, to read on the page: [who, or 0 for {{NAME}}; when; words]. */
export function lastMessages(c, nameOf, { most = 6, n = 420 } = {}) {
  return real(c).slice(-most).map(m => [m.fromMe ? 0 : nameOf(m.from), m.internalDate || 0, opening(words(m), n)]).filter(m => m[2]);
}

/** What Gmail would show, a little better. */
export function firstWords(c) {
  const last = real(c).at(-1);
  if (!last) return '';
  const text = opening(words(last), 400), rest = text.replace(HELLO, '');
  return `${last.fromMe ? 'You wrote: ' : ''}${short(rest.length > 15 ? rest : text, 160)}`;
}

/** The conversation as the agent reads it before it writes the line. */
export function toTell(c, nameOf) {
  const at = ms => { const d = localDate(ms); return `${weekdayShort(d)} ${monthDay(d)}, ${clockAt(ms)}`; };
  const list = real(c), from = Math.max(0, list.length - 4);
  return list.slice(from).map((m, i, l) => `${m.fromMe ? '{{NAME}}' : nameOf(m.from)}${m.internalDate ? `, ${at(m.internalDate)}` : ''}: ${opening(words(m), i === l.length - 1 ? 450 : 160)}`);
}

const numbers = text => (String(text).replace(/(\d)[,\u00a0\u202f](?=\d{3})/g, '$1').match(/\d+(?:[.:]\d+)*/g) || []).map(x => x.replace(/^0+(?=\d)/, ''));

/** What is wrong with a line the agent wrote, or ''. Numbers must stand in the mail. */
export function lineProblem(line, source) {
  if (typeof line !== 'string' || !line.trim()) return 'needs a line of text';
  if (line.length > LONGEST) return `is ${line.length} characters long; ${LONGEST} is the most`;
  const bare = x => x.replace(/[.:]0+$/, ''), there = new Set(numbers(source).flatMap(x => [bare(x), ...x.split(/[.:]/)]));
  const wrong = numbers(line).filter(x => x.length > 1 && !there.has(bare(x)));
  return wrong.length ? `says ${wrong.join(' and ')}, which is not in that mail` : '';
}

/** The closed story. A brief without a synopsis still says what happened and what is wanted. */
export function storySynopsis(item) {
  if (item.synopsis) return short(String(item.synopsis).replace(/\s+/g, ' ').trim(), 320);
  const end = t => (/[.!?…]$/.test(t) ? t : `${t}.`);
  const todo = item.status !== 'resolved' && item.action && `To do: ${item.action.charAt(0).toLowerCase()}${item.action.slice(1)}`;
  return [item.development, todo].filter(Boolean).map(t => end(short(String(t).trim(), 200))).join(' ');
}
