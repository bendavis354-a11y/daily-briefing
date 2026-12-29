/**
 * The parts of the page around the briefing: the buttons for one bucket, the sorted mail (#mail), the
 * calendar (#calendar), the introduction and settings (#start), feedback (#feedback), and at the foot
 * who makes it, with a way to support that. What they do in the browser is in page/choices.js, mail.js, filter.js, cal-live.js,
 * calendar.js, start.js and talk.js.
 */
import { gmailThreadUrl, openAs } from './home-account.mjs';
import { maker } from './maker.mjs';
import { accountOf, chose, mailboxes, reads, version } from './person.mjs';
import { KINDS, SAFETY, SOURCES } from './sources.mjs';
import { lines, noted } from './trouble.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** What belongs to something that is not read is not shown: page.css. */
export const without = () => KINDS.filter(k => !reads(k)).join(' ');
const them = maker.name || 'the maker';
/** The top of a page that opens over the briefing. */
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

/** Shows only what belongs to one bucket. page/filter.js puts the buckets in, by the names they have now. */
export const bucketFilter = () => `<div id="filter-box" class="for-mail" hidden><div class="filters" id="filters" role="group" aria-label="Show one bucket"></div><p class="small" id="filter-says" role="status"></p></div>`;

/** The new mail in a few lines, at the end of the briefing. */
export const mailSide = () => `<section class="group for-mail" id="mail-box"><div class="group-top"><h2>New mail, <span class="mail-count">0</span></h2></div>
      <p class="small" id="mail-hint">Sorted into your buckets. Press one to see its mail.</p>
      <ul id="mail-side"></ul>
      <div class="set"><button type="button" class="kit-btn open-mail">Open all mail</button><button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button></div></section>`;

export const mailPage = () => `
<div class="view" id="mail-page" data-view="mail" hidden>
  <div class="band"><div class="wrap">
    <h2 class="vh">Mail</h2>
    <div class="pick" role="group" aria-label="Which bucket" id="mail-chips"></div>
    <div class="tools">
      <label class="find"><span>Search</span><input type="search" id="mail-find" placeholder="Name or word" autocomplete="off"></label>
      <label><span>Show</span><select id="mail-since"><option value="new">What is new</option><option value="week">The whole week</option></select></label>
      <label class="tickbox"><input type="checkbox" id="mail-only"><span>Only what wants an answer</span></label>
    </div></div></div>
  <div class="wrap body">
    <p class="small"><span id="mail-about"></span> Press a message to read it. Moving one here changes nothing in ${mailboxes.some(a => a.kind === 'google') ? 'Gmail' : 'Outlook'}. <button type="button" class="link-btn open-start" data-at="buckets">Change the buckets</button></p>
    <ul id="mail-list"></ul>
    <p id="mail-none" hidden></p>
    <button type="button" class="check" id="mail-more" hidden>Show more</button>
  </div>
</div>`;

const pickFrom = (attr, label, list) => `<div class="pick" role="group" aria-label="${label}">${list.map(([id, t], i) => `<button type="button" data-${attr}="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`;
const when = (id, label) => `<div class="event-span"><label><span>${label}</span><input type="date" id="event-${id}" min="1970-01-01" max="2200-12-31"></label><label><span class="hush">${label} at</span><input type="time" id="event-t${id === 'from' ? 0 : 1}"></label></div>`;

export const calendarPage = () => `
<div class="view" id="calendar-page" data-view="calendar" hidden>
  <div class="band"><div class="wrap"><h2 class="vh">Calendar</h2><div class="cal-bar"><div class="cal-move"><button type="button" class="check" id="cal-back" aria-label="Earlier">‹</button><button type="button" class="check" id="cal-now">Today</button><button type="button" class="check" id="cal-next" aria-label="Later">›</button><b id="cal-name" role="status"></b></div>
    ${pickFrom('look', 'How to show it', [['month', 'Month'], ['week', 'Week'], ['list', 'List']])}</div></div></div>
  <div class="wrap body cal-body">
    <div class="cal-state" id="cal-state" role="status"></div>
    <div class="cal-tools"><div class="cal-which" id="cal-which" role="group" aria-label="Which calendars"></div><button type="button" class="kit-btn" id="cal-new"${chose('calendar') ? '' : ' hidden'}>Add an event</button></div>
    <div id="cal-view"></div>
    <p class="small"${chose('calendar') ? '' : ' hidden'}>Do you use the calendar of your iPhone or Mac? <button type="button" class="link-btn open-start" data-at="calendar">Have the same events there</button></p>
  </div>
</div>
<dialog id="event-page" class="sheet" aria-labelledby="event-name"><form id="event-form" novalidate>
  <h2 id="event-name" tabindex="-1"></h2>
  <fieldset id="event-fields">
    <label class="big"><span>Title</span><input type="text" id="event-title" maxlength="300" autocomplete="off"></label>
    <label class="tickbox"><input type="checkbox" id="event-allday"><span>All day</span></label>
    ${when('from', 'Starts')}${when('to', 'Ends')}
    <div id="event-new-only"><label class="big"><span>Calendar</span><select id="event-cal"></select></label>
      <label class="big"><span>Repeats</span><select id="event-repeat"><option value="">Does not repeat</option><option value="day">Every day</option><option value="week">Every week</option><option value="two">Every two weeks</option><option value="month">Every month</option><option value="year">Every year</option></select></label></div>
    <label class="big"><span>Place</span><input type="text" id="event-place" maxlength="1000" autocomplete="off"></label>
    <label class="big"><span>Notes</span><textarea id="event-notes" rows="3" maxlength="8000"></textarea></label>
  </fieldset>
  <div id="event-about"></div>
  <p class="saved" id="event-said" role="status"></p>
  <div class="sheet-do"><button type="submit" class="kit-btn" id="event-save">Save</button><button type="button" class="plain" id="event-close">Cancel</button><button type="button" class="link-btn" id="event-delete">Delete</button></div>
</form></dialog>`;

export const startPage = () => `
<dialog id="start-page" aria-labelledby="start-page-title">
  ${top('start-page', 'Settings', `<div class="pick" role="group" aria-label="Which part">${[['read', 'How it works'], ['reads', 'What it reads'], ['names', 'Names'], ['buckets', 'Buckets'], ['matters', 'What matters'], ['calendar', 'Calendar'], ['help', 'Help']].filter(([id]) => ({ names: reads('texts'), buckets: reads('mail'), calendar: reads('calendar') })[id] ?? true).map(([id, t], i) => `<button type="button" data-step-tab="${id}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`)}
  <div class="wrap task-body start-body">
    <div data-step-body="read">
      <h3>Hello {{NAME}}. This page is written for you.</h3>
      <p>Your own Claude reads what you chose, and puts what matters here.</p>
      <dl>
        <dt>Bottom line</dt><dd>The day in two sentences, at the very top.</dd>
        <dt>Your turn</dt><dd>What is waiting on you, with who said what. Each source is a link to the message itself.</dd>
        <dt>Tasks</dt><dd>Everything still open. Press the box when something is done, or the line to read more about it. When something it reads shows that it is done, it is ticked for you. You can add tasks of your own, and put one off until a day you choose.</dd>
        <dt>Projects</dt><dd>For work that runs over several messages and dates. Your Claude may suggest one, or you start it yourself under Tasks. It then keeps an overview of where it stands. You need not use this.</dd>
        ${reads('mail') ? `<dt>Mail</dt><dd>Every message, sorted into buckets that you choose, under “Buckets” here.</dd>
        <dt>One bucket at a time</dt><dd>Press a bucket above the stories, and the page shows only what belongs to it. Press “All” to see everything again.</dd>` : ''}
        ${chose('calendar') ? '<dt>Calendar</dt><dd>Your whole calendar. Add, move and delete things there, and your phone shows it too.</dd>' : reads('calendar') ? '<dt>Calendar</dt><dd>Your whole calendar. You change it in Outlook.</dd>' : ''}
        <dt>Search</dt><dd>Looks through everything on this page, and through earlier briefings.</dd>
      </dl>
      <p>What you tick and add is the same on your phone and your computer, and your next briefing goes by it.</p>
      <p><b>By itself it only reads.</b> Where it suggests words for a reply, you copy them and send them yourself. It sends nothing and changes nothing.${chose('calendar') ? ' Your calendar changes only when you press Save or Delete in it yourself.' : ''} The page is private: it is in your own Claude account.</p>
    </div>
    <div data-step-body="reads" hidden>
      <h3>You choose what it reads</h3>
      <p>What is switched off, your briefing does not read.</p>
      <ul class="reads">${SOURCES.map(s => `<li${chose(s.id) ? ' class="on"' : ''}><h4>${s.name} <span>${chose(s.id) ? 'On' : 'Off'}</span></h4><p>${s.reads}</p><p>${s.use}</p><p><b>${s.safe}</b></p>${s.needs ? `<p class="small">${s.needs}</p>` : ''}</li>`).join('')}</ul>
      <p>To switch something on or off, open claude.ai/code, choose “daily-briefing” and write, for example: “${chose('drive') ? 'Stop reading my Google Drive' : 'Read my Google Drive too'}.” Claude does the rest and says what to press.</p>
      <h3>How it is kept safe</h3>
      <ul class="safety">${SAFETY.map(s => `<li>${s}</li>`).join('')}</ul>
    </div>
    <div data-step-body="names" hidden>
      <h3>Who texts you</h3>
      <p>Names come from the contacts on your Mac. These people are not in them. Type a name here once, and it is used everywhere, in every briefing.</p>
      <ul id="names-list"></ul>
      <p class="small">Do you see many numbers of people you know? Then the contacts of your phone are not on your Mac. Open claude.ai/code, choose “daily-briefing” and write: “My texts show numbers instead of names.”</p>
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
    <div data-step-body="calendar" hidden>
      <h3>One calendar, on every device</h3>
${chose('calendar') ? `      <p>The calendar on this page is your Google Calendar. What you change here changes there, and the other way round.${chose('outlookcal') ? ' Your Outlook events stand beside it. Those you change in Outlook.' : ''}</p>` : '      <p>The calendar on this page shows your Outlook events, as they were when the briefing was written. You change them in Outlook.</p>'}
      <p><button type="button" class="plain open-calendar">Open the calendar</button></p>
${chose('calendar') ? `      <h3>The same events in Apple Calendar</h3>
      <p>Do this once. After that, a change in either place shows up in the other, usually within a few minutes. If it does not, open the Calendar app and give it a moment.</p>
      <dl>
        <dt>On an iPhone or iPad</dt><dd>Open Settings, then Apps, Calendar, Calendar Accounts, Add Account, Google. Sign in with {{EMAIL}} and leave Calendars switched on. On an older phone it is Settings, Calendar, Accounts.</dd>
        <dt>Put new events there too</dt><dd>In Settings, Apps, Calendar, press Default Calendar and choose the one under Google. Then what you add on the phone shows up here.</dd>
        <dt>On a Mac</dt><dd>Open Calendar. In the menu at the top press Calendar, then Add Account, Google. Then in Calendar, Settings, General, choose the Google one as Default Calendar.</dd>
        <dt>Events you have only in iCloud</dt><dd>This page cannot see those. You can move them once: on a Mac, pick the calendar, press File, Export. Then open calendar.google.com on the computer, press the gear, Settings, Import &amp; export, and choose that file.</dd>
        <dt>A family calendar in iCloud</dt><dd>That one stays with Apple, and this page cannot show it. A Google calendar that you share with your family does show here.</dd>
      </dl>` : ''}
    </div>
    <div data-step-body="help" hidden>
      <h3>If something is not right</h3>
      <p class="kept-here" id="start-here" hidden><b>What you tick, add and choose is kept in this browser only.</b> Your other devices and the briefing cannot see it yet. Open claude.ai/code, choose “daily-briefing” and write: “My page does not keep my choices.”</p>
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

/** At the foot of the page: who makes this, and under it the button to support that. */
export const madeBy = () => (maker.name || maker.support ? `<section class="made-by">${maker.name ? `<p class="small">This briefing is made by</p><p class="signed">${esc(maker.name)}</p>` : '<p>Does this make your mornings easier?</p>'}${maker.support ? `<a class="kit-btn" id="donate" href="${esc(maker.support)}" target="_blank" rel="noopener">Donate</a><p class="small">Only if you want to. A little goes a long way.</p>` : ''}</section>` : '');

export const footerButtons = () => '<p class="foot"><button type="button" class="link-btn open-start" data-at="read">How it works</button><button type="button" class="link-btn open-talk" data-at="problem">Report a problem</button><button type="button" class="link-btn open-talk" data-at="idea">Feedback</button></p>';

/** The calendar as the run knew it: what is shown until the page has the real one. */
function calendarFacts({ sections }, week, me) {
  const events = [];
  for (const e of [...(sections.weekSchedule || []), ...(sections.upcoming || [])]) {
    if (e.start && !events.some(x => x.start === e.start && x.title === e.title)) events.push(e);
  }
  const small = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v && !(Array.isArray(v) && !v.length)));
  return {
    me, google: chose('calendar'), events: events.slice(0, 600).map(e => [String(e.title).replace(/ \(declined\)$/, '').slice(0, 300), e.start, e.end, e.allDay ? 1 : 0, String(e.location || '').slice(0, 300), e.calendarId || me, e.htmlLink || '', e.benResponse || '']),
    calendars: [...new Map(events.map(e => [e.calendarId || me, e]))].map(([id, e]) => (e.lookOnly ? [id, accountOf(id)?.label || e.calendarName || id, 1] : [id, id === me ? 'My calendar' : e.calendarName || id])),
    week: week.map(d => ({ date: d.date, name: d.name, title: d.title, entries: d.entries.map(({ account, ...e }) => small(e)) }))
  };
}

/** What the page's own code needs, as data. "<" is written so that no mail can end the script. */
export function pageData(briefing, personal, week = [], older = []) {
  const { mail = { buckets: [], rows: [] } } = briefing.sections;
  // The newest conversations can be opened here; a page has room for only so many words.
  let room = 1500000;
  const words = p => { const size = JSON.stringify(p || []).length; return p?.length && (room -= size) > 0 ? p : 0; };
  // Which mailbox it is in, if there are several, and where it opens if that is not the main one.
  const whose = r => {
    const a = accountOf(r.a);
    if (!a || (mailboxes.length < 2 && a.kind === 'google')) return [];
    return [mailboxes.length > 1 ? a.label : '', a.email === personal && a.kind === 'google' ? '' : r.l || gmailThreadUrl(a.email, r.t), a.kind === 'microsoft' ? 1 : 0];
  };
  const data = {
    rows: mail.rows.map(r => [r.k, r.t, r.n, r.e, r.s, r.at, r.w ? 1 : 0, r.b, r.g || r.f || '', words(r.p), ...whose(r)]),
    older, // mail that a story or a task is about and that is not in the list: name, thread, sender, bucket
    calendar: calendarFacts(briefing, week, personal), since: briefing.since || 0, choices: briefing.choices || { buckets: { list: mail.buckets } },
    thread: gmailThreadUrl(personal, 'THREAD'), compose: openAs(personal, 'https://mail.google.com/mail/?view=cm&fs=1').replace(/^https:\/\/accounts\..*$/, 'https://mail.google.com/mail/?view=cm&fs=1'),
    version, maker, trouble: lines(), people: (briefing.sections.texters || []).map(({ h, ...p }) => p)
  };
  return `<script type="application/json" id="briefing-data">${JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ')}</script>`;
}
