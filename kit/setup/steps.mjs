/**
 * What the setup page makes of the three answers: the words for Claude, and the steps for this
 * person and no others. page.mjs puts this file into the page as it stands, so it uses nothing
 * from outside.
 *
 * answers: { plan: 'personal' | 'business', fresh: no Claude yet, google: 0–9, mail: their Google addresses,
 *            microsoft: 0 | 1, reads: ids of sources.mjs }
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
- Google accounts: ${answers.google}${answers.mail?.length ? `, the one I use most first: ${answers.mail.join(', ')}` : ''}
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

/** What whoever looks after a business plan has to switch on, to send to them. */
export const forOwner = (answers, names) => `Could you switch on two things for our Claude plan? It lets me have a private daily briefing.
1. At https://claude.ai/admin-settings/connectors : add ${list(['GitHub', ...has(answers, GOOGLE).map(id => names[id]), ...(has(answers, MICROSOFT).length ? ['Microsoft 365'] : [])])}.
2. At https://claude.ai/admin-settings/capabilities : under Remote sessions, switch on Scheduled tasks.
Thank you!`;

/** Their steps: { title, words, links: [[name, address]], guide: name in guides.mjs, copy: [button, text], open, later }. `open` is the one that opens Claude. */
export function steps(answers, names) {
  const { plan, google } = answers, business = plan === 'business', others = google - 1;
  const fromGoogle = has(answers, GOOGLE), fromMicrosoft = has(answers, MICROSOFT), work = has(answers, ['mail', 'drive']);
  const all = [];
  if (answers.fresh) all.push({ title: 'Get Claude', guide: 'claude', words: ['Claude is the assistant that writes your briefing. Pro is enough to start with.'], links: [['Get Claude Pro', 'https://claude.ai/login?plan=pro'], ['Compare plans and prices', 'https://claude.com/pricing']] });
  if (business) all.push({ title: 'Have two things switched on', guide: 'owner', words: ['Someone looks after your group’s Claude plan. Is that you? The picture shows what to press, once. Is it someone else? Send them this message.'], links: [['Open the connections', 'https://claude.ai/admin-settings/connectors'], ['Open the capabilities', 'https://claude.ai/admin-settings/capabilities']], copy: ['Copy the message for them', forOwner(answers, names)] });
  all.push(
    { title: 'Make a free GitHub account', guide: 'signup', words: ['Your briefing keeps its memory there, in a folder only you can open. You have an account already? Press Done.'], links: [['Open GitHub', 'https://github.com/signup']] },
    { title: 'Connect GitHub to Claude', guide: 'github', words: ['Two buttons. Press them in this order.'], links: [['1. Connect', 'https://claude.ai/connect-github'], ['2. Let it in', 'https://github.com/apps/claude/installations/new']] });
  const connect = [];
  if (google > 1 && work.length) connect.push(business
    ? `Only the account you use most. A business plan holds one Google account, so your other${others > 1 ? 's come' : ' one comes'} later.`
    : `The account you use most first, then the other${others > 1 ? 's' : ' one'}.`);
  if (business) connect.push('A button is missing? Then step 1 isn’t done yet.');
  if (fromGoogle.length || fromMicrosoft.length) all.push({ title: `Connect ${fromGoogle.length ? fromMicrosoft.length ? 'Google and Microsoft' : 'Google' : 'Microsoft'}`, guide: 'connect', words: connect, links: [['Open Claude’s connections', 'https://claude.ai/customize/connectors']] });
  all.push({ title: 'Open Claude and press send', guide: 'start', words: ['Your message is already written, with everything you chose. From here Claude does the work.'], open: true });
  const helper = google > 1 && work.length > 0 && business, share = google > 1 && fromGoogle.includes('calendar');
  if (helper) all.push({ later: true, title: `Connect your other ${others > 1 ? `${many(others)} accounts` : 'account'}`, words: [`Claude makes you a page of your own for this. It has moving pictures like these, one account at a time.${share ? ' Your other calendars are part of it.' : ''} Do it on a computer.`] });
  else if (share) all.push({ later: true, title: `Share your other calendar${others > 1 ? 's' : ''}`, words: ['Claude makes you a page of your own for this, with moving pictures like these. Do it on a computer.'] });
  if (answers.reads.includes('texts')) all.push({ later: true, title: 'Switch on your texts', guide: 'texts', words: ['Do this at the Mac that shows your messages. Claude gives you one line to copy.'] });
  return all;
}
