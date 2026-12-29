/** Who a text is from, if the contacts do not say: what is found, what stays a guess, and what the page does with it. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { workshop, freshStart } from './practice.mjs';

const HOUR = 3600000, ME = 'maria@gmail.com', iso = ms => new Date(ms).toISOString();
const maria = { name: 'Maria', email: ME, timezone: 'America/Chicago', sources: ['mail', 'texts'] };
const TOM = '+15550102001', JOAN = '+15550102002', NOBODY = '+15550102003', OFFICE = '+15550102004', LENA = 'lena@seed.example';

test('a number counts as the writer’s own only if they say so or sign with it', async () => {
  const shop = workshop(maria);
  try {
    const { ownNumber, sameNumber, showNumber, sayNames, nameTexts, namesMissing } = await import(pathToFileURL(path.join(shop.work, 'src/names.mjs')).href);
    const is = (body, name = 'Joan Reyes') => ownNumber(body, JOAN, name);
    for (const yes of ['See you.\n\nJoan\n555-010-2002', 'Hi\n\nJoan Reyes\nReyes Fences | 12 Mill Road | (555) 010-2002', 'Best,\nJoan Reyes\nOwner\nCell: +1 555 010 2002', 'You can text me at 555.010.2002 any time.', 'My new number is (555) 010-2002.', 'Joan Reyes · 555 010 2002 · joan@farm.example'])
      assert.equal(is(yes), true, yes);
    for (const no of ['Call Tom at 555-010-2002.\n\nJoan', 'The plumber: 555-010-2002\nJoan', 'Hi Joan\n555-010-2002', 'Joan\nFax: 555-010-2002', 'Joan\n555-010-2009', '555-010-2002', 'Tom has the key, 555-010-2002\nThanks\nJoan', 'His number is 555-010-2002.\nJoan'])
      assert.equal(is(no), false, no);
    assert.deepEqual([sameNumber('+15550102002', '(555) 010-2002'), sameNumber('+491761234567', '0176 1234567'), sameNumber('+15550102002', '+15550102003'), sameNumber('72000', '72000')], [true, true, false, false]);
    assert.deepEqual(['+15550102002', '5550102002', '+445550102002', LENA].map(showNumber), ['(555) 010-2002', '(555) 010-2002', '+445550102002', LENA]);
    assert.deepEqual([undefined, { people: 4, named: 0, contacts: 'empty' }, { people: 2, named: 0, contacts: 'ok' }, { people: 3, named: 0, contacts: 'ok' }, { people: 9, named: 1, contacts: 'ok' }].map(n => namesMissing(n)), ['', 'empty', '', 'none', '']);

    assert.equal(nameTexts({ texts: [{ handle: JOAN, sender_name: JOAN, date: 'no date' }] }).people.length, 1, 'a broken date stops nothing');

    // What was written before a number had a name.
    const { say } = nameTexts({ known: { 15550102002: { h: JOAN, seen: iso(Date.now()) } }, typed: { 15550102002: { name: 'Joan', at: iso(Date.now()) } } });
    assert.deepEqual(sayNames({ id: `todo-imsg-${JOAN}`, thread: `imsg:${JOAN}`, text: `Reply to iMessage from ${JOAN}`, who: JOAN, phone: JOAN, more: ['(555) 010-2002 wants chairs.', 'Call (555) 010-2002 today', `imsg:${JOAN}`, 'Order 5550102002345'] }, say),
      { id: `todo-imsg-${JOAN}`, thread: `imsg:${JOAN}`, text: 'Reply to iMessage from Joan', who: 'Joan', phone: JOAN, more: ['Joan wants chairs.', 'Call (555) 010-2002 today', `imsg:${JOAN}`, 'Order 5550102002345'] });
  } finally { shop.close(); }
});

test('from the first briefing to the name that is typed', async () => {
  const shop = workshop(maria), { work, tmp, node, run, received, sendTexts, read } = shop, now = Date.now();
  const text = (id, handle, body, hours, more) => ({ id, chat_id: handle, chat_name: '', handle, sender_name: handle, is_from_me: false, date: iso(now - hours * HOUR), text: body, ...more });
  const mail = (id, from, body) => ({ id, messageCount: 1, messages: [{ id: `m${id}`, threadId: id, sender: from, toRecipients: [ME], subject: `About ${id}`, snippet: body.slice(0, 60), plaintextBody: body, date: iso(now - 20 * HOUR), labelIds: ['INBOX'] }] });
  const texts = [text(1, TOM, 'Hi, it’s Tom from the lumber yard. Do you still want the oak boards?', 5), text(2, JOAN, 'Can I bring the fence posts on Friday?', 4), text(3, NOBODY, 'Are you coming tonight?', 3), text(4, OFFICE, 'Can you send us the form?', 2), text(5, LENA, 'Did the seeds arrive?', 6),
    text(6, 'x', 'Which gate?', 1, { handle: '+15550102009', chat_id: '+15550102009', sender_name: 'Rosa Lind' })];
  const threads = [mail('fence', 'Joan Reyes <joan@farm.example>', 'The quote is attached.\n\nJoan Reyes\nReyes Fences\n(555) 010-2002'), mail('form', 'Ada Bell <ada@town.example>', 'Please fill it in.\nAda Bell\n555-010-2004'), mail('form2', 'Carl Fox <carl@town.example>', 'A reminder.\nCarl Fox\n555-010-2004'), mail('seeds', 'Lena Ortiz <lena@seed.example>', 'They are on their way.')];
  const round = (list, choices, brief, ...flags) => {
    sendTexts(list); received([{ threads }], choices);
    node('save-connector-results', '--fresh');
    const log = node('run-full-briefing', ...flags);
    const sort = read('sort.md'), toSort = [...sort.matchAll(/^(s\w+) \| /gm)].map(x => x[1]);
    fs.writeFileSync(path.join(tmp, 'sorted.json'), JSON.stringify({ ...(toSort.length && { [sort.match(/^- ([\w-]+): /m)[1]]: toSort }), lines: Object.fromEntries([...sort.matchAll(/^## (s\w+) /gm)].map(x => [x[1], 'They write about something and wait to hear from you.'])) }));
    if (/^SORT \d/m.test(log)) node('sort-mail', path.join(tmp, 'sorted.json'));
    const refs = Object.values(JSON.parse(read('refs.json')).refs), of = words => refs.find(r => r.kind === 'text' && r.text.includes(words)).ref;
    const write = b => { fs.writeFileSync(path.join(tmp, 'brief.json'), JSON.stringify(b)); node('merge-narrative', path.join(tmp, 'brief.json')); };
    brief(write, of);
    run('npm', ['run', '--silent', 'build']);
    node('run-state-update'); node('save-memory');
    freshStart(shop);
    return log;
  };
  const shown = () => shop.page().replace(/<(script|style)[\s\S]*?<\/\1>/g, ''), state = () => JSON.parse(read('next-state.json'));
  const today = more => ({ bottomLine: 'Five texts wait for an answer.', keyPoints: [], items: [], quiet: true, otherDevelopments: [], ...more });
  try {
    const log = round(texts, {}, (write, of) => {
      const digest = read('threads.md');
      assert.match(digest, /### Joan Reyes\nkey: imsg:\+15550102002 \| Joan Reyes also writes from joan@farm\.example/);
      assert.match(digest, /### Lena Ortiz\n/, 'an address that also sends mail');
      assert.match(digest, /NO NAME for \+15550102001/);
      assert.match(digest, /NO NAME for \+15550102004/, 'a number two people sign with is nobody’s');
      const wrong = who => { try { write(today({ whoIs: [who] })); return ''; } catch (err) { return String(err.stderr); } };
      assert.match(wrong({ from: of('oak boards'), name: 'Tim' }), /"tim" is not in the texts/);
      assert.match(wrong({ from: of('coming tonight'), name: 'Tom' }), /"tom" is not in the texts/, 'a name from another chat');
      assert.match(wrong({ from: 'e1', name: 'Joan' }), /must be a text that person sent/);
      write(today({ bottomLine: 'Someone (+15550102003) asks whether you come tonight.', whoIs: [{ from: of('oak boards'), name: 'Tom', about: 'lumber yard' }], otherDevelopments: [{ text: '(555) 010-2003 asks about tonight.', conversationKeys: [] }] }));
    });
    assert.match(log, /3 of those who texted have none yet/);
    let page = shown();
    assert.match(page, /Answer the text from <span class="num" data-num="15550102001">Tom, lumber yard\?<\/span>/);
    assert.match(page, /Answer Joan Reyes’s text/); assert.match(page, /Answer Rosa Lind’s text/);
    assert.match(page, /<span class="num" data-num="15550102003">\(555\) 010-2003<\/span> asks about tonight/);
    assert.equal((page.match(/data-who-is="15550102003"/g) || []).length, 1, 'asked once for a task');
    assert.doesNotMatch(page, />[^<]*\+1555010200[1-9][^<]*</, 'no number as computers write it');
    assert.doesNotMatch(page, /has no contacts|may not look/);
    assert.equal(state().names['15550102001'].guess.name, 'Tom');
    assert.equal(state().names['15550102009'], undefined, 'who is in Contacts is not kept');

    // Someone called Tom is written to elsewhere. The guess must not finish what the number asked.
    const other = '+15550102010', reply = text(7, other, 'Yes, the oak boards please', -0.01, { is_from_me: true, sender_name: 'Tom' });
    const typed = { names: { map: { 15550102003: { name: 'Nia', at: iso(now) } } } };
    round([...texts, reply, { ...texts[5], id: 10, date: iso(now + 60000), text: 'And which posts?' }], typed, write => {
      assert.match(read('update.md'), /Bottom line: Someone \(Nia\) asks whether you come tonight/);
      write({ bottomLine: 'Nia asks about tonight.', unaffected: [] });
    }, '--update');
    page = shown();
    assert.match(page, /data-num="15550102001">Tom, lumber yard\?/, 'still open, and still a question');
    assert.equal(state().openTasks.find(t => t.id === `todo-imsg-${TOM}`).status, undefined);
    assert.match(page, /Answer Nia’s text/);
    assert.match(page, /<p>Nia asks about tonight\./, 'what was written with the number has the name now');
    assert.doesNotMatch(page, /data-num="15550102003"/);

    // Without an answer of the page's store the name stays. Mail that is gone keeps the name it gave.
    threads.length = 0;
    round([...texts, text(8, NOBODY, 'And tomorrow?', -0.02)], null, write => write(today()));
    assert.match(shown(), /Answer Nia’s text/); assert.match(shown(), /Answer Joan Reyes’s text/);
    // Taken away on the page, it is a number again.
    round([...texts, text(9, NOBODY, 'Hello?', -0.03)], { names: { map: { 15550102003: { name: '', at: iso(now) } } } }, write => write(today()));
    assert.match(shown(), /data-num="15550102003">\(555\) 010-2003</);
  } finally { shop.close(); }
});
