/** Task filtering, sorting and built-in smart views. */
import { addDays, endOfWeek, startOfDay, startOfWeek } from 'date-fns';
import type { Goal, ID, Project, Task, TaskFilter, TaskSort } from '@/types/models';
import { PRIORITY_RANK, riskScore } from './priority';
import { taskHome } from './taskHome';
import { parseDate, toISODate } from './utils';
import { getSettings } from '@/store/settings';

export const EMPTY_FILTER: TaskFilter = {
  search: '',
  statuses: [],
  priorities: [],
  projectIds: [],
  goalIds: [],
  categories: [],
  tags: [],
  owners: [],
  dateFrom: null,
  dateTo: null,
  minProgress: 0,
  maxProgress: 100,
};

export const DEFAULT_SORT: TaskSort = { key: 'priority', direction: 'desc' };

export function activeFilterCount(f: TaskFilter): number {
  return (
    (f.search ? 1 : 0) +
    (f.statuses.length ? 1 : 0) +
    (f.priorities.length ? 1 : 0) +
    (f.projectIds.length ? 1 : 0) +
    (f.goalIds?.length ? 1 : 0) +
    (f.categories.length ? 1 : 0) +
    (f.tags.length ? 1 : 0) +
    (f.owners.length ? 1 : 0) +
    (f.dateFrom || f.dateTo ? 1 : 0) +
    (f.minProgress > 0 || f.maxProgress < 100 ? 1 : 0)
  );
}

export function openDependencyCount(t: Task, byId: Map<string, Task>): number {
  return t.dependencies.filter((d) => byId.get(d)?.status !== 'done' && byId.has(d)).length;
}

/** The projects in these goals, with the sub-projects nested in them at any depth. */
export function projectsInGoals(goalIds: ReadonlySet<ID>, goals: Goal[], projects: Project[]): Set<ID> {
  const out = new Set(goals.filter((g) => goalIds.has(g.id)).flatMap((g) => g.projectIds));
  const kids = new Map<ID, ID[]>();
  for (const p of projects) {
    if (!p.parentProjectId) continue;
    const list = kids.get(p.parentProjectId);
    if (list) list.push(p.id);
    else kids.set(p.parentProjectId, [p.id]);
  }
  // A Set visits what is added while it is walked, and never the same id twice, so loops end.
  for (const id of out) for (const kid of kids.get(id) ?? []) out.add(kid);
  return out;
}

export interface WorkScope {
  /** The picked ids that still exist. */
  goalIds: ID[];
  projectIds: ID[];
  task: (t: Pick<Task, 'projectId' | 'goalId'>) => boolean;
  project: (p: Pick<Project, 'id'>) => boolean;
  goal: (g: Goal) => boolean;
}

/**
 * One reading of the Goals and Projects filters, shared by Tasks, Timeline and Calendar:
 *  - a goal brings its projects (and their sub-projects) and the tasks added straight to it;
 *  - a project filter narrows the projects. With a goal picked too, that goal's own tasks stay;
 *  - `none` in the project filter means "in no project", which is where a goal's own tasks are;
 *  - filters are remembered between visits, so ids of deleted items are ignored instead of hiding everything.
 */
export function workScope(goalPick: readonly ID[], projectPick: readonly ID[], goals: Goal[], projects: Project[]): WorkScope {
  const goalSet = new Set(goals.map((g) => g.id));
  const projectSet = new Set(projects.map((p) => p.id));
  const goalIds = goalPick.filter((id) => goalSet.has(id));
  const projectIds = projectPick.filter((id) => id === 'none' || projectSet.has(id));
  const g = new Set(goalIds);
  const p = new Set(projectIds);
  const goalProjects = g.size ? projectsInGoals(g, goals, projects) : null;
  const project = (id: ID) => (!p.size || p.has(id)) && (!goalProjects || goalProjects.has(id));
  return {
    goalIds,
    projectIds,
    project: (x) => project(x.id),
    goal: (x) => (g.size ? g.has(x.id) : !p.size || p.has('none') || x.projectIds.some((id) => p.has(id))),
    task: (t) => {
      const pid = t.projectId && projectSet.has(t.projectId) ? t.projectId : null;
      const picked = !!t.goalId && g.has(t.goalId);
      if (pid) return (!p.size || p.has(pid)) && (!goalProjects || goalProjects.has(pid) || picked);
      return g.size ? picked : !p.size || p.has('none');
    },
  };
}

export function applyTaskFilter(tasks: Task[], f: TaskFilter, projects: Project[], goals: Goal[] = []): Task[] {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const scope = workScope(f.goalIds ?? [], f.projectIds, goals, projects);
  const q = f.search.trim().toLowerCase();
  return tasks.filter((t) => {
    if (q && !`${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(q)) return false;
    if (f.statuses.length && !f.statuses.includes(t.status)) return false;
    if (f.priorities.length && !f.priorities.includes(t.priority)) return false;
    if (!scope.task(t)) return false;
    if (f.categories.length) {
      const cat = taskHome(t, projectById, goalById)?.category;
      if (!cat || !f.categories.includes(cat)) return false;
    }
    if (f.tags.length && !f.tags.some((tag) => t.tags.includes(tag))) return false;
    if (f.owners.length && !f.owners.includes(t.owner)) return false;
    if (f.dateFrom && (!t.dueDate || t.dueDate < f.dateFrom)) return false;
    if (f.dateTo && (!t.dueDate || t.dueDate > f.dateTo)) return false;
    if (t.progress < f.minProgress || t.progress > f.maxProgress) return false;
    return true;
  });
}

/** A date string that sorts in reverse, so "desc" on priority still puts sooner due dates first. */
function invertDate(d: string): string {
  return d.replace(/\d/g, (c) => String(9 - Number(c)));
}

export function sortTasks(tasks: Task[], sort: TaskSort, projects: Project[], goals: Goal[] = []): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const dir = sort.direction === 'asc' ? 1 : -1;
  const far = '9999-12-31';
  const value = (t: Task): number | string => {
    switch (sort.key) {
      case 'priority':
        // Same priority: the one due sooner first (whichever way the list is sorted).
        return `${PRIORITY_RANK[t.priority]}|${sort.direction === 'desc' ? invertDate(t.dueDate ?? far) : t.dueDate ?? far}`;
      case 'deadline':
        return t.dueDate ?? far;
      case 'risk':
        return riskScore(t, openDependencyCount(t, byId));
      case 'progress':
        return t.progress;
      case 'project':
        // Projects by name, then goals (tasks that sit straight in one), then tasks in neither.
        {
          const home = taskHome(t, projectById, goalById);
          return !home ? '2' : `${home.kind === 'goal' ? 1 : 0}${home.label.toLowerCase()}`;
        }
      case 'estimated':
        return t.estimatedHours;
      case 'actual':
        return t.actualHours;
      case 'created':
        return t.createdAt;
      case 'title':
        return t.title.toLowerCase();
    }
  };
  return [...tasks].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va < vb) return -1 * dir;
    if (va > vb) return 1 * dir;
    return a.title.localeCompare(b.title);
  });
}

export interface SmartView {
  id: string;
  name: string;
  description: string;
  build: () => { filter: TaskFilter; sort: TaskSort };
}

/** Built-in smart views. Dates are computed when the view is applied, so they stay current. */
export const SMART_VIEWS: SmartView[] = [
  {
    id: 'smart:today',
    name: 'Due today',
    description: 'Open tasks due today',
    build: () => {
      const d = toISODate(new Date());
      return { filter: { ...EMPTY_FILTER, statuses: ['todo', 'in_progress', 'review'], dateFrom: d, dateTo: d }, sort: DEFAULT_SORT };
    },
  },
  {
    id: 'smart:overdue',
    name: 'Overdue',
    description: 'Open tasks past their due date',
    build: () => ({
      filter: { ...EMPTY_FILTER, statuses: ['todo', 'in_progress', 'review'], dateFrom: '1900-01-01', dateTo: toISODate(addDays(startOfDay(new Date()), -1)) },
      sort: { key: 'deadline', direction: 'asc' },
    }),
  },
  {
    id: 'smart:week',
    name: 'This week',
    description: 'Everything due this week',
    build: () => ({
      filter: {
        ...EMPTY_FILTER,
        dateFrom: toISODate(startOfWeek(new Date(), { weekStartsOn: getSettings().weekStartsOn })),
        dateTo: toISODate(endOfWeek(new Date(), { weekStartsOn: getSettings().weekStartsOn })),
      },
      sort: { key: 'deadline', direction: 'asc' },
    }),
  },
  {
    id: 'smart:critical',
    name: 'Critical & high',
    description: 'Open critical and high priority work',
    build: () => ({ filter: { ...EMPTY_FILTER, statuses: ['todo', 'in_progress', 'review'], priorities: ['critical', 'high'] }, sort: DEFAULT_SORT }),
  },
  {
    id: 'smart:risk',
    name: 'At risk',
    description: 'Open work sorted by delivery risk',
    build: () => ({ filter: { ...EMPTY_FILTER, statuses: ['todo', 'in_progress', 'review'] }, sort: { key: 'risk', direction: 'desc' } }),
  },
  {
    id: 'smart:review',
    name: 'In review',
    description: 'Waiting for review',
    build: () => ({ filter: { ...EMPTY_FILTER, statuses: ['review'] }, sort: { key: 'deadline', direction: 'asc' } }),
  },
];

/**
 * Focus mode's lists, each task in one list only:
 *  overdue: open and past due;
 *  today: due today or planned (scheduled) today, nothing else;
 *  next: work already in progress, then the top Critical and High tasks, up to `nextLimit`.
 */
export function focusBuckets(tasks: Task[], nextLimit = 5) {
  const today = startOfDay(new Date());
  const todayISO = toISODate(today);
  const open = tasks.filter((t) => t.status !== 'done');
  const taken = new Set<string>();
  const take = (list: Task[]) => {
    const out = list.filter((t) => !taken.has(t.id));
    out.forEach((t) => taken.add(t.id));
    return out;
  };
  const overdue = take(open.filter((t) => {
    const d = parseDate(t.dueDate);
    return !!d && d < today;
  }));
  const todays = take(open.filter((t) => t.dueDate === todayISO || !!t.scheduledAt?.startsWith(todayISO)));
  const byRank = (a: Task, b: Task) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9');
  const doing = open.filter((t) => !taken.has(t.id) && t.status === 'in_progress').sort(byRank);
  const ranked = open.filter((t) => !taken.has(t.id) && t.status !== 'in_progress' && (t.priority === 'critical' || t.priority === 'high')).sort(byRank);
  const next = take([...doing, ...ranked].slice(0, nextLimit));
  return { overdue, today: todays, next };
}
