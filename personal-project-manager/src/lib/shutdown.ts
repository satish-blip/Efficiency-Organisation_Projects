/** Evening shutdown: what the four steps show and change. Pure functions, unit-tested directly. */
import { addDays } from 'date-fns';
import type { Note, Task, TimeEntry } from '@/types/models';
import { doneDay, localDayOf } from './team';
import { parseDate, toISODate } from './utils';

export const DAILY_REVIEW_TAG = 'daily-review';

export const nextDay = (day: string): string => toISODate(addDays(parseDate(day)!, 1));

/** Tasks finished on a local day, latest first. */
export const completedOn = (tasks: readonly Task[], day: string): Task[] =>
  tasks.filter((t) => t.status === 'done' && doneDay(t) === day).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));

/** Open tasks placed on Today for this day or an earlier one, in time order. */
export const unfinishedOn = (tasks: readonly Task[], day: string): Task[] =>
  tasks.filter((t) => t.status !== 'done' && !!t.scheduledAt && t.scheduledAt.slice(0, 10) <= day).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));

export type RollTo = 'tomorrow' | 'tray';

/**
 * Move an unfinished task on. Tomorrow keeps its time of day, and a due date that has been reached
 * moves along so the task does not start tomorrow overdue. The tray only clears its time slot.
 */
export function rollChanges(task: Pick<Task, 'scheduledAt' | 'dueDate'>, day: string, to: RollTo): Partial<Task> {
  if (to === 'tray') return { scheduledAt: null };
  const tomorrow = nextDay(day);
  return {
    scheduledAt: `${tomorrow}T${task.scheduledAt?.slice(11, 16) || '09:00'}`,
    ...(task.dueDate && task.dueDate <= day ? { dueDate: tomorrow } : {}),
  };
}

/** Projects worked on that day: tasks finished or planned, and time tracked. */
export function activeProjectIds(tasks: readonly Task[], entries: readonly TimeEntry[], day: string): string[] {
  const ids = new Set<string>();
  for (const t of tasks) if (t.projectId && (t.scheduledAt?.startsWith(day) || (t.status === 'done' && doneDay(t) === day))) ids.add(t.projectId);
  for (const e of entries) if (e.projectId && localDayOf(e.start) === day) ids.add(e.projectId);
  return [...ids];
}

export interface Reflection {
  well: string;
  tomorrow: string;
}

const WELL = '**What went well**';
const TOMORROW = '**For tomorrow**';

export const writeReflection = (r: Reflection): string => `${WELL}\n\n${r.well.trim()}\n\n${TOMORROW}\n\n${r.tomorrow.trim()}\n`;

/** Read a review back. Anything the person added around the two headings is kept, never dropped. */
export function readReflection(content: string): Reflection {
  const at = content.indexOf(TOMORROW);
  const first = (at < 0 ? content : content.slice(0, at)).replace(WELL, '').trim();
  return { well: first, tomorrow: at < 0 ? '' : content.slice(at + TOMORROW.length).trim() };
}

/** The day's review note, if there is one already. */
export const reviewNoteFor = (notes: readonly Note[], title: string): Note | undefined => notes.find((n) => n.title === title && n.tags.includes(DAILY_REVIEW_TAG));
