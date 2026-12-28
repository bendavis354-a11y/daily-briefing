// The introduction and the settings, one page at #start: how to read the briefing, the
// buckets, what matters, and help. It opens by itself the first time.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, given = C.given;
  var byId = function (id) { return document.getElementById(id); };
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var page = byId('start-page'), saved = byId('start-saved'), tabs = all('[data-step-tab]', page).map(function (b) { return b.getAttribute('data-step-tab'); }), tab = 'read', touched = false;

  function show(name) {
    tab = name;
    all('[data-step-tab]', page).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-step-tab') === name)); });
    all('[data-step-body]', page).forEach(function (p) { p.hidden = p.getAttribute('data-step-body') !== name; });
    var next = tabs[tabs.indexOf(name) + 1];
    byId('start-next').textContent = next ? 'Next: ' + byId('start-page').querySelector('[data-step-tab="' + next + '"]').textContent.toLowerCase() : 'Go to my briefing';
    saved.textContent = '';
    page.scrollTop = 0;
  }
  all('[data-step-tab]', page).forEach(function (b) { b.addEventListener('click', function () { touched = true; show(b.getAttribute('data-step-tab')); }); });
  byId('start-next').addEventListener('click', function () {
    touched = true;
    var next = tabs[tabs.indexOf(tab) + 1];
    if (next) show(next); else page.close();
  });
  page.addEventListener('input', function () { touched = true; });

  // ── saving, and saying so ───────────────────────────────────────────────────
  var LATER = 'Saved. New mail is sorted this way from your next briefing on.';
  function save(name, edit, said) {
    saved.textContent = 'Saving…';
    var slow = setTimeout(function () { saved.textContent = 'Still saving. Keep this page open for a moment.'; }, 10000);
    return C.change(name, edit).then(function () {
      saved.textContent = C.state === 'here' ? 'Kept in this browser only. Your briefing cannot see it yet: see “Help”.' : said || LATER;
    }, function () { saved.textContent = 'That could not be saved. Check your connection and try again.'; }).then(function () { clearTimeout(slow); });
  }
  var stamp = function (list) { return { list: list, at: new Date().toISOString() }; };
  function edit(id, change) { return save('buckets', function (d) { var list = d.list || []; list.forEach(function (b) { if (b.id === id) change(b); }); return stamp(list); }); }

  /** Keeps what is typed: a moment after the last key, and at once when the field is left. */
  function typed(input, fn) {
    var timer, last = input.value;
    var go = function () { clearTimeout(timer); if (input.value === last) return; last = input.value; fn(input.value.trim()); };
    input.addEventListener('focus', function () { last = input.value; });
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(go, 1500); });
    input.addEventListener('change', go);
  }

  // ── the buckets ─────────────────────────────────────────────────────────────
  var box = byId('bucket-list'), drawn = '', open = {};
  function rule(text) {
    var t = text.trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, '$1').replace(/^mailto:/, '');
    if (/^[^\s@]+\.[^\s@]{2,}$/.test(t)) t = '@' + t.replace(/^www\./, '');
    return /^[^\s@]*@[^\s@]+\.[^\s@]+$/.test(t) ? t : '';
  }
  function draw() {
    var list = C.get('buckets').list || [], now = JSON.stringify(list.map(function (b) { return [b.id, b.from]; }));
    // Drawn anew only when a bucket or a sender came or went, so nothing jumps while someone types.
    if (now === drawn) {
      list.forEach(function (b) { [['', b.name], ['-about', b.about || '']].forEach(function (x) { var i = byId('bucket-' + b.id + x[0]); if (i && i !== document.activeElement) i.value = x[1]; }); });
      return;
    }
    drawn = now; box.textContent = '';
    list.forEach(function (b, i) {
      var li = el('li', 'bucket'), id = 'bucket-' + b.id;
      var name = el('input'); name.type = 'text'; name.maxLength = 40; name.id = id; name.value = b.name;
      var about = el('textarea'); about.rows = 2; about.maxLength = 300; about.id = id + '-about'; about.value = b.about || '';
      var field = function (label, input) { var l = el('label'); l.appendChild(el('span', '', label)); l.appendChild(input); return l; };
      li.appendChild(field('Name', name)); li.appendChild(field('What belongs here, in your own words', about));
      typed(name, function (v) { if (v) edit(b.id, function (x) { x.name = v; }); });
      typed(about, function (v) { edit(b.id, function (x) { x.about = v; }); });

      var more = el('details'), rules = (b.from || []).length; more.open = !!open[b.id];
      more.appendChild(el('summary', '', rules ? 'Always from ' + (rules === 1 ? b.from[0] : rules + ' senders') + ', order, delete' : 'Certain senders, order, delete'));
      more.addEventListener('toggle', function () { open[b.id] = more.open; });
      li.appendChild(more);
      var from = el('div', 'bucket-from'); from.appendChild(el('span', 'small', (b.from || []).length ? 'Always from:' : 'Always from: nobody yet'));
      (b.from || []).forEach(function (f) {
        var x = el('button', 'chip', f); x.type = 'button'; x.appendChild(el('span', '', '×')); x.setAttribute('aria-label', 'Remove ' + f);
        x.addEventListener('click', function () { edit(b.id, function (d) { d.from = (d.from || []).filter(function (y) { return y !== f; }); }); });
        from.appendChild(x);
      });
      more.appendChild(from);
      var who = el('input'); who.type = 'text'; who.placeholder = 'name@example.com or example.com'; who.autocapitalize = 'off'; who.spellcheck = false;
      var add = el('button', 'plain', 'Add'); add.type = 'button';
      var put = function () {
        var r = rule(who.value);
        if (!r) { saved.textContent = 'That does not look like a mail address or a website.'; return; }
        who.value = ''; who.blur();
        save('buckets', function (d) { (d.list || []).forEach(function (x) { x.from = (x.from || []).filter(function (y) { return y !== r; }); if (x.id === b.id) x.from.push(r); }); return stamp(d.list || []); }, 'Saved. This counts at once.');
      };
      add.addEventListener('click', put); who.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); put(); } });
      var adder = el('div', 'adder'); adder.appendChild(field('Always put mail from this person or company here', who)); adder.appendChild(add); more.appendChild(adder);

      var tools = el('div', 'bucket-tools');
      var act = function (label, fn, off) { var x = el('button', 'link-btn', label); x.type = 'button'; x.disabled = !!off; x.setAttribute('aria-label', label + ' “' + b.name + '”'); x.addEventListener('click', fn); tools.appendChild(x); };
      var swap = function (by) { return function () { save('buckets', function (d) { var l = d.list || [], at = l.map(function (x) { return x.id; }).indexOf(b.id), to = at + by; if (at >= 0 && l[to]) { var y = l[to]; l[to] = l[at]; l[at] = y; } return stamp(l); }, 'Saved.'); }; };
      act('Move up', swap(-1), !i); act('Move down', swap(1), i === list.length - 1);
      act('Delete', function () {
        save('buckets', function (d) { return stamp((d.list || []).filter(function (x) { return x.id !== b.id; })); });
        B.say('Deleted “' + b.name + '”. Its mail is under “Everything else”.', 'Undo', function () { save('buckets', function (d) { var l = d.list || []; l.splice(i, 0, b); return stamp(l); }); });
      });
      more.appendChild(tools); box.appendChild(li);
    });
    byId('bucket-new').hidden = list.length >= 30;
  }
  byId('bucket-new').addEventListener('click', function () {
    touched = true;
    var id = 'b' + Date.now().toString(36);
    save('buckets', function (d) { return stamp((d.list || []).concat([{ id: id, name: 'New bucket', about: '', from: [] }])); }, 'Added. Give it a name and say what belongs in it.');
    draw();
    var name = byId('bucket-' + id); if (name) { name.focus(); name.select(); }
  });

  // ── what matters ────────────────────────────────────────────────────────────
  var wish = { always: byId('wish-always'), never: byId('wish-never') };
  Object.keys(wish).forEach(function (k) {
    fillWishes();
    typed(wish[k], function (v) { save('wishes', function (d) { d[k] = v; return d; }, 'Saved. Your next briefing goes by this.'); });
  });
  function fillWishes() { Object.keys(wish).forEach(function (k) { if (document.activeElement !== wish[k]) wish[k].value = C.get('wishes')[k] || ''; }); }

  // ── opening ─────────────────────────────────────────────────────────────────
  B.page('start', page, function () { drawn = ''; draw(); fillWishes(); show(tab); });
  all('.open-start').forEach(function (b) { b.addEventListener('click', function () { touched = true; tab = b.getAttribute('data-at') || 'read'; if (page.open) show(tab); else B.open('start'); }); });
  var seen = function () { return !!C.get('page').welcomed; }, first = !seen() && !location.hash;
  page.addEventListener('close', function () {
    byId('start-page-title').textContent = 'Settings';
    // Once it was open for real, it is not the first time any more.
    if (!seen()) C.change('page', function (d) { d.welcomed = d.welcomed || new Date().toISOString(); return d; }).catch(function () {});
  });
  if (first) { byId('start-page-title').textContent = 'Welcome'; B.show('start'); }
  C.watch(function () {
    draw(); fillWishes();
    // Another device has seen the introduction already.
    if (first && !touched && seen() && page.open) { first = false; page.close(); }
    byId('start-here').hidden = C.state !== 'here';
  });
})();
