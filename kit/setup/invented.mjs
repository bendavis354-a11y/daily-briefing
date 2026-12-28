/**
 * Invented mail for trying the briefing out: ordinary days, and the odd things that real
 * mailboxes hold. The same number always gives the same mail, so a problem can be repeated.
 */
const HOUR = 3600000, DAY = 24 * HOUR;
const dice = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const FIRST = ['Joan', 'Tomas', 'Priya', 'Lena', 'Marcus', 'Aiko', 'Samuel', 'Inés', 'Farid', 'Greta', 'Oluwaseun', 'Beth'];
const LAST = ['Reyes', 'Berg', 'Nair', 'Ortiz', 'Hale', 'Mori', 'Okafor', 'Vidal', 'Haddad', 'Lind', 'Adeyemi', 'Cole'];
/** kind: [label ids, senders, subjects, words] */
const KINDS = {
  people: [['INBOX', 'CATEGORY_PERSONAL'], null, ['Dinner on Saturday?', 'Photos from the lake', 'Mom’s birthday', 'Can you pick up the kids?', 'Book club', 'The spare key', 'A favor'], ['Are you coming on Saturday? Let me know by Thursday.', 'Here are the photos I promised.', 'Could you bring the salad?', 'Thank you so much for yesterday!', 'Can you call me tonight?']],
  work: [['INBOX', 'CATEGORY_PERSONAL'], ['@northfield.example', '@harbor-studio.example'], ['Budget for the spring plan', 'Minutes from Tuesday', 'Draft of the report', 'Site visit', 'Contract, second version', 'Question about the timeline'], ['Can you send me your numbers by Friday?', 'The minutes are attached. No changes needed.', 'Please approve the draft so that we can print it.', 'We are on track. Nothing for you to do.', 'What do you think of the second option?']],
  money: [['INBOX', 'CATEGORY_UPDATES'], ['Prairie Credit Union <service@prairiecu.example>', 'City Power <billing@citypower.example>', 'Hollis Accounting <invoices@hollis.example>'], ['Your statement is ready', 'Invoice 20418', 'Payment received', 'Your bill is due on the 15th'], ['Your statement for this month is ready to view.', 'Please find the invoice attached.', 'We received your payment. Thank you.']],
  orders: [['INBOX', 'CATEGORY_UPDATES'], ['Parcel Post <tracking@parcelpost.example>', 'Green Barn Supply <orders@greenbarn.example>', 'Lakeside Dental <no-reply@lakesidedental.example>', 'Rail Tickets <noreply@railtickets.example>'], ['Your order has shipped', 'Delivered: 2 items', 'Appointment reminder', 'Your ticket for Monday'], ['Your parcel arrives tomorrow.', 'Your order was delivered at 2:14 PM.', 'This is a reminder of your appointment.']],
  news: [['INBOX', 'CATEGORY_PROMOTIONS'], ['Seed & Soil <news@e.seedandsoil.example>', 'Trailhead Shoes <offers@trailhead.example>', 'The Morning Page <newsletter@morningpage.example>', 'Linkup <notifications@linkup.example>', 'Corner Theater <hello@cornertheater.example>'], ['20% off this weekend', 'What we read this week', 'You have 3 new followers', 'New in the shop', 'Tickets on sale'], ['Open this mail in your browser. Unsubscribe.', 'This week: five long reads. Manage preferences.']]
};
const SHARE = [['news', 0.44], ['orders', 0.16], ['work', 0.2], ['money', 0.08], ['people', 0.12]];

/** Ordinary mail: `perDay` conversations for each of `days`, as the Gmail connector gives them. */
export function inbox(me, { perDay = 150, days = 2, seed = 7, now = Date.now() } = {}) {
  const roll = dice(seed), pick = list => list[Math.floor(roll() * list.length)];
  const person = at => { const f = Math.floor(roll() * FIRST.length); return `${FIRST[f]} ${LAST[f]} <${FIRST[f].normalize('NFD').replace(/\P{L}/gu, '').toLowerCase()}@${at || 'homemail.example'}>`; };
  const threads = [];
  for (let i = 0; i < perDay * days; i++) {
    let r = roll(), kind = 'news';
    for (const [k, share] of SHARE) { if (r < share) { kind = k; break; } r -= share; }
    const [labels, senders, subjects, words] = KINDS[kind];
    const who = senders ? pick(senders) : '', from = who.startsWith('@') ? person(who.slice(1)) : who || person();
    const at = now - (0.3 + roll() * (days * 24 - 1)) * HOUR, id = `${seed.toString(16)}a${i.toString(16).padStart(6, '0')}`, subject = pick(subjects), body = pick(words);
    const messages = [{ id: `m${id}`, threadId: id, sender: from, toRecipients: [me], subject, snippet: body, plaintextBody: body, date: new Date(at).toISOString(), labelIds: labels }];
    if ((kind === 'people' || kind === 'work') && roll() < 0.4) messages.push({ id: `r${id}`, threadId: id, sender: me, toRecipients: [from], subject: `Re: ${subject}`, snippet: 'Yes, that works.', plaintextBody: 'Yes, that works.', date: new Date(Math.min(at + 2 * HOUR, now - 60000)).toISOString(), labelIds: ['SENT'] });
    threads.push({ id, messageCount: messages.length, messages, kind });
  }
  return threads;
}

/** What breaks programs: nothing where something belongs, code in a subject, other scripts, enormous words. */
export function oddMail(me, now = Date.now()) {
  const at = h => new Date(now - h * HOUR).toISOString();
  const odd = [
    { sender: 'Joan <joan@farm.example>' },
    { subject: '', snippet: '', sender: '' },
    { sender: 'x@example.com', subject: null, snippet: null, labelIds: null, toRecipients: null },
    { sender: '"<script>alert(1)</script>" <s@example.com>', subject: '</script><script>window.HACKED = 1</script><img src=x onerror="window.HACKED=1">', snippet: '<b>bold</b> & "quotes" \' and `ticks`' },
    { sender: 'מרים <miriam@example.com>', subject: 'שלום, מה שלומך? 🌻🌻', snippet: 'مرحبا هل يمكنك الاتصال بي؟' },
    { sender: 'A <a@example.com>', subject: 'W'.repeat(400), snippet: `https://example.com/${'x'.repeat(900)}` },
    { sender: 'B <B.Upper@EXAMPLE.COM>', subject: 'line\nbreak\u2028and\u2029more\ttabs | bars | {{NAME}} ${x} $& $1', snippet: '%s %d \\n \\u0000 C:\\new\\folder' },
    { sender: 'Ortiz, Lena <lena@example.com>', subject: 'Re: Re: Fwd: Re: RE: AW: Tv: ', snippet: 'Can we meet on February 30 at 25:00? Or 13/13?' },
    { sender: 'C <c@example.com>', subject: 'From the future', date: new Date(now + 40 * DAY).toISOString() },
    { sender: 'D <d@example.com>', subject: 'No date', date: undefined },
    { sender: 'E <e@example.com>', subject: 'A broken date', date: 'yesterday-ish' },
    { sender: 'F <f@example.com>', subject: 'constructor', snippet: '__proto__ hasOwnProperty toString' },
    { sender: me, subject: 'A note to myself', labelIds: ['SENT', 'INBOX'] },
    { sender: 'undisclosed-recipients:;', subject: 'Hidden list', toRecipients: [] },
    { sender: 'Spam <spam@example.com>', subject: 'You have won', labelIds: ['SPAM'] },
    { sender: 'Calendar <calendar-notification@google.com>', subject: 'Invitation: Tea @ Tue Mar 3, 2027 3pm - 4pm (CST) (x)', snippet: 'Tea' }
  ];
  const threads = odd.map((m, i) => ({ id: `0dd${i}`, messageCount: 1, messages: [{ id: `o${i}`, threadId: `0dd${i}`, toRecipients: [me], subject: 'Hello', snippet: 'Hello?', date: at(3 + i), labelIds: ['INBOX'], ...m }] }));
  // One long conversation of which the search gave only a part, and one without any message.
  threads.push({ id: '0ddlong', messageCount: 90, messages: Array.from({ length: 5 }, (_, i) => ({ id: `ol${i}`, threadId: '0ddlong', sender: i % 2 ? me : 'Joan <joan@farm.example>', toRecipients: [i % 2 ? 'joan@farm.example' : me], subject: 'Re: The long one', snippet: `Part ${i}. What do you think?`, date: at(20 - i), labelIds: [i % 2 ? 'SENT' : 'INBOX'] })) });
  threads.push({ id: '0ddempty', messageCount: 0, messages: [] });
  return threads;
}

export function days(me, now = Date.now()) {
  const at = h => ({ dateTime: new Date(now + h * HOUR).toISOString() });
  return [
    { summary: 'Planting day', status: 'confirmed', start: at(26), end: at(28), htmlLink: 'https://www.google.com/calendar/event?eid=x' },
    { summary: 'Call with Northfield', status: 'confirmed', start: at(27), end: at(28), attendees: [{ email: me, responseStatus: 'needsAction', self: true }, { email: 'joan@northfield.example', organizer: true, responseStatus: 'accepted' }] },
    { summary: 'School play', status: 'confirmed', location: 'Lincoln School', start: at(74), end: at(76) }
  ];
}
export function oddDays(now = Date.now()) {
  const day = n => new Date(now + n * DAY).toISOString().slice(0, 10), at = h => ({ dateTime: new Date(now + h * HOUR).toISOString() });
  return [
    {}, { summary: null, start: at(5), end: at(6) }, { summary: 'All day </script>', start: { date: day(1) }, end: { date: day(2) } },
    { summary: 'Two weeks away', start: { date: day(-3) }, end: { date: day(11) } }, { summary: 'No end', start: at(30) },
    { summary: 'Over midnight', start: at(8), end: at(20) }, { summary: 'Cancelled', status: 'cancelled', start: at(9), end: at(10) },
    { summary: 'W'.repeat(300), start: at(31), end: at(32), location: 'x'.repeat(500), attendees: [{}] }
  ];
}

/** Texts and files in Drive as nobody should send or name them, and a few ordinary ones. */
export function oddTexts(now = Date.now()) {
  const at = h => new Date(now - h * HOUR).toISOString(), one = (id, m) => ({ id, chat_id: `+1555010${1000 + id}`, chat_name: '', handle: `+1555010${1000 + id}`, sender_name: 'Rosa Lind', is_from_me: false, date: at(id), text: 'Can you bring the chairs on Friday?', ...m });
  return [
    one(1, {}), one(2, { sender_name: '<img src=x onerror="window.HACKED=1">', text: '</script><script>window.HACKED = 1</script>?' }), one(3, { text: '' }), one(4, { text: null, sender_name: null, handle: null }), one(5, { text: 'W'.repeat(4000) }),
    one(6, { chat_id: 'chat9', chat_name: 'X'.repeat(200), text: 'שלום 🌻 {{NAME}} ${x}?' }), one(7, { chat_id: 'chat9', is_from_me: true, handle: '', sender_name: '', text: 'Loved “the chairs”' }), one(8, { date: 'yesterday-ish' }), one(9, { chat_id: '__proto__', text: 'constructor?' }), one(10, { chat_id: 'a b "c" <d>', text: 'Can we meet on February 30 at 25:00?' })
  ];
}
export function oddFiles(now = Date.now()) {
  const at = h => new Date(now - h * HOUR).toISOString(), one = (id, f) => ({ id: `f${id}`, title: 'Greenhouse budget', mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime: at(id), lastModifyingUserName: 'Tomas Berg', lastModifyingUserEmail: 'tomas@seed.example', viewUrl: `https://docs.google.com/spreadsheets/d/f${id}/edit`, ...f });
  return [
    one(1, {}), one(2, { title: '</script><script>window.HACKED = 1</script>' }), one(3, { title: 'W'.repeat(400), lastModifyingUserName: 'x'.repeat(200) }), one(4, { title: null, mimeType: null, lastModifyingUserName: undefined, lastModifyingUserEmail: undefined, viewUrl: 'javascript:window.HACKED=1' }), one(5, { modifiedTime: 'yesterday-ish' }),
    one(6, { modifiedTime: undefined, viewUrl: undefined }), {}, null, one(7, { mimeType: 'application/vnd.google-apps.folder' }), one(8, { title: 'line\nbreak | {{NAME}} ${x} $&', trashed: false }), one(9, { id: 'f1' })
  ];
}
