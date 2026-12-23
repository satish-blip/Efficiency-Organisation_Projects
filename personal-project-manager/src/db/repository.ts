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
import { recordHistory } from '@/store/history';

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
  return next;
}

export async function saveProject(p: Project): Promise<Project> {
  const before = await db.projects.get(p.id);
  const next = normaliseProject({ ...p, updatedAt: nowISO() });
  await db.projects.put(next);
  recordHistory({
    label: before ? `edit project “${next.name}”` : `create project “${next.name}”`,
    undo: async () => {
      if (before) await db.projects.put(before);
      else await db.projects.delete(next.id);
    },
    redo: async () => {
      await db.projects.put(next);
    },
  });
  if (before) await followParentDates({ projectId: p.id }, [before.startDate, before.endDate], [next.startDate, next.endDate]);
  return next;
}

export async function updateProject(id: ID, changes: Partial<Project>): Promise<void> {
  const current = await db.projects.get(id);
  if (!current) return;
  const next = normaliseProject({ ...current, ...changes, updatedAt: nowISO() });
  await db.projects.put(next);
  await followParentDates({ projectId: id }, [current.startDate, current.endDate], [next.startDate, next.endDate]);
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
export async function followParentDates(parent: { projectId?: ID; goalId?: ID }, before: DatePair, after: DatePair): Promise<number> {
  if ((before[0] ?? null) === (after[0] ?? null) && (before[1] ?? null) === (after[1] ?? null)) return 0;
  const list = parent.projectId ? await db.tasks.where('projectId').equals(parent.projectId).toArray() : (await db.tasks.toArray()).filter((t) => t.goalId === parent.goalId && !t.projectId);
  let n = 0;
  for (const t of list) {
    if (!t.datesFromParent || t.status === 'done') continue;
    if ((t.startDate ?? null) !== (before[0] ?? null) || (t.dueDate ?? null) !== (before[1] ?? null)) continue;
    await db.tasks.put(normaliseTask({ ...t, startDate: after[0] ?? null, dueDate: after[1] ?? null, updatedAt: nowISO() }, t));
    n++;
  }
  return n;
}

/** Everything a project delete changes, so Undo can put it back exactly. */
export interface ProjectDeletion {
  project: Project;
  tasks: Task[];
  goals: Goal[];
  notes: Note[];
  timeEntries: TimeEntry[];
  dependents: Project[];
}

/** Delete a project. Its tasks are kept as unassigned unless `withTasks` is set. Returns what Undo needs. */
export async function deleteProject(id: ID, withTasks = false): Promise<ProjectDeletion | null> {
  let snapshot: ProjectDeletion | null = null;
  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries, db.feedback, db.meetings], async () => {
    const project = await db.projects.get(id);
    if (!project) return;
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    const goals = await db.goals.where('projectIds').equals(id).toArray();
    const notes = (await db.notes.toArray()).filter((n) => n.projectId === id || n.projectIds?.includes(id));
    const timeEntries = await db.timeEntries.where('projectId').equals(id).toArray();
    const dependents = (await db.projects.toArray()).filter((p) => p.dependsOn?.includes(id));
    const fb = await db.feedback.where('project_id').equals(id).toArray();
    const mt = await db.meetings.where('project_id').equals(id).toArray();
    snapshot = { project, tasks, goals, notes, timeEntries, dependents };
    if (withTasks) {
      await db.tasks.bulkDelete(tasks.map((t) => t.id));
    } else {
      await db.tasks.bulkPut(tasks.map((t) => ({ ...t, projectId: null })));
    }
    await db.goals.bulkPut(goals.map((g) => ({ ...g, projectIds: g.projectIds.filter((x) => x !== id) })));
    // A project note without its project becomes a personal note (a task note stays with its task).
    await db.notes.bulkPut(
      notes.map((n) => {
        const nextPids = (n.projectIds ?? []).filter((x) => x !== id);
        return { ...n, projectId: nextPids[0] ?? null, projectIds: nextPids, type: n.type === 'project' && !nextPids.length ? 'personal' : n.type };
      }),
    );
    await db.timeEntries.bulkPut(timeEntries.map((e) => ({ ...e, projectId: null })));
    await db.projects.bulkPut(dependents.map((p) => ({ ...p, dependsOn: p.dependsOn!.filter((x) => x !== id) })));
    if (fb.length) await db.feedback.bulkPut(fb.map((f) => ({ ...f, project_id: null })));
    if (mt.length) await db.meetings.bulkPut(mt.map((m) => ({ ...m, project_id: null })));
    await db.projects.where('parentProjectId').equals(id).modify({ parentProjectId: null }).catch(async () => {
      const children = (await db.projects.toArray()).filter((p) => p.parentProjectId === id);
      for (const c of children) await db.projects.update(c.id, { parentProjectId: null });
    });
    await db.projects.delete(id);
  });
  const snap = snapshot as ProjectDeletion | null;
  if (snap) {
    recordHistory({
      label: `delete project “${snap.project.name}”`,
      undo: async () => restoreProject(snap),
      redo: async () => {
        await deleteProject(snap.project.id, withTasks);
      },
    });
  }
  return snap;
}

/** Undo a project delete. */
export async function restoreProject(s: ProjectDeletion): Promise<void> {
  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries], async () => {
    await db.projects.bulkPut([s.project, ...s.dependents]);
    await db.tasks.bulkPut(s.tasks);
    await db.goals.bulkPut(s.goals);
    await db.notes.bulkPut(s.notes);
    await db.timeEntries.bulkPut(s.timeEntries);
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
  const next: Task = { ...t };
  next.priority = effectivePriority(next);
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
  return next;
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
  return newTask({
    ...task,
    id: uid(),
    status: 'todo',
    progress: 0,
    progressCurrent: null,
    progressTarget: null,
    actualHours: 0,
    completedAt: null,
    scheduledAt: null,
    scheduledMinutes: null,
    reminderAt: null,
    subtasks: task.subtasks?.map((s) => ({ ...s, done: false })),
    startDate: shift(task.startDate),
    dueDate: due,
    attachments: [],
    createdAt: nowISO(),
    order: Date.now(),
  });
}

export async function saveTask(t: Task): Promise<Task> {
  const previous = await db.tasks.get(t.id);
  const next = normaliseTask({ ...t, updatedAt: nowISO() }, previous);
  // Joining a project or goal with no dates of its own: start with the project's or goal's dates.
  const parentChanged = !previous || (previous.projectId ?? null) !== (next.projectId ?? null) || (previous.goalId ?? null) !== (next.goalId ?? null);
  const datesUntouched = !previous || ((previous.startDate ?? null) === (next.startDate ?? null) && (previous.dueDate ?? null) === (next.dueDate ?? null));
  if (parentChanged && datesUntouched && ((!next.startDate && !next.dueDate) || previous?.datesFromParent)) {
    const dates = await parentDates(next);
    next.startDate = dates?.[0] ?? null;
    next.dueDate = dates?.[1] ?? null;
    next.datesFromParent = !!dates;
  } else if (!datesUntouched) next.datesFromParent = false;
  const moved: Moved = { tasks: [], projects: [] };
  let finished = false;
  await db.transaction('rw', [db.tasks, db.projects], async () => {
    await db.tasks.put(next);
    // Work started or finished on a task: a project still marked Not started becomes Active.
    if (next.projectId && next.status !== 'todo' && (!previous || previous.status !== next.status)) {
      const project = await db.projects.get(next.projectId);
      if (project?.status === 'not_started') await db.projects.put({ ...project, status: 'active', updatedAt: nowISO() });
    }
    if (next.status === 'done' && previous && previous.status !== 'done') {
      finished = true;
      const follow = nextOccurrence(next);
      if (follow) await db.tasks.put(follow);
    }
    // The task moved: move what comes after it by the same number of days.
    const days = previous ? dayShift(previous.dueDate ?? previous.startDate, next.dueDate ?? next.startDate) : 0;
    if (days && cascadeOn()) await shiftDependentTasks([next.id], days, new Set([next.id]), moved);
  });
  announceMove(moved, next.title);
  recordHistory({
    label: previous ? `edit task “${next.title}”` : `create task “${next.title}”`,
    undo: async () => {
      if (previous) await db.tasks.put(previous);
      else await db.tasks.delete(next.id);
    },
    redo: async () => {
      await db.tasks.put(next);
    },
  });
  if (finished) celebrate();
  return next;
}

/* ------------------------------------------------------------------- Moving dependent work */

/** Previous copies of everything a move changed, so it can be undone. */
export interface Moved {
  tasks: Task[];
  projects: Project[];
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

export async function updateTask(id: ID, changes: Partial<Task>): Promise<void> {
  const current = await db.tasks.get(id);
  if (!current) return;
  await saveTask({ ...current, ...changes });
}

export async function bulkUpdateTasks(ids: ID[], changes: Partial<Task>): Promise<void> {
  for (const id of ids) await updateTask(id, changes);
}

export async function deleteTasks(ids: ID[]): Promise<void> {
  const deleted = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t);
  await db.transaction('rw', [db.tasks, db.notes, db.timeEntries], async () => {
    await db.tasks.bulkDelete(ids);
    const set = new Set(ids);
    const dependents = await db.tasks.filter((t) => t.dependencies.some((d) => set.has(d))).toArray();
    await db.tasks.bulkPut(dependents.map((t) => ({ ...t, dependencies: t.dependencies.filter((d) => !set.has(d)) })));
    const affectedNotes = (await db.notes.toArray()).filter((n) => (n.taskId && set.has(n.taskId)) || n.taskIds?.some((x) => set.has(x)));
    if (affectedNotes.length) {
      await db.notes.bulkPut(
        affectedNotes.map((n) => {
          const nextTids = (n.taskIds ?? []).filter((x) => !set.has(x));
          const nextTaskId = nextTids[0] ?? null;
          return { ...n, taskId: nextTaskId, taskIds: nextTids, type: n.type === 'task' && !nextTaskId ? 'personal' : n.type };
        }),
      );
    }
    await db.timeEntries.where('taskId').anyOf(ids).modify({ taskId: null });
  });
  if (deleted.length) {
    recordHistory({
      label: deleted.length === 1 ? `delete “${deleted[0].title}”` : `delete ${deleted.length} tasks`,
      undo: async () => {
        await db.tasks.bulkPut(deleted);
      },
      redo: async () => {
        await db.tasks.bulkDelete(deleted.map((t) => t.id));
      },
    });
  }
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
  recordHistory({
    label: before ? `edit goal “${next.title}”` : `create goal “${next.title}”`,
    undo: async () => {
      if (before) await db.goals.put(before);
      else await db.goals.delete(next.id);
    },
    redo: async () => {
      await db.goals.put(next);
    },
  });
  const span = (x: Goal): DatePair => (!x.ongoing && x.targetDate ? [x.startDate ?? null, x.targetDate] : [null, null]);
  if (before) await followParentDates({ goalId: g.id }, span(before), span(g));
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

export async function deleteGoal(id: ID): Promise<void> {
  const before = await db.goals.get(id);
  await db.transaction('rw', [db.goals, db.tasks, db.notes], async () => {
    await db.goals.delete(id);
    const gTasks = (await db.tasks.toArray()).filter((t) => t.goalId === id);
    if (gTasks.length) await db.tasks.bulkPut(gTasks.map((t) => ({ ...t, goalId: null })));
    const gNotes = (await db.notes.toArray()).filter((n) => n.goalId === id || n.goalIds?.includes(id));
    if (gNotes.length) {
      await db.notes.bulkPut(
        gNotes.map((n) => {
          const nextGids = (n.goalIds ?? []).filter((x) => x !== id);
          return { ...n, goalId: nextGids[0] ?? null, goalIds: nextGids, type: n.type === 'goal' && !nextGids.length ? 'personal' : n.type };
        }),
      );
    }
  });
  if (before) {
    recordHistory({
      label: `delete goal “${before.title}”`,
      undo: async () => {
        await db.goals.put(before);
      },
      redo: async () => {
        await db.goals.delete(before.id);
      },
    });
  }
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

export async function deleteNote(id: ID): Promise<void> {
  const before = await db.notes.get(id);
  await db.notes.delete(id);
  if (before) {
    recordHistory({
      label: `delete note “${before.title}”`,
      undo: async () => {
        await db.notes.put(before);
      },
      redo: async () => {
        await db.notes.delete(before.id);
      },
    });
  }
}

/* -------------------------------------------------------------------------- Time entries */

/** Record tracked time and add it to the task's actual hours. */
export async function logTime(entry: Omit<TimeEntry, 'id'>): Promise<void> {
  if (entry.minutes <= 0) return;
  await db.transaction('rw', [db.timeEntries, db.tasks], async () => {
    let projectId = entry.projectId;
    if (entry.taskId) {
      const task = await db.tasks.get(entry.taskId);
      if (task) {
        projectId = projectId ?? task.projectId;
        await db.tasks.put({
          ...task,
          actualHours: Math.round((task.actualHours + entry.minutes / 60) * 100) / 100,
          updatedAt: nowISO(),
        });
      }
    }
    await db.timeEntries.add({ ...entry, projectId, id: uid() });
  });
}

export async function deleteTimeEntry(id: ID): Promise<void> {
  await db.transaction('rw', [db.timeEntries, db.tasks], async () => {
    const e = await db.timeEntries.get(id);
    if (!e) return;
    if (e.taskId) {
      const task = await db.tasks.get(e.taskId);
      if (task) {
        await db.tasks.put({ ...task, actualHours: Math.max(0, Math.round((task.actualHours - e.minutes / 60) * 100) / 100) });
      }
    }
    await db.timeEntries.delete(id);
  });
}

/* --------------------------------------------------------------------------- Saved views */

export async function saveView(v: SavedView): Promise<void> {
  await db.savedViews.put(v);
}

export async function deleteView(id: ID): Promise<void> {
  await db.savedViews.delete(id);
}

/* ------------------------------------------------------------------------------- Copying */

/** A fresh, unfinished copy of a task (new id, no time logged, not on My day). */
function freshCopy(t: Task, changes: Partial<Task>): Task {
  const now = nowISO();
  return normaliseTask({
    ...t,
    id: uid(),
    status: 'todo',
    progress: 0,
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
export async function copyTasks(ids: ID[], opts: { suffix?: string } = {}): Promise<Task[]> {
  const originals = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t);
  const map = new Map(originals.map((t) => [t.id, uid()]));
  const copies = originals.map((t, i) =>
    freshCopy(t, {
      id: map.get(t.id)!,
      title: `${t.title}${opts.suffix ?? ' (copy)'}`,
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
    progress: project.progressMode === 'manual' ? 0 : project.progress,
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
