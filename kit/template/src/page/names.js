// Who a text is from, if the Mac's contacts do not say: a number on the page has the button
// "Who is this?" beside it. The name typed there shows at once in every place, on every device,
// and the next briefing uses it. All of them are under "Names" in the settings.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, people = C.given.people || [];
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  var personOf = function (k) { return people.filter(function (p) { return p.k === k; })[0]; };
  var typed = function (k) { return (C.get('names').map || {})[k]; };
  /** The name that counts: what was typed, also if it was emptied, or else what the briefing found. */
  function nameOf(p) { var t = typed(p.k); return t ? t.name || '' : p.name; }
  function shownAs(p) { return nameOf(p) || (p.guess ? p.guess + '?' : p.shown); }

  function save(p, name) {
    var before = typed(p.k), put = function (value) { return C.change('names', function (d) { d.map = d.map || {}; if (value) d.map[p.k] = value; else delete d.map[p.k]; return d; }); };
    return put({ name: name, at: new Date().toISOString() }).then(function () {
      B.say(C.state === 'here' ? 'Kept in this browser only. Your briefing cannot see it yet: see “Help” under Settings.' : name ? p.shown + ' is ' + name + ' from now on.' : 'The name is gone.', 'Undo', function () {
        // Written down as it was, also if that was no name, so that no briefing remembers the other.
        put(before || { name: p.name, at: new Date().toISOString() }).catch(function () {});
      });
    }, function () { B.say('That could not be saved. Check your connection and try again.'); throw new Error('not saved'); });
  }

  // ── on the page ─────────────────────────────────────────────────────────────
  function set(x, text) { if (x.textContent !== text) x.textContent = text; }
  function draw() {
    people.forEach(function (p) {
      var shown = shownAs(p), at = '="' + p.k + '"]';
      all('[data-num' + at).forEach(function (x) { set(x, shown); });
      all('[data-who-num' + at).forEach(function (x) { x.setAttribute('data-who', shown); });
      all('[data-who-is' + at).forEach(function (x) { x.hidden = !!nameOf(p); });
    });
    list();
  }

  function form(p, done) {
    var f = el('form', 'who-form'), label = el('label'), input = el('input'), ok = el('button', 'kit-btn', 'Save'), no = el('button', 'link-btn', 'Cancel');
    f.noValidate = true;
    label.appendChild(el('span', '', 'Who has ' + p.shown + '?')); label.appendChild(input);
    input.type = 'text'; input.maxLength = 60; input.autocomplete = 'off'; input.placeholder = 'Their name'; input.setAttribute('list', 'names-known');
    input.value = nameOf(p) || p.guess;
    ok.type = 'submit'; no.type = 'button';
    [label, ok, no].forEach(function (x) { f.appendChild(x); });
    if (p.guess && !nameOf(p)) f.appendChild(el('p', 'small', 'This is a guess, from what they wrote. Change it if it is wrong.'));
    no.addEventListener('click', function () { done(); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = input.value.trim();
      if (!name) { input.focus(); return; }
      ok.disabled = true;
      save(p, name).then(function () { done(); }, function () { ok.disabled = false; });
    });
    return f;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.who-is'), p = b && personOf(b.getAttribute('data-who-is'));
    if (!p) return;
    e.preventDefault(); e.stopPropagation();
    if (b.nameForm) { b.nameForm.remove(); b.nameForm = null; b.setAttribute('aria-expanded', 'false'); return; }
    var f = b.nameForm = form(p, function () { f.remove(); b.nameForm = null; b.setAttribute('aria-expanded', 'false'); if (!b.hidden) b.focus(); });
    b.setAttribute('aria-expanded', 'true');
    (b.closest('.meta, .sources') || b).after(f);
    f.querySelector('input').focus(); f.querySelector('input').select();
  });

  // Names that are known from the mail, so that the same person gets the same one.
  var known = el('datalist'), seen = {};
  known.id = 'names-known';
  (C.given.rows || []).forEach(function (r) { var n = r[2]; if (n && !/@/.test(n) && !seen[n] && known.childElementCount < 300) { seen[n] = 1; var o = el('option'); o.value = n; known.appendChild(o); } });
  document.body.appendChild(known);

  // ── in the settings ─────────────────────────────────────────────────────────
  var box = document.getElementById('names-list'), rows = {};
  function list() {
    if (!box) return;
    if (!people.length) { box.textContent = ''; box.appendChild(el('li', '', 'Everybody who texted you is in your contacts.')); return; }
    people.forEach(function (p) {
      var r = rows[p.k];
      if (!r) {
        r = rows[p.k] = { li: el('li'), input: el('input'), says: el('span', 'small') };
        var label = el('label'); label.appendChild(el('span', '', p.shown)); label.appendChild(r.input);
        r.input.type = 'text'; r.input.maxLength = 60; r.input.autocomplete = 'off'; r.input.setAttribute('list', 'names-known');
        r.input.placeholder = p.guess ? p.guess + '?' : 'Who is this?';
        r.input.addEventListener('change', function () { var name = r.input.value.trim(); if (name !== nameOf(p)) save(p, name).catch(function () {}); });
        r.li.appendChild(label); r.li.appendChild(r.says); box.appendChild(r.li);
      }
      var name = nameOf(p);
      if (document.activeElement !== r.input && r.input.value !== name) r.input.value = name;
      set(r.says, typed(p.k) || p.by === 'you' ? (name ? 'You typed this.' : 'No name.') : p.by === 'mail' ? 'From their email, ' + p.email + '.' : p.guess ? 'A guess, from what they wrote.' : '');
    });
  }

  C.watch(draw);
  // Parts of the page that are drawn later, such as an opened task, follow.
  var waits = 0;
  new MutationObserver(function () { if (!waits) waits = setTimeout(function () { waits = 0; draw(); }, 60); }).observe(document.querySelector('main'), { childList: true, subtree: true });
})();
