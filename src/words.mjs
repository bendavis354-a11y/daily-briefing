/**
 * What was written about a task, for when he opens it: the message that asks, and what
 * came after it, so that he need not go and find the email to know what it is about.
 * Only an excerpt. The email or the text itself is one press away.
 */
const ONE = 900, SEVERAL = 450;

/** Lines kept as written, without the gaps, and long web addresses cut to where they lead. */
export function tidyWords(text) {
  return String(text || '').replace(/\r/g, '')
    .replace(/<?(https?:\/\/)([^\s/<>]+)([^\s<>]*)>?/g, (all, scheme, host, rest) => (all.length > 60 ? `${host.replace(/^www\./, '')}/…` : `${scheme}${host}${rest}`))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/(https?:\/\/\S+|\/…) (?=[.,;:!?](?:\s|$))/g, '$1').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * @param messages oldest first: { who, at, text, mine, cut }. `cut` if only its first lines were read
 * @returns the same with their words tidied and shortened, without those that say nothing
 */
export function excerpts(messages) {
  const said = messages.map(m => ({ ...m, text: tidyWords(m.text) })).filter(m => m.text), most = said.length > 1 ? SEVERAL : ONE;
  return said.map(({ who, at, text, mine, cut }) => {
    const long = text.length > most, end = long ? Math.max(text.lastIndexOf(' ', most), most - 40) : 0;
    return { who: mine ? 'You' : who, at, text: long ? `${text.slice(0, end).trimEnd()}…` : text, ...(long || cut ? { cut: true } : {}) };
  });
}

/** The message that asks and what came after it. A chat is short, so it starts a little earlier. */
export function wordsAround(from, thread) {
  if (!from || !['email', 'text'].includes(from.kind)) return [];
  const all = thread.filter(m => m.kind === from.kind && !m.aside && m.text).sort((a, b) => a.at - b.at), at = all.indexOf(from);
  if (at < 0) return excerpts([{ ...from, mine: from.fromMe }]);
  const list = from.kind === 'text' ? all.slice(Math.max(0, at - 2)) : all.slice(at), most = from.kind === 'text' ? 6 : 3;
  // What asks stays, whatever has been written since.
  const kept = list.length > most ? [...list.slice(0, list.indexOf(from) + 1), ...list.slice(list.indexOf(from) + 1).slice(-(most - list.indexOf(from) - 1))] : list;
  return excerpts(kept.map(m => ({ ...m, mine: m.fromMe })));
}
