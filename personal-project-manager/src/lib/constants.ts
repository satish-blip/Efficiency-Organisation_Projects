import type { Goal, NoteType, Priority, Project, ProjectCategory, ProjectStatus, Task, TaskStatus } from '@/types/models';

/** Muted, professional project accent colours (work in light and dark themes). */
export const PROJECT_COLORS = [
  '#5b5bd6',
  '#0d74ce',
  '#12a594',
  '#2b9a66',
  '#ad7f58',
  '#e5484d',
  '#d6409f',
  '#8e4ec6',
  '#f76b15',
  '#3e63dd',
];

/** Default accent colour per category (users can override on any goal, project, or task). */
export const CATEGORY_COLORS: Record<ProjectCategory, string> = {
  Work: '#0d74ce',
  'AI/ML Learning': '#5b5bd6',
  Certification: '#8e4ec6',
  'Professional Development': '#12a594',
  Software: '#3e63dd',
  Research: '#d6409f',
  Career: '#f76b15',
  Personal: '#2b9a66',
};

export function categoryColor(category: ProjectCategory | undefined): string {
  return (category && CATEGORY_COLORS[category]) || PROJECT_COLORS[0];
}

/** Task accent colour: explicit task override → project colour → goal colour → neutral. */
export function resolveTaskColor(
  t: Pick<Task, 'color' | 'projectId' | 'goalId'>,
  projectById: Map<string, Project>,
  goalById?: Map<string, Goal>,
): string {
  if (t.color) return t.color;
  if (t.projectId) {
    const pc = projectById.get(t.projectId)?.color;
    if (pc) return pc;
  }
  if (t.goalId && goalById) {
    const gc = goalById.get(t.goalId)?.color;
    if (gc) return gc;
  }
  return '#8b8d98';
}

export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; tone: Tone }> = {
  not_started: { label: 'Not Started', tone: 'gray' },
  planning: { label: 'Planning', tone: 'violet' },
  active: { label: 'Active', tone: 'blue' },
  blocked: { label: 'Blocked', tone: 'red' },
  waiting: { label: 'Waiting', tone: 'amber' },
  on_hold: { label: 'On Hold', tone: 'orange' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
};

export const TASK_STATUS_META: Record<TaskStatus, { label: string; tone: Tone; color: string }> = {
  todo: { label: 'Todo', tone: 'gray', color: '#8b8d98' },
  in_progress: { label: 'In Progress', tone: 'blue', color: '#0d74ce' },
  review: { label: 'Review', tone: 'violet', color: '#8e4ec6' },
  done: { label: 'Done', tone: 'green', color: '#2b9a66' },
};

export const PRIORITY_META: Record<Priority, { label: string; tone: Tone; color: string }> = {
  critical: { label: 'Critical', tone: 'red', color: '#e5484d' },
  high: { label: 'High', tone: 'orange', color: '#f76b15' },
  medium: { label: 'Medium', tone: 'amber', color: '#d4a017' },
  low: { label: 'Low', tone: 'gray', color: '#8b8d98' },
};

export const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  project: 'Project note',
  goal: 'Goal note',
  task: 'Task note',
  person: 'Person note',
  personal: 'Personal note',
};

export type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'orange' | 'red' | 'violet';

/** Badge colour classes per tone (soft background, readable foreground in both themes). */
export const TONE_CLASSES: Record<Tone, string> = {
  gray: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-zinc-500/20',
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-blue-500/20',
  green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25',
  orange: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 ring-orange-500/20',
  red: 'bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/20',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/20',
};
