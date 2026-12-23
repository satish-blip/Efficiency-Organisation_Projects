/** Merge one goal or project into another, in one transaction, with a full Undo. */
import type { Table } from 'dexie';
import { db } from './database';
import { normaliseProject } from './repository';
import { combineGoals, combineProjects, relinkProjects, renameWikiLinks, replaceId, type MergeKind } from '@/lib/combine';
import { getNoteLinks } from '@/lib/noteLinks';
import { nowISO } from '@/lib/utils';
import { recordHistory } from '@/store/history';
import type { ID, Note } from '@/types/models';

type Row = { id: ID };
interface Change {
  table: Table<Row, ID>;
  before: Row[];
  after: Row[];
}

/** Rows put back by Undo count as edited now, so a synced device takes them over the merge. */
const fresh = (rows: Row[]): Row[] => rows.map((r) => ('updatedAt' in r ? { ...r, updatedAt: nowISO() } : r));

const TABLES = () => [db.goals, db.projects, db.tasks, db.notes, db.timeEntries, db.savedViews, db.feedback, db.meetings];

export interface MergeResult {
  /** How many tasks moved over from the source. */
  movedTasks: number;
  undo: () => Promise<void>;
}

export async function mergeInto(kind: MergeKind, sourceId: ID, targetId: ID, name: string): Promise<MergeResult | null> {
  if (sourceId === targetId) return null;
  const own = (kind === 'goal' ? db.goals : db.projects) as unknown as Table<Row, ID>;
  const changes: Change[] = [];
  let removed: Row | undefined;
  let movedTasks = 0;
  let label = '';

  /** Collect the rows of a table that `edit` changes (it returns null for the others). */
  const collect = async <T extends Row>(table: Table<T, ID>, edit: (row: T) => T | null) => {
    const before: Row[] = [];
    const after: Row[] = [];
    for (const row of await table.toArray()) {
      const next = edit(row);
      if (!next) continue;
      before.push(row);
      after.push(next);
    }
    if (after.length) changes.push({ table: table as unknown as Table<Row, ID>, before, after });
    return after.length;
  };

  await db.transaction('rw', TABLES(), async () => {
    const now = nowISO();
    const rename: [string, string][] = [];
    const to = (id: ID | null | undefined) => (id === sourceId ? targetId : id);

    if (kind === 'goal') {
      const all = await db.goals.toArray();
      const source = all.find((g) => g.id === sourceId);
      const target = all.find((g) => g.id === targetId);
      if (!source || !target) return;
      const merged = { ...combineGoals(source, target, name), updatedAt: now };
      removed = source;
      label = `merge “${source.title}” into “${merged.title}”`;
      for (const old of [source.title, target.title]) if (old !== merged.title && !all.some((g) => g.id !== sourceId && g.id !== targetId && g.title === old)) rename.push([old, merged.title]);
      await collect(db.goals, (g) => (g.id === targetId ? merged : null));
      movedTasks = await collect(db.tasks, (t) => (t.goalId === sourceId ? { ...t, goalId: targetId, updatedAt: now } : null));
      await collect(db.feedback, (f) => (f.goal_id === sourceId ? { ...f, goal_id: targetId } : null));
      await collect(db.meetings, (m) => (m.goal_id === sourceId ? { ...m, goal_id: targetId } : null));
      await collect(db.savedViews, (v) => (v.filter.goalIds?.includes(sourceId) ? { ...v, filter: { ...v.filter, goalIds: replaceId(v.filter.goalIds, sourceId, targetId) } } : null));
    } else {
      const all = await db.projects.toArray();
      const source = all.find((p) => p.id === sourceId);
      const target = all.find((p) => p.id === targetId);
      if (!source || !target) return;
      const hasTasks = (await db.tasks.where('projectId').anyOf([sourceId, targetId]).count()) > 0;
      const relinked = new Map(relinkProjects(all, source, combineProjects(source, target, hasTasks, name)).map((p) => [p.id, normaliseProject({ ...p, updatedAt: now })]));
      const merged = relinked.get(targetId)!;
      removed = source;
      label = `merge “${source.name}” into “${merged.name}”`;
      for (const old of [source.name, target.name]) if (old !== merged.name && !all.some((p) => p.id !== sourceId && p.id !== targetId && p.name === old)) rename.push([old, merged.name]);
      await collect(db.projects, (p) => relinked.get(p.id) ?? null);
      movedTasks = await collect(db.tasks, (t) => (t.projectId === sourceId ? { ...t, projectId: targetId, updatedAt: now } : null));
      await collect(db.goals, (g) => (g.projectIds.includes(sourceId) ? { ...g, projectIds: replaceId(g.projectIds, sourceId, targetId), updatedAt: now } : null));
      await collect(db.timeEntries, (e) => (e.projectId === sourceId ? { ...e, projectId: targetId } : null));
      await collect(db.feedback, (f) => (f.project_id === sourceId ? { ...f, project_id: targetId } : null));
      await collect(db.meetings, (m) => (m.project_id === sourceId ? { ...m, project_id: targetId } : null));
      await collect(db.savedViews, (v) => (v.filter.projectIds.includes(sourceId) ? { ...v, filter: { ...v.filter, projectIds: replaceId(v.filter.projectIds, sourceId, targetId) } } : null));
    }

    await collect(db.notes, (n: Note) => {
      const links = getNoteLinks(n);
      const linked = (kind === 'goal' ? links.goalIds : links.projectIds).includes(sourceId);
      const content = rename.reduce((text, [a, b]) => renameWikiLinks(text, kind, a, b), n.content);
      if (!linked && content === n.content) return null;
      const next: Note = { ...n, content, updatedAt: now };
      if (linked && kind === 'goal') Object.assign(next, { goalId: to(n.goalId) ?? null, goalIds: replaceId(links.goalIds, sourceId, targetId) });
      if (linked && kind === 'project') Object.assign(next, { projectId: to(n.projectId) ?? null, projectIds: replaceId(links.projectIds, sourceId, targetId) });
      return next;
    });

    for (const c of changes) await c.table.bulkPut(c.after);
    await own.delete(sourceId);
  });

  if (!removed) return null;
  const source = removed;
  const undo = () =>
    db.transaction('rw', TABLES(), async () => {
      for (const c of changes) await c.table.bulkPut(fresh(c.before));
      await own.bulkPut(fresh([source]));
    });
  recordHistory({
    label,
    undo,
    redo: () =>
      db.transaction('rw', TABLES(), async () => {
        for (const c of changes) await c.table.bulkPut(fresh(c.after));
        await own.delete(sourceId);
      }),
  });
  return { movedTasks, undo };
}
