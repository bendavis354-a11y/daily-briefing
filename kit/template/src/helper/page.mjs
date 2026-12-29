/**
 * The page "Connect your other accounts": every press for {{NAME}}'s further Google accounts, with
 * the text to copy for each. It is published as a second private page while they are being
 * connected (the kit's setup/HANDOVER.md, prompts/help.md), and can go once that is done.
 *
 *   node src/helper/page.mjs                     writes dist/accounts.html
 *   node src/helper/page.mjs --calendars a@x,b@y also shows how to share these accounts' calendars
 *                                                with the main one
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

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Opens it in this Google account, or asks to sign in to it. */
const inAccount = (email, url) => `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(email)}&continue=${encodeURIComponent(url)}`;
export const keyLink = repo => `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Daily briefing accounts', description: 'Lets my other accounts send their mail to my briefing', target_name: repo.split('/')[0], expires_in: 'none', contents: 'write' })}`;

const out = (href, words) => `<p><a class="go" href="${esc(href)}" target="_blank" rel="noopener">${words}</a></p>`;
const steps = list => `<ol>${list.map(([title, body]) => `<li><div><h3>${title}</h3>${body}</div></li>`).join('')}</ol>`;

export function accountsPage({ helpers, calendars, main, repo }) {
  const parts = [];
  if (helpers.length) parts.push(['Make a key', `<p class="lead">The key lets your other accounts put what they send in your private folder on GitHub. You make it once${helpers.length > 1 ? ', for all of them' : ''}. It opens this one folder and nothing else.</p>` + steps([
    ['Open the page for a new key', `${out(keyLink(repo), 'Open GitHub')}<p>Sign in if it asks. The name is filled in already. If it is not, write <b>Daily briefing accounts</b>.</p>`],
    ['Choose these three things', `<dl><dt>Expiration</dt><dd>Choose <b>No expiration</b>, so that you never have to renew it.</dd><dt>Repository access</dt><dd>Choose <b>Only select repositories</b>, then <b>${esc(repo.split('/')[1])}</b>.</dd><dt>Permissions</dt><dd>Find <b>Contents</b> and set it to <b>Read and write</b>. You may have to press <b>Add permissions</b> first. Leave the rest as it is.</dd></dl>`],
    ['Make it and copy it', '<p>Press <b>Generate token</b> at the bottom, and once more if it asks. Then press the copy sign beside the long key.</p>'],
    ['Paste it here', '<label for="key">Your key</label><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"><p class="said" id="key-said" role="status">It stays in this window. It is added to the text you copy below, and sent nowhere else.</p>']
  ])]);
  helpers.forEach((a, i) => parts.push([`Connect ${esc(a.email)}`, `<p class="lead">${esc(helperReads(a.reads))}</p>` + steps([
    ['Copy the text', `<p><button type="button" class="copy" data-text="${i}">Copy the text for ${esc(a.label)}</button></p><p class="said" role="status"></p><details><summary>See the text</summary><pre tabindex="0" id="text-${i}">${esc(helperText(a, repo))}</pre></details>`],
    ['Open an empty script in that account', `${out(inAccount(a.email, 'https://script.google.com/home/projects/create'), 'Open Google')}<p>At the top right it must say <b>${esc(a.email)}</b>. If Google shows a start page, press <b>New project</b>.</p>`],
    ['Put the text there', '<p>Click into the few words that stand there. Select them all (Command+A on a Mac, Ctrl+A elsewhere) and paste. Then press the save sign above, the small disk.</p>'],
    ['Press Run', '<p><b>Run</b> is above the text. Google now asks for your permission:</p><ul><li>Press <b>Review permissions</b> and choose this account.</li><li>Google may say that it <b>hasn’t verified this app</b>. That is because the script is your own. Press <b>Advanced</b>, then <b>Go to Untitled project</b>.</li><li>If there are boxes to tick, tick them all. Press <b>Continue</b> or <b>Allow</b>.</li></ul>'],
    ['Wait for DONE', '<p>It appears below the text, with how many messages were sent. With a full mailbox this takes a few minutes. After that it works by itself, and you can close that page.</p><p class="small">If red words appear instead, they say what to do. If they do not, copy them to Claude. They never hold a mail.</p>']
  ])]));
  if (calendars.length) parts.push([calendars.length > 1 ? 'Share your other calendars' : `Share the calendar of ${esc(calendars[0])}`, `<p class="lead">Shared with your main account, ${calendars.length > 1 ? 'they show' : 'it shows'} on your briefing, and you can change ${calendars.length > 1 ? 'them' : 'it'} there too. ${calendars.length > 1 ? 'Do this for each of them' : 'You do this once'}, on a computer.</p>` + steps([
    ['Open its settings', `${calendars.map(c => out(inAccount(c, 'https://calendar.google.com/calendar/u/0/r/settings'), `Open Calendar for ${esc(c)}`)).join('')}<p>On the left, under <b>Settings for my calendars</b>, press the one with your name.</p>`],
    ['Add your main account', `<p>Find <b>Shared with</b> and press <b>Add people and groups</b>. Write <b>${esc(main)}</b> <button type="button" class="alt" data-copy="${esc(main)}">Copy it</button></p><p>As permission choose <b>Make changes to events</b>. Press <b>Send</b>.</p><p class="small">If that is not offered, your company does not allow it. Tell Claude “I can’t share it”, and it is read another way.</p>`],
    ['Accept it in your main account', `${out(inAccount(main, 'https://mail.google.com/mail/'), `Open the mail of ${esc(main)}`)}<p>Google has sent a mail there. Press <b>Add this calendar</b> in it.</p>`]
  ])]);
  const font = fs.readFileSync(new URL('../../assets/schibsted-grotesk.woff2', import.meta.url)).toString('base64');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Connect your other accounts</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<style>@font-face{font-family:'Schibsted Grotesk';font-weight:400 900;src:url(data:font/woff2;base64,${font}) format('woff2')}
:root{color-scheme:light dark;--sage:light-dark(#e3e8d9,#1f2a1c);--paper:light-dark(#faf7ec,#161c14);--card:light-dark(#fff,#243021);--ink:light-dark(#2b3622,#eef0e2);--soft:light-dark(#59634d,#b3bda3);--slate:light-dark(#3f617a,#8fb6d2);--fill:#46667f;--go:light-dark(#2b3622,#e9edd9);--goink:light-dark(#faf7ec,#1b2417);--line:color-mix(in srgb,var(--soft) 40%,transparent)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 'Schibsted Grotesk',system-ui,sans-serif;overflow-x:clip}
.in{max-width:820px;margin:auto;padding:0 max(5vw,16px)}header{background:var(--sage);padding:clamp(28px,5vw,52px) 0}h1{font-size:clamp(30px,5vw,42px);line-height:1.08;font-weight:600;letter-spacing:-.02em;margin:0 0 14px;text-wrap:balance}
h2{font-size:26px;line-height:1.2;margin:0 0 10px;overflow-wrap:anywhere}h3{font-size:19px;margin:0 0 6px}p{margin:0 0 12px;max-width:62ch}p:last-child{margin-bottom:0}.lead{margin-bottom:24px}.small{font-size:15px;color:var(--soft)}
section{padding:36px 0;border-top:1px solid var(--line)}section:first-of-type{border:0}.part{font-weight:600;color:var(--slate);margin:0 0 4px}
nav ol{margin:18px 0 0;padding:0 0 0 22px}nav li{padding:2px 0;overflow-wrap:anywhere}a{color:var(--slate);text-underline-offset:3px;font-weight:600}
section ol{list-style:none;counter-reset:s;margin:0;padding:0;display:grid;gap:26px}section ol>li{counter-increment:s;display:grid;grid-template-columns:40px minmax(0,1fr);gap:16px}section ol>li::before{content:counter(s);width:40px;height:40px;border-radius:50%;background:var(--fill);color:#fff;font-weight:700;display:grid;place-items:center}
ul{margin:0;padding:0 0 0 20px}ul li{margin:0 0 8px}dl{margin:0;display:grid;gap:10px}dt{font-weight:700}dd{margin:0}
button,.go{font:inherit;font-weight:700;min-height:50px;padding:10px 22px;border:0;border-radius:6px;background:var(--go);color:var(--goink);cursor:pointer;display:inline-grid;place-items:center;text-decoration:none;text-align:center;overflow-wrap:anywhere}button.alt{min-height:36px;padding:4px 14px;background:none;color:var(--ink);border:1.5px solid var(--soft);font-size:15px}
:is(button,a,summary,input,pre):focus-visible{outline:3px solid var(--slate);outline-offset:3px}label{font-weight:600;display:block;margin:0 0 6px}input{font:inherit;width:100%;min-height:50px;padding:8px 14px;border:1.5px solid var(--soft);border-radius:6px;background:var(--card);color:var(--ink);margin:0 0 8px}
.said{font-weight:600;color:var(--slate)}.said:empty{display:none}summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600;color:var(--slate)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:16px;font:13px/1.5 ui-monospace,Menlo,monospace;max-height:360px;overflow:auto;margin:0}
.end{background:var(--sage)}@media(max-width:560px){section ol>li{grid-template-columns:minmax(0,1fr);gap:8px}button:not(.alt),.go{width:100%}}
</style></head><body>
<header><div class="in"><h1>Connect your other accounts</h1><p>${parts.length > 1 ? `${parts.length} parts, one after the other` : 'One part'}. A computer is easiest. Keep this page open and come back to it after each press.</p>
${parts.length > 1 ? `<nav aria-label="Parts"><ol>${parts.map(([title], i) => `<li><a href="#part-${i + 1}">${title}</a></li>`).join('')}</ol></nav>` : ''}</div></header>
<main class="in">
${parts.map(([title, body], i) => `<section id="part-${i + 1}"><p class="part">Part ${i + 1} of ${parts.length}</p><h2>${title}</h2>${body}</section>`).join('\n')}
${helpers.length ? `<section><h2>Is this safe?</h2><p><b>${esc(HELPER.safe)}</b></p>${helpers.some(a => a.reads.includes('mail')) ? `<p>${esc(HELPER.needs)}</p>` : ''}<p>The key stands in your own script, in your own Google account, and opens only your briefing’s folder. To stop, tell Claude. Within an hour the script takes away what it sent and switches itself off.</p></section>` : ''}
</main>
<section class="end"><div class="in"><h2>All done?</h2><p>Go back to Claude and write <b>done</b>. Claude looks whether everything arrived.</p></div></section>
<script>{
const key=document.getElementById('key'),good=()=>/^(github_pat_|gh[a-z]_)\\w{20,}$/.test(key.value.trim()),note=document.getElementById('key-said');
if(key)key.addEventListener('input',()=>{note.textContent=good()?'That looks right. Go on with the next part.':key.value.trim()?'This does not look like the whole key. It starts with github_pat_.':'It stays in this window. It is added to the text you copy below, and sent nowhere else.'});
const put=async(text,say,done)=>{try{await navigator.clipboard.writeText(text);say(done)}catch(e){const box=document.createElement('textarea');box.value=text;box.style.cssText='position:fixed;opacity:0';document.body.append(box);box.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}box.remove();say(ok?done:'That could not be copied. Open “See the text”, select all of it and copy it.')}};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
if(b.dataset.copy){const was=b.textContent;put(b.dataset.copy,t=>{b.textContent=t;setTimeout(()=>{b.textContent=was},2500)},'Copied');return}
const said=b.closest('li').querySelector('.said'),say=t=>{said.textContent=t};
if(!good()){say('First make the key in part 1 and paste it there.');key.scrollIntoView({block:'center'});key.focus({preventScroll:true});return}
put(document.getElementById('text-'+b.dataset.text).textContent.replace('PASTE THE KEY HERE',key.value.trim()),say,'Copied, with your key in it. Go on with the next step.')});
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
