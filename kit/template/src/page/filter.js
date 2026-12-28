// The buttons above the stories: one bucket at a time. They follow the buckets as they are now, so a new
// name, a new rule or a message moved by hand shows here at once. Each time the page opens it starts with "All".
(function () {
  'use strict';
  var B = window.briefing, M = B.mail, byId = function (id) { return document.getElementById(id); };
  var all = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var box = byId('filters'), pick = byId('task-bucket'), says = byId('filter-says'), chosen = '', drawn = '';
  var parts = all('[data-in]').map(function (el) { return { el: el, mail: el.getAttribute('data-in').split(' ').filter(Boolean) }; });

  function buttons(list) {
    var now = JSON.stringify(list.map(function (b) { return [b.id, b.name]; }));
    if (now !== drawn) {
      var focused = box.contains(document.activeElement) && document.activeElement.getAttribute('data-bucket'), was = pick.value;
      drawn = now; box.textContent = ''; pick.textContent = '';
      [{ id: '', name: 'All' }].concat(list).forEach(function (b) {
        var x = document.createElement('button'), o = document.createElement('option');
        x.type = 'button'; x.textContent = b.name; x.setAttribute('data-bucket', b.id);
        x.addEventListener('click', function () { choose(b.id); });
        box.appendChild(x); if (focused === b.id) x.focus();
        o.value = b.id; o.textContent = b.id ? b.name : 'All buckets'; o.selected = b.id === was; pick.appendChild(o);
      });
    }
    all('#filters button').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-bucket') === chosen)); });
  }
  function choose(id) { chosen = id; M.choose(id); draw(); }

  function draw() {
    var list = M.buckets(), places = M.places(), name = {};
    list.forEach(function (b) { name[b.id] = b.name; });
    if (chosen && !name[chosen]) { choose(''); return; } // it was deleted
    byId('filter-box').hidden = list.length < 2;
    buttons(list);
    parts.forEach(function (p) {
      p.el.buckets = p.mail.map(function (k) { return places[k]; }).filter(function (id, i, ids) { return id && ids.indexOf(id) === i; });
      var tag = p.el.querySelector('.in-bucket');
      if (tag) tag.textContent = list.length < 2 ? '' : p.el.buckets.map(function (id) { return name[id]; }).join(', ');
    });
    B.narrow(chosen);
    says.textContent = chosen ? sum(name[chosen]) : '';
  }
  function sum(name) {
    var n = function (count, one, many) { return count ? count + ' ' + (count === 1 ? one : many) : ''; };
    var here = [n(all('.story:not(.off)').length, 'story', 'stories'), n(Number(document.querySelector('.open-count').textContent), 'open task', 'open tasks'),
      n(Number(document.querySelector('.mail-count').textContent), 'new message', 'new messages')].filter(Boolean);
    var rest = parts.some(function (p) { return !p.mail.length && p.el.closest('.story, .row'); }) ? ' What is not from mail is only under “All”.' : '';
    return (here.length ? 'Only “' + name + '”: ' + here.join(', ') + '.' : 'There is nothing from “' + name + '” in this briefing.') + rest;
  }
  B.choices.watch(draw);
})();
