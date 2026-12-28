/**
 * Checks for the links beside a story, task, project or event, and for suggested replies.
 * Run: node src/links.test.mjs
 */
import assert from 'node:assert';
import { rehearse } from '../examples/rehearsal/run.mjs';
import { HS, brief, updateBrief } from '../examples/rehearsal/day.mjs';
import { appOf, attachedTo, bestLinks, linkLabel, linkOut, linksInEvent, linksInMail, linksInText, sameLink, unwrap } from './links.mjs';
import { buildRefs } from './refs.mjs';
import { resolveStories } from './stories.mjs';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const has = (text, re) => assert.ok(re.test(text), `Expected ${re}`);
const DOC = 'https://docs.google.com/document/d/1MadeUpDocument000000/edit';

// ── what is found, and what it is called ─────────────────────────────────────
check('software is known by its address, also a customer’s own one', () => {
  const app = (...a) => appOf(...a).app;
  assert.deepStrictEqual([app(DOC), app('https://app.procore.com/1/project/rfi/12'), app('https://acme.sharepoint.com/x'), app('https://us02web.zoom.us/j/1'), app('https://hillside.example/a')], ['Google Doc', 'Procore', 'SharePoint', 'Zoom', '']);
  assert.deepStrictEqual([app('https://notprocore.com/x'), app('https://procore.com.evil.example/x'), app('nonsense')], ['', '', ''], 'a name that only looks like it is not');
});
check('a mailing service’s counting address is named after who sent it', () => {
  const [l] = linksInMail({ from: 'Procore <no-reply@us02.procore.com>', html: '<a href="https://u123.ct.sendgrid.net/ls/click?upn=abc">View RFI #12: Footing depth</a>' });
  assert.deepStrictEqual([l.app, linkLabel(l)], ['Procore', 'View RFI #12: Footing depth (Procore)']);
});
check('a sender who claims to be a bank or a signing service does not name the link', () => {
  const app = (url, from) => linksInMail({ from, html: `<a href="${url}">Review document</a>` })[0].app;
  assert.deepStrictEqual([app('https://pay.example/x', 'service@paypal.com'), app('https://sign.example/x', 'dse@docusign.net'), app('https://na3.docusign.net/x', 'a@x.example')], ['', '', 'DocuSign']);
});
check('what nobody opens for the work is left out', () => {
  const html = `<a href="${DOC}">Site plan</a> <a href="https://x.example/unsubscribe?u=1">here</a> <a href="https://x.example/p?id=1">Manage preferences</a> <a href="https://www.facebook.com/us">Follow</a>
    <a href="https://x.example/">Our site</a> <a href="https://x.example/logo.png">logo</a> <a href="mailto:a@x.example">a@x.example</a> <a href="javascript:alert(1)">x</a>`;
  assert.deepStrictEqual(linksInMail({ html, from: 'a@x.example' }).map(l => l.title), ['Site plan']);
});
check('links in the message quoted below a reply belong to that message; a forward keeps its own', () => {
  const quote = `<div class="gmail_quote">On Monday Lena wrote: <a href="${DOC}">Old plan</a></div>`;
  assert.deepStrictEqual(linksInMail({ html: `<p>Thanks!</p>${quote}` }), []);
  assert.strictEqual(linksInMail({ html: `<p>See below</p><div class="gmail_quote">---------- Forwarded message ---------<a href="${DOC}">Old plan</a></div>` }).length, 1);
});
check('the same file from two emails is one link, and keeps the better name', () => {
  assert.strictEqual(sameLink(`${DOC}?usp=sharing`), sameLink('https://docs.google.com/document/d/1MadeUpDocument000000/view#heading=1'));
  const links = linksInMail({ html: `<a href="${DOC}">${DOC}</a> <a href="${DOC}?usp=sharing">Planting plan</a>` });
  assert.deepStrictEqual(links.map(l => l.title), ['Planting plan']);
  assert.strictEqual(sameLink('https://a.example/x?utm_source=mail&id=3'), sameLink('https://a.example/x?id=3'));
});
check('wrapped addresses are unwrapped', () => {
  assert.strictEqual(unwrap(`https://nam02.safelinks.protection.outlook.com/?url=${encodeURIComponent(DOC)}&data=05`), DOC);
  assert.strictEqual(unwrap(`https://www.google.com/url?q=${encodeURIComponent(DOC)}&sa=D`), DOC);
  assert.strictEqual(unwrap('https://urldefense.com/v3/__https://app.procore.com/rfi/12__;!!abc$'), 'https://app.procore.com/rfi/12');
});
check('links in plain text lose the full stop after them', () => assert.deepStrictEqual(linksInText('Look: https://hillside.example/track/1042. Thanks').map(l => [l.url, linkLabel(l)]), [['https://hillside.example/track/1042', 'hillside.example']]));
check('an event has its call, its files and the links in its notes', () => {
  const links = linksInEvent({ hangoutLink: 'https://meet.google.com/abc-defg-hij', attachments: [{ fileUrl: DOC, title: 'Agenda' }], description: 'Sign up <a href="https://a.example/form">here</a>' });
  assert.deepStrictEqual(links.map(linkLabel), ['Join on Google Meet', 'Agenda (Google Doc)', 'a.example']);
});
check('without being told, a file or software page is offered, never just any web page', () => {
  const m = html => ({ links: linksInMail({ html, from: 'a@x.example' }) });
  assert.deepStrictEqual(bestLinks([m(`<a href="${DOC}">Plan</a>`), m('<a href="https://a.example/news">News</a>')], () => HS).map(l => [l.title, l.account]), [['Plan', HS]]);
  assert.match(linkOut({ url: DOC, title: 'Plan', app: 'Google Doc', kind: 'file', account: HS }).href, /AccountChooser\?Email=ben%40heartspring/);
});
check('logos and calendar notices are not called attachments', () => assert.deepStrictEqual(attachedTo([{ attachments: ['plan.pdf', 'image001.png', 'invite.ics'] }]), ['plan.pdf']));

// ── what the brief may say about them ────────────────────────────────────────
const at = s => Date.parse(`${s}:00-04:00`);
const mail = (id, from, when, body, links = []) => ({ rfcMessageId: `<${id}>`, gmailMessageId: id, sourceAccount: HS, from, body, links, internalDate: at(when), fromMe: from === HS, subject: 'Plan' });
const asked = mail('a1', 'Lena <lena@n.example>', '2027-03-15T09:00', 'Is this plan right?', linksInMail({ html: `<a href="${DOC}">Plan</a> <a href="https://n.example/prices">Prices</a>` }));
const evidenceOf = messages => ({ now: '2027-03-15T21:00:00Z', ...buildRefs({ conversations: [{ conversationKey: '<a1>', aliases: ['<a1>'], others: ['lena@n.example'], latestMessage: { subject: 'Plan', internalDate: 3 }, messages }], benEmails: [HS] }) });
const run = (item, evidence = evidenceOf([asked]), step = {}) => {
  const b = { items: [{ id: 'x', title: 'X', development: 'D', status: 'action_required', conversationKeys: ['<a1>'], steps: [{ id: 's', text: 'Answer Lena', from: 'e1', ...step }], ...item }] };
  const out = resolveStories(b, evidence, [{ names: ['<a1>'], links: { viewThreadAccount: HS, viewThreadId: 't1', best: bestLinks([asked]) } }]);
  return { ...out, story: b.items[0].story, step: b.items[0].story.steps[0] };
};
check('left alone, a step opens the file its message links to, and the story does not repeat it', () => {
  const { errors, step, story } = run({});
  assert.deepStrictEqual([errors, step.links.map(l => l.label), story.links], [[], ['Plan (Google Doc)'], []]);
});
check('Claude can choose another link, or none', () => {
  assert.deepStrictEqual(run({ links: [] }, undefined, { links: ['l2'] }).step.links.map(l => l.label), ['Prices']);
  assert.deepStrictEqual(run({ links: [] }, undefined, { links: [] }).step.links, []);
});
check('an address nobody sent cannot get on the page', () => {
  assert.match(run({ links: ['https://evil.example'] }).errors.join(), /"https:\/\/evil\.example" is not one of the names/);
  assert.match(run({ links: ['e1'] }).errors.join(), /"e1" is a email, but this needs link/);
});
check('a suggested reply names the message it answers, and is refused once he has answered', () => {
  const reply = { to: 'e1', text: 'Yes, it is right.' };
  const { errors, step } = run({}, undefined, { reply });
  assert.deepStrictEqual([errors, step.reply.who, step.reply.label], [[], 'Lena', 'Email from Lena, today 9 AM']);
  const answered = evidenceOf([asked, mail('a2', HS, '2027-03-15T10:00', 'Yes.')]);
  assert.match(run({}, answered, { checkedReply: true, reply }).errors.join(), /Ben has answered today 10 AM: "Yes\."/);
  assert.match(run({}, answered, { checkedReply: true, reply: { ...reply, to: 'e2' } }).errors.join(), /was written by Ben/);
  assert.match(run({}, undefined, { reply: { to: 'e1', text: ' ' } }).errors.join(), /missing "text"/);
});

// ── a whole made-up day, and the next ────────────────────────────────────────
const day = rehearse({ update: updateBrief, days: [{ now: '2027-03-16T11:00:00Z', write: () => ({ bottomLine: 'Quiet.', items: [{ id: 'county-grant', title: 'County soil grant', status: 'awaiting_reply', development: 'No word yet.', account: HS, conversationKeys: ['<grant-1@mail.example>'] }] }) }] });
check('Claude sees each link under a short name', () => {
  has(day.digest, /\[links: l\d+ Seed fund budget \(Google Sheet\)\]/);
  has(day.digest, /Photos from the barn raising[\s\S]*\[links: l\d+ \(Google Photos\) photos\.app\.goo\.gl\/MadeUpBarn\]/);
  assert.ok(!/unsubscribe/i.test(day.digest.match(/\[links:[^\]]*\]/g).join()));
});
const story = (page, title) => page.slice(page.indexOf(`>${title}</button>`)).split('</article>')[0];
check('the file is beside its step, the attachment beside the email, the call in the week', () => {
  has(story(day.page, 'Board vote on the seed fund'), /step-more"><a class="open-link" href="[^"]*1MadeUpSeedFundBudget00[^"]*"[^>]*>(?:(?!<\/a>).)*Seed fund budget \(Google Sheet\)/);
  has(story(day.page, 'Greenhouse plastic order'), /Attached to the email: Greenhouse quote\.pdf/);
  has(day.page, /<h3>Greenhouse planning call<\/h3>(?:(?!<h3>)[\s\S])*Join on Google Meet/);
});
check('a task that only the scan knows has its file too', () => has(day.page, /data-task-id="todo-gthread%3Aben\.sample%40gmail\.com%3Aphotos"(?:(?!<\/li>)[\s\S])*Google Photos/));
check('the reply waits folded, with the blanks pointed out and nothing to send it with', () => {
  const s = story(day.page, 'Greenhouse plastic order');
  has(s, /Suggest a reply<\/button><div class="reply" id="reply-\d+" hidden>[\s\S]*We would like the \[4-year or 1-year\] plastic[\s\S]*Copy it[\s\S]*Fill in what stands in \[brackets\]\. Nothing is sent from here/);
  assert.ok(!/mailto:/.test(day.page));
});
check('a project gathers the files of its mail, and keeps them', () => {
  has(day.page, /data-project-page="greenhouse"/);
  const p = day.state.projects.list.find(x => x.id === 'greenhouse');
  assert.ok(Array.isArray(p.links));
});
check('a day later, the open task still has its file', () => has(day.days[0].page, /barn raising<\/span>(?:(?!<\/li>)[\s\S])*href="https:\/\/photos\.app\.goo\.gl\/MadeUpBarn"/));
check('links and a reply stay when an update does not mention them', () => {
  const write = ref => { const b = brief(ref), lime = b.otherActions.find(a => a.id === 'lime'); lime.reply = { to: ref('Your results are ready'), text: 'Hi Nadia,\n\n[Yes or no], thank you.' }; return b; };
  const { updated } = rehearse({ write, update: updateBrief });
  has(updated, /Hi Nadia,\n\n\[Yes or no\], thank you\./); has(updated, /Soil results \(Google Drive\)/);
});

console.log(`\n${passed} checks passed.`);
