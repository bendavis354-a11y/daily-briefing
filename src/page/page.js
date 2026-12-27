// Runs in Ben's browser, inside the page the password unlocks. The password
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
    var d = new Date(iso), days = Math.round((Date.parse(newYork(new Date())) - Date.parse(newYork(d))) / 86400000);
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
  function count() {
    var open = all('.row .tick').filter(function (b) { return !b.checked && !b.closest('.off'); }).length;
    byId('open-count').textContent = open;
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
  all('.row .tick').forEach(function (box) {
    var sign = box.checked && auto()[idsOf(box)[0]];
    if (sign) explain(box, sign);
  });

  // ── the week, the folded parts and the account buttons ──────────────────────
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

  all('.filters button').forEach(function (b) {
    b.addEventListener('click', function () {
      var want = b.getAttribute('data-show');
      all('.filters button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      all('[data-acct]').forEach(function (el) { el.classList.toggle('off', want !== 'all' && el.getAttribute('data-acct') !== want); });
      // A heading with nothing left under it goes too.
      all('[data-holds]').forEach(function (el) {
        el.classList.toggle('off', want !== 'all' && !all(el.getAttribute('data-holds'), el).some(function (x) { return !x.classList.contains('off'); }));
      });
      var none = byId('none-here');
      if (none) none.hidden = want === 'all' || all('.stories .story').some(function (x) { return !x.classList.contains('off'); });
      count();
    });
  });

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
  function newYork(d) {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  var today = newYork(new Date());
  if (BRIEF_DATE && today > BRIEF_DATE) {
    var days = Math.round((Date.parse(today) - Date.parse(BRIEF_DATE)) / 86400000);
    var late = byId('late');
    late.textContent = days === 1
      ? (document.body.getAttribute('data-schedule') === 'today' ? 'This was written yesterday, so “today” on this page means yesterday.' : 'This was written yesterday, so “tomorrow” on this page means today.')
      : 'This was written ' + days + ' days ago. A newer briefing has not come through, so some of it may be out of date.';
    late.parentNode.hidden = false;
    late.hidden = false;
    if (all('.day').some(function (b) { return b.getAttribute('data-day') === today; })) pick(today);
  }

  // ── check for updates ───────────────────────────────────────────────────────
  // Reads the newest published facts and settles what Ben has done since. It looks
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
      var res = await fetch('status.enc?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('status ' + res.status);
      var bytes = new Uint8Array(await res.arrayBuffer());
      // Every publish has a new salt, so the same salt is the same file.
      var file = String(bytes.slice(4, 20));
      if (quiet && file === lastFile) return;
      var facts = await open(bytes, password);
      lastFile = file;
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
    all('.row .tick').forEach(function (box) {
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
