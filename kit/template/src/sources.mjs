/**
 * What a briefing can read. Each is off until the person has chosen it in the setup
 * (setup/HANDOVER.md), and person.json holds the choice under "sources".
 *
 * These words are what people decide by. The setup page, the text for their Claude and the
 * page's own settings all show them, so what is said here must stay true of what is done:
 * the reading itself is described in prompts/routine-prompt.md, Step 1, for the texts in the
 * kit's setup/mac/texts.py, and for further mailboxes in src/helper/script.js. The lock,
 * .claude/guard.mjs, refuses whatever is not chosen.
 *
 * `what` is the kind of thing, which most of the program goes by: two of them can be mail.
 * `connector` is the connection in the person's Claude account. The texts have none.
 */
const NOT_CHANGED = 'It never changes, shares, moves or deletes a file.';
const NO_MAIL_SENT = 'It never sends, drafts, deletes or moves an email.';
const MICROSOFT = 'A private account (Outlook.com, Hotmail, Live) works right away. With a work or school account, your company’s Microsoft administrator may have to allow Claude first.';

export const SOURCES = [
  {
    id: 'mail', what: 'mail', from: 'Google', name: 'Gmail', connector: 'Gmail',
    reads: 'Your Gmail: what came in and what you sent in the last two weeks, and older messages of a conversation that is still going on.',
    use: 'It finds what is waiting for an answer and by when, and sorts new mail into buckets on your page.',
    safe: NO_MAIL_SENT
  },
  {
    id: 'calendar', what: 'calendar', from: 'Google', name: 'Google Calendar', connector: 'Google Calendar',
    reads: 'Your Google Calendar: today and the next 30 days, with the places, the notes and who is invited.',
    use: 'It shows your week and says what to prepare or answer.',
    safe: 'The morning run never changes an event. You can change one yourself on your page, by pressing Save, Delete or an answer there.'
  },
  {
    id: 'drive', what: 'drive', from: 'Google', name: 'Google Drive', connector: 'Google Drive',
    reads: 'The names of files that were changed in the last week, who changed them, and which ones have a comment waiting for you. It opens a file only if it matters for something in your briefing, and leaves alone what looks private to someone else.',
    use: 'It tells you when a file you share has changed, or when someone waits for your comment.',
    safe: NOT_CHANGED
  },
  {
    id: 'outlook', what: 'mail', from: 'Microsoft', name: 'Outlook email', connector: 'Microsoft 365',
    reads: 'Your Outlook email: what came in and what you sent in the last two weeks.',
    use: 'It is treated the same as Gmail: what waits for an answer, and new mail sorted into buckets.',
    safe: NO_MAIL_SENT, needs: MICROSOFT
  },
  {
    id: 'outlookcal', what: 'calendar', from: 'Microsoft', name: 'Outlook calendar', connector: 'Microsoft 365',
    reads: 'Your Outlook calendar: today and the next 30 days, with the places and who is invited.',
    use: 'Its events stand in your week beside all the others.',
    safe: 'It never changes an event. You change these in Outlook itself.', needs: MICROSOFT
  },
  {
    id: 'onedrive', what: 'drive', from: 'Microsoft', name: 'OneDrive', connector: 'Microsoft 365',
    reads: 'The names of files, such as Word and Excel files, that were changed in the last week, and who changed them. It opens a file only if it matters for something in your briefing, and leaves alone what looks private to someone else.',
    use: 'It tells you when a file you work on with others has changed.',
    safe: NOT_CHANGED, needs: `Files that are only on your computer cannot be read. ${MICROSOFT}`
  },
  {
    id: 'texts', what: 'texts', from: 'Your Mac', name: 'Text messages', connector: '',
    reads: 'The words of your messages from the last two days, sent and received, as the Messages app on your Mac shows them, with the names from your contacts. If someone is not in your contacts, their name comes from their own emails, if you have those read, or from what they wrote. No photos. Messages with sign-in codes and from short numbers, like banks use, never leave your Mac.',
    use: 'It finds questions you have not answered and plans made by text.',
    safe: 'It never sends a text. Every hour a small helper on your Mac scrambles the messages and puts them in your private GitHub folder, in place of the ones before.',
    needs: 'You need a Mac that has your messages. It does not work with only an iPhone, with Android or with WhatsApp. macOS asks you to give the helper “Full Disk Access”. That is a strong permission: it would allow reading every file on the Mac. The helper reads only Messages and Contacts.'
  }
];
export const IDS = SOURCES.map(s => s.id);
export const KINDS = ['mail', 'calendar', 'drive', 'texts'];
/** Does this choice include something of the kind: { mail, calendar, drive, texts }? */
export const includes = (chosen, what) => SOURCES.some(s => s.what === what && chosen.includes(s.id));
export const microsoft = chosen => SOURCES.some(s => s.from === 'Microsoft' && chosen.includes(s.id));
export const google = chosen => SOURCES.some(s => s.from === 'Google' && chosen.includes(s.id));

/** What holds for all of them. */
export const SAFETY = [
  'Everything is off until you choose it. You can change your mind at any time.',
  'Your own Claude reads it, in your own account, the same as when you show it something in a chat.',
  'The page is private. What the briefing remembers is scrambled and kept in your private GitHub folder, together with its key. So keep that folder private.',
  'The connections in Claude allow more than reading. In every morning run a lock refuses anything but reading, and anything you did not choose.',
  'The person who made this briefing sees none of it. But your copy uses the new versions they send out, so use it only if you trust them.'
];

/** For further Google accounts that Claude cannot connect itself (src/helper/script.js). */
export const HELPER = {
  reads: 'Once an hour a small script in that Google account takes the mail of the last two weeks, received and sent, scrambles it and puts it in your private GitHub folder, in place of what was there before. So an answer you send from that mailbox counts here too.',
  also: { calendar: 'the events of its calendar for the next month', drive: 'the names of the files that were changed in the last week' },
  safe: 'It is a script of your own, and you can read every line. It sends nothing to anyone else, and it changes nothing in that account.',
  needs: 'Google gives such a script one permission for all of Gmail, sending and deleting included. It uses only reading. If that is a work account, your company may have switched such scripts off.'
};
/** What it takes from one account, by what is read there. */
export const helperReads = reads => {
  const also = ['calendar', 'drive'].filter(r => reads.includes(r)).map(r => HELPER.also[r]).join(', and ');
  return reads.includes('mail') ? `${HELPER.reads}${also && ` It also takes ${also}.`}` : `Once an hour a small script in that Google account takes ${also}, scrambles it and puts it in your private GitHub folder, in place of what was there before.`;
};
