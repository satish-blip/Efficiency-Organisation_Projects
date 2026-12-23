/** What goes into an exported .ics file. Pure, so it is unit-tested directly. */
import { addDays, differenceInCalendarDays } from 'date-fns';
import type { Goal, Project, Task } from '@/types/models';
import type { IcsOutEvent } from './ics';
import { resolveRoutineDay, ROUTINE_CATEGORIES, type ActiveRoutineConfig, type RoutineTemplate } from './routines';
import { parseDate, slotMinutes, toISODate } from './utils';

export type IcsRange = 'today' | 'month' | 'all';

export interface IcsExportOptions {
  /** Tasks placed at a time on Today. */
  timeblocks: boolean;
  /** Milestones, and project and goal deadlines. */
  deadlines: boolean;
  /** Due dates of ordinary tasks. */
  taskDates: boolean;
  /** Blocks of the active routine, for today or the next four weeks. */
  routine: boolean;
  range: IcsRange;
}

export const DEFAULT_ICS_EXPORT: IcsExportOptions = { timeblocks: true, deadlines: true, taskDates: false, routine: false, range: 'month' };

/** Days covered by "next 4 weeks". */
const MONTH_DAYS = 28;

export function collectIcsEvents(
  data: { tasks: readonly Task[]; projects: readonly Project[]; goals: readonly Goal[]; routine?: RoutineTemplate; routineConfig?: ActiveRoutineConfig | null },
  options: IcsExportOptions,
  now: Date,
): IcsOutEvent[] {
  const today = toISODate(now);
  const last = options.range === 'today' ? today : options.range === 'month' ? toISODate(addDays(now, MONTH_DAYS - 1)) : '9999-12-31';
  const inRange = (day: string | null | undefined): day is string => !!day && day <= last && (options.range === 'all' || day >= today);
  const out: IcsOutEvent[] = [];

  for (const t of data.tasks) {
    if (options.timeblocks && t.scheduledAt && inRange(t.scheduledAt.slice(0, 10))) {
      const start = new Date(`${t.scheduledAt.slice(0, 16)}:00`);
      if (!Number.isNaN(start.getTime())) out.push({ uid: `block-${t.id}`, title: t.title, start, end: new Date(start.getTime() + slotMinutes(t) * 60_000), category: 'Focus' });
    }
    if (t.status === 'done' || !inRange(t.dueDate)) continue;
    if (t.milestone ? options.deadlines : options.taskDates) {
      out.push({ uid: `due-${t.id}`, title: t.milestone ? `Milestone: ${t.title}` : `Due: ${t.title}`, start: t.dueDate, category: t.milestone ? 'Milestone' : 'Task', free: true });
    }
  }
  if (options.deadlines) {
    for (const p of data.projects) {
      if (p.status !== 'completed' && p.status !== 'cancelled' && inRange(p.endDate)) out.push({ uid: `project-${p.id}`, title: `Project deadline: ${p.name}`, start: p.endDate, category: 'Deadline', free: true });
    }
    for (const g of data.goals) if (inRange(g.targetDate)) out.push({ uid: `goal-${g.id}`, title: `Goal target: ${g.title}`, start: g.targetDate, category: 'Goal', free: true });
  }
  if (options.routine && data.routine && data.routineConfig) {
    const days = options.range === 'today' ? 1 : differenceInCalendarDays(addDays(now, MONTH_DAYS), now);
    for (let i = 0; i < days; i++) {
      const day = toISODate(addDays(now, i));
      const base = parseDate(day)!;
      for (const x of resolveRoutineDay(data.routine, base, data.routineConfig).blocks) {
        if (!x.enabled || x.category === 'sleep') continue;
        const at = (min: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate(), Math.floor(min / 60), min % 60);
        // Routine blocks are a guide, so they never mark the person as busy.
        out.push({ uid: `routine-${day}-${x.startMin}`, title: `${ROUTINE_CATEGORIES[x.category].label}: ${x.activity}`, start: at(x.startMin), end: at(x.endMin), category: 'Routine', free: true });
      }
    }
  }
  return out;
}
