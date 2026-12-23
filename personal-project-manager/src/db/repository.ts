/**
 * Write operations. Every mutation goes through here so derived fields (priority, progress,
 * completion timestamps, recurring follow-ups) stay consistent.
 */
import { addDays, addMonths, addWeeks, differenceInCalendarDays } from 'date-fns';
import { db } from './database';
import type { Goal, ID, Note, Project, SavedView, Task, TimeEntry } from '@/types/models';
import { effectivePriority } from '@/lib/priority';
import { MAX_ESTIMATE_HOURS, nowISO, parseDate, toISODate, uid } from '@/lib/utils';
import { upstreamOf } from '@/lib/dependencies';
import { categoryColor } from '@/lib/constants';
import { cascadeOn, getSettings } from '@/store/settings';
import { celebrate } from '@/lib/confetti';
import { toast } from '@/store/toast';
import { groupHistory, recordHistory, undoEntry, type HistoryEntry } from '@/store/history';
import { removeWithUndo, type Removal } from './removal';

/* ------------------------------------------------------------------------------ History */

/** One row a change touched: how it was (missing: it was created) and how it is now (missing: it was deleted). */
interface RowChange {
  table: 'tasks' | 'projects' | 'goals';
  before?: Task | Project | Goal;
  after?: Task | Project | Goal;
}

async function writeRows(changes: RowChange[], side: 'before' | 'after'): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.tasks, db.projects, db.goals], async () => {
    for (const c of side === 'before' ? [...changes].reverse() : changes) {
      const row = c[side];
      // A row put back counts as edited now, so a synced device takes it over the version it replaces.
      if (row) await db.table(c.table).put({ ...row, updatedAt: now });
      else await db.table(c.table).delete((c.before ?? c.after)!.id);
    }
  });
}

/** Record everything one change touched, so Ctrl+Z puts all of it back and not only the row that was edited. */
function recordRows(label: string, changes: RowChange[]): HistoryEntry {
  return recordHistory({ label, undo: () => writeRows(changes, 'before'), redo: () => writeRows(changes, 'after') });
}

/* ----------------------------------------------------------------------------- Projects */

export function newProject(partial: Partial<Project> = {}): Project {
  const now = nowISO();
  const category = partial.category ?? 'Work';
  return {
    id: uid(),
    name: 'Untitled project',
    description: '',
    category,
    priority: 'medium',
    status: 'active',
    owner: getSettings().ownerName,
    startDate: toISODate(new Date()),
    endDate: null,
    progressMode: 'auto',
    progress: 0,
    budget: null,
    notes: '',
    tags: [],
    color: categoryColor(category),
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/** A completed project with a hand-set progress figure is 100% (auto progress already reads 100). */
export function normaliseProject<T extends Partial<Project>>(p: T): T {
  let next = p.status === 'completed' && p.progressMode === 'manual' ? { ...p, progress: 100 } : p;
  if (next.status === 'completed' && !next.completedAt) next = { ...next, completedAt: nowISO() };
  else if (next.status && next.status !== 'completed' && next.completedAt) next = { ...next, completedAt: null };
  // An end before the start can't be drawn: the end moves up to the start.
  if (next.startDate && next.endDate && next.startDate > next.endDate) next = { ...next, endDate: next.startDate };
  if (next.progress === undefined) return next;
  const progress = Math.max(0, Math.min(100, Math.round(Number(next.progress)) || 0));
  return matchFraction({ ...next, progress });
}

export async function saveProject(p: Project): Promise<Project> {
  const before = await db.projects.get(p.id);
  const next = normaliseProject({ ...p, updatedAt: nowISO() });
  await db.projects.put(next);
  const followed = before ? await followParentDates({ projectId: p.id }, [before.startDate, before.endDate], [next.startDate, next.endDate]) : [];
  recordRows(before ? `edit project “${next.name}”` : `create project “${next.name}”`, [{ table: 'projects', before, after: next }, ...followed]);
  return next;
}

export async function updateProject(id: ID, changes: Partial<Project>): Promise<void> {
  const current = await db.projects.get(id);
  if (current) await saveProject({ ...current, ...changes });
}

/* -------------------------------------------------- Task dates that follow their project or goal */

type DatePair = [string | null | undefined, string | null | undefined];

/** The dates a task takes from where it sits: a project's start and end, or a goal's target date. */
async function parentDates(t: Pick<Task, 'projectId' | 'goalId'>): Promise<DatePair | null> {
  if (t.projectId) {
    const p = await db.projects.get(t.projectId);
    return p && (p.startDate || p.endDate) ? [p.startDate, p.endDate] : null;
  }
  if (t.goalId) {
    const g = await db.goals.get(t.goalId);
    // An ongoing goal has no end to give: its tasks stay undated until someone dates them.
    return g && !g.ongoing && g.targetDate ? [g.startDate ?? null, g.targetDate] : null;
  }
  return null;
}

/**
 * A project or goal's dates changed: its open tasks that still carry the old dates it gave them
 * move to the new ones. Tasks whose dates were changed by hand keep them.
 */
export async function followParentDates(parent: { projectId?: ID; goalId?: ID }, before: DatePair, after: DatePair): Promise<RowChange[]> {
  if ((before[0] ?? null) === (after[0] ?? null) && (before[1] ?? null) === (after[1] ?? null)) return [];
  const list = parent.projectId ? await db.tasks.where('projectId').equals(parent.projectId).toArray() : (await db.tasks.toArray()).filter((t) => t.goalId === parent.goalId && !t.projectId);
  const changed: RowChange[] = [];
  for (const t of list) {
    if (!t.datesFromParent || t.status === 'done') continue;
    if ((t.startDate ?? null) !== (before[0] ?? null) || (t.dueDate ?? null) !== (before[1] ?? null)) continue;
    const next = normaliseTask({ ...t, startDate: after[0] ?? null, dueDate: after[1] ?? null, updatedAt: nowISO() }, t);
    await db.tasks.put(next);
    changed.push({ table: 'tasks', before: t, after: next });
  }
  return changed;
}

/** A note's links to goals, projects or tasks that are being deleted; without any left it becomes a personal note. */
function unlinkNote(n: Note, kind: 'goal' | 'project' | 'task', gone: ReadonlySet<ID>): Partial<Note> {
  const one = `${kind}Id` as const;
  const many = `${kind}Ids` as const;
  const left = (n[many] ?? []).filter((x) => !gone.has(x));
  const type = n.type === kind && !left.length ? 'personal' : n.type;
  return { [one]: left[0] ?? null, [many]: left, type };
}

const noteLinksTo = (n: Note, kind: 'goal' | 'project' | 'task', gone: ReadonlySet<ID>): boolean => {
  const one = n[`${kind}Id`];
  return (!!one && gone.has(one)) || !!n[`${kind}Ids`]?.some((x) => gone.has(x));
};

/** Delete a project. Its tasks, notes and logged time are kept without it, unless `withTasks` is set. */
export async function deleteProject(id: ID, withTasks = false): Promise<HistoryEntry | null> {
  let name = '';
  return removeWithUndo(() => `delete project “${name}”`, [db.projects, db.tasks, db.goals, db.notes, db.timeEntries, db.feedback, db.meetings], async (r) => {
    const projects = await db.projects.toArray();
    const project = projects.find((p) => p.id === id);
    if (!project) return false;
    name = project.name;
    const gone = new Set([id]);
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    if (withTasks) await dropTasks(r, tasks);
    else await r.edit(db.tasks, tasks, () => ({ projectId: null }));
    await r.edit(db.goals, await db.goals.where('projectIds').equals(id).toArray(), (g) => ({ projectIds: g.projectIds.filter((x) => x !== id) }));
    // A project note without its project becomes a personal note (a task note stays with its task).
    await r.edit(db.notes, await db.notes.filter((n) => noteLinksTo(n, 'project', gone)).toArray(), (n) => unlinkNote(n, 'project', gone));
    await r.edit(db.timeEntries, await db.timeEntries.where('projectId').equals(id).toArray(), () => ({ projectId: null }));
    await r.edit(db.feedback, await db.feedback.where('project_id').equals(id).toArray(), () => ({ project_id: null }));
    await r.edit(db.meetings, await db.meetings.where('project_id').equals(id).toArray(), () => ({ project_id: null }));
    await r.edit(
      db.projects,
      projects.filter((p) => p.id !== id && (p.parentProjectId === id || p.dependsOn?.includes(id))),
      (p) => ({
        ...(p.parentProjectId === id ? { parentProjectId: null } : {}),
        ...(p.dependsOn?.includes(id) ? { dependsOn: p.dependsOn.filter((x) => x !== id) } : {}),
      }),
    );
    await r.drop(db.projects, [project]);
  });
}

/* -------------------------------------------------------------------------------- Tasks */

export function newTask(partial: Partial<Task> = {}): Task {
  const now = nowISO();
  const base: Task = {
    id: uid(),
    title: 'New task',
    description: '',
    status: 'todo',
    projectId: null,
    importance: 3,
    impact: 3,
    urgency: 2,
    priorityOverride: false,
    priority: 'medium',
    startDate: null,
    dueDate: null,
    dependencies: [],
    notes: '',
    tags: [],
    estimatedHours: 0,
    actualHours: 0,
    attachments: [],
    progress: 0,
    owner: getSettings().ownerName,
    milestone: false,
    inSprint: false,
    recurrence: null,
    order: Date.now(),
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
  return normaliseTask(base);
}

/**
 * Apply derived-field rules to a task, so status, progress and completion date always agree
 * however the task was changed (editor, table, board, a drop on the dock):
 *  - Done: progress 100% and a completion date. Leaving Done clears the date and steps progress back.
 *  - Moved back to Todo: progress 0%. Review: at least 90%. In progress from 100%: 50%.
 *  - Progress dragged to 100%: Done. Progress raised above 0 on a Todo task: In progress.
 */
export function normaliseTask(t: Task, previous?: Task): Task {
  const next: Task = { ...t, progress: Number.isFinite(Number(t.progress)) ? Number(t.progress) : previous?.progress ?? 0 };
  next.priority = effectivePriority(next);
  // A new task that already has progress starts in the column that says so.
  if (!previous && next.status === 'todo' && next.progress > 0) next.status = next.progress >= 100 ? 'done' : 'in_progress';
  const statusChanged = !!previous && previous.status !== next.status;
  const progressChanged = !!previous && previous.progress !== next.progress;
  if (!statusChanged && progressChanged) {
    if (next.progress >= 100 && next.status !== 'done') next.status = 'done';
    else if (next.progress > 0 && next.progress < 100 && next.status === 'todo') next.status = 'in_progress';
    else if (next.progress < 100 && next.status === 'done') next.status = next.progress > 0 ? 'in_progress' : 'todo';
  }
  if (next.status === 'done') {
    next.progress = 100;
    next.completedAt = next.completedAt ?? nowISO();
  } else {
    next.completedAt = null;
    if (statusChanged && !progressChanged) {
      if (next.status === 'todo') next.progress = 0;
      else if (next.status === 'review') next.progress = Math.max(90, next.progress === 100 ? 90 : next.progress);
      else if (next.status === 'in_progress' && next.progress >= 100) next.progress = 50;
    }
    if (next.progress >= 100) next.progress = 90;
  }
  next.estimatedHours = Math.min(MAX_ESTIMATE_HOURS, Math.max(0, Number(next.estimatedHours) || 0));
  // A start after the due date can't be drawn or planned: the start moves back to the due date.
  if (next.startDate && next.dueDate && next.startDate > next.dueDate) next.startDate = next.dueDate;
  next.actualHours = Math.max(0, Number(next.actualHours) || 0);
  next.progress = Math.max(0, Math.min(100, Math.round(next.progress)));
  return matchFraction(next);
}

/** Progress for a fresh copy of a task: nothing done yet, with its checklist and "of 320" kept. */
export function unstarted(t: Pick<Task, 'progressTarget' | 'subtasks'>): Pick<Task, 'progress' | 'progressCurrent' | 'progressTarget' | 'subtasks'> {
  return {
    progress: 0,
    // "12/320 pages" starts again at 0/320, not at nothing.
    progressCurrent: t.progressTarget ? 0 : null,
    progressTarget: t.progressTarget ?? null,
    subtasks: t.subtasks?.map((s) => ({ ...s, done: false })),
  };
}

/** Keep "20/100" in step with the percentage when the percentage was changed some other way (Done, a drop, a slider). */
function matchFraction<T extends { progress: number; progressCurrent?: number | null; progressTarget?: number | null }>(row: T): T {
  const { progressCurrent: current, progressTarget: target } = row;
  if (current == null || !target || !(target > 0)) return row;
  const shown = Math.max(0, Math.min(100, Math.round((current / target) * 100)));
  if (shown === row.progress) return row;
  const next = (row.progress / 100) * target;
  // Whole numbers where they give the same percentage ("4 of 12"), one decimal place where they do not.
  const whole = Math.round(next);
  return { ...row, progressCurrent: Math.round((whole / target) * 100) === row.progress ? whole : Math.round(next * 10) / 10 };
}

function nextOccurrence(task: Task): Task | null {
  const r = task.recurrence;
  if (!r) return null;
  const shift = (d: string | null): string | null => {
    const date = parseDate(d);
    if (!date) return null;
    const n = Math.max(1, r.interval);
    const moved = r.frequency === 'daily' ? addDays(date, n) : r.frequency === 'weekly' ? addWeeks(date, n) : addMonths(date, n);
    return toISODate(moved);
  };
  const due = shift(task.dueDate ?? toISODate(new Date()));
  if (r.until && due && due > r.until) return null;
  const now = nowISO();
  return newTask({
    ...task,
    ...unstarted(task),
    id: uid(),
    status: 'todo',
    repeatOf: task.id,
    actualHours: 0,
    completedAt: null,
    scheduledAt: null,
    scheduledMinutes: null,
    reminderAt: null,
    startDate: shift(task.startDate),
    dueDate: due,
    attachments: [],
    createdAt: now,
    updatedAt: now,
    order: Date.now(),
  });
}

/** The next repeat that finishing this task made, if nobody has started or changed it since. */
const untouchedRepeat = async (id: ID): Promise<Task | undefined> =>
  db.tasks.filter((t) => t.repeatOf === id && t.status === 'todo' && t.progress === 0 && t.updatedAt === t.createdAt).first();

export async function saveTask(t: Task): Promise<Task> {
  return (await commitTask(t.id, () => t))!.task;
}

/**
 * Write one task and everything that follows from it, as one change with one undo. The row is read
 * and written in the same transaction, so two quick edits can't overwrite each other.
 */
async function commitTask(id: ID, build: (current: Task | undefined) => Task | null): Promise<{ task: Task; entry: HistoryEntry } | null> {
  const moved: Moved = { tasks: [], projects: [] };
  const extra: RowChange[] = [];
  let finished = false;
  const saved = await db.transaction('rw', [db.tasks, db.projects, db.goals], async () => {
    const previous = await db.tasks.get(id);
    const wanted = build(previous);
    if (!wanted) return null;
    const next = normaliseTask({ ...wanted, updatedAt: nowISO() }, previous);
    // Joining a project or goal with no dates of its own: start with the project's or goal's dates.
    const parentChanged = !previous || (previous.projectId ?? null) !== (next.projectId ?? null) || (previous.goalId ?? null) !== (next.goalId ?? null);
    const datesUntouched = !previous || ((previous.startDate ?? null) === (next.startDate ?? null) && (previous.dueDate ?? null) === (next.dueDate ?? null));
    if (parentChanged && datesUntouched && ((!next.startDate && !next.dueDate) || previous?.datesFromParent)) {
      const dates = await parentDates(next);
      next.startDate = dates?.[0] ?? null;
      next.dueDate = dates?.[1] ?? null;
      next.datesFromParent = !!dates;
    } else if (!datesUntouched) next.datesFromParent = false;
    await db.tasks.put(next);
    // Work started or finished on a task: a project still marked Not started becomes Active.
    if (next.projectId && next.status !== 'todo' && (!previous || previous.status !== next.status)) {
      const project = await db.projects.get(next.projectId);
      if (project?.status === 'not_started') {
        const active: Project = { ...project, status: 'active', updatedAt: nowISO() };
        await db.projects.put(active);
        extra.push({ table: 'projects', before: project, after: active });
      }
    }
    if (next.status === 'done' && previous && previous.status !== 'done') {
      finished = true;
      const follow = next.recurrence && !(await untouchedRepeat(next.id)) ? nextOccurrence(next) : null;
      if (follow) {
        await db.tasks.put(follow);
        extra.push({ table: 'tasks', after: follow });
      }
    }
    // Ticked off by mistake: reopening it takes back the next repeat, so finishing it again makes one, not two.
    if (previous?.status === 'done' && next.status !== 'done' && next.recurrence) {
      const follow = await untouchedRepeat(next.id);
      if (follow) {
        await db.tasks.delete(follow.id);
        extra.push({ table: 'tasks', before: follow });
      }
    }
    // The task moved: move what comes after it by the same number of days.
    const days = previous ? dayShift(previous.dueDate ?? previous.startDate, next.dueDate ?? next.startDate) : 0;
    if (days && cascadeOn()) await shiftDependentTasks([next.id], days, new Set([next.id]), moved);
    return { previous, next };
  });
  if (!saved) return null;
  const { previous, next } = saved;
  announceMove(moved, next.title);
  const entry = recordRows(previous ? `edit task “${next.title}”` : `create task “${next.title}”`, [{ table: 'tasks', before: previous, after: next }, ...extra, ...(await movedRows(moved))]);
  if (finished) celebrate();
  return { task: next, entry };
}

/* ------------------------------------------------------------------- Moving dependent work */

/** Previous copies of everything a move changed, so it can be undone. */
export interface Moved {
  tasks: Task[];
  projects: Project[];
}

/** What a move changed, before and after, for the undo list. */
async function movedRows(moved: Moved): Promise<RowChange[]> {
  if (!moved.tasks.length && !moved.projects.length) return [];
  const tasks = await db.tasks.bulkGet(moved.tasks.map((t) => t.id));
  const projects = await db.projects.bulkGet(moved.projects.map((p) => p.id));
  return [
    ...moved.projects.map((before, i): RowChange => ({ table: 'projects', before, after: projects[i] })),
    ...moved.tasks.map((before, i): RowChange => ({ table: 'tasks', before, after: tasks[i] })),
  ];
}

const shiftISO = (d: string | null, days: number): string | null => {
  const date = parseDate(d);
  return date ? toISODate(addDays(date, days)) : d;
};

/** Whole days from `before` to `after`, or 0 when either is missing. */
export function dayShift(before: string | null | undefined, after: string | null | undefined): number {
  const a = parseDate(before);
  const b = parseDate(after);
  return a && b ? differenceInCalendarDays(b, a) : 0;
}

/**
 * Move every task that depends on `rootIds`, directly or through a chain, by `days`. Finished
 * tasks stay put (and so does what follows them); tasks without dates are passed through.
 */
async function shiftDependentTasks(rootIds: ID[], days: number, seen: Set<ID>, moved: Moved): Promise<void> {
  const all = await db.tasks.toArray();
  const after = new Map<ID, Task[]>();
  for (const t of all) for (const d of t.dependencies) after.set(d, [...(after.get(d) ?? []), t]);
  const queue = [...rootIds];
  const now = nowISO();
  while (queue.length) {
    for (const t of after.get(queue.shift()!) ?? []) {
      if (seen.has(t.id) || t.status === 'done') continue;
      seen.add(t.id);
      queue.push(t.id);
      if (!t.startDate && !t.dueDate) continue;
      moved.tasks.push(t);
      await db.tasks.put({ ...t, startDate: shiftISO(t.startDate, days), dueDate: shiftISO(t.dueDate, days), updatedAt: now });
    }
  }
}

/** Shift one project's open, dated tasks. */
async function shiftProjectTasks(projectId: ID, days: number, seen: Set<ID>, moved: Moved): Promise<void> {
  const now = nowISO();
  for (const t of await db.tasks.where('projectId').equals(projectId).toArray()) {
    if (seen.has(t.id) || t.status === 'done') continue;
    seen.add(t.id);
    if (!t.startDate && !t.dueDate) continue;
    moved.tasks.push(t);
    await db.tasks.put({ ...t, startDate: shiftISO(t.startDate, days), dueDate: shiftISO(t.dueDate, days), updatedAt: now });
  }
}

/**
 * Move a project and what depends on it.
 * - `self`: days to move the project's own dates (0 when they were already edited).
 * - `ownTasks`: days to move its open tasks.
 * - `after`: days to move the projects that start after it (with their tasks), and any tasks
 *   elsewhere that depend on moved tasks. Ignored when "Move dependent work together" is off.
 */
export async function moveProject(id: ID, opts: { self: number; ownTasks: number; after: number }): Promise<Moved> {
  const moved: Moved = { tasks: [], projects: [] };
  const follow = cascadeOn();
  await db.transaction('rw', [db.projects, db.tasks], async () => {
    const root = await db.projects.get(id);
    if (!root) return;
    const now = nowISO();
    const movedTasks = new Set<ID>();
    if (opts.self) {
      moved.projects.push(root);
      await db.projects.put({ ...root, startDate: shiftISO(root.startDate, opts.self), endDate: shiftISO(root.endDate, opts.self), updatedAt: now });
      // Tasks still on the project's own dates go with it, even when its other tasks stay put.
      if (!opts.ownTasks) {
        for (const t of await db.tasks.where('projectId').equals(id).toArray()) {
          if (!t.datesFromParent || t.status === 'done' || (t.startDate ?? null) !== (root.startDate ?? null) || (t.dueDate ?? null) !== (root.endDate ?? null)) continue;
          moved.tasks.push(t);
          await db.tasks.put({ ...t, startDate: shiftISO(t.startDate, opts.self), dueDate: shiftISO(t.dueDate, opts.self), updatedAt: now });
        }
      }
    }
    if (opts.ownTasks) await shiftProjectTasks(id, opts.ownTasks, movedTasks, moved);
    if (follow && opts.after) {
      const projects = await db.projects.toArray();
      const queue = [id];
      const seen = new Set([id]);
      while (queue.length) {
        const current = queue.shift()!;
        for (const p of projects.filter((x) => x.dependsOn?.includes(current))) {
          if (seen.has(p.id) || p.status === 'completed' || p.status === 'cancelled') continue;
          seen.add(p.id);
          queue.push(p.id);
          moved.projects.push(p);
          await db.projects.put({ ...p, startDate: shiftISO(p.startDate, opts.after), endDate: shiftISO(p.endDate, opts.after), updatedAt: now });
          await shiftProjectTasks(p.id, opts.after, movedTasks, moved);
        }
      }
    }
    // Task-level links that cross projects follow the tasks that moved.
    if (follow && movedTasks.size) {
      const byDays = opts.after || opts.ownTasks;
      await shiftDependentTasks([...movedTasks], byDays, movedTasks, moved);
    }
  });
  const rows = await movedRows(moved);
  if (rows.length) recordRows(`move “${(await db.projects.get(id))?.name ?? 'project'}”`, rows);
  return moved;
}

/**
 * Make tasks sequential: each one comes after the one before it in `ids`. Returns the previous
 * versions for Undo.
 */
export async function chainTasks(ids: ID[]): Promise<Task[]> {
  const before: Task[] = [];
  await db.transaction('rw', db.tasks, async () => {
    for (let i = 1; i < ids.length; i++) {
      const t = await db.tasks.get(ids[i]);
      if (!t || t.dependencies.includes(ids[i - 1])) continue;
      // Skip a link that would close a loop (the earlier task already waits for this one).
      const all = new Map((await db.tasks.toArray()).map((x) => [x.id, x.dependencies]));
      if (ids[i - 1] === t.id || upstreamOf(ids[i - 1], (x) => all.get(x)).has(t.id)) continue;
      before.push(t);
      await db.tasks.put({ ...t, dependencies: [...t.dependencies, ids[i - 1]], updatedAt: nowISO() });
    }
  });
  return before;
}

/** Put back everything a move changed. */
export async function undoMove(moved: Moved): Promise<void> {
  await db.transaction('rw', [db.projects, db.tasks], async () => {
    await db.tasks.bulkPut(moved.tasks);
    await db.projects.bulkPut(moved.projects);
  });
}

/** Tell the person what moved with it, with Undo. */
export function announceMove(moved: Moved, what: string): void {
  const t = moved.tasks.length;
  const p = moved.projects.length;
  if (!t && !p) return;
  const parts = [p ? `${p} project${p > 1 ? 's' : ''}` : '', t ? `${t} task${t > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
  toast(`Moved ${parts} that follow`, { description: `To keep them after ${what}.`, action: { label: 'Undo', onClick: () => void undoMove(moved) } });
}

/** Change some fields of a task. Returns the undo entry, for a message's Undo button (see `undoChange`). */
export async function updateTask(id: ID, changes: Partial<Task>): Promise<HistoryEntry | null> {
  // A task sits in one place: joining a project takes it out of the goal it was directly in.
  const patch = changes.projectId && !('goalId' in changes) ? { ...changes, goalId: null } : changes;
  return (await commitTask(id, (current) => (current ? { ...current, ...patch } : null)))?.entry ?? null;
}

/** An Undo button that puts back everything the change touched, not only the field that was clicked. */
export function undoChange(entry: HistoryEntry | null) {
  return { label: 'Undo', onClick: () => void (entry && undoEntry(entry)) };
}

/** Change several tasks as one step, so one Ctrl+Z puts them all back. */
export async function bulkUpdateTasks(ids: ID[], changes: Partial<Task> | ((t: Task) => Partial<Task>), label?: string): Promise<HistoryEntry | null> {
  return groupHistory(label ?? (ids.length === 1 ? 'edit task' : `edit ${ids.length} tasks`), async () => {
    for (const id of ids) {
      if (typeof changes !== 'function') await updateTask(id, changes);
      else {
        const t = await db.tasks.get(id);
        if (t) await updateTask(id, changes(t));
      }
    }
  });
}

/** Take tasks out inside a delete: nothing may still point at them (what waited for them, notes, logged time). */
async function dropTasks(r: Removal, tasks: Task[]): Promise<void> {
  const gone = new Set(tasks.map((t) => t.id));
  await r.edit(db.tasks, await db.tasks.filter((t) => !gone.has(t.id) && t.dependencies.some((d) => gone.has(d))).toArray(), (t) => ({ dependencies: t.dependencies.filter((d) => !gone.has(d)) }));
  await r.edit(db.notes, await db.notes.filter((n) => noteLinksTo(n, 'task', gone)).toArray(), (n) => unlinkNote(n, 'task', gone));
  await r.edit(db.timeEntries, await db.timeEntries.where('taskId').anyOf([...gone]).toArray(), () => ({ taskId: null }));
  await r.edit(db.tasks, await db.tasks.filter((t) => !gone.has(t.id) && !!t.repeatOf && gone.has(t.repeatOf)).toArray(), () => ({ repeatOf: null }));
  // The follow-up or action it was made from remembers that, so Team does not make the task again.
  await r.edit(db.feedback, await db.feedback.filter((f) => !!f.taskId && gone.has(f.taskId)).toArray(), () => ({ taskId: null, taskDeleted: true }));
  await r.edit(db.meetings, await db.meetings.filter((m) => m.action_items.some((a) => !!a.taskId && gone.has(a.taskId))).toArray(), (m) => ({
    action_items: m.action_items.map((a) => (a.taskId && gone.has(a.taskId) ? { ...a, taskId: null, taskDeleted: true } : a)),
  }));
  await r.drop(db.tasks, tasks);
}

/** Delete tasks. Tasks that waited for them no longer do; their notes and logged time are kept. */
export async function deleteTasks(ids: ID[]): Promise<HistoryEntry | null> {
  let label = '';
  return removeWithUndo(() => label, [db.tasks, db.notes, db.timeEntries, db.feedback, db.meetings], async (r) => {
    const tasks = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t);
    if (!tasks.length) return false;
    label = tasks.length === 1 ? `delete “${tasks[0].title}”` : `delete ${tasks.length} tasks`;
    await dropTasks(r, tasks);
  });
}

/** Reorder / move a task on the Kanban board. */
export async function moveTask(id: ID, status: Task['status'], order: number): Promise<void> {
  await updateTask(id, { status, order });
}

/* -------------------------------------------------------------------------------- Goals */

export function newGoal(partial: Partial<Goal> = {}): Goal {
  const now = nowISO();
  const category = partial.category ?? 'Career';
  return {
    id: uid(),
    title: 'New goal',
    description: '',
    category,
    targetDate: null,
    projectIds: [],
    color: categoryColor(category),
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export async function saveGoal(g: Goal): Promise<void> {
  const before = await db.goals.get(g.id);
  const next = { ...g, updatedAt: nowISO() };
  await db.goals.put(next);
  const span = (x: Goal): DatePair => (!x.ongoing && x.targetDate ? [x.startDate ?? null, x.targetDate] : [null, null]);
  const followed = before ? await followParentDates({ goalId: g.id }, span(before), span(next)) : [];
  recordRows(before ? `edit goal “${next.title}”` : `create goal “${next.title}”`, [{ table: 'goals', before, after: next }, ...followed]);
}

export async function updateGoal(id: ID, changes: Partial<Goal>): Promise<void> {
  const current = await db.goals.get(id);
  if (current) await saveGoal({ ...current, ...changes });
}

export async function reorderGoals(orderedIds: ID[]): Promise<void> {
  const all = await db.goals.toArray();
  const byId = new Map(all.map((g) => [g.id, g]));
  const before = all.map((g) => ({ ...g }));
  const now = nowISO();
  const updated: Goal[] = [];
  orderedIds.forEach((id, index) => {
    const g = byId.get(id);
    if (g) updated.push({ ...g, order: index, updatedAt: now });
  });
  await db.goals.bulkPut(updated);
  recordHistory({
    label: 'reorder goals',
    undo: async () => {
      await db.goals.bulkPut(before);
    },
    redo: async () => {
      await db.goals.bulkPut(updated);
    },
  });
}

/** Delete a goal. Its projects, tasks and notes are kept without it. */
export async function deleteGoal(id: ID): Promise<HistoryEntry | null> {
  let title = '';
  return removeWithUndo(() => `delete goal “${title}”`, [db.goals, db.tasks, db.notes, db.feedback, db.meetings], async (r) => {
    const goal = await db.goals.get(id);
    if (!goal) return false;
    title = goal.title;
    const gone = new Set([id]);
    await r.edit(db.tasks, await db.tasks.filter((t) => t.goalId === id).toArray(), () => ({ goalId: null }));
    await r.edit(db.notes, await db.notes.filter((n) => noteLinksTo(n, 'goal', gone)).toArray(), (n) => unlinkNote(n, 'goal', gone));
    await r.edit(db.feedback, await db.feedback.filter((f) => f.goal_id === id).toArray(), () => ({ goal_id: null }));
    await r.edit(db.meetings, await db.meetings.filter((m) => m.goal_id === id).toArray(), () => ({ goal_id: null }));
    await r.drop(db.goals, [goal]);
  });
}

/* -------------------------------------------------------------------------------- Notes */

export function newNote(partial: Partial<Note> = {}): Note {
  const now = nowISO();
  return {
    id: uid(),
    title: 'Untitled note',
    content: '',
    type: 'personal',
    projectId: null,
    taskId: null,
    tags: [],
    pinned: false,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export async function saveNote(n: Note): Promise<void> {
  const before = await db.notes.get(n.id);
  const next = { ...n, updatedAt: nowISO() };
  await db.notes.put(next);
  recordHistory({
    label: before ? `edit note “${next.title}”` : `create note “${next.title}”`,
    undo: async () => {
      if (before) await db.notes.put(before);
      else await db.notes.delete(next.id);
    },
    redo: async () => {
      await db.notes.put(next);
    },
  });
}

export async function deleteNote(id: ID): Promise<HistoryEntry | null> {
  let title = '';
  return removeWithUndo(() => `delete note “${title}”`, [db.notes], async (r) => {
    const note = await db.notes.get(id);
    if (!note) return false;
    title = note.title || 'Untitled note';
    await r.drop(db.notes, [note]);
  });
}

/* -------------------------------------------------------------------------- Time entries */

/** Record tracked time and add it to the task's actual hours. */
export async function logTime(entry: Omit<TimeEntry, 'id'>): Promise<void> {
  if (entry.minutes <= 0) return;
  await db.transaction('rw', [db.timeEntries, db.tasks], async () => {
    let projectId = entry.projectId;
    let taskId = entry.taskId;
    if (entry.taskId) {
      const task = await db.tasks.get(entry.taskId);
      if (task) {
        projectId = projectId ?? task.projectId;
        await db.tasks.put({
          ...task,
          actualHours: Math.round((task.actualHours + entry.minutes / 60) * 100) / 100,
          updatedAt: nowISO(),
        });
      } else {
        // The task was deleted while the timer ran: the time is still yours, without a link to nothing.
        taskId = null;
      }
    }
    await db.timeEntries.add({ ...entry, taskId, projectId, id: uid() });
  });
}

/** Delete logged time and take it off the task's actual hours. */
export async function deleteTimeEntry(id: ID): Promise<HistoryEntry | null> {
  return removeWithUndo('delete logged time', [db.timeEntries, db.tasks], async (r) => {
    const e = await db.timeEntries.get(id);
    if (!e) return false;
    const task = e.taskId ? await db.tasks.get(e.taskId) : undefined;
    if (task) await r.edit(db.tasks, [task], (t) => ({ actualHours: Math.max(0, Math.round((t.actualHours - e.minutes / 60) * 100) / 100) }));
    await r.drop(db.timeEntries, [e]);
  });
}

/* --------------------------------------------------------------------------- Saved views */

export async function saveView(v: SavedView): Promise<void> {
  await db.savedViews.put(v);
}

export async function deleteView(id: ID): Promise<HistoryEntry | null> {
  let name = '';
  return removeWithUndo(() => `delete saved filter “${name}”`, [db.savedViews], async (r) => {
    const view = await db.savedViews.get(id);
    if (!view) return false;
    name = view.name;
    await r.drop(db.savedViews, [view]);
  });
}

/* ------------------------------------------------------------------------------- Copying */

/** A fresh, unfinished copy of a task (new id, no time logged, not on My day). */
function freshCopy(t: Task, changes: Partial<Task>): Task {
  const now = nowISO();
  return normaliseTask({
    ...t,
    ...unstarted(t),
    id: uid(),
    status: 'todo',
    repeatOf: null,
    reminderAt: null,
    actualHours: 0,
    completedAt: null,
    scheduledAt: null,
    scheduledMinutes: null,
    order: Date.now(),
    createdAt: now,
    updatedAt: now,
    ...changes,
  });
}

/**
 * Copy tasks. Links between the copied tasks are kept between the copies; links to other tasks
 * stay as they are. `suffix` marks the copies (" (copy)") when they land next to the originals.
 */
export async function copyTasks(ids: ID[], opts: { suffix?: string; toProject?: ID } = {}): Promise<Task[]> {
  const originals = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t);
  const map = new Map(originals.map((t) => [t.id, uid()]));
  const copies = originals.map((t, i) =>
    freshCopy(t, {
      id: map.get(t.id)!,
      title: `${t.title}${opts.suffix ?? ' (copy)'}`,
      ...(opts.toProject ? { projectId: opts.toProject, goalId: null } : {}),
      dependencies: t.dependencies.map((d) => map.get(d) ?? d),
      order: Date.now() + i,
    }),
  );
  await db.tasks.bulkPut(copies);
  if (copies.length) {
    recordHistory({
      label: copies.length === 1 ? `copy “${copies[0].title}”` : `copy ${copies.length} tasks`,
      undo: async () => {
        await db.tasks.bulkDelete(copies.map((c) => c.id));
      },
      redo: async () => {
        await db.tasks.bulkPut(copies);
      },
    });
  }
  return copies;
}

/**
 * Copy a project with its tasks. Dates move by `shiftDays` (so the copy can start on a new date),
 * every task starts again as To do, and links between its tasks are kept between the copies.
 */
export async function copyProject(id: ID, opts: { name: string; shiftDays: number; includeDone: boolean }): Promise<Project | null> {
  const project = await db.projects.get(id);
  if (!project) return null;
  const shift = (d: string | null) => (d && opts.shiftDays ? toISODate(addDays(parseDate(d)!, opts.shiftDays)) : d);
  const now = nowISO();
  const copy: Project = {
    ...project,
    id: uid(),
    name: opts.name.trim() || `${project.name} (copy)`,
    status: 'planning',
    progress: 0,
    progressCurrent: project.progressTarget ? 0 : null,
    completedAt: null,
    reminderAt: null,
    startDate: shift(project.startDate),
    endDate: shift(project.endDate),
    recurrence: null,
    seriesId: null,
    dependsOn: [],
    createdAt: now,
    updatedAt: now,
  };
  const tasks = (await db.tasks.where('projectId').equals(id).toArray()).filter((t) => opts.includeDone || t.status !== 'done');
  const map = new Map(tasks.map((t) => [t.id, uid()]));
  const copies = tasks.map((t, i) =>
    freshCopy(t, {
      id: map.get(t.id)!,
      projectId: copy.id,
      startDate: shift(t.startDate),
      dueDate: shift(t.dueDate),
      dependencies: t.dependencies.filter((d) => map.has(d)).map((d) => map.get(d)!),
      order: t.order ?? Date.now() + i,
    }),
  );
  await db.transaction('rw', [db.projects, db.tasks], async () => {
    await db.projects.put(copy);
    await db.tasks.bulkPut(copies);
  });
  recordHistory({
    label: `copy project “${copy.name}”`,
    undo: async () => {
      await db.transaction('rw', [db.projects, db.tasks], async () => {
        await db.projects.delete(copy.id);
        await db.tasks.bulkDelete(copies.map((c) => c.id));
      });
    },
    redo: async () => {
      await db.transaction('rw', [db.projects, db.tasks], async () => {
        await db.projects.put(copy);
        await db.tasks.bulkPut(copies);
      });
    },
  });
  return copy;
}
