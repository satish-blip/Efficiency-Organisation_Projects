/**
 * Live workspace data. One set of Dexie live queries feeds the whole app through context, so
 * every view updates instantly when any record changes (including from another tab).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { Goal, Note, Project, SavedView, Task, TimeEntry } from '@/types/models';
import { projectProgressMap } from '@/lib/metrics';

export interface Workspace {
  loaded: boolean;
  projects: Project[];
  tasks: Task[];
  goals: Goal[];
  notes: Note[];
  timeEntries: TimeEntry[];
  savedViews: SavedView[];
  projectById: Map<string, Project>;
  taskById: Map<string, Task>;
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

  const value = useMemo<Workspace>(() => {
    const p = projects ?? [];
    const t = tasks ?? [];
    return {
      loaded: !!(projects && tasks && goals && notes && timeEntries && savedViews),
      projects: [...p].sort((a, b) => a.name.localeCompare(b.name)),
      tasks: t,
      goals: goals ?? [],
      notes: notes ?? [],
      timeEntries: timeEntries ?? [],
      savedViews: savedViews ?? [],
      projectById: new Map(p.map((x) => [x.id, x])),
      taskById: new Map(t.map((x) => [x.id, x])),
      progress: projectProgressMap(p, t),
      tags: Array.from(new Set([...t.flatMap((x) => x.tags), ...p.flatMap((x) => x.tags)])).sort(),
      owners: Array.from(new Set([...t.map((x) => x.owner), ...p.map((x) => x.owner)].filter(Boolean))).sort(),
    };
  }, [projects, tasks, goals, notes, timeEntries, savedViews]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace must be used inside <DataProvider>');
  return v;
}
