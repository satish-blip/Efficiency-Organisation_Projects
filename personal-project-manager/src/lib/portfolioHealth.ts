import { differenceInCalendarDays, parseISO } from 'date-fns';
import { isActiveProject, isOverdue } from '@/lib/metrics';
import { raciGaps } from '@/lib/team';
import type { ID, Project, Task, TimeEntry } from '@/types/models';

export type RagStatus = 'green' | 'amber' | 'red';

export interface ProjectHealthRow {
  project: Project;
  rag: RagStatus;
  progress: number;
  elapsedPct: number | null;
  slipDays: number | null;
  plannedHours: number;
  actualHours: number;
  openTasks: number;
  overdueTasks: number;
  overdueCritical: number;
  nextMilestone: string | null;
  reasons: string[];
}

/**
 * Deterministic RAG (Red / Amber / Green) portfolio health scoring for active projects.
 */
export function computePortfolioHealth(
  projects: Project[],
  tasks: Task[],
  timeEntries: TimeEntry[],
  progressMap: Map<ID, number>,
  today = new Date(),
  meId: ID | null = null,
): ProjectHealthRow[] {
  const active = projects.filter(isActiveProject);
  const tasksByProject = new Map<ID, Task[]>();
  for (const t of tasks) {
    if (!t.projectId) continue;
    const arr = tasksByProject.get(t.projectId) ?? [];
    arr.push(t);
    tasksByProject.set(t.projectId, arr);
  }
  const loggedByProject = new Map<ID, number>();
  for (const e of timeEntries) {
    if (!e.projectId) continue;
    loggedByProject.set(e.projectId, (loggedByProject.get(e.projectId) ?? 0) + e.minutes / 60);
  }

  return active
    .map((p) => {
      const own = tasksByProject.get(p.id) ?? [];
      const open = own.filter((t) => t.status !== 'done');
      const overdue = open.filter((t) => isOverdue(t, today));
      const overdueCritical = overdue.filter((t) => t.priority === 'critical' || t.priority === 'high').length;
      const progress = progressMap.get(p.id) ?? p.progress;
      const plannedHours = Math.round(own.reduce((s, t) => s + (t.estimatedHours || 0), 0) * 10) / 10;
      const actualHours = Math.round((loggedByProject.get(p.id) ?? own.reduce((s, t) => s + (t.actualHours || 0), 0)) * 10) / 10;

      let elapsedPct: number | null = null;
      let slipDays: number | null = null;
      if (p.startDate && p.endDate) {
        const s = parseISO(p.startDate);
        const e = parseISO(p.endDate);
        const totalDays = Math.max(1, differenceInCalendarDays(e, s));
        const doneDays = differenceInCalendarDays(today, s);
        elapsedPct = Math.max(0, Math.min(100, Math.round((doneDays / totalDays) * 100)));
        if (today > e && progress < 100) slipDays = differenceInCalendarDays(today, e);
      }

      const reasons: string[] = [];
      let rag: RagStatus = 'green';
      const bump = (next: RagStatus, msg: string) => {
        reasons.push(msg);
        if (next === 'red' || (next === 'amber' && rag === 'green')) rag = next;
      };

      if (p.status === 'blocked') bump('red', 'Project is blocked');
      if (slipDays && slipDays > 0) bump('red', `${slipDays}d past target date`);
      if (overdueCritical >= 2) bump('red', `${overdueCritical} overdue critical/high tasks`);
      else if (overdue.length >= 1) bump('amber', `${overdue.length} overdue ${overdue.length === 1 ? 'task' : 'tasks'}`);
      if (elapsedPct !== null && elapsedPct - progress >= 30) bump('red', `Behind schedule (${progress}% vs ${elapsedPct}% elapsed)`);
      else if (elapsedPct !== null && elapsedPct - progress >= 15) bump('amber', `Slipping (${progress}% vs ${elapsedPct}% elapsed)`);
      if (plannedHours > 0 && actualHours > plannedHours * 1.25) bump('amber', `Over effort budget (${actualHours}h / ${plannedHours}h)`);
      if (p.team) {
        const gaps = raciGaps(p, own, meId);
        if (gaps.length) bump('amber', gaps[0]);
      }

      const nextMs = open
        .filter((t) => t.milestone && t.dueDate)
        .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];

      return {
        project: p,
        rag,
        progress,
        elapsedPct,
        slipDays,
        plannedHours,
        actualHours,
        openTasks: open.length,
        overdueTasks: overdue.length,
        overdueCritical,
        nextMilestone: nextMs ? `${nextMs.title} (${nextMs.dueDate})` : null,
        reasons,
      };
    })
    .sort((a, b) => {
      const rank: Record<RagStatus, number> = { red: 0, amber: 1, green: 2 };
      return rank[a.rag] - rank[b.rag] || b.overdueTasks - a.overdueTasks || a.project.name.localeCompare(b.project.name);
    });
}
