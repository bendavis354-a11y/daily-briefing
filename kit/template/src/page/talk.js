// Feedback, problems and support. Nothing is sent from here: each button opens a filled-in
// message somewhere else, and {{NAME}} sees all of it before pressing Send there.
(function () {
  'use strict';
  var B = window.briefing, C = B.choices, given = C.given, maker = given.maker, DAY = 86400000;
  var byId = function (id) { return document.getElementById(id); };
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var page = byId('talk-page'), text = byId('talk-text'), kind = 'problem', DRAFT = 'briefing.feedback.draft';
  var KINDS = {
    problem: ['Problem', 'What happened, and what did you expect?'],
    idea: ['Idea', 'What would make this better for you?'],
    thanks: ['Thanks', 'What do you like?']
  };
  function facts() {
    if (kind !== 'problem') return ['Version ' + given.version];
    var on = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone or iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'computer';
    return ['Version ' + given.version + ', on ' + on + ', window ' + innerWidth + ' wide'].concat(given.trouble, window.briefingErrors.map(function (e) { return 'On the page: ' + e; }));
  }
  function draw() {
    all('[data-kind-of]', page).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind-of') === kind)); });
    text.previousElementSibling.textContent = KINDS[kind][1];
    var words = text.value.trim(), first = words.split('\n')[0];
    var title = KINDS[kind][0] + ': ' + (first ? first.slice(0, 70) : kind === 'problem' && given.trouble[0] ? given.trouble[0].replace(/^- /, '').slice(0, 70) : 'from a briefing');
    var body = (words || '(nothing written)') + '\n\n---\n' + facts().join('\n');
    byId('talk-added').textContent = facts().join('\n');
    byId('talk-public').href = 'https://github.com/' + maker.kit + '/issues/new?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body.slice(0, 5000));
    var mail = byId('talk-private');
    if (mail) mail.href = given.compose + '&to=' + encodeURIComponent(maker.contact) + '&su=' + encodeURIComponent('Daily briefing. ' + title) + '&body=' + encodeURIComponent(body.slice(0, 5000));
  }
  try { text.value = sessionStorage.getItem(DRAFT) || ''; } catch (e) {}
  text.addEventListener('input', function () { try { sessionStorage.setItem(DRAFT, text.value); } catch (e) {} draw(); });
  all('[data-kind-of]', page).forEach(function (b) { b.addEventListener('click', function () { kind = b.getAttribute('data-kind-of'); draw(); }); });
  all('.talk-send', page).forEach(function (a) { a.addEventListener('click', function () { try { sessionStorage.removeItem(DRAFT); } catch (e) {} byId('talk-next').hidden = false; }); });
  B.page('feedback', page, function () { byId('talk-next').hidden = true; draw(); });
  all('.open-talk').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); kind = b.getAttribute('data-at') || kind; if (page.open) draw(); else B.open('feedback'); }); });

  // ── support ─────────────────────────────────────────────────────────────────
  // Asked quietly at the foot of the page: not in the first two weeks, then at most every
  // two months, and never again after "Don't ask again".
  var card = byId('support-card');
  if (!card) return;
  function due() {
    var p = C.get('page'), since = Date.parse(p.welcomed), asked = Date.parse(p.asked) || 0;
    return C.state !== 'waiting' && !p.noAsk && since && Date.now() - since > 14 * DAY && Date.now() - asked > 60 * DAY;
  }
  var up = false;
  C.watch(function () { if (!up && due()) { up = true; card.hidden = false; } });
  function put(fn) { card.hidden = true; C.change('page', function (d) { d.asked = new Date().toISOString(); if (fn) fn(d); return d; }).catch(function () {}); }
  byId('support-later').addEventListener('click', function () { put(); });
  byId('support-never').addEventListener('click', function () { put(function (d) { d.noAsk = true; }); });
  byId('support-go').addEventListener('click', function () { setTimeout(function () { put(); }, 300); });
})();
