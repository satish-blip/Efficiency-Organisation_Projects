#!/usr/bin/env node
/**
 * Handover files (Excel and text) and the Excel reader and writer:
 *   node --test tests/handover.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { deflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? join(ROOT, 'src', specifier.slice(2)) : /^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (base) for (const file of [`${base}.ts`, join(base, 'index.ts')]) if (existsSync(file)) return { url: pathToFileURL(file).href, format: 'module-typescript', shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.__APP_VERSION__ = 'test';
const load = (name) => import(pathToFileURL(join(ROOT, 'src/lib', `${name}.ts`)).href);
const h = await load('handover');
const { plainText } = await load('plainText');
const { buildXlsx, dateToSerial } = await load('xlsx');
const { readXlsx } = await load('xlsxRead');

const NOW = '2026-12-23T10:00:00.000Z';
const at = { createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-20T09:00:00.000Z' };
const task = (id, x = {}) => ({
  id, title: `Task ${id}`, description: '', status: 'todo', projectId: null, goalId: null, importance: 3, impact: 3, urgency: 2, priorityOverride: true, priority: 'medium', startDate: null, dueDate: null, dependencies: [], notes: '', tags: [],
  estimatedHours: 0, actualHours: 0, attachments: [], progress: 0, owner: 'Asha', milestone: false, inSprint: false, recurrence: null, order: 1, completedAt: null, ...at, ...x,
});
const project = (id, x = {}) => ({ id, name: `Project ${id}`, description: '', category: 'Work', priority: 'high', status: 'active', owner: 'Asha', startDate: '2026-12-01', endDate: '2027-01-31', progressMode: 'auto', progress: 0, budget: null, notes: '', tags: [], color: '#0d74ce', ...at, ...x });
const note = (id, x = {}) => ({ id, title: `Note ${id}`, content: 'Hello', type: 'personal', projectId: null, taskId: null, tags: [], pinned: true, ...at, ...x });

const source = () => ({
  goals: [
    { id: 'g1', title: 'Launch', description: 'Go live', category: 'Work', targetDate: '2027-03-01', projectIds: ['p1'], color: '#5b5bd6', order: 3, ...at },
    { id: 'g2', title: 'Private', description: '', category: 'Personal', targetDate: null, projectIds: ['p9'], color: '#5b5bd6', ...at },
  ],
  projects: [project('p1', { dependsOn: ['p9'] }), project('p2', { parentProjectId: 'p1' }), project('p3', { parentProjectId: 'p2' }), project('p9')],
  tasks: [
    task('t1', { projectId: 'p1', title: '=HYPERLINK("http://x")', dueDate: '2026-12-30', status: 'in_progress', progress: 40, scheduledAt: '2026-12-23T09:00', reminderAt: '2026-12-23T08:55', inSprint: true, assigneeId: 'u1', notes: '**Call** them', subtasks: [{ id: 's1', title: 'First', done: true }, { id: 's2', title: 'Second', done: false }], attachments: [{ id: 'a1', name: 'plan.pdf', type: 'application/pdf', size: 10, url: 'orbit-blob://b1' }] }),
    task('t2', { projectId: 'p3', dependencies: ['t1', 't9'], dueDate: '2027-01-05' }),
    task('t3', { goalId: 'g1', owner: 'Me' }),
    task('t9', { projectId: 'p9' }),
  ],
  notes: [
    note('n1', { projectId: 'p1', projectIds: ['p1', 'p9'], content: '# Plan\n- [ ] **Ship** <mark data-hl="yellow">it</mark>\n![shot](orbit-blob://b2)\nSee [[Project: Project p1]] · नमस्ते 🚀' }),
    note('n2', { taskId: 't2', taskIds: ['t2'], tags: ['daily-review'] }),
    note('n3', { projectId: 'p2', personId: 'u1' }),
    note('n4', { content: 'thinking about [[Goal: Launch]]' }),
    note('n9', { projectId: 'p9' }),
  ],
  people: [{ id: 'u1', name: 'Priya', job_title: 'Analyst', manager_id: 'u0', team_id: null, skills: ['x'], responsibilities: 'secret', notes: 'private remark' }],
});
const pack = (scope, src = source()) => {
  const c = h.collectHandover(src, scope);
  return { c, data: h.packHandover(scope.kind, { ...c, notes: c.notes.filter((n) => !n.keepBack).map((n) => n.note) }, src.people, 'Asha', NOW) };
};
const empty = { goals: [], projects: [], tasks: [], notes: [], people: [], blobIds: new Set(), ownerName: 'Ben', meId: null, teamMode: false };
const open = async (data, change) => {
  const sheets = await readXlsx(buildXlsx(h.handoverSheets(data)));
  change?.(sheets);
  return h.readHandover(sheets, NOW);
};
const cellAt = (sheets, sheet, header, ref) => {
  const s = sheets.find((x) => x.name === sheet);
  const row = s.rows.find((r) => r.includes(ref));
  return [row, s.rows[0].indexOf(header)];
};

test('xlsx: text, numbers, dates, long text and odd characters survive a round trip', async () => {
  const long = 'x'.repeat(40_000);
  const rows = [['=1+1', 12.5, true, { date: '2026-12-23' }], ['a & b < "c" _x0041_\r\nline', null, false, null], ['bell\u0007 lone\ud800', 0, null, null], ['नमस्ते 🚀', null, null, null], [long, null, null, null]];
  const [visible, hidden] = await readXlsx(buildXlsx([{ name: 'A & B', columns: [{ header: 'T' }, { header: 'N' }, { header: 'B' }, { header: 'D' }], rows }, { name: 'H', hidden: true, columns: [{ header: 'x' }], rows: [] }]));
  assert.equal(visible.name, 'A & B');
  assert.deepEqual([visible.hidden, hidden.hidden], [false, true]);
  assert.deepEqual(visible.rows[1], ['=1+1', 12.5, true, dateToSerial('2026-12-23')]);
  assert.deepEqual(visible.rows[2], ['a & b < "c" _x0041_\nline', null, false]);
  assert.equal(visible.rows[3][0], 'bell lone\ufffd');
  assert.equal(visible.rows[4][0], 'नमस्ते 🚀');
  assert.equal(visible.rows[5][0].length, 32_767);
  assert.equal(dateToSerial('2026-12-23'), 46_379);
  await assert.rejects(readXlsx(new TextEncoder().encode('not a zip')), /damaged/);
  await assert.rejects(readXlsx(buildXlsx([{ name: 'A', columns: [], rows: [] }]).slice(0, 300)), /damaged/);
});

test('xlsx: reads compressed files with shared strings, prefixes and skipped cells, as Excel saves them', async () => {
  const files = {
    '_rels/.rels': '<Relationships><Relationship Id="r" Type="x/officeDocument" Target="/xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="S" sheetId="1" r:id="rId9"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Target="worksheets/s.xml" Type="x/worksheet" Id="rId9"/><Relationship Target="sharedStrings.xml" Type="x/sharedStrings" Id="rId2"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>one</t></si><si><r><t xml:space="preserve">two </t></r><r><rPr><b/></rPr><t>&amp; three</t></r><rPh sb="0" eb="1"><t>no</t></rPh></si></sst>',
    'xl/worksheets/s.xml': '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" s="1"/><x:c r="D1" t="s"><x:v>1</x:v></x:c></x:row><x:row r="2"/><x:row r="3"><x:c r="B3" t="str"><x:f>A1</x:f><x:v>calc</x:v></x:c><x:c r="C3" t="e"><x:v>#REF!</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  };
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(local, Buffer.from(name), data); central.push(c, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(5, 10); end.writeUInt32LE(offset, 16);
  const [s] = await readXlsx(new Uint8Array(Buffer.concat([...parts, ...central, end])));
  assert.deepEqual(s.rows, [['one', null, null, 'two & three'], [], [null, 'calc', null]]);
});

test('handover: a goal takes its projects, sub-projects, tasks and notes, and nothing else', () => {
  const { c, data } = pack({ kind: 'goal', ids: ['g1'] });
  assert.deepEqual(data.projects.map((p) => p.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(data.tasks.map((t) => t.id).sort(), ['t1', 't2', 't3']);
  // Private kinds of notes are offered, but only go along when ticked.
  assert.deepEqual(c.notes.map((n) => [n.note.id, !!n.keepBack]), [['n1', false], ['n2', true], ['n3', true], ['n4', true]]);
  assert.deepEqual(data.tasks.find((t) => t.id === 't2').dependencies, ['t1']);
  assert.deepEqual(data.projects[0].dependsOn, []);
  assert.deepEqual(data.notes[0].projectIds, ['p1']);
  const t1 = data.tasks.find((t) => t.id === 't1');
  assert.deepEqual([t1.scheduledAt, t1.reminderAt, t1.inSprint], [null, null, false]);
  assert.deepEqual(data.people, [{ id: 'u1', name: 'Priya', job_title: 'Analyst' }]);
  assert.deepEqual(h.blobIdsIn(data).sort(), ['b1', 'b2']);
  assert.ok(!JSON.stringify(data).includes('private remark'));

  assert.deepEqual(pack({ kind: 'project', ids: ['p2'] }).data.projects.map((p) => [p.id, p.parentProjectId]), [['p2', null], ['p3', 'p2']]);
  const one = pack({ kind: 'task', ids: ['t2'] }).data;
  assert.deepEqual([one.tasks.length, one.tasks[0].projectId, one.projects.length], [1, null, 0]);
  assert.equal(h.collectHandover(source(), { kind: 'goal', ids: ['gone'] }), null);
});

test('handover: a loop of sub-projects ends', () => {
  const src = source();
  src.projects[0].parentProjectId = 'p3';
  assert.equal(pack({ kind: 'project', ids: ['p1'] }, src).data.projects.length, 3);
});

test('handover: the Excel file brings every record back unchanged', async () => {
  const { data } = pack({ kind: 'goal', ids: ['g1'] });
  data.blobs = [{ id: 'b1', mime: 'application/pdf', size: 3, data: `data:application/pdf;base64,${'A'.repeat(100_000)}`, createdAt: NOW }];
  const file = await open(data);
  assert.deepEqual([file.edits, file.ignored], [[], []]);
  assert.equal(file.data.notes[0].content, data.notes[0].content);
  assert.deepEqual(file.data.tasks.map((t) => [t.id, t.title, t.status, t.progress, t.dueDate, t.notes]), data.tasks.map((t) => [t.id, t.title, t.status, t.progress, t.dueDate, t.notes]));
  assert.deepEqual(file.data.tasks.find((t) => t.id === 't1').subtasks, source().tasks[0].subtasks);
  assert.deepEqual(file.data.blobs, data.blobs);
});

test('handover: corrections made in Excel are kept, and what cannot be read is said', async () => {
  const { data } = pack({ kind: 'project', ids: ['p1'] });
  const file = await open(data, (sheets) => {
    const set = (sheet, header, ref, value) => { const [row, i] = cellAt(sheets, sheet, header, ref); row[i] = value; };
    set('Tasks', 'Status', 't1', 'done');
    set('Tasks', 'Due', 't1', dateToSerial('2027-02-01'));
    set('Tasks', 'Description', 't2', 'Now with a text');
    set('Tasks', 'Priority', 't2', 'Whenever');
    set('Subtasks', 'Done', 't1/s2', 'yes');
    set('Projects', 'End', 'p1', null);
    sheets.find((s) => s.name === 'Tasks').rows.push(['A new row']);
    // Sorting and moving columns does no harm.
    sheets.find((s) => s.name === 'Tasks').rows.splice(1, 0, ...sheets.find((s) => s.name === 'Tasks').rows.splice(2, 1));
  });
  const t = (id) => file.data.tasks.find((x) => x.id === id);
  assert.deepEqual([t('t1').status, t('t1').dueDate, t('t2').description, t('t2').priority], ['done', '2027-02-01', 'Now with a text', 'medium']);
  assert.ok(t('t1').subtasks.every((s) => s.done));
  assert.equal(file.data.projects.find((p) => p.id === 'p1').endDate, null);
  assert.equal(file.edits.length, 5);
  assert.deepEqual(file.ignored, ['Task t2: Priority “Whenever”', '1 row added in Excel to Tasks']);
});

test('handover: a copied task, which shares subtask ids with the original, is not mixed up with it', async () => {
  const src = source();
  src.tasks.push({ ...src.tasks[0], id: 't1b', subtasks: src.tasks[0].subtasks.map((s) => ({ ...s, title: `${s.title} again`, done: false })) });
  const file = await open(pack({ kind: 'project', ids: ['p1'] }, src).data);
  assert.deepEqual(file.edits, []);
});

test('handover: importing only adds, twice adds nothing, and work is handed to the receiver', async () => {
  const { data } = await open(pack({ kind: 'goal', ids: ['g1'] }).data);
  const plan = h.planHandover(data, empty, NOW);
  assert.equal(h.planTotal(plan), 1 + 3 + 3 + 1);
  assert.ok(plan.tasks.every((t) => t.owner === 'Ben' && t.assigneeId === null && t.updatedAt === NOW));
  assert.deepEqual(plan.unassigned, ['Priya']);
  assert.deepEqual(plan.people, []);

  const after = { ...empty, goals: plan.goals, projects: plan.projects, tasks: plan.tasks, notes: plan.notes };
  assert.equal(h.planTotal(h.planHandover(data, after, NOW)), 0);

  // A project that is new under a goal that is already here is linked to it.
  const partly = h.planHandover(data, { ...after, goals: [{ ...plan.goals[0], title: 'My own name', projectIds: [] }], projects: plan.projects.slice(1) }, NOW);
  assert.deepEqual([partly.projects.map((p) => p.id), partly.goals.length], [['p1'], 0]);
  assert.deepEqual(partly.goalLinks, [{ goalId: 'g1', projectIds: ['p1'] }]);
});

test('handover: people are matched by name, and join only in Team mode', async () => {
  const { data } = await open(pack({ kind: 'project', ids: ['p1'] }).data);
  const t1 = (here) => h.planHandover(data, { ...empty, teamMode: true, ...here }, NOW).tasks.find((t) => t.id === 't1');
  assert.equal(t1({}).assigneeId, 'u1');
  assert.equal(h.planHandover(data, { ...empty, teamMode: true }, NOW).people[0].name, 'Priya');
  const mine = { people: [{ id: 'z', name: 'priya' }] };
  assert.equal(t1(mine).assigneeId, 'z');
  assert.equal(t1({ ...mine, meId: 'z' }).assigneeId, null);
});

test('handover: loose tasks and projects can go into a project or goal of the receiver', async () => {
  const tasks = (await open(pack({ kind: 'task', ids: ['t1'] }).data)).data;
  assert.equal(h.planHandover(tasks, { ...empty, projects: [project('mine')] }, NOW, 'mine').tasks[0].projectId, 'mine');
  assert.equal(h.planHandover(tasks, empty, NOW, 'gone').tasks[0].projectId, null);
  const proj = (await open(pack({ kind: 'project', ids: ['p1'] }).data)).data;
  const goal = { ...source().goals[1], id: 'mine', projectIds: ['own'] };
  assert.deepEqual(h.planHandover(proj, { ...empty, goals: [goal] }, NOW, 'mine').goalLinks, [{ goalId: 'mine', projectIds: ['p1'] }]);
});

test('handover: bad, foreign and tampered files are refused or cleaned', async () => {
  const { data } = pack({ kind: 'project', ids: ['p1'] });
  const sheets = await readXlsx(buildXlsx(h.handoverSheets(data)));
  assert.throws(() => h.readHandover([{ name: 'S', hidden: false, rows: [['a']] }], NOW), /not a Sundial handover/);
  assert.throws(() => h.readHandover(sheets.filter((s) => !s.hidden), NOW), /missing/);
  const last = sheets.at(-1);
  assert.throws(() => h.readHandover([{ ...last, rows: [[last.rows[0][0], '2', last.rows[0][2]], ...last.rows.slice(1)] }], NOW), /newer version/);
  assert.throws(() => h.readHandover([{ ...last, rows: [last.rows[0], ['AAAA']] }], NOW), /damaged/);

  const clean = h.sanitizeHandover({ kind: 'x', tasks: [{ id: 't', status: 'nope', dueDate: 'soon', color: 'red;background:url(x)', progress: 900, dependencies: ['<b>', 't2'] }, { id: '../x' }, 5, { id: 't' }], projects: 'no', notes: [{ id: 'n', content: 5 }] }, NOW);
  assert.equal(clean.tasks.length, 1);
  assert.deepEqual([clean.tasks[0].status, clean.tasks[0].dueDate, clean.tasks[0].color, clean.tasks[0].progress, clean.tasks[0].dependencies], ['todo', null, null, 100, ['t2']]);
  assert.deepEqual([clean.projects, clean.notes[0].content], [[], '']);
});

test('handover: the text report holds tasks, subtasks and notes, and says which file to import', () => {
  const { data } = pack({ kind: 'goal', ids: ['g1'] });
  const text = h.handoverText(data);
  for (const part of ['GOAL: Launch', 'PROJECT: Project p2', 'Part of: Project p1', '[x] First', '[ ] Second', 'Call them', 'Note: Note n1', '[ ] Ship it', '[picture: shot]', 'See Project p1', 'TASKS WITHOUT A PROJECT', 'import the Excel file']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('**') && !text.includes('orbit-blob') && !text.includes('Private'));
  assert.equal(plainText('An *impact* report, 2*3*4 and * stars\n```js\na *= b\n```'), 'An impact report, 2*3*4 and * stars\na *= b');
  assert.equal(h.handoverFileName({ title: 'Q4: Réserving / plan', exportedAt: '2026-12-23T12:00:00.000Z' }), 'sundial-handover-q4-reserving-plan-2026-12-23');
});

test('handover: 20,000 tasks are planned quickly', () => {
  const src = { ...source(), tasks: Array.from({ length: 20_000 }, (_, i) => task(`t${i}`, { projectId: 'p1' })) };
  const start = performance.now();
  const { data } = pack({ kind: 'project', ids: ['p1'] }, src);
  h.planHandover(data, empty, NOW);
  assert.ok(performance.now() - start < 1000);
});

test('desktop: Excel exports are allowed, and only as real Excel files', () => {
  const rust = readFileSync(join(ROOT, 'desktop/src-tauri/src/lib.rs'), 'utf8');
  assert.match(rust, /"ics" \| "xlsx"/);
  assert.match(rust, /export_bytes\(&name, content\)/);
});
