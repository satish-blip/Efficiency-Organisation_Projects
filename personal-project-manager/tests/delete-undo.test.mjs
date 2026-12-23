#!/usr/bin/env node
/**
 * Deleting, bringing back, and the notes editor, in a real browser. Uses a Playwright install already on the machine.
 *
 *   npm run build:pages && node tests/delete-undo.test.mjs
 *
 * Every delete warns first, says that Ctrl+Z brings it back, and Ctrl+Z then restores every table
 * exactly. Set ORBIT_APP to test another built folder.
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

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 }, serviceWorkers: 'block' })).newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => { if (!localStorage.getItem('orbit:settings')) localStorage.setItem('orbit:settings', JSON.stringify({ welcomeQuote: false, teamMode: true, wellness: true })); });

/** Every table as text, without the change times (a restored row counts as changed now). */
const dump = () => page.evaluate(() => new Promise((done) => {
  const q = indexedDB.open('orbit');
  q.onsuccess = () => {
    const names = [...q.result.objectStoreNames].filter((n) => n !== 'meta' && n !== 'blobs');
    const t = q.result.transaction(names);
    const out = {};
    for (const n of names) t.objectStore(n).getAll().onsuccess = (e) => { out[n] = e.target.result; };
    t.oncomplete = () => { q.result.close(); done(out); };
  };
}));
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).filter((k) => k !== 'updatedAt').sort().map((k) => [k, sorted(x[k])])) : x);
const text = (d) => Object.fromEntries(Object.entries(d).map(([n, rows]) => [n, JSON.stringify(rows.map(sorted).sort((a, b) => (a.id < b.id ? -1 : 1)))]));
const differing = (a, b) => { const x = text(a); const y = text(b); return Object.keys(x).filter((n) => x[n] !== y[n]); };
const put = (rows) => page.evaluate((rows) => new Promise((done) => {
  const q = indexedDB.open('orbit');
  q.onsuccess = () => { const t = q.result.transaction(Object.keys(rows), 'readwrite'); for (const [n, list] of Object.entries(rows)) for (const r of list) t.objectStore(n).put(r); t.oncomplete = () => { q.result.close(); done(); }; };
}), rows);
const open = async (hash) => { await page.goto(`${BASE}#/${hash}`); await page.reload(); await page.waitForSelector('main h1, main h2'); await page.waitForTimeout(500); };
const warning = page.locator('[data-confirm-delete]');
/** The form a delete button sits in, not the warning over it. */
const form = page.locator('[role="dialog"]:not([data-confirm-delete])');
const toast = page.locator('.orbit-toasts');
const pause = (ms = 250) => page.waitForTimeout(ms);

/** Press a delete button; check the warning, Cancel, Delete, and that Ctrl+Z restores everything. */
async function roundTrip(what, press, gone) {
  const before = await dump();
  await press();
  await warning.waitFor();
  check(/Ctrl\+Z|⌘Z/.test(await warning.innerText()), `${what}: the warning says Ctrl+Z brings it back`);
  check((await page.evaluate(() => document.activeElement?.textContent)) === 'Cancel', `${what}: Cancel has the focus`);
  await pause(150); // the warning needs a moment before it, and not the form under it, takes Escape
  await page.keyboard.press('Escape');
  await pause();
  check(differing(before, await dump()).length === 0, `${what}: cancelling changes nothing`);
  await press();
  await warning.getByRole('button', { name: /^(Delete|Remove)$/ }).click();
  await pause();
  const after = await dump();
  check(gone(after), `${what}: it is deleted`);
  check(/Ctrl\+Z|⌘Z/.test(await toast.innerText()), `${what}: the message says Ctrl+Z`);
  await page.keyboard.press('Control+z');
  await pause();
  const left = differing(before, await dump());
  check(left.length === 0, `${what}: Ctrl+Z restores everything`, `differs in ${left}`);
  await page.keyboard.press('Control+y');
  await pause();
  check(differing(after, await dump()).length === 0, `${what}: Ctrl+Y deletes it again`, `differs in ${differing(after, await dump())}`);
  await toast.getByRole('button', { name: 'Undo' }).last().click();
  await pause();
  check(differing(before, await dump()).length === 0, `${what}: the Undo button restores everything`);
  await page.keyboard.press('Control+z');
  await pause(150);
  await page.reload();
  await pause(700);
}

try {
  await page.goto(`${BASE}#/goals`);
  await page.waitForSelector('main h2');
  await pause(800);
  const now = new Date().toISOString();
  const seed = await dump();
  const goal = seed.goals[0];
  const project = seed.projects.find((p) => goal.projectIds.includes(p.id));
  const task = seed.tasks.find((t) => t.projectId === project.id);
  const other = seed.tasks.find((t) => t.projectId !== project.id);
  // One of everything that can point at a goal, a project, a task or a person.
  await put({
    projects: [{ ...project, id: 'p-sub', name: 'Sub of it', parentProjectId: project.id, dependsOn: [project.id], team: { unitIds: [], accountableId: 'ann', consulted: ['ann'], informed: [], members: [{ employee_id: 'ann', project_role: 'Lead', allocation_percentage: 50 }] } }],
    tasks: [
      { ...task, id: 't-goal', title: 'Straight to the goal', status: 'todo', progress: 0, completedAt: null, projectId: null, goalId: goal.id, dependencies: [task.id], assigneeId: 'ann', raci: { accountableId: 'ann', consulted: ['ann'], informed: [] } },
      { ...other, id: 't-late', title: 'Waits for it', dependencies: [task.id] },
    ],
    notes: [{ id: 'n-all', title: 'About everything', content: 'Hello', type: 'project', projectId: project.id, projectIds: [project.id, 'p-sub'], goalId: goal.id, goalIds: [goal.id], taskId: task.id, taskIds: [task.id], personId: 'ann', personIds: ['ann'], tags: [], pinned: false, createdAt: now, updatedAt: now }],
    timeEntries: [{ id: 'e1', taskId: task.id, projectId: project.id, start: now, end: now, minutes: 30, source: 'manual', note: '' }],
    people: [
      { id: 'boss', name: 'Bo Boss', job_title: 'Head', manager_id: null, team_id: null, skills: [], responsibilities: '', notes: '' },
      { id: 'ann', name: 'Ann Lee', job_title: 'Analyst', manager_id: 'boss', team_id: null, skills: [], responsibilities: '', notes: '' },
      { id: 'cat', name: 'Cat Poe', job_title: 'Junior', manager_id: 'ann', team_id: null, skills: [], responsibilities: '', notes: '' },
    ],
    reportingLines: [{ id: 'l1', employee_id: 'ann', manager_id: 'cat', relationship_type: 'matrix' }],
    feedback: [{ id: 'f1', date: '2026-01-01', employee_id: 'cat', reviewer_id: null, feedback_type: 'positive', category: 'Quality', comments: 'Good', follow_up_actions: '', follow_up_status: 'none', project_id: project.id, goal_id: goal.id, taskId: null }],
    meetings: [{ id: 'm1', date: '2026-01-01', meeting_type: 'one_on_one', title: 'Catch up', project_id: project.id, goal_id: goal.id, attendee_ids: ['cat'], notes: '', decisions: '', action_items: [] }],
  });

  await open('goals');
  await roundTrip('Goal card', () => page.getByRole('button', { name: `Delete ${goal.title}`, exact: true }).click(), (d) => !d.goals.some((g) => g.id === goal.id) && d.tasks.find((t) => t.id === 't-goal').goalId === null);
  await open('projects');
  await roundTrip('Project card', () => page.getByRole('button', { name: `Delete ${project.name}`, exact: true }).click(), (d) => !d.projects.some((p) => p.id === project.id) && d.projects.find((p) => p.id === 'p-sub').parentProjectId === null && d.meetings[0].project_id === null);
  check(page.url().endsWith('#/projects'), 'Project card: the bin does not open the project');
  await open(`projects/${project.id}`);
  await roundTrip('Project page', async () => { if (!page.url().includes(project.id)) await open(`projects/${project.id}`); await page.getByRole('button', { name: 'Delete', exact: true }).first().click(); }, (d) => !d.projects.some((p) => p.id === project.id));
  await open('notes');
  await roundTrip('Note in the list', () => page.getByRole('button', { name: 'Delete the note About everything' }).click(), (d) => !d.notes.some((n) => n.id === 'n-all'));
  await open('planner');
  // The canvas draws only the cards on the screen, so bring this goal to the top and step back first.
  const showGoal = async (card) => {
    await page.locator('[aria-label="Filter by goal"]').selectOption(goal.id);
    for (let i = 0; i < 4; i++) await page.locator('[aria-label="Zoom out"]').click();
    await page.mouse.move(900, 500);
    for (let i = 0; i < 20 && !(await page.locator(`[data-planner-node][aria-label="${card}"]`).count()); i++) {
      await page.mouse.wheel(0, 400);
      await pause(80);
    }
  };
  await showGoal(`Goal ${goal.title}`);
  await roundTrip('Planner goal card', () => page.locator('[data-planner-node]').getByRole('button', { name: `Delete ${goal.title}`, exact: true }).first().click(), (d) => !d.goals.some((g) => g.id === goal.id));
  await showGoal('Task Straight to the goal');
  await roundTrip('Planner task card', () => page.locator('[data-planner-node]').getByRole('button', { name: 'Delete Straight to the goal', exact: true }).first().dispatchEvent('click'), (d) => !d.tasks.some((t) => t.id === 't-goal'));
  await open('team/ann');
  await page.getByRole('button', { name: /edit/i }).first().click();
  await roundTrip('Person', async () => { if (!(await page.getByRole('dialog').count())) await page.getByRole('button', { name: /edit/i }).first().click(); await form.getByRole('button', { name: 'Remove' }).last().click(); }, (d) => !d.people.some((p) => p.id === 'ann') && d.people.find((p) => p.id === 'cat').manager_id === 'boss');

  // A task from its own dialog, then the bits inside a form.
  await put({ tasks: [{ ...task, subtasks: [{ id: 's1', title: 'One', done: true }, { id: 's2', title: 'Two', done: false }, { id: 's3', title: 'Three', done: false }] }] });
  await open(`projects/${project.id}`);
  const openIt = async () => { await page.getByText(task.title, { exact: true }).first().click(); await page.getByRole('dialog').waitFor(); };
  await openIt();
  await roundTrip('Task', async () => { if (!(await page.getByRole('dialog').count())) await openIt(); await form.getByRole('button', { name: 'Delete', exact: true }).last().click(); }, (d) => !d.tasks.some((t) => t.id === task.id) && d.timeEntries.find((e) => e.id === 'e1').taskId === null);
  await openIt();
  const dialog = page.getByRole('dialog').first();
  const more = dialog.getByRole('button', { name: /more details/i });
  if (await more.count()) await more.first().click();
  await dialog.getByRole('button', { name: 'Remove subtask Two' }).click();
  await warning.getByRole('button', { name: 'Delete' }).click();
  await pause();
  check((await dialog.getByRole('button', { name: /Remove subtask/ }).count()) === 2, 'Subtask: it is deleted');
  await page.keyboard.press('Control+z');
  await pause();
  check((await dialog.getByRole('button', { name: /Remove subtask/ }).evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))).join() === 'Remove subtask One,Remove subtask Two,Remove subtask Three', 'Subtask: Ctrl+Z puts it back in its place');
  await page.keyboard.press('Escape');

  // The notes editor: no codes to learn, and what is stored stays readable by older versions.
  const stored = async () => { await pause(850); return (await dump()).notes.find((n) => n.id === 'n-new').content; };
  await put({ notes: [{ id: 'n-new', title: 'Fresh', content: '', type: 'personal', projectId: null, taskId: null, tags: [], pinned: false, createdAt: now, updatedAt: now }] });
  await open('notes/n-new');
  await page.locator('.note-page').click();
  await page.keyboard.type('Plain 2*3*4 and _under_');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+b');
  await page.keyboard.type('Bold');
  await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  const note = await stored();
  check(note.includes('**Bold**\n\n- one\n- two'), 'Editor: bold and a list are stored as before', JSON.stringify(note));
  check((await page.locator('.note-page').innerText()).includes('2*3*4 and _under_'), 'Editor: typed stars and underscores stay as typed');
  check((await page.getByRole('button', { name: /^(Preview|Split)$/ }).count()) === 0, 'Editor: no separate preview');
  await page.reload();
  await page.waitForSelector('.note-page');
  await pause();
  check((await page.locator('.note-page').innerText()).includes('2*3*4 and _under_'), 'Editor: a reopened note reads the same');
  check(errors.length === 0, 'No page errors', errors.join(' | '));
} catch (e) {
  check(false, 'The run finished', e.message);
  await page.screenshot({ path: '/tmp/delete-undo-fail.png' });
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
