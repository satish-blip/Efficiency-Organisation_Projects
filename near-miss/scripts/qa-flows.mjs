/** End-to-end journeys. Each one runs in a clean browser profile, several at a time. */
import { readFileSync, writeFileSync } from 'node:fs';

export async function flows({ browser, open, ready, say, OUT, audit }) {
  const results = [];
  const flow = (name, opts, fn) => ({ name, run: async () => {
    const { ctx, page } = await open(browser, { ...opts, where: `flow ${name}` });
    page.setDefaultTimeout(8000);
    const ok = (cond, what) => { results.push(!!cond); if (!cond) say(`flow ${name}`, what); };
    const btn = (n, exact = false) => page.getByRole('button', { name: n, exact }).first();
    const save = async (act, file) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), act()]); const p = `${OUT}${file ?? d.suggestedFilename()}`; await d.saveAs(p); return { path: p, name: d.suggestedFilename(), text: () => readFileSync(p, 'utf8') }; };
    const view = async (h) => { await page.evaluate((x) => { location.hash = `#/${x}`; }, h); await page.waitForTimeout(150); await ready(page); };
    const h1 = () => page.locator('h1').innerText();
    const main = () => page.locator('main').innerText();
    const shot = async (n) => { await page.waitForTimeout(300); for (const x of await audit(page, !!opts.store?.['eo-minimal'])) say(`flow ${name} ${n}`, x); await page.screenshot({ path: `${OUT}flow-${n}.png` }); };
    const settle = async () => { await page.waitForTimeout(400); await ready(page); };
    try { await fn({ page, ctx, ok, btn, save, view, h1, main, shot, settle }); } catch (e) { say(`flow ${name}`, `threw ${e.message.split('\n').slice(0, 3).join(' ')}`); await page.screenshot({ path: `${OUT}flow-FAILED-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
    await ctx.close();
  } });

  const list = [
    flow('moving a storm', {}, async ({ page, ok, btn, shot, h1, view }) => {
      const loss = () => page.locator('.readout .metric b').nth(1).innerText(), first = await loss();
      const box = await page.locator('.map.live').boundingBox(); const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 40, y - 40, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150);
      ok(await loss() !== first, 'dragging the map changes nothing'); await shot('storm-dragged');
      await btn('Put it back').click(); await page.waitForTimeout(150); ok(await loss() === first, 'put it back does not restore the storm');
      await page.locator('.map.live').focus(); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150); ok(await loss() !== first, 'arrow keys do not move the storm');
      await btn('Show the nearest payout').click(); await page.waitForTimeout(200); ok(!/nothing/.test(await page.locator('.readout .metric').nth(1).innerText()), 'the nearest version that pays does not pay'); await shot('storm-breaker');
      const lag = await page.evaluate(async () => { const r = document.querySelector('.slide input'); let worst = 0, sum = 0, last = performance.now(); for (let i = 0; i < 90; i++) { r.value = String(-100 + i * 2); r.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((f) => requestAnimationFrame(f)); const t = performance.now(); worst = Math.max(worst, t - last); sum += t - last; last = t; } return [sum / 90, worst]; });
      console.log(`dragging: ${lag[0].toFixed(1)} ms a frame on average, ${lag[1].toFixed(0)} ms at worst`); ok(lag[0] < 34, `dragging is slow, ${lag[0].toFixed(0)} ms a frame`);
      await page.locator('#storm').selectOption({ label: 'Hugo, 1989' }); await page.waitForTimeout(400); ok(/Hugo/.test(await h1()), 'storm picker ignored');
      await btn('Table').click(); await shot('storm-table'); ok(await page.locator('table.data tbody tr').count() > 5, 'table is empty');
      await page.locator('.info-btn').first().click(); await shot('guide'); await page.keyboard.press('Escape'); ok(await page.locator('.info-pop').count() === 0, 'Escape does not close the guide');
      await view('misses'); await page.locator('.picker button').nth(2).click(); await page.waitForTimeout(200); const n = await page.locator('.picker button').nth(2).locator('b').innerText(); await btn(`Open ${n}`).click(); await page.waitForTimeout(400); ok((await h1()).includes(n), 'open storm goes to another storm');
    }),
    flow('changing the book', { view: 'book' }, async ({ page, ok, btn, view, h1, settle, shot, main }) => {
      const at = page.getByLabel('Attaches at'); await view('record'); const a = await h1(); await view('book');
      await at.fill('10'); await at.press('Tab'); await settle(); await view('record'); ok(await h1() !== a, 'record did not follow the attachment'); await page.waitForFunction(() => !/Working through/.test(document.querySelector('main').innerText), null, { timeout: 60000 }); ok(await page.locator('.lead-row:not(.head) .n').first().innerText().then((t) => /\$/.test(t)), 'other rewinds never arrive'); await page.screenshot({ path: `${OUT}flow-leads.png`, fullPage: true });
      await btn('Undo').click(); await settle(); ok(await h1() === a, 'undo did not restore the layer'); await view('book');
      await at.fill('abc'); await at.press('Tab'); ok(await page.locator('.err').count() > 0, 'text accepted as a number'); await at.fill('-4'); await at.press('Tab'); ok(/Zero/.test(await page.locator('.err').first().innerText()), 'negative attachment accepted'); await shot('book-error'); await at.fill('30'); await at.press('Tab');
      await page.locator('input[type=range]').first().evaluate((e) => { e.value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await btn('Apply 1.5').click(); ok(await page.locator('.err').count() > 0, 'damage factor changed without a reason');
      await page.getByLabel('Why?').fill('Older timber frame <b>x</b>'); await shot('book-damage'); await btn('Apply 1.5').click(); await settle();
      await btn('72 hours', true).click(); await btn('1980', true).click(); await settle(); await view('method'); const t = await main(); ok(/Older timber frame <b>x<\/b>/.test(t) && /72 hours/.test(t) && /1980/.test(t), 'decisions not logged'); await shot('method-log');
    }),
    flow('new case from a paste', {}, async ({ page, ok, btn, h1, shot, settle, view, main }) => {
      await btn('Manage cases').click(); await shot('cases'); await btn('New case from a schedule').click(); await settle(); ok(/Paste a schedule/.test(await h1()), `new case opens on "${await h1()}"`); await shot('blank-book');
      for (const v of ['storm', 'misses', 'record', 'exhibit', 'method']) { await view(v); ok(/no locations/.test(await h1()), `${v} breaks with no schedule`); } await shot('blank-storm'); await view('book');
      const box = page.locator('textarea'); await box.fill('Name\tLat\tLon\tTIV\tDed\nTower <img src=x onerror=alert(1)>\t25.77\t-80.19\t120\t2\nPier\t26.71\t-80.05\t90\t2\nBroken\tnorth\t-80\t5'); await page.waitForTimeout(200);
      ok(/2 locations read/.test(await main()) && /Line 4/.test(await main()), 'paste not explained'); await shot('blank-paste'); await btn('Use the lines that work').click(); await settle(); ok(/closest call|already did/.test(await h1()), `after paste: ${await h1()}`); ok(await page.locator('main img').count() === 0, 'name was treated as markup'); await shot('pasted-misses');
    }),
    flow('exports', { view: 'exhibit' }, async ({ page, ok, btn, save, h1 }) => {
      const x = await save(() => btn('Workbook with live formulas').click()); ok(readFileSync(x.path).subarray(0, 2).toString() === 'PK', 'workbook is not a zip');
      const m = await save(() => btn('Exhibit as Markdown').click()); ok(m.text().includes(await h1()) && m.text().includes('Not a technical price'), 'markdown differs from the page');
      const a = await save(() => btn('Audit trail').click()); ok(a.name === 'AUDIT_TRAIL.md' && (a.text().match(/\| PASS/g) ?? []).length >= 7 && !/NaN|undefined/.test(a.text()), 'audit trail incomplete');
      await btn('Manage cases').click(); const f = await save(() => btn('Save as a file').click(), 'case.json');
      await page.locator('dialog input[type=file]').setInputFiles(f.path); await page.waitForTimeout(600); ok(await page.locator('#case-pick option').count() === 6, 'case file did not open'); ok(await page.locator('#storm').count() === 1, 'opened case does not show the storm page');
    }),
    flow('keyboard and minimal mode', { view: 'book' }, async ({ page, ok, shot }) => {
      const min = () => page.evaluate(() => 'minimal' in document.documentElement.dataset);
      await page.keyboard.press('Alt+m'); ok(await min(), 'Alt+M does nothing'); ok(await page.evaluate(() => localStorage.getItem('eo-minimal')) === '1', 'minimal not stored');
      const s = page.locator('details.advanced').first(); await s.locator('summary').click(); await page.keyboard.press('Escape'); ok(!(await s.evaluate((e) => e.open)), 'Escape does not close advanced options');
      await page.keyboard.press('Alt+m'); ok(!(await min()), 'Alt+M does not turn off');
      await page.locator('textarea').focus(); await page.keyboard.press('Alt+m'); ok(!(await min()), 'Alt+M fires inside a text field');
      await page.locator('h1').click(); await page.keyboard.press('Alt+m'); await page.reload(); await ready(page); ok(await min(), 'minimal forgotten after reload');
      const q = page.url().replace(/(\?[^#]*)?#/, '?minimal=0#'); await page.goto(q); await ready(page); ok(!(await min()), '?minimal=0 ignored'); await page.goto(q.replace('=0', '=1')); await ready(page); ok(await min(), '?minimal=1 ignored');
      const moving = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const c = getComputedStyle(e); return parseFloat(c.transitionDuration) > 0 || c.animationName !== 'none' || c.boxShadow !== 'none' || c.backgroundImage.includes('gradient'); }).length); ok(moving === 0, `${moving} elements still animate, cast shadows or use gradients`);
      await page.getByRole('button', { name: 'Settings' }).click(); await shot('settings-minimal'); await page.keyboard.press('Escape'); ok(await page.locator('dialog[open]').count() === 0, 'Escape does not close settings'); ok(await page.evaluate(() => document.activeElement?.textContent?.includes('Settings')), 'focus is not returned after closing');
    }),
    flow('settings and backup', {}, async ({ page, ok, btn, save, shot, settle }) => {
      await btn('Settings').click(); await shot('settings'); await page.getByText('Travertine Moss').click(); ok(await page.evaluate(() => document.documentElement.dataset.design === 'travertine-moss' && localStorage.getItem('eo-design') === 'travertine'), 'theme not applied');
      const b = await save(() => btn('Save a backup').click(), 'backup.json'); ok(JSON.parse(b.text()).cases.length === 5, 'backup looks empty');
      writeFileSync(`${OUT}junk.json`, '{"__proto__":{"x":1},"v":1,"cases":"no"}'); await page.locator('dialog input[type=file]').setInputFiles(`${OUT}junk.json`); await page.waitForTimeout(300); ok(await page.locator('dialog .err').count() === 1, 'junk backup accepted'); await shot('restore-error');
      await page.locator('dialog input[type=file]').setInputFiles(`${OUT}backup.json`); await settle(); ok(await page.locator('#case-pick option').count() === 5 && /restored/.test(await page.locator('.undo').innerText()), 'restore failed');
      await btn('Manage cases').click(); await btn('Remove').click(); await settle(); ok(await page.locator('#case-pick option').count() === 4, 'case not removed'); await btn('Undo').click(); await settle(); ok(await page.locator('#case-pick option').count() === 5, 'undo did not bring the case back');
      await page.reload(); await ready(page); ok(await page.evaluate(() => document.documentElement.dataset.design === 'travertine-moss'), 'theme id not read back');
    }),
    flow('drafts survive', { view: 'book' }, async ({ page, ok, btn }) => {
      const t = page.locator('textarea'), was = await t.inputValue(); await t.fill(`${was}\nExtra, 33, -79, 12, 2`); await page.waitForTimeout(900); await page.reload(); await ready(page); ok((await t.inputValue()).includes('Extra'), 'draft lost on reload'); await btn('Discard changes').click(); ok(await t.inputValue() === was, 'discard does not restore the schedule');
    }),
    flow('every example', {}, async ({ page, ok, settle, view, h1 }) => {
      const pick = page.locator('#case-pick'), n = await pick.locator('option').count(); ok(n === 5, `${n} examples`);
      for (let i = 1; i < n; i++) { await pick.selectOption({ index: i }); await settle(); for (const v of ['storm', 'misses', 'record', 'exhibit']) { await view(v); const t = await page.locator('main').innerText(); ok(!/NaN|undefined|Infinity/.test(t), `broken number on ${v} ${i}`); await page.waitForTimeout(150); for (const x of await audit(page, false)) say(`example ${i} ${v}`, x); await page.screenshot({ path: `${OUT}flow-example${i}-${v}.png`, fullPage: true }); } console.log(`  ${await h1()}`); }
    }),
    flow('phone', { size: 'phone' }, async ({ page, btn, shot, ok }) => { await btn('Show the nearest payout').click(); await shot('storm-phone'); await page.locator('.menu-btn').click(); await shot('menu-phone'); await page.locator('#nav a').nth(1).click(); await page.waitForTimeout(300); ok(!(await page.locator('#nav').isVisible()), 'menu stays open after choosing'); }),
    flow('storage blocked', {}, async ({ page, ctx, ok }) => {
      const p = await ctx.newPage(); p.on('pageerror', (e) => say('flow storage blocked', e.message)); await p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
      await p.goto(page.url()); await p.waitForSelector('h1', { timeout: 15000 }); await p.keyboard.press('Alt+m'); await p.waitForTimeout(300); ok(/Not saved/.test(await p.locator('.saved').innerText()), 'blocked storage is not reported');
    }),
    flow('workers refused', {}, async ({ page, ctx, ok }) => {
      const p = await ctx.newPage(); p.on('pageerror', (e) => say('flow workers refused', e.message)); await p.addInitScript(() => { window.Worker = class { constructor() { throw new Error('no workers'); } }; }); await p.goto(page.url()); await p.waitForSelector('.map', { timeout: 60000 }); ok(await p.locator('.readout').count() === 1, 'nothing shown without workers');
    }),
    flow('large schedule', { view: 'book' }, async ({ page, ok, btn }) => {
      const rows = Array.from({ length: 5000 }, (_, i) => `L${i}, ${(26 + ((i * 7919) % 700) / 100).toFixed(3)}, ${(-81.5 + ((i * 104729) % 300) / 100).toFixed(3)}, ${5 + (i % 40)}, 2`).join('\n');
      await page.locator('textarea').selectText(); await page.evaluate((t) => { const d = new DataTransfer(); d.setData('text', t); document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, rows); await page.waitForTimeout(300); ok(/5,000 locations read/.test(await page.locator('.verdict').innerText()), 'large paste not read'); const t0 = Date.now(); await btn('Use this schedule').click();
      const lag = await page.evaluate(() => new Promise((r) => { let worst = 0, last = performance.now(), n = 0; const f = (t) => { worst = Math.max(worst, t - last); last = t; if (++n < 90) requestAnimationFrame(f); else r(worst); }; requestAnimationFrame(f); }));
      await page.evaluate(() => { location.hash = '#/record'; }); await page.waitForTimeout(300); await page.waitForFunction(() => document.querySelector('.metric') && !document.querySelector('.stale'), null, { timeout: 120000 }); console.log(`5,000 locations: ready in ${((Date.now() - t0) / 1000).toFixed(1)} s, longest frame ${Math.round(lag)} ms`); ok(lag < 400, `page froze ${Math.round(lag)} ms`);
    }),
  ];
  const only = process.argv[3], todo = list.filter((f) => !only || f.name.includes(only)), work = async () => { for (let f = todo.shift(); f; f = todo.shift()) await f.run(); };
  await Promise.all([work(), work(), work()]);
  console.log(`${list.length} journeys, ${results.filter(Boolean).length} of ${results.length} assertions held`);
}
