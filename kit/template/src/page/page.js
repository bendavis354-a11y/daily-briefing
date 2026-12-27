// Runs in {{NAME}}'s browser, inside the page the password unlocks. The password
// screen writes this document in place, so it may already be fully loaded here.
(function () {
  'use strict';
  var WRITTEN_AT = Date.parse(document.body.getAttribute('data-written')) || 0;
  var BRIEF_DATE = document.body.getAttribute('data-date');
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var byId = function (id) { return document.getElementById(id); };

  // ── ticks ───────────────────────────────────────────────────────────────────
  // Kept in this browser under the same name the current page uses, so a box
  // ticked on one stays ticked on the other. A tick settles what was asked up to
  // that moment: if someone asks again later, the item comes back.
  var STORE = 'briefing.tasks.done.v1';
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save(map) { try { localStorage.setItem(STORE, JSON.stringify(map)); } catch (e) {} }
  function idsOf(box) { return [box.getAttribute('data-task-id')].concat((box.getAttribute('data-tasks') || '').split(' ')).filter(Boolean).map(decodeURIComponent); }
  function askedAt(box) { return Number(box.getAttribute('data-asked')) || 0; }

  function setTick(box, on) {
    var map = load(), stamp = new Date().toISOString();
    idsOf(box).forEach(function (id) { if (on) map[id] = stamp; else delete map[id]; });
    save(map);
    all('.tick').forEach(function (b) { if (b.getAttribute('data-task-id') === box.getAttribute('data-task-id')) show(b, on); });
    settleStories(true);
    count();
  }
  function show(box, on) {
    box.checked = on;
    var row = box.closest('.row, label');
    if (row) row.classList.toggle('done', on);
  }
  // ── ticked for him ──────────────────────────────────────────────────────────
  // Whatever is ticked for him says why, and can be undone. Undoing remembers the
  // sign it was based on, so only something newer can tick that box again. A
  // calendar has no such moment: "how" is then the sign, whenever it was noticed.
  var UNDONE = 'briefing.tasks.undone.v1';
  function undone() { try { return JSON.parse(localStorage.getItem(UNDONE)) || {}; } catch (e) { return {}; } }
  function refused(box, sign) {
    var no = undone()[idsOf(box)[0]];
    return !!no && (no.how === sign.how ? sign.calendar || Date.parse(no.at) >= Date.parse(sign.at) : Date.parse(no.at) >= Date.parse(sign.at));
  }
  function refuse(box, sign) {
    var map = undone();
    map[idsOf(box)[0]] = { how: sign.how, at: sign.at };
    try { localStorage.setItem(UNDONE, JSON.stringify(map)); } catch (e) {}
  }
  // Which ticks were made for him, and on what sign, so the reason outlives a reload.
  var AUTO = 'briefing.tasks.auto.v1';
  function auto() { try { return JSON.parse(localStorage.getItem(AUTO)) || {}; } catch (e) { return {}; } }
  function remember(box, sign) {
    var map = auto(), old = Date.now() - 30 * 86400000;
    Object.keys(map).forEach(function (id) { if (!(map[id].on > old)) delete map[id]; });
    if (sign) map[idsOf(box)[0]] = { sure: true, how: sign.how, at: sign.at, calendar: !!sign.calendar, on: Date.now() };
    else delete map[idsOf(box)[0]];
    try { localStorage.setItem(AUTO, JSON.stringify(map)); } catch (e) {}
  }
  function twins(box) { return all('.tick').filter(function (b) { return b.getAttribute('data-task-id') === box.getAttribute('data-task-id'); }); }
  function clearSign(box) {
    twins(box).forEach(function (b) {
      b.sign = null;
      var host = b.closest('.row') || b.closest('label');
      var old = b.closest('.row') ? host.querySelector('.sign') : host.nextElementSibling;
      if (old && old.classList.contains('sign')) old.remove();
    });
  }
  function when(iso) {
    var d = new Date(iso), days = Math.round((Date.parse(localDay(new Date())) - Date.parse(localDay(d))) / 86400000);
    var time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return days === 0 ? time : d.toLocaleDateString([], days > 0 && days < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' }) + ' ' + time;
  }
  /** Tick the box if the sign is sure, ask if it is not. True if anything changed. */
  function applySign(box, sign) {
    // A box that is already ticked was ticked by him, or for him with its reason.
    if (box.checked || refused(box, sign)) return false;
    var news = sign.sure || !(box.sign && box.sign.how === sign.how);
    if (sign.sure) { remember(box, sign); setTick(box, true); }
    explain(box, sign);
    return news;
  }
  function explain(box, sign) {
    clearSign(box);
    twins(box).forEach(function (b) {
      b.sign = sign;
      var note = document.createElement('p');
      note.className = 'sign' + (sign.sure ? '' : ' ask-done');
      note.appendChild(document.createTextNode((sign.sure ? 'Ticked for you: ' : 'Looks done? ') + sign.how + (sign.calendar ? '. ' : ', ' + when(sign.at) + '. ')));
      var button = function (label, act) {
        var x = document.createElement('button');
        x.type = 'button'; x.className = 'link-btn'; x.textContent = label;
        x.addEventListener('click', act);
        note.appendChild(x);
      };
      if (sign.sure) button('Undo', function () { refuse(b, sign); remember(b, null); clearSign(b); setTick(b, false); });
      else {
        button('Yes, tick it', function () { clearSign(b); setTick(b, true); });
        button('Not yet', function () { refuse(b, sign); clearSign(b); });
      }
      var row = b.closest('.row');
      if (row) row.querySelector('div').appendChild(note);
      else { var label = b.closest('label'); label.parentNode.insertBefore(note, label.nextSibling); }
    });
  }

  // When every step of a story is done, so are the older to-dos it stands for.
  function settleStories(write) {
    var map = load();
    all('.story[data-yours]').forEach(function (story) {
      var boxes = all('.todo .tick', story);
      if (!boxes.length) return;
      var done = boxes.every(function (b) { return b.checked; });
      var was = story.classList.contains('settled');
      story.classList.toggle('settled', done);
      story.querySelector('.turn').textContent = done ? 'Done' : 'Your turn';
      if (!write || done === was) return;
      (story.getAttribute('data-tasks') || '').split(' ').filter(Boolean).map(decodeURIComponent).forEach(function (id) {
        if (done) map[id] = new Date().toISOString(); else delete map[id];
      });
    });
    if (write) save(map);
  }
  // Every task has its row on the task page; the side column repeats the first few.
  function isAside(row) {
    var id = idsOf(row.querySelector('.tick'))[0], moved = put()[id];
    return moved && Date.parse(moved.at) >= askedAt(row.querySelector('.tick')) ? moved.aside : row.hasAttribute('data-aside');
  }
  // One bucket can be chosen for the briefing. filter.js notes on each part which buckets its mail is in.
  var bucket = '';
  function isIn(el, id) { return !id || (el.buckets || []).indexOf(id) >= 0; }
  function count() {
    var n = { open: 0, done: 0, aside: 0 }, here = 0, chosen = byId('task-bucket').value;
    all('#task-list .row').forEach(function (r) {
      var is = stateOf(r);
      if (isIn(r, chosen)) n[is]++;
      if (is === 'open' && isIn(r, bucket)) here++;
    });
    all('.open-count').forEach(function (el) { el.textContent = here; });
    byId('side-none').hidden = here > 0;
    Object.keys(n).forEach(function (k) { document.querySelector('[data-tab="' + k + '"] .n').textContent = n[k]; });
  }
  all('.tick').forEach(function (box) {
    box.addEventListener('change', function () {
      if (box.sign && !box.checked && box.sign.sure) refuse(box, box.sign);
      remember(box, null);
      clearSign(box);
      setTick(box, box.checked);
    });
    var at = Date.parse(load()[idsOf(box)[0]]) || 0;
    if (at && at >= askedAt(box)) show(box, true);
  });
  all('#task-list .tick').forEach(function (box) {
    var sign = box.checked && auto()[idsOf(box)[0]];
    if (sign) explain(box, sign);
  });

  // ── the task page ───────────────────────────────────────────────────────────
  // A dialog at #tasks, so the Back button closes it and it can be bookmarked.
  // Moving a task to or from "Set aside" is kept in this browser, like the ticks,
  // and holds until someone writes there again.
  var PUT = 'briefing.tasks.aside.v1';
  function put() { try { return JSON.parse(localStorage.getItem(PUT)) || {}; } catch (e) { return {}; } }
  var page = byId('task-page'), list = byId('task-list'), tab = 'open';
  var picks = { find: byId('task-find'), sort: byId('task-sort'), kind: byId('task-kind'), bucket: byId('task-bucket') };
  var KINDS = { story: 'From the stories', email: 'Email', text: 'Texts', event: 'Calendar' };
  var NOTES = {
    open: '', done: 'What you ticked, and what was ticked for you.',
    aside: 'These do not seem to need you, each with the reason. Move back any that do.'
  };
  function stateOf(row) { return row.querySelector('.tick').checked ? 'done' : isAside(row) ? 'aside' : 'open'; }
  function text(row, name) { return row.getAttribute('data-' + name) || ''; }
  var ORDER = {
    due: function (a, b) { return (text(a, 'due') || '9999').localeCompare(text(b, 'due') || '9999') || text(a, 'place') - text(b, 'place'); },
    new: function (a, b) { return text(b, 'when') - text(a, 'when'); },
    old: function (a, b) { return (Number(text(a, 'when')) || Infinity) - (Number(text(b, 'when')) || Infinity) || 0; },
    who: function (a, b) { return !text(a, 'who') - !text(b, 'who') || text(a, 'who').localeCompare(text(b, 'who')) || ORDER.new(a, b); },
    kind: function (a, b) { var k = Object.keys(KINDS); return k.indexOf(text(a, 'kind')) - k.indexOf(text(b, 'kind')) || ORDER.new(a, b); }
  };
  /** Put the rows in order under their headings and hide what does not match. */
  function arrange() {
    var words = picks.find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), sort = picks.sort.value, last = null, shown = 0;
    all('.head', list).forEach(function (h) { h.remove(); });
    all('.row', list).sort(ORDER[sort]).forEach(function (row) {
      var says = row.textContent.toLowerCase();
      var fits = stateOf(row) === tab && (!picks.kind.value || text(row, 'kind') === picks.kind.value) && isIn(row, picks.bucket.value) &&
        words.every(function (w) { return says.indexOf(w) >= 0; });
      row.hidden = !fits;
      if (fits) {
        shown++;
        var head = sort === 'due' ? (tab === 'open' ? text(row, 'group') : '') : sort === 'kind' ? KINDS[text(row, 'kind')] : sort === 'who' ? text(row, 'who') || 'No one in particular' : '';
        if (head && head !== last) {
          var li = document.createElement('li'), h = document.createElement('h3');
          li.className = 'head'; h.textContent = last = head; li.appendChild(h); list.appendChild(li);
        }
        row.querySelector('.move').textContent = tab === 'aside' ? 'Move to my tasks' : 'Set aside';
        row.querySelector('.move').hidden = tab === 'done';
      }
      list.appendChild(row);
    });
    var narrowed = words.length || picks.kind.value || picks.bucket.value;
    var none = byId('task-none'), proven = byId('task-proven');
    proven.hidden = tab !== 'done' || !!narrowed || !proven.children.length;
    none.hidden = shown > 0 || !proven.hidden;
    none.textContent = narrowed ? 'Nothing matches. Clear the search or the filters to see the rest.' : { open: 'Nothing is waiting on you.', done: 'Nothing ticked yet.', aside: 'Nothing is set aside.' }[tab];
    byId('task-note').textContent = NOTES[tab];
    byId('task-note').hidden = !NOTES[tab];
  }
  all('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      tab = b.getAttribute('data-tab');
      all('[data-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      arrange();
    });
  });
  Object.keys(picks).forEach(function (k) { picks[k].addEventListener('input', function () { arrange(); count(); }); });
  all('.move', list).forEach(function (b) {
    b.addEventListener('click', function () {
      var row = b.closest('.row'), map = put(), next = row.nextElementSibling;
      map[idsOf(row.querySelector('.tick'))[0]] = { aside: !isAside(row), at: new Date().toISOString() };
      try { localStorage.setItem(PUT, JSON.stringify(map)); } catch (e) {}
      arrange(); fillSide(); count();
      var to = next && !next.hidden && next.querySelector('.move');
      (to || picks.find).focus({ preventScroll: true });
    });
  });
  /** The side column: the first six of the chosen bucket, without what was set aside. */
  function fillSide() {
    var idOf = function (r) { return r.querySelector('.tick').getAttribute('data-task-id'); }, away = {}, room = 6;
    all('#task-list .row').forEach(function (r) { if (isAside(r)) away[idOf(r)] = 1; });
    all('aside .group').forEach(function (g) {
      var rows = all('.row', g);
      rows.forEach(function (r) { r.hidden = !(isIn(r, bucket) && !away[idOf(r)] && room-- > 0); });
      g.classList.toggle('off', rows.every(function (r) { return r.hidden; }));
    });
  }
  /** Show only what belongs to one bucket, or everything. The task page starts from the same one. */
  function narrow(id) {
    if (id !== bucket) picks.bucket.value = id;
    bucket = id;
    all('main [data-in]').forEach(function (el) { el.classList.toggle('off', !isIn(el, bucket)); });
    // A heading with nothing left under it goes too.
    all('main [data-holds]:not(.group)').forEach(function (el) {
      el.classList.toggle('off', !!bucket && !all(el.getAttribute('data-holds'), el).some(function (x) { return !x.classList.contains('off') && !x.hidden; }));
    });
    var here = function (sel) { return all(sel).some(function (x) { return !x.classList.contains('off'); }); };
    if (byId('none-here')) byId('none-here').hidden = !bucket || here('.stories .story');
    if (allButton) allButton.hidden = !here('.story');
    fillSide(); count();
    if (page.open) arrange();
  }
  // Each full page is a dialog at its own address: #tasks, #mail, #start, #feedback.
  var pages = {}, trail = [];
  var here = function () { return location.hash.slice(1); };
  function follow() {
    var want = here(), at = trail.lastIndexOf(want);
    trail = trail.slice(0, at + 1);
    Object.keys(pages).forEach(function (k) { if (k !== want && pages[k].el.open) pages[k].el.close(); });
    if (pages[want]) showPage(want);
  }
  /** Over the briefing without an address of its own, so Back is not touched. */
  function showPage(name) { var p = pages[name]; if (!p.el.open) { p.el.showModal(); p.el.scrollTop = 0; p.fill(); } }
  function openPage(name) {
    if (here() === name) { follow(); return; }
    // While the page still loads, a new address replaces the old one and there is nothing to go back to.
    if (document.readyState === 'complete') trail.push(name);
    location.hash = name; follow();
  }
  function addPage(name, el, fill) {
    pages[name] = { el: el, fill: fill };
    all('[data-close]', el).forEach(function (b) { b.addEventListener('click', function () { el.close(); }); });
    el.addEventListener('cancel', function () { if (el.contains(document.activeElement)) document.activeElement.blur(); });
    el.addEventListener('close', function () {
      if (here() !== name) return; // the address led away already
      if (trail[trail.length - 1] === name) { trail.pop(); history.back(); }
      else { history.replaceState(null, '', location.pathname + location.search); follow(); }
    });
    all('.open-' + name).forEach(function (b) { b.addEventListener('click', function () { openPage(name); }); });
    if (here() === name) follow();
  }
  /** What the scripts after this one use: choices.js, mail.js, filter.js, start.js and talk.js. */
  window.briefing = {
    narrow: narrow, page: addPage, open: openPage, show: showPage,
    say: function (text, label, fn) { window.toast(text, label, fn); },
    timeWords: function (at) { return new Date(at).toLocaleTimeString('en-US', { timeZone: '{{TIME_ZONE}}', hour: 'numeric', minute: '2-digit' }); },
    dayWords: function (at) {
      var d = localDay(new Date(at));
      return d === localDay(new Date()) ? 'Today' : d === localDay(new Date(Date.now() - 86400000)) ? 'Yesterday' : new Date(at).toLocaleDateString('en-US', { timeZone: '{{TIME_ZONE}}', weekday: 'long', month: 'short', day: 'numeric' });
    }
  };
  addPage('tasks', page, arrange);
  window.addEventListener('hashchange', follow);
  fillSide();

  // ── the week and the folded parts ───────────────────────────────────────────
  function pick(date) {
    all('.day').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-day') === date)); });
    all('.day-panel').forEach(function (p) { p.hidden = p.getAttribute('data-day') !== date; });
  }
  all('.day').forEach(function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-day')); }); });

  all('[data-opens]').forEach(function (b) {
    b.addEventListener('click', function () {
      var open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(open));
      b.getAttribute('data-opens').split(' ').forEach(function (id) { byId(id).hidden = !open; });
      if (b.getAttribute('data-less')) b.textContent = b.getAttribute(open ? 'data-less' : 'data-more');
    });
  });

  // ── the stories: closed to what they come down to, or open ──────────────────
  // Whoever likes them all open finds them open again tomorrow.
  var WIDE_OPEN = 'briefing.stories.open.v1', tops = all('.story-open'), allButton = byId('stories-all');
  function isOpen(b) { return b.getAttribute('aria-expanded') === 'true'; }
  function openStory(b, on) { b.setAttribute('aria-expanded', String(on)); byId(b.getAttribute('aria-controls')).hidden = !on; b.closest('.story').classList.toggle('is-open', on); }
  function nameAll() { if (allButton) allButton.textContent = tops.length && tops.every(isOpen) ? 'Close all' : 'Open all'; }
  tops.forEach(function (b) { b.addEventListener('click', function () { openStory(b, !isOpen(b)); nameAll(); }); });
  if (allButton) {
    allButton.addEventListener('click', function () {
      var on = !tops.every(isOpen);
      tops.forEach(function (b) { openStory(b, on); }); nameAll();
      try { if (on) localStorage.setItem(WIDE_OPEN, '1'); else localStorage.removeItem(WIDE_OPEN); } catch (e) {}
    });
    try { if (localStorage.getItem(WIDE_OPEN)) tops.forEach(function (b) { openStory(b, true); }); } catch (e) {}
    nameAll();
  }

  all('.proposal input').forEach(function (input) {
    input.addEventListener('change', function () {
      var link = input.parentNode.querySelector('a');
      if (!input.value) return;
      var from = input.value.replace(/[-:]/g, '') + '00';
      var d = new Date(input.value + ':00Z');
      var to = new Date(d.getTime() + 1800000).toISOString().slice(0, 19).replace(/[-:]/g, '');
      var url = new URL(link.href);
      url.searchParams.set('dates', from + '/' + to);
      link.href = url.toString();
    });
  });

  // ── opened on a later day ───────────────────────────────────────────────────
  // "Tomorrow" on the page is counted from the day it was written.
  function localDay(d) {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: '{{TIME_ZONE}}', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  var today = localDay(new Date());
  if (BRIEF_DATE && today > BRIEF_DATE) {
    var days = Math.round((Date.parse(today) - Date.parse(BRIEF_DATE)) / 86400000);
    var late = byId('late');
    late.textContent = days === 1
      ? (document.body.getAttribute('data-schedule') === 'today' ? 'This was written yesterday, so “today” on this page means yesterday.' : 'This was written yesterday, so “tomorrow” on this page means today.')
      : 'This was written ' + days + ' days ago, so some of it may be out of date.';
    late.textContent += ' If no new one comes, open claude.ai/code, choose your folder “daily-briefing” and write: “My briefing didn’t come.”';
    late.parentNode.hidden = false;
    late.hidden = false;
    if (all('.day').some(function (b) { return b.getAttribute('data-day') === today; })) pick(today);
  }

  // ── check for updates ───────────────────────────────────────────────────────
  // Reads the newest published facts and settles what {{NAME}} has done since. It looks
  // by itself while the page is in view; the button is for looking right now.
  // The write-up stays as written: that code cannot judge what matters.
  function say(text) { byId('state').textContent = text; }

  /** BAS1 container: "BAS1" | salt(16) | iv(12) | ciphertext | tag(16). */
  async function open(bytes, password) {
    if (bytes.length < 48 || String.fromCharCode.apply(null, bytes.slice(0, 4)) !== 'BAS1') throw new Error('not a BAS1 file');
    var material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes.slice(4, 20), iterations: 250000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(20, 32) }, key, bytes.slice(32))));
  }

  // A page left open, or brought back by the browser, can be a day old. The password
  // screen keeps this tab's password and the first letters of the file it opened, so
  // a newer file can be noticed here and opened by a reload, with nothing to type.
  async function newerFile() {
    var mine = null;
    try { mine = sessionStorage.getItem('briefing.file'); } catch (e) {}
    if (!mine) return false;
    // "reload" also replaces the browser's own copy, which the reload then shows.
    var res = await fetch(location.pathname + location.search, { cache: 'reload' });
    var found = res.ok && (await res.text()).match(/const BLOB = "([A-Za-z0-9+\/]{22})/);
    return !!found && found[1] !== mine;
  }
  function showNewer() { say('Loading the newer briefing…'); location.reload(); }
  byId('show-newer').addEventListener('click', showNewer);

  var EVERY = 10 * 60000, lastLook = 0, lastFile = '';
  async function check(quiet) {
    var btn = byId('check'), password = null;
    try { password = sessionStorage.getItem('briefing.key'); } catch (e) {}
    if (!password) { if (!quiet) say('Reload the page and type your password to check for updates.'); return; }
    if (btn.disabled) return;
    lastLook = Date.now();
    btn.disabled = true;
    if (!quiet) say('Checking…');
    try {
      // Looked for when asked, and by itself once the page is from an earlier day.
      if ((!quiet || localDay(new Date()) > BRIEF_DATE) && await newerFile()) {
        if (quiet) byId('newer').hidden = false; else showNewer();
        return;
      }
      var res = await fetch('status.enc?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('status ' + res.status);
      var bytes = new Uint8Array(await res.arrayBuffer());
      // Every publish has a new salt, so the same salt is the same file.
      var file = String(bytes.slice(4, 20));
      if (quiet && file === lastFile) return;
      var facts = await open(bytes, password);
      lastFile = file;
      // The facts name the newest briefing. The page itself can take a minute to follow.
      if (Date.parse(facts.briefAt) > WRITTEN_AT) {
        lastFile = '';
        if (await newerFile()) byId('newer').hidden = false;
        else if (!quiet) { say('A newer briefing is being published. Try again in a minute.'); return; }
      }
      if ((Date.parse(facts.generatedAt) || 0) >= WRITTEN_AT) apply(facts);
      else if (!quiet) say('Nothing newer than this briefing yet.');
    } catch (e) {
      if (!quiet) say('Could not check just now. The briefing is as it was written.');
    } finally { btn.disabled = false; }
  }
  byId('check').addEventListener('click', function () { check(false); });
  setInterval(function () { if (!document.hidden) check(true); }, EVERY);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastLook > 60000) check(true); });

  // What was said on a story's threads after the briefing was written, put in the
  // story itself. The write-up above it cannot take it into account, and says so.
  function showNews(byName) {
    all('.news').forEach(function (n) { n.remove(); });
    all('[data-about]').forEach(function (part) {
      // An update leaves some stories as they were, so each knows its own time.
      var since = Date.parse(part.getAttribute('data-since')) || WRITTEN_AT;
      var seen = [], said = [];
      part.getAttribute('data-about').split(' ').map(decodeURIComponent).forEach(function (k) {
        var t = byName[k];
        if (!t || seen.indexOf(t) >= 0) return;
        seen.push(t);
        (t.last || []).forEach(function (m) { if (since && Date.parse(m.at) > since) said.push(m); });
      });
      if (!said.length) return;
      said.sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
      var box = document.createElement('div');
      box.className = 'news';
      var add = function (tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; el.textContent = text; box.appendChild(el); return el; };
      add('p', 'news-title', 'New since this was written');
      said.forEach(function (m) {
        var p = add('p', '', ' ' + (m.text || '(no words)')), who = document.createElement('b');
        who.textContent = (m.me ? 'You' : m.from) + ', ' + when(m.at) + ':';
        p.insertBefore(who, p.firstChild);
      });
      var story = part.classList.contains('story');
      if (story) add('p', 'small', 'The rest of this story was written before that.');
      part.insertBefore(box, story ? part.children[1] || null : null);
    });
  }

  /** Tick, or ask about, whatever the signs and his answers show to be done. */
  function settle(done, byName) {
    var signs = {}, cleared = 0, toConfirm = 0;
    (done || []).forEach(function (d) { signs[d.id] = { sure: d.sure, how: d.how, at: d.at, calendar: d.calendar }; });
    all('#task-list .tick').forEach(function (box) {
      var sign = signs[idsOf(box)[0]];
      var names = (box.getAttribute('data-thread') || '').split(' ').filter(Boolean).map(decodeURIComponent);
      var t = names.map(function (k) { return byName[k]; }).filter(Boolean)[0];
      var answered = t && Date.parse(t.answeredAt || (t.latestFromMe ? t.latestDate : ''));
      if (!(sign && sign.sure) && answered && answered > askedAt(box)) sign = { sure: true, how: 'You answered', at: new Date(answered).toISOString() };
      if (sign && applySign(box, sign)) { if (sign.sure) cleared++; else toConfirm++; }
    });
    return { cleared: cleared, toConfirm: toConfirm };
  }

  function apply(facts) {
    var byName = {}, threads = facts.threads || [];
    threads.forEach(function (t) { [t.key].concat(t.aliases || []).forEach(function (k) { if (!byName[k]) byName[k] = t; }); });

    var chats = facts.chats || {};
    Object.keys(chats).forEach(function (k) { byName[k] = { answeredAt: chats[k] }; });

    var found = settle(facts.done, byName), cleared = found.cleared, toConfirm = found.toConfirm;
    showNews(byName);
    var fresh = threads.filter(function (t) {
      return !t.latestFromMe && t.status !== 'fyi' && t.status !== 'unknown' && WRITTEN_AT && Date.parse(t.latestDate) > WRITTEN_AT;
    }).sort(function (a, b) { return Date.parse(b.latestDate) - Date.parse(a.latestDate); });
    var list = byId('new-list');
    list.textContent = '';
    fresh.forEach(function (t) {
      var p = document.createElement('p'), b = document.createElement('b');
      b.textContent = String(t.sender || '').replace(/^"?([^"<]*?)"?\s*<([^>]+)>.*$/, function (_, n, e) { return n.trim() || e; });
      p.appendChild(b);
      p.appendChild(document.createTextNode(': ' + (t.subject || '(no subject)')));
      list.appendChild(p);
    });
    byId('new-mail').hidden = !fresh.length;

    var at = new Date(facts.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    var parts = [];
    if (cleared) parts.push(cleared + (cleared === 1 ? ' item' : ' items') + ' ticked for you');
    if (toConfirm) parts.push(toConfirm + (toConfirm === 1 ? ' looks' : ' look') + ' done, please confirm');
    if (fresh.length) parts.push(fresh.length + (fresh.length === 1 ? ' new email' : ' new emails'));
    say('Checked at ' + at + '. ' + (parts.length ? parts.join(', ') + '.' : 'Nothing has changed.'));
  }

  settleStories(false);
  try { settle(JSON.parse(document.body.getAttribute('data-signs')), {}); } catch (e) {}
  count();
  check(true);
})();
