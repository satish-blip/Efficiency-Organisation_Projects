/**
 * Drives the built standalone file in Chromium: every phase of the editor, with no console errors allowed.
 * Run: npm run build:standalone && NODE_PATH=$(npm root -g) npm run test:browser
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const page0 = new URL('../download/actuarial-flow-studio-standalone.html', import.meta.url).href;
const shots = process.env.SHOTS ?? `${tmpdir()}/flow-studio-shots`;
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const problems = [];
let failed = 0;

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'en-GB', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.stack));
  await page.goto(page0);
  return page;
}
/** With words after the command, only tests whose name has one of them run. */
const only = process.argv.slice(2);
async function test(name, run) {
  if (only.length && !only.some((w) => name.includes(w))) return;
  const before = problems.length;
  try {
    await run();
    assert.deepEqual(problems.slice(before), [], 'console errors');
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    if (problems.length > before) console.log(problems.slice(before).join('\n'));
    console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split('\n').slice(0, 12).join('\n     ')}`);
    for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${shots}/fail-${failed}.png` }).catch(() => {});
  }
  for (const c of browser.contexts()) await c.close();
}

const mod = 'Control';
/** The flowchart as it is stored, once saved. */
async function flow(p) {
  await p.waitForFunction(() => document.querySelector('.fs-saved')?.textContent === 'Saved');
  return p.evaluate(() => JSON.parse(localStorage.getItem(`flow-studio:flow:${decodeURIComponent(location.hash.slice(2))}`)));
}
const nodes = (f) => Object.values(f.nodes);
const byTitle = (f, t) => nodes(f).find((n) => n.title === t);
const start = async (p, name) => {
  await p.click(`.fs-starters button:has-text("${name}")`);
  await p.waitForSelector('.fs-canvas');
};
/** Where something in the flowchart is on the screen. */
const at = (p, hit, id, fx = 0.5, fy = 0.5) =>
  p.evaluate(([hit, id, fx, fy]) => {
    const r = document.querySelector(`[data-hit="${hit}"][data-id="${id}"]`).getBoundingClientRect();
    return [r.left + r.width * fx, r.top + r.height * fy];
  }, [hit, id, fx, fy]);
async function drag(p, [x1, y1], [x2, y2], { mid, steps = 8 } = {}) {
  await p.mouse.move(x1, y1);
  await p.mouse.down();
  await p.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps });
  await p.mouse.move(x2, y2, { steps });
  if (mid) await mid();
  await p.mouse.up();
}
const canvas = async (p) => {
  const b = await p.locator('.fs-canvas').boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2, b];
};
async function addStep(p, x, y, name) {
  await p.mouse.dblclick(x, y);
  await p.fill('.fs-inline', name);
  await p.keyboard.press('Enter');
}
async function saveFile(p, item) {
  await p.click('button:has-text("Export")');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click(`.fs-item:has-text("${item}")`)]);
  const path = `${shots}/${d.suggestedFilename()}`;
  await d.saveAs(path);
  return path;
}

await test('steps: add, connect, undo, redo, move, zoom, survive a reload', async () => {
  const p = await open();
  await start(p, 'Blank canvas');
  await addStep(p, 400, 300, 'Collect data');
  await addStep(p, 400, 550, 'Second source');
  let f = await flow(p);
  assert.equal(nodes(f).length, 2);
  // Drag from a dot to empty canvas makes a connected step.
  const out = Object.values(f.ports).find((x) => x.nodeId === byTitle(f, 'Collect data').id && x.dir === 'out');
  await drag(p, await at(p, 'port', out.id), [800, 420]);
  await p.fill('.fs-inline', 'Combine');
  await p.keyboard.press('Enter');
  f = await flow(p);
  assert.equal(nodes(f).length, 3);
  assert.equal(Object.keys(f.edges).length, 1);
  // Drag onto a step joins them.
  const out2 = Object.values(f.ports).find((x) => x.nodeId === byTitle(f, 'Second source').id && x.dir === 'out');
  await drag(p, await at(p, 'port', out2.id), await at(p, 'node', byTitle(f, 'Combine').id));
  f = await flow(p);
  assert.equal(Object.keys(f.edges).length, 2);
  await p.keyboard.press(`${mod}+z`);
  assert.equal(Object.keys((await flow(p)).edges).length, 1);
  await p.keyboard.press(`${mod}+Shift+z`);
  assert.equal(Object.keys((await flow(p)).edges).length, 2);
  // Move, with one undo step for the whole drag.
  const id = byTitle(f, 'Combine').id;
  const was = byTitle(f, 'Combine');
  const [x, y] = await at(p, 'node', id);
  await drag(p, [x, y], [x + 160, y + 64]);
  f = await flow(p);
  assert.ok(f.nodes[id].x > was.x + 100);
  await p.keyboard.press(`${mod}+z`);
  assert.equal((await flow(p)).nodes[id].x, was.x);
  // Zoom at the pointer, pan with Space, 100% and fit.
  const [cx, cy] = await canvas(p);
  await p.mouse.move(cx, cy);
  await p.mouse.wheel(0, -400);
  assert.notEqual(await p.textContent('.fs-zoom button:nth-of-type(3)'), '100%');
  await p.keyboard.press('Shift+0');
  assert.match(await p.textContent('.fs-zoom button:nth-of-type(3)'), /100%/);
  const [bx] = await at(p, 'node', id);
  await p.keyboard.down('Space');
  await drag(p, await at(p, 'node', id), [cx - 100, cy]);
  await p.keyboard.up('Space');
  assert.notEqual((await at(p, 'node', id))[0], bx);
  assert.equal((await flow(p)).nodes[id].x, was.x, 'Space and drag moves the view, not the step');
  await p.keyboard.press('Shift+1');
  await p.reload();
  await p.waitForSelector('.fs-canvas');
  assert.equal(nodes(await flow(p)).length, 3);
});

await test('selecting: marquee, Shift+click, align, space out, duplicate, copy, paste, delete, nudge', async () => {
  const p = await open();
  await start(p, 'Blank canvas');
  await addStep(p, 350, 250, 'A');
  await addStep(p, 620, 330, 'B');
  await addStep(p, 940, 520, 'C');
  let f = await flow(p);
  await p.mouse.click(300, 750);
  await p.keyboard.down('Shift');
  await drag(p, [150, 160], [1090, 700]);
  await p.keyboard.up('Shift');
  assert.match(await p.textContent('.fs-side h2'), /3 selected/);
  await p.click('[aria-label="Align top"]');
  f = await flow(p);
  assert.equal(new Set(nodes(f).map((n) => n.y)).size, 1);
  await p.click('[aria-label="Space out across"]');
  f = await flow(p);
  const xs = nodes(f).map((n) => n.x).sort((a, b) => a - b);
  assert.ok(Math.abs(xs[2] - xs[1] - (xs[1] - xs[0])) <= 1);
  await p.click('[aria-label="Violet"]');
  assert.ok(nodes(await flow(p)).every((n) => n.look.palette === 'violet'));
  await p.locator('.fs-canvas').focus();
  await p.keyboard.press('ArrowDown');
  assert.equal(nodes(await flow(p))[0].y, nodes(f)[0].y + 16);
  await p.keyboard.press(`${mod}+d`);
  assert.equal(nodes(await flow(p)).length, 6);
  await p.keyboard.press(`${mod}+c`);
  await p.keyboard.press(`${mod}+v`);
  assert.equal(nodes(await flow(p)).length, 9);
  await p.keyboard.press('Delete');
  assert.equal(nodes(await flow(p)).length, 6);
  await p.keyboard.press(`${mod}+a`);
  await p.keyboard.press('Backspace');
  assert.equal(nodes(await flow(p)).length, 0);
  await p.keyboard.press(`${mod}+z`);
  await p.keyboard.press('Escape');
  const [a, b] = nodes(await flow(p));
  await p.mouse.click(...(await at(p, 'node', a.id, 0.2)));
  await p.keyboard.down('Shift');
  await p.mouse.click(...(await at(p, 'node', b.id, 0.2)));
  await p.keyboard.up('Shift');
  assert.match(await p.textContent('.fs-side h2'), /2 selected/);
});

await test('groups: make, drag in and out, move together, fold, open, ungroup', async () => {
  const p = await open();
  await start(p, 'Blank canvas');
  await addStep(p, 420, 300, 'A');
  await addStep(p, 420, 440, 'B');
  await addStep(p, 860, 380, 'C');
  let f = await flow(p);
  const [A, B, C] = ['A', 'B', 'C'].map((t) => byTitle(f, t).id);
  const link = Object.values(f.ports);
  await drag(p, await at(p, 'port', link.find((x) => x.nodeId === A && x.dir === 'out').id), await at(p, 'node', C));
  await p.mouse.click(...(await at(p, 'node', A)));
  await p.keyboard.down('Shift');
  await p.mouse.click(...(await at(p, 'node', B)));
  await p.keyboard.up('Shift');
  await p.keyboard.press(`${mod}+g`);
  f = await flow(p);
  const G = Object.values(f.groups)[0];
  assert.equal(f.nodes[A].groupId, G.id);
  // Into the group, with the group marked while over it.
  const [gx, gy] = await at(p, 'inside', G.id, 0.6, 0.55);
  await drag(p, await at(p, 'node', C), [gx, gy], { mid: async () => assert.ok(await p.locator('.fs-ring').count()) });
  assert.equal((await flow(p)).nodes[C].groupId, G.id);
  await drag(p, await at(p, 'node', C), [980, 700]);
  assert.equal((await flow(p)).nodes[C].groupId, null);
  // The group takes its steps along.
  f = await flow(p);
  const [hx, hy] = await at(p, 'frame', G.id);
  await drag(p, [hx, hy], [hx + 128, hy + 48]);
  let g = await flow(p);
  assert.equal(g.nodes[A].x - f.nodes[A].x, g.groups[G.id].x - f.groups[G.id].x);
  assert.ok(g.nodes[A].x > f.nodes[A].x);
  await p.mouse.click(...(await at(p, 'fold', G.id)));
  assert.equal(await p.locator('[data-hit="node"]').count(), 2, 'the folded card and C');
  assert.equal(await p.locator('path[data-hit="edge"]').count(), 1, 'its arrow stays, from the card');
  await p.mouse.click(...(await at(p, 'fold', G.id)));
  assert.equal(await p.locator('[data-hit="node"]').count(), 3);
  await p.mouse.click(...(await at(p, 'frame', G.id)));
  await p.keyboard.press(`${mod}+Shift+g`);
  g = await flow(p);
  assert.equal(Object.keys(g.groups).length, 0);
  assert.equal(nodes(g).length, 3);
});

await test('details: rename, people, list, colours, arrows of every kind', async () => {
  const p = await open();
  await start(p, 'Task and approval');
  let f = await flow(p);
  const n = nodes(f)[0];
  await p.mouse.click(...(await at(p, 'node', n.id)));
  await p.fill('.fs-side [aria-label="Assign a person"]', 'Priya Sharma');
  await p.keyboard.press('Enter');
  await p.selectOption('.fs-side select >> nth=1', 'blocked');
  await p.fill('[aria-label="Add to the list"]', 'First thing');
  await p.keyboard.press('Enter');
  f = await flow(p);
  assert.deepEqual(f.nodes[n.id].assignees.map((id) => f.people[id].name), ['Priya Sharma']);
  assert.equal(f.nodes[n.id].status, 'blocked');
  assert.equal(f.nodes[n.id].items.at(-1).text, 'First thing');
  // The lane grew with its step, and the lane underneath made room.
  const lane = f.groups[n.groupId];
  assert.ok(Object.values(f.groups).filter((g) => g.y > lane.y).every((g) => g.y >= lane.y + lane.h), 'lanes do not overlap');
  await p.screenshot({ path: `${shots}/details.png` });
  const e = Object.values(f.edges)[0];
  const spot = await p.evaluate((id) => {
    const path = document.querySelector(`path[data-hit="edge"][data-id="${id}"]`);
    const m = path.getScreenCTM();
    for (let t = 0.1; t < 1; t += 0.05) {
      const q = path.getPointAtLength(path.getTotalLength() * t).matrixTransform(m);
      if (document.elementFromPoint(q.x, q.y)?.closest('[data-hit]')?.dataset.id === id) return [q.x, q.y];
    }
  }, e.id);
  await p.mouse.click(...spot);
  await p.click('.fs-side button:has-text("Elbow")');
  await p.click('.fs-side button:has-text("Dashed")');
  await p.click('.fs-side button:has-text("Both ways")');
  await p.check('.fs-side .fs-toggle input');
  f = await flow(p);
  assert.deepEqual([f.edges[e.id].routing, f.edges[e.id].line, f.edges[e.id].arrow, f.edges[e.id].animated], ['orthogonal', 'dashed', 'bidirectional', true]);
  await p.click('.fs-side button:has-text("Straight")');
});

await test('variables: registry, sandbox, trace, auto-wire, dependencies', async () => {
  const p = await open();
  await start(p, 'Pricing and reserving rater');
  await p.click('.fs-top button:has-text("Variables")');
  await p.click('.fs-drawer button:has-text("What if")');
  const rows = p.locator('.fs-drawer tbody tr');
  const key = await p.$$eval('.fs-drawer tbody tr', (l) => l.map((r) => r.querySelector('input').value));
  const i = key.indexOf('sev_trend');
  await rows.nth(i).locator('input[aria-label^="Try another"]').fill('12%');
  assert.ok((await p.locator('.fs-moved').count()) >= 3, 'what depends on it moves too');
  await p.screenshot({ path: `${shots}/variables.png` });
  await rows.nth(i).locator('button[aria-label^="Trace"]').click();
  assert.ok(await p.locator('.fs-svg .fs-dim').count());
  await p.click('[aria-label="Show everything"]');
  const before = Object.keys((await flow(p)).edges).length;
  await p.click('.fs-drawer button:has-text("Auto-wire")');
  const wired = Object.values((await flow(p)).edges);
  assert.ok(wired.length >= before && wired.some((e) => e.auto && e.line === 'dashed'));
  await p.click('.fs-drawer button:has-text("Dependencies")');
  await p.screenshot({ path: `${shots}/matrix.png` });
  await p.click('.fs-drawer button:has-text("Tree")');
  assert.ok(await p.locator('.fs-tree li li').count());
  await p.click('.fs-top button:has-text("Checks")');
  assert.match(await p.textContent('.fs-issues'), /A decision goes back/);
});

await test('tidy up, versions with differences, presenting, comments, command palette', async () => {
  const p = await open();
  await start(p, 'Web app architecture');
  for (const way of ['Top to bottom', 'A lane per group', 'Left to right']) {
    await p.click('button:has-text("Tidy up")');
    await p.click(`.fs-item:has-text("${way}")`);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${shots}/tidy-${way.replaceAll(' ', '-')}.png` });
  }
  await p.click('.fs-top button:has-text("Versions")');
  await p.click('button:has-text("Save this version")');
  const f = await flow(p);
  assert.equal(f.snapshots.length, 1);
  await p.click('[aria-label="Fit to screen"]');
  const [gone, changed] = [byTitle(f, 'Search index'), byTitle(f, 'Database')];
  await p.mouse.click(...(await at(p, 'node', gone.id)));
  await p.keyboard.press('Delete');
  await p.mouse.click(...(await at(p, 'node', changed.id)));
  await p.fill('.fs-side textarea >> nth=0', 'Main database');
  await p.click('button:has-text("Compare with now")');
  await p.waitForTimeout(100);
  assert.ok(await p.locator('.fs-ghost').count());
  await p.screenshot({ path: `${shots}/versions.png` });
  await p.click('[aria-label="Go back to v1"]');
  assert.ok(byTitle(await flow(p), 'Search index'));
  await p.click('.fs-top button:has-text("Present")');
  await p.waitForTimeout(100);
  await p.mouse.click(...(await at(p, 'node', changed.id)));
  await p.fill('.fs-card textarea', 'Which engine?');
  await p.click('.fs-card button:has-text("Comment")');
  await p.screenshot({ path: `${shots}/present.png` });
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  if (await p.locator('button:has-text("Stop presenting")').count()) await p.click('button:has-text("Stop presenting")');
  assert.equal((await flow(p)).nodes[changed.id].comments[0].text, 'Which engine?');
  await p.keyboard.press(`${mod}+k`);
  await p.keyboard.type('background');
  await p.screenshot({ path: `${shots}/palette.png` });
  await p.keyboard.press('Enter');
  assert.match(await p.inputValue('.fs-side textarea >> nth=0'), /Background/);
});

await test('exports: every format, and the file comes back in', async () => {
  const p = await open();
  await start(p, 'Pricing and reserving rater');
  const was = await flow(p);
  const json = await saveFile(p, 'Flowchart file');
  assert.match(readFileSync(await saveFile(p, 'AI coding agent'), 'utf8'), /ultimate_loss/);
  assert.match(readFileSync(await saveFile(p, 'Mermaid'), 'utf8'), /flowchart (LR|TB|TD)/);
  assert.match(readFileSync(await saveFile(p, 'Variables (CSV)'), 'utf8'), /sev_trend/);
  assert.match(readFileSync(await saveFile(p, 'Drawing (SVG)'), 'utf8'), /^<(\?xml|svg)/);
  assert.equal(readFileSync(await saveFile(p, 'Picture (PNG)')).subarray(1, 4).toString(), 'PNG');
  assert.equal(readFileSync(await saveFile(p, 'Excel')).subarray(0, 2).toString(), 'PK');
  await p.click('[aria-label="All flowcharts"]');
  await p.setInputFiles('input[type=file]', json);
  await p.waitForSelector('.fs-canvas');
  const back = await flow(p);
  assert.equal(nodes(back).length, nodes(was).length);
  assert.equal(Object.keys(back.edges).length, Object.keys(was.edges).length);
  // A wrong file says so and changes nothing.
  await p.click('[aria-label="All flowcharts"]');
  await p.waitForTimeout(100);
  await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await p.waitForSelector('.toast:has-text("x.json")');
});

await test('old Actuarial Flow Studio files and diagrams are brought over', async () => {
  const p = await open();
  const old = JSON.parse(readFileSync(new URL('fixtures/actuarial-flow-studio.json', import.meta.url), 'utf8'));
  const list = Array.isArray(old) ? old : Object.values(old);
  await p.evaluate(async (rows) => {
    localStorage.clear();
    await new Promise((done, no) => {
      const r = indexedDB.open('ActuarialFlowStudioDB', 10);
      r.onupgradeneeded = () => r.result.createObjectStore('diagrams', { keyPath: 'id' });
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction('diagrams', 'readwrite');
        rows.forEach((x, i) => t.objectStore('diagrams').put({ ...x, isTemplate: i > 0, updatedAt: i ? '2026-12-22T00:00:00.000Z' : '2026-12-24T09:00:00.000Z' }));
        t.oncomplete = () => { r.result.close(); done(); };
      };
    });
  }, list);
  await p.reload();
  await p.waitForSelector('.fs-cards article');
  assert.equal(await p.locator('.fs-cards article').count(), 1, 'untouched examples stay behind');
  await p.click('.fs-open');
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${shots}/old.png` });
});

await test('a full browser says it could not save, and keeps the work', async () => {
  const p = await open();
  await start(p, 'Blank canvas');
  await p.evaluate(() => {
    window.realSet = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await addStep(p, 500, 400, 'Kept');
  await p.waitForSelector('text=Not saved. Try again');
  await p.evaluate(() => { Storage.prototype.setItem = window.realSet; });
  await p.click('text=Not saved. Try again');
  assert.ok(byTitle(await flow(p), 'Kept'));
});

await test('dark, design themes, Minimalistic Mode, deleting with Undo', async () => {
  const p = await open();
  await start(p, 'Pricing and reserving rater');
  await p.click('[aria-label="Dark mode"]');
  await p.screenshot({ path: `${shots}/dark.png` });
  await p.click('[aria-label="Look"]');
  await p.screenshot({ path: `${shots}/look.png` });
  await p.keyboard.press('Escape');
  await p.keyboard.press('Alt+m');
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${shots}/minimal.png` });
  await p.keyboard.press('Alt+m');
  await p.click('[aria-label="All flowcharts"]');
  await p.click('[aria-label^="More for"]');
  await p.click('.fs-item:has-text("Delete")');
  assert.equal(await p.locator('.fs-cards article').count(), 0);
  await p.click('.toast button');
  await p.waitForSelector('.fs-cards article');
});

await test('find: words, options, next and back, folded groups, Present', async () => {
  const p = await open();
  await start(p, 'Pricing and reserving rater');
  const count = () => p.textContent('.fs-find [role=status]');
  await p.keyboard.press(`${mod}+f`);
  await p.keyboard.type('trend');
  assert.match(await count(), /^1 of \d+/);
  await p.screenshot({ path: `${shots}/find.png` });
  await p.keyboard.press('Enter');
  assert.match(await count(), /^2 of/);
  await p.keyboard.press('Shift+Enter');
  assert.match(await count(), /^1 of/);
  await p.click('.fs-find [aria-label^="Search options"], .fs-find button:has-text("Search options")');
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${shots}/find-options.png` });
  await p.keyboard.press('Escape');
  await p.fill('.fs-find input', 'zzzz');
  assert.equal(await count(), 'Nothing found');
  await p.focus('.fs-find input');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.fs-find').count(), 0);
  await p.click('.fs-top button:has-text("Present")');
  await p.keyboard.press(`${mod}+f`);
  await p.keyboard.type('loss');
  assert.match(await count(), /^1 of/);
  await p.screenshot({ path: `${shots}/find-present.png` });
});

await test('How to use: from the list and over the editor, films, example, every width and look', async () => {
  const p = await open();
  await p.click('button:has-text("How to use")');
  await p.waitForSelector('.fs-guide section');
  assert.equal(await p.evaluate(() => location.hash), '#/guide');
  const toc = p.locator('.fs-guide-body > nav button');
  assert.equal(await toc.count(), await p.locator('.fs-guide section').count());
  for (const t of ['Variables and formulas', 'Questions', 'Build one together']) {
    await toc.filter({ hasText: t }).click();
    await p.waitForTimeout(150);
    assert.equal(await p.textContent('.fs-guide-body > nav [aria-current]'), t);
  }
  // It plays on its own while it is on the screen, and stops when a picture is chosen.
  const film = p.locator('.fs-walk .fs-film');
  await p.waitForFunction(() => document.querySelector('.fs-walk .fs-film figcaption > span').textContent.startsWith('2/'));
  await film.locator('[aria-label="On one picture"]').click();
  assert.match(await film.locator('figcaption > span').textContent(), /^3\//);
  for (const b of await p.locator('.fs-walk > nav button').all()) {
    await b.click();
    assert.equal(await p.locator('.fs-walk [d*=NaN], .fs-walk [transform*=NaN]').count(), 0);
  }
  await p.click('.fs-walk button:has-text("Open the finished flowchart")');
  await p.waitForSelector('.fs-canvas');
  const f = await flow(p);
  assert.equal(nodes(f).length, 8);
  // Over the editor: the flowchart and its undo history stay.
  await p.mouse.click(...(await at(p, 'node', byTitle(f, 'Quote screen').id)));
  await p.keyboard.press('Delete');
  await p.click('[aria-label="How to use"]');
  await p.waitForSelector('.fs-over section');
  await p.keyboard.press('Delete');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.fs-guide').count(), 0);
  await p.locator('.fs-canvas').focus();
  await p.keyboard.press(`${mod}+z`);
  assert.equal(nodes(await flow(p)).length, 8);

  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce', colorScheme: 'dark' });
  await phone.goto(`${page0}#/guide`);
  await phone.waitForSelector('.fs-guide section');
  assert.ok(await phone.evaluate(() => [document.documentElement, document.querySelector('.fs-guide-text')].every((e) => e.scrollWidth <= e.clientWidth)), 'nothing sticks out sideways');
  assert.equal(await phone.locator('.fs-film [aria-label="Pause"]').count(), 0, 'nothing plays by itself with reduced motion');
  await phone.screenshot({ path: `${shots}/guide-phone.png` });
  await phone.locator('.fs-guide-body > nav button', { hasText: 'Build one' }).click();
  await phone.waitForTimeout(200);
  await phone.screenshot({ path: `${shots}/guide-phone-walk.png` });
});

await test('phone: add, pinch, edit', async () => {
  const p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await start(p, 'Task and approval');
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${shots}/phone.png` });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways');
  const k = await p.textContent('.fs-zoom button:nth-of-type(3)');
  const c = await p.context().newCDPSession(p);
  const [x, y] = await canvas(p);
  const touch = (type, d) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }] });
  await touch('touchStart', 40);
  for (const d of [60, 90, 120]) await touch('touchMove', d);
  await touch('touchEnd', 0);
  assert.notEqual(await p.textContent('.fs-zoom button:nth-of-type(3)'), k);
  const f = await flow(p);
  await p.keyboard.press('Shift+1').catch(() => {});
  await p.click('[aria-label="Fit to screen"]');
  await p.touchscreen.tap(...(await at(p, 'node', nodes(f)[1].id)));
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${shots}/phone-edit.png` });
});

await browser.close();
console.log(failed ? `${failed} failed. Pictures in ${shots}` : `All passed. Pictures in ${shots}`);
process.exit(failed ? 1 : 0);
