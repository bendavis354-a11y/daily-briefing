// Runs in Ben's browser, inside the page the password unlocks. The password
// screen writes this document in place, so it may already be fully loaded here.
(function () {
  'use strict';
  var WRITTEN_AT = Date.parse(document.body.getAttribute('data-written')) || 0;
  var BRIEF_DATE = document.body.getAttribute('data-date');
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var byId = function (id) { return document.getElementById(id); };

  /** What is kept in this browser under a name, and shared with his other devices (sync.js). */
  function read(name) { try { return JSON.parse(localStorage.getItem(name)) || {}; } catch (e) { return {}; } }
  function keep(name, map) { try { localStorage.setItem(name, JSON.stringify(map)); } catch (e) {} }
  function newYork(d) {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  var today = newYork(new Date());
  /** "Tue, Mar 16". Days are plain dates, so no time zone can move them. */
  function dayName(date, long) { return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric' }); }
  function addDays(date, n) { return new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function short(s, n) { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n).trim() + '…' : s; }

  // ── ticks ───────────────────────────────────────────────────────────────────
  // Kept in this browser under the same name the current page uses, so a box
  // ticked on one stays ticked on the other. A tick settles what was asked up to
  // that moment: if someone asks again later, the item comes back. Whatever is kept
  // here can also be shared with his other devices; see the end of this file.
  var STORE = 'briefing.tasks.done.v1';
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save(map) { try { localStorage.setItem(STORE, JSON.stringify(map)); } catch (e) {} }
  function idsOf(box) { return [box.getAttribute('data-task-id')].concat((box.getAttribute('data-tasks') || '').split(' ')).filter(Boolean).map(decodeURIComponent); }
  function askedAt(box) { return Number(box.getAttribute('data-asked')) || 0; }
  /** When it was finished, or 0: ticked on one of his devices, or on record when this was written. */
  function doneAt(box) {
    var id = idsOf(box)[0], at = Date.parse(load()[id]) || 0, known = Number(box.getAttribute('data-done')) || 0, no = undone()[id];
    return at && at >= askedAt(box) ? at : known && !(no && Date.parse(no.at) >= known) ? known : 0;
  }

  function setTick(box, on) {
    // Ticked again under Done, by a slip: it was finished when it was, not now. A newer
    // question on the same thread would otherwise count as answered.
    var known = on && Number(box.getAttribute('data-done')), map = load(), stamp = new Date(known || Date.now()).toISOString();
    if (known) allow(box);
    idsOf(box).forEach(function (id) { if (on) map[id] = stamp; else delete map[id]; });
    save(map);
    all('.tick').forEach(function (b) { if (b.getAttribute('data-task-id') === box.getAttribute('data-task-id')) show(b, on); });
    settleStories(true);
    count();
  }
  function show(box, on) {
    box.checked = on;
    var row = box.closest('.row, .step');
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
  function allow(box) {
    var map = undone();
    delete map[idsOf(box)[0]];
    try { localStorage.setItem(UNDONE, JSON.stringify(map)); } catch (e) {}
  }
  // Which ticks were made for him, and on what sign, so the reason outlives a reload.
  var AUTO = 'briefing.tasks.auto.v1';
  function auto() { try { return JSON.parse(localStorage.getItem(AUTO)) || {}; } catch (e) { return {}; } }
  function remember(box, sign) {
    var map = auto(), old = Date.now() - 30 * 86400000;
    Object.keys(map).forEach(function (id) { if (!(map[id].on > old)) delete map[id]; });
    idsOf(box).forEach(function (id) {
      if (sign) map[id] = { sure: true, how: sign.how, at: sign.at, calendar: !!sign.calendar, on: Date.now() };
      else delete map[id];
    });
    try { localStorage.setItem(AUTO, JSON.stringify(map)); } catch (e) {}
  }
  function twins(box) { return all('.tick').filter(function (b) { return b.getAttribute('data-task-id') === box.getAttribute('data-task-id'); }); }
  function clearSign(box) {
    twins(box).forEach(function (b) {
      b.sign = null;
      var old = b.closest('.row, .step').querySelector('.sign');
      if (old) old.remove();
    });
    nextSteps();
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
      else b.closest('.step-line').after(note);
    });
    nextSteps();
  }
  /** The one line a closed story shows: what is left to do in it. */
  function nextSteps() {
    all('.story[data-yours]').forEach(function (story) {
      var boxes = all('.todo .tick', story), undoneYet = boxes.filter(function (b) { return !b.checked; }), left = undoneYet.filter(function (b) { return !isLater(b); });
      if (!boxes.length) return;
      story.querySelector('.next').textContent = undoneYet.length && !left.length ? 'Put off until ' + dayName(undoneYet.map(function (b) { return laterOf(b).until; }).sort()[0]) + '.'
        : !left.length ? (story.querySelector('.badge').hidden ? 'Nothing left for you to do here.' : 'What was asked before is done. Open it for what is new.')
        : left.some(function (b) { return b.sign && !b.sign.sure; }) ? 'This looks done. Open it to say if it is.'
        : 'To do: ' + left[0].closest('.step').querySelector('.what').textContent + (left.length > 1 ? ', and ' + (left.length - 1) + ' more' : '');
    });
  }

  // When every step of a story is done, so are the older to-dos it stands for.
  function settleStories(write) {
    var map = load(), signs = auto();
    nextSteps();
    all('.story[data-yours]').forEach(function (story) {
      var boxes = all('.todo .tick', story);
      if (!boxes.length) return;
      var done = boxes.every(function (b) { return b.checked; });
      var was = story.classList.contains('settled');
      story.classList.toggle('settled', done);
      story.querySelector('.turn').hidden = !done;
      if (!write || done === was) return;
      // Ticked by itself only if each of its steps was; else it is his doing.
      var itself = done && boxes.every(function (b) { return signs[idsOf(b)[0]]; });
      (story.getAttribute('data-tasks') || '').split(' ').filter(Boolean).map(decodeURIComponent).forEach(function (id) {
        if (done) map[id] = new Date().toISOString(); else delete map[id];
        if (itself) signs[id] = { sure: true, how: 'Its steps were done', at: map[id], on: Date.now() }; else delete signs[id];
      });
    });
    if (!write) return;
    save(map);
    try { localStorage.setItem(AUTO, JSON.stringify(signs)); } catch (e) {}
  }
  // Every task has its row under Tasks. Stories and projects repeat the ones they are about.
  function isAside(row) {
    var id = idsOf(row.querySelector('.tick'))[0], moved = put()[id];
    return moved && Date.parse(moved.at) >= askedAt(row.querySelector('.tick')) ? moved.aside : row.hasAttribute('data-aside');
  }
  function count() {
    var rows = all('#task-list .row'), n = { open: 0, later: 0, done: 0, aside: 0 }, more = [];
    rows.forEach(function (r) {
      var is = stateOf(r);
      n[is]++;
      if (is === 'open' && text(r, 'kind') !== 'story') more.push(r);
    });
    all('.open-count').forEach(function (el) { el.textContent = n.open; });
    // The briefing shows stories. What is on the list beside them gets one line there.
    var first = more.sort(ORDER.due)[0], line = byId('more-tasks'), due = first && first.querySelector('.open-task .small');
    line.hidden = !first;
    if (first) line.querySelector('span').textContent = more.length + (more.length === 1 ? ' more task is' : ' more tasks are') + ' not part of these. ' + (more.length === 1 ? 'It is: ' : 'First: ') + first.querySelector('.what').textContent + (due ? ', ' + due.textContent : '') + '.';
    Object.keys(n).forEach(function (k) { document.querySelector('[data-tab="' + k + '"] .n').textContent = n[k]; });
    document.querySelector('[data-tab="later"]').hidden = !n.later && current !== 'later';
    all('[data-open-in]').forEach(function (el) {
      var id = el.getAttribute('data-open-in');
      var left = rows.filter(function (r) { return text(r, 'project') === id && stateOf(r) === 'open'; }).length;
      var is = standing(id);
      el.textContent = is.state === 'done' ? 'Finished ' + dayOf(is.at).toLowerCase().replace(/\b(mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/g, function (d) { return d.charAt(0).toUpperCase() + d.slice(1); }) : left ? left + (left === 1 ? ' task' : ' tasks') : 'Nothing for you to do';
    });
  }
  document.addEventListener('change', function (e) {
    var box = e.target, sign = box.sign, before = snap();
    if (!box.classList || !box.classList.contains('tick')) return;
    // Without a sign it still means "not done as of now", so nothing older ticks it again.
    if (!box.checked) refuse(box, sign && sign.sure ? sign : { how: '', at: new Date().toISOString() });
    remember(box, null);
    clearSign(box);
    setTick(box, box.checked);
    var back = comesBack(idsOf(box)[0], box.checked);
    if (box.checked) offerUndo('Done: ' + wordsOf(box) + '.' + (back ? ' It comes back ' + dayName(back) + '.' : ''), before, function () { if (sign) explain(box, sign); });
  });
  // A reply the brief suggests: what he copies is what he made of it.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copy-from]');
    if (!b) return;
    var field = byId(b.getAttribute('data-copy-from'));
    var say = function (text) { b.textContent = text; setTimeout(function () { b.textContent = 'Copy it'; }, 2500); };
    var byHand = function () { field.focus(); field.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (x) {} say(ok ? 'Copied' : 'Press and hold the text to copy it'); };
    if (navigator.clipboard) navigator.clipboard.writeText(field.value).then(function () { say('Copied'); }, byHand); else byHand();
  });
  // ── a task opened ───────────────────────────────────────────────────────────
  // The box ticks it. The rest of the line opens it: what was written, how the matter
  // stands, by when. The list under Tasks holds that once; an action in a story and a row
  // in a project borrow it when they are opened.
  var opened = 0;
  function aboutOf(line) {
    var panel = line.querySelector('.about'), id = line.querySelector('.tick').getAttribute('data-task-id');
    if (!panel) {
      var row = all('.row', list).filter(function (r) { return r.querySelector('.tick').getAttribute('data-task-id') === id; })[0], from = row && row.querySelector('.about');
      panel = from ? from.cloneNode(true) : document.createElement('div');
      panel.removeAttribute('id');
      panel.className = 'about'; panel.hidden = true;
      // In its own story that part is right beside it.
      if (line.classList.contains('step')) { var story = panel.querySelector('[data-from-story]'); if (story) story.remove(); }
      if (line.classList.contains('step')) line.querySelector('.step-line').after(panel); else line.querySelector('div').appendChild(panel);
    }
    if (!panel.firstElementChild) { var none = document.createElement('p'); none.textContent = 'There is nothing more to show for this one.'; panel.appendChild(none); }
    if (!panel.id) panel.id = 'about-' + (++opened);
    return panel;
  }
  function openTask(line, open) {
    var b = line.querySelector('.open-task'), panel = aboutOf(line);
    b.setAttribute('aria-expanded', String(open)); b.setAttribute('aria-controls', panel.id);
    panel.hidden = !open;
  }
  document.addEventListener('click', function (e) {
    var line = e.target.closest && e.target.closest('.row, .step'), b = line && line.querySelector('.open-task');
    if (!b) return;
    // Links, buttons and what is open already keep their own meaning, and marking words is not pressing.
    if (!b.contains(e.target) && (e.target.closest('a, button, input, select, textarea, label, form, .about, .reply, .photo, .sign, .later-form, .kit') || String(getSelection()))) return;
    openTask(line, b.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-to-story]'), el = a && document.querySelector('.story[data-story="' + a.getAttribute('data-to-story') + '"]');
    if (el) { e.preventDefault(); toStory(el); }
  });
  function wordsOf(box) { return short(box.closest('.row, .step').querySelector('.what').textContent, 60); }

  // ── taking back what was just pressed ───────────────────────────────────────
  // Everything as it was before, entry by entry, so nothing that came in from another
  // device meanwhile is lost. Unlike unticking, it leaves no "this is not done" behind.
  function snap() {
    var is = {};
    [STORE, UNDONE, AUTO, PUT, LATER, OWN, CHOICES, PARTS].forEach(function (name) { is[name] = read(name); });
    return is;
  }
  function offerUndo(words, before, after) {
    var then = snap();
    toast(words + ' ', 'Undo', function () {
      Object.keys(before).forEach(function (name) {
        var now = read(name), was = before[name], had = then[name], same = JSON.stringify;
        Object.keys(Object.assign({}, was, had)).forEach(function (id) {
          if (same(was[id]) === same(had[id]) || same(now[id]) !== same(had[id])) return;
          if (id in was) now[id] = was[id]; else delete now[id];
        });
        keep(name, now);
      });
      drawAll();
      if (after) after();
    });
  }
  /** Show every box as it is kept: when the page opens, and when another device changed something. */
  function redraw() {
    var signs = auto();
    all('.tick').forEach(function (box) { show(box, !!doneAt(box)); });
    all('#task-list .tick').forEach(function (box) {
      var sign = box.checked && signs[idsOf(box)[0]];
      // He undid this on one device before another one saw the same sign and ticked it.
      if (sign && refused(box, sign)) { remember(box, null); clearSign(box); setTick(box, false); }
      else if (sign) { if (!box.hasAttribute('data-done') && (!box.sign || !box.sign.sure)) explain(box, sign); }
      else if (box.checked || (box.sign && box.sign.sure)) clearSign(box);
    });
    drawLater(); settleStories(false); hideRows(); count(); placeRows();
  }
  /** Everything the page draws from what is kept: after Undo, and when another device changed something. */
  function drawAll() { drawOwn(); drawProjects(); redraw(); arrange(); }

  // ── tasks ───────────────────────────────────────────────────────────────────
  // Moving a task to or from "Set aside" is kept in this browser, like the ticks,
  // and holds until someone writes there again.
  var PUT = 'briefing.tasks.aside.v1';
  function put() { try { return JSON.parse(localStorage.getItem(PUT)) || {}; } catch (e) { return {}; } }
  var list = byId('task-list'), current = 'open';
  var picks = { find: byId('task-find'), sort: byId('task-sort'), kind: byId('task-kind'), acct: byId('task-acct'), project: byId('task-project') };
  var KINDS = { story: 'From the stories', email: 'Email', text: 'Texts', event: 'Calendar', own: 'Your own' };
  var NOTES = {
    open: '', later: 'You put these off. Each comes back by itself on its day, or sooner if someone writes to you about it.', done: 'What you ticked and what was ticked for you, in the last 30 days. Untick anything that is not done after all, and it goes back on your list.',
    aside: 'These do not seem to need you, each with the reason. Move back any that do.'
  };
  function stateOf(row) { var box = row.querySelector('.tick'); return box.checked ? 'done' : isLater(box) ? 'later' : isAside(row) ? 'aside' : 'open'; }
  function text(row, name) { return row.getAttribute('data-' + name) || ''; }
  var ORDER = {
    // What he asked to be reminded of comes first.
    due: function (a, b) { return !text(a, 'back') - !text(b, 'back') || (text(a, 'due') || '9999').localeCompare(text(b, 'due') || '9999') || text(a, 'place') - text(b, 'place'); },
    new: function (a, b) { return text(b, 'when') - text(a, 'when'); },
    old: function (a, b) { return (Number(text(a, 'when')) || Infinity) - (Number(text(b, 'when')) || Infinity) || 0; },
    who: function (a, b) { return !text(a, 'who') - !text(b, 'who') || text(a, 'who').localeCompare(text(b, 'who')) || ORDER.new(a, b); },
    project: function (a, b) { var x = kept(text(a, 'project')), y = kept(text(b, 'project')); return !x - !y || (x || '').localeCompare(y || '') || ORDER.due(a, b); },
    kind: function (a, b) { var k = Object.keys(KINDS); return k.indexOf(text(a, 'kind')) - k.indexOf(text(b, 'kind')) || ORDER.new(a, b); }
  };
  function finished(row) { return doneAt(row.querySelector('.tick')); }
  function dayOf(at) {
    var days = Math.round((Date.parse(newYork(new Date())) - Date.parse(newYork(new Date(at)))) / 86400000);
    return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : new Date(at).toLocaleDateString([], days < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' });
  }
  /** Put the rows in order under their headings and hide what does not match. On paper: all that is open. */
  function arrange(paper) {
    var tab = paper === true ? 'open' : current;
    var words = picks.find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), sort = picks.sort.value, last = null, shown = 0;
    all('.head', list).forEach(function (h) { h.remove(); });
    // What is done has no due date left; what counts is when.
    picks.sort.options[0].textContent = tab === 'done' ? 'Date done' : tab === 'later' ? 'Return day' : 'Due date';
    all('.row', list).sort(tab === 'done' && sort === 'due' ? function (a, b) { return finished(b) - finished(a); } : tab === 'later' && sort === 'due' ? function (a, b) { return until(a).localeCompare(until(b)); } : ORDER[sort]).forEach(function (row) {
      var says = row.textContent.toLowerCase();
      var fits = stateOf(row) === tab && (paper === true || (!picks.kind.value || text(row, 'kind') === picks.kind.value) && (!picks.acct || !picks.acct.value || text(row, 'acct') === picks.acct.value) && (!picks.project || !picks.project.value || text(row, 'project') === picks.project.value) &&
        words.every(function (w) { return says.indexOf(w) >= 0; }));
      row.hidden = !fits;
      if (fits) {
        shown++;
        var head = sort === 'due' ? (tab === 'open' ? (text(row, 'back') ? 'You asked to be reminded' : text(row, 'group')) : tab === 'done' ? dayOf(finished(row)) : tab === 'later' ? 'Back on ' + dayName(until(row), true) : '') : sort === 'kind' ? KINDS[text(row, 'kind')] : sort === 'who' ? text(row, 'who') || 'No one in particular' : sort === 'project' ? kept(text(row, 'project')) || 'Not in a project' : '';
        if (head && head !== last) {
          var li = document.createElement('li'), h = document.createElement('h3');
          li.className = 'head'; h.textContent = last = head; li.appendChild(h); list.appendChild(li);
        }
        var mine = row.hasAttribute('data-own-task'), move = row.querySelector('.move'), off = row.querySelector('.put-off');
        move.textContent = tab === 'later' ? 'Put back now' : mine ? 'Change' : tab === 'aside' ? 'Move to my tasks' : 'Set aside';
        move.hidden = tab === 'done';
        off.textContent = tab === 'later' ? 'Pick another day' : 'Remind me later';
        off.hidden = tab === 'done' || tab === 'aside';
      }
      list.appendChild(row);
    });
    var narrowed = words.length || picks.kind.value || (picks.acct && picks.acct.value) || (picks.project && picks.project.value);
    var none = byId('task-none');
    none.hidden = shown > 0;
    none.textContent = narrowed ? 'Nothing matches. Clear the search or the filters to see the rest.' : { open: 'Nothing is waiting on you.', later: 'Nothing is put off.', done: 'Nothing ticked yet.', aside: 'Nothing is set aside.' }[tab];
    byId('task-note').textContent = NOTES[tab];
    byId('task-note').hidden = !NOTES[tab];
    // On a phone the filters are folded away, so the button says when one is on.
    var on = [picks.kind, picks.acct, picks.project].filter(function (x) { return x && x.value; }).length;
    byId('task-more').textContent = on ? 'Filter, ' + on + ' on' : 'Filter';
  }
  byId('task-more').addEventListener('click', function () {
    byId('task-more').setAttribute('aria-expanded', String(byId('task-tools').classList.toggle('all')));
  });
  all('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      showTab(b.getAttribute('data-tab'));
    });
  });
  function showTab(tab) {
    current = tab;
    all('[data-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-tab') === tab)); });
    closeForms(); arrange(); count();
  }
  Object.keys(picks).forEach(function (k) { if (picks[k]) picks[k].addEventListener('input', arrange); });
  // Printed from the Briefing, the tasks come after it: what is open, not every tab at once.
  window.addEventListener('beforeprint', function () { if (place !== 'tasks') arrange(true); });
  window.addEventListener('afterprint', arrange);
  list.addEventListener('click', function (e) {
    var b = e.target.closest('.move, .put-off'), row = b && b.closest('.row'), box = row && row.querySelector('.tick');
    if (!b) return;
    if (b.classList.contains('put-off')) { openLater(row); return; }
    if (current !== 'later' && row.hasAttribute('data-own-task')) { openOwn(row.getAttribute('data-own-task'), row); return; }
    var before = snap(), map = put(), next = nextTo(row), words = wordsOf(box);
    closeForms();
    if (current === 'later') { putOff(box, ''); words = 'Back on your list: ' + words + '.'; }
    else {
      var aside = !isAside(row);
      map[idsOf(box)[0]] = { aside: aside, at: new Date().toISOString() };
      keep(PUT, map);
      words = (aside ? 'Set aside: ' : 'Moved to your tasks: ') + words + '.';
    }
    redraw(); arrange(); next();
    offerUndo(words, before);
  });
  /** Where the keyboard goes on once a row has left the list. */
  function nextTo(row) {
    var next = row.nextElementSibling;
    return function () { var to = next && !next.hidden && next.querySelector('.acts button:not([hidden])'); (to || picks.find).focus({ preventScroll: true }); };
  }
  /** What he set aside or put off leaves its project too. */
  function hideRows() {
    all('#task-list .row').forEach(function (row) {
      var id = row.querySelector('.tick').getAttribute('data-task-id'), is = stateOf(row);
      all('.project-body .row').forEach(function (r) { if (r.querySelector('.tick').getAttribute('data-task-id') === id) r.hidden = is === 'aside' || is === 'later'; });
    });
  }
  function closeForms() {
    var note = byId('toast');
    if (note) note.classList.remove('is-on'); // it is about what he did before this
    ownForm.hidden = laterForm.hidden = true;
    byId('own-open').setAttribute('aria-expanded', 'false');
  }

  // ── remind me later ─────────────────────────────────────────────────────────
  // Off the list until a day he picks. A newer message on it brings it back before that,
  // the same way it brings back what he ticked.
  var LATER = 'briefing.tasks.later.v1', laterForm = byId('later-form'), laterRow = null;
  function laterOf(box) {
    var mine = read(LATER)[idsOf(box)[0]], best = box.hasAttribute('data-until') ? { until: box.getAttribute('data-until'), on: Number(box.getAttribute('data-put')) } : null;
    if (mine && !(best && best.on > mine.on)) best = mine;
    return best && best.until && best.on >= askedAt(box) ? best : null;
  }
  function isLater(box) { var l = laterOf(box); return !!l && l.until > today; }
  function until(row) { var l = laterOf(row.querySelector('.tick')); return l ? l.until : ''; }
  /** Put a task off until a day, or bring it back with ''. */
  function putOff(box, day) {
    var map = read(LATER), ids = idsOf(box), on = Date.now(), id = box.getAttribute('data-task-id');
    // The older to-dos behind a story go with the last of its steps.
    all('.story[data-yours]').forEach(function (story) {
      var steps = all('.todo .tick', story);
      if (!steps.some(function (b) { return b.getAttribute('data-task-id') === id; })) return;
      if (!day || steps.every(function (b) { return b.checked || isLater(b) || b.getAttribute('data-task-id') === id; })) ids = ids.concat((story.getAttribute('data-tasks') || '').split(' ').filter(Boolean).map(decodeURIComponent));
    });
    ids.forEach(function (x) { if (map[x]) on = Math.max(on, map[x].on + 1); });
    ids.forEach(function (x) { map[x] = { until: day, on: on }; });
    keep(LATER, map);
  }
  function openLater(row) {
    var due = text(row, 'due').slice(0, 10), week = addDays(today, (8 - new Date(today + 'T12:00:00Z').getUTCDay()) % 7 || 7), month = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1, 12)).toISOString().slice(0, 10);
    var days = { day: addDays(today, 1), week: week, month: month }, names = { day: 'Tomorrow', week: 'Next week', month: 'Next month' }, open = laterRow === row && !laterForm.hidden;
    closeForms();
    if (open) return;
    laterRow = row;
    all('[data-until-in]', laterForm).forEach(function (b) {
      var k = b.getAttribute('data-until-in');
      b.setAttribute('data-day-is', days[k]);
      b.textContent = names[k] + ', ' + dayName(days[k]);
    });
    byId('later-day').value = ''; byId('later-day').min = days.day; byId('later-ok').hidden = true;
    byId('later-due').textContent = due ? (due < today ? 'It was due ' : 'It is due ') + dayName(due) + '.' : '';
    row.appendChild(laterForm); laterForm.hidden = false;
    laterForm.querySelector('button').focus({ preventScroll: true });
    if (laterForm.getBoundingClientRect().bottom > window.innerHeight) laterForm.scrollIntoView({ block: 'nearest' });
  }
  function pickLater(day) {
    if (!laterRow || !(day > today)) return;
    var before = snap(), box = laterRow.querySelector('.tick'), next = nextTo(laterRow);
    closeForms(); putOff(box, day);
    redraw(); arrange(); next();
    offerUndo('Off your list until ' + dayName(day) + '.', before);
  }
  all('[data-until-in]').forEach(function (b) { b.addEventListener('click', function () { pickLater(b.getAttribute('data-day-is')); }); });
  // A phone reports a day while he is still turning the pages of the calendar, so it waits for OK.
  byId('later-day').addEventListener('input', function () { byId('later-ok').hidden = !(this.value > today); });
  byId('later-day').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pickLater(this.value); } });
  byId('later-ok').addEventListener('click', function () { pickLater(byId('later-day').value); });
  byId('later-cancel').addEventListener('click', function () { closeForms(); laterRow.querySelector('.put-off').focus(); });
  /** Say on each row and step what was put off and what has come back. */
  function drawLater() {
    all('#task-list .row').forEach(function (row) {
      var l = laterOf(row.querySelector('.tick'));
      row.setAttribute('data-back', l && l.until <= today && !row.querySelector('.tick').checked ? l.until : '');
    });
    all('.todo .tick').forEach(function (box) {
      var words = box.closest('.step').querySelector('.open-task'), l = laterOf(box), note = words.querySelector('.until'), off = l && l.until > today && !box.checked;
      if (!off) { if (note) note.remove(); return; }
      if (!note) { note = document.createElement('span'); note.className = 'small until'; words.insertBefore(note, words.lastElementChild); }
      note.textContent = ' Put off until ' + dayName(l.until);
    });
  }

  // ── his own tasks ───────────────────────────────────────────────────────────
  // Kept like the ticks and drawn here, so that one he adds is on the list at once. The
  // next briefing takes it into its memory, and brings it along to his other devices.
  var OWN = 'briefing.tasks.own.v1', ownForm = byId('own-form'), given = JSON.parse(list.getAttribute('data-own')), ownId = '', ownIn = '';
  /** All he says about a task. What he leaves out is empty, so that it can be taken away again. */
  function allOf(o) { return { text: o.text, due: o.due || '', time: o.time || '', repeat: o.repeat || '', note: o.note || '', files: o.files || [], project: o.project || '' }; }
  /** What is kept of it: without what is empty. */
  function entry(o, made, on) {
    var out = { text: o.text, due: o.due || '', project: o.project || '', made: made, on: on };
    ['time', 'repeat', 'note'].forEach(function (k) { if (o[k]) out[k] = o[k]; });
    if (o.files && o.files.length) out.files = o.files.map(function (f) { return { id: f.id, name: f.name, type: f.type, size: f.size }; });
    return out;
  }
  function ownTasks() {
    var store = read(OWN), ticked = load(), out = {}, over = {}, dropped = false;
    given.list.forEach(function (t) { out[t.id] = Object.assign({}, t); });
    given.gone.forEach(function (g) { over[g.id] = g.at; });
    Object.keys(store).forEach(function (id) {
      var o = store[id];
      // Finished long ago, and no longer on the page either.
      if (!out[id] && !o.gone && Date.parse(ticked[id]) < Date.now() - 30 * 86400000) { delete store[id]; dropped = true; return; }
      // A device he has not opened for weeks still has them as they were then.
      if (over[id] >= o.on || (out[id] && out[id].on > o.on)) return;
      if (o.gone) delete out[id]; else out[id] = Object.assign({ id: id }, out[id], allOf(o), { made: o.made });
    });
    if (dropped) keep(OWN, store);
    return out;
  }
  /** The heading a due date goes under, counted from the day of the briefing like the others. */
  function groupOf(due) {
    var n = due ? Math.round((Date.parse(due) - Date.parse(BRIEF_DATE)) / 86400000) : null;
    return n === null ? 'When you can' : n < 0 ? 'Overdue' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? 'By ' + new Date(due + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) : 'Later';
  }
  function drawOwn() {
    var tasks = ownTasks(), have = {};
    all('[data-own-task]', list).forEach(function (row) {
      var id = row.getAttribute('data-own-task');
      if (tasks[id]) { have[id] = row; return; }
      if (row.contains(ownForm)) byId('add-task').after(ownForm);
      row.remove();
    });
    Object.keys(tasks).forEach(function (id) {
      var t = tasks[id], row = have[id];
      if (!row) {
        row = byId('own-blank').content.firstElementChild.cloneNode(true);
        var box = row.querySelector('.tick');
        box.setAttribute('data-task-id', encodeURIComponent(id));
        if (t.doneAt) box.setAttribute('data-done', t.doneAt);
        if (t.until) { box.setAttribute('data-until', t.until); box.setAttribute('data-put', t.put); }
        row.setAttribute('data-own-task', id);
        list.appendChild(row);
        show(box, !!doneAt(box));
      }
      row.querySelector('.what').textContent = t.text;
      row.querySelector('.tick').setAttribute('aria-label', 'Done: ' + t.text);
      var words = row.querySelector('.open-task'), by = words.querySelector('.small');
      if (by) by.remove();
      if (t.due) { by = document.createElement('span'); by.className = 'small'; by.textContent = (t.due < today ? 'was due ' : 'by ') + dayName(t.due) + (t.time ? ', ' + clockOf(t.time) : '') + (t.repeat ? '. ' + AGAIN[t.repeat] : ''); words.insertBefore(by, words.lastElementChild); words.insertBefore(document.createTextNode(' '), by); }
      var more = row.querySelector('.extras');
      if (more) more.remove();
      more = extrasOf(t);
      if (more) words.parentNode.appendChild(more);
      aboutOwn(row.querySelector('.about'), t);
      row.setAttribute('data-due', t.due ? t.due + 'T' + (t.time || '24:00') : '');
      row.setAttribute('data-group', groupOf(t.due));
      row.setAttribute('data-when', t.made || 0);
      row.setAttribute('data-place', -(t.made || 0));
      row.setAttribute('data-from', t.project || '');
    });
  }
  /** What one of his own opens to. His notes and files stand in the row already. */
  function aboutOwn(panel, t) {
    var add = function (name, words) {
      var field = el('div', 'field'), side = el('div');
      field.appendChild(el('h4', '', name)); side.appendChild(el('p', '', words)); field.appendChild(side); panel.appendChild(field);
    };
    panel.textContent = '';
    if (t.due) add('Due', dayName(t.due, true) + (t.time ? ', ' + clockOf(t.time) : ''));
    if (t.repeat) add('Comes back', AGAIN[t.repeat] + (t.doneAt ? '' : '. When you tick it, the next one is due ' + dayName(nextOn(t.due, t.repeat), true)) + '.');
    if (kept(t.project)) add('Project', kept(t.project));
    if (t.made) add('Added', 'By you, ' + new Date(Number(t.made)).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }) + '.');
    if (!t.note && !(t.files || []).length && !t.doneAt) add('Add more', 'Press “Change” under Tasks to write a note or attach a link, a file or a photo.');
  }
  // ── what a task of his own holds: when it comes back, notes, links and files ─
  var AGAIN = { day: 'Every day', week: 'Every week', weeks: 'Every two weeks', month: 'Every month', year: 'Every year' };
  function clockOf(time) { return new Date('2000-01-01T' + time + ':00Z').toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).replace(':00', ''); }
  /** The first day after today that it falls on. */
  function nextOn(day, every) {
    for (var n = 1; ; n++) {
      var d = new Date(day + 'T12:00:00Z'), date = d.getUTCDate();
      if (every === 'day') d.setUTCDate(date + n);
      else if (every === 'week' || every === 'weeks') d.setUTCDate(date + n * (every === 'week' ? 7 : 14));
      else {
        d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n * (every === 'month' ? 1 : 12));
        // The 31st is the last day of a shorter month.
        d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
      }
      var is = d.toISOString().slice(0, 10);
      if (is > today) return is;
    }
  }
  /**
   * Ticked, a task that repeats makes the next one, under a name that follows from its own, so
   * that two devices make the same one. Unticked, that one goes again. Answers with its day.
   */
  function comesBack(id, on) {
    var tasks = ownTasks(), t = tasks[id];
    if (!t || !t.repeat || !t.due) return '';
    var store = read(OWN), ticked = load(), base = id.replace(/x\d{8}$/, ''), day = on ? nextOn(t.due, t.repeat) : '', next = base + 'x' + day.replace(/-/g, '');
    var newer = function (x) { return Math.max(Date.now(), store[x] ? store[x].on + 1 : 0); };
    if (on && !(tasks[next] || ticked[next])) store[next] = entry(Object.assign({}, t, { due: day }), Date.now(), newer(next));
    if (!on) Object.keys(tasks).forEach(function (x) { if (x !== id && x.replace(/x\d{8}$/, '') === base && tasks[x].due > t.due && !ticked[x]) store[x] = { gone: true, on: newer(x) }; });
    keep(OWN, store);
    drawOwn(); drawProjects(); redraw(); arrange();
    return day;
  }
  function el(tag, cls, words) { var x = document.createElement(tag); if (cls) x.className = cls; if (words) x.textContent = words; return x; }
  function iconOf(kind) { return byId('icons').content.querySelector('[data-icon="' + kind + '"]').firstElementChild.cloneNode(true); }
  function linkTo(href, words, kind) {
    var a = el('a', 'open-link');
    a.href = href; a.target = '_blank'; a.rel = 'noopener';
    a.appendChild(iconOf(kind)); a.appendChild(el('span', '', words));
    return a;
  }
  /** Named like the links of the briefing itself (links.mjs). */
  function nameOf(url) {
    var is = appOf(url), host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
    return { kind: is.kind, words: is.kind === 'call' ? 'Join on ' + is.app : is.kind === 'file' ? is.app : is.app ? 'Open in ' + is.app : host };
  }
  function extrasOf(t) {
    var out = el('div', 'extras');
    if (t.note) {
      var p = el('p', 'own-note');
      t.note.split(/(https?:\/\/[^\s<>"']+)/).forEach(function (part, i) {
        if (!(i % 2)) { if (part) p.appendChild(document.createTextNode(part)); return; }
        var url = part.replace(/[.,;:!?)]+$/, ''), is = nameOf(url);
        p.appendChild(linkTo(url, is.words, is.kind));
        if (url.length < part.length) p.appendChild(document.createTextNode(part.slice(url.length)));
      });
      out.appendChild(p);
    }
    (t.files || []).forEach(function (f) {
      var b = el('button', 'open-link'), busy = sending === f.id;
      b.type = 'button'; b.setAttribute('data-file', f.id); b.setAttribute('data-of', t.id);
      b.appendChild(iconOf('file')); b.appendChild(el('span', '', f.name));
      out.appendChild(b);
      if (busy) out.appendChild(el('span', 'small', 'Sending it to your other devices…'));
    });
    if (t.help) {
      var src = el('span', 'src'), words = el('span'), a = el(t.help.href ? 'a' : 'span', '', t.help.label);
      if (t.help.href) { a.href = t.help.href; a.target = '_blank'; a.rel = 'noopener'; }
      words.appendChild(document.createTextNode('See: ')); words.appendChild(a);
      src.appendChild(iconOf(t.help.kind)); src.appendChild(words); out.appendChild(src);
      (t.help.links || []).forEach(function (l) { out.appendChild(linkTo(l.href, l.label, l.kind)); });
    }
    return out.firstChild ? out : null;
  }

  // Where the pieces of a sent file are is kept apart from the task, so that sending one is
  // no change to the task that Undo would have to know about.
  var FILES = 'briefing.files.v1', TRASH = 'briefing.files.trash.v1', fileBox = makeFileBox(window), sending = '', refusedAt = 0;
  function piecesOf(f) { var is = read(FILES)[f.id]; return (is && is.parts) || f.parts || []; }
  function filesInUse() {
    var tasks = ownTasks();
    return [].concat.apply([], Object.keys(tasks).map(function (id) { return tasks[id].files || []; }));
  }
  /** Send what is only here to the other devices, one at a time. */
  function sendFiles() {
    if (sending || !ticks.ready() || Date.now() - refusedAt < 60000) return;
    var wait = filesInUse().filter(function (f) { return !piecesOf(f).length; });
    if (!wait.length) return;
    sending = '?';
    fileBox.ids().then(function (here) {
      var f = wait.filter(function (x) { return here.indexOf(x.id) >= 0; })[0];
      if (!f) { sending = ''; return; }
      sending = f.id; drawOwn();
      return fileBox.get(f.id).then(ticks.sendFile).then(function (parts) {
        var map = read(FILES);
        map[f.id] = { parts: parts, on: Date.now() };
        keep(FILES, map);
      }, function () { refusedAt = Date.now(); toast('“' + short(f.name, 40) + '” could not be sent to your other devices. It is kept on this one, and is tried again later.', '', null); })
        .then(function () { sending = ''; drawOwn(); fillProjects(); ticks.touched(); sendFiles(); });
    }).catch(function () { sending = ''; });
  }
  /** Files he took away, or whose task is long gone: a day later, so that Undo still works. */
  function sweep() {
    var trash = read(TRASH), used = filesInUse(), pieces = [].concat.apply([], used.map(piecesOf)), map = read(FILES), old = given.old || [];
    Object.keys(map).forEach(function (id) { if (!used.some(function (f) { return f.id === id; })) map[id].parts.forEach(function (p) { if (!(p in trash)) trash[p] = Date.now(); }); });
    old.forEach(function (p) { if (!(p in trash)) trash[p] = 1; });
    var due = Object.keys(trash).filter(function (p) { return trash[p] && Date.now() - trash[p] > 86400000 && pieces.indexOf(Number(p)) < 0; });
    keep(TRASH, trash);
    if (due.length && ticks.ready()) ticks.dropPieces(due).then(function (gone) {
      var now = read(TRASH), files = read(FILES);
      gone.forEach(function (p) { if (old.indexOf(Number(p)) >= 0) now[p] = 0; else delete now[p]; });
      Object.keys(files).forEach(function (id) { if (files[id].parts.every(function (p) { return gone.indexOf(String(p)) >= 0; })) delete files[id]; });
      keep(TRASH, now); keep(FILES, files); ticks.touched();
    });
    fileBox.ids().then(function (ids) {
      ids.forEach(function (id) { if (!used.some(function (f) { return f.id === id; }) && Date.now() - parseInt(id.slice(1, 9), 36) > 2 * 86400000) fileBox.drop(id); });
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-file]');
    if (!b) return;
    var t = ownTasks()[b.getAttribute('data-of')], f = t && t.files.filter(function (x) { return x.id === b.getAttribute('data-file'); })[0], name = b.lastElementChild, shown = b.nextElementSibling;
    if (!f) return;
    if (shown && shown.classList.contains('photo')) { URL.revokeObjectURL(shown.src); shown.remove(); return; }
    name.textContent = 'Opening…';
    fileBox.get(f.id).then(function (bytes) {
      return bytes || (piecesOf(f).length ? ticks.fetchFile(piecesOf(f)).then(function (got) { if (got) fileBox.put(f.id, got.buffer).catch(function () {}); return got; }) : null);
    }).catch(function () { return undefined; }).then(function (bytes) {
      name.textContent = f.name;
      if (!bytes) { toast(bytes === null ? 'This file is still only on the device where you added it.' : 'The file could not be opened just now. Try again in a minute.', '', null); return; }
      var photo = /^image\/(?!svg)/.test(f.type), url = URL.createObjectURL(new Blob([bytes], { type: photo ? f.type : 'application/octet-stream' }));
      if (photo) { var img = el('img', 'photo'); img.alt = f.name; img.src = url; b.after(img); return; }
      var a = el('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    });
  });

  // ── the form for them ───────────────────────────────────────────────────────
  var chosen = [], taking = 0, order = 0, round = 0, more = byId('own-more'), extra = byId('own-extra');
  function openMore(open) { extra.hidden = !open; more.setAttribute('aria-expanded', String(open)); more.hidden = open; }
  more.addEventListener('click', function () { openMore(true); byId('own-time').focus(); });
  function drawChosen() {
    var ul = byId('own-files');
    ul.textContent = '';
    chosen.forEach(function (f) {
      var li = el('li', '', f.name + ' '), b = el('button', 'link-btn', 'Take it off');
      b.type = 'button'; b.setAttribute('aria-label', 'Take off ' + f.name);
      b.addEventListener('click', function () { chosen = chosen.filter(function (x) { return x !== f; }); drawChosen(); byId('own-file').focus(); });
      li.appendChild(b); ul.appendChild(li);
    });
  }
  byId('own-file').addEventListener('change', function () {
    var says = byId('own-file-says'), files = Array.prototype.slice.call(this.files);
    this.value = ''; says.textContent = '';
    files.forEach(function (file) {
      if (chosen.length + taking >= 6) { says.textContent = 'Six files is the most for one task.'; return; }
      var place = ++order, mine = round; // the form may be about another task by the time a big photo is ready
      taking++; says.textContent = 'One moment…';
      fileBox.take(file).then(function (f) {
        if (f.problem) return f.problem;
        return fileBox.put(f.id, f.bytes).then(function () { 
          delete f.bytes; if (mine !== round) return '';
          f.place = place; chosen.push(f); chosen.sort(function (a, b) { return (a.place || 0) - (b.place || 0); });
          return '';
        });
      }).catch(function () { return 'This browser does not let the page keep “' + file.name + '”. Put it in Google Drive and paste its link in the notes.'; })
        .then(function (problem) { taking--; if (problem) says.textContent = problem; else if (!taking && says.textContent === 'One moment…') says.textContent = ''; drawChosen(); });
    });
  });
  // All of these are about a day, so without one it is today.
  ['own-time', 'own-repeat', 'own-cal'].forEach(function (id) {
    byId(id).addEventListener('change', function () { if ((this.type === 'checkbox' ? this.checked : this.value) && !byId('own-due').value) byId('own-due').value = today; });
  });
  /** Google Calendar's own form, filled in. It is on his calendar once he presses Save there. */
  function toCalendar(t) {
    var url = new URL(ownForm.getAttribute('data-calendar')), day = t.due.replace(/-/g, ''), RULE = { day: 'DAILY', week: 'WEEKLY', weeks: 'WEEKLY;INTERVAL=2', month: 'MONTHLY', year: 'YEARLY' };
    var hour = t.time && new Date(Date.parse(t.due + 'T' + t.time + ':00Z') + 3600000).toISOString().replace(/[-:]/g, '').slice(0, 15);
    url.searchParams.set('text', t.text);
    url.searchParams.set('dates', t.time ? day + 'T' + t.time.replace(':', '') + '00/' + hour : day + '/' + addDays(t.due, 1).replace(/-/g, ''));
    if (t.note) url.searchParams.set('details', t.note);
    if (t.repeat) url.searchParams.set('recur', 'RRULE:FREQ=' + RULE[t.repeat]);
    var a = el('a'); a.href = url.toString(); a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  }
  /** One form for adding and changing. It opens where it is needed: above the list, in a row, or in a project. */
  function openOwn(id, host, project) {
    var t = id ? ownTasks()[id] : {}, names = keptNames();
    closeForms();
    ownId = id || ''; ownIn = project || '';
    host.appendChild(ownForm); ownForm.hidden = false;
    byId('own-text').value = t.text || ''; byId('own-due').value = t.due || '';
    byId('own-time').value = t.time || ''; byId('own-repeat').value = t.repeat || ''; byId('own-note').value = t.note || '';
    byId('own-cal').checked = false; byId('own-file-says').textContent = '';
    round++; chosen = (t.files || []).slice(); drawChosen();
    openMore(!!(t.time || t.repeat || t.note || chosen.length));
    var pick = byId('own-project');
    pick.textContent = '';
    pick.add(new Option('No project', ''));
    Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); }).forEach(function (p) { pick.add(new Option(names[p], p)); });
    pick.value = names[t.project || project] ? t.project || project : '';
    byId('own-project-pick').hidden = !!project || !Object.keys(names).length;
    byId('own-label').textContent = id ? 'Your task' : 'What do you want to do?';
    byId('own-save').textContent = id ? 'Save' : 'Add it';
    byId('own-cancel').textContent = id ? 'Cancel' : 'Close';
    byId('own-remove').hidden = !id;
    byId('own-text').focus({ preventScroll: true });
    if (ownForm.getBoundingClientRect().bottom > window.innerHeight) ownForm.scrollIntoView({ block: 'nearest' });
  }
  byId('own-open').addEventListener('click', function () {
    if (!ownForm.hidden && !ownId && byId('add-task').contains(ownForm)) { closeForms(); return; }
    if (current !== 'open') showTab('open');
    openOwn('', byId('add-task'));
    byId('own-open').setAttribute('aria-expanded', 'true');
  });
  function closeOwn() {
    var row = ownId && ownForm.closest('.row');
    closeForms();
    var to = row ? row.querySelector('.move') : ownForm.parentNode.id === 'add-task' ? byId('own-open') : document.querySelector('[data-add-in="' + ownIn + '"]');
    if (to) to.focus({ preventScroll: true });
  }
  byId('own-cancel').addEventListener('click', closeOwn);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!ownForm.hidden) closeOwn(); else if (!laterForm.hidden) byId('later-cancel').click();
  });
  ownForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var store = read(OWN), words = byId('own-text').value.replace(/\s+/g, ' ').trim(), was = ownId && ownTasks()[ownId], now = Date.now(), before = snap();
    if (!words) return;
    if (taking) { byId('own-file-says').textContent = 'The file is not ready yet. One moment…'; return; }
    var id = ownId || 'own-' + now.toString(36) + Math.random().toString(36).slice(2, 5), due = byId('own-due').value, dated = /^\d{4}-\d\d-\d\d$/.test(due);
    var task = { text: words, due: dated ? due : '', time: dated ? byId('own-time').value.slice(0, 5) : '', repeat: dated ? byId('own-repeat').value : '', note: byId('own-note').value.trim(), files: chosen, project: ownIn || byId('own-project').value };
    store[id] = entry(task, (was && was.made) || now, Math.max(now, store[id] ? store[id].on + 1 : 0));
    keep(OWN, store);
    if (dated && byId('own-cal').checked) toCalendar(task);
    if (ownId) closeOwn();
    // Left open for the next one.
    else {
      ['own-text', 'own-due', 'own-time', 'own-repeat', 'own-note'].forEach(function (x) { byId(x).value = ''; });
      byId('own-cal').checked = false; round++; chosen = []; drawChosen(); openMore(false); byId('own-text').focus();
    }
    drawAll();
    offerUndo((was ? 'Changed: ' : 'On your list: ') + short(words, 60) + '.', before);
    sendFiles();
  });
  byId('own-remove').addEventListener('click', function () {
    var store = read(OWN), before = snap(), words = short(ownTasks()[ownId].text, 60), next = nextTo(ownForm.closest('.row'));
    store[ownId] = { gone: true, on: Math.max(Date.now(), store[ownId] ? store[ownId].on + 1 : 0) };
    keep(OWN, store);
    byId('add-task').appendChild(ownForm); closeForms();
    drawAll(); next();
    offerUndo('Removed: ' + words + '.', before);
  });
  // ── the places ──────────────────────────────────────────────────────────────
  // Briefing, Tasks, Projects and Search have an address each, and so has every project, so the
  // links are plain links, Back works and any of them can be bookmarked. Each place is
  // left where it was scrolled to; Tasks and Projects open at their top.
  var projectTab = document.querySelector('[data-place="projects"]'), place = 'briefing', left = {}, starting = false;
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  function wanted() { var m = location.hash.match(/^#project-([a-z0-9-]+)$/); return m && named(m[1]) ? m[1] : ''; }
  function follow() {
    var project = wanted(), view = location.hash === '#tasks' || location.hash === '#search' ? location.hash.slice(1) : /^#project/.test(location.hash) && !projectTab.hidden ? 'projects' : 'briefing';
    var to = view + (project ? ' ' + project : '');
    if (to === place) return;
    left[place] = window.scrollY;
    place = to;
    all('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    all('[data-place]').forEach(function (a) { if (a.getAttribute('data-place') === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    closeForms(); closeChoosers();
    if (view === 'tasks') arrange();
    if (view === 'search') lookFor();
    byId('project-list').hidden = !!project;
    bodies.forEach(function (p) { p.hidden = p.getAttribute('data-project-page') !== project; });
    placeRows();
    // What was just said about a project is said once.
    if (view !== 'projects' && (!said.hidden || starting)) { said.hidden = true; startForm(false); drawProjects(); }
    window.scrollTo(0, view === 'briefing' || view === 'search' ? left[view] || 0 : Math.min(window.scrollY, document.querySelector('header').offsetHeight));
    if (project) document.querySelector('[data-project-page="' + project + '"] h2').focus({ preventScroll: true });
  }
  function go(name) { location.hash = name; follow(); }
  window.addEventListener('hashchange', follow);
  window.addEventListener('popstate', follow);

  // ── projects ────────────────────────────────────────────────────────────────
  // Claude suggests or he starts one, he decides. What he chooses is kept like the ticks, with its moment:
  // a choice counts until a briefing that has taken it in says so itself.
  var CHOICES = 'briefing.projects.v1';
  var section = byId('view-projects'), bodies = all('[data-project-page]', section), said = byId('project-said'), local = byId('project-local'), shared = '';
  function choices() { return read(CHOICES); }
  /** What a project is now: { state, name }. */
  function standing(id) {
    var body = bodies.filter(function (b) { return b.getAttribute('data-project-page') === id; })[0], mine = choices()[id];
    if (!body) return { state: '' };
    var is = { state: body.getAttribute('data-state'), name: body.querySelector('[data-name]').getAttribute('data-was') || body.querySelector('[data-name]').textContent, at: Number(body.getAttribute('data-at')) || 0 };
    if (mine && mine.on > is.at) { is.state = mine.state; is.name = mine.name || is.name; is.at = mine.on; is.mine = true; }
    return is;
  }
  /** The name of a project he keeps or has finished, or ''. */
  function named(id) { var is = id && standing(id); return is && (is.state === 'kept' || is.state === 'done') ? is.name : ''; }
  function keptNames() {
    var names = {};
    bodies.forEach(function (b) { var id = b.getAttribute('data-project-page'); if (kept(id)) names[id] = kept(id); });
    return names;
  }
  /** One he started on the page is not in the briefing yet, so its card and page are made here. */
  function makeBodies() {
    var map = choices(), blank = byId('project-blank').innerHTML;
    Object.keys(map).forEach(function (id) {
      if (!/^mine-[a-z0-9]+$/.test(id) || !map[id].name || (map[id].state !== 'kept' && map[id].state !== 'done') || bodies.some(function (b) { return b.getAttribute('data-project-page') === id; })) return;
      var box = document.createElement('div'), words;
      box.innerHTML = blank.split('mine-blank').join(id);
      words = box.querySelector('[data-about-words]');
      box.querySelector('[data-project-card] .next').textContent = map[id].about || '';
      if (map[id].about) { words.textContent = 'What you said about it: “' + map[id].about + '”'; words.hidden = false; }
      byId('project-rows').appendChild(box.querySelector('[data-project-card]'));
      section.appendChild(box.querySelector('[data-project-page]'));
      bodies = all('[data-project-page]', section);
    });
  }
  /** The name of a project he keeps, or ''. */
  function kept(id) { var is = id && standing(id); return is && is.state === 'kept' ? is.name : ''; }
  function suggestionsOff() {
    var line = byId('project-on'), mine = choices()['*'];
    if (!line) return true;
    return mine && mine.on > Number(line.getAttribute('data-off-at')) ? mine.state === 'no' : !!line.getAttribute('data-off');
  }
  function choose(id, state, name) {
    var map = choices(), was = map[id];
    map[id] = { state: state, on: Math.max(Date.now(), was ? was.on + 1 : 0) };
    if (name || (was && was.name)) map[id].name = name || was.name;
    if (was && was.about) map[id].about = was.about;
    keep(CHOICES, map);
    drawProjects(); redraw();
  }
  /** One line on what just happened, with a way back. */
  function tellProject(words, undo) {
    said.textContent = words + ' ';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'link-btn'; b.textContent = 'Undo';
    b.addEventListener('click', function () { said.hidden = true; undo(); });
    said.appendChild(b);
    said.hidden = false;
    projectTab.hidden = false;
  }
  function drawProjects() {
    makeBodies(); assign();
    var off = suggestionsOff(), names = {}, ideas = 0, unknown = false, over = 0;
    bodies.forEach(function (body) {
      var id = body.getAttribute('data-project-page');
      all('[data-name="' + id + '"]').forEach(function (n) { if (!n.hasAttribute('data-was')) n.setAttribute('data-was', n.textContent); });
      var is = standing(id), idea = is.state === 'suggested' && !off;
      all('[data-name="' + id + '"]').forEach(function (n) { n.textContent = is.name; });
      all('[data-project-link="' + id + '"]').forEach(function (b) { b.hidden = is.state !== 'kept' && !(is.state === 'done' && b.hasAttribute('data-project-card')); });
      var card = section.querySelector('[data-project-card="' + id + '"]'), shelf = byId(is.state === 'done' ? 'project-rows-over' : 'project-rows'), line = body.querySelector('[data-over]'), none = body.querySelector('[data-no-overview]');
      if (card.parentNode !== shelf) shelf.appendChild(card);
      if (is.state === 'done') over++;
      line.hidden = is.state !== 'done';
      line.textContent = 'Finished ' + new Date(is.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + '.';
      all('.project-end [data-choose], .add-here', body).forEach(function (b) { b.hidden = b.hasAttribute('data-reopen') !== (is.state === 'done'); });
      if (none && !none.getAttribute('data-no-overview')) none.textContent = shared === 'off' ? 'Claude does not know about this project yet, because your ticks stay on this device.' : is.state === 'done' ? '' : 'The next briefing looks for the emails, texts and dates that belong to this, and writes here where it stands.';
      if (section.querySelector('[data-idea="' + id + '"]')) section.querySelector('[data-idea="' + id + '"]').hidden = !idea;
      if (idea) ideas++;
      if (is.state === 'kept') { names[id] = is.name; if (is.mine) unknown = true; }
    });
    byId('project-off').hidden = !ideas;
    local.hidden = !(unknown && shared === 'off');
    var many = Object.keys(names).length, fresh = byId('project-new');
    projectTab.hidden = !ideas && !many && !over && said.hidden && !starting;
    byId('project-over').hidden = !over;
    byId('start-line').hidden = !projectTab.hidden;
    byId('project-count').textContent = many || '';
    fresh.hidden = !ideas;
    fresh.innerHTML = ideas + '<span> new</span>';
    // The task page can group by project once there is one.
    var pickOne = picks.project, was = pickOne.value, group = picks.sort.querySelector('[value="project"]');
    while (pickOne.options.length > 1) pickOne.remove(1);
    Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); }).forEach(function (id) { pickOne.add(new Option(names[id], id)); });
    pickOne.value = names[was] ? was : '';
    byId('task-project-pick').hidden = !Object.keys(names).length;
    if (Object.keys(names).length && !group) picks.sort.add(new Option('Project', 'project'));
    if (!Object.keys(names).length && group) { if (picks.sort.value === 'project') picks.sort.value = 'due'; group.remove(); }
    fillProjects();
    if (place === 'tasks') arrange();
    drawOff();
  }
  // He can put any task in a project, or take it out. His word outranks what the briefing
  // worked out. For a chat, which covers many matters, it is about what was asked by then.
  var PARTS = 'briefing.projects.parts.v1';
  /** Write on every row which project it is in now, with a link to it. */
  function assign() {
    var parts = read(PARTS);
    all('.row', list).forEach(function (row) {
      var box = row.querySelector('.tick'), x = !row.hasAttribute('data-own-task') && parts[idsOf(box)[0]];
      if (!row.hasAttribute('data-from')) row.setAttribute('data-from', text(row, 'project'));
      if (x && /^imsg/.test(box.getAttribute('data-thread') || '') && askedAt(box) > x.on) x = null;
      var id = x ? x.project : text(row, 'from'), link = row.querySelector('.in-project');
      row.setAttribute('data-project', id);
      link.hidden = !kept(id);
      if (!link.hidden) { link.textContent = kept(id); link.setAttribute('href', '#project-' + id); }
    });
  }
  /** Each project shows the rows of the task list that are in it. */
  function fillProjects() {
    var rows = all('.row', list);
    bodies.forEach(function (body) {
      var id = body.getAttribute('data-project-page'), here = {};
      all('.row', body).forEach(function (r) { here[r.querySelector('.tick').getAttribute('data-task-id')] = r; });
      rows.forEach(function (row) {
        var box = row.querySelector('.tick'), key = box.getAttribute('data-task-id'), own = row.hasAttribute('data-own-task'), is = here[key], wasOpen = is && is.querySelector('.open-task').getAttribute('aria-expanded') === 'true';
        if (is && (own || text(row, 'project') !== id)) { is.remove(); is = null; }
        delete here[key];
        if (is || text(row, 'project') !== id) return;
        var li = document.createElement('li'), wide = box.parentNode.cloneNode(true), copy = wide.firstElementChild, div = document.createElement('div'), words = row.querySelector('.open-task').cloneNode(true);
        li.className = 'row'; words.setAttribute('aria-expanded', 'false'); words.removeAttribute('aria-controls');
        div.appendChild(words);
        all('.why, .how, .extras', row).concat(row.querySelector('.meta .src') || []).forEach(function (el) { div.appendChild(el.cloneNode(true)); });
        li.appendChild(wide); li.appendChild(div);
        body.querySelector('[data-rows="open"]').appendChild(li);
        show(copy, box.checked);
        if (wasOpen) openTask(li, true);
      });
      // Gone from the list altogether: a task of his own that he removed.
      Object.keys(here).forEach(function (key) { here[key].remove(); });
    });
  }
  function setPart(row, project) {
    var id = idsOf(row.querySelector('.tick'))[0], own = row.hasAttribute('data-own-task'), map = read(own ? OWN : PARTS), on = Math.max(Date.now(), map[id] ? map[id].on + 1 : 0), t = own && ownTasks()[id];
    map[id] = own ? entry(Object.assign({}, t, { project: project }), t.made, on) : { project: project, on: on };
    keep(own ? OWN : PARTS, map);
  }
  function closeChoosers() {
    all('[data-chooser]', section).forEach(function (c) { c.hidden = true; c.textContent = ''; });
    all('[data-choose-tasks]', section).forEach(function (b) { b.setAttribute('aria-expanded', 'false'); b.textContent = 'Choose from your tasks'; });
  }
  /** Every open task with a box: ticked, it is in this project. */
  function openChooser(b) {
    var id = b.getAttribute('data-choose-tasks'), host = section.querySelector('[data-chooser="' + id + '"]'), open = host.hidden;
    closeForms(); closeChoosers();
    if (!open) return;
    b.setAttribute('aria-expanded', 'true'); b.textContent = 'Done choosing';
    host.hidden = false;
    var note = document.createElement('p');
    note.className = 'small'; note.textContent = 'Tick what belongs to this project.';
    host.appendChild(note);
    var rows = all('.row', list).filter(function (r) { var s = stateOf(r); return s === 'open' || s === 'later'; }).sort(ORDER.due);
    if (!rows.length) note.textContent = 'There is nothing on your list to choose from.';
    rows.forEach(function (row) {
      var label = document.createElement('label'), box = document.createElement('input'), span = document.createElement('span'), other = text(row, 'project');
      box.type = 'checkbox'; box.checked = other === id;
      span.textContent = row.querySelector('.what').textContent;
      if (other && other !== id && kept(other)) { var small = document.createElement('span'); small.className = 'small'; small.textContent = ' now in ' + kept(other); span.appendChild(small); }
      box.addEventListener('change', function () { setPart(row, box.checked ? id : ''); drawOwn(); drawProjects(); redraw(); });
      label.appendChild(box); label.appendChild(span); host.appendChild(label);
    });
  }
  function startForm(open) {
    starting = open;
    byId('project-form').hidden = !open;
    byId('project-start').setAttribute('aria-expanded', String(open));
    byId('project-start').hidden = open;
    if (open) { byId('project-name').value = byId('project-about').value = ''; byId('project-name').focus(); }
  }
  byId('project-start').addEventListener('click', function () { startForm(true); });
  byId('start-first').addEventListener('click', function () { starting = true; drawProjects(); go('projects'); startForm(true); });
  byId('project-cancel').addEventListener('click', function () { startForm(false); drawProjects(); if (projectTab.hidden) go('tasks'); else byId('project-start').focus(); });
  byId('project-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = byId('project-name').value.replace(/\s+/g, ' ').trim(), about = byId('project-about').value.replace(/\s+/g, ' ').trim(), map = choices(), id = 'mine-' + Date.now().toString(36);
    if (!name) return;
    map[id] = { state: 'kept', name: name, on: Date.now() };
    if (about) map[id].about = about;
    keep(CHOICES, map);
    startForm(false); drawProjects(); redraw(); go('project-' + id);
  });
  function drawOff() { var line = byId('project-on'); if (line) line.hidden = !suggestionsOff(); }
  /** In each project: what is open, then what is finished. Done on opening, so nothing jumps as he ticks. */
  function placeRows() {
    bodies.forEach(function (body) {
      var open = body.querySelector('[data-rows="open"]'), done = body.querySelector('[data-rows="done"]');
      all('.row', body).forEach(function (row) {
        var to = row.querySelector('.tick').checked ? done : open;
        if (row.parentNode !== to) to.appendChild(row);
      });
      body.querySelector('.none').hidden = all('.row', open).some(function (r) { return !r.hidden; });
      body.querySelector('[data-finished]').hidden = !done.children.length;
    });
  }
  function answer(b) {
    var id = b.getAttribute('data-for'), before = standing(id), state = b.getAttribute('data-choose');
    var waits = all('.row', list).filter(function (r) { return text(r, 'project') === id && stateOf(r) === 'open'; }).length;
    choose(id, state);
    if (state === 'kept') { said.hidden = true; if (before.state === 'suggested') section.querySelector('[data-project-card="' + id + '"]').focus(); else byId('view-projects').querySelector('[data-project-page="' + id + '"] h2').focus(); return; }
    tellProject('“' + before.name + '” ' + (state === 'done' ? 'is finished. ' + (waits ? 'What is still open stays on your list.' : 'You can still look things up in it below.') : before.state === 'kept' ? 'is put away. Your tasks are still on your list.' : 'will not be suggested again.'), function () { choose(id, before.state); });
    if (before.state === 'kept') go('projects');
  }
  // Pages of projects come and go, so their buttons are looked after from outside.
  section.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-choose')) answer(b);
    else if (b.hasAttribute('data-cancel')) b.closest('.rename').hidden = true;
    else if (b.hasAttribute('data-choose-tasks')) openChooser(b);
    else if (b.hasAttribute('data-add-in')) {
      var host = section.querySelector('[data-form-in="' + b.getAttribute('data-add-in') + '"]'), open = !ownForm.hidden && host.contains(ownForm);
      closeChoosers(); closeForms();
      if (!open) openOwn('', host, b.getAttribute('data-add-in'));
    } else if (b.hasAttribute('data-rename-open')) {
      var form = b.closest('.idea, .project-end').querySelector('.rename'), field = form.querySelector('input');
      form.hidden = !form.hidden;
      if (!form.hidden) { field.value = standing(form.getAttribute('data-rename')).name; field.focus(); field.select(); }
    }
  });
  section.addEventListener('submit', function (e) {
    var form = e.target, name;
    if (!form.classList.contains('rename')) return;
    e.preventDefault();
    name = form.querySelector('input').value.replace(/\s+/g, ' ').trim();
    if (!name) return;
    var is = standing(form.getAttribute('data-rename')).state;
    form.hidden = true;
    choose(form.getAttribute('data-rename'), is === 'done' ? 'done' : 'kept', name);
  });
  byId('project-off').addEventListener('click', function () {
    choose('*', 'no');
    tellProject('Claude will not suggest projects any more.', function () { choose('*', 'kept'); });
  });
  local.querySelector('button').addEventListener('click', function () { go('tasks'); openSetup(true); share.scrollIntoView({ block: 'center' }); });
  if (byId('project-on')) byId('project-on').querySelector('button').addEventListener('click', function () { choose('*', 'kept'); });

  // ── search everything ───────────────────────────────────────────────────────
  // It reads the page itself, closed parts too, and opens what it found where it is.
  var find = byId('find-all'), MOST_HITS = 8;
  var plain = function (s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase(); };
  /** The words of a part, without what is hidden for good or only a button. */
  function saying(el) {
    var copy = el.cloneNode(true);
    all('.open-link', copy).forEach(function (x) { if (x.tagName === 'BUTTON') x.replaceWith(x.textContent + ' '); });
    all('.open-task', copy).forEach(function (x) { x.replaceWith(x.textContent + ' '); });
    all('button:not(.toggle), form, [data-from-story], .suggested, .later-form, .chooser, .kit-copy, svg, .vh, [data-name][data-none]', copy).forEach(function (x) { x.remove(); });
    return copy;
  }
  function flash(el) {
    el.classList.add('found');
    el.scrollIntoView({ block: 'center' });
    setTimeout(function () { el.classList.remove('found'); }, 2500);
  }
  /** Unfold whatever a part of the page is folded into. */
  function reveal(el) {
    for (var up = el; up && up !== document.body; up = up.parentNode) {
      var b = up.id && document.querySelector('[data-opens~="' + up.id + '"]');
      if (b && !isOpen(b)) unfold(b, true);
      if (up.classList.contains('off')) { account.value = 'all'; account.dispatchEvent(new Event('change')); }
    }
    nameOpenAll();
  }
  function toStory(el, spot) {
    var top = el.querySelector('.toggle');
    if (spot && spot.closest('.line')) spot = null; // that line shows only while the story is closed
    go('briefing'); reveal(spot || el);
    if (top && !isOpen(top)) unfold(top, true);
    nameOpenAll();
    flash(spot || el);
  }
  function toTask(row, spot) {
    picks.find.value = picks.kind.value = picks.project.value = ''; if (picks.acct) picks.acct.value = '';
    go('tasks'); showTab(stateOf(row));
    // Found in what the row opens to: open it.
    if (spot && spot.closest('.about')) openTask(row, true);
    flash(row);
    row.querySelector('.tick').focus({ preventScroll: true });
  }
  var STATE = { done: 'Done', aside: 'Set aside', later: 'Put off' };
  /** Everything that can be found: its group, its name, the element, and how to open it. */
  function shelves() {
    var trailOf = function (el) { return function (spot) { toStory(el, spot); }; };
    return [
      ['Stories in this briefing', all('.story').map(function (el) { return { el: el, name: el.querySelector('.toggle').textContent, open: trailOf(el) }; })],
      ['Tasks', all('.row', list).map(function (row) { return { el: row, name: row.querySelector('.what').textContent, tag: STATE[stateOf(row)] || '', open: function (spot) { toTask(row, spot); } }; })],
      ['Projects', bodies.filter(function (b) { return named(b.getAttribute('data-project-page')); }).map(function (b) { var id = b.getAttribute('data-project-page'); return { el: b, name: named(id), tag: standing(id).state === 'done' ? 'Finished' : '', open: function (spot) { go('project-' + id); if (spot) flash(spot); } }; })],
      ['Good to know', all('.know-list > *').map(function (el) { return { el: el, name: '', open: trailOf(el) }; })],
      ['Maybe a plan', all('.proposal').filter(function (p) { return !p.hidden; }).map(function (el) { return { el: el, name: el.querySelector('b').textContent, open: trailOf(el) }; })],
      ['This week', all('.day-panel .event, .day-panel > p').map(function (el) { var day = el.closest('.day-panel'), h = el.querySelector('h3'); return { el: el, name: h ? h.textContent : '', tag: day.querySelector('h2').textContent, open: function () { go('briefing'); pick(day.getAttribute('data-day')); flash(el); } }; })]
    ];
  }
  /** The text with the searched words marked. */
  function marked(words, tag, cls, value) {
    var el = document.createElement(tag), rest = String(value).normalize('NFC'), low = Array.from(rest).map(function (c) { return plain(c).charAt(0) || ' '; }).join('');
    if (cls) el.className = cls;
    if (low.length !== rest.length) { el.textContent = rest; return el; }
    for (;;) {
      var first = -1, size = 0;
      words.forEach(function (w) { var i = low.indexOf(w); if (i >= 0 && (first < 0 || i < first || (i === first && w.length > size))) { first = i; size = w.length; } });
      if (first < 0) break;
      el.appendChild(document.createTextNode(rest.slice(0, first)));
      var m = document.createElement('mark'); m.textContent = rest.slice(first, first + size); el.appendChild(m);
      rest = rest.slice(first + size); low = low.slice(first + size);
    }
    el.appendChild(document.createTextNode(rest));
    return el;
  }
  /** The smallest part that holds the most of the words, to show and to go to. */
  function spotIn(el, words) {
    var best = null, most = 0;
    all('p, li, label, .open-task, h3, h4', el).forEach(function (part) {
      if (part.closest('.later-form, form, .chooser, .suggested, [data-from-story]')) return;
      var says = plain(part.textContent), n = words.filter(function (w) { return says.indexOf(w) >= 0; }).length;
      if (n > most || (n === most && n && best.contains(part))) { best = part; most = n; }
    });
    return best;
  }
  function around(value, words) {
    var s = String(value).replace(/\s+/g, ' ').trim(), low = plain(s), at = Math.min.apply(null, words.map(function (w) { var i = low.indexOf(w); return i < 0 ? Infinity : i; }));
    if (s.length <= 170 || at === Infinity) return short(s, 170);
    var from = Math.max(0, at - 60); if (from) from = s.indexOf(' ', from) + 1;
    return (from ? '…' : '') + short(s.slice(from), 170);
  }
  function lookFor() {
    var words = plain(find.value).trim().split(/\s+/).filter(Boolean), out = byId('find-list'), total = 0;
    out.textContent = '';
    var hits = function (says) { return words.length && words.every(function (w) { return says.indexOf(w) >= 0; }); };
    if (words.length) shelves().forEach(function (shelf) {
      var found = shelf[1].map(function (x) { x.says = saying(x.el).textContent + ' ' + x.name; return x; }).filter(function (x) { return hits(plain(x.says)); });
      if (!found.length) return;
      total += found.length;
      // A name that matches is likelier what he is after than a word somewhere in it.
      found.sort(function (a, b) { return hits(plain(b.name)) - hits(plain(a.name)); });
      var box = document.createElement('section'), h = document.createElement('h3'), ul = document.createElement('ul');
      box.className = 'hits'; h.textContent = shelf[0]; box.appendChild(h); box.appendChild(ul); out.appendChild(box);
      var add = function (x) {
        var li = document.createElement('li'), b = document.createElement('button'), spot = spotIn(x.el, words), words1 = spot ? around(saying(spot).textContent, words) : '';
        b.type = 'button'; b.className = 'hit';
        if (x.name) b.appendChild(marked(words, 'b', '', x.name));
        if (x.tag) { var t = document.createElement('span'); t.className = 'turn'; t.textContent = x.tag; b.appendChild(t); }
        if (words1 && plain(words1).indexOf(plain(x.name || '\n')) !== 0) b.appendChild(marked(words, 'span', 'hit-says', words1));
        else if (!x.name) b.appendChild(marked(words, 'span', 'hit-says', around(x.says, words)));
        b.addEventListener('click', function () { x.open(spot); });
        li.appendChild(b); ul.appendChild(li);
      };
      found.slice(0, MOST_HITS).forEach(add);
      if (found.length > MOST_HITS) {
        var more = document.createElement('button');
        more.type = 'button'; more.className = 'link-btn'; more.textContent = 'Show ' + (found.length - MOST_HITS) + ' more';
        more.addEventListener('click', function () { more.remove(); found.slice(MOST_HITS).forEach(add); });
        box.appendChild(more);
      }
    });
    var old = all('#earlier .old').filter(function (el) { el.hidden = !hits(plain(el.textContent)); return !el.hidden; });
    byId('earlier').hidden = !old.length;
    total += old.length;
    byId('find-says').textContent = !words.length ? 'This looks through the stories, your tasks, your projects, the week ahead, and stories from earlier briefings.' : total ? total + (total === 1 ? ' result' : ' results') : 'Nothing found. Try fewer letters, or only part of a name.';
  }
  find.addEventListener('input', lookFor);
  document.querySelector('[data-place="search"]').addEventListener('click', function (e) { e.preventDefault(); go('search'); find.focus({ preventScroll: true }); find.select(); });

  // ── the week, the folded parts and the account buttons ──────────────────────
  function pick(date) {
    all('.day').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-day') === date)); });
    all('.day-panel').forEach(function (p) { p.hidden = p.getAttribute('data-day') !== date; });
  }
  all('.day').forEach(function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-day')); }); });

  /** A box as high as the words in it. */
  function roomFor(area) { if (area && area.offsetParent) { area.style.height = 'auto'; area.style.height = area.scrollHeight + 2 + 'px'; } }
  function unfold(b, open) {
    b.setAttribute('aria-expanded', String(open));
    b.getAttribute('data-opens').split(' ').forEach(function (id) { byId(id).hidden = !open; if (open) roomFor(byId(id).querySelector('textarea')); });
    if (b.getAttribute('data-less')) b.textContent = b.getAttribute(open ? 'data-less' : 'data-more');
    if (b.classList.contains('toggle')) b.closest('.story').classList.toggle('open', open);
  }
  function isOpen(b) { return b.getAttribute('aria-expanded') === 'true'; }
  var stories = all('.toggle'), openAll = byId('open-all');
  function inSight() { return stories.filter(function (b) { return !b.closest('.story').classList.contains('off'); }); }
  function nameOpenAll() { if (openAll) openAll.textContent = inSight().every(isOpen) ? 'Close all' : 'Open all'; }
  all('[data-opens]').forEach(function (b) { b.addEventListener('click', function () { unfold(b, !isOpen(b)); nameOpenAll(); }); });
  if (openAll) openAll.addEventListener('click', function () {
    var open = !inSight().every(isOpen);
    inSight().forEach(function (b) { unfold(b, open); });
    nameOpenAll();
  });

  var account = byId('show-acct');
  if (account) account.addEventListener('change', function () {
    var want = account.value;
    all('#view-briefing .group [data-acct]').forEach(function (el) { el.classList.toggle('off', want !== 'all' && el.getAttribute('data-acct') !== want); });
    // A heading with nothing left under it goes too.
    all('[data-holds]').forEach(function (el) {
      el.classList.toggle('off', want !== 'all' && !all(el.getAttribute('data-holds'), el).some(function (x) { return !x.classList.contains('off'); }));
    });
    var none = byId('none-here');
    if (none) none.hidden = want === 'all' || all('.stories .story').some(function (x) { return !x.classList.contains('off'); });
    if (openAll) openAll.hidden = !inSight().length;
    nameOpenAll();
  });

  /** The line about possible plans names the ones he has not dropped (link-routing.mjs), and goes with the last. */
  function drawPlans() {
    if (!byId('plans')) return;
    var names = all('.proposal').filter(function (p) { return !p.hidden; }).map(function (p) { return p.querySelector('b').textContent; });
    byId('plan-names').textContent = names.join(', ') || 'none left';
    byId('plans').hidden = !names.length && byId('plans-in').hidden;
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.prop-drop')) setTimeout(drawPlans); });
  setTimeout(drawPlans);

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
      if ((!quiet || newYork(new Date()) > BRIEF_DATE) && await newerFile()) {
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
  /** Left open past midnight: what was put off until today comes back. */
  function newDay() { var is = newYork(new Date()); if (is !== today) { today = is; drawAll(); } }
  setInterval(function () { if (!document.hidden) { newDay(); check(true); ticks.sync(); } }, EVERY);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ticks.hurry(); return; }
    newDay();
    if (Date.now() - lastLook > 60000) check(true);
    if (ticks.stale(20000)) ticks.sync();
  });

  // What was said on a story's threads after the briefing was written, put in the
  // story itself. The write-up above it cannot take it into account, and says so.
  function showNews(byName) {
    all('.news').forEach(function (n) { n.remove(); });
    all('.story .badge').forEach(function (b) { b.hidden = true; });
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
      if (!part.classList.contains('story')) { part.appendChild(box); return; }
      add('p', 'small', 'The rest of this story was written before that.');
      var inside = part.querySelector('.inside'), badge = part.querySelector('.badge');
      inside.insertBefore(box, inside.firstChild);
      badge.textContent = said.length + (said.length === 1 ? ' new message' : ' new messages');
      badge.hidden = false;
    });
    nextSteps();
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

  // ── the same ticks on every device ──────────────────────────────────────────
  // How they are shared is in sync.js. Here: when to look, and what the page says.
  var share = byId('sync'), setup = byId('sync-setup'), opener = byId('sync-open');
  var SAYS = {
    off: ['What you tick and add stays on this device, so other devices and the next briefing do not know about it.', 'Make it count everywhere'],
    on: ['What you tick and add is saved for all your devices and the next briefing.'], saving: ['Saving…'],
    failed: ['Your changes could not be saved just now. They are safe on this device and will be sent as soon as it works.'],
    expired: ['The key that saves your ticks no longer works. What you tick and add stays on this device until you make a new one.', 'Make a new key']
  };
  var swept = false;
  function openSetup(open) { setup.hidden = !open; opener.setAttribute('aria-expanded', String(open)); }
  var ticks = makeTickSync({
    repo: share.getAttribute('data-repo'), title: share.getAttribute('data-title'),
    fetch: function (url, options) { return fetch(url, options); }, crypto: crypto,
    // Looked up each time: a browser that keeps nothing refuses at the first touch.
    storage: { getItem: function (k) { return localStorage.getItem(k); }, setItem: function (k, v) { localStorage.setItem(k, v); } },
    now: function () { return Date.now(); },
    password: function () { try { return sessionStorage.getItem('briefing.key'); } catch (e) { return null; } },
    changed: function () { drawOwn(); drawProjects(); redraw(); drawSteps(); hideDropped(); drawPlans(); follow(); },
    tell: function (state) {
      if (state !== 'saving') { shared = state; drawProjects(); }
      share.hidden = !SAYS[state];
      // Above the list only while there is something for him to do about it.
      share.classList.toggle('fine', state === 'on' || state === 'saving');
      if (!SAYS[state]) return;
      byId('sync-says').textContent = SAYS[state][0];
      opener.textContent = SAYS[state][1] || '';
      opener.hidden = !SAYS[state][1];
      if (state === 'on') { openSetup(false); sendFiles(); if (!swept) { swept = true; sweep(); } }
    }
  });
  opener.addEventListener('click', function () { openSetup(setup.hidden); });
  byId('sync-save').addEventListener('click', function () {
    var field = byId('sync-key'), button = byId('sync-save'), wrong = byId('sync-wrong');
    button.disabled = true; wrong.textContent = '';
    ticks.setUp(field.value).then(function (problem) {
      button.disabled = false; wrong.textContent = problem;
      if (problem) { field.focus(); return; }
      field.value = '';
    });
  });
  // Whatever was pressed, compare what is kept with what was sent.
  ['click', 'change'].forEach(function (kind) { document.addEventListener(kind, function () { setTimeout(ticks.touched, 50); }); });

  drawOwn();
  drawProjects();
  redraw();
  arrange();
  try { settle(JSON.parse(document.body.getAttribute('data-signs')), {}); } catch (e) {}
  follow();
  check(true);
  ticks.sync();
})();
