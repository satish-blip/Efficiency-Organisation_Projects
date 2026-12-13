/**
 * Write operations. Every mutation goes through here so derived fields (priority, progress,
 * completion timestamps, recurring follow-ups) stay consistent.
 */
import { addDays, addMonths, addWeeks } from 'date-fns';
import { db } from './database';
import type { Goal, ID, Note, Project, SavedView, Task, TimeEntry } from '@/types/models';
import { effectivePriority } from '@/lib/priority';
import { nowISO, parseDate, toISODate, uid } from '@/lib/utils';
import { PROJECT_COLORS } from '@/lib/constants';
import { getSettings } from '@/store/settings';

/* ----------------------------------------------------------------------------- Projects */

export function newProject(partial: Partial<Project> = {}): Project {
  const now = nowISO();
  return {
    id: uid(),
    name: 'Untitled project',
    description: '',
    category: 'Work',
    priority: 'medium',
    status: 'not_started',
    owner: getSettings().ownerName,
    startDate: toISODate(new Date()),
    endDate: null,
    progressMode: 'auto',
    progress: 0,
    budget: null,
    notes: '',
    tags: [],
    color: PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)],
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export async function saveProject(p: Project): Promise<Project> {
  const next = { ...p, updatedAt: nowISO() };
  await db.projects.put(next);
  return next;
}

export async function updateProject(id: ID, changes: Partial<Project>): Promise<void> {
  await db.projects.update(id, { ...changes, updatedAt: nowISO() });
}

/** Delete a project. Its tasks are kept as unassigned unless `withTasks` is set. */
export async function deleteProject(id: ID, withTasks = false): Promise<void> {
  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries], async () => {
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    if (withTasks) {
      await db.tasks.bulkDelete(tasks.map((t) => t.id));
    } else {
      await db.tasks.bulkPut(tasks.map((t) => ({ ...t, projectId: null })));
    }
    const goals = await db.goals.where('projectIds').equals(id).toArray();
    await db.goals.bulkPut(goals.map((g) => ({ ...g, projectIds: g.projectIds.filter((x) => x !== id) })));
    await db.notes.where('projectId').equals(id).modify({ projectId: null });
    await db.timeEntries.where('projectId').equals(id).modify({ projectId: null });
    await db.projects.delete(id);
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
    estimatedHours: 1,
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

/** Apply derived-field rules to a task. */
export function normaliseTask(t: Task, previous?: Task): Task {
  const next: Task = { ...t };
  next.priority = effectivePriority(next);
  if (next.status === 'done') {
    next.progress = 100;
    next.completedAt = next.completedAt ?? nowISO();
  } else {
    next.completedAt = null;
    if (previous?.status === 'done' && next.progress === 100) next.progress = 75;
  }
  next.estimatedHours = Math.max(0, Number(next.estimatedHours) || 0);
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
    actualHours: 0,
    completedAt: null,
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
  await db.transaction('rw', db.tasks, async () => {
    await db.tasks.put(next);
    if (next.status === 'done' && previous && previous.status !== 'done') {
      const follow = nextOccurrence(next);
      if (follow) await db.tasks.put(follow);
    }
  });
  return next;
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
  await db.transaction('rw', [db.tasks, db.notes, db.timeEntries], async () => {
    await db.tasks.bulkDelete(ids);
    const set = new Set(ids);
    const dependents = await db.tasks.filter((t) => t.dependencies.some((d) => set.has(d))).toArray();
    await db.tasks.bulkPut(dependents.map((t) => ({ ...t, dependencies: t.dependencies.filter((d) => !set.has(d)) })));
    await db.notes.where('taskId').anyOf(ids).modify({ taskId: null });
    await db.timeEntries.where('taskId').anyOf(ids).modify({ taskId: null });
  });
}

/** Reorder / move a task on the Kanban board. */
export async function moveTask(id: ID, status: Task['status'], order: number): Promise<void> {
  await updateTask(id, { status, order });
}

/* -------------------------------------------------------------------------------- Goals */

export function newGoal(partial: Partial<Goal> = {}): Goal {
  const now = nowISO();
  return {
    id: uid(),
    title: 'New goal',
    description: '',
    category: 'Career',
    targetDate: null,
    projectIds: [],
    color: PROJECT_COLORS[0],
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export async function saveGoal(g: Goal): Promise<void> {
  await db.goals.put({ ...g, updatedAt: nowISO() });
}

export async function deleteGoal(id: ID): Promise<void> {
  await db.goals.delete(id);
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
  await db.notes.put({ ...n, updatedAt: nowISO() });
}

export async function deleteNote(id: ID): Promise<void> {
  await db.notes.delete(id);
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
