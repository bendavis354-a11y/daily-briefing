/**
 * What a briefing can read. Each is off until the person has chosen it in the setup
 * (setup/HANDOVER.md), and person.json holds the choice under "sources".
 *
 * These words are what people decide by. The setup page, the text for their Claude and the
 * page's own settings all show them, so what is said here must stay true of what is done:
 * the reading itself is described in prompts/routine-prompt.md, Step 1, and for the texts in
 * the kit's setup/mac/texts.py. The lock, .claude/guard.mjs, refuses whatever is not chosen.
 *
 * `connector` is the connection in the person's Claude account. The texts have none.
 */
export const SOURCES = [
  {
    id: 'mail', name: 'Email', connector: 'Gmail',
    reads: 'Your Gmail: what came in and what you sent in the last two weeks, and older messages of a conversation that is still going on.',
    use: 'It finds what is waiting for an answer and by when, and sorts new mail into buckets on your page.',
    safe: 'It never sends, drafts, deletes or moves an email.'
  },
  {
    id: 'calendar', name: 'Calendar', connector: 'Google Calendar',
    reads: 'Your Google Calendar: today and the next 30 days, with the places, the notes and who is invited.',
    use: 'It shows your week and says what to prepare or answer.',
    safe: 'The morning run never changes an event. You can change one yourself on your page, by pressing Save, Delete or an answer there.'
  },
  {
    id: 'drive', name: 'Google Drive', connector: 'Google Drive',
    reads: 'The names of files that were changed in the last three days, who changed them, and which ones have a comment waiting for you. It opens at most five of them, and only if they matter for something in your briefing.',
    use: 'It tells you when a file you share has changed, or when someone waits for your comment.',
    safe: 'It never changes, shares, moves or deletes a file.'
  },
  {
    id: 'texts', name: 'Text messages', connector: '',
    reads: 'The words of your messages from the last two days, sent and received, as the Messages app on your Mac shows them, with the names from your contacts. No photos. Messages with sign-in codes and from short numbers, like banks use, never leave your Mac.',
    use: 'It finds questions you have not answered and plans made by text.',
    safe: 'It never sends a text. Every hour a small helper on your Mac scrambles the messages and puts them in your private GitHub folder, in place of the ones before.',
    needs: 'You need a Mac that has your messages. It does not work with only an iPhone, with Android or with WhatsApp. macOS asks you to give the helper “Full Disk Access”. That is a strong permission: it would allow reading every file on the Mac. The helper reads only Messages and Contacts.'
  }
];
export const IDS = SOURCES.map(s => s.id);

/** What holds for all of them. */
export const SAFETY = [
  'Everything is off until you choose it. You can change your mind at any time.',
  'Your own Claude reads it, in your own account, the same as when you show it something in a chat.',
  'The page is private. What the briefing remembers is scrambled and kept in your private GitHub folder, together with its key. So keep that folder private.',
  'The connections in Claude allow more than reading. In every morning run a lock refuses anything but reading, and anything you did not choose.',
  'The person who made this briefing sees none of it. But your copy uses the new versions they send out, so use it only if you trust them.'
];
