/**
 * Repeating projects: set a project up once (weekly, monthly, quarterly or yearly) and SS
 * creates the next period's project for you, with the tasks copied and their dates moved on.
 *
 * Only the newest project of a series carries `recurrence`. `runProjectRecurrences` runs at
 * start-up, hourly and whenever the app comes back into view, and creates every period that is
 * due (catching up on periods missed while the app was closed).
 */
import { addMonths, addWeeks, addYears, differenceInCalendarDays, format, getQuarter, startOfMonth, startOfQuarter, startOfWeek, startOfYear, subDays } from 'date-fns';
import { db } from '@/db/database';
import { newTask, unstarted } from '@/db/repository';
import { nowISO, parseDate, toISODate, uid } from '@/lib/utils';
import type { ID, ISODate, Project, ProjectFrequency, ProjectRecurrence, Task } from '@/types/models';

export const FREQUENCY_LABEL: Record<ProjectFrequency, { adjective: string; noun: string }> = {
  weekly: { adjective: 'Weekly', noun: 'week' },
  monthly: { adjective: 'Monthly', noun: 'month' },
  quarterly: { adjective: 'Quarterly', noun: 'quarter' },
  yearly: { adjective: 'Yearly', noun: 'year' },
};

/** Safety limit on how many missed periods one run creates for a series. */
const MAX_CATCH_UP = 24;

export function addPeriods(date: Date, frequency: ProjectFrequency, n: number): Date {
  switch (frequency) {
    case 'weekly':
      return addWeeks(date, n);
    case 'monthly':
      return addMonths(date, n);
    case 'quarterly':
      return addMonths(date, 3 * n);
    case 'yearly':
      return addYears(date, n);
  }
}

/** Start of the calendar period that contains `date` (weeks start on Monday). */
export function startOfPeriod(date: Date, frequency: ProjectFrequency): Date {
  switch (frequency) {
    case 'weekly':
      return startOfWeek(date, { weekStartsOn: 1 });
    case 'monthly':
      return startOfMonth(date);
    case 'quarterly':
      return startOfQuarter(date);
    case 'yearly':
      return startOfYear(date);
  }
}

/** Human label for the period that starts on `date`, e.g. "Jan 2027", "Q1 2027". */
export function periodLabel(date: Date, frequency: ProjectFrequency): string {
  switch (frequency) {
    case 'weekly':
      return `Week of ${format(date, 'd MMM yyyy')}`;
    case 'monthly':
      return format(date, 'MMM yyyy');
    case 'quarterly':
      return `Q${getQuarter(date)} ${format(date, 'yyyy')}`;
    case 'yearly':
      return format(date, 'yyyy');
  }
}

export function seriesName(baseName: string, start: Date, frequency: ProjectFrequency): string {
  return `${baseName.trim()} · ${periodLabel(start, frequency)}`;
}

/** Strip a trailing " · <period>" label so editing a series project shows its plain name. */
export function stripPeriodLabel(name: string): string {
  const i = name.lastIndexOf(' · ');
  return i > 0 ? name.slice(0, i) : name;
}

export function defaultRecurrence(project: Pick<Project, 'name' | 'startDate'>, frequency: ProjectFrequency = 'monthly'): ProjectRecurrence {
  const start = parseDate(project.startDate) ?? startOfPeriod(new Date(), frequency);
  return { frequency, baseName: stripPeriodLabel(project.name), anchorDate: toISODate(start), occurrence: 0, leadDays: 0, until: null };
}

/** Start date of the period after the one this project covers. */
export function nextPeriodStart(r: ProjectRecurrence): Date {
  return addPeriods(parseDate(r.anchorDate)!, r.frequency, r.occurrence + 1);
}

/** The date on which the next period's project will be created, or null if the series has ended. */
export function nextCreationDate(r: ProjectRecurrence): Date | null {
  const start = nextPeriodStart(r);
  if (r.until && toISODate(start) > r.until) return null;
  return subDays(start, Math.max(0, r.leadDays));
}

/** How many periods are already due for this schedule (they are created as soon as it is saved). */
export function periodsDue(r: ProjectRecurrence, today: Date = new Date()): number {
  let n = 0;
  for (let k = r; n < MAX_CATCH_UP; k = { ...k, occurrence: k.occurrence + 1 }) {
    const due = nextCreationDate(k);
    if (!due || differenceInCalendarDays(today, due) < 0) break;
    n++;
  }
  return n;
}

function shiftDate(value: ISODate | null, frequency: ProjectFrequency): ISODate | null {
  const d = parseDate(value);
  return d ? toISODate(addPeriods(d, frequency, 1)) : null;
}

/**
 * Create the next period's project from `projectId` (which must carry a recurrence) and hand the
 * schedule over to it. Returns the new project, or null when the series has ended.
 */
export async function createNextPeriod(projectId: ID, today: Date = new Date()): Promise<Project | null> {
  return db.transaction('rw', [db.projects, db.tasks, db.goals], async () => {
    const prev = await db.projects.get(projectId);
    const r = prev?.recurrence;
    if (!prev || !r) return null;
    const start = nextPeriodStart(r);
    if (r.until && toISODate(start) > r.until) return null;

    const prevStart = parseDate(prev.startDate);
    const prevEnd = parseDate(prev.endDate);
    // Keep the project's length (e.g. a 10-day close inside each month); without an end date, fill the period.
    const end = prevStart && prevEnd ? addPeriods(prevEnd, r.frequency, 1) : subDays(addPeriods(start, r.frequency, 1), 1);
    const seriesId = prev.seriesId ?? prev.id;
    const now = nowISO();
    const startedYet = differenceInCalendarDays(today, start) >= 0;

    const next: Project = {
      ...prev,
      id: uid(),
      name: seriesName(r.baseName, start, r.frequency),
      status: startedYet ? 'active' : 'not_started',
      startDate: toISODate(start),
      endDate: toISODate(end),
      progress: 0,
      progressCurrent: prev.progressTarget ? 0 : null,
      completedAt: null,
      reminderAt: null,
      recurrence: { ...r, occurrence: r.occurrence + 1 },
      seriesId,
      createdAt: now,
      updatedAt: now,
    };

    const oldTasks = await db.tasks.where('projectId').equals(prev.id).toArray();
    const idMap = new Map(oldTasks.map((t) => [t.id, uid()]));
    const order = Date.now();
    const tasks: Task[] = oldTasks.map((t, i) =>
      newTask({
        ...t,
        ...unstarted(t),
        id: idMap.get(t.id)!,
        projectId: next.id,
        status: 'todo',
        repeatOf: null,
        scheduledAt: null,
        scheduledMinutes: null,
        reminderAt: null,
        actualHours: 0,
        completedAt: null,
        inSprint: false,
        // The project repeats as a whole, so a task's own repeat would double up inside it.
        recurrence: null,
        startDate: shiftDate(t.startDate, r.frequency),
        dueDate: shiftDate(t.dueDate, r.frequency),
        dependencies: t.dependencies.filter((d) => idMap.has(d)).map((d) => idMap.get(d)!),
        order: order + i,
        createdAt: now,
        updatedAt: now,
      }),
    );

    await db.projects.put(next);
    await db.projects.put({ ...prev, recurrence: null, seriesId, updatedAt: now });
    await db.tasks.bulkPut(tasks);
    const goals = await db.goals.where('projectIds').equals(prev.id).toArray();
    await db.goals.bulkPut(goals.map((g) => ({ ...g, projectIds: [...g.projectIds, next.id], updatedAt: now })));
    return next;
  });
}

let running: Promise<Project[]> | null = null;

/** Create every period that is due across all repeating projects. Safe to call often. */
export function runProjectRecurrences(today: Date = new Date()): Promise<Project[]> {
  running ??= (async () => {
    const created: Project[] = [];
    try {
      const repeating = (await db.projects.toArray()).filter((p) => p.recurrence);
      for (const p of repeating) {
        let current: Project | null = p;
        for (let i = 0; current?.recurrence && i < MAX_CATCH_UP; i++) {
          const due = nextCreationDate(current.recurrence);
          if (!due || differenceInCalendarDays(today, due) < 0) break;
          current = await createNextPeriod(current.id, today);
          if (current) created.push(current);
        }
      }
    } finally {
      running = null;
    }
    return created;
  })();
  return running;
}
