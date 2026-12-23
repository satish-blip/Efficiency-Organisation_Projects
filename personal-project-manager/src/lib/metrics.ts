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
import { homeKey, taskHome, type TaskHome } from './taskHome';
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

/** Individual task completion percentage (done = 100%, otherwise clamped 0..100). */
export function taskCompletion(t: Pick<Task, 'status' | 'progress'>): number {
  return t.status === 'done' ? 100 : Math.min(100, Math.max(0, Number(t.progress) || 0));
}

/** Auto progress = mean task progress; manual projects use their own figure. */
export function projectProgress(project: Project, tasks: Task[]): number {
  // A completed project is 100% done, whatever its tasks or manual figure say.
  if (project.status === 'completed') return 100;
  if (project.progressMode === 'manual') return project.progress;
  const own = tasks.filter((t) => t.projectId === project.id);
  if (own.length === 0) return project.progress;
  return Math.round(sum(own.map(taskCompletion)) / own.length);
}

export function projectProgressMap(projects: Project[], tasks: Task[]): Map<string, number> {
  // Single O(T) pass to group task progress by projectId, avoiding O(P × T) scans.
  const agg = new Map<string, { sum: number; count: number }>();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (!t.projectId) continue;
    const prev = agg.get(t.projectId);
    const val = taskCompletion(t);
    if (prev) {
      prev.sum += val;
      prev.count += 1;
    } else {
      agg.set(t.projectId, { sum: val, count: 1 });
    }
  }
  const out = new Map<string, number>();
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    if (p.status === 'completed') out.set(p.id, 100);
    else if (p.progressMode === 'manual') out.set(p.id, p.progress);
    else {
      const a = agg.get(p.id);
      out.set(p.id, a ? Math.round(a.sum / a.count) : p.progress);
    }
  }
  // Roll up non-cancelled sub-projects into their parent auto-progress project.
  const childrenByParent = new Map<string, Project[]>();
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    if (p.parentProjectId && p.status !== 'cancelled') {
      const arr = childrenByParent.get(p.parentProjectId);
      if (arr) arr.push(p);
      else childrenByParent.set(p.parentProjectId, [p]);
    }
  }
  // Children first, so any depth of nesting adds up whatever order the projects are listed in.
  // `open` marks projects still being worked out: a parent loop (damaged data) stops there.
  const byId = new Map(projects.map((p) => [p.id, p]));
  const done = new Set<string>();
  const open = new Set<string>();
  for (const root of projects) {
    const stack = [root.id];
    while (stack.length) {
      const id = stack[stack.length - 1];
      const p = byId.get(id)!;
      const kids = childrenByParent.get(id) ?? [];
      if (!done.has(id) && !open.has(id)) {
        open.add(id);
        const waiting = kids.filter((k) => !done.has(k.id) && !open.has(k.id));
        if (waiting.length) {
          for (const k of waiting) stack.push(k.id);
          continue;
        }
      }
      stack.pop();
      if (done.has(id)) continue;
      done.add(id);
      open.delete(id);
      if (!kids.length || p.status === 'completed' || p.progressMode === 'manual') continue;
      const a = agg.get(id);
      const total = (a?.sum ?? 0) + sum(kids.map((k) => out.get(k.id) ?? 0));
      out.set(id, Math.round(total / ((a?.count ?? 0) + kids.length)));
    }
  }
  return out;
}

/**
 * Goal completion = mean % completion across its linked non-cancelled projects and its direct tasks
 * (using each task's partial % progress, not binary 0%/100%).
 */
export function goalProgress(goal: Goal, projects: Project[], progress: Map<string, number>, tasks: Task[] = []): number {
  const linked = new Map(projects.filter((p) => goal.projectIds.includes(p.id) && p.status !== 'cancelled').map((p) => [p.id, p]));
  const parentOf = linked.size ? new Map(projects.map((p) => [p.id, p.parentProjectId])) : null;
  /** A linked sub-project is already part of its linked parent's figure: counting both would weigh it twice. */
  const insideLinked = (id: string): boolean => {
    const seen = new Set([id]);
    for (let up = parentOf!.get(id); up && !seen.has(up); up = parentOf!.get(up)) {
      if (linked.has(up)) return true;
      seen.add(up);
    }
    return false;
  };
  const parts = [...linked.keys()].filter((id) => !insideLinked(id)).map((id) => progress.get(id) ?? 0);
  const own = tasks.filter((t) => t.goalId === goal.id && !t.projectId);
  for (const t of own) parts.push(taskCompletion(t));
  if (parts.length === 0) return 0;
  return Math.round(sum(parts) / parts.length);
}

/** Every goal's completion in one pass over the tasks. */
export function goalProgressMap(goals: Goal[], projects: Project[], progress: Map<string, number>, tasks: Task[]): Map<string, number> {
  const own = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.goalId || t.projectId) continue;
    const list = own.get(t.goalId);
    if (list) list.push(t);
    else own.set(t.goalId, [t]);
  }
  return new Map(goals.map((g) => [g.id, goalProgress(g, projects, progress, own.get(g.id) ?? [])]));
}

/** Past its due date. Something due today is not late yet, whatever the time in `now`. */
export function isOverdue(t: Task, now = new Date()): boolean {
  const d = parseDate(t.dueDate);
  return t.status !== 'done' && !!d && d < startOfDay(now);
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

function bucketIndex(value: string | null | undefined, weeks: WeekBucket[]): number {
  if (!weeks.length) return -1;
  const d = parseDate(value);
  if (!d) return -1;
  const t = d.getTime();
  const start0 = weeks[0].start.getTime();
  const endLast = weeks[weeks.length - 1].end.getTime();
  if (t < start0 || t > endLast) return -1;
  // Weeks are contiguous 7-day intervals; check estimated index first and adjust for DST.
  const approx = Math.min(weeks.length - 1, Math.max(0, Math.floor((t - start0) / (7 * 86_400_000))));
  for (let idx = Math.max(0, approx - 1); idx <= Math.min(weeks.length - 1, approx + 1); idx++) {
    if (t >= weeks[idx].start.getTime() && t <= weeks[idx].end.getTime()) return idx;
  }
  return -1;
}

export function completedPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  const out = new Array<number>(weeks.length).fill(0);
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.status !== 'done') continue;
    const idx = bucketIndex(t.completedAt, weeks);
    if (idx >= 0) out[idx] += 1;
  }
  return out;
}

export function createdPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  const out = new Array<number>(weeks.length).fill(0);
  for (let i = 0; i < tasks.length; i++) {
    const idx = bucketIndex(tasks[i].createdAt, weeks);
    if (idx >= 0) out[idx] += 1;
  }
  return out;
}

/** Velocity in estimated hours delivered per week. */
export function velocityPerWeek(tasks: Task[], weeks: WeekBucket[]): number[] {
  const out = new Array<number>(weeks.length).fill(0);
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.status !== 'done') continue;
    const idx = bucketIndex(t.completedAt, weeks);
    if (idx >= 0) out[idx] += t.estimatedHours;
  }
  return out.map((v) => round(v, 1));
}

export function hoursPerWeek(entries: TimeEntry[], weeks: WeekBucket[]): number[] {
  const out = new Array<number>(weeks.length).fill(0);
  for (let i = 0; i < entries.length; i++) {
    const idx = bucketIndex(entries[i].start, weeks);
    if (idx >= 0) out[idx] += entries[i].minutes / 60;
  }
  return out.map((v) => round(v, 1));
}

export function priorityDistribution(tasks: Task[]): Record<Priority, number> {
  const out: Record<Priority, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  tasks.filter((t) => t.status !== 'done').forEach((t) => (out[t.priority] += 1));
  return out;
}

/** Finds what a time entry was spent on: its project, else where its task sits (a goal counts). */
export function entryHomes(projects: Project[], goals: Goal[], tasks: Task[]): (e: TimeEntry) => TaskHome | undefined {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  return (e) => {
    const task = e.taskId ? taskById.get(e.taskId) : undefined;
    return taskHome({ projectId: e.projectId ?? task?.projectId ?? null, goalId: task?.goalId }, projectById, goalById);
  };
}

export function timeByProject(entries: TimeEntry[], projects: Project[], iv?: Interval, homeOf = entryHomes(projects, [], [])): { id: string; label: string; hours: number; color: string }[] {
  const homes = new Map<string, TaskHome | undefined>();
  const byId = new Map<string, number>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (iv && !inInterval(e.start, iv)) continue;
    const home = homeOf(e);
    const k = homeKey(home);
    homes.set(k, home);
    byId.set(k, (byId.get(k) ?? 0) + e.minutes / 60);
  }
  return Array.from(byId.entries())
    .map(([id, hours]) => {
      const home = homes.get(id);
      return { id, label: home?.label ?? 'Unassigned', hours: round(hours, 1), color: home?.color ?? '#8b8d98' };
    })
    .sort((a, b) => b.hours - a.hours);
}

export function timeByCategory(entries: TimeEntry[], projects: Project[], iv?: Interval, homeOf = entryHomes(projects, [], [])): { label: string; hours: number }[] {
  const map = new Map<string, number>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (iv && !inInterval(e.start, iv)) continue;
    const cat = homeOf(e)?.category ?? 'Unassigned';
    map.set(cat, (map.get(cat) ?? 0) + e.minutes / 60);
  }
  return Array.from(map.entries())
    .map(([label, hours]) => ({ label, hours: round(hours, 1) }))
    .sort((a, b) => b.hours - a.hours);
}

export function dailyHours(entries: TimeEntry[], iv: Interval): { label: string; date: Date; hours: number }[] {
  const byDay = new Map<string, number>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const d = parseDate(e.start);
    if (!d || !isWithinInterval(d, iv)) continue;
    const key = format(d, 'yyyy-MM-dd');
    byDay.set(key, (byDay.get(key) ?? 0) + e.minutes / 60);
  }
  return eachDayOfInterval(iv).map((d) => ({
    date: d,
    label: format(d, 'EEE d'),
    hours: round(byDay.get(format(d, 'yyyy-MM-dd')) ?? 0, 2),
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
  const ivStart = startOfDay(iv.start);
  let scopeTotal = 0;
  const completedByDay = new Map<string, number>();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    const d = t.status === 'done' ? parseDate(t.completedAt) : null;
    if (d && startOfDay(d) < ivStart) continue;
    scopeTotal += t.estimatedHours;
    if (d) {
      const k = format(d, 'yyyy-MM-dd');
      completedByDay.set(k, (completedByDay.get(k) ?? 0) + t.estimatedHours);
    }
  }
  const scope = round(scopeTotal, 1);
  let remaining = scopeTotal;
  const actual = days.map((d) => {
    remaining -= completedByDay.get(format(d, 'yyyy-MM-dd')) ?? 0;
    return d <= today ? round(Math.max(0, remaining), 1) : null;
  });
  const ideal = days.map((_, i) => round(scope - (scope * i) / Math.max(1, days.length - 1), 1));
  return { labels: days.map((d) => format(d, 'd MMM')), actual, ideal, scope };
}

export function plannedVsActual(projects: Project[], tasks: Task[]): { project: Project; planned: number; actual: number; variance: number }[] {
  const agg = new Map<string, { planned: number; actual: number }>();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (!t.projectId) continue;
    const prev = agg.get(t.projectId);
    if (prev) {
      prev.planned += t.estimatedHours;
      prev.actual += t.actualHours;
    } else {
      agg.set(t.projectId, { planned: t.estimatedHours, actual: t.actualHours });
    }
  }
  return projects
    .map((p) => {
      const a = agg.get(p.id);
      const planned = round(a?.planned ?? 0, 1);
      const actual = round(a?.actual ?? 0, 1);
      return { project: p, planned, actual, variance: round(actual - planned, 1) };
    })
    .filter((r) => r.planned > 0 || r.actual > 0);
}
