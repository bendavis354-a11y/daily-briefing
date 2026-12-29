/**
 * Moving pictures of what to press: a small window, a pointer that goes to the right place, and the
 * words for it. Used by the page "Connect your other accounts" and by the kit's setup page, which
 * both put this file and guide.css into themselves.
 *
 *   makeGuide(scenes, { buttons })   gives the element. `buttons` stand right below the picture; all
 *                                    steps can be opened there as text.
 *
 *   scene    { say, at, body }    say: the words, **bold** for what stands on the screen; at: the address
 *   body     { t: 'h' | 'p' | 'field' | 'btn' | 'row' | 'pick' | 'tick' | 'switch' | 'code' | 'keys', x, … }
 *            hit: the pointer goes there · type: what is typed · then: what it says afterwards · on: already chosen
 *
 * The screens are drawings, not copies, and say so. Without movement (a setting of the device) each
 * step is a still picture.
 */
let guidePlaying = null;
const makeGuide = (scenes, { buttons = null } = {}) => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const el = (tag, cls = '', ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const words = text => text.split('**').map((t, i) => i % 2 ? el('b', '', t) : t);
  const button = (label, cls, press) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = press; return b; };
  const at = el('span', 'g-at'), stage = el('div', 'g-stage'), pointer = el('i', 'g-cur'), win = el('div', 'g-win', el('div', 'g-bar', el('i'), el('i'), el('i'), at), stage, pointer);
  win.setAttribute('role', 'img');
  const say = el('figcaption', 'g-say'), count = el('span', 'g-n');
  const play = button('', 'g-play', () => running ? stop() : start(n === scenes.length - 1 && finished ? 0 : n));
  const back = button('Back', '', () => { stop(); show(n - 1); finish(); }), next = button('Next', '', () => { stop(); show(n + 1); finish(); });
  const steps = el('ol', 'g-list', ...scenes.map((s, i) => el('li', '', button('', '', () => { stop(); show(i); finish(); win.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }))));
  [...steps.children].forEach((li, i) => li.firstChild.append(...words(scenes[i].say)));
  const text = el('details', 'g-text', el('summary', '', `Read all ${scenes.length} steps`), steps);
  const box = el('figure', 'g', say, win, el('div', 'g-ctl', back, play, count, next), ...(buttons ? [buttons] : []), ...(scenes.length > 1 ? [text] : []), el('p', 'g-small', 'The pictures are drawings. The real page may look a little different.'));
  let n = 0, running = false, finished = false, target = null, typed = null, timers = [];
  const later = (ms, f) => timers.push(setTimeout(f, ms)), clear = () => { timers.forEach(clearTimeout); timers = []; };

  const make = s => {
    let e, hit;
    if (s.t === 'btn') hit = e = el('span', `g-btn ${s.c || ''}`, s.x);
    else if (s.t === 'field') { hit = el('span', 'g-in', s.type ? '' : s.v || ''); e = el('div', 'g-field', el('small', '', s.x), hit); if (s.v && !s.type) hit.classList.add('full'); }
    else if (s.t === 'row') { hit = s.b ? el('span', `g-btn s ${s.c || ''}`, s.b) : null; e = el('div', 'g-row', el('span', '', s.x), ...(hit ? [hit] : [])); hit ||= e; }
    else if (s.t === 'pick' || s.t === 'tick') hit = e = el('div', `g-${s.t}${s.on ? ' on' : ''}`, el('i'), el('span', '', s.x));
    else if (s.t === 'switch') { hit = el('i', `g-sw${s.on ? ' on' : ''}`); e = el('div', 'g-row', el('span', '', s.x), hit); }
    else if (s.t === 'keys') { e = hit = el('div', 'g-keys', ...s.x.map(k => el('kbd', '', k))); }
    else hit = e = el('div', `g-${s.t}`, s.x);
    if (s.hit || s.type) target = { e: hit, s };
    return e;
  };
  const place = () => {
    if (!target) { pointer.style.opacity = 0; return; }
    const a = win.getBoundingClientRect(), b = target.e.getBoundingClientRect();
    pointer.style.opacity = 1;
    pointer.style.transform = `translate(${b.left - a.left + Math.min(b.width * .7, b.width - 8)}px,${b.top - a.top + b.height * .55}px)`;
  };
  const press = () => { if (!target) return; const { e, s } = target; e.classList.add('g-hit'); if (s.then) { e.textContent = s.then; e.classList.add('g-done'); } if (['pick', 'tick', 'switch'].includes(s.t)) { if (s.t === 'pick') for (const o of stage.querySelectorAll('.g-pick')) o.classList.remove('on'); e.classList.add('on'); } };
  function show(i) {
    clear(); n = Math.max(0, Math.min(scenes.length - 1, i)); finished = false; target = typed = null;
    const scene = scenes[n];
    at.textContent = scene.at || ''; at.hidden = !scene.at;
    stage.replaceChildren(el('div', 'g-card', ...scene.body.map(make)));
    say.replaceChildren(el('span', '', ...words(scene.say))); win.setAttribute('aria-label', scene.say.replaceAll('**', ''));
    count.textContent = `${n + 1} of ${scenes.length}`; back.disabled = !n; next.disabled = n === scenes.length - 1;
    [...steps.children].forEach((li, k) => { li.classList.toggle('now', k === n); if (k === n) li.firstChild.setAttribute('aria-current', 'step'); else li.firstChild.removeAttribute('aria-current'); });
  }
  /** The step as it looks when it is done. */
  function finish() { clear(); if (target?.s.type) { target.e.textContent = target.s.type; target.e.classList.add('full'); } press(); place(); finished = true; }
  function run() {
    later(450, place);
    later(1250, () => {
      press();
      const text = target?.s.type || '', each = Math.max(18, Math.min(70, 1100 / (text.length || 1)));
      if (text) { target.e.classList.add('full'); [...text].forEach((c, k) => later(each * k, () => { target.e.textContent = text.slice(0, k + 1); })); }
      later(each * text.length + Math.max(2200, scenes[n].say.length * 48), () => { finished = true; if (n < scenes.length - 1) { show(n + 1); run(); } else stop(); });
    });
  }
  function start(i) { if (guidePlaying && guidePlaying !== stop) guidePlaying(); guidePlaying = stop; running = true; play.textContent = 'Pause'; show(i); run(); }
  function stop() { if (running) finish(); running = false; if (guidePlaying === stop) guidePlaying = null; play.textContent = finished && n === scenes.length - 1 ? 'Play again' : 'Play'; }

  show(0); play.textContent = 'Play';
  let seen = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen) { seen = true; if (calm) finish(); else if (!guidePlaying) start(0); else finish(); } else if (!e.isIntersecting && running) stop(); }, { threshold: .55 }).observe(win);
  new ResizeObserver(() => { if (!running) place(); }).observe(win);
  return box;
};
