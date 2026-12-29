/** End-to-end journeys. Each one runs in a clean browser profile, several at a time. */
import { readFileSync, writeFileSync } from 'node:fs';

export async function flows({ browser, open, ready, say, OUT, audit }) {
  const results = [];
  const flow = (name, opts, fn) => ({ name, run: async () => {
    const { ctx, page } = await open(browser, { ...opts, where: `flow ${name}` });
    page.setDefaultTimeout(8000);
    const ok = (cond, what) => { results.push(!!cond); if (!cond) say(`flow ${name}`, what); };
    const btn = (n, exact = false) => page.getByRole('button', { name: n, exact }).first();
    const save = async (act, file) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); const p = `${OUT}${file ?? d.suggestedFilename()}`; await d.saveAs(p); return { path: p, name: d.suggestedFilename(), text: () => readFileSync(p, 'utf8') }; };
    const view = async (h) => { await page.evaluate((x) => { location.hash = `#/${x}`; }, h); await page.waitForTimeout(150); await ready(page); };
    const h1 = () => page.locator('h1').innerText();
    const shot = async (n) => { await page.waitForTimeout(300); for (const x of await audit(page, !!opts.store?.['eo-minimal'])) say(`flow ${name} ${n}`, x); await page.screenshot({ path: `${OUT}flow-${n}.png` }); };
    const settle = async () => { await page.waitForTimeout(500); await ready(page); };
    try { await fn({ page, ctx, ok, btn, save, view, h1, shot, settle }); } catch (e) { say(`flow ${name}`, `threw ${e.message.split('\n').slice(0, 3).join(' ')}`); await page.screenshot({ path: `${OUT}flow-FAILED-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
    await ctx.close();
  } });

  const list = [
    flow('answer sheet round trip', { view: 'panel/answers' }, async ({ page, ctx, ok, btn, save, shot }) => {
      const f = await save(() => btn('Make the answer sheet').click(), 'sheet.html');
      const html = f.text();
      ok(!html.includes('18800') && !html.includes('18,800') && !html.includes('88.5'), 'answer sheet leaks a known answer');
      ok(!/Okafor|Lindqvist/.test(html), 'answer sheet names the panel');
      const s = await ctx.newPage();
      s.on('console', (m) => m.type() === 'error' && say('flow sheet', `console ${m.text()}`)); s.on('pageerror', (e) => say('flow sheet', e.message));
      await s.goto(`file://${f.path}`);
      await s.screenshot({ path: `${OUT}flow-sheet.png` });
      await s.getByRole('button', { name: /save|finish|download/i }).first().click();
      ok(/name/i.test(await s.locator('#note').innerText()), 'sheet accepts no name');
      await s.locator('#name').fill('<img src=x onerror=alert(1)>');
      const inputs = s.locator('fieldset input'); const n = await inputs.count();
      ok(n === 45, `sheet has ${n} boxes`);
      await inputs.nth(0).fill('5'); await inputs.nth(1).fill('3'); await inputs.nth(2).fill('9');
      await s.locator('#send').click();
      ok(/another look/.test(await s.locator('#note').innerText()), 'sheet accepts a crossed range');
      for (let i = 0; i < n; i++) await inputs.nth(i).fill(['1', '2,000', '$3,500'][i % 3]);
      const [d] = await Promise.all([s.waitForEvent('download'), s.locator('#send').click()]);
      await d.saveAs(`${OUT}reply.json`);
      await s.setViewportSize({ width: 390, height: 844 });
      ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sheet overflows on a phone');
      await s.screenshot({ path: `${OUT}flow-sheet-phone.png`, fullPage: true });
      writeFileSync(`${OUT}bad.json`, '{"format":"plumbline-answers","answers":');
      writeFileSync(`${OUT}wrong.exe`, 'MZ');
      await page.locator('input[type=file]').first().setInputFiles([`${OUT}reply.json`, `${OUT}bad.json`, `${OUT}wrong.exe`]);
      await page.waitForSelector('.verdict');
      const t = await page.locator('.verdict').innerText();
      ok(/15 answers loaded/.test(t) && /joined/.test(t), `import said: ${t}`);
      ok(/bad\.json/.test(t) && /wrong\.exe/.test(t), 'bad files not reported by name');
      ok(await page.locator('main img').count() === 0, 'name was treated as markup');
      await shot('import-report');
      await btn('Undo').click(); await page.waitForTimeout(200);
      ok(!(await page.locator('.picker').innerText()).includes('onerror'), 'undo left the imported person');
    }),
    flow('sign off and exports', {}, async ({ page, ok, btn, save, shot, view }) => {
      await btn('Sign off').click();
      ok(await page.locator('.err').count() > 0, 'empty sign-off accepted');
      await page.getByLabel('Figure, $m a year').fill('3.1'); await page.getByLabel('Signed by').fill('Test Signer'); await page.getByLabel('Reason').fill('Model risk load');
      await btn('Sign off').click(); await page.waitForTimeout(300);
      ok(/3\.1/.test(await page.locator('.signoff').innerText()) && /Test Signer/.test(await page.locator('.signoff').innerText()), 'sign-off not shown');
      await shot('signed');
      const x = await save(() => btn('Workbook with live formulas').click()); ok(readFileSync(x.path).subarray(0, 2).toString() === 'PK', 'workbook is not a zip');
      const md = await save(() => btn('Brief as Markdown').click()); ok(md.text().includes('3.1') && md.text().includes('2.62'), 'brief lacks figures');
      const at = await save(() => btn('Audit trail').click()); ok(at.text().includes('Model risk load') && at.name === 'AUDIT_TRAIL.md', 'audit trail lacks the reason');
      await view('method'); ok(/Signed|sign/i.test(await page.locator('.log').innerText()), 'sign-off not logged');
      await view('panel/answers'); await page.getByText('Hide names').click(); await page.waitForTimeout(300);
      for (const v of ['brief', 'panel/scores', 'panel/pool', 'panel/room', 'method']) { await view(v); ok(!/Lindqvist|Okafor|Varga/.test(await page.locator('main').innerText()), `name visible on ${v} after hiding`); }
    }),
    flow('changing the layer and the rule', { view: 'tail' }, async ({ page, ok, btn, h1, settle, shot, view }) => {
      const a = await h1();
      const att = page.getByLabel('Attaches at, $m'); await att.fill('75'); await att.press('Tab'); await settle();
      const b = await h1(); ok(a !== b, 'price did not move with the attachment');
      await btn('Undo').click(); await settle(); ok(await h1() === a, 'undo did not restore the price');
      await att.fill('abc'); await att.press('Tab'); ok(await page.locator('.err').count() > 0, 'text accepted as a number');
      await att.fill('1'); await att.press('Tab'); ok(/below/.test(await page.locator('.err').first().innerText()), 'attachment below threshold accepted');
      await btn('Who sets the price').click(); await shot('tail-share'); await btn('If you chose differently').click(); await shot('tail-variants');
      await btn('Table').click(); await shot('tail-table'); ok(await page.locator('table.data tbody tr').count() > 3, 'table is empty');
      await view('panel/pool'); await page.getByText('Everyone equally').click(); await settle();
      ok(/17%/.test(await page.locator('.ranges').innerText()), 'equal weights not applied');
      await page.getByText('My own weights').click(); await page.waitForTimeout(200); await shot('own-weights');
      await page.locator('.info-btn').first().click(); await shot('guide'); await page.keyboard.press('Escape'); ok(await page.locator('.info-pop').count() === 0, 'Escape does not close the guide');
    }),
    flow('keyboard and minimal mode', { view: 'panel/answers' }, async ({ page, ok, shot, ctx }) => {
      const min = () => page.evaluate(() => 'minimal' in document.documentElement.dataset);
      await page.keyboard.press('Alt+m'); ok(await min(), 'Alt+M does nothing');
      const flash = await page.evaluate(() => localStorage.getItem('eo-minimal')); ok(flash === '1', 'minimal not stored');
      await page.keyboard.press('Alt+m'); ok(!(await min()), 'Alt+M does not turn off');
      await page.locator('.answers input').first().focus(); await page.keyboard.press('Alt+m'); ok(!(await min()), 'Alt+M fires inside a text field');
      await page.keyboard.press('Escape'); await page.locator('body').click({ position: { x: 5, y: 500 } }); await page.keyboard.press('Alt+m');
      await page.reload(); await page.waitForSelector('h1'); ok(await min(), 'minimal forgotten after reload');
      const url = page.url(); const q = url.replace(/(\?[^#]*)?#/, '?minimal=0#');
      await page.goto(q); await page.waitForSelector('h1'); ok(!(await min()), '?minimal=0 ignored');
      await page.goto(q.replace('=0', '=1')); await page.waitForSelector('h1'); ok(await min(), '?minimal=1 ignored');
      const moving = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const c = getComputedStyle(e); return parseFloat(c.transitionDuration) > 0 || c.animationName !== 'none' || c.boxShadow !== 'none' || c.backgroundImage.includes('gradient'); }).length);
      ok(moving === 0, `${moving} elements still animate, cast shadows or use gradients`);
      await page.getByRole('button', { name: 'Settings' }).click(); await shot('settings-minimal'); await page.keyboard.press('Escape');
      ok(await page.locator('dialog[open]').count() === 0, 'Escape does not close settings');
      ok(await page.evaluate(() => document.activeElement?.textContent?.includes('Settings')), 'focus is not returned after closing');
    }),
    flow('settings, themes and backup', {}, async ({ page, ok, btn, save, shot, settle }) => {
      await btn('Settings').click(); await shot('settings');
      await page.getByText('Travertine Moss').click(); ok(await page.evaluate(() => document.documentElement.dataset.design === 'travertine-moss' && localStorage.getItem('eo-design') === 'travertine'), 'theme not applied');
      await page.reload(); await page.waitForSelector('h1'); ok(await page.evaluate(() => document.documentElement.dataset.design === 'travertine-moss'), 'shared theme id not read back'); await btn('Settings').click();
      const b = await save(() => page.locator('dialog .btn', { hasText: /back/i }).first().click(), 'backup.json');
      ok(JSON.parse(b.text()).cases?.length >= 1 || b.text().includes('cases'), 'backup looks empty');
      writeFileSync(`${OUT}junk.json`, '{"__proto__":{"x":1},"cases":"no"}');
      await page.locator('dialog input[type=file]').setInputFiles(`${OUT}junk.json`); await page.waitForTimeout(300); await shot('restore-error');
      ok(/Gulf/.test(await page.locator('#case-pick').innerText()), 'junk backup replaced the workspace');
      await page.locator('dialog input[type=file]').setInputFiles(`${OUT}backup.json`); await settle();
      ok(/Gulf/.test(await page.locator('#case-pick').innerText()), 'restore failed');
    }),
    flow('blank case end to end', {}, async ({ page, ok, btn, h1, shot, settle, view }) => {
      await btn('Manage cases').click(); await shot('cases'); await btn('New blank case').click(); await settle(); await shot('blank-questions');
      for (const v of ['brief', 'panel/scores', 'panel/pool', 'panel/room', 'panel/answers', 'tail', 'method']) { await view(v); await shot(`blank-${v.replace('/', '-')}`); }
      await view('panel/questions'); await btn('Add a question').click(); await shot('question-form');
      await btn('Add question').click(); ok(await page.locator('dialog .err').count() >= 2, 'empty question accepted'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      await view('tail'); const box = page.locator('textarea').first(); await box.fill('6, 8, 12, 9, 22, 41, 7, 15, junk'); await box.press('Tab'); await settle(); await shot('blank-losses');
      ok(await page.locator('.chart svg').count() > 0 || /\$/.test(await h1()), 'losses alone give no curve');
    }),
    flow('practise', { view: 'practise' }, async ({ page, ok, btn, shot }) => {
      await btn('See the answer').click(); ok(await page.locator('.err').count() > 0, 'empty answer accepted');
      for (let k = 0; k < 7; k++) {
        const i = page.locator('.triple input'); await i.nth(0).fill('2'); await i.nth(1).fill('12'); await i.nth(2).fill('90'); await i.nth(2).press('Enter');
        await page.waitForSelector('.reveal'); if (k === 0 || k === 6) await shot(`practise-${k}`);
        await btn('Next question').click(); await page.waitForSelector('.triple');
      }
      ok(/of 7/.test(await page.locator('.record').innerText()), 'record not kept');
      await page.reload(); await page.waitForSelector('h1'); ok(/of 7/.test(await page.locator('.record').innerText()), 'record lost on reload');
    }),
    flow('practise phone', { view: 'practise', size: 'phone' }, async ({ page, btn, shot, ok }) => {
      const i = page.locator('.triple input'); await i.nth(0).fill('5'); await i.nth(1).fill('9.6'); await i.nth(2).fill('20'); await btn('See the answer').click(); await page.waitForSelector('.reveal'); await shot('practise-phone');
      await page.locator('.menu-btn').click(); await shot('menu-phone'); await page.locator('#nav a').nth(1).click(); await page.waitForTimeout(300); ok(!(await page.locator('#nav').isVisible()), 'menu stays open after choosing');
    }),
    flow('ledger', { view: 'ledger' }, async ({ page, ok, btn, shot }) => {
      await btn('Record a call').click(); await btn('Record it').click(); ok(await page.locator('dialog .err').count() >= 2, 'empty call accepted');
      await btn('Yes or no').click(); await page.getByLabel('What are you calling?').fill('A test call <b>x</b>'); await page.waitForTimeout(900);
      await page.keyboard.press('Escape'); await btn('Record a call').click(); ok(await page.getByLabel('What are you calling?').inputValue() === 'A test call <b>x</b>', 'draft not kept');
      await page.getByLabel('How likely is it, in %?').fill('80'); await page.getByLabel('When will you know?').fill('2026-01-05'); await shot('ledger-form'); await btn('Record it').click(); await page.waitForTimeout(200);
      ok(/<b>x<\/b>/.test(await page.locator('main').innerText()), 'call not listed as plain text');
      await shot('ledger-due'); await page.locator('li', { hasText: 'A test call' }).getByRole('button', { name: 'What happened?' }).click(); await shot('ledger-settle'); await btn('Yes, it did').click(); await page.waitForTimeout(200);
      ok(/Yes/.test(await page.locator('li', { hasText: 'A test call' }).innerText()), 'outcome not recorded');
    }),
    flow('storage blocked', { size: 'desk' }, async ({ page, ctx, ok }) => {
      const p = await ctx.newPage(); p.on('pageerror', (e) => say('flow storage blocked', e.message));
      await p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
      await p.goto(page.url()); await p.waitForSelector('h1', { timeout: 15000 }); await p.keyboard.press('Alt+m'); await p.waitForTimeout(300);
      ok(/Not saved/.test(await p.locator('.saved').innerText()), 'blocked storage is not reported');
    }),
    flow('large data', { view: 'tail' }, async ({ page, ok, settle, view, btn }) => {
      const rows = Array.from({ length: 20000 }, (_, i) => (5 + (i % 997) / 40 + (i % 13 === 0 ? 30 : 0)).toFixed(2)).join('\n');
      const t0 = Date.now();
      await page.evaluate((t) => { const d = new DataTransfer(); d.setData('text', t); document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, rows);
      const lag = await page.evaluate(() => new Promise((r) => { let worst = 0, last = performance.now(), n = 0; const f = (t) => { worst = Math.max(worst, t - last); last = t; if (++n < 60) requestAnimationFrame(f); else r(worst); }; requestAnimationFrame(f); }));
      await settle(); ok(/20,000/.test(await page.locator('main').innerText()), 'losses not loaded'); console.log(`20,000 losses: ready in ${Date.now() - t0} ms, longest frame ${Math.round(lag)} ms`); ok(lag < 400, `page froze ${Math.round(lag)} ms`);
      const key = 'plumbline:v1';
      await page.waitForTimeout(800);
      await page.evaluate((k) => { const w = JSON.parse(localStorage.getItem(k)); const e = w.ledger[0]; w.ledger = Array.from({ length: 5000 }, (_, i) => ({ ...e, id: `x${i}` })); localStorage.setItem(k, JSON.stringify(w)); }, key);
      await page.goto('about:blank'); await page.goBack(); await ready(page); const t1 = Date.now(); await view('ledger'); const n = await page.locator('.ledger-list li').count(); console.log(`5,000 ledger rows: opened in ${Date.now() - t1} ms, ${n} drawn`); ok(n > 0 && n <= 400, `${n} rows drawn at once`);
    }),
    flow('casualty example', {}, async ({ page, ok, settle, shot, h1 }) => {
      const pick = page.locator('#case-pick'); ok(await pick.locator('option').count() === 2, 'second example missing'); await pick.selectOption({ index: 1 }); await settle(); ok(/2\.43/.test(await h1()), `casualty headline ${await h1()}`); await page.screenshot({ path: `${OUT}flow-casualty.png`, fullPage: true });
    }),
  ];
  const only = process.argv[3]; const todo = list.filter((f) => !only || f.name.includes(only)); const work = async () => { for (let f = todo.shift(); f; f = todo.shift()) await f.run(); };
  await Promise.all([work(), work(), work(), work()]);
  console.log(`${list.length} journeys, ${results.filter(Boolean).length} of ${results.length} assertions held`);
}
