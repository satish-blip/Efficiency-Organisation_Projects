import { addDays, differenceInCalendarDays, startOfDay } from 'date-fns';
import { PRIORITY_RANK } from '@/lib/priority';
import { lengthOf } from '@/lib/dayPlan';
import { isActiveProject } from '@/lib/metrics';
import { parseDate } from '@/lib/utils';
import type { Project, Task } from '@/types/models';

/**
 * The daily briefing: what needs doing today and in what order, what is waiting on something,
 * what is coming up, and which projects are slipping. Worked out from the data alone (no AI, no
 * network), so it is the same offline.
 */

export interface PlanItem {
  task: Task;
  /** Short reasons this task made the plan, most important first ("Overdue 2 days", "Due today"). */
  reasons: string[];
  /** Hours set aside for it today (its remaining estimate, at most three hours). */
  hours: number;
  score: number;
}

export interface Briefing {
  plan: PlanItem[];
  /** Ranked open work that did not fit in today's hours. */
  later: PlanItem[];
  /** Hours of the suggested plan below (not yet placed on Today). */
  planHours: number;
  /** Hours of open tasks actually placed on today's schedule (the same number Today shows). */
  scheduledHours: number;
  overdue: number;
  dueToday: number;
  /** Tasks in Review, and tasks waiting for unfinished work they depend on. */
  waiting: { task: Task; why: string }[];
  /** Projects that are blocked, waiting or on hold. */
  pausedProjects: Project[];
  /** Deadlines in the next seven days (after today). */
  upcoming: { kind: 'task' | 'project'; id: string; title: string; date: Date; color?: string }[];
  /**
   * Active projects at risk: overdue Critical or High tasks, past their end date, or 20+ points
   * behind where their dates say they should be. `reason` says which, in words.
   */
  atRisk: { project: Project; progress: number; expected: number | null; daysLeft: number | null; overdueUrgent: number; reason: string }[];
  doneYesterday: number;
  reminders: { kind: 'task' | 'project'; id: string; title: string; at: string }[];
}

const remaining = (t: Task) => Math.max(0.5, Math.min(3, (t.estimatedHours || 1) - (t.actualHours || 0)));

export function buildBriefing(tasks: Task[], projects: Project[], progress: Map<string, number>, capacityHours: number, now = new Date()): Briefing {
  const today = startOfDay(now);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const open = tasks.filter((t) => t.status !== 'done');
  const blockedBy = (t: Task) => t.dependencies.map((d) => byId.get(d)).filter((d): d is Task => !!d && d.status !== 'done');
  const blocks = new Map<string, number>();
  for (const t of open) for (const d of t.dependencies) blocks.set(d, (blocks.get(d) ?? 0) + 1);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const paused = new Set(projects.filter((p) => ['on_hold', 'cancelled', 'completed'].includes(p.status)).map((p) => p.id));

  const ranked: PlanItem[] = [];
  for (const t of open) {
    if (t.status === 'review') continue; // waiting on someone else's review, listed separately
    if (t.projectId && paused.has(t.projectId)) continue;
    if (blockedBy(t).length) continue;
    const due = parseDate(t.dueDate);
    const days = due ? differenceInCalendarDays(due, today) : null;
    const reasons: string[] = [];
    let score = PRIORITY_RANK[t.priority] * 10;
    if (days !== null && days < 0) {
      score += 60 + Math.min(20, -days * 2);
      reasons.push(`Overdue ${-days} day${days === -1 ? '' : 's'}`);
    } else if (days === 0) {
      score += 55;
      reasons.push('Due today');
    } else if (days !== null && days <= 3) {
      score += 30 - days * 5;
      reasons.push(days === 1 ? 'Due tomorrow' : `Due in ${days} days`);
    } else if (days !== null && days <= 7) score += 8;
    if (t.scheduledAt?.startsWith(toDay(today))) {
      score += 40;
      reasons.push('Planned today');
    }
    if (t.status === 'in_progress') {
      score += 12;
      reasons.push('In progress');
    }
    if (t.priority === 'critical' || t.priority === 'high') reasons.push(t.priority === 'critical' ? 'Critical' : 'High priority');
    const unblocks = blocks.get(t.id) ?? 0;
    if (unblocks) {
      score += 6 * Math.min(3, unblocks);
      reasons.push(`Unblocks ${unblocks}`);
    }
    if (t.projectId && projectById.get(t.projectId)?.status === 'active') score += 2;
    // Only work with a reason to be today makes the plan; the rest waits.
    if (score < 40) continue;
    ranked.push({ task: t, reasons: reasons.slice(0, 3), hours: remaining(t), score });
  }
  ranked.sort((a, b) => b.score - a.score || (a.task.dueDate ?? '9').localeCompare(b.task.dueDate ?? '9'));

  const plan: PlanItem[] = [];
  const later: PlanItem[] = [];
  let used = 0;
  for (const item of ranked) {
    // Always plan at least the top item; then fill the day's hours.
    if (plan.length === 0 || used + item.hours <= capacityHours) {
      plan.push(item);
      used += item.hours;
    } else later.push(item);
  }

  const waiting = [
    ...open.filter((t) => t.status === 'review').map((t) => ({ task: t, why: 'In review' })),
    ...open
      .filter((t) => t.status !== 'review' && blockedBy(t).length && (parseDate(t.dueDate) ?? addDays(today, 99)) <= addDays(today, 14))
      .map((t) => ({ task: t, why: `Waiting for ${blockedBy(t)[0].title}${blockedBy(t).length > 1 ? ` and ${blockedBy(t).length - 1} more` : ''}` })),
  ].slice(0, 8);

  const upcoming: Briefing['upcoming'] = [];
  const weekEnd = addDays(today, 7);
  for (const t of open) {
    const d = parseDate(t.dueDate);
    if (d && d > today && d <= weekEnd) upcoming.push({ kind: 'task', id: t.id, title: t.title, date: d, color: t.projectId ? projectById.get(t.projectId)?.color : undefined });
  }
  for (const p of projects) {
    const d = parseDate(p.endDate);
    if (d && d >= today && d <= weekEnd && !['completed', 'cancelled'].includes(p.status)) upcoming.push({ kind: 'project', id: p.id, title: `${p.name} ends`, date: d, color: p.color });
  }
  upcoming.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Single O(T_open) pass to count overdue Critical/High tasks per project instead of O(P × T_open).
  const overdueUrgentByProject = new Map<string, number>();
  for (let i = 0; i < open.length; i++) {
    const t = open[i];
    if (!t.projectId || (t.priority !== 'critical' && t.priority !== 'high')) continue;
    const d = parseDate(t.dueDate);
    if (d && d < today) overdueUrgentByProject.set(t.projectId, (overdueUrgentByProject.get(t.projectId) ?? 0) + 1);
  }

  const atRisk: Briefing['atRisk'] = [];
  for (const p of projects) {
    if (!isActiveProject(p)) continue;
    const actual = progress.get(p.id) ?? 0;
    const overdueUrgent = overdueUrgentByProject.get(p.id) ?? 0;
    const s = parseDate(p.startDate);
    const e = parseDate(p.endDate);
    let expected: number | null = null;
    let daysLeft: number | null = null;
    let behind = false;
    if (s && e && e > s) {
      const total = differenceInCalendarDays(e, s);
      const elapsed = Math.min(total, Math.max(0, differenceInCalendarDays(today, s)));
      expected = Math.round((elapsed / total) * 100);
      daysLeft = differenceInCalendarDays(e, today);
      behind = (expected - actual >= 20 && elapsed > 0) || (daysLeft < 0 && actual < 100);
    }
    if (!overdueUrgent && !behind) continue;
    const reasons = [
      overdueUrgent ? `${overdueUrgent} overdue Critical/High ${overdueUrgent === 1 ? 'task' : 'tasks'}` : '',
      daysLeft !== null && daysLeft < 0 && actual < 100 ? `${-daysLeft}d past its end date` : behind && expected !== null ? `${actual}% done, ${expected}% expected` : '',
    ].filter(Boolean);
    atRisk.push({ project: p, progress: actual, expected, daysLeft, overdueUrgent, reason: reasons.join(' · ') });
  }
  const gap = (r: Briefing['atRisk'][number]) => r.overdueUrgent * 100 + (r.expected ?? 0) - r.progress;
  atRisk.sort((a, b) => gap(b) - gap(a));

  const yesterday = toDay(addDays(today, -1));
  const todayKey = toDay(today);
  const reminders: Briefing['reminders'] = [
    ...open.filter((t) => t.reminderAt?.startsWith(todayKey)).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, at: t.reminderAt! })),
    ...projects.filter((p) => p.reminderAt?.startsWith(todayKey)).map((p) => ({ kind: 'project' as const, id: p.id, title: p.name, at: p.reminderAt! })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return {
    plan,
    later: later.slice(0, 6),
    planHours: Math.round(used * 10) / 10,
    scheduledHours: Math.round((open.filter((t) => t.scheduledAt?.startsWith(todayKey)).reduce((sum, t) => sum + lengthOf(t), 0) / 60) * 10) / 10,
    overdue: open.filter((t) => {
      const d = parseDate(t.dueDate);
      return d && d < today;
    }).length,
    dueToday: open.filter((t) => t.dueDate === todayKey).length,
    waiting,
    pausedProjects: projects.filter((p) => ['blocked', 'waiting', 'on_hold'].includes(p.status)),
    upcoming: upcoming.slice(0, 8),
    atRisk: atRisk.slice(0, 5),
    doneYesterday: tasks.filter((t) => t.completedAt?.startsWith(yesterday) || (t.completedAt && toDay(new Date(t.completedAt)) === yesterday)).length,
    reminders,
  };
}

function toDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** One line for the morning notification. */
export function briefingSummary(b: Briefing): string {
  const parts = [
    b.dueToday ? `${b.dueToday} due today` : '',
    b.overdue ? `${b.overdue} overdue` : '',
    b.atRisk.length ? `${b.atRisk.length} project${b.atRisk.length > 1 ? 's' : ''} at risk` : '',
  ].filter(Boolean);
  const top = b.plan[0]?.task.title;
  return `${parts.length ? parts.join(' · ') : 'A clear day'}${top ? `. Start with: ${top}` : ''}`;
}
