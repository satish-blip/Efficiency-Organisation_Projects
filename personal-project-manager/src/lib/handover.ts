/**
 * Handover: give a task, a project or a goal to someone else, with everything under it, as one
 * Excel file. People read it in Excel; Sundial reads it back in full from the same file.
 *
 *  - The visible sheets are for reading. A hidden sheet ("Sundial data") carries the exact records.
 *  - If someone corrects a status, date or text in Excel before sending the file on, those edits are
 *    found by comparing the visible cells with what Sundial wrote there, and are kept on import.
 *  - Importing only ever adds. A record that is already there (same id) is left as it is, so the
 *    same file can be imported twice without making doubles.
 *  - Nothing private goes along unasked: no reminders, no time slots, no feedback, and people only
 *    by name and job title.
 *
 * Pure functions; the database side is in `db/handoverRepo.ts`.
 */
import type { Attachment, Goal, ID, Note, Priority, Project, ProjectStatus, Recurrence, StoredBlob, Task, TaskStatus } from '@/types/models';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_FREQUENCIES, PROJECT_STATUSES, TASK_STATUSES } from '@/types/models';
import type { Person } from '@/types/team';
import { PRIORITY_META, PROJECT_STATUS_META, TASK_STATUS_META, categoryColor } from './constants';
import { toBase64 } from './desktop';
import { fingerprint } from './merge';
import { getNoteLinks, noteLinkPatch } from './noteLinks';
import { cellText, dateToSerial, MAX_CELL_TEXT, type Cell, type XlsxSheet } from './xlsx';
import type { ReadCell, ReadSheet } from './xlsxRead';

export type HandoverKind = 'task' | 'project' | 'goal';
export interface HandoverScope {
  kind: HandoverKind;
  /** One project or goal; one or more tasks. */
  ids: ID[];
}

/** People travel by name and job title only. */
export type HandoverPerson = Pick<Person, 'id' | 'name' | 'job_title'>;

export interface HandoverData {
  kind: HandoverKind;
  title: string;
  from: string;
  exportedAt: string;
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  people: HandoverPerson[];
  blobs: StoredBlob[];
}

export interface HandoverSource {
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  people: Person[];
}

/* ------------------------------------------------------------------------------ Collecting */

export interface NoteChoice {
  note: Note;
  /** Why this note is left out unless it is ticked; null when it goes along. */
  keepBack: string | null;
}

export interface Collected {
  title: string;
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: NoteChoice[];
}

/** A task, project or goal with everything beneath it: sub-projects, tasks and the notes attached to any of them. */
export function collectHandover(src: HandoverSource, scope: HandoverScope): Collected | null {
  const wanted = new Set(scope.ids);
  const goals = scope.kind === 'goal' ? src.goals.filter((g) => wanted.has(g.id)) : [];
  const projectIds = new Set<ID>(scope.kind === 'project' ? scope.ids : goals.flatMap((g) => g.projectIds));
  const children = new Map<ID, ID[]>();
  for (const p of src.projects) if (p.parentProjectId) children.set(p.parentProjectId, [...(children.get(p.parentProjectId) ?? []), p.id]);
  // A Set grows while it is walked, so this also reaches sub-projects of sub-projects, once each.
  for (const id of projectIds) for (const c of children.get(id) ?? []) projectIds.add(c);
  const projects = src.projects.filter((p) => projectIds.has(p.id));
  const tasks = src.tasks
    .filter((t) => (scope.kind === 'task' ? wanted.has(t.id) : t.projectId ? projectIds.has(t.projectId) : scope.kind === 'goal' && !!t.goalId && wanted.has(t.goalId)))
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.order - b.order);
  const top = scope.kind === 'goal' ? goals[0]?.title : scope.kind === 'project' ? projects.find((p) => wanted.has(p.id))?.name : tasks[0]?.title;
  if (top === undefined) return null;

  const taskIds = new Set(tasks.map((t) => t.id));
  const mentions = goals.map((g) => `[[goal: ${g.title.toLowerCase()}]]`);
  const notes: NoteChoice[] = [];
  for (const note of src.notes) {
    const l = getNoteLinks(note);
    const attached = l.taskIds.some((id) => taskIds.has(id)) || l.projectIds.some((id) => projectIds.has(id)) || l.goalIds.some((id) => goals.some((g) => g.id === id));
    // The goal card also lists notes that only mention the goal in their text.
    const mentioned = !attached && mentions.some((m) => note.content.toLowerCase().includes(m));
    if (!attached && !mentioned) continue;
    const keepBack = note.tags.includes('daily-review') ? 'Your daily review' : l.personIds.length ? 'About a person' : mentioned ? 'Only mentions the goal' : null;
    notes.push({ note, keepBack });
  }
  notes.sort((a, b) => a.note.createdAt.localeCompare(b.note.createdAt));
  return { title: scope.kind === 'task' && tasks.length > 1 ? `${tasks.length} tasks` : top || 'Untitled', goals, projects, tasks, notes };
}

/** The ids of the stored pictures and files these records use. */
export function blobIdsIn(d: Pick<HandoverData, 'goals' | 'projects' | 'tasks' | 'notes'>): ID[] {
  const out = new Set<ID>();
  const scan = (s: string | undefined) => {
    if (s?.includes('orbit-blob://')) for (const m of s.matchAll(/orbit-blob:\/\/([a-z0-9-]+)/gi)) out.add(m[1]);
  };
  d.goals.forEach((g) => scan(g.description));
  d.projects.forEach((p) => (scan(p.description), scan(p.notes)));
  d.tasks.forEach((t) => (scan(t.description), scan(t.notes), t.attachments.forEach((a) => scan(a.url))));
  d.notes.forEach((n) => scan(n.content));
  return [...out];
}

/** What goes into the file: links to anything outside the handover are cut, and personal planning is left out. */
export function packHandover(kind: HandoverKind, c: Omit<Collected, 'notes'> & { notes: Note[] }, people: Person[], from: string, exportedAt: string): HandoverData {
  const goalIds = new Set(c.goals.map((g) => g.id));
  const projectIds = new Set(c.projects.map((p) => p.id));
  const taskIds = new Set(c.tasks.map((t) => t.id));
  const projects = c.projects.map((p) => ({
    ...p,
    parentProjectId: p.parentProjectId && projectIds.has(p.parentProjectId) ? p.parentProjectId : null,
    dependsOn: p.dependsOn?.filter((id) => projectIds.has(id)),
    reminderAt: null,
    team: p.team ? { ...p.team, unitIds: [] } : null,
  }));
  const tasks = c.tasks.map((t) => ({
    ...t,
    projectId: t.projectId && projectIds.has(t.projectId) ? t.projectId : null,
    goalId: t.goalId && goalIds.has(t.goalId) ? t.goalId : null,
    dependencies: t.dependencies.filter((id) => taskIds.has(id)),
    scheduledAt: null,
    scheduledMinutes: null,
    reminderAt: null,
    inSprint: false,
  }));
  const used = new Set<ID>();
  for (const t of tasks) for (const id of [t.assigneeId, t.raci?.accountableId, ...(t.raci?.consulted ?? []), ...(t.raci?.informed ?? [])]) if (id) used.add(id);
  for (const p of projects) for (const id of [p.team?.accountableId, ...(p.team?.consulted ?? []), ...(p.team?.informed ?? []), ...(p.team?.members ?? []).map((m) => m.employee_id)]) if (id) used.add(id);
  const notes = c.notes.map((n) => {
    const l = getNoteLinks(n);
    l.personIds.forEach((id) => used.add(id));
    return {
      ...n,
      ...noteLinkPatch({
        goalIds: l.goalIds.filter((id) => goalIds.has(id)),
        projectIds: l.projectIds.filter((id) => projectIds.has(id)),
        taskIds: l.taskIds.filter((id) => taskIds.has(id)),
        personIds: l.personIds,
        teamUnitIds: [],
      }),
    };
  });
  return {
    kind,
    title: c.title,
    from,
    exportedAt,
    goals: c.goals.map((g) => ({ ...g, projectIds: g.projectIds.filter((id) => projectIds.has(id)), order: undefined })),
    projects,
    tasks,
    notes,
    people: people.filter((p) => used.has(p.id)).map(({ id, name, job_title }) => ({ id, name, job_title })),
    blobs: [],
  };
}

/* --------------------------------------------------------------------------------- Reading */

/** A note as plain text: pictures become a word, and formatting marks go away. Checklists and lists stay. */
export function plainText(source: string): string {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => `[picture${alt ? `: ${alt}` : ''}]`)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\[\[(?:goal|project|task|note|person|team)\s*:\s*([^\][]+)\]\]/gi, '$1')
    .replace(/<\/?(?:span|mark|u|b|i|strong|em|sub|sup)\b[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|~~)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(^|[\s(])\*(?=\S)([^*\n]*\S)\*(?=$|[\s).,;:!?])/gm, '$1$2')
    .replace(/^```.*\n?/gm, '')
    .replace(/`([^`\n]+)`/g, '$1')
    // Typed characters the notes editor stored with a backslash, and its separator between two lists.
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
    .replace(/^<!-- -->\n?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/** Work made before someone entered their name is owned by "Me". */
const isSender = (owner: string, d: Pick<HandoverData, 'from'>): boolean => !owner || owner === 'Me' || owner === d.from;

const YES = 'Yes';
const NO = 'No';
const KIND_LABEL: Record<HandoverKind, string> = { task: 'Task', project: 'Project', goal: 'Goal' };
export const HANDOVER_DATA_SHEET = 'Sundial data';
const DATA_MARK = 'sundial-handover';
const FORMAT = 1;
const REF = 'Sundial ref';

const dateCell = (d: string | null | undefined): Cell => (d && /^\d{4}-\d\d-\d\d/.test(d) ? { date: d.slice(0, 10) } : null);

type Kind = 'text' | 'date' | 'number' | 'yes' | 'taskStatus' | 'projectStatus' | 'priority';
interface Column<T> {
  header: string;
  width?: number;
  cell: (row: T) => Cell;
  /** Set when a change made in Excel is kept: the field it belongs to. */
  edit?: { field: string; kind: Kind };
}

interface SubtaskRow {
  /** Task and subtask id together: a copied task keeps the subtask ids of the original. */
  id: ID;
  subtaskId: ID;
  taskId: ID;
  task: string;
  title: string;
  done: boolean;
}
const subtaskRows = (d: HandoverData): SubtaskRow[] => d.tasks.flatMap((t) => (t.subtasks ?? []).map((s) => ({ id: `${t.id}/${s.id}`, subtaskId: s.id, taskId: t.id, task: t.title, title: s.title, done: s.done })));

const refColumn = <T extends { id: ID }>(): Column<T> => ({ header: REF, width: 12, cell: (r) => r.id });

function projectColumns(d: HandoverData): Column<Project>[] {
  const name = new Map(d.projects.map((p) => [p.id, p.name]));
  const count = new Map<ID, number>();
  for (const t of d.tasks) if (t.projectId) count.set(t.projectId, (count.get(t.projectId) ?? 0) + 1);
  return [
    { header: 'Project', width: 34, cell: (p) => p.name, edit: { field: 'name', kind: 'text' } },
    { header: 'Part of', width: 24, cell: (p) => (p.parentProjectId ? name.get(p.parentProjectId) ?? '' : '') },
    { header: 'Status', width: 14, cell: (p) => PROJECT_STATUS_META[p.status].label, edit: { field: 'status', kind: 'projectStatus' } },
    { header: 'Priority', width: 11, cell: (p) => PRIORITY_META[p.priority].label, edit: { field: 'priority', kind: 'priority' } },
    { header: 'Start', width: 12, cell: (p) => dateCell(p.startDate), edit: { field: 'startDate', kind: 'date' } },
    { header: 'End', width: 12, cell: (p) => dateCell(p.endDate), edit: { field: 'endDate', kind: 'date' } },
    { header: 'Tasks', width: 8, cell: (p) => count.get(p.id) ?? 0 },
    { header: 'Description', width: 50, cell: (p) => p.description, edit: { field: 'description', kind: 'text' } },
    { header: 'Notes', width: 50, cell: (p) => p.notes, edit: { field: 'notes', kind: 'text' } },
    refColumn(),
  ];
}

function taskColumns(d: HandoverData): Column<Task>[] {
  const project = new Map(d.projects.map((p) => [p.id, p.name]));
  const title = new Map(d.tasks.map((t) => [t.id, t.title]));
  const person = new Map(d.people.map((p) => [p.id, p.name]));
  const noteCount = new Map<ID, number>();
  for (const n of d.notes) for (const id of getNoteLinks(n).taskIds) noteCount.set(id, (noteCount.get(id) ?? 0) + 1);
  return [
    { header: 'Task', width: 44, cell: (t) => t.title, edit: { field: 'title', kind: 'text' } },
    { header: 'Project', width: 26, cell: (t) => (t.projectId ? project.get(t.projectId) ?? '' : '') },
    { header: 'Status', width: 12, cell: (t) => TASK_STATUS_META[t.status].label, edit: { field: 'status', kind: 'taskStatus' } },
    { header: 'Priority', width: 11, cell: (t) => PRIORITY_META[t.priority].label, edit: { field: 'priority', kind: 'priority' } },
    { header: 'Assigned to', width: 18, cell: (t) => (t.assigneeId ? person.get(t.assigneeId) ?? '' : isSender(t.owner, d) ? d.from : t.owner) },
    { header: 'Start', width: 12, cell: (t) => dateCell(t.startDate), edit: { field: 'startDate', kind: 'date' } },
    { header: 'Due', width: 12, cell: (t) => dateCell(t.dueDate), edit: { field: 'dueDate', kind: 'date' } },
    { header: 'Progress %', width: 11, cell: (t) => t.progress, edit: { field: 'progress', kind: 'number' } },
    { header: 'Estimated hours', width: 11, cell: (t) => t.estimatedHours, edit: { field: 'estimatedHours', kind: 'number' } },
    { header: 'Actual hours', width: 11, cell: (t) => t.actualHours, edit: { field: 'actualHours', kind: 'number' } },
    { header: 'Finished', width: 12, cell: (t) => dateCell(localDay(t.completedAt)) },
    { header: 'Subtasks done', width: 11, cell: (t) => (t.subtasks?.length ? `${t.subtasks.filter((s) => s.done).length} of ${t.subtasks.length}` : '') },
    { header: 'Comes after', width: 30, cell: (t) => t.dependencies.map((id) => title.get(id) ?? '').filter(Boolean).join('\n') },
    { header: 'Description', width: 50, cell: (t) => t.description, edit: { field: 'description', kind: 'text' } },
    { header: 'Notes', width: 50, cell: (t) => t.notes, edit: { field: 'notes', kind: 'text' } },
    { header: 'Linked notes', width: 9, cell: (t) => noteCount.get(t.id) ?? 0 },
    { header: 'Tags', width: 18, cell: (t) => t.tags.join(', ') },
    { header: 'Files and links', width: 34, cell: (t) => t.attachments.map((a) => (a.type === 'link' ? a.url : a.name)).join('\n') },
    refColumn(),
  ];
}

const SUBTASK_COLUMNS: Column<SubtaskRow>[] = [
  { header: 'Task', width: 44, cell: (s) => s.task },
  { header: 'Subtask', width: 50, cell: (s) => s.title, edit: { field: 'title', kind: 'text' } },
  { header: 'Done', width: 8, cell: (s) => (s.done ? YES : NO), edit: { field: 'done', kind: 'yes' } },
  refColumn(),
];

/** "Project: Website", "Task: Draft the brief" */
function noteAbout(d: HandoverData): (n: Note) => string[] {
  const goal = new Map(d.goals.map((g) => [g.id, g.title]));
  const project = new Map(d.projects.map((p) => [p.id, p.name]));
  const task = new Map(d.tasks.map((t) => [t.id, t.title]));
  return (n) => {
    const l = getNoteLinks(n);
    const named = (label: string, ids: ID[], names: Map<ID, string>) => ids.filter((id) => names.has(id)).map((id) => `${label}: ${names.get(id)}`);
    return [...named('Goal', l.goalIds, goal), ...named('Project', l.projectIds, project), ...named('Task', l.taskIds, task)];
  };
}

function noteColumns(d: HandoverData): Column<Note>[] {
  const about = noteAbout(d);
  return [
    { header: 'Note', width: 34, cell: (n) => n.title || 'Untitled note' },
    { header: 'About', width: 34, cell: (n) => about(n).join('\n') },
    { header: 'Text', width: 90, cell: (n) => plainText(n.content) },
    { header: 'Tags', width: 18, cell: (n) => n.tags.join(', ') },
    { header: 'Last edited', width: 12, cell: (n) => dateCell(localDay(n.updatedAt)) },
    refColumn(),
  ];
}

/** The local calendar day of a timestamp (never the UTC one). */
function localDay(iso: string | null | undefined): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 projects, 14 tasks, 9 subtasks, 3 notes" */
export function countsText(d: { goals: unknown[]; projects: unknown[]; tasks: Pick<Task, 'subtasks'>[]; notes: unknown[] }): string {
  const subtasks = d.tasks.reduce((n, t) => n + (t.subtasks?.length ?? 0), 0);
  return [
    d.goals.length && plural(d.goals.length, 'goal'),
    d.projects.length && plural(d.projects.length, 'project'),
    d.tasks.length && plural(d.tasks.length, 'task'),
    subtasks && plural(subtasks, 'subtask'),
    d.notes.length && plural(d.notes.length, 'note'),
  ]
    .filter(Boolean)
    .join(', ');
}

const HOW_TO_IMPORT = 'In Sundial, open Settings, then Data & backups, press Import file and pick this Excel file. You see what will be added before anything changes, and it works offline.';

const sheetOf = <T,>(name: string, columns: Column<T>[], rows: T[]): XlsxSheet => ({ name, columns: columns.map(({ header, width }) => ({ header, width })), rows: rows.map((r) => columns.map((c) => c.cell(r))) });

function overviewSheet(d: HandoverData): XlsxSheet {
  const open = d.tasks.filter((t) => t.status !== 'done').length;
  const g = d.goals[0];
  const rows: Cell[][] = [
    [KIND_LABEL[d.kind], d.title],
    ['From', d.from],
    ['Date', dateCell(localDay(d.exportedAt))],
    ['In this file', countsText(d)],
    ['Still open', plural(open, 'task')],
  ];
  if (g) {
    if (g.description) rows.push(['About the goal', g.description]);
    rows.push(['Goal date', g.ongoing ? 'Ongoing' : dateCell(g.targetDate)]);
  }
  rows.push(['To import', HOW_TO_IMPORT]);
  rows.push(['Editing', 'You can correct names, statuses, priorities, dates, progress, hours, descriptions and task notes here in Excel; Sundial keeps those changes on import. New rows, and changes to the Notes sheet, are not imported. Keep the last column of each sheet.']);
  return { name: 'Handover', columns: [{ header: 'Handover', width: 18 }, { header: d.title, width: 90 }], rows };
}

/** Cells hold 32,767 characters, so the records are spread over as many rows as they need. */
function dataSheet(d: HandoverData): XlsxSheet {
  const text = toBase64(new TextEncoder().encode(JSON.stringify(d)));
  const rows: Cell[][] = [];
  for (let i = 0; i < text.length; i += 32_000) rows.push([text.slice(i, i + 32_000)]);
  return { name: HANDOVER_DATA_SHEET, hidden: true, columns: [{ header: DATA_MARK }, { header: String(FORMAT) }, { header: fingerprint(text) }], rows };
}

export function handoverSheets(d: HandoverData): XlsxSheet[] {
  const subtasks = subtaskRows(d);
  return [
    overviewSheet(d),
    ...(d.projects.length ? [sheetOf('Projects', projectColumns(d), d.projects)] : []),
    sheetOf('Tasks', taskColumns(d), d.tasks),
    ...(subtasks.length ? [sheetOf('Subtasks', SUBTASK_COLUMNS, subtasks)] : []),
    ...(d.notes.length ? [sheetOf('Notes', noteColumns(d), d.notes)] : []),
    dataSheet(d),
  ];
}

/* -------------------------------------------------------------------------------- Text file */

const indent = (text: string, by: string) => text.split('\n').map((l) => (l ? by + l : l)).join('\n');

/** The same handover to read, paste into an email or print. It is not the file to import. */
export function handoverText(d: HandoverData): string {
  const out: string[] = [];
  const person = new Map(d.people.map((p) => [p.id, p.name]));
  const taskTitle = new Map(d.tasks.map((t) => [t.id, t.title]));
  const about = noteAbout(d);
  const notesOf = { goal: new Map<ID, Note[]>(), project: new Map<ID, Note[]>(), task: new Map<ID, Note[]>() };
  // Each note is written once, under the most exact thing it is about.
  const loose: Note[] = [];
  for (const n of d.notes) {
    const l = getNoteLinks(n);
    const [map, id] = l.taskIds.length ? [notesOf.task, l.taskIds[0]] : l.projectIds.length ? [notesOf.project, l.projectIds[0]] : l.goalIds.length ? [notesOf.goal, l.goalIds[0]] : [null, ''];
    if (map) map.set(id, [...(map.get(id) ?? []), n]);
    else loose.push(n);
  }
  const heading = (s: string, mark: string) => out.push('', s, mark.repeat(Math.min(72, Math.max(3, s.length))));
  const line = (label: string, value: string | null | undefined, by = '') => value && out.push(`${by}${label}: ${value}`);
  const block = (label: string, value: string, by = '') => {
    const text = plainText(value);
    if (text) out.push(`${by}${label}:`, indent(text, `${by}  `));
  };
  const writeNotes = (list: Note[] | undefined, by = '') => {
    for (const n of list ?? []) {
      const others = about(n);
      out.push(`${by}Note: ${n.title || 'Untitled note'}${others.length > 1 ? ` (${others.join('; ')})` : ''}`);
      const text = plainText(n.content);
      if (text) out.push(indent(text, `${by}  `));
    }
  };
  const dates = (a: string | null | undefined, b: string | null | undefined) => (a && b ? `${a} to ${b}` : a ? `from ${a}` : b ? `by ${b}` : null);
  const writeTask = (t: Task) => {
    out.push('', `[${t.status === 'done' ? 'x' : ' '}] ${t.title}`);
    const facts = [TASK_STATUS_META[t.status].label, `${PRIORITY_META[t.priority].label} priority`, dates(t.startDate, t.dueDate), t.status !== 'done' && t.progress ? `${t.progress}% done` : null, t.estimatedHours ? `${t.estimatedHours} h planned` : null, t.actualHours ? `${t.actualHours} h spent` : null];
    out.push(`    ${facts.filter(Boolean).join(' · ')}`);
    if (t.assigneeId) line('Assigned to', person.get(t.assigneeId), '    ');
    line('Comes after', t.dependencies.map((id) => taskTitle.get(id)).filter(Boolean).join('; '), '    ');
    line('Tags', t.tags.join(', '), '    ');
    block('Description', t.description, '    ');
    block('Notes', t.notes, '    ');
    if (t.subtasks?.length) out.push('    Subtasks:', ...t.subtasks.map((s) => `      [${s.done ? 'x' : ' '}] ${s.title}`));
    if (t.attachments.length) out.push('    Files and links:', ...t.attachments.map((a) => `      ${a.type === 'link' ? a.url : a.name}`));
    writeNotes(notesOf.task.get(t.id), '    ');
  };

  out.push(`HANDOVER: ${d.title}`, `From ${d.from || 'Sundial'} · ${localDay(d.exportedAt)}`, countsText(d), '', 'This text is for reading. To bring the work into Sundial, import the Excel file of this handover.');
  for (const g of d.goals) {
    heading(`GOAL: ${g.title}`, '=');
    line('Dates', g.ongoing ? 'Ongoing' : dates(g.startDate, g.targetDate));
    block('Description', g.description);
    writeNotes(notesOf.goal.get(g.id));
  }
  const byProject = new Map<ID | null, Task[]>();
  for (const t of d.tasks) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
  const projectName = new Map(d.projects.map((p) => [p.id, p.name]));
  for (const p of d.projects) {
    heading(`PROJECT: ${p.name}`, '=');
    if (p.parentProjectId) line('Part of', projectName.get(p.parentProjectId));
    out.push([PROJECT_STATUS_META[p.status].label, `${PRIORITY_META[p.priority].label} priority`, dates(p.startDate, p.endDate)].filter(Boolean).join(' · '));
    block('Description', p.description);
    block('Notes', p.notes);
    writeNotes(notesOf.project.get(p.id));
    (byProject.get(p.id) ?? []).forEach(writeTask);
  }
  const direct = byProject.get(null) ?? [];
  if (direct.length) {
    if (d.kind !== 'task') heading('TASKS WITHOUT A PROJECT', '=');
    direct.forEach(writeTask);
  }
  if (loose.length) {
    heading('OTHER NOTES', '=');
    writeNotes(loose);
  }
  return `${out.join('\n')}\n`;
}

/** "sundial-handover-website-redesign-2026-12-23" */
export function handoverFileName(d: Pick<HandoverData, 'title' | 'exportedAt'>): string {
  const slug = d.title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  return `sundial-handover-${slug ? `${slug}-` : ''}${localDay(d.exportedAt)}`;
}

/* ------------------------------------------------------------------------- Checking a file */

/* A handover comes from someone else, so every field is checked before it is used. */
type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const rows = (x: unknown): Raw[] => (Array.isArray(x) ? x.filter(isObj) : []);
const text = (x: unknown, max = 200_000): string => (typeof x === 'string' ? x.slice(0, max) : '');
const isId = (x: unknown): x is ID => typeof x === 'string' && /^[\w-]{1,80}$/.test(x);
const idOrNull = (x: unknown): ID | null => (isId(x) ? x : null);
const ids = (x: unknown): ID[] => (Array.isArray(x) ? [...new Set(x.filter(isId))] : []);
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string' && !!v).map((v) => v.slice(0, 200)) : []);
const day = (x: unknown): string | null => (typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x)) ? x : null);
const stamp = (x: unknown): string | null => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null);
const number = (x: unknown, min: number, max: number, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fallback);
const numberOrNull = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const oneOf = <T extends string>(x: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(x as T) ? (x as T) : fallback);
const color = (x: unknown): string | null => (typeof x === 'string' && /^#[0-9a-f]{3,8}$/i.test(x) ? x : null);
const rating = (x: unknown, fallback: 1 | 2 | 3 | 4 | 5) => Math.round(number(x, 1, 5, fallback)) as 1 | 2 | 3 | 4 | 5;

function readRecurrence(x: unknown): Recurrence | null {
  if (!isObj(x)) return null;
  return { frequency: oneOf(x.frequency, ['daily', 'weekly', 'monthly'], 'weekly'), interval: Math.round(number(x.interval, 1, 366, 1)), until: day(x.until) };
}

function readTask(r: Raw, now: string): Task {
  const raci = isObj(r.raci) ? r.raci : null;
  return {
    id: r.id as ID,
    title: text(r.title, 2000).trim() || 'Untitled task',
    description: text(r.description),
    status: oneOf(r.status, TASK_STATUSES, 'todo'),
    projectId: idOrNull(r.projectId),
    goalId: idOrNull(r.goalId),
    datesFromParent: r.datesFromParent === true,
    importance: rating(r.importance, 3),
    impact: rating(r.impact, 3),
    urgency: rating(r.urgency, 2),
    priorityOverride: r.priorityOverride === true,
    priority: oneOf(r.priority, PRIORITIES, 'medium'),
    startDate: day(r.startDate),
    dueDate: day(r.dueDate),
    dependencies: ids(r.dependencies),
    notes: text(r.notes),
    tags: strings(r.tags),
    estimatedHours: number(r.estimatedHours, 0, 1000, 0),
    actualHours: number(r.actualHours, 0, 100_000, 0),
    attachments: rows(r.attachments).map((a): Attachment => ({ id: isId(a.id) ? a.id : `a-${fingerprint(text(a.url))}`, name: text(a.name, 300) || 'File', type: text(a.type, 200), size: number(a.size, 0, 1e10, 0), url: text(a.url, 20_000_000) })),
    progress: number(r.progress, 0, 100, 0),
    progressCurrent: numberOrNull(r.progressCurrent),
    progressTarget: numberOrNull(r.progressTarget),
    owner: text(r.owner, 200),
    milestone: r.milestone === true,
    inSprint: false,
    recurrence: readRecurrence(r.recurrence),
    assigneeId: idOrNull(r.assigneeId),
    raci: raci ? { accountableId: idOrNull(raci.accountableId), consulted: ids(raci.consulted), informed: ids(raci.informed) } : null,
    color: color(r.color),
    subtasks: rows(r.subtasks).map((s, i) => ({ id: isId(s.id) ? s.id : `s-${i}`, title: text(s.title, 2000), done: s.done === true })),
    order: number(r.order, -1e15, 1e15, 0),
    completedAt: stamp(r.completedAt),
    createdAt: stamp(r.createdAt) ?? now,
    updatedAt: stamp(r.updatedAt) ?? now,
  };
}

function readProject(r: Raw, now: string): Project {
  const category = oneOf(r.category, PROJECT_CATEGORIES, 'Work');
  const rec = isObj(r.recurrence) ? r.recurrence : null;
  const anchor = rec && day(rec.anchorDate);
  const team = isObj(r.team) ? r.team : null;
  return {
    id: r.id as ID,
    name: text(r.name, 2000).trim() || 'Untitled project',
    description: text(r.description),
    category,
    priority: oneOf(r.priority, PRIORITIES, 'medium'),
    status: oneOf(r.status, PROJECT_STATUSES, 'active'),
    owner: text(r.owner, 200),
    startDate: day(r.startDate),
    endDate: day(r.endDate),
    progressMode: r.progressMode === 'manual' ? 'manual' : 'auto',
    progress: number(r.progress, 0, 100, 0),
    progressCurrent: numberOrNull(r.progressCurrent),
    progressTarget: numberOrNull(r.progressTarget),
    budget: numberOrNull(r.budget),
    notes: text(r.notes),
    tags: strings(r.tags),
    color: color(r.color) ?? categoryColor(category),
    parentProjectId: idOrNull(r.parentProjectId),
    recurrence:
      rec && anchor
        ? { frequency: oneOf(rec.frequency, PROJECT_FREQUENCIES, 'monthly'), baseName: text(rec.baseName, 2000), anchorDate: anchor, occurrence: Math.round(number(rec.occurrence, 0, 10_000, 0)), leadDays: Math.round(number(rec.leadDays, 0, 366, 0)), until: day(rec.until) }
        : null,
    seriesId: idOrNull(r.seriesId),
    dependsOn: ids(r.dependsOn),
    team: team
      ? {
          accountableId: idOrNull(team.accountableId),
          consulted: ids(team.consulted),
          informed: ids(team.informed),
          unitIds: [],
          client: text(team.client, 500),
          members: rows(team.members).filter((m) => isId(m.employee_id)).map((m) => ({ employee_id: m.employee_id as ID, role: text(m.role, 200), allocation_pct: number(m.allocation_pct, 0, 100, 100) })),
          milestones: rows(team.milestones).map((m) => ({ name: text(m.name, 500), due_date: day(m.due_date), status: text(m.status, 50) })),
        }
      : null,
    completedAt: stamp(r.completedAt),
    createdAt: stamp(r.createdAt) ?? now,
    updatedAt: stamp(r.updatedAt) ?? now,
  };
}

function readGoal(r: Raw, now: string): Goal {
  const category = oneOf(r.category, PROJECT_CATEGORIES, 'Career');
  return {
    id: r.id as ID,
    title: text(r.title, 2000).trim() || 'Untitled goal',
    description: text(r.description),
    category,
    targetDate: day(r.targetDate),
    startDate: day(r.startDate),
    ongoing: r.ongoing === true,
    projectIds: ids(r.projectIds),
    color: color(r.color) ?? categoryColor(category),
    createdAt: stamp(r.createdAt) ?? now,
    updatedAt: stamp(r.updatedAt) ?? now,
  };
}

function readNote(r: Raw, now: string): Note {
  const links = { goalIds: ids(r.goalIds), projectIds: ids(r.projectIds), taskIds: ids(r.taskIds), personIds: ids(r.personIds), teamUnitIds: [] };
  return {
    id: r.id as ID,
    title: text(r.title, 2000),
    content: text(r.content, 20_000_000),
    type: 'personal',
    projectId: null,
    taskId: null,
    ...noteLinkPatch(links),
    tags: strings(r.tags),
    pinned: false,
    createdAt: stamp(r.createdAt) ?? now,
    updatedAt: stamp(r.updatedAt) ?? now,
  };
}

/** Read the records of a handover, dropping anything that is not what it should be. */
export function sanitizeHandover(x: unknown, now: string): HandoverData | null {
  if (!isObj(x)) return null;
  const withId = <T,>(list: unknown, read: (r: Raw, now: string) => T): T[] => {
    const seen = new Set<ID>();
    return rows(list)
      .filter((r) => isId(r.id) && !seen.has(r.id) && !!seen.add(r.id))
      .map((r) => read(r, now));
  };
  return {
    kind: oneOf(x.kind, ['task', 'project', 'goal'], 'project'),
    title: text(x.title, 2000) || 'Handover',
    from: text(x.from, 200),
    exportedAt: stamp(x.exportedAt) ?? now,
    goals: withId(x.goals, readGoal),
    projects: withId(x.projects, readProject),
    tasks: withId(x.tasks, readTask),
    notes: withId(x.notes, readNote),
    people: withId(x.people, (r) => ({ id: r.id as ID, name: text(r.name, 200).trim(), job_title: text(r.job_title, 200) })).filter((p) => p.name),
    blobs: withId(x.blobs, (r) => ({ id: r.id as ID, mime: text(r.mime, 200), size: number(r.size, 0, 1e10, 0), data: text(r.data, 50_000_000), createdAt: stamp(r.createdAt) ?? now })),
  };
}

/* ------------------------------------------------------------------------- Edits from Excel */

export interface HandoverFile {
  data: HandoverData;
  /** What was changed in Excel and is kept: "Draft the brief: Status". */
  edits: string[];
  /** Rows someone added, or cells whose new value could not be read. These are not imported. */
  ignored: string[];
}

const same = (a: Cell, b: ReadCell): boolean => {
  const blank = (x: unknown) => x === null || x === undefined || x === '';
  if (blank(a) && (blank(b) || (typeof b === 'string' && !b.trim()))) return true;
  if (a !== null && typeof a === 'object') return b === dateToSerial(a.date) || (typeof b === 'string' && b.slice(0, 10) === a.date);
  if (typeof a === 'number') return Number(b) === a && !blank(b);
  return cellText(String(a ?? '')).trim() === String(b ?? '').replace(/\r\n?/g, '\n').trim();
};

/** A cell someone typed in Excel, as the value Sundial stores. Undefined when it makes no sense. */
function parseCell(kind: Kind, v: ReadCell): unknown {
  const s = String(v ?? '').trim();
  const labelled = <T extends string>(meta: Record<T, { label: string }>): T | undefined => (Object.keys(meta) as T[]).find((k) => meta[k].label.toLowerCase() === s.toLowerCase() || k === s.toLowerCase().replace(/[\s-]+/g, '_'));
  switch (kind) {
    case 'text':
      return typeof v === 'boolean' ? undefined : s;
    case 'date':
      if (!s) return null;
      // Excel's own dates are day numbers; 1 is 1 Jan 1900 and 73,050 is the end of 2099.
      if (typeof v === 'number') return v >= 1 && v < 73_051 ? new Date((Math.floor(v) - 25_569) * 86_400_000).toISOString().slice(0, 10) : undefined;
      return day(s.slice(0, 10)) ?? undefined;
    case 'number':
      return s && Number.isFinite(Number(s)) && Number(s) >= 0 ? Number(s) : undefined;
    case 'yes':
      return v === true || /^(yes|y|x|done|true|1)$/i.test(s) ? true : v === false || /^(no|n|false|0|)$/i.test(s) ? false : undefined;
    case 'taskStatus':
      return labelled<TaskStatus>(TASK_STATUS_META);
    case 'projectStatus':
      return labelled<ProjectStatus>(PROJECT_STATUS_META);
    case 'priority':
      return labelled<Priority>(PRIORITY_META);
  }
}

/** Compare one visible sheet with what Sundial wrote there, and hand back each changed field. */
function readEdits<T extends { id: ID }>(sheet: ReadSheet | undefined, columns: Column<T>[], list: T[], name: (r: T) => string, apply: (r: T, field: string, value: unknown) => void, out: HandoverFile): void {
  if (!sheet) return;
  const header = (sheet.rows[0] ?? []).map((h) => String(h ?? '').trim());
  const refAt = header.indexOf(REF);
  if (refAt < 0) return;
  const byId = new Map(list.map((r) => [r.id, r]));
  const cols = columns.flatMap((c) => (c.edit && header.includes(c.header) ? [{ ...c, edit: c.edit, at: header.indexOf(c.header) }] : []));
  let added = 0;
  for (const cells of sheet.rows.slice(1)) {
    const row = byId.get(String(cells[refAt] ?? '').trim());
    if (!row) {
      if (cells.some((c) => c !== null && String(c).trim() !== '')) added++;
      continue;
    }
    const label = name(row);
    // Read all cells of the row before changing any, since some follow from others.
    const changed = cols.filter((c) => {
      const was = c.cell(row);
      // A text longer than a cell was cut, so what is in Excel is not the whole of it.
      return !same(was, cells[c.at] ?? null) && !(typeof was === 'string' && was.length > MAX_CELL_TEXT);
    });
    for (const c of changed) {
      const value = parseCell(c.edit.kind, cells[c.at] ?? null);
      if (value === undefined || ((c.edit.field === 'title' || c.edit.field === 'name') && !value)) out.ignored.push(`${label}: ${c.header} “${String(cells[c.at] ?? '').slice(0, 40)}”`);
      else {
        apply(row, c.edit.field, value);
        out.edits.push(`${label}: ${c.header}`);
      }
    }
  }
  if (added) out.ignored.push(`${plural(added, 'row')} added in Excel to ${sheet.name}`);
}

/** Read a handover out of an opened Excel file. Throws with a message for the person when it can't. */
export function readHandover(sheets: ReadSheet[], now: string): HandoverFile {
  const data = sheets.find((s) => String(s.rows[0]?.[0] ?? '') === DATA_MARK);
  if (!data) {
    throw new Error(sheets.some((s) => s.rows[0]?.includes(REF)) ? 'The hidden “Sundial data” sheet is missing from this file, so it can’t be imported. Ask for the original file.' : 'This Excel file is not a Sundial handover. Export one with Hand over on a task, project or goal.');
  }
  if (Number(data.rows[0][1]) > FORMAT) throw new Error('This handover was made with a newer version of Sundial. Update Sundial, then import it again.');
  const encoded = data.rows.slice(1).map((r) => String(r[0] ?? '')).join('');
  let parsed: HandoverData | null = null;
  try {
    if (fingerprint(encoded) === String(data.rows[0][2] ?? '')) parsed = sanitizeHandover(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0)))), now);
  } catch {
    parsed = null;
  }
  if (!parsed) throw new Error('The Sundial data in this file is damaged. Ask for the original file.');

  const d = parsed;
  const out: HandoverFile = { data: d, edits: [], ignored: [] };
  const sheet = (name: string) => sheets.find((s) => s.name === name);
  readEdits(sheet('Projects'), projectColumns(d), d.projects, (p) => p.name, (p, field, value) => {
    Object.assign(p, { [field]: value });
    if (field === 'status' && value !== 'completed') p.completedAt = null;
  }, out);
  readEdits(sheet('Tasks'), taskColumns(d), d.tasks, (t) => t.title, (t, field, value) => {
    Object.assign(t, { [field]: value });
    if (field === 'priority') t.priorityOverride = true;
    if (field === 'startDate' || field === 'dueDate') t.datesFromParent = false;
    if (field === 'progress') {
      t.progress = Math.min(100, t.progress);
      t.progressCurrent = t.progressTarget = null;
      if (t.progress >= 100) t.status = 'done';
      else if (t.status === 'done') t.status = 'in_progress';
    }
    if (field === 'status' && value === 'todo') t.progress = 0;
  }, out);
  const byTask = new Map(d.tasks.map((t) => [t.id, t]));
  readEdits(sheet('Subtasks'), SUBTASK_COLUMNS, subtaskRows(d), (s) => s.title, (s, field, value) => {
    const task = byTask.get(s.taskId)!;
    task.subtasks = task.subtasks!.map((x) => (x.id === s.subtaskId ? { ...x, [field]: value } : x));
  }, out);
  return out;
}

/* ------------------------------------------------------------------------------ Planning */

export interface HandoverTarget {
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  people: Person[];
  blobIds: Set<ID>;
  ownerName: string;
  meId: ID | null;
  teamMode: boolean;
}

export interface HandoverPlan {
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  people: Person[];
  blobs: StoredBlob[];
  /** Records that are here already; they stay exactly as they are. */
  existing: { goals: number; projects: number; tasks: number; notes: number };
  /** Goals that are here already and get new projects from this file. */
  goalLinks: { goalId: ID; projectIds: ID[] }[];
  /** Without Team mode, tasks that were assigned to these people become yours. */
  unassigned: string[];
}

export const planTotal = (p: HandoverPlan): number => p.goals.length + p.projects.length + p.tasks.length + p.notes.length;

/** Work out what importing a handover adds here. `putIn` is where loose tasks or projects go. */
export function planHandover(d: HandoverData, here: HandoverTarget, now: string, putIn: ID | null = null): HandoverPlan {
  const have = { goals: new Set(here.goals.map((x) => x.id)), projects: new Set(here.projects.map((x) => x.id)), tasks: new Set(here.tasks.map((x) => x.id)), notes: new Set(here.notes.map((x) => x.id)) };
  const fresh = <T extends { id: ID }>(list: T[], known: Set<ID>) => list.filter((x) => !known.has(x.id));
  const known = { goals: new Set([...have.goals, ...d.goals.map((x) => x.id)]), projects: new Set([...have.projects, ...d.projects.map((x) => x.id)]), tasks: new Set([...have.tasks, ...d.tasks.map((x) => x.id)]) };

  // People: the same id or the same name is the same person. Others join the team only in Team mode.
  const byId = new Map(here.people.map((p) => [p.id, p.id]));
  const byName = new Map(here.people.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const mapped = new Map<ID, ID>();
  const people: Person[] = [];
  const names = new Map(d.people.map((p) => [p.id, p.name]));
  for (const p of d.people) {
    const match = byId.get(p.id) ?? byName.get(p.name.toLowerCase());
    if (match) mapped.set(p.id, match);
    else if (here.teamMode) {
      mapped.set(p.id, p.id);
      people.push({ id: p.id, name: p.name, job_title: p.job_title, manager_id: null, team_id: null, skills: [], responsibilities: '', notes: '' });
    }
  }
  const personId = (id: ID | null | undefined): ID | null => (id ? mapped.get(id) ?? null : null);
  const personIds = (list: ID[] | undefined): ID[] => (list ?? []).flatMap((id) => mapped.get(id) ?? []);
  // The sender's own work becomes the receiver's; anyone else named as owner stays named.
  const owner = (o: string) => (isSender(o, d) ? here.ownerName : o);
  const unassigned = new Set<string>();

  const projects = fresh(d.projects, have.projects).map((p): Project => ({
    ...p,
    owner: owner(p.owner),
    parentProjectId: p.parentProjectId && known.projects.has(p.parentProjectId) ? p.parentProjectId : null,
    dependsOn: p.dependsOn?.filter((id) => known.projects.has(id)),
    team: p.team && here.teamMode
      ? { ...p.team, accountableId: personId(p.team.accountableId), consulted: personIds(p.team.consulted), informed: personIds(p.team.informed), members: p.team.members?.flatMap((m) => { const id = personId(m.employee_id); return id ? [{ ...m, employee_id: id }] : []; }) }
      : null,
    updatedAt: now,
  }));
  const tasks = fresh(d.tasks, have.tasks).map((t): Task => {
    const assignee = here.teamMode ? personId(t.assigneeId) : null;
    if (t.assigneeId && !here.teamMode) unassigned.add(names.get(t.assigneeId) ?? 'someone');
    const projectId = t.projectId && known.projects.has(t.projectId) ? t.projectId : null;
    const goalId = !projectId && t.goalId && known.goals.has(t.goalId) ? t.goalId : null;
    return {
      ...t,
      owner: owner(t.owner),
      projectId: projectId ?? (d.kind === 'task' && putIn && have.projects.has(putIn) ? putIn : null),
      goalId,
      dependencies: t.dependencies.filter((id) => known.tasks.has(id)),
      assigneeId: assignee === here.meId ? null : assignee,
      raci: t.raci && here.teamMode ? { accountableId: personId(t.raci.accountableId), consulted: personIds(t.raci.consulted), informed: personIds(t.raci.informed) } : null,
      updatedAt: now,
    };
  });
  const goals = fresh(d.goals, have.goals).map((g): Goal => ({ ...g, projectIds: g.projectIds.filter((id) => known.projects.has(id)), updatedAt: now }));
  const notes = fresh(d.notes, have.notes).map((n): Note => {
    const l = getNoteLinks(n);
    return {
      ...n,
      ...noteLinkPatch({
        goalIds: l.goalIds.filter((id) => known.goals.has(id)),
        projectIds: l.projectIds.filter((id) => known.projects.has(id)),
        taskIds: l.taskIds.filter((id) => known.tasks.has(id)),
        personIds: personIds(l.personIds),
        teamUnitIds: [],
      }),
      updatedAt: now,
    };
  });

  const goalLinks: HandoverPlan['goalLinks'] = [];
  const added = new Set(projects.map((p) => p.id));
  for (const g of here.goals) {
    const linked = [
      ...(d.goals.find((x) => x.id === g.id)?.projectIds.filter((id) => added.has(id)) ?? []),
      // Only the projects at the top: sub-projects follow their parent.
      ...(d.kind === 'project' && g.id === putIn ? projects.filter((p) => !p.parentProjectId).map((p) => p.id) : []),
    ].filter((id) => !g.projectIds.includes(id));
    if (linked.length) goalLinks.push({ goalId: g.id, projectIds: [...new Set(linked)] });
  }

  const usedBlobs = new Set(blobIdsIn({ goals, projects, tasks, notes }));
  return {
    goals,
    projects,
    tasks,
    notes,
    people,
    blobs: d.blobs.filter((b) => usedBlobs.has(b.id) && !here.blobIds.has(b.id)),
    existing: { goals: d.goals.length - goals.length, projects: d.projects.length - projects.length, tasks: d.tasks.length - tasks.length, notes: d.notes.length - notes.length },
    goalLinks,
    unassigned: [...unassigned],
  };
}
