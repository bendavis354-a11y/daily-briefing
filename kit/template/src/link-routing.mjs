/**
 * Browser code: open each link in the Chrome profile signed in to its account.
 *
 * A web page cannot choose a Chrome profile. A small helper on the Mac can
 * (mac/install-links.sh), so when it is switched on the page hands Google links
 * to it instead of opening them. It is off until the installer turns it on, and
 * stays off on every other device, where links behave as they always did.
 *
 * Also runs the action kits: open and close, copy, and remembered ticks.
 */
export function linkRoutingJs(personalAccount) {
  return `
// ── links in the matching Chrome profile ─────────────────────────────────────
var LINK_PREF = 'briefing.links.profiles.v1';
var IS_MAC = /Mac/.test(navigator.platform || '') && !(navigator.maxTouchPoints > 1);
var IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
function storeOf() { return (window.briefing && window.briefing.shelf) || localStorage; }
function readStore(k) { try { return JSON.parse(storeOf().getItem(k)) || {}; } catch (e) { return {}; } }
function writeStore(k, v) { try { storeOf().setItem(k, JSON.stringify(v)); } catch (e) {} }
function profilesOn() { return IS_MAC && readStore(LINK_PREF).on === true; }

/** { account, url } for a Google link, or null for anything else. */
function routeFor(href) {
  var u; try { u = new URL(href); } catch (e) { return null; }
  if (u.hostname === 'accounts.google.com' && u.pathname === '/AccountChooser') {
    return { account: u.searchParams.get('Email'), url: u.searchParams.get('continue') };
  }
  var google = /^(mail|calendar|drive|docs)\\.google\\.com$/.test(u.hostname) || (u.hostname === 'www.google.com' && u.pathname.indexOf('/calendar/') === 0);
  return google ? { account: u.searchParams.get('authuser') || ${JSON.stringify(personalAccount)}, url: href } : null;
}

document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.hasAttribute('data-cal-start')) {
    if (false) { // the page cannot open an app from inside Claude
      e.preventDefault(); // Calendar on iPhone opens at a moment counted from 2001
      location.href = 'calshow:' + Math.round(Date.parse(a.getAttribute('data-cal-start')) / 1000 - 978307200);
    } else if (profilesOn()) {
      e.preventDefault(); handOver('calendar?day=' + a.getAttribute('data-cal-day'), a.href);
    }
    return;
  }
  var r = profilesOn() && routeFor(a.href);
  if (!r || !r.account || !r.url) return;
  e.preventDefault();
  handOver('open?account=' + encodeURIComponent(r.account) + '&url=' + encodeURIComponent(r.url), a.href);
});

/** Chrome never says whether a helper answered, so offer the plain link if the page keeps focus. */
function handOver(path, fallback) {
  var left = false;
  function gone() { left = true; }
  window.addEventListener('blur', gone, { once: true });
  location.href = 'briefing-open://' + path;
  setTimeout(function () {
    window.removeEventListener('blur', gone);
    if (left || document.hidden) return;
    toast('If nothing opened, ', 'open it here instead', function () { window.open(fallback, '_blank', 'noopener'); });
  }, 2500);
}

var toastTimer;
function toast(text, label, fn) {
  var t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); }
  (document.querySelector('dialog[open]') || document.body).appendChild(t); // a dialog covers the page
  t.textContent = text;
  if (label) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.onclick = function () { t.classList.remove('is-on'); fn(); };
    t.appendChild(b);
  }
  requestAnimationFrame(function () { t.classList.add('is-on'); });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 9000);
}

function setProfiles(on) { writeStore(LINK_PREF, { on: on }); drawPref(); }
function drawPref() {
  var el = document.getElementById('link-pref');
  if (!el || !IS_MAC) return;
  el.hidden = false;
  el.textContent = profilesOn() ? 'Google links open in the Chrome profile for their account. ' : 'Google links open in this Chrome profile. ';
  var b = document.createElement('button'); b.type = 'button'; b.className = 'link-btn';
  b.textContent = profilesOn() ? 'Turn off' : 'Use matching profiles (needs the Mac helper)';
  b.onclick = function () { setProfiles(!profilesOn()); };
  el.appendChild(b);
}
if (location.hash === '#profile-links' && IS_MAC) {
  setProfiles(true);
  history.replaceState(null, '', location.pathname + location.search);
  toast('Links now open in the Chrome profile for their account.');
}
drawPref();

// ── action kits ──────────────────────────────────────────────────────────────
var STEP_STORE = 'briefing.kit.steps.v1', DROP_STORE = 'briefing.proposals.dismissed.v1';
document.addEventListener('click', function (e) {
  var btn = e.target.closest && e.target.closest('.kit-open');
  if (btn) {
    var kit = document.getElementById(btn.getAttribute('aria-controls'));
    var open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', open);
    kit.classList.toggle('is-open', open);
    kit.inert = !open;
    return;
  }
  var copy = e.target.closest && e.target.closest('.kit-copy');
  if (copy) {
    var was = copy.textContent;
    navigator.clipboard.writeText(copy.getAttribute('data-copy')).then(
      function () { copy.textContent = 'Copied'; }, function () { copy.textContent = 'Could not copy'; }
    ).then(function () { setTimeout(function () { copy.textContent = was; }, 1600); });
    return;
  }
  var drop = e.target.closest && e.target.closest('.prop-drop');
  if (drop) {
    var gone = readStore(DROP_STORE); gone[drop.getAttribute('data-prop')] = Date.now(); writeStore(DROP_STORE, gone);
    hideDropped();
  }
});
function hideDropped() {
  var gone = readStore(DROP_STORE), left = 0;
  document.querySelectorAll('.proposal[data-prop]').forEach(function (p) {
    p.hidden = Boolean(gone[p.getAttribute('data-prop')]); if (!p.hidden) left++;
  });
  var none = document.getElementById('prop-none'); if (none) none.hidden = left > 0;
}
function drawSteps() {
  var s = readStore(STEP_STORE);
  document.querySelectorAll('[data-step]').forEach(function (box) { box.checked = Boolean(s[box.getAttribute('data-step')]); });
}
drawSteps();
document.querySelectorAll('[data-step]').forEach(function (box) {
  box.addEventListener('change', function () {
    var s = readStore(STEP_STORE), k = box.getAttribute('data-step');
    if (box.checked) s[k] = Date.now(); else delete s[k];
    writeStore(STEP_STORE, s);
  });
});
hideDropped();
`;
}
