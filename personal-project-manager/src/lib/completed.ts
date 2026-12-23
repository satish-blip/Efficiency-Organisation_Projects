/** The Completed view on Tasks: what was finished between two days, and the same list for Excel. */
import { addDays, differenceInCalendarDays, endOfMonth, endOfQuarter, endOfWeek, startOfMonth, startOfQuarter, startOfWeek, startOfYear, subMonths, subQuarters } from 'date-fns';
import type { Goal, ID, ISODate, Project, Task } from '@/types/models';
import { PRIORITY_META } from './constants';
import { doneDay, localDayOf } from './team';
import { parseDate, toISODate } from './utils';

export type CompletedRangeKey = 'this-week' | 'last-week' | 'this-month' | 'last-month' | 'this-quarter' | 'last-quarter' | 'this-year' | 'all' | 'custom';

export const COMPLETED_RANGES: { value: CompletedRangeKey; label: string }[] = [
  { value: 'this-week', label: 'This week' },
  { value: 'last-week', label: 'Last week' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'this-quarter', label: 'This quarter' },
  { value: 'last-quarter', label: 'Last quarter' },
  { value: 'this-year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Choose dates' },
];

/** First and last local day of a range, both included. Null means no limit on that side. */
export interface DayRange {
  from: ISODate | null;
  to: ISODate | null;
}

export function completedRange(key: CompletedRangeKey, custom: DayRange, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 1, now = new Date()): DayRange {
  const days = (from: Date, to: Date): DayRange => ({ from: toISODate(from), to: toISODate(to) });
  switch (key) {
    case 'this-week':
    case 'last-week': {
      const d = key === 'this-week' ? now : addDays(now, -7);
      return days(startOfWeek(d, { weekStartsOn }), endOfWeek(d, { weekStartsOn }));
    }
    case 'this-month':
    case 'last-month': {
      const d = key === 'this-month' ? now : subMonths(now, 1);
      return days(startOfMonth(d), endOfMonth(d));
    }
    case 'this-quarter':
    case 'last-quarter': {
      const d = key === 'this-quarter' ? now : subQuarters(now, 1);
      return days(startOfQuarter(d), endOfQuarter(d));
    }
    case 'this-year':
      return days(startOfYear(now), now);
    case 'custom':
      // Picked the wrong way round: read them the right way round.
      return custom.from && custom.to && custom.from > custom.to ? { from: custom.to, to: custom.from } : custom;
    default:
      return { from: null, to: null };
  }
}

export interface CompletedItem {
  task: Task;
  /** The local day it was finished; null for old imports that never recorded one. */
  day: ISODate | null;
  /** Days after the due date (0 = on time); null when it had no due date or no completion date. */
  lateDays: number | null;
}

/** Finished tasks in the range, newest first. Tasks with no completion date only show when the range has no limits. */
export function completedItems(tasks: Task[], range: DayRange, filter: { search?: string; projectId?: string } = {}): CompletedItem[] {
  const q = (filter.search ?? '').trim().toLowerCase();
  const out: CompletedItem[] = [];
  for (const task of tasks) {
    if (task.status !== 'done') continue;
    if (filter.projectId && (task.projectId ?? 'none') !== filter.projectId) continue;
    if (q && !`${task.title} ${task.description} ${task.tags.join(' ')}`.toLowerCase().includes(q)) continue;
    const day = doneDay(task);
    if (range.from && (!day || day < range.from)) continue;
    if (range.to && (!day || day > range.to)) continue;
    const done = parseDate(day);
    const due = parseDate(task.dueDate);
    out.push({ task, day, lateDays: done && due ? Math.max(0, differenceInCalendarDays(done, due)) : null });
  }
  return out.sort((a, b) => (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? '') || a.task.title.localeCompare(b.task.title));
}

/** The completion time for a day read from a spreadsheet: the known time when it is the same day, else noon. */
export function completedAtFromDay(day: ISODate | null, known: string | null): string | null {
  if (!day || localDayOf(known) === day) return known;
  const noon = new Date(`${day}T12:00:00`);
  return Number.isNaN(noon.getTime()) ? known : noon.toISOString();
}

export const onTimeLabel = (lateDays: number | null): string => (lateDays === null ? '' : lateDays === 0 ? 'On time' : `${lateDays} ${lateDays === 1 ? 'day' : 'days'} late`);

const COLUMNS = ['Completed', 'Task', 'Project', 'Goal', 'Assignee', 'Priority', 'Due', 'On time', 'Estimated hours', 'Actual hours', 'Tags', 'Description'];

/** Rows and columns for the spreadsheet. Dates are yyyy-MM-dd, which Excel reads as dates. Assignee needs Team mode. */
export function completedSheet(items: CompletedItem[], projects: Project[], goals: Goal[], nameOf?: (id: ID | null) => string): { columns: string[]; rows: Record<string, unknown>[] } {
  const project = new Map(projects.map((p) => [p.id, p.name]));
  const goal = new Map(goals.map((g) => [g.id, g.title]));
  return {
    columns: nameOf ? COLUMNS : COLUMNS.filter((c) => c !== 'Assignee'),
    rows: items.map(({ task: t, day, lateDays }) => ({
      Completed: day,
      Task: t.title,
      Project: t.projectId ? project.get(t.projectId) : '',
      Goal: t.goalId ? goal.get(t.goalId) : '',
      Assignee: nameOf?.(t.assigneeId ?? null),
      Priority: PRIORITY_META[t.priority].label,
      Due: t.dueDate,
      'On time': onTimeLabel(lateDays),
      'Estimated hours': t.estimatedHours,
      'Actual hours': t.actualHours,
      Tags: t.tags,
      Description: t.description,
    })),
  };
}
