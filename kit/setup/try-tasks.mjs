/**
 * Uses the page as a person with a computer and a phone would: ticks, undoes, adds a task with
 * a photo, puts one off, starts a project and finishes it. Whatever is done on one must be on the
 * other. Then the same page where nothing can be kept. Part of `npm run scan`.
 */
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** In the page: its store and its place for files, both kept outside so that two pages share them. */
const SHARED = () => {
  const heard = {}, snap = d => ({ exists: d != null, data: () => Object.freeze(d), metadata: { fromCache: false } });
  window.hear = (id, d) => (heard[id] || []).forEach(f => f(snap(d)));
  const db = { doc: id => ({ get: async () => snap(await window.storeGet(id)), set: d => window.storeSet(id, d), onSnapshot: f => { (heard[id] ||= []).push(f); window.storeGet(id).then(d => f(snap(d))); return () => {}; } }) };
  const assets = { upload: async (blob, { type }) => ({ id: await window.fileIn(type, blob.size), contentType: type, sizeBytes: blob.size }), delete: id => window.fileOut(id) };
  window.claude = { use: async name => ({ db, assets })[name] || null };
};

export async function tryTasks({ browser, url, where, find }) {
  const docs = { 'choices/page': { welcomed: '2026-01-05T08:00:00Z' } }, files = {}, pages = {}, copy = d => (d == null ? null : JSON.parse(JSON.stringify(d)));
  let writes = 0;
  const open = async (name, options, shared = true) => {
    const ctx = await browser.newContext(options), page = await ctx.newPage();
    page.setDefaultTimeout(2500);
    page.on('pageerror', e => find(`${where}, ${name}`, `the page stopped: ${e.stack}`));
    page.on('console', c => { if (c.type() === 'error') find(`${where}, ${name}`, `the browser complains: ${c.text()}`); });
    await ctx.route('**/_blob/*', r => (files[r.request().url().split('/').at(-1)] ? r.fulfill({ contentType: 'image/png', body: PHOTO }) : r.abort()));
    if (shared) {
      await page.exposeFunction('storeGet', id => copy(docs[id]));
      await page.exposeFunction('storeSet', async (id, d) => { docs[id] = d; writes++; for (const p of Object.values(pages)) p.evaluate(([id, d]) => window.hear(id, d), [id, d]).catch(() => {}); });
      await page.exposeFunction('fileIn', (type, size) => { const id = String(Object.keys(files).length).padStart(32, 'f'); files[id] = { type, size }; return id; });
      await page.exposeFunction('fileOut', id => { delete files[id]; });
      await page.addInitScript(SHARED);
      pages[name] = page;
    }
    await page.goto(url); await page.waitForTimeout(150);
    return page;
  };
  const A = await open('computer', { viewport: { width: 1200, height: 850 } }), B = await open('phone', { viewport: { width: 375, height: 760 }, hasTouch: true });
  const must = (yes, what) => { if (!yes) throw new Error(what); };
  const go = (p, place) => p.click(`.places [data-place="${place}"]`), tab = (p, name) => p.click(`[data-tab="${name}"]`);
  const row = (p, words) => p.locator('#task-list .row', { hasText: words }), seen = l => l.filter({ visible: true }).count();
  const toast = async p => (await p.innerText('#toast')).replace(/\s+/g, ' ').trim();
  /** Whatever was pressed is written once there is a pause; then the other page has it. */
  const shared = async (what, is) => { for (let i = 0; i < 40; i++) { if (await is()) return; await A.waitForTimeout(75); } throw new Error(what); };
  const press = async (what, fn) => {
    try { await fn(); } catch (err) { find(where, `${what} does not work: ${err.message.split('\n')[0]}`); }
    for (const [name, p] of Object.entries(pages)) {
      const r = await p.evaluate(() => ({ text: document.body.innerText, wide: document.documentElement.scrollWidth - innerWidth }));
      const nonsense = r.text.match(/.{0,40}(?:\bundefined\b|\bNaN\b|\[object |Invalid Date).{0,40}/);
      if (nonsense) find(where, `after ${what} the ${name} shows “${nonsense[0]}”`);
      if (r.wide > 1) find(where, `after ${what} the ${name} scrolls sideways by ${r.wide}`);
    }
  };

  await press('ticking a step', async () => {
    await A.locator('.story .toggle').first().click();
    const box = A.locator('.story .step .tick').first(), id = await box.getAttribute('data-task-id'), there = B.locator(`#task-list .tick[data-task-id="${id}"]`), before = await A.innerText('.open-count');
    await A.locator('.story .step .open-task').first().click(); must(!await box.isChecked(), 'the words tick it, and should open it');
    await box.click(); must(/^Done: .* Undo$/.test(await toast(A)), `it says “${await toast(A)}”`);
    await A.click('#toast button'); must(!await box.isChecked() && await A.innerText('.open-count') === before, 'Undo does not take it back');
    await box.click(); await shared('the phone does not know of it', () => there.isChecked());
    must(await A.innerText('.open-count') === await B.innerText('.open-count'), 'the two count differently');
    must(/Done/.test(await A.locator('.story .turn').first().innerText()), 'the story does not say it is done');
    await go(B, 'tasks'); await tab(B, 'done'); must(await there.isVisible(), 'it is not under Done'); await there.click();
    await shared('it is not taken back on the computer', async () => !await box.isChecked());
  });
  await press('a task of one\'s own, with a photo', async () => {
    await tab(B, 'open'); await B.click('#own-open'); await B.fill('#own-text', 'Order <i>compost</i>'); await B.fill('#own-due', '2099-03-19');
    await B.click('#own-more'); await B.fill('#own-note', 'Ask Wes');
    await B.setInputFiles('#own-file', { name: 'heap.png', mimeType: 'image/png', buffer: PHOTO });
    await B.waitForFunction(() => /heap\.png/.test(document.getElementById('own-files').textContent));
    await B.click('#own-save'); await B.click('#own-cancel');
    await go(A, 'tasks'); await shared('the computer does not show it', () => row(A, 'Order <i>compost</i>').isVisible());
    must(await row(A, 'compost').locator('i').count() === 0, 'words are read as code');
    if (await row(A, 'compost').locator('.about').isHidden()) await row(A, 'compost').locator('.open-task').click();
    await row(A, 'compost').getByText('heap.png').click();
    await A.waitForFunction(() => { const i = document.querySelector('#task-list .photo'); return i && i.complete && i.naturalWidth > 0; });
  });
  await press('changing it, and taking its photo off', async () => {
    await row(A, 'compost').locator('.move').click(); await A.fill('#own-text', 'Order compost, 2 yards');
    if (await A.locator('#own-files').isHidden()) await A.click('#own-more');
    await A.locator('#own-files button').last().click(); await A.click('#own-save');
    await shared('the phone has the old words', async () => await seen(row(B, '2 yards')) === 1 && await row(B, '2 yards').getByText('heap.png').count() === 0);
    must(Object.keys(files).length === 1, 'the photo is thrown away at once, and Undo could not bring it back');
  });
  await press('putting a task off', async () => {
    await row(A, '2 yards').locator('.put-off').click(); await A.locator('.day-btn').first().click();
    must(await seen(row(A, '2 yards')) === 0, 'it stays on the list');
    await shared('the phone still asks for it', async () => await seen(row(B, '2 yards')) === 0);
    await tab(B, 'later'); await row(B, '2 yards').locator('.move').click();
    await shared('it does not come back', () => row(A, '2 yards').isVisible());
  });
  await press('a project of one\'s own', async () => {
    if (await A.locator('.places [data-place="projects"]').isVisible()) { await go(A, 'projects'); if (await A.locator('#project-form').isHidden()) await A.click('#project-start'); } else await A.click('#start-first');
    await A.fill('#project-name', 'Barn roof'); await A.fill('#project-about', 'A new one before winter'); await A.click('#project-form [type=submit]');
    await A.locator('.project-body:not([hidden]) [data-choose-tasks]').click(); await A.locator('.chooser label', { hasText: '2 yards' }).locator('input').click();
    await shared('the phone has no Projects', () => B.locator('.places [data-place="projects"]').isVisible());
    await go(B, 'projects'); await B.locator('.project', { hasText: 'Barn roof' }).click();
    await shared('its task is missing on the phone', async () => await B.locator('.project-body:not([hidden]) .row', { hasText: '2 yards' }).count() === 1);
    await B.locator('.project-body:not([hidden]) [data-choose=done]').click();
    await shared('the computer does not know it is finished', () => A.locator('.project-body:not([hidden]) [data-over]').isVisible());
  });
  await press('the search', async () => {
    await go(A, 'search'); await A.fill('#find-all', '2 yards'); await A.locator('.hit').first().click(); must(await row(A, '2 yards').isVisible(), 'it does not lead to the task');
  });
  await press('removing the task', async () => {
    await row(A, '2 yards').locator('.move').click(); await A.click('#own-remove');
    await shared('it is still on the phone', async () => await row(B, '2 yards').count() === 0);
  });
  await press('leaving it alone', async () => {
    await A.waitForTimeout(1100); const before = writes;
    for (const p of Object.values(pages)) await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await A.waitForTimeout(200); must(writes === before, 'it keeps writing with nothing to say');
    must(/saved for all your devices/.test(await A.textContent('#sync-says')), `it says “${await A.textContent('#sync-says')}”`);
  });
  await press('opening it again', async () => {
    await B.reload(); await B.waitForTimeout(250); must(await B.locator('#project-rows-over .project').count() === 1 && await row(B, '2 yards').count() === 0, 'the page has forgotten');
  });
  await press('a page without a store', async () => {
    const C = await open('no store', { viewport: { width: 375, height: 760 } }, false);
    must(await C.locator('#start-page').evaluate(d => d.open), 'the welcome is missing'); await C.keyboard.press('Escape');
    await C.click('.places [data-place="tasks"]'); must(/stays in this browser/.test(await C.innerText('#sync')), 'it does not say that nothing is shared');
    const box = C.locator('#task-list .tick').filter({ visible: true }).first(); if (await box.count()) await box.click();
    await C.click('#own-open'); await C.click('#own-more'); must(await C.locator('#own-file-pick').isHidden() && await C.locator('#own-file-note').isHidden(), 'it offers to take a photo it cannot keep');
    await C.fill('#own-text', 'Sweep'); await C.click('#own-save'); await C.click('#own-cancel'); must(await row(C, 'Sweep').isVisible(), 'a task cannot be added');
    await C.click('#sync-help'); must(await C.locator('#start-page').evaluate(d => d.open), 'the help does not open');
    await C.context().close();
  });
  for (const p of Object.values(pages)) await p.context().close();
}
