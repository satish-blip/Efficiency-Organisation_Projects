#!/usr/bin/env node
/**
 * Minimalistic Mode browser tests for every tool. No dependency is added to the repo:
 * it uses a Playwright install that is already on the machine (global or `npm i -g playwright`).
 *
 *   node shared/minimal-mode/tests/minimal-mode.test.mjs
 *
 * It serves the repository root on a local port, so build Orbit first (`npm run build:all`).
 * Team OS loads its Excel library from cdn.sheetjs.com; the tests do not need it.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/usr/lib/node_modules', '/usr/local/lib/node_modules'] }))); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(ROOT, p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(await readFile(f)); }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

const TOOLS = [
  { name: 'Landing page', path: '' },
  { name: 'Team OS', path: 'team-management-system/web/#people' },
  { name: 'Learn SAS', path: 'learn-sas-in-3-hours/#playground' },
  // Orbit keeps the toggle in Settings (and Alt+M), not in the top bar.
  { name: 'Orbit', path: 'personal-project-manager/app/#/settings' },
  { name: 'Orbit offline file', path: 'personal-project-manager/download/orbit-standalone.html#/settings' },
];

let passed = 0, failed = 0;
const fails = [];
/** ONLY=text runs just the checks whose name has that text. */
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; fails.push(name); console.log(`  FAIL ${name}\n       ${String(e.message || e).split('\n')[0]}`); }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(v, msg) { if (!v) throw new Error(msg); }

const browser = await chromium.launch();
async function page(opts = {}) {
  const ctx = await browser.newContext({ reducedMotion: opts.reducedMotion || 'no-preference', viewport: { width: 1280, height: 860 } });
  await ctx.route(/cdn\.sheetjs\.com|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.dialogs = 0;
  p.on('dialog', (d) => { p.dialogs++; d.dismiss(); });
  // Records the attribute at DOMContentLoaded, to prove the mode applies before the page paints.
  await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.__mmAtLoad = document.documentElement.getAttribute('data-minimalistic-mode'); }));
  // Sundial's welcome quote opens over the page on every start; these tests are about what is behind it.
  await p.addInitScript(() => { try { if (!localStorage.getItem('orbit:settings')) localStorage.setItem('orbit:settings', JSON.stringify({ welcomeQuote: false })); } catch { /* storage is blocked in one test */ } });
  if (opts.init) await p.addInitScript(opts.init);
  return p;
}
const attr = (p) => p.evaluate(() => document.documentElement.getAttribute('data-minimalistic-mode'));
const toggle = (p) => p.locator('[data-eo-minimal-toggle], button.eo-mm-toggle').first();

/* ------------------------------------------------------------------ every tool */
for (const t of TOOLS) {
  console.log(`\n${t.name}`);
  await test('off by default; toggle shows Off with aria-pressed=false', async () => {
    const p = await page(); await p.goto(BASE + t.path); await toggle(p).waitFor();
    eq(await attr(p), null, 'attribute'); eq(await toggle(p).getAttribute('aria-pressed'), 'false', 'aria-pressed');
    eq((await toggle(p).textContent()).includes('Off'), true, 'Off label');
    eq(p.errors.length, 0, 'page errors: ' + p.errors.join(' | ')); await p.context().close();
  });
  await test('toggle on, attribute set, persists across reload before first paint', async () => {
    const p = await page(); await p.goto(BASE + t.path); await toggle(p).click();
    eq(await attr(p), 'true', 'attribute'); eq(await toggle(p).getAttribute('aria-pressed'), 'true', 'aria-pressed');
    eq(await p.evaluate(() => localStorage.getItem('eo-minimal')), '1', 'stored');
    await p.reload(); await toggle(p).waitFor();
    eq(await p.evaluate(() => window.__mmAtLoad), 'true', 'attribute at DOMContentLoaded');
    eq(await toggle(p).getAttribute('aria-pressed'), 'true', 'aria-pressed after reload');
    await toggle(p).click(); eq(await attr(p), null, 'off again'); eq(p.errors.length, 0, 'page errors: ' + p.errors.join(' | '));
    await p.context().close();
  });
  await test('Alt+M toggles, but not while typing in a text field', async () => {
    const p = await page(); await p.goto(BASE + t.path); await toggle(p).waitFor();
    await p.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
    await p.keyboard.press('Alt+KeyM'); eq(await attr(p), 'true', 'after Alt+M');
    await p.evaluate(() => { const i = document.createElement('input'); i.id = 'mm-t'; document.body.appendChild(i); i.focus(); });
    await p.keyboard.press('Alt+KeyM'); eq(await attr(p), 'true', 'ignored in a field');
    await p.context().close();
  });
  await test('?minimal=1 turns it on and ?minimal=0 turns it off', async () => {
    const p = await page(); const sep = t.path.includes('#') ? t.path.replace('#', '?minimal=1#') : t.path + '?minimal=1';
    await p.goto(BASE + sep); await toggle(p).waitFor(); eq(await attr(p), 'true', 'on');
    await p.goto(BASE + sep.replace('minimal=1', 'minimal=0')); await toggle(p).waitFor(); eq(await attr(p), null, 'off');
    await p.context().close();
  });
  await test('blocked storage: page still works and the toggle still switches', async () => {
    const p = await page({ init: () => { const e = () => { throw new Error('blocked'); }; Object.defineProperty(window, 'localStorage', { get: e }); } });
    await p.goto(BASE + t.path); await toggle(p).waitFor();
    // Without storage the welcome quote can't be switched off beforehand, so close it.
    const quote = p.locator('[role="dialog"]'); if (await quote.waitFor({ timeout: 1500 }).then(() => true, () => false)) { await p.keyboard.press('Escape'); await quote.waitFor({ state: 'hidden' }); }
    await toggle(p).click(); eq(await attr(p), 'true', 'on without storage');
    await p.context().close();
  });
  await test('prefers-reduced-motion: animations and transitions are cut, mode off', async () => {
    const p = await page({ reducedMotion: 'reduce' }); await p.goto(BASE + t.path); await toggle(p).waitFor();
    const d = await p.evaluate(() => { const el = document.createElement('div'); el.style.transition = 'opacity 2s'; document.body.appendChild(el); return getComputedStyle(el).transitionDuration; });
    ok(parseFloat(d) < 0.01, 'transition-duration was ' + d); eq(await attr(p), null, 'mode stays off');
    await p.context().close();
  });
}

console.log('\nShared');
await test('one switch covers every tool (shared eo-minimal key)', async () => {
  const p = await page(); await p.goto(BASE); await toggle(p).click();
  await p.goto(BASE + 'learn-sas-in-3-hours/'); await toggle(p).waitFor(); eq(await attr(p), 'true', 'SAS');
  await p.goto(BASE + 'personal-project-manager/app/#/settings'); await toggle(p).waitFor(); eq(await attr(p), 'true', 'Orbit');
  await p.context().close();
});
await test('autosave never stores password, file, hidden or secret-named fields', async () => {
  const p = await page(); await p.goto(BASE + '?minimal=1'); await toggle(p).waitFor();
  const saved = await p.evaluate(async () => {
    const f = document.createElement('form');
    f.innerHTML = '<input name="title" value="a"><input type="password" name="pw" value="x"><input name="api_key" value="k"><input name="token" value="t"><input type="file" name="up"><input type="hidden" name="h" value="h"><textarea name="notes">n</textarea><input name="other" data-eo-nosave value="no">';
    document.body.appendChild(f); EOMinimal.autosave(f, 'test', {}); f.title.value = 'b'; f.title.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 800)); return JSON.parse(localStorage.getItem('eo-draft:test'));
  });
  eq(JSON.stringify(Object.keys(saved).sort()), JSON.stringify(['notes', 'title']), 'saved keys');
  await p.context().close();
});
await test('autosave skips drafts over the size limit and survives a full storage', async () => {
  const p = await page(); await p.goto(BASE + '?minimal=1'); await toggle(p).waitFor();
  const r = await p.evaluate(async () => {
    const d = EOMinimal.draft('big'); const big = d.save({ x: 'y'.repeat(60000) });
    const orig = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
    const full = d.save({ x: 'small' }); Storage.prototype.setItem = orig;
    return { big, full, stored: localStorage.getItem('eo-draft:big') };
  });
  eq(r.big, 'too-big', 'size limit'); eq(r.full, 'error', 'storage full'); eq(r.stored, null, 'nothing stored');
  await p.context().close();
});

console.log('\nLearn SAS');
await test('run code works in both modes', async () => {
  for (const m of ['0', '1']) {
    const p = await page(); await p.goto(BASE + `learn-sas-in-3-hours/?minimal=${m}#playground`);
    await p.click('[data-act=run]'); await p.waitForSelector('.output-panel table');
    await p.context().close();
  }
});
await test('typed code is restored after reload; Reset offers Undo', async () => {
  const p = await page(); await p.goto(BASE + 'learn-sas-in-3-hours/?minimal=1#playground');
  await p.fill('.sas-editor', 'DATA work.mine; SET work.claims; RUN;'); await p.waitForTimeout(800);
  eq(await p.textContent('[data-role=saved]'), 'Saved', 'Saved note');
  await p.reload(); await p.waitForSelector('.sas-editor');
  eq(await p.inputValue('.sas-editor'), 'DATA work.mine; SET work.claims; RUN;', 'restored code');
  await p.click('[data-act=reset]'); ok((await p.inputValue('.sas-editor')).startsWith('/*'), 'reset to starter');
  await p.click('.eo-mm-undo button:text("Undo")'); eq(await p.inputValue('.sas-editor'), 'DATA work.mine; SET work.claims; RUN;', 'undo');
  eq(p.dialogs, 0, 'no pop-ups'); await p.context().close();
});
await test('Advanced options: collapsed in the mode, opens, Escape closes', async () => {
  const p = await page(); await p.goto(BASE + 'learn-sas-in-3-hours/?minimal=1#playground');
  const adv = p.locator('.workbench .eo-adv'); eq(await adv.getAttribute('data-open'), 'false', 'collapsed');
  ok(!(await p.isVisible('[data-tpl="0"]')), 'templates hidden');
  await p.click('.workbench .eo-adv-btn'); ok(await p.isVisible('[data-tpl="0"]'), 'templates shown');
  await p.focus('[data-tpl="0"]'); await p.keyboard.press('Escape'); eq(await adv.getAttribute('data-open'), 'false', 'Escape closes');
  await p.context().close();
});
await test('mode off: templates show inline as before (no disclosure button)', async () => {
  const p = await page(); await p.goto(BASE + 'learn-sas-in-3-hours/#playground');
  ok(await p.isVisible('[data-tpl="0"]'), 'templates visible'); ok(!(await p.isVisible('.workbench .eo-adv-btn')), 'no button');
  await p.context().close();
});

console.log('\nOrbit');
await test('quick add creates a task in both modes', async () => {
  for (const m of ['0', '1']) {
    const p = await page(); await p.goto(BASE + `personal-project-manager/app/?minimal=${m}`);
    await p.click('header button[aria-label="New task"]'); await p.fill('[role=dialog] [aria-label="Task"]', `Test task ${m}`); await p.keyboard.press('Enter');
    // Quick add stays open and lists what it added (or shows a message when it closes).
    await p.waitForSelector('text=/Task added|Added just now/'); await p.context().close();
  }
});
await test('new-task draft survives a reload; advanced fields are tucked away', async () => {
  const p = await page(); await p.goto(BASE + 'personal-project-manager/app/?minimal=1');
  const open = async () => { await p.click('header button[aria-label="New task"]'); await p.click('[role=dialog] button:text("More details")'); await p.waitForSelector('[aria-label="Task title"]'); };
  await open(); await p.fill('[aria-label="Task title"]', 'Draft from test'); await p.waitForSelector('text=Saved');
  ok(!(await p.isVisible('[role=dialog] >> label:text-is("Estimate")')), 'details tucked away');
  await p.click('[role=dialog] button:has-text("More details")'); await p.waitForSelector('[role=dialog] >> label:text-is("Estimate")', { timeout: 3000 });
  await p.reload(); await open();
  eq(await p.inputValue('[aria-label="Task title"]'), 'Draft from test', 'restored');
  await p.click('[role=dialog] button:text("Create task")'); await p.waitForSelector('text=Task created');
  eq(await p.evaluate(() => localStorage.getItem('eo-draft:orbit:new-task')), null, 'draft cleared after save');
  await p.context().close();
});
await test('dashboard: one next step in the mode; all stats still reachable', async () => {
  const p = await page(); await p.goto(BASE + 'personal-project-manager/app/?minimal=1');
  await p.waitForSelector('text=Your next step'); ok(!(await p.isVisible('text=Due in 14 days')), 'stats tucked away');
  await p.click('button:has-text("Stats and trends")'); await p.waitForSelector('text=Due in 14 days');
  await p.context().close();
});

console.log('\nTeam OS');
await test('add a person in both modes', async () => {
  for (const m of ['0', '1']) {
    const p = await page(); await p.goto(BASE + `team-management-system/web/?minimal=${m}#people`);
    await p.click('button:text("+ Person")'); await p.fill('#dlgB input[name=name]', `Tester ${m}`); await p.click('#dlgF button[value=save]');
    await p.waitForSelector(`text=Tester ${m}`); await p.context().close();
  }
});
await test('dialog draft restore, discard with Undo, cleared on save', async () => {
  const p = await page(); await p.goto(BASE + 'team-management-system/web/?minimal=1#people');
  await p.click('button:text("+ Person")'); await p.fill('#dlgB input[name=name]', 'Draft Person'); await p.waitForTimeout(800);
  await p.reload(); await p.click('button:text("+ Person")');
  eq(await p.inputValue('#dlgB input[name=name]'), 'Draft Person', 'restored');
  await p.click('#dlgDiscard'); eq(await p.inputValue('#dlgB input[name=name]'), '', 'discarded');
  await p.click('.eo-mm-undo button:text("Undo")'); eq(await p.inputValue('#dlgB input[name=name]'), 'Draft Person', 'undo');
  await p.click('#dlgF button[value=save]'); await p.waitForTimeout(200);
  eq(await p.evaluate(() => localStorage.getItem('eo-draft:teamos:New person')), null, 'cleared');
  await p.context().close();
});
await test('delete without a pop-up, and Undo restores exactly', async () => {
  const p = await page(); await p.goto(BASE + 'team-management-system/web/?minimal=1#people'); await p.waitForSelector('.tbl');
  const before = await p.evaluate(() => JSON.stringify(S.people.map((x) => [x.id, x.manager_id])));
  await p.evaluate(() => { location.hash = 'person/' + S.people[0].id; }); await p.click('#main .sec-h button.danger');
  ok((await p.evaluate(() => S.people.length)) < JSON.parse(before).length, 'deleted');
  await p.click('.eo-mm-undo button:text("Undo")');
  eq(await p.evaluate(() => JSON.stringify(S.people.map((x) => [x.id, x.manager_id]))), before, 'exact restore');
  eq(p.dialogs, 0, 'no confirm pop-up'); await p.context().close();
});
await test('mode off: delete also uses Undo instead of a pop-up', async () => {
  const p = await page(); await p.goto(BASE + 'team-management-system/web/#people'); await p.waitForSelector('.tbl');
  const n = await p.evaluate(() => S.people.length);
  await p.evaluate(() => { location.hash = 'person/' + S.people[0].id; }); await p.click('#main .sec-h button.danger');
  await p.click('.eo-mm-undo button:text("Undo")');
  eq(await p.evaluate(() => S.people.length), n, 'restored'); eq(p.dialogs, 0, 'no confirm pop-up'); await p.context().close();
});
await test('quick add: one line, many lines, both modes', async () => {
  for (const m of ['0', '1']) {
    const p = await page(); await p.goto(BASE + `team-management-system/web/?minimal=${m}#tasks`); await p.waitForSelector('.qa-in');
    const n = await p.evaluate(() => S.tasks.length);
    await p.fill('.qa-in', 'Draft paper @Aisha #IFRS !high fri'); await p.press('.qa-in', 'Enter');
    eq(await p.evaluate(() => { const t = S.tasks.at(-1); return [t.name, pname(t.assignee_id), t.priority].join('|'); }), 'Draft paper|Aisha Bello|high', 'parsed');
    await p.fill('.qa-in', 'one\ntwo\nthree'); await p.press('.qa-in', 'Enter');
    eq(await p.evaluate(() => S.tasks.length), n + 4, 'four added');
    ok(await p.evaluate(() => document.activeElement.classList.contains('qa-in')), 'focus stays in the box');
    eq(p.errors.length, 0, 'no errors'); await p.context().close();
  }
});
await test('filters sit behind one disclosure and stay open while filtering', async () => {
  const p = await page(); await p.goto(BASE + 'team-management-system/web/?minimal=1#tasks'); await p.waitForSelector('.tbl');
  ok(!(await p.isVisible('#main .toolbar select')), 'filters hidden');
  await p.click('#main .toolbar .eo-adv-btn'); await p.selectOption('#main .toolbar select >> nth=2', { index: 2 });
  eq(await p.getAttribute('#main .toolbar .eo-adv', 'data-open'), 'true', 'still open');
  await p.context().close();
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) { console.log('Failed: ' + fails.join('; ')); process.exit(1); }
