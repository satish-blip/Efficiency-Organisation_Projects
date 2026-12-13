/**
 * Critical path analysis (CPM) over task dependencies.
 *
 * Each task's duration is its scheduled span in days (start → due, at least 1). A forward pass
 * gives earliest finish, a backward pass latest finish; tasks with zero slack lie on the
 * critical path. Cycles are tolerated: tasks in a cycle are skipped from the analysis.
 */
import { differenceInCalendarDays } from 'date-fns';
import type { Task } from '@/types/models';
import { parseDate } from './utils';

export function taskDuration(t: Task): number {
  const s = parseDate(t.startDate);
  const e = parseDate(t.dueDate);
  if (s && e) return Math.max(1, differenceInCalendarDays(e, s) + 1);
  return Math.max(1, Math.ceil(t.estimatedHours / 6));
}

export function criticalPath(tasks: Task[]): Set<string> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const deps = new Map(tasks.map((t) => [t.id, t.dependencies.filter((d) => byId.has(d))]));
  const successors = new Map<string, string[]>(tasks.map((t) => [t.id, []]));
  deps.forEach((ds, id) => ds.forEach((d) => successors.get(d)?.push(id)));

  // Only tasks connected to at least one dependency link are candidates for the critical path.
  const linked = tasks.filter((t) => (deps.get(t.id)?.length ?? 0) > 0 || (successors.get(t.id)?.length ?? 0) > 0);
  if (linked.length === 0) return new Set();

  // Kahn topological order.
  const indeg = new Map(linked.map((t) => [t.id, deps.get(t.id)!.length]));
  const queue = linked.filter((t) => indeg.get(t.id) === 0).map((t) => t.id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const s of successors.get(id) ?? []) {
      indeg.set(s, (indeg.get(s) ?? 0) - 1);
      if (indeg.get(s) === 0) queue.push(s);
    }
  }

  // Connected components (dependency chains), so each independent chain shows its own path.
  const parent = new Map(linked.map((t) => [t.id, t.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  deps.forEach((ds, id) => ds.forEach((d) => parent.has(id) && parent.has(d) && parent.set(find(id), find(d))));

  const ef = new Map<string, number>();
  for (const id of order) {
    const es = Math.max(0, ...(deps.get(id) ?? []).map((d) => ef.get(d) ?? 0));
    ef.set(id, es + taskDuration(byId.get(id)!));
  }
  const componentEnd = new Map<string, number>();
  for (const id of order) {
    const root = find(id);
    componentEnd.set(root, Math.max(componentEnd.get(root) ?? 0, ef.get(id)!));
  }
  const lf = new Map<string, number>();
  for (const id of [...order].reverse()) {
    const succ = (successors.get(id) ?? []).filter((s) => ef.has(s));
    lf.set(
      id,
      succ.length
        ? Math.min(...succ.map((s) => lf.get(s)! - taskDuration(byId.get(s)!)))
        : componentEnd.get(find(id))!,
    );
  }
  const critical = new Set<string>();
  for (const id of order) if (lf.get(id)! - ef.get(id)! <= 0) critical.add(id);
  return critical;
}
