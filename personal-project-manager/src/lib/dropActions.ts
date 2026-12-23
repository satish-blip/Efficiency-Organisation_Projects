import { getNoteLinks, noteLinkPatch } from '@/lib/noteLinks';
import { addDays, nextMonday } from 'date-fns';
import { db } from '@/db/database';
import { bulkUpdateTasks, saveGoal, saveNote, undoChange, updateProject, updateTask } from '@/db/repository';
import { groupHistory } from '@/store/history';
import { celebrate } from '@/lib/confetti';
import { busyOn } from '@/lib/externalCalendars';
import { atOf, clock, findFreeSlot, lengthOf } from '@/lib/dayPlan';
import { parseDate, toISODate } from '@/lib/utils';
import { toast } from '@/store/toast';
import { startPomodoro } from '@/store/timer';
import { navigate } from '@/hooks/useRoute';
import type { ID, ProjectStatus, Task, TaskStatus } from '@/types/models';
import { PROJECT_STATUS_META, TASK_STATUS_META } from '@/lib/constants';

/**
 * What happens when something is dropped somewhere. Every action says what it did and offers Undo,
 * so a drop in the wrong place costs one click.
 */

async function changeTask(id: ID, changes: Partial<Task>, title: (t: Task) => string, description?: string) {
  const before = await db.tasks.get(id);
  if (!before) return;
  const entry = await updateTask(id, changes);
  toast(title(before), { description: description ?? before.title, action: undoChange(entry) });
}

export async function moveTaskToProject(taskId: ID, projectId: ID | null) {
  const project = projectId ? await db.projects.get(projectId) : null;
  const task = await db.tasks.get(taskId);
  if (!task || task.projectId === projectId) return;
  await changeTask(taskId, { projectId }, () => (project ? `Moved to ${project.name}` : 'Taken out of its project'));
}

export type DueWhen = 'today' | 'tomorrow' | 'next-week' | 'none';

/** Give a task a new due date (its start moves with it, keeping the same length). */
export async function setTaskDue(taskId: ID, when: DueWhen) {
  const task = await db.tasks.get(taskId);
  if (!task) return;
  const today = new Date();
  const target = when === 'today' ? today : when === 'tomorrow' ? addDays(today, 1) : when === 'next-week' ? nextMonday(today) : null;
  const due = target ? toISODate(target) : null;
  const changes: Partial<Task> = { dueDate: due };
  const oldDue = parseDate(task.dueDate);
  const oldStart = parseDate(task.startDate);
  if (due && oldStart) {
    const span = oldDue ? Math.max(0, Math.round((oldDue.getTime() - oldStart.getTime()) / 86_400_000)) : 0;
    changes.startDate = toISODate(addDays(target!, -span));
  }
  const label = { today: 'Due today', tomorrow: 'Due tomorrow', 'next-week': 'Due next Monday', none: 'Date cleared' }[when];
  await changeTask(taskId, changes, () => label);
}

export async function setTaskDueOn(taskId: ID, date: string) {
  const task = await db.tasks.get(taskId);
  if (!task || task.dueDate === date) return;
  const oldDue = parseDate(task.dueDate);
  const oldStart = parseDate(task.startDate);
  const changes: Partial<Task> = { dueDate: date };
  if (oldStart) {
    const span = oldDue ? Math.max(0, Math.round((oldDue.getTime() - oldStart.getTime()) / 86_400_000)) : 0;
    changes.startDate = toISODate(addDays(parseDate(date)!, -span));
  }
  await changeTask(taskId, changes, () => `Due ${parseDate(date)!.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`);
}

export async function setTaskStatus(taskId: ID, status: TaskStatus) {
  const task = await db.tasks.get(taskId);
  if (!task || task.status === status) return;
  await changeTask(taskId, { status, ...(status === 'done' ? { progress: 100 } : {}) }, () => (status === 'done' ? 'Done' : `Moved to ${TASK_STATUS_META[status].label}`));
}

export async function setTaskField(taskId: ID, changes: Partial<Task>, title: string) {
  await changeTask(taskId, changes, () => title);
}

/** Start a focus session on a task and open Focus mode. */
export function focusOn(taskId: ID) {
  startPomodoro(taskId);
  navigate('focus');
}

/** Put a task on Today's schedule, in the next free slot. */
export async function planToday(taskId: ID) {
  const task = await db.tasks.get(taskId);
  if (!task) return;
  const day = toISODate(new Date());
  const all = await db.tasks.toArray();
  const slot = findFreeSlot(all, day, task, new Date(), await busyOn(day));
  if (!slot) return void toast('No free time left today', { description: 'Open Today to fit it in by hand.' });
  await changeTask(
    taskId,
    { scheduledAt: atOf(day, slot.start), ...(slot.length < lengthOf(task) ? { scheduledMinutes: slot.length } : {}) },
    () => `Planned today at ${clock(slot.start)}`,
  );
}

export async function linkNoteToProject(noteId: ID, projectId: ID) {
  const note = await db.notes.get(noteId);
  const project = await db.projects.get(projectId);
  if (!note || !project) return;
  const links = getNoteLinks(note);
  if (links.projectIds.includes(projectId)) return void toast(`Already linked to ${project.name}`);
  const before = { ...note };
  // Added to what the note is already about; nothing it is linked to is lost.
  await saveNote({ ...note, ...noteLinkPatch({ ...links, projectIds: [...links.projectIds, projectId] }) });
  toast(`Note linked to ${project.name}`, { description: note.title, action: { label: 'Undo', onClick: () => void saveNote(before) } });
}

export async function linkNoteToTask(noteId: ID, taskId: ID) {
  const note = await db.notes.get(noteId);
  const task = await db.tasks.get(taskId);
  if (!note || !task) return;
  const links = getNoteLinks(note);
  if (links.taskIds.includes(taskId)) return void toast('Already linked to this task');
  const before = { ...note };
  await saveNote({ ...note, ...noteLinkPatch({ ...links, taskIds: [...links.taskIds, taskId], projectIds: task.projectId ? [...links.projectIds, task.projectId] : links.projectIds }) });
  toast('Note linked to task', { description: task.title, action: { label: 'Undo', onClick: () => void saveNote(before) } });
}

/** Link a project to a goal; with `fromGoalId`, move it from that goal. */
export async function linkProjectToGoal(projectId: ID, goalId: ID, fromGoalId?: ID | null) {
  const goal = await db.goals.get(goalId);
  const project = await db.projects.get(projectId);
  if (!goal || !project || fromGoalId === goalId) return;
  const from = fromGoalId ? await db.goals.get(fromGoalId) : undefined;
  if (goal.projectIds.includes(projectId) && !from) return void toast(`Already part of ${goal.title}`);
  const entry = await groupHistory(`link “${project.name}” to “${goal.title}”`, async () => {
    await saveGoal({ ...goal, projectIds: [...new Set([...goal.projectIds, projectId])] });
    if (from) await saveGoal({ ...from, projectIds: from.projectIds.filter((x) => x !== projectId) });
  });
  toast(from ? `Moved to ${goal.title}` : `Linked to ${goal.title}`, {
    description: project.name,
    action: undoChange(entry),
  });
}

export async function unlinkProjectFromGoal(projectId: ID, goalId: ID) {
  const goal = await db.goals.get(goalId);
  if (!goal || !goal.projectIds.includes(projectId)) return;
  await saveGoal({ ...goal, projectIds: goal.projectIds.filter((x) => x !== projectId) });
  toast(`Removed from ${goal.title}`, { action: { label: 'Undo', onClick: () => void saveGoal(goal) } });
}

/** One task comes after another (drawn as an arrow on the timeline). */
export async function addTaskDependency(taskId: ID, dependsOnId: ID) {
  if (taskId === dependsOnId) return;
  const task = await db.tasks.get(taskId);
  const before = await db.tasks.get(dependsOnId);
  if (!task || !before) return;
  if (task.dependencies.includes(dependsOnId)) return void toast('Already linked', { description: `${task.title} comes after ${before.title}.` });
  // Refuse a loop: the earlier task must not already (indirectly) wait for this one.
  const all = new Map((await db.tasks.toArray()).map((t) => [t.id, t]));
  const stack = [...before.dependencies];
  const seen = new Set<ID>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return void toast('That would make a loop', { tone: 'error', description: `${before.title} already comes after ${task.title}.` });
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(all.get(id)?.dependencies ?? []));
  }
  await changeTask(taskId, { dependencies: [...task.dependencies, dependsOnId] }, () => 'Linked', `${task.title} now comes after ${before.title}.`);
}

export async function setProjectStatus(projectId: ID, status: ProjectStatus) {
  const project = await db.projects.get(projectId);
  if (!project || project.status === status) return;
  await updateProject(projectId, { status });
  if (status === 'completed') celebrate();
  const open = status === 'completed' ? (await db.tasks.where('projectId').equals(projectId).toArray()).filter((t) => t.status !== 'done').length : 0;
  toast(`${PROJECT_STATUS_META[status].label}`, {
    description: open ? `${project.name} · ${open} open task${open > 1 ? 's' : ''} left as they are` : project.name,
    action: { label: 'Undo', onClick: () => void updateProject(projectId, { status: project.status, progress: project.progress }) },
  });
}

/** One project starts after another (moving the earlier one moves this one). */
export async function addProjectDependency(projectId: ID, afterId: ID) {
  if (projectId === afterId) return;
  const project = await db.projects.get(projectId);
  const before = await db.projects.get(afterId);
  if (!project || !before) return;
  const deps = project.dependsOn ?? [];
  if (deps.includes(afterId)) return void toast('Already linked', { description: `${project.name} starts after ${before.name}.` });
  const all = new Map((await db.projects.toArray()).map((p) => [p.id, p]));
  const stack = [...(before.dependsOn ?? [])];
  const seen = new Set<ID>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === projectId) return void toast('That would make a loop', { tone: 'error', description: `${before.name} already starts after ${project.name}.` });
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(all.get(id)?.dependsOn ?? []));
  }
  await updateProject(projectId, { dependsOn: [...deps, afterId] });
  toast('Linked', { description: `${project.name} now starts after ${before.name}.`, action: { label: 'Undo', onClick: () => void updateProject(projectId, { dependsOn: deps }) } });
}

/** Plan several tasks on today's My day, in order, each in the next free slot. */
export async function planManyToday(ids: ID[]) {
  const day = toISODate(new Date());
  const all = await db.tasks.toArray();
  const working = new Map(all.map((t) => [t.id, t]));
  const blocked = await busyOn(day);
  const plans = new Map<ID, Partial<Task>>();
  for (const id of ids) {
    const t = working.get(id);
    if (!t || t.scheduledAt?.startsWith(day)) continue;
    const slot = findFreeSlot([...working.values()], day, t, new Date(), blocked);
    if (!slot) break;
    const next = { ...t, scheduledAt: atOf(day, slot.start), ...(slot.length < lengthOf(t) ? { scheduledMinutes: slot.length } : {}) };
    working.set(id, next);
    plans.set(id, { scheduledAt: next.scheduledAt, scheduledMinutes: next.scheduledMinutes ?? t.scheduledMinutes ?? null });
  }
  const placed = plans.size;
  if (!placed) return void toast('Nothing new to plan', { description: 'They are already planned today, or today is full.' });
  const entry = await bulkUpdateTasks([...plans.keys()], (t) => plans.get(t.id)!, `plan ${placed} task${placed > 1 ? 's' : ''} today`);
  toast(`Planned ${placed} task${placed > 1 ? 's' : ''} today`, {
    tone: 'success',
    description: placed < ids.length ? 'The rest did not fit in today.' : undefined,
    action: undoChange(entry),
  });
}
