/**
 * Live workspace data. One set of Dexie live queries feeds the whole app through context, so
 * every view updates instantly when any record changes (including from another tab).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { Goal, Note, Project, SavedView, Task, TimeEntry } from '@/types/models';
import { projectProgressMap } from '@/lib/metrics';
import { taskHome, type TaskHome } from '@/lib/taskHome';

export interface Workspace {
  loaded: boolean;
  projects: Project[];
  tasks: Task[];
  goals: Goal[];
  notes: Note[];
  timeEntries: TimeEntry[];
  savedViews: SavedView[];
  projectById: Map<string, Project>;
  goalById: Map<string, Goal>;
  taskById: Map<string, Task>;
  /** The task's project, or its goal when it sits straight in one: name and colour to show. */
  homeOf: (t: Pick<Task, 'projectId' | 'goalId'>) => TaskHome | undefined;
  progress: Map<string, number>;
  tags: string[];
  owners: string[];
}

const Ctx = createContext<Workspace | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const projects = useLiveQuery(() => db.projects.toArray(), []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const goals = useLiveQuery(() => db.goals.toArray(), []);
  const notes = useLiveQuery(() => db.notes.toArray(), []);
  const timeEntries = useLiveQuery(() => db.timeEntries.toArray(), []);
  const savedViews = useLiveQuery(() => db.savedViews.toArray(), []);

  const sortedProjects = useMemo(() => [...(projects ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [projects]);
  const sortedGoals = useMemo(
    () =>
      [...(goals ?? [])].sort(
        (a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title),
      ),
    [goals],
  );
  const taskList = useMemo(() => tasks ?? [], [tasks]);
  const projectById = useMemo(() => new Map(sortedProjects.map((x) => [x.id, x])), [sortedProjects]);
  const goalById = useMemo(() => new Map(sortedGoals.map((x) => [x.id, x])), [sortedGoals]);
  const homeOf = useMemo(() => (t: Pick<Task, 'projectId' | 'goalId'>) => taskHome(t, projectById, goalById), [projectById, goalById]);
  const taskById = useMemo(() => new Map(taskList.map((x) => [x.id, x])), [taskList]);
  const progress = useMemo(() => projectProgressMap(sortedProjects, taskList), [sortedProjects, taskList]);
  const tags = useMemo(
    () => Array.from(new Set([...taskList.flatMap((x) => x.tags), ...sortedProjects.flatMap((x) => x.tags)])).sort(),
    [sortedProjects, taskList],
  );
  const owners = useMemo(
    () => Array.from(new Set([...taskList.map((x) => x.owner), ...sortedProjects.map((x) => x.owner)].filter(Boolean))).sort(),
    [sortedProjects, taskList],
  );

  const value = useMemo<Workspace>(
    () => ({
      loaded: !!(projects && tasks && goals && notes && timeEntries && savedViews),
      projects: sortedProjects,
      tasks: taskList,
      goals: sortedGoals,
      notes: notes ?? [],
      timeEntries: timeEntries ?? [],
      savedViews: savedViews ?? [],
      projectById,
      goalById,
      homeOf,
      taskById,
      progress,
      tags,
      owners,
    }),
    [projects, tasks, goals, notes, timeEntries, savedViews, sortedProjects, sortedGoals, taskList, projectById, goalById, homeOf, taskById, progress, tags, owners],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace must be used inside <DataProvider>');
  return v;
}
