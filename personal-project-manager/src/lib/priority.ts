/**
 * Smart prioritisation.
 *
 *   Priority Score = Importance × Impact × Urgency   (each rated 1–5, score 1–125)
 *
 * Bands: ≥ 64 Critical (e.g. 4×4×4), ≥ 27 High (3×3×3), ≥ 8 Medium (2×2×2), otherwise Low.
 * A task with `priorityOverride` keeps its hand-picked priority.
 */
import type { Priority, Rating, Task } from '@/types/models';
import { daysUntil } from './utils';

export const PRIORITY_THRESHOLDS: Record<Priority, number> = { critical: 64, high: 27, medium: 8, low: 0 };

export const PRIORITY_RANK: Record<Priority, number> = { critical: 4, high: 3, medium: 2, low: 1 };

export function priorityScore(t: Pick<Task, 'importance' | 'impact' | 'urgency'>): number {
  return t.importance * t.impact * t.urgency;
}

export function priorityFromScore(score: number): Priority {
  if (score >= PRIORITY_THRESHOLDS.critical) return 'critical';
  if (score >= PRIORITY_THRESHOLDS.high) return 'high';
  if (score >= PRIORITY_THRESHOLDS.medium) return 'medium';
  return 'low';
}

/** The effective priority: manual override if set, otherwise derived from the score. */
export function effectivePriority(t: Pick<Task, 'importance' | 'impact' | 'urgency' | 'priority' | 'priorityOverride'>): Priority {
  return t.priorityOverride ? t.priority : priorityFromScore(priorityScore(t));
}

/** Suggest an urgency rating from a due date: overdue/today 5, ≤3d 4, ≤7d 3, ≤21d 2, else 1. */
export function suggestUrgency(dueDate: string | null): Rating {
  const d = daysUntil(dueDate);
  if (d === null) return 2;
  if (d <= 0) return 5;
  if (d <= 3) return 4;
  if (d <= 7) return 3;
  if (d <= 21) return 2;
  return 1;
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
