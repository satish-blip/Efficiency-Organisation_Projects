/**
 * Derived metrics used by the dashboard, reports and analytics. All functions are pure.
 */
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  format,
  isWithinInterval,
  startOfDay,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  subWeeks,
} from 'date-fns';
import type { Goal, Priority, Project, ProjectStatus, Task, TimeEntry } from '@/types/models';
import { parseDate, round, sum } from './utils';

export interface Interval {
  start: Date;
  end: Date;
}

export type Period = 'week' | 'month' | 'quarter';

/**
 * One definition of an active project, used everywhere a count or list says "active": work that is
 * planned or under way (Planning, Active, Blocked, Waiting). Not started, On hold, Completed and
 * Cancelled projects are not active.
 */
export const ACTIVE_PROJECT_STATUSES: readonly ProjectStatus[] = ['planning', 'active', 'blocked', 'waiting'];
export const isActiveProject = (p: Pick<Project, 'status'>): boolean => ACTIVE_PROJECT_STATUSES.includes(p.status);

export function periodInterval(period: Period, anchor: Date, weekStartsOn: 0 | 1 = 1): Interval {
  if (period === 'week') return { start: startOfWeek(anchor, { weekStartsOn }), end: endOfWeek(anchor, { weekStartsOn }) };
  if (period === 'month') return { start: startOfMonth(anchor), end: endOfMonth(anchor) };
  return { start: startOfQuarter(anchor), end: endOfQuarter(anchor) };
}

export function inInterval(value: string | null | undefined, iv: Interval): boolean {
  const d = parseDate(value);
  return !!d && isWithinInterval(d, iv);
}

/** Auto progress = mean task progress; manual projects use their own figure. */
export function projectProgress(project: Project, tasks: Task[]): number {
  // A completed project is 100% done, whatever its tasks or manual figure say.
  if (project.status === 'completed') return 100;
  if (project.progressMode === 'manual') return project.progress;
  const own = tasks.filter((t) => t.projectId === project.id);
  if (own.length === 0) return project.progress;
  return Math.round(sum(own.map((t) => (t.status === 'done' ? 100 : t.progress))) / own.length);
}

export function projectProgressMap(projects: Project[], tasks: Task[]): Map<string, number> {
  return new Map(projects.map((p) => [p.id, projectProgress(p, tasks)]));
}

/**
 * Goal completion = mean progress of its linked projects (cancelled projects excluded). Tasks added
 * straight to the goal count as one more part, worth the share of them that is done.
 */
export function goalProgress(goal: Goal, projects: Project[], progress: Map<string, number>, tasks: Task[] = []): number {
  const parts = projects.filter((p) => goal.projectIds.includes(p.id) && p.status !== 'cancelled').map((p) => progress.get(p.id) ?? 0);
  const own = tasks.filter((t) => t.goalId === goal.id && !t.projectId);
  if (own.length) parts.push((own.filter((t) => t.status === 'done').length / own.length) * 100);
  if (parts.length === 0) return 0;
  return Math.round(sum(parts) / parts.length);
}

export function isOverdue(t: Task, today = startOfDay(new Date())): boolean {
  const d = parseDate(t.dueDate);
  return t.status !== 'done' && !!d && d < today;
}

export function isDueOn(t: Task, day: Date): boolean {
  const d = parseDate(t.dueDate);
  return !!d && d.toDateString() === day.toDateString();
}

export function hoursIn(entries: TimeEntry[], iv: Interval): number {
  return sum(entries.filter((e) => inInterval(e.start, iv)).map((e) => e.minutes)) / 60;
}

export interface DashboardStats {
  activeProjects: number;
  completedProjects: number;
  tasksThisWeek: number;
  overdue: number;
  upcoming: number;
  highPriority: number;
  completionRate: number;
  weeklyProgress: number;
  focusHours: number;
  trackedHours: number;
  productivityScore: number;
  completedThisWeek: number;
  plannedThisWeek: number;
}

/**
 * Productivity score (0–100):
 *   40% on-time completion rate of tasks finished this week
 * + 30% weekly progress (tasks completed ÷ tasks due this week)
 * + 30% focus hours vs. the weekly focus target (capped at 100%)
 *
 * Focus hours = Pomodoro sessions + timer sessions of 50 minutes or more.
 */
export function dashboardStats(
  projects: Project[],
  tasks: Task[],
  entries: TimeEntry[],
  weekStartsOn: 0 | 1,
  focusTarget: number,
): DashboardStats {
  const today = startOfDay(new Date());
  const week = periodInterval('week', today, weekStartsOn);
  const in14 = addDays(today, 14);
  const dueThisWeek = tasks.filter((t) => inInterval(t.dueDate, week));
  const completedThisWeek = tasks.filter((t) => t.status === 'done' && inInterval(t.completedAt, week));
  const onTime = completedThisWeek.filter((t) => {
    const due = parseDate(t.dueDate);
    const done = parseDate(t.completedAt);
    return !due || !done || startOfDay(done) <= due;
  });
  const plannedThisWeek = new Set([...dueThisWeek, ...completedThisWeek].map((t) => t.id)).size;
  const weeklyProgress = plannedThisWeek ? Math.round((completedThisWeek.length / plannedThisWeek) * 100) : 0;
  const allDone = tasks.filter((t) => t.status === 'done').length;
  const completionRate = tasks.length ? Math.round((allDone / tasks.length) * 100) : 0;
  const weekEntries = entries.filter((e) => inInterval(e.start, week));
  const trackedHours = round(sum(weekEntries.map((e) => e.minutes)) / 60, 1);
  // Focus hours: Pomodoro sessions plus uninterrupted timer sessions of 50+ minutes (deep work).
  const focusHours = round(sum(weekEntries.filter((e) => e.source === 'pomodoro' || e.minutes >= 50).map((e) => e.minutes)) / 60, 1);
  const onTimeRate = completedThisWeek.length ? onTime.length / completedThisWeek.length : 0;
  const focusRatio = focusTarget > 0 ? Math.min(1, focusHours / focusTarget) : 0;
  const productivityScore = Math.round(onTimeRate * 40 + (weeklyProgress / 100) * 30 + focusRatio * 30);

  return {
    activeProjects: projects.filter(isActiveProject).length,
    completedProjects: projects.filter((p) => p.status === 'completed').length,
    tasksThisWeek: dueThisWeek.length,
    overdue: tasks.filter((t) => isOverdue(t, today)).length,
    upcoming: tasks.filter((t) => {
      const d = parseDate(t.dueDate);
      return t.status !== 'done' && !!d && d >= today && d <= in14;
    }).length,
    highPriority: tasks.filter((t) => t.status !== 'done' && (t.priority === 'critical' || t.priority === 'high')).length,
    completionRate,
    weeklyProgress,
    focusHours,
    trackedHours,
    productivityScore,
    completedThisWeek: completedThisWeek.length,
    plannedThisWeek,
  };
}

export interface WeekBucket {
  label: string;
  start: Date;
  end: Date;
}

export function lastWeeks(n: number, weekStartsOn: 0 | 1 = 1): WeekBucket[] {
  const thisWeek = startOfWeek(new Date(), { weekStartsOn });
  return Array.from({ length: n }, (_, i) => {
    const start = subWeeks(thisWeek, n - 1 - i);
    return { start, end: endOfWeek(start, { weekStartsOn }), label: format(start, 'd MMM') };
  });
}

export function completedPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  return weeks.map((w) => tasks.filter((t) => t.status === 'done' && inInterval(t.completedAt, w)).length);
}

export function createdPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  return weeks.map((w) => tasks.filter((t) => inInterval(t.createdAt, w)).length);
}

/** Velocity in estimated hours delivered per week. */
export function velocityPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  return weeks.map((w) =>
    round(sum(tasks.filter((t) => t.status === 'done' && inInterval(t.completedAt, w)).map((t) => t.estimatedHours)), 1),
  );
}

export function hoursPerWeek(entries: TimeEntry[], weeks: WeekBucket[]): number[] {
  return weeks.map((w) => round(hoursIn(entries, w), 1));
}

export function priorityDistribution(tasks: Task[]): Record<Priority, number> {
  const out: Record<Priority, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  tasks.filter((t) => t.status !== 'done').forEach((t) => (out[t.priority] += 1));
  return out;
}

export function timeByProject(entries: TimeEntry[], projects: Project[], iv?: Interval): { label: string; hours: number; color: string }[] {
  const byId = new Map<string, number>();
  entries
    .filter((e) => !iv || inInterval(e.start, iv))
    .forEach((e) => byId.set(e.projectId ?? 'none', (byId.get(e.projectId ?? 'none') ?? 0) + e.minutes / 60));
  return Array.from(byId.entries())
    .map(([id, hours]) => {
      const p = projects.find((x) => x.id === id);
      return { label: p?.name ?? 'Unassigned', hours: round(hours, 1), color: p?.color ?? '#8b8d98' };
    })
    .sort((a, b) => b.hours - a.hours);
}

export function timeByCategory(entries: TimeEntry[], projects: Project[], iv?: Interval): { label: string; hours: number }[] {
  const map = new Map<string, number>();
  entries
    .filter((e) => !iv || inInterval(e.start, iv))
    .forEach((e) => {
      const cat = projects.find((p) => p.id === e.projectId)?.category ?? 'Unassigned';
      map.set(cat, (map.get(cat) ?? 0) + e.minutes / 60);
    });
  return Array.from(map.entries())
    .map(([label, hours]) => ({ label, hours: round(hours, 1) }))
    .sort((a, b) => b.hours - a.hours);
}

export function dailyHours(entries: TimeEntry[], iv: Interval): { label: string; date: Date; hours: number }[] {
  return eachDayOfInterval(iv).map((d) => ({
    date: d,
    label: format(d, 'EEE d'),
    hours: round(hoursIn(entries, { start: startOfDay(d), end: addDays(startOfDay(d), 1) }), 2),
  }));
}

/**
 * Burndown of remaining work (estimated hours) across an interval, with the ideal line.
 *
 * Scope is fixed at the start of the window: every task in `tasks` that was not already finished
 * before the window began. Each one burns down on the day it is completed, so the line only falls
 * (or rises back if a task is reopened). Work added during the window does not push it upward.
 */
export function burndown(tasks: Task[], iv: Interval): { labels: string[]; actual: (number | null)[]; ideal: number[]; scope: number } {
  const days = eachDayOfInterval(iv);
  const today = startOfDay(new Date());
  const doneOn = (t: Task) => (t.status === 'done' ? parseDate(t.completedAt) : null);
  const inScope = tasks.filter((t) => {
    const d = doneOn(t);
    return !d || startOfDay(d) >= startOfDay(iv.start);
  });
  const scope = round(sum(inScope.map((t) => t.estimatedHours)), 1);
  const remainingAt = (day: Date) => {
    const end = addDays(startOfDay(day), 1);
    return sum(inScope.filter((t) => {
      const d = doneOn(t);
      return !(d && d < end);
    }).map((t) => t.estimatedHours));
  };
  const actual = days.map((d) => (d <= today ? round(remainingAt(d), 1) : null));
  const ideal = days.map((_, i) => round(scope - (scope * i) / Math.max(1, days.length - 1), 1));
  return { labels: days.map((d) => format(d, 'd MMM')), actual, ideal, scope };
}

export function plannedVsActual(projects: Project[], tasks: Task[]): { project: Project; planned: number; actual: number; variance: number }[] {
  return projects
    .map((p) => {
      const own = tasks.filter((t) => t.projectId === p.id);
      const planned = round(sum(own.map((t) => t.estimatedHours)), 1);
      const actual = round(sum(own.map((t) => t.actualHours)), 1);
      return { project: p, planned, actual, variance: round(actual - planned, 1) };
    })
    .filter((r) => r.planned > 0 || r.actual > 0);
}
