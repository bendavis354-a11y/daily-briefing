/**
 * The page "Connect your other accounts": every press for {{NAME}}'s further Google accounts, with
 * the text to copy for each. It is published as a second private page while they are being
 * connected (the kit's setup/HANDOVER.md, prompts/help.md), and can go once that is done.
 *
 *   node src/helper/page.mjs                     writes dist/accounts.html
 *   node src/helper/page.mjs --calendars a@x,b@y also shows how to share these accounts' calendars
 *                                                with the main one
 *
 * Moving pictures (guide.js) show what to press where it is not obvious.
 *
 * It holds no key. The one that is typed in stays in the browser and goes into the copied text only.
 */
import '../trouble.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { repository } from '../health.mjs';
import { accounts, person } from '../person.mjs';
import { HELPER, helperReads } from '../sources.mjs';
import { helperText } from './text.mjs';

const beside = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
/** What to press on the screens of GitHub and Google. The words in ** ** are the ones on the button. */
const pictures = (repo, main) => ({
  choose: [
    { at: 'github.com/settings', say: 'At **Expiration** it should say **No expiration**. If not, choose it.', body: [{ t: 'h', x: 'New fine-grained personal access token' }, { t: 'field', x: 'Token name', v: 'Daily briefing accounts' }, { t: 'field', x: 'Expiration', type: 'No expiration' }] },
    { at: 'github.com/settings', say: 'At **Repository access**, choose **Only select repositories**.', body: [{ t: 'h', x: 'Repository access' }, { t: 'pick', x: 'Public repositories', on: 1 }, { t: 'pick', x: 'All repositories' }, { t: 'pick', x: 'Only select repositories', hit: 1 }] },
    { at: 'github.com/settings', say: `Open the list below it and choose **${repo.split('/')[1]}**.`, body: [{ t: 'h', x: 'Select repositories' }, { t: 'tick', x: repo, hit: 1 }] },
    { at: 'github.com/settings', say: 'At **Permissions**, find **Contents**. It should say **Read and write**. If it isn’t there, press **Add permissions** and tick it.', body: [{ t: 'h', x: 'Permissions' }, { t: 'row', x: 'Contents', b: 'Read-only', then: 'Read and write', hit: 1 }, { t: 'row', x: 'Metadata', b: 'Read-only' }] }
  ],
  make: [
    { at: 'github.com/settings', say: 'Go to the bottom and press the green button, **Generate token**. If it asks once more, press it again.', body: [{ t: 'p', x: '1 permission for 1 repository' }, { t: 'btn', x: 'Generate token', c: 'green', hit: 1 }] },
    { at: 'github.com/settings', say: 'Press the small copy sign beside the long key. GitHub shows it only this once.', body: [{ t: 'h', x: 'Your new key' }, { t: 'row', x: 'github_pat_11AB…', b: 'Copy', then: 'Copied', hit: 1 }] }
  ],
  paste: [
    { at: 'script.google.com', say: 'Click into the few words that stand there.', body: [{ t: 'code', x: 'function myFunction() {\n\n}', hit: 1 }] },
    { at: 'script.google.com', say: 'Select everything: **Command** and **A** on a Mac, **Ctrl** and **A** on other computers.', body: [{ t: 'code', x: 'function myFunction() {\n\n}' }, { t: 'keys', x: ['⌘ or Ctrl', 'A'], hit: 1 }] },
    { at: 'script.google.com', say: 'Paste: **Command** and **V**, or **Ctrl** and **V**. The old words are gone and a long text stands there.', body: [{ t: 'code', x: '// Sends this mailbox to my briefing' }, { t: 'keys', x: ['⌘ or Ctrl', 'V'], hit: 1 }] },
    { at: 'script.google.com', say: 'Press the small disk above the text, **Save**.', body: [{ t: 'btn', x: 'Save', hit: 1 }, { t: 'code', x: '// Sends this mailbox to my briefing' }] }
  ],
  allow: email => [
    { at: 'script.google.com', say: 'Press **Run**, above the text.', body: [{ t: 'btn', x: '▷ Run', hit: 1 }, { t: 'code', x: '// Sends this mailbox to my briefing' }] },
    { at: 'script.google.com', say: 'Google asks for your permission. Press **Review permissions**.', body: [{ t: 'h', x: 'Authorization required' }, { t: 'btn', x: 'Review permissions', c: 'blue', hit: 1 }] },
    { at: 'accounts.google.com', say: `Choose this account: **${email}**.`, body: [{ t: 'h', x: 'Choose an account' }, { t: 'row', x: email, hit: 1 }] },
    { at: 'accounts.google.com', say: 'Google may show a warning, because it does not know your own little script. Press the small word **Advanced**. Not “Back to safety”.', body: [{ t: 'h', x: 'Google hasn’t verified this app' }, { t: 'btn', x: 'Advanced', c: 'link', hit: 1 }, { t: 'btn', x: 'Back to safety', c: 'blue' }] },
    { at: 'accounts.google.com', say: 'A line appears below it. Press **Go to Untitled project (unsafe)**. It is the script you have just pasted.', body: [{ t: 'h', x: 'Google hasn’t verified this app' }, { t: 'btn', x: 'Go to Untitled project (unsafe)', c: 'link', hit: 1 }] },
    { at: 'accounts.google.com', say: 'If there are boxes, tick them all.', body: [{ t: 'h', x: 'Untitled project wants access' }, { t: 'tick', x: 'Select all', hit: 1 }, { t: 'btn', x: 'Continue', c: 'blue' }] },
    { at: 'accounts.google.com', say: 'Press **Continue**. It may say **Allow**.', body: [{ t: 'h', x: 'Untitled project wants access' }, { t: 'tick', x: 'Select all', on: 1 }, { t: 'btn', x: 'Continue', c: 'blue', hit: 1 }] }
  ],
  share: [
    { at: 'calendar.google.com', say: 'On the left, under **Settings for my calendars**, press the one with your name.', body: [{ t: 'p', x: 'Settings for my calendars' }, { t: 'row', x: 'Your name', hit: 1 }, { t: 'row', x: 'Birthdays' }] },
    { at: 'calendar.google.com', say: 'Go down to **Shared with** and press **Add people and groups**.', body: [{ t: 'h', x: 'Shared with' }, { t: 'btn', x: '+ Add people and groups', hit: 1 }] }
  ],
  add: [
    { at: 'calendar.google.com', say: `Paste or write **${main}**.`, body: [{ t: 'h', x: 'Share with specific people' }, { t: 'field', x: 'Email', type: main }] },
    { at: 'calendar.google.com', say: 'As permission, choose **Make changes to events**.', body: [{ t: 'field', x: 'Email', v: main }, { t: 'pick', x: 'See all event details', on: 1 }, { t: 'pick', x: 'Make changes to events', hit: 1 }] },
    { at: 'calendar.google.com', say: 'Press **Send**.', body: [{ t: 'field', x: 'Email', v: main }, { t: 'pick', x: 'Make changes to events', on: 1 }, { t: 'btn', x: 'Send', c: 'blue', hit: 1 }] }
  ],
  accept: [{ at: 'mail.google.com', say: 'Open the mail from Google Calendar and press **Add this calendar** in it.', body: [{ t: 'h', x: 'A calendar was shared with you' }, { t: 'btn', x: 'Add this calendar', c: 'blue', hit: 1 }] }]
});
const picture = scenes => `<div class="guide" data-scenes="${esc(JSON.stringify(scenes))}"></div>`;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Opens it in this Google account, or asks to sign in to it. */
const inAccount = (email, url) => `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(email)}&continue=${encodeURIComponent(url)}`;
export const keyLink = repo => `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Daily briefing accounts', description: 'Lets my other accounts send their mail to my briefing', target_name: repo.split('/')[0], expires_in: 'none', contents: 'write' })}`;

const out = (href, words) => `<p><a class="go" href="${esc(href)}" target="_blank" rel="noopener">${words}</a></p>`;
const steps = list => `<ol>${list.map(([title, body]) => `<li><div><h3>${title}</h3>${body}</div></li>`).join('')}</ol>`;

export function accountsPage({ helpers, calendars, main, repo }) {
  const parts = [], show = pictures(repo, main);
  if (helpers.length) parts.push(['Make a key', `<p class="lead">The key lets your other accounts put what they send in your private folder on GitHub. You make it once${helpers.length > 1 ? ', for all of them' : ''}. It opens this one folder and nothing else.</p>` + steps([
    ['Open the page for a new key', `${out(keyLink(repo), 'Open GitHub')}<p>Sign in if it asks. The name is filled in already. If it is not, write <b>Daily briefing accounts</b>.</p>`],
    ['Choose these three things', `${picture(show.choose)}<p>Some of it may be filled in already. Leave everything else as it is.</p>`],
    ['Make it and copy it', picture(show.make)],
    ['Paste it here', '<label for="key">Your key</label><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"><p class="said" id="key-said" role="status">It stays in this window. It is added to the text you copy below, and sent nowhere else.</p>']
  ])]);
  helpers.forEach((a, i) => parts.push([`Connect ${esc(a.email)}`, `<p class="lead">${esc(helperReads(a.reads))}</p>` + steps([
    ['Copy the text', `<p><button type="button" class="copy" data-text="${i}">Copy the text for ${esc(a.label)}</button></p><p class="said" role="status"></p><details><summary>See the text</summary><pre tabindex="0" id="text-${i}">${esc(helperText(a, repo))}</pre></details>`],
    ['Open an empty script in that account', `${out(inAccount(a.email, 'https://script.google.com/home/projects/create'), 'Open Google')}<p>At the top right it must say <b>${esc(a.email)}</b>. If Google shows a start page, press <b>New project</b>.</p>`],
    ['Put the text there', picture(show.paste)],
    ['Press Run', `${picture(show.allow(a.email))}<p class="small">Only do this for the text you copied from this page. A warning like this about anything else is a good reason to stop.</p>`],
    ['Wait for DONE', '<p>It appears below the text, with how many messages were sent. With a full mailbox this takes a few minutes. After that it works by itself, and you can close that page.</p><p class="small">If red words appear instead, they say what to do. If they do not, copy them to Claude. They never hold a mail.</p>']
  ])]));
  if (calendars.length) parts.push([calendars.length > 1 ? 'Share your other calendars' : `Share the calendar of ${esc(calendars[0])}`, `<p class="lead">Shared with your main account, ${calendars.length > 1 ? 'they show' : 'it shows'} on your briefing, and you can change ${calendars.length > 1 ? 'them' : 'it'} there too. ${calendars.length > 1 ? 'Do this for each of them' : 'You do this once'}, on a computer.</p>` + steps([
    ['Open its settings', `${calendars.map(c => out(inAccount(c, 'https://calendar.google.com/calendar/u/0/r/settings'), `Open Calendar for ${esc(c)}`)).join('')}${picture(show.share)}`],
    ['Add your main account', `${picture(show.add)}<p>The address: <b>${esc(main)}</b> <button type="button" class="alt" data-copy="${esc(main)}">Copy it</button></p><p class="small">If that is not offered, your company does not allow it. Tell Claude “I can’t share it”, and it is read another way.</p>`],
    ['Accept it in your main account', `${out(inAccount(main, 'https://mail.google.com/mail/'), `Open the mail of ${esc(main)}`)}${picture(show.accept)}`]
  ])]);
  const last = parts.length;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Connect your other accounts</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<style>:root{color-scheme:light;--ink:#1d1d1f;--soft:#6e6e73;--blue:#0071e3;--link:#0066cc;--grey:#f5f5f7;--line:#d2d2d7}
*{box-sizing:border-box;min-width:0}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--grey);color:var(--ink);font:17px/1.47 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;letter-spacing:-.012em;-webkit-font-smoothing:antialiased;overflow-x:clip}
h1,h2,h3,p,ol,ul,dl,dd{margin:0;padding:0}h1,h2,h3{font-weight:600;overflow-wrap:anywhere;text-wrap:balance}h1{font-size:clamp(34px,6vw,52px);line-height:1.07;letter-spacing:-.03em}h2{font-size:24px;line-height:1.2;letter-spacing:-.02em}h3{font-size:19px;line-height:1.3;letter-spacing:-.016em;margin-bottom:6px}
.in{max-width:760px;margin:auto;padding:0 20px}header{text-align:center;padding:clamp(48px,8vw,88px) 0 clamp(28px,5vw,44px)}header p{color:var(--soft);font-size:21px;line-height:1.38;margin:14px auto 0;max-width:30em}
a{color:var(--link)}main{display:grid;gap:14px}details.part{background:#fff;border-radius:24px}.part>summary{display:flex;align-items:center;gap:16px;padding:22px clamp(20px,4vw,32px);min-height:76px;list-style:none;color:var(--ink)}summary::-webkit-details-marker{display:none}
.no{flex:none;width:34px;height:34px;border-radius:50%;background:var(--grey);display:grid;place-items:center;font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}.part[open] .no{background:var(--blue);color:#fff}.part.ok .no{background:#34c759;color:transparent;position:relative}.part.ok .no::after{content:"";position:absolute;width:8px;height:14px;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:translateY(-2px) rotate(45deg)}
.body{padding:0 clamp(20px,4vw,32px) 32px}.lead{color:var(--soft);margin-bottom:28px}.body>ol{list-style:none;display:grid;border-top:1px solid var(--line)}.body>ol>li{padding:24px 0;border-bottom:1px solid var(--line);display:grid;gap:12px}.body>ol>li>div{display:grid;gap:12px;justify-items:start}.body p,.body dl,.body ul{color:var(--soft);max-width:36em}.body b{color:var(--ink);font-weight:600}h3{color:var(--ink)}
ul{padding-left:20px;display:grid;gap:8px}dl{display:grid;gap:12px;width:100%}dt{color:var(--ink);font-weight:600}.small{font-size:15px}
button,.go{font:inherit;letter-spacing:inherit;font-weight:500;min-height:46px;padding:10px 24px;border:0;border-radius:99px;background:var(--blue);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;overflow-wrap:anywhere}button:hover,.go:hover{background:#0077ed}button.alt{min-height:36px;padding:4px 16px;background:var(--grey);color:var(--link);font-size:15px;margin-left:6px}.next{margin-top:28px;background:var(--ink)}.next:hover{background:#000}
:is(button,a,summary,input,pre):focus-visible{outline:3px solid #0071e380;outline-offset:3px;border-radius:14px}:is(button,.go):focus-visible{border-radius:99px}label{font-weight:600}input{font:inherit;width:100%;min-height:50px;padding:8px 16px;border:1px solid #86868b;border-radius:12px;background:#fff;color:var(--ink)}
.said{color:var(--ink)!important;font-weight:500}.said:empty{display:none}summary{cursor:pointer}.body summary{color:var(--link);min-height:44px;display:flex;align-items:center}li details{width:100%}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--grey);border-radius:14px;padding:16px;font:13px/1.5 ui-monospace,Menlo,monospace;max-height:360px;overflow:auto;margin:0}
footer.in{text-align:center;padding:clamp(48px,8vw,80px) 20px}footer p{color:var(--soft);margin-top:10px}.safe{margin-top:14px}.safe summary{color:var(--ink)}@media(max-width:560px){button:not(.alt):not(.g button),.go{width:100%}.body p:has(>.go),.body p:has(>.copy){width:100%}.body p .go+.go{margin-top:10px}}
.body>ol>li>div>*{max-width:100%}.guide{width:100%}
${beside('guide.css')}</style></head><body>
<header><div class="in"><h1>Connect your other accounts.</h1><p>${last > 1 ? `${last} short parts, one after the other` : 'One short part'}. A computer is easiest.</p></div></header>
<main class="in">
${parts.map(([title, body], i) => `<details class="part" id="part-${i + 1}" open><summary aria-label="Part ${i + 1} of ${last}: ${title}"><span class="no">${i + 1}</span><h2>${title}</h2></summary><div class="body">${body}<button type="button" class="next">${i + 1 < last ? `Done. Next: ${parts[i + 1][0][0].toLowerCase()}${parts[i + 1][0].slice(1)}` : 'Done'}</button></div></details>`).join('\n')}
${helpers.length ? `<details class="part safe"><summary><h2>Is this safe?</h2></summary><div class="body"><p><b>${esc(HELPER.safe)}</b></p><br>${helpers.some(a => a.reads.includes('mail')) ? `<p>${esc(HELPER.needs)}</p><br>` : ''}<p>The key stands in your own script, in your own Google account, and opens only your briefing’s folder. To stop, tell Claude. Within an hour the script takes away what it sent and switches itself off.</p></div></details>` : ''}
</main>
<footer class="in"><h2 id="end">When you’re done, tell Claude.</h2><p>Go back to the conversation and write “done”. Claude checks that everything arrived.</p></footer>
<script>{
${beside('guide.js').replace(/^\/\*\*[\s\S]*?\*\/\n/, '')}
for(const g of document.querySelectorAll('.guide'))g.replaceWith(makeGuide(JSON.parse(g.dataset.scenes)));
const parts=[...document.querySelectorAll('.part[id]')],calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
parts.slice(1).forEach(p=>{p.open=false});
document.addEventListener('click',e=>{const b=e.target.closest('.next');if(!b)return;const p=b.closest('.part'),n=parts[parts.indexOf(p)+1];p.classList.add('ok');p.open=false;if(n)n.open=true;(n||document.getElementById('end')).scrollIntoView({behavior:calm?'auto':'smooth',block:n?'start':'center'});if(n)n.querySelector('summary').focus({preventScroll:true})});
const key=document.getElementById('key'),good=()=>/^(github_pat_|gh[a-z]_)\\w{20,}$/.test(key.value.trim()),note=document.getElementById('key-said'),stays='It stays in this window. It is added to the text you copy below, and sent nowhere else.';
if(key)key.addEventListener('input',()=>{note.textContent=good()?'That looks right.':key.value.trim()?'This does not look like the whole key. It starts with github_pat_.':stays});
const put=async(text,say,done)=>{try{await navigator.clipboard.writeText(text);say(done)}catch(e){const box=document.createElement('textarea');box.value=text;box.style.cssText='position:fixed;opacity:0';document.body.append(box);box.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}box.remove();say(ok?done:'That could not be copied. Open “See the text”, select all of it and copy it.')}};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.classList.contains('next')||b.closest('.g'))return;
if(b.dataset.copy){const was=b.textContent;put(b.dataset.copy,t=>{b.textContent=t;setTimeout(()=>{b.textContent=was},2500)},'Copied');return}
const said=b.closest('li').querySelector('.said'),say=t=>{said.textContent=t};
if(!good()){say('First make the key in part 1 and paste it there.');parts[0].open=true;key.scrollIntoView({block:'center'});key.focus({preventScroll:true});return}
put(document.getElementById('text-'+b.dataset.text).textContent.replace('PASTE THE KEY HERE',key.value.trim()),say,'Copied, with your key in it.')});
}</script></body></html>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--calendars'), calendars = at < 0 ? [] : process.argv[at + 1].split(',').map(s => s.trim().toLowerCase());
  const wrong = calendars.filter(c => !accounts.slice(1).some(a => a.email.toLowerCase() === c));
  const helpers = accounts.filter(a => a.through === 'helper' && a.reads.length);
  if (wrong.length || (!helpers.length && !calendars.length)) { console.error(wrong.length ? `Not among "accounts" in person.json: ${wrong.join(', ')}` : 'No account needs this page: none in person.json is read "through" the helper.'); process.exit(1); }
  if (!repository) { console.error('This has to run in their own repository on GitHub: the text names it.'); process.exit(1); }
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/accounts.html', accountsPage({ helpers, calendars, main: person.email, repo: repository }));
  console.log(`dist/accounts.html is ready, for ${[...new Set([...helpers.map(a => a.email), ...calendars])].join(', ')}.`);
}
