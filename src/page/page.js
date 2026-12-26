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
    box.addEventListener('change', function () { setTick(box, box.checked); });
    var at = Date.parse(load()[idsOf(box)[0]]) || 0;
    if (at && at >= askedAt(box)) show(box, true);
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
      ? 'This was written yesterday, so “tomorrow” on this page means today.'
      : 'This was written ' + days + ' days ago. A newer briefing has not come through, so some of it may be out of date.';
    late.parentNode.hidden = false;
    late.hidden = false;
    if (all('.day').some(function (b) { return b.getAttribute('data-day') === today; })) pick(today);
  }

  // ── check for updates ───────────────────────────────────────────────────────
  // Reads the newest published facts and settles what Ben has answered since.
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

  async function check() {
    var btn = byId('check'), password = null;
    try { password = sessionStorage.getItem('briefing.key'); } catch (e) {}
    if (!password) { say('Reload the page and type your password to check for updates.'); return; }
    btn.disabled = true;
    say('Checking…');
    try {
      var res = await fetch('status.enc?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('status ' + res.status);
      var facts = await open(new Uint8Array(await res.arrayBuffer()), password);
      if ((Date.parse(facts.generatedAt) || 0) < WRITTEN_AT) say('Nothing newer than this briefing yet.');
      else apply(facts);
    } catch (e) {
      say('Could not check just now. The briefing is as it was written.');
    } finally { btn.disabled = false; }
  }
  byId('check').addEventListener('click', check);

  function apply(facts) {
    var byName = {}, threads = facts.threads || [];
    threads.forEach(function (t) { [t.key].concat(t.aliases || []).forEach(function (k) { if (!byName[k]) byName[k] = t; }); });

    var cleared = 0;
    all('.row .tick[data-thread]').forEach(function (box) {
      if (box.checked) return;
      var names = box.getAttribute('data-thread').split(' ').map(decodeURIComponent);
      var t = names.map(function (k) { return byName[k]; }).filter(Boolean)[0];
      var answered = t && Date.parse(t.answeredAt || (t.latestFromMe ? t.latestDate : ''));
      if (!answered || answered <= askedAt(box)) return;
      setTick(box, true);
      cleared++;
    });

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
    if (cleared) parts.push(cleared + (cleared === 1 ? ' item' : ' items') + ' done');
    if (fresh.length) parts.push(fresh.length + (fresh.length === 1 ? ' new email' : ' new emails'));
    say('Mail checked at ' + at + '. ' + (parts.length ? parts.join(', ') + '.' : 'Nothing has changed.'));
  }

  settleStories(false);
  count();
})();
