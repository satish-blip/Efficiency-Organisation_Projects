/**
 * Where a task belongs. A task sits in a project, or straight in a goal with no project. Every view
 * that names or colours a task's home goes through here, so tasks added directly to a goal are
 * never shown as if they belonged nowhere.
 */
import type { Goal, Project, ProjectCategory, Task } from '@/types/models';

export interface TaskHome {
  kind: 'project' | 'goal';
  id: string;
  /** What to show: the project's name, or "Goal · title". */
  label: string;
  color: string;
  category: ProjectCategory;
}

type Placed = Pick<Task, 'projectId' | 'goalId'>;

/** The task's project, or its goal when it has no project. Links to deleted items count as none. */
export function taskHome(t: Placed, projectById: ReadonlyMap<string, Project>, goalById: ReadonlyMap<string, Goal>): TaskHome | undefined {
  const p = t.projectId ? projectById.get(t.projectId) : undefined;
  if (p) return { kind: 'project', id: p.id, label: p.name, color: p.color, category: p.category };
  const g = t.goalId ? goalById.get(t.goalId) : undefined;
  return g && { kind: 'goal', id: g.id, label: `Goal · ${g.title}`, color: g.color, category: g.category };
}

/** One key per home, for grouping: `project:id`, `goal:id` or `none`. */
export function homeKey(home: TaskHome | undefined): string {
  return home ? `${home.kind}:${home.id}` : 'none';
}
