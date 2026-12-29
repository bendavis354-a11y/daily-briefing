/**
 * What the setup page makes of the three answers: the words for Claude, and the steps for this
 * person and no others. page.mjs puts this file into the page as it stands, so it uses nothing
 * from outside.
 *
 * answers: { plan: 'personal' | 'business', google: 0–9, microsoft: 0 | 1, reads: ids of sources.mjs }
 * names:   { id: name }
 */
const GOOGLE = ['mail', 'calendar', 'drive'], MICROSOFT = ['outlook', 'outlookcal', 'onedrive'];
const list = all => all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0] || '';
const has = (answers, ids) => ids.filter(id => answers.reads.includes(id));
const many = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n];

/** What can be chosen with these accounts. */
export const offered = ({ google, microsoft }) => [...(google ? GOOGLE : []), ...(microsoft ? MICROSOFT : []), 'texts'];

/** The answers, for Claude. setup/HANDOVER.md, Step 2, looks for the first line. */
export const choice = (answers, names) => `What I have chosen on the setup page:
- My Claude plan: ${answers.plan === 'business' ? 'business (Team or Enterprise)' : 'personal (Pro or Max)'}
- Google accounts: ${answers.google}
- Microsoft accounts: ${answers.microsoft}
- It may read: ${answers.reads.map(id => `${names[id]} (${id})`).join(', ')}
- Everything else stays off.`;

/** In one line, for the person. */
export const inShort = (answers, names) => [
  `${answers.plan === 'business' ? 'Business' : 'Personal'} Claude plan`,
  answers.google && `${answers.google} Google account${answers.google > 1 ? 's' : ''}`,
  answers.microsoft && '1 Microsoft account',
  list(answers.reads.map(id => names[id]))
].filter(Boolean).join(' · ');

/** Their steps: { title, words, links: [[name, address]], open, later }. `open` is the one that opens Claude. */
export function steps(answers, names) {
  const { plan, google } = answers, business = plan === 'business', others = google - 1;
  const fromGoogle = has(answers, GOOGLE), fromMicrosoft = has(answers, MICROSOFT), work = has(answers, ['mail', 'drive']);
  const all = [{
    title: 'Get a free GitHub account',
    words: ['Your briefing keeps its memory there, in a folder only you can open. If you have an account, just sign in.', 'Then connect it to Claude. If it asks which repositories, choose “All repositories”.'],
    links: [['Make an account', 'https://github.com/signup'], ['Connect it to Claude', 'https://claude.ai/connect-github']]
  }];
  const connect = [];
  if (fromGoogle.length) {
    connect.push(`Press Connect beside ${list(fromGoogle.map(id => names[id]))}${google > 1 ? ', and choose the account you use most' : ''}.`);
    if (google > 1 && work.length) connect.push(business
      ? `Only that one account. A business plan holds one Google account, so your other${others > 1 ? 's come' : ' one comes'} later.`
      : `Then press “Add another account” for ${others > 1 ? `each of the other ${many(others)}` : 'the other one'}. If you don’t see that, go on. Claude has another way.`);
  }
  if (fromMicrosoft.length) connect.push(`Press Connect beside Microsoft 365. That covers ${list(fromMicrosoft.map(id => names[id]))}.`);
  if (connect.length) {
    if (business) connect.push('If a button is missing, whoever looks after your Claude plan has to turn it on first.');
    all.push({ title: `Connect ${fromGoogle.length ? fromMicrosoft.length ? 'Google and Microsoft' : 'Google' : 'Microsoft'}`, words: connect, links: [['Open Claude’s connections', 'https://claude.ai/customize/connectors']] });
  }
  all.push({ title: 'Open Claude and press send', words: ['Below the message box, choose “No repository”. It may be called “Start from scratch”.', 'Your message is already written, with everything you chose.'], open: true });
  const helper = google > 1 && work.length > 0 && business, share = google > 1 && fromGoogle.includes('calendar');
  if (helper) all.push({ later: true, title: `Connect your other ${others > 1 ? `${many(others)} accounts` : 'account'}`, words: [`Claude makes you a page that leads you through it, one account at a time.${share ? ' Your other calendars are part of it.' : ''} Do this on a computer.`] });
  else if (share) all.push({ later: true, title: `Share your other calendar${others > 1 ? 's' : ''}`, words: ['Claude makes you a page that shows what to press. Do this on a computer.'] });
  if (answers.reads.includes('texts')) all.push({ later: true, title: 'Switch on your texts', words: ['Sit down at the Mac that shows your messages. Claude gives you one line to paste, and then says what to press.'] });
  return all;
}
