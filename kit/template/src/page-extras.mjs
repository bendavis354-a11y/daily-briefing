/**
 * The parts of the page around the briefing: the sorted mail (#mail), the introduction and
 * settings (#start), feedback (#feedback) and the quiet question for support. What they do
 * in the browser is in page/choices.js, mail.js, start.js and talk.js.
 */
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { maker } from './maker.mjs';
import { version } from './person.mjs';
import { lines, noted } from './trouble.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const them = maker.name || 'the maker';
const top = (id, title, more = '') => `<div class="task-top"><div class="wrap"><div class="bar"><h2 id="${id}-title" tabindex="-1" autofocus>${title}</h2><button type="button" class="check" data-close>Back to the briefing</button></div>${more}</div></div>`;

/** First in the page: notes what breaks later. Words of a message that could quote mail are left out. */
export const watchErrors = `<script>window.briefingErrors = [];
(function () {
  function note(err, line) {
    if (!err || !/^(Type|Reference|Range|Syntax)Error$/.test(err.name)) return;
    var words = /JSON|token/i.test(err.message) ? '' : ': ' + String(err.message).replace(/"[^"]*"/g, '…').slice(0, 120);
    if (window.briefingErrors.length < 5) window.briefingErrors.push(err.name + words + (line ? ' (line ' + line + ')' : ''));
    var show = function () { var b = document.getElementById('broke'); if (b) { b.hidden = false; b.parentNode.hidden = false; } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
  }
  addEventListener('error', function (e) { note(e.error, e.lineno); });
  addEventListener('unhandledrejection', function (e) { note(e.reason); });
})();</script>`;

/** Said at the top of the page if the run or the page had a problem. */
export function troubleNote() {
  const report = said => `<a class="open-talk" data-at="problem" href="https://github.com/${maker.kit}/issues/new?title=${encodeURIComponent('Problem: the page')}" target="_blank" rel="noopener">${said}</a>`;
  return `${noted().length ? `<p>Something went wrong while this was made. The rest is as it should be. ${report('Report it')}</p>` : ''}<p id="broke" hidden>A part of this page did not work. ${report('Report it')}</p>`;
}
export const anyTrouble = () => noted().length > 0;

export const mailSide = () => `
      <section class="rule" id="mail-box"><h2>Mail, <span class="mail-count">0</span> new</h2>
        <p class="small">Sorted into your buckets. Press one to see its mail.</p>
        <ul id="mail-side"></ul>
        <button type="button" class="big-btn open-mail">Open all mail</button>
        <button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button></section>`;

export const mailPage = () => `
<dialog id="mail-page" aria-labelledby="mail-page-title">
  ${top('mail-page', 'Mail', `<div class="pick" role="group" aria-label="Which bucket" id="mail-chips"></div>
    <div class="tools">
      <label><span>Search</span><input type="search" id="mail-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Show</span><select id="mail-since"><option value="new">What is new</option><option value="week">The whole week</option></select></label>
      <label class="tickbox"><input type="checkbox" id="mail-only"><span>Only what wants an answer</span></label>
    </div>`)}
  <div class="wrap task-body">
    <p class="small"><span id="mail-about"></span> Moving a message here changes nothing in Gmail. <button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button></p>
    <ul id="mail-list"></ul>
    <p id="mail-none" hidden></p>
    <button type="button" class="check" id="mail-more" hidden>Show more</button>
  </div>
</dialog>`;

export const startPage = () => `
<dialog id="start-page" aria-labelledby="start-page-title">
  ${top('start-page', 'Settings', `<div class="pick" role="group" aria-label="Which part">${[['read', 'How it works'], ['buckets', 'Buckets'], ['matters', 'What matters'], ['help', 'Help']].map(([id, t], i) => `<button type="button" data-step-tab="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`)}
  <div class="wrap task-body start-body">
    <div data-step-body="read">
      <h3>Hello {{NAME}}. This page is written for you.</h3>
      <p>Your own Claude reads your mail and calendar and puts what matters here.</p>
      <dl>
        <dt>Bottom line</dt><dd>The day in two sentences, at the very top.</dd>
        <dt>Your turn</dt><dd>What is waiting on you, with who said what. Each source is a link to the message itself.</dd>
        <dt>Tasks</dt><dd>Everything still open. Tick what you have done. When your mail or calendar shows it, it is ticked for you.</dd>
        <dt>Mail</dt><dd>Every message, sorted into buckets that you choose. That is the next step.</dd>
      </dl>
      <p><b>It only reads.</b> It sends nothing, and it changes nothing in your mail or calendar. The page is private: it is in your own Claude account.</p>
    </div>
    <div data-step-body="buckets" hidden>
      <h3>Your buckets</h3>
      <p>Each message goes into one of these. Rename them, add your own, and say in plain words what belongs there. What fits nowhere is under “Everything else”.</p>
      <ul id="bucket-list"></ul>
      <button type="button" class="check" id="bucket-new">Add a bucket</button>
      <p class="small">To have the mail that is here now sorted again, open claude.ai/code, choose “daily-briefing” and write: “Sort my mail again.”</p>
    </div>
    <div data-step-body="matters" hidden>
      <h3>What matters to you</h3>
      <p>Both are optional. Your briefing goes by them from the next time on.</p>
      <label class="big"><span>Always tell me about</span><textarea id="wish-always" rows="4" maxlength="1500" placeholder="Anything from the school. Deadlines for the grant. My brother Tom."></textarea></label>
      <label class="big"><span>This can wait or stay out</span><textarea id="wish-never" rows="4" maxlength="1500" placeholder="Sales offers. Social networks."></textarea></label>
    </div>
    <div data-step-body="help" hidden>
      <h3>If something is not right</h3>
      <p class="kept-here" id="start-here" hidden><b>Your choices are kept in this browser only.</b> The briefing cannot see them yet. Open claude.ai/code, choose “daily-briefing” and write: “My page does not keep my choices.”</p>
      <dl>
        <dt>No new briefing</dt><dd>Open claude.ai/code, choose “daily-briefing” and write: “My briefing didn’t come.” Claude finds out why.</dd>
        <dt>Something is wrong here</dt><dd><button type="button" class="link-btn open-talk" data-at="problem">Report a problem</button>, and it gets mended for everyone.</dd>
        <dt>You have an idea</dt><dd><button type="button" class="link-btn open-talk" data-at="idea">Send it to ${esc(them)}</button></dd>
        <dt>This introduction</dt><dd>It is always under “Settings”, at the top of the briefing.</dd>
      </dl>
    </div>
    <p class="saved" id="start-saved" role="status"></p>
    <button type="button" class="big-btn" id="start-next"></button>
  </div>
</dialog>`;

export const talkPage = () => `
<dialog id="talk-page" aria-labelledby="talk-page-title">
  ${top('talk-page', 'Feedback', `<div class="pick" role="group" aria-label="What is it about">${[['problem', 'Something is wrong'], ['idea', 'I have an idea'], ['thanks', 'I like it']].map(([id, t], i) => `<button type="button" data-kind-of="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`)}
  <div class="wrap task-body start-body">
    <label class="big"><span></span><textarea id="talk-text" rows="6" maxlength="4000"></textarea></label>
    <div><p class="small">This is added, so that it can be found faster. Nothing from your mail is in it:</p><pre id="talk-added"></pre></div>
    ${maker.contact ? `<p><a class="kit-btn talk-send" id="talk-private" href="#" target="_blank" rel="noopener">Write it as an email to ${esc(them)}</a></p>
    <p class="small">Only ${esc(them)} reads that. A problem is mended faster if you put it on the public list instead: <a class="talk-send" id="talk-public" href="#" target="_blank" rel="noopener">open it on GitHub</a>. Everyone can read that list, so leave out names and anything private.</p>`
    : `<p><a class="kit-btn talk-send" id="talk-public" href="#" target="_blank" rel="noopener">Continue on GitHub</a></p>
    <p class="small">It opens there, filled in. Press “Create” to send it. <b>Everyone can read that list</b>, so leave out names and anything private.</p>`}
    <p class="saved" id="talk-next" role="status" hidden>It has opened in a new tab. It is sent once you press the button there. Thank you!</p>
  </div>
</dialog>`;

export const supportCard = () => (maker.support ? `
  <section id="support-card" hidden><p><b>Do you enjoy your briefing?</b></p>
    <p>If it makes your mornings easier, please consider supporting my work. A little goes a long way, once or every month.${maker.name ? ` <span class="signed">${esc(maker.name)}</span>` : ''}</p>
    <div><a class="kit-btn" id="support-go" href="${esc(maker.support)}" target="_blank" rel="noopener">Support my work</a><button type="button" class="link-btn" id="support-later">Not now</button><button type="button" class="link-btn" id="support-never">Don’t ask again</button></div></section>` : '');

export const footerButtons = () => `<p class="foot"><button type="button" class="link-btn open-start" data-at="read">How it works</button><button type="button" class="link-btn open-talk" data-at="problem">Report a problem</button><button type="button" class="link-btn open-talk" data-at="idea">Feedback</button>${maker.support ? `<a class="link" href="${esc(maker.support)}" target="_blank" rel="noopener">Support this work</a>` : ''}</p>`;

/** What the page's own code needs, as data. "<" is written so that no mail can end the script. */
export function pageData(briefing, personal) {
  const { mail = { buckets: [], rows: [] } } = briefing.sections;
  const data = {
    rows: mail.rows.map(r => [r.k, r.t, r.n, r.e, r.s, r.at, r.w ? 1 : 0, r.b]),
    since: briefing.since || 0, choices: briefing.choices || { buckets: { list: mail.buckets } },
    thread: gmailThreadUrl(personal, 'THREAD'), compose: openAs(personal, 'https://mail.google.com/mail/?view=cm&fs=1').replace(/^https:\/\/accounts\..*$/, 'https://mail.google.com/mail/?view=cm&fs=1'),
    version, maker, trouble: lines()
  };
  return `<script type="application/json" id="briefing-data">${JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ')}</script>`;
}
