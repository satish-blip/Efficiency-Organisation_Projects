/**
 * Priority is one field the user sets: Critical, High, Medium or Low (new tasks start Medium).
 *
 * Older versions of Orbit worked it out from Importance × Impact × Urgency (1–125). That score is
 * gone: it rated most work High or Critical, so it did not separate anything. Tasks keep the
 * priority they had, and the old rating fields stay in the data only so old backups still load.
 */
import type { Priority, Task } from '@/types/models';
import { daysUntil } from './utils';

export const PRIORITY_RANK: Record<Priority, number> = { critical: 4, high: 3, medium: 2, low: 1 };

/** The task's priority (kept as a function so callers have one place to read it). */
export function effectivePriority(t: Pick<Task, 'priority'>): Priority {
  return t.priority;
}

/**
 * Delivery risk 0–100 for an open task: combines schedule pressure (time left vs. work left),
 * open dependencies and estimate overrun.
 */
export function riskScore(t: Task, openDependencyCount = 0): number {
  if (t.status === 'done') return 0;
  let risk = 0;
  const d = daysUntil(t.dueDate);
  const remaining = 1 - t.progress / 100;
  if (d !== null) {
    if (d < 0) risk += 60;
    else if (d <= 2) risk += 40 * remaining + 10;
    else if (d <= 7) risk += 25 * remaining;
    else if (d <= 14) risk += 10 * remaining;
  }
  risk += Math.min(25, openDependencyCount * 12);
  if (t.estimatedHours > 0 && t.actualHours > t.estimatedHours) {
    risk += Math.min(15, ((t.actualHours - t.estimatedHours) / t.estimatedHours) * 30);
  }
  return Math.round(Math.min(100, risk));
}

export function riskLabel(risk: number): 'High' | 'Medium' | 'Low' {
  if (risk >= 55) return 'High';
  if (risk >= 25) return 'Medium';
  return 'Low';
}

