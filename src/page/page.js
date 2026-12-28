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
      var host = b.closest('.row') || b.closest('label');
      var old = b.closest('.row') ? host.querySelector('.sign') : host.nextElementSibling;
      if (old && old.classList.contains('sign')) old.remove();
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
      else { var label = b.closest('label'); label.parentNode.insertBefore(note, label.nextSibling); }
    });
    nextSteps();
  }
  /** The one line a closed story shows: what is left to do in it. */
  function nextSteps() {
    all('.story[data-yours]').forEach(function (story) {
      var boxes = all('.todo .tick', story), left = boxes.filter(function (b) { return !b.checked; });
      if (!boxes.length) return;
      story.querySelector('.next').textContent = !left.length ? (story.querySelector('.badge').hidden ? 'Nothing left for you to do here.' : 'What was asked before is done. Open it for what is new.')
        : left.some(function (b) { return b.sign && !b.sign.sure; }) ? 'This looks done. Open it to say if it is.'
        : 'To do: ' + left[0].closest('label').querySelector('.what').textContent + (left.length > 1 ? ', and ' + (left.length - 1) + ' more' : '');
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
    var rows = all('#task-list .row'), n = { open: 0, done: 0, aside: 0 }, more = [];
    rows.forEach(function (r) {
      var is = stateOf(r);
      n[is]++;
      if (is === 'open' && text(r, 'kind') !== 'story') more.push(r);
    });
    all('.open-count').forEach(function (el) { el.textContent = n.open; });
    // The briefing shows stories. What is on the list beside them gets one line there.
    var first = more.sort(ORDER.due)[0], line = byId('more-tasks'), due = first && first.querySelector('label .small');
    line.hidden = !first;
    if (first) line.querySelector('span').textContent = more.length + (more.length === 1 ? ' more task is' : ' more tasks are') + ' not part of these. ' + (more.length === 1 ? 'It is: ' : 'First: ') + first.querySelector('.what').textContent + (due ? ', ' + due.textContent : '') + '.';
    Object.keys(n).forEach(function (k) { document.querySelector('[data-tab="' + k + '"] .n').textContent = n[k]; });
    all('[data-open-in]').forEach(function (el) {
      var id = el.getAttribute('data-open-in');
      var left = rows.filter(function (r) { return text(r, 'project') === id && stateOf(r) === 'open'; }).length;
      el.textContent = left ? left + (left === 1 ? ' task' : ' tasks') : 'Nothing for you to do';
    });
  }
  all('.tick').forEach(function (box) {
    box.addEventListener('change', function () {
      // Without a sign it still means "not done as of now", so nothing older ticks it again.
      if (!box.checked) refuse(box, box.sign && box.sign.sure ? box.sign : { how: '', at: new Date().toISOString() });
      remember(box, null);
      clearSign(box);
      setTick(box, box.checked);
    });
  });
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
    settleStories(false); hideAside(); count(); placeRows();
  }

  // ── tasks ───────────────────────────────────────────────────────────────────
  // Moving a task to or from "Set aside" is kept in this browser, like the ticks,
  // and holds until someone writes there again.
  var PUT = 'briefing.tasks.aside.v1';
  function put() { try { return JSON.parse(localStorage.getItem(PUT)) || {}; } catch (e) { return {}; } }
  var list = byId('task-list'), current = 'open';
  var picks = { find: byId('task-find'), sort: byId('task-sort'), kind: byId('task-kind'), acct: byId('task-acct'), project: byId('task-project') };
  var KINDS = { story: 'From the stories', email: 'Email', text: 'Texts', event: 'Calendar' };
  var NOTES = {
    open: '', done: 'What you ticked and what was ticked for you, in the last 30 days. Untick anything that is not done after all, and it goes back on your list.',
    aside: 'These do not seem to need you, each with the reason. Move back any that do.'
  };
  function stateOf(row) { return row.querySelector('.tick').checked ? 'done' : isAside(row) ? 'aside' : 'open'; }
  function text(row, name) { return row.getAttribute('data-' + name) || ''; }
  var ORDER = {
    due: function (a, b) { return (text(a, 'due') || '9999').localeCompare(text(b, 'due') || '9999') || text(a, 'place') - text(b, 'place'); },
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
    picks.sort.options[0].textContent = tab === 'done' ? 'Date done' : 'Due date';
    all('.row', list).sort(tab === 'done' && sort === 'due' ? function (a, b) { return finished(b) - finished(a); } : ORDER[sort]).forEach(function (row) {
      var says = row.textContent.toLowerCase();
      var fits = stateOf(row) === tab && (paper === true || (!picks.kind.value || text(row, 'kind') === picks.kind.value) && (!picks.acct || !picks.acct.value || text(row, 'acct') === picks.acct.value) && (!picks.project || !picks.project.value || text(row, 'project') === picks.project.value) &&
        words.every(function (w) { return says.indexOf(w) >= 0; }));
      row.hidden = !fits;
      if (fits) {
        shown++;
        var head = sort === 'due' ? (tab === 'open' ? text(row, 'group') : tab === 'done' ? dayOf(finished(row)) : '') : sort === 'kind' ? KINDS[text(row, 'kind')] : sort === 'who' ? text(row, 'who') || 'No one in particular' : sort === 'project' ? kept(text(row, 'project')) || 'Not in a project' : '';
        if (head && head !== last) {
          var li = document.createElement('li'), h = document.createElement('h3');
          li.className = 'head'; h.textContent = last = head; li.appendChild(h); list.appendChild(li);
        }
        row.querySelector('.move').textContent = tab === 'aside' ? 'Move to my tasks' : 'Set aside';
        row.querySelector('.move').hidden = tab === 'done';
      }
      list.appendChild(row);
    });
    var narrowed = words.length || picks.kind.value || (picks.acct && picks.acct.value) || (picks.project && picks.project.value);
    var none = byId('task-none');
    none.hidden = shown > 0;
    none.textContent = narrowed ? 'Nothing matches. Clear the search or the filters to see the rest.' : { open: 'Nothing is waiting on you.', done: 'Nothing ticked yet.', aside: 'Nothing is set aside.' }[tab];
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
      current = b.getAttribute('data-tab');
      all('[data-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      arrange();
    });
  });
  Object.keys(picks).forEach(function (k) { if (picks[k]) picks[k].addEventListener('input', arrange); });
  // Printed from the Briefing, the tasks come after it: what is open, not every tab at once.
  window.addEventListener('beforeprint', function () { if (place !== 'tasks') arrange(true); });
  window.addEventListener('afterprint', arrange);
  all('.move', list).forEach(function (b) {
    b.addEventListener('click', function () {
      var row = b.closest('.row'), map = put(), next = row.nextElementSibling;
      map[idsOf(row.querySelector('.tick'))[0]] = { aside: !isAside(row), at: new Date().toISOString() };
      try { localStorage.setItem(PUT, JSON.stringify(map)); } catch (e) {}
      arrange(); hideAside(); count();
      var to = next && !next.hidden && next.querySelector('.move');
      (to || picks.find).focus({ preventScroll: true });
    });
  });
  /** What he set aside leaves its project too. */
  function hideAside() {
    all('#task-list .row').forEach(function (row) {
      var id = row.querySelector('.tick').getAttribute('data-task-id');
      all('.project-body .row').forEach(function (r) { if (r.querySelector('.tick').getAttribute('data-task-id') === id) r.hidden = isAside(row); });
    });
  }
  // ── the three places ────────────────────────────────────────────────────────
  // Briefing, Tasks and Projects have an address each, and so has every project, so the
  // links are plain links, Back works and any of them can be bookmarked. Each place is
  // left where it was scrolled to; Tasks and Projects open at their top.
  var projectTab = document.querySelector('[data-place="projects"]'), place = 'briefing', left = {};
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  function wanted() { var m = location.hash.match(/^#project-([a-z0-9-]+)$/); return m && kept(m[1]) ? m[1] : ''; }
  function follow() {
    var project = wanted(), view = location.hash === '#tasks' ? 'tasks' : /^#project/.test(location.hash) && projectTab && !projectTab.hidden ? 'projects' : 'briefing';
    var to = view + (project ? ' ' + project : '');
    if (to === place) return;
    left[place] = window.scrollY;
    place = to;
    all('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    all('[data-place]').forEach(function (a) { if (a.getAttribute('data-place') === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (view === 'tasks') arrange();
    if (projectTab) {
      byId('project-list').hidden = !!project;
      all('[data-project-page]').forEach(function (p) { p.hidden = p.getAttribute('data-project-page') !== project; });
      placeRows();
      // What was just said about a project is said once.
      if (view !== 'projects' && !said.hidden) { said.hidden = true; drawProjects(); }
    }
    window.scrollTo(0, view === 'briefing' ? left.briefing || 0 : Math.min(window.scrollY, document.querySelector('header').offsetHeight));
    if (project) document.querySelector('[data-project-page="' + project + '"] h2').focus({ preventScroll: true });
  }
  function go(name) { location.hash = name; follow(); }
  window.addEventListener('hashchange', follow);
  window.addEventListener('popstate', follow);
  hideAside();

  // ── projects ────────────────────────────────────────────────────────────────
  // Claude suggests, he decides. What he chooses is kept like the ticks, with its moment:
  // a choice counts until a briefing that has taken it in says so itself.
  var CHOICES = 'briefing.projects.v1';
  var section = byId('view-projects'), bodies = all('[data-project-page]'), said = byId('project-said'), local = byId('project-local'), shared = '';
  function choices() { try { return JSON.parse(localStorage.getItem(CHOICES)) || {}; } catch (e) { return {}; } }
  /** What a project is now: { state, name }. */
  function standing(id) {
    var body = bodies.filter(function (b) { return b.getAttribute('data-project-page') === id; })[0], mine = choices()[id];
    if (!body) return { state: '' };
    var is = { state: body.getAttribute('data-state'), name: body.querySelector('[data-name]').getAttribute('data-was') || body.querySelector('[data-name]').textContent, at: Number(body.getAttribute('data-at')) || 0 };
    if (mine && mine.on > is.at) { is.state = mine.state; is.name = mine.name || is.name; is.mine = true; }
    return is;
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
    try { localStorage.setItem(CHOICES, JSON.stringify(map)); } catch (e) {}
    drawProjects();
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
    if (!section) { drawOff(); return; }
    var off = suggestionsOff(), names = {}, ideas = 0, unknown = false;
    bodies.forEach(function (body) {
      var id = body.getAttribute('data-project-page');
      all('[data-name="' + id + '"]').forEach(function (n) { if (!n.hasAttribute('data-was')) n.setAttribute('data-was', n.textContent); });
      var is = standing(id), idea = is.state === 'suggested' && !off;
      all('[data-name="' + id + '"]').forEach(function (n) { n.textContent = is.name; });
      all('[data-project-link="' + id + '"]').forEach(function (b) { b.hidden = is.state !== 'kept'; });
      document.querySelector('[data-idea="' + id + '"]').hidden = !idea;
      if (idea) ideas++;
      if (is.state === 'kept') { names[id] = is.name; if (is.mine) unknown = true; }
    });
    byId('project-off').hidden = !ideas;
    local.hidden = !(unknown && shared === 'off');
    var many = Object.keys(names).length, fresh = byId('project-new');
    projectTab.hidden = !ideas && !many && said.hidden;
    byId('project-count').textContent = many || '';
    fresh.hidden = !ideas;
    fresh.textContent = ideas + ' new';
    // The task page can group by project once there is one.
    var pickOne = picks.project, was = pickOne.value, group = picks.sort.querySelector('[value="project"]');
    while (pickOne.options.length > 1) pickOne.remove(1);
    Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); }).forEach(function (id) { pickOne.add(new Option(names[id], id)); });
    pickOne.value = names[was] ? was : '';
    byId('task-project-pick').hidden = !Object.keys(names).length;
    if (Object.keys(names).length && !group) picks.sort.add(new Option('Project', 'project'));
    if (!Object.keys(names).length && group) { if (picks.sort.value === 'project') picks.sort.value = 'due'; group.remove(); }
    if (place === 'tasks') arrange();
    drawOff();
  }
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
  all('[data-choose]').forEach(function (b) {
    b.addEventListener('click', function () {
      var id = b.getAttribute('data-for'), before = standing(id), state = b.getAttribute('data-choose');
      choose(id, state);
      if (state === 'kept') { said.hidden = true; document.querySelector('[data-project-card="' + id + '"]').focus(); return; }
      tellProject('“' + before.name + '” ' + (before.state === 'kept' ? 'is put away. Your tasks are still on your list.' : 'will not be suggested again.'), function () { choose(id, before.state); });
      if (before.state === 'kept') go('projects');
    });
  });
  function renameForm(b) { return b.closest('.idea, .project-end').querySelector('.rename'); }
  all('[data-rename-open]').forEach(function (b) {
    b.addEventListener('click', function () {
      var form = renameForm(b), field = form.querySelector('input');
      form.hidden = !form.hidden;
      if (!form.hidden) { field.value = standing(form.getAttribute('data-rename')).name; field.focus(); field.select(); }
    });
  });
  all('.rename').forEach(function (form) {
    form.querySelector('[data-cancel]').addEventListener('click', function () { form.hidden = true; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = form.querySelector('input').value.replace(/\s+/g, ' ').trim();
      if (!name) return;
      form.hidden = true;
      choose(form.getAttribute('data-rename'), 'kept', name);
    });
  });
  if (section) {
    byId('project-off').addEventListener('click', function () {
      choose('*', 'no');
      tellProject('Claude will not suggest projects any more.', function () { choose('*', 'kept'); });
    });
    local.querySelector('button').addEventListener('click', function () { go('tasks'); openSetup(true); share.scrollIntoView({ block: 'center' }); });
  }
  if (byId('project-on')) byId('project-on').querySelector('button').addEventListener('click', function () { choose('*', 'kept'); });

  // ── the week, the folded parts and the account buttons ──────────────────────
  function pick(date) {
    all('.day').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-day') === date)); });
    all('.day-panel').forEach(function (p) { p.hidden = p.getAttribute('data-day') !== date; });
  }
  all('.day').forEach(function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-day')); }); });

  function unfold(b, open) {
    b.setAttribute('aria-expanded', String(open));
    b.getAttribute('data-opens').split(' ').forEach(function (id) { byId(id).hidden = !open; });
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
  setInterval(function () { if (!document.hidden) { check(true); ticks.sync(); } }, EVERY);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ticks.hurry(); return; }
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
    off: ['Ticks stay on this device, so other devices and the next briefing do not know about them.', 'Make my ticks count everywhere'],
    on: ['Your ticks are saved for all your devices and the next briefing.'], saving: ['Saving your ticks…'],
    failed: ['Your ticks could not be saved just now. They are safe on this device and will be sent as soon as it works.'],
    expired: ['The key that saves your ticks has run out. They stay on this device until you make a new one.', 'Make a new key']
  };
  function openSetup(open) { setup.hidden = !open; opener.setAttribute('aria-expanded', String(open)); }
  var ticks = makeTickSync({
    repo: share.getAttribute('data-repo'), title: share.getAttribute('data-title'),
    fetch: function (url, options) { return fetch(url, options); }, crypto: crypto,
    // Looked up each time: a browser that keeps nothing refuses at the first touch.
    storage: { getItem: function (k) { return localStorage.getItem(k); }, setItem: function (k, v) { localStorage.setItem(k, v); } },
    now: function () { return Date.now(); },
    password: function () { try { return sessionStorage.getItem('briefing.key'); } catch (e) { return null; } },
    changed: function () { drawProjects(); redraw(); drawSteps(); hideDropped(); drawPlans(); follow(); },
    tell: function (state) {
      if (state !== 'saving') { shared = state; drawProjects(); }
      share.hidden = !SAYS[state];
      // Above the list only while there is something for him to do about it.
      share.classList.toggle('fine', state === 'on' || state === 'saving');
      if (!SAYS[state]) return;
      byId('sync-says').textContent = SAYS[state][0];
      opener.textContent = SAYS[state][1] || '';
      opener.hidden = !SAYS[state][1];
      if (state === 'on') openSetup(false);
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

  drawProjects();
  redraw();
  arrange();
  try { settle(JSON.parse(document.body.getAttribute('data-signs')), {}); } catch (e) {}
  follow();
  check(true);
  ticks.sync();
})();
