#!/usr/bin/env node
/**
 * Uses the built app the way a person does, in a real browser. Uses a Playwright install already on the machine.
 *
 *   npm run build:pages && node tests/e2e-interactivity.test.mjs
 *
 * Welcome quote → goal with a task straight in it → Timeline, Calendar, Orbit, Mind map, Tasks → routine on Today →
 * Planner → notes editor → a goal's notes, and links, files and Print in the desktop app → feedback in Help! → flowcharts → passwords → Finances → the notes list, current line and guiding text → every layout, Minimal and full screen → speed with 20,000 tasks.
 *
 * Any console error, page error, sideways overflow or missing element fails the run. Set ORBIT_APP to test
 * another built folder, and ONLY="notes" to run one part.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/usr/lib/node_modules', '/usr/local/lib/node_modules', '/opt/node22/lib/node_modules'] }))); }

const ROOT = process.env.ORBIT_APP ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  let f = join(ROOT, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, ''));
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(await readFile(f)); }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

let failed = 0;
const check = (ok, what, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${ok ? '' : `  ${more}`}`); if (!ok) failed++; };
const iso = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const NOW = new Date().toISOString();
const goal = (id, o = {}) => ({ id, title: id, description: '', category: 'Career', targetDate: iso(60), projectIds: [], color: '#d6409f', createdAt: NOW, updatedAt: NOW, ...o });
const project = (id, o = {}) => ({ id, name: id, description: '', category: 'Work', priority: 'medium', status: 'active', owner: 'Me', startDate: iso(-10), endDate: iso(40), progressMode: 'auto', progress: 0, budget: null, notes: '', tags: [], color: '#0d74ce', createdAt: NOW, updatedAt: NOW, ...o });
const task = (id, o = {}) => ({ id, title: id, description: '', status: 'todo', projectId: null, goalId: null, importance: 3, impact: 3, urgency: 2, priorityOverride: true, priority: 'medium', startDate: null, dueDate: null, dependencies: [], notes: '', tags: [], estimatedHours: 1, actualHours: 0, attachments: [], progress: 0, owner: 'Me', milestone: false, inSprint: false, recurrence: null, order: 1, completedAt: null, createdAt: NOW, updatedAt: NOW, ...o });
const note = (id, o = {}) => ({ id, title: id, content: '', type: 'personal', projectId: null, taskId: null, tags: [], pinned: false, createdAt: NOW, updatedAt: NOW, ...o });
const DESKTOP_CSP = JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)), '../desktop/src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const LONG = 'A very long title that keeps going well past any sensible width with_an_unbroken_token_https://example.com/a/very/long/path';

const browser = await chromium.launch();

/** A window of its own, with its own data. `page.problems` collects every console and page error. */
async function open({ data = {}, settings = {}, ls = {}, width = 1360, height = 860, seedSettings = true, desktop = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const page = await context.newPage();
  // As in the Mac and Windows apps: the same security rules, and what the page asks the app to do is kept in `asked`.
  if (desktop) await page.route(BASE, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': DESKTOP_CSP } }); });
  if (desktop) await page.addInitScript(() => {
    window.asked = [];
    const answers = { list_backups: [], reminder_status: null, check_legacy_app: { exists: false, path: null, canAutoRemove: false } };
    window.__TAURI_INTERNALS__ = { invoke: async (cmd, args) => { window.asked.push({ cmd, args }); return cmd in answers ? answers[cmd] : null; } };
    window.print = () => window.__TAURI_INTERNALS__.invoke('plugin:webview|print');
  });
  page.setDefaultTimeout(8000);
  page.problems = [];
  page.outside = [];
  page.on('pageerror', (e) => page.problems.push(`page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && page.problems.push(`console: ${m.text().slice(0, 300)}`));
  page.on('request', (r) => !r.url().startsWith(BASE) && !/^(data|blob):|fonts\./.test(r.url()) && page.outside.push(r.url()));
  await page.goto(`${BASE}icon.svg`);
  await page.evaluate(([s, extra]) => {
    if (s) localStorage.setItem('orbit:settings', JSON.stringify(s));
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [seedSettings ? { welcomeQuote: false, seeded: true, sampleData: false, celebrate: false, ...settings } : null, ls]);
  await page.goto(BASE);
  await page.waitForSelector('main');
  if (Object.keys(data).length) {
    await page.evaluate((rows) => new Promise((done, fail) => {
      const q = indexedDB.open('orbit');
      q.onerror = fail;
      q.onsuccess = () => {
        const t = q.result.transaction(Object.keys(rows), 'readwrite');
        for (const [n, list] of Object.entries(rows)) for (const r of list) t.objectStore(n).put(r);
        t.oncomplete = () => { q.result.close(); done(); };
        t.onerror = fail;
      };
    }), data);
    await page.reload();
    await page.waitForSelector('main');
  }
  return page;
}
const go = async (page, route) => { await page.evaluate((h) => { location.hash = `/${h}`; }, route); await page.waitForTimeout(450); };
const rows = (page, table) => page.evaluate((t) => new Promise((done) => {
  const q = indexedDB.open('orbit');
  q.onsuccess = () => { q.result.transaction(t).objectStore(t).getAll().onsuccess = (e) => { q.result.close(); done(e.target.result); }; };
}), table);
const row = async (page, table, id) => (await rows(page, table)).find((r) => r.id === id);
const sideways = (page) => page.evaluate(() => { const m = document.querySelector('main'); return Math.max(m.scrollWidth - m.clientWidth, document.documentElement.scrollWidth - innerWidth); });
const middle = async (locator) => { const b = await locator.boundingBox(); return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; };
const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y + 5, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(450);
};
const undo = async (page) => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(400); };
const finish = (page, where) => {
  check(page.problems.length === 0, `${where}: no console or page errors`, page.problems.slice(0, 3).join(' | '));
  check(page.outside.length === 0, `${where}: nothing loaded from other sites`, page.outside.slice(0, 3).join(' '));
  return page.context().close();
};

const ROUTINE = { routineId: 'high-desert-studio', wakeMinutes: 360, mode: 'full', weekNumber: 4, startDate: iso(), disabledBlockIds: [], showOnToday: true, showOnCalendar: true };

const parts = {
  /** Flowcharts: the shared editor with people from Team, files both ways, undo, backups and the desktop app. */
  async flowcharts() {
    const person = (id, name, job_title) => ({ id, name, job_title, manager_id: null, team_id: null, skills: [], responsibilities: '', notes: '' });
    const people = [person('p1', 'Asha Rao', 'Pricing actuary'), person('p2', 'Ben Okafor', 'Reserving analyst')];
    const page = await open({ data: { people, tasks: [task('Draft')] }, settings: { teamMode: true, ownerName: 'Priya' } });
    const saved = () => page.waitForFunction(() => document.querySelector('.fs-saved')?.textContent === 'Saved');
    const stored = async () => { await saved(); return (await rows(page, 'flows')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0].flow; };
    const spot = (id) => page.evaluate((id) => { const r = document.querySelector(`[data-hit="node"][data-id="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id);
    const titled = (f, t) => Object.values(f.nodes).find((n) => n.title === t);

    await page.keyboard.press('g');
    await page.keyboard.press('x');
    await page.waitForSelector('.fs-starters');
    check((await page.evaluate(() => location.hash)).startsWith('#/flowcharts'), 'Flowcharts: G X opens the page');
    await page.click('.fs-starters button:has-text("Task and approval")');
    await page.waitForSelector('.fs-canvas');
    let f = await stored();
    const step = titled(f, 'Do the work');
    await page.mouse.click(...(await spot(step.id)));
    await page.click('[aria-label="Assign a person"]');
    const offered = await page.locator('.fs-options button').allTextContents();
    check(offered.some((t) => /Asha Rao/.test(t) && /Pricing actuary · Team/.test(t)) && offered.some((t) => /Priya/.test(t)), 'Flowcharts: Team and yourself are offered', offered.join(' | '));
    await page.fill('[aria-label="Assign a person"]', 'ash');
    await page.keyboard.press('Enter');
    f = await stored();
    check(f.nodes[step.id].assignees.join() === 'p1', 'Flowcharts: a step holds the person from Team', JSON.stringify(f.nodes[step.id].assignees));
    check(await sideways(page) <= 0, 'Flowcharts: nothing sticks out');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sundial-editor.png` });

    // Undo is the flowchart's own: Sundial's records stay as they are.
    await page.locator('.fs-canvas').focus();
    await page.keyboard.press('Control+z');
    f = await stored();
    check(!f.nodes[step.id].assignees.length && (await rows(page, 'tasks')).length === 1, 'Flowcharts: Ctrl+Z undoes the last change');
    await page.keyboard.press('Control+y');
    f = await stored();
    check(f.nodes[step.id].assignees.length === 1, 'Flowcharts: Ctrl+Y brings it back');
    await page.keyboard.press('Control+k');
    check(await page.locator('.fs-palette').count() === 1 && await page.locator('[cmdk-root]').count() === 0, 'Flowcharts: Ctrl+K searches the open flowchart');
    await page.keyboard.press('Escape');

    await page.locator('.fs-canvas').focus();
    await page.keyboard.press('Control+f');
    await page.keyboard.type('do the work');
    check(/^1 of/.test(await page.textContent('.fs-find [role=status]')), 'Flowcharts: Ctrl+F finds a step');
    await page.keyboard.press('Escape');
    await page.click('[aria-label="How to use"]');
    await page.waitForSelector('.fs-over section');
    check(/Your Team comes first/.test(await page.textContent('.fs-guide')), 'Flowcharts: the guide speaks of Sundial');
    check(await sideways(page) <= 0, 'Flowcharts: the guide fits');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sundial-guide.png` });
    await page.keyboard.press('Escape');
    check(await page.locator('.fs-guide').count() === 0 && await page.locator('.fs-canvas').count() === 1, 'Flowcharts: Esc closes the guide, back to the flowchart');

    // A file out, and in again beside the first; then one from the standalone app with people of its own.
    await page.click('.fs-top button:has-text("Export")');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('.fs-item:has-text("Flowchart file")')]);
    await page.click('[aria-label="All flowcharts"]');
    await page.waitForSelector('.fs-cards');
    await page.setInputFiles('.fs-home input[type=file]', await file.path().then(async (p) => ({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(p) })));
    await page.waitForSelector('.fs-canvas');
    await saved();
    check((await rows(page, 'flows')).length === 2, 'Flowcharts: the same file comes in as a second copy');
    const other = JSON.parse(await readFile(await file.path(), 'utf8'));
    other.meta = { ...other.meta, id: 'from-standalone', name: 'From Flow Studio' };
    other.people = { u1: { id: 'u1', name: 'ben okafor', role: '' }, u2: { id: 'u2', name: 'Someone Else', role: '' } };
    for (const n of Object.values(other.nodes)) n.assignees = ['u1', 'u2'];
    await page.click('[aria-label="All flowcharts"]');
    await page.waitForSelector('.fs-cards');
    await page.setInputFiles('.fs-home input[type=file]', { name: 'x.flow.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(other)) });
    await page.waitForSelector('.fs-canvas');
    await saved();
    const got = (await row(page, 'flows', 'from-standalone')).flow;
    const who = Object.values(got.nodes)[0].assignees.map((id) => `${id}:${got.people[id].name}`);
    check(who.includes('p2:Ben Okafor') && who.includes('u2:Someone Else'), 'Flowcharts: people in a file are matched to Team by name, others stay', who.join());

    // Found by name, deleted with a warning, back with Ctrl+Z.
    await page.click('[aria-label="All flowcharts"]');
    await page.waitForSelector('.fs-cards');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sundial-list.png` });
    await page.keyboard.press('Control+k');
    await page.keyboard.type('From Flow');
    check(await page.locator('[cmdk-item]:has-text("From Flow Studio")').count() === 1, 'Flowcharts: Sundial search finds one by name');
    await page.keyboard.press('Escape');
    await page.click('[aria-label="More for From Flow Studio"]');
    await page.click('.fs-item:has-text("Delete")');
    await page.click('[role="alertdialog"] button:has-text("Delete"), [role="dialog"] button:has-text("Delete")');
    await page.waitForTimeout(400);
    check((await rows(page, 'flows')).length === 2, 'Flowcharts: delete, after a warning');
    await undo(page);
    check((await rows(page, 'flows')).length === 3, 'Flowcharts: Ctrl+Z brings a deleted one back');
    await page.waitForTimeout(3500);
    const latest = await page.evaluate(() => JSON.parse(localStorage.getItem('orbit:backup:latest') ?? '{}'));
    check(latest.flows?.length === 3 && latest.schemaVersion >= 5, 'Flowcharts: they are in the backup', `${latest.flows?.length}`);
    await finish(page, 'Flowcharts');

    // The Mac and Windows apps save every export through the app itself, under stricter page rules.
    const app = await open({ desktop: true });
    await go(app, 'flowcharts');
    await app.click('.fs-starters button:has-text("Pricing and reserving")');
    for (const [item, ext, begins] of [['Picture (PNG)', 'png', 'iVBOR'], ['Drawing (SVG)', 'svg', '<'], ['Mermaid', 'mmd', 'flowchart'], ['Excel', 'xlsx', 'UEsD']]) {
      await app.click('.fs-top button:has-text("Export")');
      await app.click(`.fs-item:has-text("${item}")`);
      const ok = await app.waitForFunction(([ext, begins]) => window.asked.some((a) => a.cmd === 'save_download' && a.args.filename.endsWith(`.${ext}`) && a.args.content.trimStart().startsWith(begins)), [ext, begins]).then(() => true, () => false);
      check(ok, `Flowcharts in the desktop app: ${ext} is saved`);
    }
    await finish(app, 'Flowcharts in the desktop app');

    const phone = await open({ width: 390, height: 844 });
    await go(phone, 'flowcharts');
    check(await sideways(phone) <= 0, 'Flowcharts on a phone: the list fits');
    await phone.click('.fs-starters button:has-text("Task and approval")');
    await phone.waitForTimeout(400);
    check(await sideways(phone) <= 0, 'Flowcharts on a phone: the editor fits');
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/sundial-phone.png` });
    await go(phone, 'flowcharts/guide');
    await phone.waitForSelector('.fs-guide section');
    check(await sideways(phone) <= 0, 'Flowcharts on a phone: the guide fits');
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/sundial-guide-phone.png` });
    await finish(phone, 'Flowcharts on a phone');
  },

  /** ⌘ / Ctrl shows the shortcuts on the buttons, and the keys shown work. */
  /** Passwords: set up, use, lock and recover, and what someone finds who looks at a locked Sundial. */
  async passwords() {
    const MASTER = 'Copper-Lantern-Maple7-Drift-Oat';
    const SECRET = 'vK7#mQ2x!Rt9pLw4';
    const gate = (p) => p.locator('[data-lock-gate]');
    const lockWord = (p) => gate(p).getByText('Passwords is locked');
    const unlock = async (p, word = MASTER) => { await gate(p).locator('input').first().fill(word); await p.keyboard.press('Enter'); };
    const inside = (p) => p.getByRole('button', { name: 'New login' }).waitFor();
    /** Everything a copy of this browser's storage, or the page itself, would give away. */
    const everything = (p) => p.evaluate(async () => {
      const tables = await new Promise((done) => {
        const q = indexedDB.open('orbit');
        q.onsuccess = () => {
          const names = [...q.result.objectStoreNames];
          const t = q.result.transaction(names);
          const out = {};
          for (const n of names) t.objectStore(n).getAll().onsuccess = (e) => { out[n] = e.target.result; };
          t.oncomplete = () => { q.result.close(); done(out); };
        };
      });
      const typed = [...document.querySelectorAll('input,textarea')].map((x) => x.value).join('\n');
      return JSON.stringify(tables) + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.documentElement.outerHTML + typed;
    });

    const page = await open({ data: { projects: [project('p')] } });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const clip = () => page.evaluate(() => navigator.clipboard.readText());
    await page.keyboard.press('g');
    await page.keyboard.press('v');
    await gate(page).waitFor();
    check((await page.evaluate(() => location.hash)) === '#/passwords', 'Passwords: G V opens the page');
    const make = page.getByRole('button', { name: 'Create vault' });
    for (const weak of ['Password123!Password', 'short', 'sundial2026sundial']) {
      for (const i of [0, 1]) await gate(page).locator('input').nth(i).fill(weak);
      await page.waitForTimeout(500);
      check(await make.isDisabled(), `Passwords: “${weak}” is refused as a master password`);
    }
    for (const i of [0, 1]) await gate(page).locator('input').nth(i).fill(MASTER);
    await make.click();
    await page.locator('[data-recovery]').waitFor();
    const recovery = await page.locator('[data-recovery] code').innerText();
    check(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/.test(recovery) && (await page.getByRole('button', { name: 'Continue' }).isDisabled()), 'Passwords: the recovery key is shown, and has to be saved first');
    // It waits: after a visit to Notes, a lock and a reload.
    const waiting = async (after) => {
      await page.locator('[data-recovery]').waitFor({ timeout: 10_000 }).catch(() => {});
      const code = page.locator('[data-recovery] code');
      check((await code.count()) === 1 && (await code.innerText()) === recovery && (await page.getByRole('button', { name: 'New login' }).count()) === 0, `Passwords: the recovery key is still there after ${after}`);
    };
    await go(page, 'notes');
    await go(page, 'passwords');
    await waiting('a visit to Notes');
    await page.reload();
    await page.getByText('Your recovery key is waiting to be saved.').waitFor();
    check((await page.locator('[data-recovery]').count()) === 0, 'Passwords: a locked vault does not show the recovery key');
    await gate(page).locator('input').fill(MASTER);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await waiting('a reload and a lock');
    await page.locator('[data-recovery] [role=checkbox]').click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'New login' }).waitFor();
    await go(page, 'notes');
    await go(page, 'passwords');
    await page.getByRole('button', { name: 'New login' }).waitFor();
    check((await page.locator('[data-recovery]').count()) === 0, 'Passwords: once saved, the recovery key is gone');

    await page.getByRole('button', { name: 'New login' }).click();
    const form = page.locator('[role=dialog]');
    await form.getByLabel('Website or app').fill('examplehub.org');
    await form.getByLabel('User name or email').fill('octocat@example.com');
    await form.getByLabel('Password', { exact: true }).fill(SECRET);
    await form.getByRole('textbox', { name: 'Notes' }).fill('backup code 987123');
    await page.keyboard.press('Control+Enter');
    await page.getByRole('button', { name: /^E Examplehub/ }).or(page.locator('li', { hasText: 'Examplehub' })).first().waitFor();
    check((await rows(page, 'logins')).length === 1, 'Passwords: a login is added, named after its site');
    await page.locator('[aria-label="Copy password of Examplehub"]').click();
    await page.waitForTimeout(300);
    check((await clip()) === SECRET, 'Passwords: one click copies the password');
    const cleared = page.waitForTimeout(31_000).then(clip).catch(() => 'closed');

    // The generator, straight into a new login.
    await page.getByRole('button', { name: 'New login' }).click();
    await form.getByLabel('Name', { exact: true }).fill('Bank');
    await form.getByRole('button', { name: 'Generate' }).click();
    await page.waitForFunction(() => document.querySelector('[data-generated]')?.textContent);
    const made = await form.locator('[data-generated]').innerText();
    await form.getByRole('button', { name: 'Use this password' }).click();
    check((await form.getByLabel('Password', { exact: true }).inputValue()) === made && /[A-Z].*-/.test(made) && /\d/.test(made), 'Passwords: a generated password goes into the login', made);
    await form.getByRole('button', { name: 'Add login' }).click();
    await page.locator('li', { hasText: 'Bank' }).waitFor();

    // Search and the command palette.
    await page.getByLabel('Search logins').fill('octo');
    await page.waitForTimeout(200);
    check((await page.locator('[aria-label=Logins] li').count()) === 1, 'Passwords: search finds a login by user name');
    await page.getByLabel('Search logins').fill('');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('examplehub');
    await page.waitForTimeout(200);
    check(!(await page.locator('[cmdk-list]').innerText()).includes('Examplehub'), 'Passwords: ⌘K does not show logins');
    await page.keyboard.press('Escape');

    check((await cleared) === '', 'Passwords: the clipboard is empty again after 30 seconds');
    // A snapshot of everything, then lock: nothing may be left in storage or on the page.
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await lockWord(page).waitFor();
    const left = await everything(page);
    const leaks = [SECRET, made, 'octocat', 'examplehub', 'Examplehub', '987123', MASTER, recovery].filter((x) => left.includes(x));
    check(leaks.length === 0 && left.includes('"logins"'), 'Passwords: locked, nothing readable in the database, the backups or the page', leaks.join(', '));

    await unlock(page, 'Copper-Lantern-Maple7-Drift-Oak');
    await page.getByText('That is not the master password.').waitFor();
    check((await gate(page).locator('input').inputValue()) === '', 'Passwords: a wrong master password does not open it');
    await unlock(page);
    await inside(page);
    await page.reload();
    await lockWord(page).waitFor();
    check(true, 'Passwords: a reload locks it');
    await unlock(page);
    await inside(page);

    // Editing, earlier passwords, deleting, and undo.
    await page.locator('li button', { hasText: 'Examplehub' }).click();
    await page.waitForFunction((s) => [...document.querySelectorAll('[role=dialog] input')].some((x) => x.value === s), SECRET);
    await form.getByLabel('Password', { exact: true }).fill('Changed-Later9');
    await page.mouse.click(5, 400);
    check((await form.count()) === 1, 'Passwords: a click beside the form keeps what was typed');
    await form.getByRole('button', { name: 'Save' }).click();
    await form.waitFor({ state: 'detached' });
    await page.locator('li button', { hasText: 'Examplehub' }).click();
    await form.getByText('Earlier passwords (1)').click();
    check((await form.getByLabel('Earlier password', { exact: true }).inputValue()) === SECRET, 'Passwords: the earlier password is kept');
    await form.getByRole('button', { name: 'Delete' }).click();
    await page.locator('[data-confirm-delete]').getByRole('button', { name: 'Delete' }).click();
    await page.waitForTimeout(400);
    check((await rows(page, 'logins')).length === 1, 'Passwords: delete, after a warning');
    await undo(page);
    check((await page.locator('[aria-label=Logins] li').count()) === 2, 'Passwords: Ctrl+Z brings it back');

    // Import, weak and reused.
    const csv = 'name,url,username,password,note\nA,https://a.com,me,Password123!,\nB,https://b.com,me,Password123!,\n';
    await page.setInputFiles('[aria-label="Passwords CSV file"]', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByRole('tab', { name: 'Reused 2' }).click();
    await page.waitForTimeout(200);
    check((await page.locator('[aria-label=Logins] li').count()) === 2, 'Passwords: a CSV comes in, and reused passwords are pointed out');

    // Nothing on the page can send data to another site.
    const problems = page.problems.length;
    const sent = await page.evaluate(() => fetch('https://example.com/?x=1').then(() => true, () => false));
    await page.waitForTimeout(100);
    check(!sent && page.problems.slice(problems).some((x) => /Content Security Policy/.test(x)), 'Passwords: the page may not contact other sites');
    page.problems.splice(problems);
    page.outside.splice(0);

    // Forgotten master password.
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await page.getByText('Forgot it?').click();
    await gate(page).locator('input').nth(0).fill(recovery.toLowerCase());
    for (const i of [1, 2]) await gate(page).locator('input').nth(i).fill(`${MASTER}-New`);
    await page.getByRole('button', { name: 'Set password and open' }).click();
    await inside(page);
    check((await page.locator('[aria-label=Logins] li').count()) === 4, 'Passwords: the recovery key opens it and sets a new master password');

    // Switched off in Settings: locked, out of the menu, kept.
    await go(page, 'settings');
    await page.locator('[aria-label="Show Passwords"]').click();
    await go(page, 'passwords');
    await page.getByRole('button', { name: 'Switch on Passwords' }).click();
    await lockWord(page).waitFor();
    check((await rows(page, 'logins')).length === 4, 'Passwords: switching it off locks it and keeps the logins');
    await finish(page, 'Passwords');

    // Left alone, with the clock moved on.
    const idle = await open();
    await idle.clock.install();
    await go(idle, 'passwords').catch(() => {});
    await idle.clock.resume();
    await gate(idle).waitFor();
    for (const i of [0, 1]) await gate(idle).locator('input').nth(i).fill(MASTER);
    await idle.getByRole('button', { name: 'Create vault' }).click();
    await idle.locator('[data-recovery] [role=checkbox]').click();
    await idle.getByRole('button', { name: 'Continue' }).click();
    await inside(idle);
    await idle.clock.runFor(4 * 60_000);
    check((await gate(idle).count()) === 0, 'Passwords: still open after four minutes');
    await idle.clock.runFor(70_000);
    await idle.getByText('It locked itself because you were away.').waitFor();
    check(true, 'Passwords: locks itself after five minutes');
    // Shown inside another page, it stays shut.
    await idle.evaluate((src) => { const f = document.createElement('iframe'); f.src = src; f.name = 'inner'; document.body.append(f); }, `${BASE}#/passwords`);
    await idle.clock.runFor(3000);
    await idle.frameLocator('iframe').getByText('Passwords cannot open here').waitFor();
    check(true, 'Passwords: refuses to open inside another page');
    await finish(idle, 'Passwords, idle');

    // The Mac and Windows apps: the copy goes through the app, under its security rules. And a phone.
    const app = await open({ desktop: true, width: 390 });
    await go(app, 'passwords');
    for (const i of [0, 1]) await gate(app).locator('input').nth(i).fill(MASTER);
    await app.getByRole('button', { name: 'Create vault' }).click();
    await app.locator('[data-recovery] [role=checkbox]').click();
    await app.getByRole('button', { name: 'Continue' }).click();
    await app.getByRole('button', { name: 'Generator' }).click();
    await app.waitForFunction(() => document.querySelector('[data-generated]')?.textContent);
    for (const kind of ['Random', 'PIN', 'Memorable']) { await app.getByRole('tab', { name: kind }).click(); await app.waitForTimeout(150); }
    const text = await app.locator('[data-generated]').innerText();
    await app.getByLabel('Copy generated password').click();
    const asked = (await app.evaluate(() => window.asked)).filter((x) => x.cmd === 'copy_secret');
    check(asked.length === 1 && asked[0].args.text === text && asked[0].args.seconds === 30, 'Passwords, desktop app: a copy goes through the app, for 30 seconds');
    check((await sideways(app)) <= 1, 'Passwords: fits a phone');
    await finish(app, 'Passwords, desktop app');
  },

  async hints() {
    const data = { goals: [goal('Learn')], projects: [project('Site')], tasks: [task('Draft')], notes: [note('Plan', { content: 'Some text' })] };
    const badges = (page) => page.locator('[data-key-badge]').evaluateAll((els) => els.map((e) => e.dataset.keyBadge));
    const shown = (page) => page.locator('[data-key-hints]').count();
    const outside = (page) => page.locator('[data-key-badge]').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).map((e) => e.dataset.keyBadge));
    const touching = (page) => page.locator('[data-key-badge]').evaluateAll((els) => {
      const at = els.map((e) => [e.dataset.keyBadge, e.getBoundingClientRect()]);
      return at.flatMap(([a, r], i) => at.slice(i + 1).filter(([, q]) => r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom).map(([b]) => `${a} on ${b}`));
    });

    const page = await open({ data, settings: { layout: 'classic' } });
    await page.keyboard.press('Control');
    await page.waitForTimeout(100);
    const all = await badges(page);
    check(['G D', 'G T', 'G N', 'N', 'Ctrl K', 'Alt M', '⇧D'].every((k) => all.includes(k)), 'Hints: a tap on Ctrl shows the keys', all.join(', '));
    await page.keyboard.press('g');
    await page.waitForTimeout(1600);
    const pages = await badges(page);
    check(pages.length > 5 && pages.every((k) => k.startsWith('G ')), 'Hints: G leaves only the pages, and waits', pages.join(', '));
    await page.keyboard.press('t');
    await page.waitForTimeout(300);
    check(page.url().endsWith('#/tasks') && !(await shown(page)), 'Hints: the letter opens its page and the hints go', page.url());

    await page.keyboard.down('Control');
    await page.waitForTimeout(100);
    check(!(await shown(page)), 'Hints: not at once, so Ctrl+C does not flash them');
    await page.waitForTimeout(350);
    check((await shown(page)) === 1, 'Hints: holding Ctrl shows them');
    await page.keyboard.press('k');
    await page.waitForTimeout(200);
    check(!(await shown(page)) && (await page.getByRole('dialog').count()) === 1, 'Hints: Ctrl+K still opens search and puts them away');
    await page.keyboard.up('Control');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    await page.keyboard.press('Control');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    check(!(await shown(page)), 'Hints: Escape puts them away');
    await page.keyboard.press('Control');
    await page.locator('main').click({ position: { x: 4, y: 4 } });
    check(!(await shown(page)), 'Hints: a click puts them away');

    await go(page, 'notes/Plan');
    await page.locator('.note-page').click();
    await page.keyboard.press('Control');
    await page.waitForTimeout(100);
    const writing = await badges(page);
    check(['Ctrl B', 'Ctrl I', 'Ctrl U', 'Ctrl K', 'G T', 'N'].every((k) => writing.includes(k)), 'Hints: while writing, the toolbar and the pages show their keys', writing.join(', '));
    await page.keyboard.press('1');
    await page.waitForTimeout(100);
    check(!(await shown(page)) && (await page.locator('.note-page').innerText()).includes('1'), 'Hints: a key that is on no badge is typed as always');
    // The letters on a control, whatever they are this time.
    const press = async (p, selector) => {
      await p.keyboard.press('Control');
      await p.waitForTimeout(120);
      const code = await p.evaluate((sel) => {
        const r = [...document.querySelectorAll(sel)].find((e) => e.checkVisibility()).getBoundingClientRect();
        const near = [...document.querySelectorAll('[data-key-badge]:not([data-key-own])')].map((b) => { const q = b.getBoundingClientRect(); return [b.dataset.keyBadge, Math.hypot(Math.max(r.left - q.right, q.left - r.right, 0), Math.max(r.top - q.bottom, q.top - r.bottom, 0)) + Math.abs(r.left + r.width / 2 - q.left - q.width / 2) / 1000]; });
        return near.sort((a, b) => a[1] - b[1])[0]?.[0];
      }, selector);
      for (const k of (code ?? '').toLowerCase()) await p.keyboard.press(k);
      await p.waitForTimeout(350);
      return code;
    };
    const before = await page.locator('.note-page').innerText();
    await press(page, '[role=toolbar] [aria-label="Bulleted list"]');
    check((await page.locator('.note-page ul').count()) === 1 && (await page.evaluate(() => !!document.activeElement.closest('.note-page'))), 'Hints: a toolbar button without a shortcut works by its letters, and the cursor stays');
    check((await page.locator('.note-page').innerText()).trim() === before.trim(), 'Hints: its letters are not typed into the note');
    await page.keyboard.press('Control');
    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await page.waitForTimeout(400);
    check(page.url().endsWith('#/tasks'), 'Hints: G T leaves a note for Tasks', page.url());

    await page.keyboard.press('Control');
    await page.keyboard.press('n');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'More details' }).click();
    await page.waitForTimeout(300);
    const form = page.getByRole('dialog');
    await press(page, '[role=dialog] [aria-label="Add a description"], [role=dialog] textarea:nth-of-type(1)');
    check(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]') && /TEXTAREA|INPUT/.test(document.activeElement.tagName)), 'Hints: letters put the cursor in a field of a dialog');
    const cancel = await press(page, '[role=dialog] [aria-label="Close"], [role=dialog] button:has(> .sr-only)');
    check((await form.count()) === 0, 'Hints: letters close a dialog', cancel);

    await press(page, 'main button[aria-haspopup=menu]');
    check((await page.getByRole('menu').count()) === 1, 'Hints: letters open a menu');
    await press(page, '[role=menu] [role^=menuitem]');
    check((await page.locator('[role=menu] [aria-checked=true]').count()) === 1, 'Hints: letters tick an option in the menu');
    await page.keyboard.press('Escape');

    await go(page, 'planner');
    await press(page, '[data-planner-node]');
    check((await page.locator('[data-planner-node].ring-primary').count()) === 1, 'Hints: letters choose a card in the Planner');
    await go(page, 'flowcharts');
    await page.locator('main').getByRole('button', { name: /^New/ }).first().click();
    await page.waitForTimeout(600);
    const canvas = await page.locator('.fs-canvas').boundingBox();
    await page.mouse.dblclick(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.waitForTimeout(200);
    await page.keyboard.type('First');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height - 90);
    await page.waitForTimeout(200);
    const handles = () => page.locator('[data-hit=resize]').count();
    const none = await handles();
    const step = await press(page, '[data-hit=node]');
    check(none === 0 && (await handles()) > 0, 'Hints: letters choose a step in a flowchart', `${step} ${none} ${await handles()}`);
    await finish(page, 'Hints');

    // Every control that can be clicked has keys, on every page; no code is the start of another.
    const all2 = await open({ data: { ...data, tasks: [task('Draft', { dueDate: iso(), projectId: 'Site' }), task('Two', { goalId: 'Learn', scheduledAt: '10:00', dueDate: iso() })] }, settings: { layout: 'classic', teamMode: true, wellness: true, finances: true, advanced: true } });
    for (const route of ['dashboard', 'today', 'routines', 'planner', 'briefing', 'shutdown', 'focus', 'projects', 'projects/Site', 'tasks', 'tasks?layout=board', 'calendar', 'timeline', 'goals', 'flowcharts', 'notes/Plan', 'review', 'review?tab=trends', 'settings', 'help', 'team', 'wellness', 'finances', 'passwords']) {
      await go(all2, route);
      await all2.waitForTimeout(250);
      await all2.keyboard.press('Control');
      await all2.waitForTimeout(80);
      const seen = await all2.evaluate(() => {
        const overlay = document.querySelector('[data-key-hints]');
        const free = [...document.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex="0"],.cursor-pointer')].filter((e) => {
          const r = e.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.width > 4 && r.height > 4 && top && e.contains(top) && !e.disabled && getComputedStyle(e).cursor !== 'default' && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        });
        const at = [...(overlay?.querySelectorAll('[data-key-badge]') ?? [])].map((b) => ({ code: b.dataset.keyBadge, r: b.getBoundingClientRect() }));
        const far = free.filter((e) => { const r = e.getBoundingClientRect(); return !at.some(({ r: q }) => q.left < r.right + 40 && q.right > r.left - 40 && q.top < r.bottom + 40 && q.bottom > r.top - 40); });
        return { free: free.length, codes: at.map((a) => a.code), far: far.map((e) => e.outerHTML.slice(0, 120)) };
      });
      const codes = seen.codes.map((c) => c.replace(' ', '').toLowerCase());
      const clash = codes.filter((c, i) => codes.some((d, j) => i !== j && d !== c && !/^(ctrl|alt|⇧|⌘|⌥)/.test(d) && !/^(ctrl|alt|⇧|⌘|⌥)/.test(c) && d.startsWith(c)));
      check(seen.codes.length > 0 && seen.codes.length >= seen.free * 0.95 && !seen.far.length && !clash.length, `Hints ${route}: ${seen.free} controls in sight, ${seen.codes.length} with keys`, `${seen.far.join(' ')} ${clash.join()}`);
      const bad = [...(await outside(all2)), ...(await touching(all2))];
      check(!bad.length, `Hints ${route}: no badge off screen or on another`, bad.join(', '));
      if (process.env.SHOTS) await all2.screenshot({ path: `${process.env.SHOTS}/page-${route.replace(/\W/g, '-')}.png` });
      await all2.keyboard.press('Escape');
    }
    await finish(all2, 'Hints on every page');

    const off = await open({ data, settings: { shortcutHints: false } });
    await off.keyboard.press('Control');
    await off.waitForTimeout(400);
    check(!(await shown(off)), 'Hints: can be switched off');
    await finish(off, 'Hints off');

    for (const look of [{ layout: 'classic' }, { layout: 'classic', sidebarCollapsed: true }, { layout: 'bento' }, { layout: 'orbits' }, { layout: 'dock' }, { layout: 'classic', minimal: true }]) {
      const { minimal, ...settings } = look;
      const p = await open({ data, settings: { ...settings, teamMode: true, wellness: true, blackLines: true }, ls: minimal ? { 'eo-minimal': '1' } : {} });
      const name = `${look.layout}${look.sidebarCollapsed ? ' folded' : ''}${minimal ? ' Minimal' : ''}`;
      await p.keyboard.press('Control');
      await p.waitForTimeout(100);
      const covered = await p.evaluate(() => {
        const s = document.querySelector('[data-key-strip]').getBoundingClientRect();
        return [...document.querySelectorAll('[data-key-badge]')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom; }).map((e) => `strip over ${e.dataset.keyBadge}`);
      });
      const bad = [...(await outside(p)), ...(await touching(p)), ...covered];
      check((await badges(p)).length > 8 && !bad.length, `Hints ${name}: every badge in view, none on another`, bad.join(', '));
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name.replace(/ /g, '-')}.png` });
      await finish(p, `Hints ${name}`);
    }
  },

  /** First launch, then a goal with a task straight in it, made by hand and looked up in every view. */
  async goals() {
    const page = await open({ seedSettings: false, ls: {} });
    const quote = page.getByRole('dialog').filter({ hasText: 'Welcome back to Sundial' });
    await quote.waitFor();
    check(true, 'Welcome quote: opens by itself on a fresh start');
    const first = await quote.innerText();
    await quote.getByRole('button', { name: 'Another' }).click();
    await page.waitForTimeout(250);
    check((await quote.innerText()) !== first, 'Welcome quote: Another shows another');
    await quote.getByRole('button', { name: 'Save to Notes' }).click();
    await page.waitForTimeout(250);
    check((await rows(page, 'notes')).some((n) => n.tags.includes('wisdom')), 'Welcome quote: saved to Notes');
    await quote.getByRole('button', { name: "Let's go!!!" }).click();
    await quote.waitFor({ state: 'detached' });
    await page.reload();
    await page.waitForSelector('main');
    await page.waitForTimeout(1000);
    check((await quote.count()) === 0, 'Welcome quote: does not come back on reload');

    await go(page, 'goals');
    await page.getByRole('button', { name: /^New goal/ }).first().click();
    const form = page.getByRole('dialog');
    await form.locator('input, textarea').first().fill('Read twelve books');
    await form.getByRole('button', { name: 'Create goal' }).click();
    await page.waitForTimeout(400);
    const made = (await rows(page, 'goals')).find((g) => g.title === 'Read twelve books');
    check(!!made, 'Goal: created from its form');
    const bar = page.getByPlaceholder(/^Add to Read twelve books/);
    if (!(await bar.count())) await page.getByRole('button', { name: /task/i }).filter({ hasText: /task/i }).last().click();
    await bar.fill('Amusing Ourselves to Death tomorrow');
    await bar.press('Enter');
    await page.waitForTimeout(400);
    const direct = (await rows(page, 'tasks')).find((t) => t.title === 'Amusing Ourselves to Death');
    check(direct?.goalId === made?.id && !direct?.projectId, 'Goal: a task added in the goal belongs to it, with no project', JSON.stringify(direct));
    if (direct) {
      const seen = async (route, where, scope = 'main', find) => { await go(page, route); await find?.(); await page.waitForTimeout(250); check((await page.locator(scope).getByText('Amusing Ourselves', { exact: false }).count()) > 0 || (await page.locator(`${scope} input[value^="Amusing"]`).count()) > 0, `Goal task shows on ${where}`); check((await sideways(page)) <= 1, `${where}: no sideways overflow`, String(await sideways(page))); };
      // The first start comes with sample data, and both views draw only what is on the screen.
      await seen('timeline', 'Timeline', 'main', () => page.getByPlaceholder('Filter by any name…').fill('Amusing'));
      check((await page.locator(`[data-gantt-id="${direct.id}"]`).count()) > 0, 'Timeline: the goal task has its own bar');
      await seen('calendar', 'Calendar');
      await seen(`tasks?goal=${made.id}`, 'Tasks');
      await seen('tasks?layout=board', 'Board');
      await seen('tasks?layout=flow', 'Flow');
      await seen('planner', 'Planner', 'main', () => page.locator('[aria-label="Filter by goal"]').selectOption(made.id));
      await seen('goals', 'Goals');
      await go(page, 'notes');
      await page.getByText('Mind map').first().click();
      await page.waitForTimeout(500);
      check((await page.locator('[data-map-node]').filter({ hasText: 'Amusing' }).count()) === 1, 'Goal task shows on Mind map');
      await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('orbit:settings')); localStorage.setItem('orbit:settings', JSON.stringify({ ...s, layout: 'orbits' })); });
      await page.reload();
      await page.waitForSelector('main');
      await seen('dashboard', 'Orbit dial', 'main svg[role=group]');
    }
    await finish(page, 'Goals');
  },

  async timeline() {
    const data = {
      goals: [goal('g', { title: 'Goal A', projectIds: ['p'] }), goal('empty', { title: 'Empty goal' }), goal('on', { title: 'Ongoing goal', ongoing: true, targetDate: null })],
      projects: [project('p', { name: 'Project A' })],
      tasks: [task('bar', { title: 'Bar task', goalId: 'g', startDate: iso(1), dueDate: iso(5) }), task('undated', { title: 'Undated task', goalId: 'g' }), task('inp', { title: 'Project task', projectId: 'p', dueDate: iso(3) })],
    };
    const page = await open({ data });
    await go(page, 'timeline');
    for (const name of ['Goal A', 'Empty goal', 'Ongoing goal', 'Bar task', 'Undated task', 'Project task']) check((await page.locator('main').getByText(name, { exact: true }).count()) > 0, `Timeline: ${name} has a row`);
    for (const zoom of ['Day', 'Week', 'Month', 'Quarter', 'Year']) {
      const b = page.getByRole('button', { name: zoom, exact: true }).or(page.getByRole('radio', { name: zoom, exact: true })).or(page.getByRole('tab', { name: zoom, exact: true })).first();
      if (!(await b.count())) continue;
      await b.click();
      await page.waitForTimeout(250);
      check((await page.locator('[data-gantt-id="bar"]').count()) > 0 && (await sideways(page)) <= 1, `Timeline: ${zoom} zoom keeps its bars and fits`);
      if (zoom === 'Week') {
        const b0 = await middle(page.locator('[data-gantt-id="bar"]').first());
        await drag(page, { x: b0.cx, y: b0.cy }, { x: b0.cx + b0.width, y: b0.cy });
        const t = await row(page, 'tasks', 'bar');
        check(t.startDate > iso(1) && t.dueDate > iso(5), 'Timeline: dragging a bar moves both dates', `${t.startDate} ${t.dueDate}`);
        await undo(page);
        check((await row(page, 'tasks', 'bar')).startDate === iso(1), 'Timeline: Ctrl+Z puts the dates back');
      }
    }
    await finish(page, 'Timeline');
  },

  async calendar() {
    const page = await open({ data: { tasks: [task('a', { title: 'Month task', dueDate: iso() }), task('tray', { title: 'Tray task' }), task('slot', { title: 'Slot task', dueDate: iso(), scheduledAt: `${iso()}T09:00`, scheduledMinutes: 60 })] }, settings: { activeRoutine: ROUTINE, layout: 'dock' } });
    await go(page, 'calendar');
    // A day in the same month, so it is on the page whatever today is.
    const target = new Date().getDate() > 15 ? iso(-2) : iso(2);
    const cell = await middle(page.locator(`.fc-daygrid-day[data-date="${target}"]`));
    const event = await middle(page.locator('.fc-daygrid-event').filter({ hasText: 'Month task' }).first());
    await drag(page, { x: event.cx, y: event.cy }, { x: cell.cx, y: cell.cy });
    check((await row(page, 'tasks', 'a')).dueDate === target, 'Calendar: dragging a task to another day moves it');
    const tray = await middle(page.locator('[data-fc-task="tray"]'));
    await drag(page, { x: tray.cx, y: tray.cy }, { x: cell.cx, y: cell.cy });
    check((await row(page, 'tasks', 'tray')).dueDate === target, 'Calendar: a task dropped from the tray gets that day');
    for (const view of ['Week', 'Day', 'Agenda']) {
      await page.locator('.fc-toolbar button').filter({ hasText: new RegExp(`^${view}$`, 'i') }).click();
      await page.waitForTimeout(400);
      check((await page.locator('main').getByText('Slot task').count()) > 0 && (await sideways(page)) <= 1, `Calendar: ${view} shows the task and fits`);
      if (view === 'Week') {
        check((await page.locator('.orbit-routine').count()) > 5, 'Calendar: the routine is drawn behind the week');
        const e = page.locator('.fc-timegrid-event').filter({ hasText: 'Slot task' }).first();
        const lane = await page.locator('.fc-timegrid-slot-lane').first().boundingBox();
        // Clear of the dock, which floats over the bottom of the page.
        await e.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(250);
        const at = await middle(e);
        await drag(page, { x: at.cx, y: at.y + 8 }, { x: at.cx, y: at.y + 8 + lane.height * 2 });
        check((await row(page, 'tasks', 'slot')).scheduledAt === `${iso()}T10:00`, 'Calendar: a task drags over the routine to another hour', (await row(page, 'tasks', 'slot')).scheduledAt);
      }
    }
    await finish(page, 'Calendar');
  },

  async today() {
    const page = await open({ data: { goals: [goal('g')], tasks: [task('slot', { title: 'Slot task', goalId: 'g', scheduledAt: `${iso()}T09:00`, scheduledMinutes: 60, dueDate: iso() }), task('early', { title: 'Early bird', scheduledAt: `${iso()}T04:30`, scheduledMinutes: 45, dueDate: iso() }), task('tray', { title: 'Tray task', dueDate: iso() })] } });
    await go(page, 'routines');
    await page.getByRole('button', { name: 'Use this routine' }).first().click();
    await page.waitForTimeout(300);
    await go(page, 'today');
    check((await page.locator('[aria-label^="Add task in "]').count()) > 0, 'Today: the chosen routine is on the day');
    check((await page.getByRole('button', { name: /^Early bird, 4:30/ }).count()) === 1, 'Today: a 4:30 task is at 4:30');
    const card = page.locator('[aria-label^="Slot task,"]').first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    let at = await middle(card);
    const hour = at.height;
    await drag(page, { x: at.x + 60, y: at.y + 6 }, { x: at.x + 60, y: at.y + 6 + hour });
    check((await row(page, 'tasks', 'slot')).scheduledAt === `${iso()}T10:00`, 'Today: a task drags over the routine', (await row(page, 'tasks', 'slot')).scheduledAt);
    at = await middle(card);
    await drag(page, { x: at.cx, y: at.y + at.height - 3 }, { x: at.cx, y: at.y + at.height - 3 + hour / 2 });
    check((await row(page, 'tasks', 'slot')).scheduledMinutes === 90, 'Today: its lower edge changes the length');
    const tray = await middle(page.locator('[data-tray] [draggable=true]').filter({ hasText: 'Tray task' }).first());
    const grid = await page.locator('[aria-label="Day schedule"]').boundingBox();
    await drag(page, { x: tray.x + 20, y: tray.y + 12 }, { x: grid.x + 300, y: grid.y + 320 });
    check((await row(page, 'tasks', 'tray')).scheduledAt?.startsWith(iso()), 'Today: a task drops from the list onto the day');
    const plus = page.locator('[aria-label^="Add task in "]').nth(1);
    await plus.scrollIntoViewIfNeeded();
    await plus.click();
    await page.waitForTimeout(250);
    await page.keyboard.type('Inside the block');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    check(!!(await rows(page, 'tasks')).find((t) => t.title === 'Inside the block')?.scheduledAt, 'Today: + in a routine block plans the task there');
    await page.keyboard.press('Escape');
    const tick = page.locator('[aria-label^="Check "]').last();
    await tick.scrollIntoViewIfNeeded();
    await tick.click();
    check((await page.locator('[aria-label^="Uncheck "]').count()) === 1, 'Today: a routine block ticks off');
    check((await sideways(page)) <= 1, 'Today: no sideways overflow');

    // A focus session whose time is up, as after the laptop was closed.
    await page.evaluate(() => localStorage.setItem('orbit:pomodoro', JSON.stringify({ phase: 'work', running: true, endsAt: Date.now() + 800, remainingMs: 0, completedWork: 0, taskId: 'slot' })));
    await page.reload();
    await go(page, 'focus');
    await page.waitForTimeout(2500);
    const time = await rows(page, 'timeEntries');
    check(time.length === 1 && time[0].taskId === 'slot', 'Focus: a finished session logs its time once', JSON.stringify(time));
    await finish(page, 'Today and Focus');
  },

  async planner() {
    const page = await open({ data: { goals: [goal('g', { title: 'Goal A', projectIds: ['p'] })], projects: [project('p', { name: 'Project A' }), project('q', { name: 'Project B' })], tasks: [task('t', { title: 'Loose card', projectId: 'p' }), task('d', { title: 'Direct card', goalId: 'g' })] } });
    await go(page, 'planner');
    for (let i = 0; i < 3; i++) await page.locator('[aria-label="Zoom out"]').click();
    const node = (label) => page.locator(`[data-planner-node][aria-label="${label}"]`);
    check((await node('Task Direct card').count()) === 1, 'Planner: a goal task has its card');
    await node('Goal Goal A').getByText('+ Task').click();
    await page.waitForTimeout(400);
    const title = page.locator('textarea').first();
    await title.fill('Made on the canvas');
    await title.press('Home');
    for (let i = 0; i < 4; i++) await title.press('ArrowRight');
    await title.pressSequentially('XY', { delay: 250 });
    await page.waitForTimeout(700);
    check((await title.inputValue()) === 'MadeXY on the canvas', 'Planner: typing in the middle of a title keeps the cursor there', await title.inputValue());
    const made = (await rows(page, 'tasks')).find((t) => t.title === 'MadeXY on the canvas');
    check(made?.goalId === 'g', 'Planner: + Task on a goal makes a goal task');
    await page.locator('[aria-label="Progress fraction or percentage"]').fill('20/100');
    await page.locator('[aria-label="Progress fraction or percentage"]').press('Enter');
    await page.waitForTimeout(400);
    const half = await row(page, 'tasks', made.id);
    check(half.progress === 20 && half.status === 'in_progress', 'Planner: 20/100 is 20%');
    await go(page, 'goals');
    check((await page.locator('main').innerText()).includes('7%') || (await page.locator('main').innerText()).includes('10%'), 'Goals: 20/100 on a goal task moves the goal', (await page.locator('main').innerText()).match(/\d+%/g)?.join(' '));
    await go(page, 'planner');
    for (let i = 0; i < 3; i++) await page.locator('[aria-label="Zoom out"]').click();
    await page.waitForTimeout(300);
    const [from, to] = [await middle(node('Task Loose card')), await middle(node('Project Project B'))];
    await drag(page, { x: from.cx, y: from.cy }, { x: to.cx, y: to.cy });
    check((await row(page, 'tasks', 't')).projectId === 'q', 'Planner: a card dropped on a project moves there', JSON.stringify([from, to]));
    await undo(page);
    check((await row(page, 'tasks', 't')).projectId === 'p', 'Planner: Ctrl+Z moves it back');
    const box = await page.locator('.touch-none.select-none.rounded-2xl').first().boundingBox();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height - 160);
    await page.locator('[data-planner-node]').getByRole('button', { name: 'Goal', exact: true }).click();
    await page.waitForTimeout(400);
    check((await rows(page, 'goals')).length === 2, 'Planner: double-click adds a goal');
    check((await sideways(page)) <= 1, 'Planner: no sideways overflow');
    await finish(page, 'Planner');
  },

  async notes() {
    const bad = '<script>window.XSS=1</script>\n\n<img src=x onerror="window.XSS=2">\n\n[click](javascript:window.XSS=3)\n\n<span style="position:fixed">styled</span>\n\n![r](https://evil.example/x.png)\n\n<svg onload="window.XSS=4"></svg>\n\n<iframe srcdoc="<script>parent.XSS=5</script>"></iframe>';
    const page = await open({ data: { goals: [goal('g', { title: 'Read Books' })], notes: [note('xss', { title: 'XSS', content: bad }), note('big', { title: 'Big', content: Array.from({ length: 120 }, (_, i) => `Line ${i} words here`).join('\n\n') }), note('empty', { title: 'Empty' }), note('wide', { title: 'Wide', content: Array.from({ length: 4 }, () => 'Plain words that run on until they reach the edge of the page and wrap. '.repeat(5).trim()).join('\n\n') }), note('list', { title: 'List', type: 'goal', goalId: 'g', goalIds: ['g'], content: '- [ ] Buy milk\n- [x] old\n- [ ] Call Bob\n' })] } });
    const editor = page.locator('.note-page');
    const pressed = (name) => page.locator(`[role=toolbar] [aria-label="${name}"]`).first();
    await go(page, 'notes/xss');
    const run = await page.evaluate(() => ({ ran: window.XSS, live: document.querySelectorAll('.note-page script,.note-page iframe,.note-page [onerror],.note-page [onload],.note-page a[href^=javascript]').length, styled: document.querySelectorAll('.note-page [style*=fixed]').length }));
    check(run.ran === undefined && run.live === 0 && run.styled === 0, 'Notes: nothing pasted in a note can run or restyle the page', JSON.stringify(run));

    await go(page, 'notes/big');
    await page.getByText('Line 60 words').dblclick();
    const top = () => page.evaluate(() => document.querySelector('.note-scroll').scrollTop);
    const start = await top();
    const word = await page.evaluate(() => getSelection().toString());
    const jumps = [];
    for (const name of ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Bulleted list', 'Bulleted list', 'Numbered list', 'Numbered list', 'Checklist', 'Checklist', 'Quote', 'Quote', 'Code', 'Code', 'Code block', 'Code block', 'Clear formatting', 'Undo', 'Redo']) {
      await pressed(name).click();
      const selected = await page.evaluate(() => getSelection().toString());
      if (Math.abs((await top()) - start) > 2 || selected !== word) jumps.push(`${name} (${selected})`);
    }
    check(jumps.length === 0, 'Notes: every toolbar button keeps the place and the selection', jumps.join(', '));

    await go(page, 'notes/empty');
    await editor.click();
    await pressed('Insert table').click();
    await page.keyboard.type('AA');
    await page.keyboard.press('Tab');
    await page.keyboard.type('BB');
    const cells = await editor.locator('th, td').allInnerTexts();
    check(cells[0].trim() === 'AA' && cells[1].trim() === 'BB', 'Notes: the cursor starts in the first table cell and Tab moves on', cells.join('|'));
    await page.waitForTimeout(700);
    await page.keyboard.type('CC');
    await page.keyboard.press('Control+z');
    check(!(await editor.innerText()).includes('CC') && (await editor.innerText()).includes('AA'), 'Notes: undo takes back the last typing only');
    await page.keyboard.press('Control+y');
    check((await editor.innerText()).includes('CC'), 'Notes: redo puts it back');
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 20;
      c.getContext('2d').fillRect(0, 0, 20, 20);
      const blob = await new Promise((r) => c.toBlob(r));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'pic.png', { type: 'image/png' }));
      document.querySelector('.note-page').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(900);
    check((await row(page, 'notes', 'empty')).content.includes('orbit-blob://'), 'Notes: a pasted picture is stored in the app');
    await editor.locator('img').first().dblclick();
    check((await page.locator('[aria-label="Image preview"]').count()) === 1, 'Notes: a double-click opens the picture');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check((await page.locator('[aria-label="Image preview"]').count()) === 0, 'Notes: Escape closes it');

    // Copying a picture puts the picture on the clipboard and nothing else, by key and by right-click.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const clipboard = async () => {
      for (let i = 0; i < 20; i++) {
        const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((x) => [...x.types]));
        if (types.join() === 'image/png') return 'image/png';
        await page.waitForTimeout(100);
      }
      return 'not a picture';
    };
    const clear = () => page.evaluate(() => navigator.clipboard.writeText('before'));
    const picture = editor.locator('img[data-ref]').first();
    const blobs = (await rows(page, 'blobs')).length;
    await clear();
    await picture.click();
    await page.keyboard.press('Control+c');
    check((await clipboard()) === 'image/png', 'Notes: Ctrl+C on a picture copies only the picture');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(900);
    check((await editor.locator('img[data-ref]').count()) === 2 && (await rows(page, 'blobs')).length === blobs, 'Notes: pasting it back uses the stored picture');
    await page.keyboard.press('Control+z');
    await clear();
    await picture.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Copy picture' }).click();
    check((await clipboard()) === 'image/png', 'Notes: right-click, Copy picture copies only the picture');
    for (const [name, ext] of [[/^Word document/, 'docx'], [/^Plain text/, 'txt']]) {
      await page.getByRole('button', { name: 'Export note' }).click();
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name }).click()]);
      const bytes = await readFile(await file.path());
      check(file.suggestedFilename() === `empty-${iso()}.${ext}` && (ext === 'txt' ? /AA/.test(String(bytes)) : bytes.includes('word/media/image1.png')), `Notes: exports as .${ext}`, file.suggestedFilename());
    }

    // Line numbers: one for each line as it shows, whatever the width.
    const numbers = () => page.locator('.note-lines').innerText().then((t) => t.trim().split(/\s+/).map(Number));
    const onPage = () => editor.evaluate((el) => [...el.querySelectorAll('p')].reduce((n, p) => {
      const r = document.createRange();
      r.selectNodeContents(p);
      return n + Math.max(1, new Set([...r.getClientRects()].filter((x) => x.width).map((x) => Math.round(x.bottom))).size);
    }, 0));
    await go(page, 'notes/wide');
    const narrow = await numbers();
    check(narrow.every((n, i) => n === i + 1) && narrow.length === (await onPage()) && narrow.length > 5, 'Notes: every line on the page has its number', `${narrow.length} ${await onPage()}`);
    await editor.locator('p').last().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Added line');
    await page.waitForTimeout(150);
    check((await numbers()).length === narrow.length + 1, 'Notes: a new line gets the next number');
    const before = await editor.boundingBox();
    await page.locator('[aria-label="Full screen note"]').click();
    await page.waitForTimeout(250);
    const full = await page.locator('[data-note-fullscreen]').boundingBox();
    check(full.x === 0 && full.y === 0 && full.width === 1360 && full.height === 860, 'Notes: full screen fills the window', JSON.stringify(full));
    check((await editor.boundingBox()).width > before.width + 200 && (await numbers()).length === (await onPage()) && (await numbers()).length < narrow.length + 1, 'Notes: the text uses the extra width and the numbers follow');
    await page.keyboard.press('Control+z');
    check(!(await editor.innerText()).includes('Added line'), 'Notes: undo still works after going full screen');
    await page.locator('[aria-label="Text color"]').click();
    await page.locator('[aria-label="Text color Red"]').click({ trial: true });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check((await page.locator('[data-note-fullscreen]').count()) === 1, 'Notes: Escape closes an open menu before full screen');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check((await page.locator('[data-note-fullscreen]').count()) === 0, 'Notes: Escape leaves full screen');
    await page.locator('[aria-label="Full screen note"]').click();
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Alt+f');
    await page.waitForTimeout(200);
    check((await page.locator('[data-note-fullscreen], [data-immersive]').count()) === 0, 'Notes: Alt+F leaves full screen too');
    await page.evaluate(() => document.documentElement.setAttribute('data-minimalistic-mode', 'true'));
    check(await editor.evaluate((el) => { const p = el.querySelector('p'); return p.getBoundingClientRect().right > el.getBoundingClientRect().right - 20; }), 'Notes: text runs to the right edge in Minimalistic Mode');
    await page.evaluate(() => document.documentElement.removeAttribute('data-minimalistic-mode'));
    await page.getByRole('button', { name: 'Line numbers', exact: true }).click();
    await page.reload();
    await page.waitForSelector('.note-page');
    check((await page.locator('.note-lines').count()) === 0, 'Notes: line numbers stay off once switched off');
    await page.getByRole('button', { name: 'Line numbers', exact: true }).click();
    check((await numbers()).length > 5, 'Notes: and come back');

    await go(page, 'settings');
    const line = async () => (await page.waitForTimeout(400), page.locator('.border-input').first().evaluate((el) => getComputedStyle(el).borderTopColor));
    const pale = await line();
    await page.getByRole('switch', { name: 'Black lines and boxes' }).click();
    check((await line()) === 'rgb(0, 0, 0)' && pale !== 'rgb(0, 0, 0)', 'Settings: black lines and boxes', await line());
    await page.getByRole('switch', { name: 'Black lines and boxes' }).click();
    check((await line()) === pale, 'Settings: and back to grey');

    await go(page, 'notes/list');
    await page.getByText('Promote tasks').click();
    await page.waitForTimeout(500);
    const promoted = async () => (await rows(page, 'tasks')).filter((t) => /milk|Bob/.test(t.title));
    check((await promoted()).length === 2 && (await promoted()).every((t) => t.goalId === 'g'), 'Notes: open checkboxes become tasks in the linked goal');
    await undo(page);
    check((await promoted()).length === 0 && !(await row(page, 'notes', 'list')).taskIds?.length, 'Notes: one Ctrl+Z takes the tasks and links back');
    await page.locator('[aria-label="Delete note"]').click();
    await page.locator('[data-confirm-delete]').getByRole('button', { name: /Delete/ }).click();
    await page.waitForTimeout(400);
    check(!(await row(page, 'notes', 'list')), 'Notes: delete removes the note');
    await undo(page);
    check(!!(await row(page, 'notes', 'list')), 'Notes: Ctrl+Z brings it back');
    await finish(page, 'Notes');
  },

  /** A goal's note buttons open Notes with only that goal's notes; links, files and Print work in the desktop app. */
  async links() {
    const goals = [goal('g', { title: 'Learning' }), goal('h', { title: 'Other' }), goal('none', { title: 'No notes' })];
    const about = (id, g, o = {}) => note(id, { type: 'goal', goalId: g, goalIds: [g], ...o });
    const mine = ['n0', 'n1', 'n2', 'n3', 'n4'];
    const data = { goals, notes: [...mine.map((id) => about(id, 'g')), note('mention', { content: 'See [[Goal: Learning]]' }), about('elsewhere', 'h'), note('loose')] };
    const page = await open({ data, ls: { 'orbit:ui:notes-list-collapsed': true } });
    const listed = () => page.locator('main [data-drag-kind="note"]').evaluateAll((l) => l.map((e) => e.querySelector('span[title]').textContent).sort().join());
    const card = page.locator('#goal-g');
    const all = [...mine, 'mention'].sort().join();
    const from = async (what, button) => {
      await go(page, 'goals');
      await button.click();
      await page.waitForTimeout(450);
      check((await listed()) === all && (await page.locator('[data-notes-goal]').innerText()).includes('Only Learning'), `Goal: ${what} opens Notes with only its notes`, await listed());
    };
    await from('the notes count', card.getByRole('button', { name: 'All notes for Learning' }));
    await from('+2 more', card.getByRole('button', { name: '+2 more' }));
    const chip = card.locator('button[title^="n"], button[title="mention"]').first();
    await go(page, 'goals');
    const name = await chip.innerText();
    await from('a note’s own button', chip);
    check((await page.getByLabel('Note title').inputValue()) === name, 'Goal: a note’s own button opens that note');

    await page.locator('main [data-drag-kind="note"]').last().click();
    await page.waitForTimeout(300);
    check((await listed()) === all, 'Notes: picking another note keeps the goal filter', await listed());
    await page.getByRole('button', { name: /^New note/ }).first().click();
    await page.waitForTimeout(450);
    check((await rows(page, 'notes')).some((n) => !data.notes.some((d) => d.id === n.id) && n.goalIds?.includes('g')), 'Notes: a new note made there belongs to the goal');
    await page.getByRole('button', { name: 'Show all notes' }).click();
    await page.waitForTimeout(300);
    check((await listed()).includes('elsewhere') && (await page.locator('[data-notes-goal]').count()) === 0, 'Notes: the filter comes off');

    await page.getByLabel('Filter notes by type').selectOption('goal');
    await page.getByLabel('Search notes').fill('n1');
    await page.locator('main [data-drag-kind="note"]').first().click();
    await page.waitForTimeout(300);
    check((await listed()) === 'n1' && (await page.getByLabel('Search notes').inputValue()) === 'n1', 'Notes: opening a note keeps the search and the type', await listed());

    await go(page, 'goals');
    await page.getByRole('button', { name: 'All notes for No notes' }).click();
    await page.waitForTimeout(300);
    check((await page.locator('main').innerText()).includes('No notes for this goal yet.'), 'Goal: without notes, Notes says so');
    await finish(page, 'Goal notes');

    const many = Array.from({ length: 8 }, (_, i) => project(`P${i}`));
    const small = await open({ height: 700, data: { projects: many, goals: [goal('big', { projectIds: many.map((p) => p.id) })] } });
    await go(small, 'goals');
    await small.getByRole('button', { name: /^Edit goal/ }).click();
    await small.getByRole('button', { name: 'All goal settings…' }).click();
    check((await small.getByRole('dialog').filter({ hasText: 'Edit goal' }).count()) > 0, 'Goal quick edit: with many projects its last button can still be reached');
    await finish(small, 'Goal quick edit');

    const file = { id: 'f', name: 'Q4 plan.pdf', type: 'application/pdf', size: 4, url: 'data:application/pdf;base64,JVBERg==' };
    const link = { id: 'l', name: 'The course', type: 'link', size: 0, url: 'https://example.com/a?b=1&c=2' };
    const app = await open({ desktop: true, data: { tasks: [task('t', { title: 'With files', attachments: [file, link] })], notes: [note('w', { content: '[the site](https://example.com/note)' })] } });
    const asked = async (cmd) => (await app.evaluate((c) => window.asked.filter((a) => a.cmd === c).map((a) => a.args), cmd));
    await go(app, 'tasks');
    await app.getByRole('button', { name: 'Open With files' }).click();
    const form = app.getByRole('dialog');
    await form.getByRole('button', { name: /More details/ }).click();
    await form.getByText('The course').click();
    await form.getByText('Q4 plan.pdf').click();
    await app.waitForTimeout(400);
    check((await asked('open_web_link'))[0]?.url === link.url, 'Desktop app: a task’s web link opens in the browser', JSON.stringify(await asked('open_web_link')));
    check((await asked('save_attachment'))[0]?.content === 'JVBERg==', 'Desktop app: an attached file is saved', JSON.stringify(await asked('save_attachment')));
    check(app.context().pages().length === 1, 'Desktop app: no second window is asked for');
    await app.keyboard.press('Escape');
    await go(app, 'notes/w');
    await app.locator('.note-page a[href]').click({ modifiers: ['ControlOrMeta'] });
    await app.waitForTimeout(300);
    check((await asked('open_web_link')).at(-1)?.url === 'https://example.com/note' && (await asked('open_web_link')).length === 2, 'Desktop app: a link in a note opens in the browser, once');
    await go(app, 'review?tab=period');
    await app.getByRole('button', { name: /print|pdf/i }).first().click();
    await app.waitForTimeout(300);
    const allowed = JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)), '../desktop/src-tauri/capabilities/default.json'), 'utf8')).permissions;
    check((await asked('plugin:webview|print')).length === 1 && allowed.includes('core:webview:allow-print'), 'Desktop app: Print is asked for and allowed');
    await finish(app, 'Desktop app');
  },

  /** Names-only notes list, the current line, guiding text, and panels that take up the space it leaves. */
  async space() {
    const long = 'A line long enough to wrap on the page, however wide the window is. '.repeat(6).trim();
    const data = {
      goals: [goal('g', { title: 'Read Books', projectIds: ['p'] })], projects: [project('p', { name: 'Launch' })],
      tasks: Array.from({ length: 30 }, (_, i) => task(`t${i}`, { title: `Task ${i}`, projectId: 'p', startDate: iso(i - 5), dueDate: iso(i) })),
      notes: [note('n', { title: 'First note', content: `Short line\n\n${long}\n\n- [ ] one`, projectId: 'p', type: 'project' }), ...Array.from({ length: 8 }, (_, i) => note(`m${i}`, { title: `Other ${i}`, content: 'Body text' }))],
    };
    const page = await open({ data });
    await go(page, 'notes/n');
    const listed = () => page.locator('[data-note-row]').filter({ hasText: 'First note' }).innerText();
    check((await listed()).trim() === 'First note', 'Space: the notes list shows only names', await listed());
    const rowHeight = (await page.locator('[data-note-row]').first().boundingBox()).height;
    check(rowHeight <= 36, 'Space: a note takes one slim row', String(rowHeight));

    const band = () => page.evaluate(() => { const e = document.querySelector('.note-current-line'); const b = e?.getBoundingClientRect(); return !e || e.hidden ? null : { top: b.top, bottom: b.bottom, tint: e.dataset.tint }; });
    const editor = page.locator('.note-page');
    // Two drawn frames after the browser has caught up, however busy the computer is.
    const settle = async () => { await page.waitForTimeout(150); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
    check((await band()) === null, 'Space: no line is marked before the note is clicked');
    await editor.getByText('Short line').click();
    await settle();
    const first = await band();
    const p1 = await middle(editor.getByText('Short line'));
    check(first?.tint === 'grey' && first.top < p1.cy && first.bottom > p1.cy, 'Space: the line with the cursor is marked in light grey', JSON.stringify(first));
    const wrapped = await editor.locator('p').nth(1).boundingBox();
    // To the right of the first of several wrapped lines: the cursor shows at the end of that line.
    await page.mouse.click(wrapped.x + wrapped.width - 1, wrapped.y + 8);
    await settle();
    const one = await band();
    check(one.top < wrapped.y + 8 && one.bottom > wrapped.y + 8 && one.bottom - one.top < 30, 'Space: in a long paragraph only the line shown is marked', JSON.stringify([one, wrapped]));
    await page.keyboard.press('ArrowDown');
    await settle();
    check((await band()).top > one.top + 10, 'Space: the mark follows the arrow keys');
    await page.keyboard.press('Shift+ArrowRight');
    await settle();
    check((await band()) === null, 'Space: it steps aside while text is selected');
    check(!(await row(page, 'notes', 'n')).content.includes('current-line'), 'Space: it is never part of the note');

    // Every page: no guiding text by default, and tall panels end at the bottom of the window.
    const bottomGap = (sel) => page.evaluate((s) => { const m = document.querySelector('main').getBoundingClientRect(); return Math.round(m.bottom - document.querySelector(s).getBoundingClientRect().bottom); }, sel);
    const guides = () => page.evaluate(() => [...document.querySelectorAll('main [data-guide]')].filter((e) => e.offsetParent).length);
    const shown = [];
    const tall = [];
    for (const route of ['notes/n', 'planner', 'today', 'timeline', 'calendar', 'goals', 'projects', 'tasks', 'settings']) {
      await go(page, route);
      await page.locator('[data-page-header]').waitFor();
      if (await guides()) shown.push(route);
      const head = await page.locator('[data-page-header]').boundingBox();
      if (head.height > 40) tall.push(`${route} ${head.height}`);
    }
    check(shown.length === 0, 'Space: guiding text is off on every page', shown.join(', '));
    check(tall.length === 0, 'Space: every page heading is one slim row', tall.join(', '));
    await go(page, 'today');
    const slim = await page.locator('[data-tray=true]').first().boundingBox();
    const gap = await bottomGap('[data-tray=true]');
    check(gap >= 0 && gap <= 16, 'Space: Today reaches the bottom of the window', String(gap));

    await go(page, 'settings');
    check((await page.getByText('Marks the line your cursor is on').count()) === 0, 'Space: a setting keeps its explanation folded away');
    await page.getByRole('button', { name: 'About Highlight the current line' }).click();
    check(await page.getByText('Marks the line your cursor is on').isVisible(), 'Space: the small i opens it');
    await page.getByLabel('Highlight the current line', { exact: true }).selectOption('blue');
    await page.getByRole('button', { name: 'Last edited' }).click();
    await page.getByRole('button', { name: 'First lines' }).click();
    await page.getByRole('button', { name: 'Project or goal' }).click();
    await page.getByRole('switch', { name: 'Guiding text' }).click();
    check((await guides()) > 0 && await page.getByText('The short explanations under headings').isVisible(), 'Space: Guiding text comes back with its switch');
    await go(page, 'today');
    const guided = await page.locator('[data-tray=true]').first().boundingBox();
    const gapOn = await bottomGap('main [data-below-fill]');
    check(guided.height < slim.height && gapOn >= 0 && gapOn <= 16, 'Space: panels give room to the guiding text, and still fit', `${slim.height} → ${guided.height}, gap ${gapOn}`);
    await page.reload();
    await go(page, 'notes/n');
    check(/ago/.test(await listed()) && /Short line/.test(await listed()) && /Launch/.test(await listed()), 'Space: the notes list shows the details chosen, after a restart too', await listed());
    await editor.getByText('Short line').click();
    await settle();
    check((await band())?.tint === 'blue', 'Space: the line takes the colour chosen');
    await finish(page, 'Space');

    const min = await open({ data, ls: { 'eo-minimal': '1' } });
    await go(min, 'notes/n');
    const over = await min.evaluate(() => { const r = [...document.querySelectorAll('[data-note-row]')]; return r.slice(1).filter((x, i) => r[i].querySelector('.orbit-btn').getBoundingClientRect().bottom > x.getBoundingClientRect().top + 1).length; });
    check(over === 0, 'Space: in Minimal no bin reaches over the next note', String(over));
    await finish(min, 'Space Minimal');
  },

  /** Every page in every layout, light and dark, wide and phone-sized, Minimal and full screen. */
  /** Finances: switch it on, set the lock, import, sort, own and owe, plan. Every name and amount is made up. */
  async finances() {
    const PASSWORD = 'copper lantern drifts beyond quiet orchards';
    const page = await open({ desktop: true });
    check((await page.getByRole('link', { name: 'Finances' }).count()) + (await page.getByRole('button', { name: 'Finances', exact: true }).count()) === 0, 'Finances: not in the menu until it is switched on');
    await go(page, 'finances');
    await page.getByRole('button', { name: 'Switch on Finances' }).click();
    const gate = page.locator('[data-lock-gate]');
    await gate.locator('input').nth(0).fill(PASSWORD);
    await gate.locator('input').nth(1).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create vault' }).click();
    const saveKey = async (what) => {
      const code = await page.locator('[data-recovery] code').innerText({ timeout: 20_000 });
      await go(page, 'notes');
      await go(page, 'finances');
      await page.locator('[data-recovery]').waitFor({ timeout: 10_000 }).catch(() => {});
      check((await page.locator('[data-recovery] code').innerText({ timeout: 1000 }).catch(() => '')) === code, `Finances: ${what} is still there after a visit to Notes`);
      await page.getByText('I have saved my recovery key').click();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.locator('[data-finances]').waitFor();
      return code;
    };
    const firstKey = await saveKey('the recovery key');
    await page.getByRole('button', { name: 'Finance choices' }).click();
    await page.getByRole('button', { name: 'New recovery key' }).click();
    await page.locator('[role=dialog] input').fill(PASSWORD);
    await page.getByRole('button', { name: 'Make a new key' }).click();
    check((await saveKey('a new recovery key')) !== firstKey, 'Finances: a new recovery key replaces the first');
    check(true, 'Finances: the lock is set up in the desktop app too');

    // A bank's layout with lines above the table, opening of a day-first month, and two payees nobody knows.
    const d = (day, back = 1) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - back); return `${String(day).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
    const lines = [[1, 2, 'NEFT CR-ACME WORKS-SALARY', '', 90000], [3, 2, 'UPI-MAPLE HOUSE RENT-maple@example-RENT', 20000, ''], [9, 2, 'UPI-GREEN GROCER-green@example-PAY', 3000, ''], [28, 2, 'NETFLIX', 600, ''], [1, 1, 'NEFT CR-ACME WORKS-SALARY', '', 90000], [3, 1, 'UPI-MAPLE HOUSE RENT-maple@example-RENT', 20000, ''], [14, 1, 'UPI-GREEN GROCER-green@example-PAY', 4000, ''], [20, 1, 'UPI-CORNER BOOKS-books@example-PAY', 1000, ''], [28, 1, 'NETFLIX', 600, '']];
    let balance = 50000;
    const csv = (list) => ['Statement of account,,,,', ',,,,', 'Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance', ...list.map(([day, back, text, out, into]) => { balance += (into || 0) - (out || 0); return `${d(day, back)},${text},${out},${into},${balance}`; })].join('\n');
    const file = { name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(lines)) };
    const bring = async (f = file) => {
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await page.getByLabel('Statement file').setInputFiles(f);
      await page.getByRole('dialog').getByText(/from .* to /).first().waitFor();
    };
    await bring();
    const said = await page.getByRole('dialog').innerText();
    check(/9 payments/.test(said) && /adds up with the balance/.test(said), 'Finances: a statement is read and checked against its balance', said.slice(0, 400));
    await page.getByRole('button', { name: 'Import 9' }).click();
    await page.locator('[data-sorter]').waitFor();
    check(/2 payees to sort/.test(await page.locator('[data-sorter]').innerText()), 'Finances: only the unknown payees are left to sort', await page.locator('[data-sorter]').innerText());
    await page.locator('[data-sorter] li', { hasText: /green grocer/i }).getByRole('button', { name: 'Groceries' }).click();
    await page.getByText('1 payee to sort').waitFor();
    check((await page.getByRole('button', { name: /Category of green grocer: Groceries/i }).count()) === 2, 'Finances: one press sorts every payment from that payee');
    await undo(page);
    check(/2 payees to sort/.test(await page.locator('[data-sorter]').innerText()), 'Finances: Ctrl+Z takes the sorting back');
    await page.keyboard.press('Control+Shift+z');
    await page.getByText('1 payee to sort').waitFor();
    await bring();
    check(/Nothing will be added twice/.test(await page.getByRole('dialog').innerText()), 'Finances: the same statement again adds nothing');
    await page.keyboard.press('Escape');

    // A longer statement over the same days: the bank now covers the addresses with stars.
    const older = [6, 5, 4, 3].flatMap((b) => [
      [2, b, 'UPI-GOOGLE INDIA DIGITAL-GPAY-REPAYMENT@okpayaxis-LOAN', 7000, ''],
      [9, b, 'UPI-GOOGLE INDIA DIGITAL-********LITY@okpayaxis-PAY', 300 + b, ''],
      [12, b, 'UPI-KIRAN SAMPLE-kiran@oksbi-PAY', 4000, ''],
      ...(b % 2 ? [[15, b, 'UPI-KIRAN SAMPLE-kiran@oksbi-PAY', 110 + b, '']] : []),
    ]);
    balance = 50000 + older.reduce((n, l) => n + l[3], 0);
    const stars = lines.map(([a, b, text, ...rest]) => [a, b, text.replace(/-(\w+)@/, (_, h) => `-${'*'.repeat(h.length - 2)}${h.slice(-2)}@`), ...rest]);
    await bring({ name: 'longer.csv', mimeType: 'text/csv', buffer: Buffer.from(csv([...older, ...stars])) });
    const again = await page.getByRole('dialog').innerText();
    check(/14 new of 23 payments/.test(again) && /9 repeated payments left out/.test(again), 'Finances: payments from an earlier statement are found again and left out', again.slice(0, 500));
    await page.getByRole('button', { name: 'See them' }).click();
    check((await page.locator('[data-repeats] li').count()) === 9, 'Finances: the repeats can be looked at');
    await page.getByRole('button', { name: 'Import 14' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    check(await page.getByText(/^9 repeated payments left out\. /).isVisible(), 'Finances: the import says how many repeats it left out');
    const pays = page.locator('[data-payments]');
    check(/23 payments/.test(await pays.innerText()), 'Finances: nothing is in twice', (await pays.innerText()).slice(0, 200));
    check((await page.getByRole('button', { name: /Category of GOOGLE INDIA DIGITAL . Loan EMIs: Loan payments/ }).count()) === 4 && (await page.getByRole('button', { name: /Category of GOOGLE INDIA DIGITAL . Utility bills: Bills and utilities/ }).count()) === 4, 'Finances: a loan and the bills paid through one app are sorted apart');

    // A payee opens as a link: only its payments below, split by amount.
    const sorter = page.locator('[data-sorter]');
    check(/4,000 out every month/.test(await sorter.innerText()), 'Finances: a monthly amount stands apart from other payments to the same person', await sorter.innerText());
    await sorter.getByRole('button', { name: 'Show the payments to KIRAN SAMPLE' }).first().click();
    const panel = page.locator('[data-payee-panel]');
    await panel.waitFor();
    check((await pays.locator('ul > li').count()) === 4, 'Finances: pressing a payee shows only its payments', String(await pays.locator('ul > li').count()));
    await panel.getByRole('button', { name: /^Other amounts/ }).click();
    await panel.getByRole('button', { name: 'Put all 2 in…' }).click();
    await page.getByRole('button', { name: 'Gifts and giving' }).last().click();
    await page.waitForTimeout(400);
    await panel.getByRole('button', { name: /^All 6/ }).click();
    check((await pays.getByRole('button', { name: /: Gifts and giving$/ }).count()) === 2 && (await pays.getByRole('button', { name: /: not sorted$/ }).count()) === 4, 'Finances: one payee holds two categories, by amount', (await pays.innerText()).slice(0, 600));
    await pays.getByRole('checkbox', { name: /^Tick KIRAN/ }).nth(0).click();
    await pays.getByRole('checkbox', { name: /^Tick KIRAN/ }).nth(1).click();
    await pays.getByRole('button', { name: 'Put these 2 in…' }).click();
    await page.getByRole('button', { name: 'Family support' }).last().click();
    await page.waitForTimeout(400);
    check((await pays.getByRole('button', { name: /: Family support$/ }).count()) === 2, 'Finances: ticked payments change together');
    await undo(page);
    await panel.getByRole('button', { name: 'Show all payments' }).click();
    check(/23 payments/.test(await pays.innerText()), 'Finances: back to all payments');

    await go(page, 'finances/reports');
    await page.getByLabel('Category to show').selectOption('loan');
    check(/Loan payments, month by month.*7k/.test((await page.locator('[data-report=category] [role=img][aria-label]').getAttribute('aria-label')) ?? ''), 'Finances: one category, month by month', await page.locator('[data-report=category] [role=img][aria-label]').getAttribute('aria-label'));
    check(/Loan payments/.test(await page.locator('[data-report=moves] tbody').allInnerTexts().then((t) => t.join())), 'Finances: every category has its row of months');
    await page.getByRole('tab', { name: 'Balance sheet' }).click();
    const sides = await page.locator('[data-sides]').first().innerText();
    const totals = [...sides.matchAll(/Total\s*([^\n]+)/g)].map((x) => x[1]);
    check(totals.length === 2 && totals[0] === totals[1], 'Finances: both sides of the balance sheet come to the same', totals.join(' / '));
    await page.getByRole('button', { name: 'Hide amounts' }).click();
    check(!/\d{1,2},\d{3}|\d(\.\d+)?k\b|lakh/i.test(await page.locator('[data-finances]').innerText()), 'Finances: Hide amounts covers the reports too');
    await page.getByRole('button', { name: 'Show amounts' }).click();
    await page.getByRole('button', { name: 'See the payments' }).click();
    check(/^4 payments/m.test(await pays.innerText()) && (await page.getByLabel('Category', { exact: true }).inputValue()) === 'loan', 'Finances: a report opens its payments');

    // What is saved: nothing readable, in the database, the restore points or anywhere in the browser.
    const secret = /ACME|MAPLE|GROCER|NETFLIX|KIRAN|GOOGLE INDIA|Groceries|90000|My bank account/i;
    const stored = await rows(page, 'finance');
    check(stored.length > 3 && stored.every((r) => Object.keys(r).sort().join() === 'id,sealed,updatedAt,vault') && !secret.test(JSON.stringify(stored)), 'Finances: every saved record is encrypted', `${stored.length}`);
    check(!stored.some((r) => r.sealed.data.length > 20_000), 'Finances: a month of payments is one small record');
    await page.waitForTimeout(3500);
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    check(!secret.test(kept), 'Finances: nothing readable in the restore points or settings', kept.match(secret)?.[0]);

    await go(page, 'finances/own');
    await page.locator('main').getByRole('button', { name: 'Add', exact: true }).nth(1).click();
    const box = page.getByRole('dialog');
    await box.getByLabel('Name', { exact: true }).fill('Blue car');
    await box.getByLabel('Left to pay').fill('100000');
    await box.getByLabel('Paid every month').fill('5000');
    await box.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Blue car').waitFor();
    check(/paid off/.test(await page.locator('li', { hasText: 'Blue car' }).innerText()), 'Finances: a loan shows when it is paid off');
    await page.getByRole('button', { name: 'Delete Blue car' }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Delete' }).click();
    await page.waitForTimeout(400);
    check((await page.locator('li', { hasText: 'Blue car' }).count()) === 0, 'Finances: deleting asks first');
    await undo(page);
    await page.locator('li', { hasText: 'Blue car' }).waitFor();
    check(true, 'Finances: Undo brings it back');

    await go(page, 'finances/plan');
    await page.getByRole('button', { name: /savings goal/ }).first().click();
    await box.locator('input').first().fill('New roof');
    await box.locator('input[inputmode=decimal]').first().fill('60000');
    await box.getByRole('button', { name: 'Save' }).click();
    await page.getByText('New roof').first().waitFor();
    check(/years ahead/i.test(await page.locator('main').innerText()), 'Finances: the plan looks ahead');

    await go(page, 'finances');
    await page.getByRole('button', { name: 'Hide amounts' }).click();
    check(!/\d{2},\d{3}|\d(\.\d+)?k\b|lakh/i.test(await page.locator('[data-finances]').innerText()), 'Finances: Hide amounts covers every amount', await page.locator('[data-finances]').innerText());
    await page.getByRole('button', { name: 'Show amounts' }).click();

    await page.getByRole('button', { name: 'Lock Finances' }).click();
    await gate.waitFor();
    check((await page.locator('[data-finances]').count()) === 0 && !secret.test(await page.locator('body').innerText()), 'Finances: locking clears the screen');
    await gate.locator('input').fill('not the password at all');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByText('That is not the master password.').waitFor();
    await gate.locator('input').fill(PASSWORD);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.locator('[data-finances]').waitFor();
    await go(page, 'finances/payments');
    check(/23 payments/.test(await page.locator('main').innerText()), 'Finances: everything is back after unlocking');
    await finish(page, 'Finances');
  },

  async layouts() {
    const data = {
      goals: [goal('g', { title: 'Goal A', projectIds: ['p'] }), goal('h', { title: LONG, ongoing: true, targetDate: null })],
      projects: [project('p', { name: 'Project A' }), project('q', { name: LONG, parentProjectId: 'p' })],
      tasks: Array.from({ length: 28 }, (_, i) => task(`t${i}`, { title: i % 7 ? `Task ${i}` : LONG, projectId: ['p', 'q', null][i % 3], goalId: i % 3 === 2 ? 'g' : null, dueDate: iso(i - 5), priority: ['critical', 'high', 'medium', 'low'][i % 4] })),
      notes: [note('n', { title: LONG, content: `# Heading\n\n${LONG}` })],
      people: [{ id: 'a', name: 'Asha Rao', job_title: 'Analyst', manager_id: null, team_id: 'u', skills: [], responsibilities: '', notes: '' }],
      teamUnits: [{ id: 'u', name: 'Pricing' }],
    };
    const routes = ['dashboard', 'today', 'routines', 'planner', 'briefing', 'shutdown', 'projects', 'projects/p', 'tasks', 'tasks?layout=board', 'calendar', 'timeline', 'goals', 'notes/n', 'review', 'review?tab=trends', 'settings', 'help', 'team', 'wellness', 'finances', 'passwords'];
    const looks = [
      { layout: 'classic', theme: 'light' }, { layout: 'bento', theme: 'dark' }, { layout: 'orbits', theme: 'light', design: 'bauhaus' }, { layout: 'dock', theme: 'dark', design: 'prism' },
      { layout: 'classic', theme: 'dark', width: 390 }, { layout: 'bento', theme: 'light', width: 390 }, { layout: 'dock', theme: 'light', width: 768 }, { layout: 'bento', theme: 'light', minimal: true, width: 390 },
    ];
    const queue = [...looks];
    await Promise.all([0, 1, 2].map(async () => {
      for (let look = queue.shift(); look; look = queue.shift()) {
        const { layout, theme, design, minimal, width = 1360 } = look;
        const page = await open({ data, width, settings: { layout, theme, teamMode: true, wellness: true, finances: true, advanced: true }, ls: { ...(minimal ? { 'eo-minimal': '1' } : {}), ...(design ? { 'eo-design': design } : {}) } });
        const wide = [];
        for (const route of routes) {
          await go(page, route);
          const extra = await sideways(page);
          if (extra > 1) wide.push(`${route} +${extra}`);
        }
        const name = `${layout} ${theme}${design ? ` ${design}` : ''}${minimal ? ' Minimal' : ''} ${width}px`;
        check(wide.length === 0, `Layout ${name}: no page overflows sideways`, wide.join(', '));
        await finish(page, name);
      }
    }));

    const page = await open({ data, settings: { layout: 'dock' } });
    await page.keyboard.press('Alt+m');
    await page.waitForTimeout(250);
    check((await page.evaluate(() => document.documentElement.getAttribute('data-minimalistic-mode'))) === 'true', 'Alt+M turns Minimal on');
    await page.keyboard.press('Alt+m');
    await page.keyboard.press('Alt+f');
    await page.waitForTimeout(250);
    check((await page.locator('[data-immersive=true]').count()) === 1, 'Alt+F goes full screen');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check((await page.locator('[data-immersive=true]').count()) === 0, 'Escape leaves it');
    await finish(page, 'Shortcuts');

    // Full screen: nothing of a page sits under the floating Plan / Notes / Team / Exit bar.
    for (const width of [1360, 1100, 390]) {
      const full = await open({ data, width, settings: { teamMode: true, wellness: true, advanced: true } });
      await full.keyboard.press('Alt+f');
      await full.waitForSelector('[data-immersive=true]');
      const covered = [];
      for (const route of [...routes, 'flowcharts', 'flowcharts/guide', 'editor']) {
        if (route === 'editor') {
          await go(full, 'flowcharts');
          await full.click('.fs-starters button:has-text("Task and approval")');
          await full.waitForSelector('.fs-canvas');
        } else await go(full, route);
        await full.waitForTimeout(250);
        const under = await full.evaluate(() => {
          const bar = document.querySelector('[data-corner-bar]').getBoundingClientRect();
          return [...document.querySelectorAll('main button, main a, main input, main select, main h1')].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width && e.checkVisibility() && r.left < bar.right && r.right > bar.left && r.top < bar.bottom && r.bottom > bar.top;
          }).map((e) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 30));
        });
        if (under.length) covered.push(`${route}: ${under.join(', ')}`);
      }
      check(covered.length === 0, `Full screen ${width}px: the floating bar covers nothing`, covered.join(' | '));
      await finish(full, `Full screen ${width}px`);
    }

    const phone = await open({ data, width: 390 });
    await phone.locator('[aria-label="Open navigation"]').click();
    await phone.waitForTimeout(350);
    await phone.keyboard.press('Escape');
    await phone.waitForTimeout(500);
    const shade = phone.locator('.fixed.inset-0.z-40.bg-black\\/40');
    check((await shade.count()) === 0, 'Phone: Escape closes the menu');
    await finish(phone, 'Phone menu');

    // Every dial style, with more tasks than fit: no two pieces of text may touch.
    for (const style of ['thermal', 'quadrant', 'risograph', 'cockpit']) {
      const dial = await open({ data, settings: { layout: 'orbits', orbitDialStyle: style } });
      await go(dial, 'dashboard');
      const hits = await dial.evaluate(() => {
        const t = [...document.querySelectorAll('main svg[role=group] text')].filter((x) => x.textContent.trim()).map((x) => ({ s: x.textContent, b: x.getBoundingClientRect() }));
        const out = [];
        t.forEach((a, i) => t.slice(i + 1).forEach((c) => {
          const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left);
          const y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top);
          if (x > 1.5 && y > Math.min(a.b.height, c.b.height) * 0.3) out.push(`${a.s} × ${c.s}`);
        }));
        return { n: t.length, out };
      });
      check(hits.n > 15 && hits.out.length === 0, `Orbit dial ${style}: no labels overlap`, `${hits.n} ${hits.out.join(', ')}`);
      await finish(dial, `Orbit dial ${style}`);
    }
  },

  /** 20,000 tasks: every list opens quickly because only what is on the screen is drawn. */
  async scale() {
    const page = await open({
      data: {
        goals: Array.from({ length: 20 }, (_, i) => goal(`g${i}`, { projectIds: Array.from({ length: 10 }, (__, k) => `p${i * 10 + k}`) })),
        projects: Array.from({ length: 200 }, (_, i) => project(`p${i}`)),
        tasks: Array.from({ length: 20_000 }, (_, i) => task(`t${i}`, { title: `Big task ${i}`, projectId: i % 5 ? `p${i % 200}` : null, goalId: i % 5 ? null : `g${i % 20}`, dueDate: i % 3 ? iso((i % 300) - 20) : null, order: i })),
      },
    });
    await page.waitForFunction(() => document.querySelectorAll('main *').length > 100, null, { timeout: 30_000 });
    await page.waitForTimeout(1000);
    for (const route of ['tasks', 'tasks?layout=board', 'tasks?layout=flow', 'timeline', 'goals', 'planner', 'today']) {
      const at = Date.now();
      await page.evaluate((h) => { location.hash = `/${h}`; }, route);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(r), 50))));
      const ms = Date.now() - at;
      const size = await page.evaluate(() => document.querySelectorAll('*').length);
      // Generous on time, since test machines are slow and shared; the number of elements is what must stay small.
      check(ms < 6000 && size < 20_000, `20,000 tasks: ${route} opens (${ms} ms, ${size} elements)`);
    }
    await finish(page, '20,000 tasks');
  },

  /** No outline is trimmed by the scrolling list or rounded box around it, with black lines on so that a trimmed one shows. */
  async edges() {
    const cut = () => {
      const found = [];
      for (const e of document.body.querySelectorAll('*')) {
        const r = e.getBoundingClientRect();
        if (r.width < 3 || r.height < 3 || e.closest('svg') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const s = getComputedStyle(e);
        // How far the element draws past its own box: a ring is a shadow with a spread and no blur.
        const ring = Math.max(0, ...[...s.boxShadow.matchAll(/(rgba?\([^)]*\)|[a-z]+\([^)]*\)) 0px 0px 0px ([\d.]+)px(?! inset)/g)].filter((m) => !/^rgba\(.*, 0\)$|\/ 0\)$/.test(m[1])).map((m) => +m[2]));
        const outline = s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
        const past = Math.max(ring, outline);
        if (past <= 0) continue;
        let position = s.position;
        for (let a = e.parentElement; a && a !== document.documentElement && position !== 'fixed'; a = a.parentElement) {
          const as = getComputedStyle(a);
          if (position === 'absolute' && as.position === 'static' && as.transform === 'none') continue;
          position = as.position;
          if (as.overflowX === 'visible' && as.overflowY === 'visible') continue;
          const box = a.getBoundingClientRect();
          // Only the first and last few pixels: something half scrolled away is not a fault.
          const over = [r.top - box.top - a.clientTop + a.scrollTop - past, r.left - box.left - a.clientLeft + a.scrollLeft - past];
          if (over.some((v) => v < -0.6 && v > -12)) found.push(`${e.tagName} "${(e.getAttribute('aria-label') || e.innerText || e.parentElement.innerText || '').slice(0, 30)}" ${over.map((v) => v.toFixed(1))}`);
          if (/auto|scroll/.test(as.overflowY + as.overflowX)) break;
        }
      }
      return found;
    };
    for (const [look, minimal] of [['classic', false], ['classic', true], ['bento', false]]) {
      const name = `${look}${minimal ? ', Minimalistic Mode' : ''}`;
      const page = await open({ data: { projects: [project('P')], tasks: [task('T', { projectId: 'P', status: 'done', progress: 100 })] }, settings: { layout: look, blackLines: true }, ls: minimal ? { 'eo-minimal': '1' } : {} });
      const found = [];
      for (const route of ['dashboard', 'today', 'planner', 'routines', 'projects', 'tasks', 'calendar', 'timeline', 'goals', 'notes', 'review', 'settings', 'help']) {
        await page.evaluate((h) => { location.hash = `/${h}`; }, route);
        await page.waitForTimeout(600);
        found.push(...(await page.evaluate(cut)).map((x) => `${route}: ${x}`));
      }
      await page.keyboard.press('Control+k');
      await page.locator('[cmdk-input]').waitFor();
      await page.waitForTimeout(400);
      found.push(...(await page.evaluate(cut)).map((x) => `search: ${x}`));
      check(!found.length, `Edges: no outline is trimmed (${name})`, JSON.stringify(found.slice(0, 5)));
      await finish(page, `edges in ${name}`);
      await page.context().close();
    }
  },
  /** Feedback in Help!: fills in GitHub's new issue page, keeps the draft, and says it is not sent yet. */
  async feedback() {
    for (const desktop of [false, true]) {
      const app = desktop ? 'Desktop app' : 'Web';
      const page = await open({ desktop });
      let clip = '';
      await page.context().route('https://github.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'GitHub' }));
      await page.exposeFunction('keepCopy', (t) => { clip = t; });
      await page.evaluate(() => { navigator.clipboard.writeText = (t) => window.keepCopy(t); });
      const send = async () => {
        const popup = desktop ? null : page.waitForEvent('popup');
        await page.getByRole('button', { name: 'Continue on GitHub' }).click();
        if (popup) { const p = await popup; await p.waitForURL('https://github.com/**'); const u = p.url(); await p.close(); return new URL(u); }
        await page.waitForTimeout(200);
        return new URL(await page.evaluate(() => window.asked.filter((a) => a.cmd === 'open_web_link').at(-1).args.url));
      };
      await go(page, 'help');
      await page.getByRole('button', { name: 'Share feedback', exact: true }).first().click();
      const box = page.getByLabel('Your message');
      await page.waitForTimeout(900);
      check(await box.isVisible() && await page.getByRole('button', { name: 'Continue on GitHub' }).isDisabled(), `${app}: feedback opens from the top of Help!, and an empty message cannot be sent`);
      await page.getByRole('tab', { name: 'Problem' }).click();
      const text = 'Dates & times: 50% wrong #1\nनमस्ते 🎉';
      await box.fill(text);
      let url = await send();
      check(url.pathname === '/satish-blip/Efficiency-Organisation_Projects/issues/new' && url.searchParams.get('title') === 'Sundial feedback: Problem: Dates & times: 50% wrong #1' && url.searchParams.get('body').startsWith(`${text}\n\n---\nSundial `), `${app}: the message arrives on GitHub whole`, url.href);
      check(await page.getByText('Not sent yet.').isVisible() && (await box.inputValue()) === text, `${app}: it says the message is not sent yet, and keeps it`);
      const long = 'A long story. '.repeat(400).trim();
      await box.fill(long);
      url = await send();
      check(url.href.length <= 2000 && clip.startsWith(long) && await page.getByText('it was copied').isVisible(), `${app}: a long message is copied to paste`, String(url.href.length));
      await go(page, 'tasks');
      await go(page, 'help');
      check((await box.inputValue()) === long, `${app}: an unsent message is still there after leaving Help!`);
      await send();
      await page.getByRole('button', { name: 'I sent it, clear this' }).click();
      check((await box.inputValue()) === '', `${app}: it clears once sent`);
      await finish(page, `feedback, ${app}`);
      await page.context().close();
    }
  },

  /** The desktop app's updates, when the signed updater does not answer. `fails` is how many of its checks fail. */
  async updates() {
    const release = { tag_name: 'Sundial-v99.0.0', draft: false, prerelease: false, html_url: 'https://github.com/x', body: 'News', assets: ['Sundial-mac.dmg', 'Sundial-windows-setup.exe', 'latest.json'].map((name) => ({ name, browser_download_url: `https://github.com/x/${name}` })) };
    const start = async (fails, api) => {
      const page = await open({ desktop: true, settings: { autoCheckUpdates: false } });
      await page.route('https://api.github.com/**', (r) => (api ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify([release]) }) : r.abort()));
      await page.evaluate((n) => {
        const before = window.__TAURI_INTERNALS__.invoke;
        window.checks = 0;
        window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
          const answer = await before(cmd, args);
          if (cmd === 'check_app_update') { if (++window.checks <= n) throw 'connection reset'; return { version: '99.0.0', currentVersion: '1.0.0', notes: null, pubDate: null }; }
          if (cmd === 'get_update_progress') return { stage: 'downloading', downloaded: 0, total: null, error: null };
          return answer;
        };
      }, fails);
      await go(page, 'settings');
      await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
      return page;
    };
    const now = (page) => page.locator('main').getByRole('button', { name: 'Backup & Update now' });

    const once = await start(1, true);
    await now(once).waitFor();
    check((await once.evaluate(() => window.checks)) === 2 && !(await once.locator('main').innerText()).includes('connection reset'), 'Updates: one failed check is tried again by itself');
    await finish(once, 'Updates, one failure');

    const twice = await start(9, true);
    await now(twice).waitFor();
    check((await twice.locator('main').innerText()).includes('connection reset'), 'Updates: when the updater does not answer, the button stays and the reason shows');
    await now(twice).click();
    await twice.waitForFunction(() => window.asked.some((a) => a.cmd === 'install_app_update'));
    const order = await twice.evaluate(() => window.asked.map((a) => a.cmd));
    check(order.includes('save_backup') && order.lastIndexOf('save_backup') < order.indexOf('install_app_update'), 'Updates: the button saves a backup, then installs');
    twice.outside = twice.outside.filter((u) => !u.startsWith('https://api.github.com/repos/'));
    await finish(twice, 'Updates, no answer');

    const none = await start(9, false);
    await none.locator('main').getByText('Could not check for updates (connection reset)').waitFor();
    check(!(await none.locator('body').innerText()).includes('You are up to date'), 'Updates: with no connection it says so, and not "up to date"');
    none.outside = none.outside.filter((u) => !u.startsWith('https://api.github.com/repos/'));
    none.problems = none.problems.filter((p) => !p.includes('ERR_FAILED'));
    await finish(none, 'Updates, no connection');
  },
};

const only = process.env.ONLY?.split(',');
const names = Object.keys(parts).filter((n) => !only || only.includes(n));
const part = async (name) => {
  try {
    await parts[name]();
  } catch (e) {
    check(false, `${name}: the run finished`, e.message.slice(0, 600));
    for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/e2e-${name}-${i}.png` }).catch(() => {});
  }
};
// The drag tests run beside each other; the speed test has the machine to itself.
await Promise.all(names.filter((n) => n !== 'scale' && n !== 'layouts').map(part));
if (names.includes('layouts')) await part('layouts');
if (names.includes('scale')) await part('scale');
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
