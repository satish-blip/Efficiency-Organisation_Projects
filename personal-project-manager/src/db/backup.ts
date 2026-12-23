/**
 * Backup, restore, import and export.
 *
 *  - JSON: full-fidelity backup of every table (`BackupFile`).
 *  - CSV: tasks and projects, for spreadsheets.
 *  - LocalStorage: automatic rolling snapshots (latest + up to 5 dated copies), written a few
 *    seconds after any change. Used to restore data and to hydrate the in-memory fallback.
 *  - Folder: the same moment, a daily JSON file in a folder the person picked (lib/folderBackup).
 *  - Mac app: the same moment, a daily JSON file on the Mac's disk (lib/desktop).
 */
import { liveQuery } from 'dexie';
import { db, EXTRA_TABLES, SCHEMA_VERSION, usingMemoryFallback } from './database';
import { newProject, newTask } from './repository';
import type { BackupFile, BackupPreferences, Priority, Project, ProjectCategory, ProjectStatus, Task, TaskStatus } from '@/types/models';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_STATUSES, TASK_STATUSES } from '@/types/models';
import { EXCEL_BOM, parseCSV, toCSV } from '@/lib/csv';
import { downloadFile, nowISO, parseTags, toISODate } from '@/lib/utils';
import { mergePreferences } from '@/lib/preferences';
import { getSettings, settingsStore, updateSettings } from '@/store/settings';
import { format } from 'date-fns';
import { noteBackupDownloaded, writeFolderBackup, writeFolderRestorePoint } from '@/lib/folderBackup';
import { isDesktop, writeNativeBackup } from '@/lib/desktop';
import { sanitizeTaskAttachments } from '@/lib/attachments';
import { completedAtFromDay } from '@/lib/completed';
import { doneDay } from '@/lib/team';

const LATEST_KEY = 'orbit:backup:latest';
const SNAPSHOTS_KEY = 'orbit:backup:snapshots';

export async function exportBackup(): Promise<BackupFile> {
  const [projects, tasks, goals, notes, timeEntries, savedViews, blobs] = await Promise.all([
    db.projects.toArray(),
    db.tasks.toArray(),
    db.goals.toArray(),
    db.notes.toArray(),
    db.timeEntries.toArray(),
    db.savedViews.toArray(),
    db.blobs.toArray(),
  ]);
  const extra: Record<string, unknown[]> = {};
  for (const name of EXTRA_TABLES) {
    const rows = await db.table(name).toArray();
    if (rows.length) extra[name] = rows;
  }
  return {
    app: 'orbit',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowISO(),
    projects,
    tasks,
    goals,
    notes,
    timeEntries,
    savedViews,
    ...(blobs.length ? { blobs } : {}),
    ...extra,
    preferences: exportPreferences(),
  };
}

export function isBackupFile(x: unknown): x is BackupFile {
  const b = x as BackupFile;
  return !!b && b.app === 'orbit' && Array.isArray(b.projects) && Array.isArray(b.tasks);
}

/** Restore a backup. 'replace' wipes current data first; 'merge' upserts by id. */
export async function importBackup(b: BackupFile, mode: 'replace' | 'merge'): Promise<void> {
  const extra = EXTRA_TABLES.map((n) => db.table(n));
  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries, db.savedViews, db.blobs, ...extra], async () => {
    if (mode === 'replace') {
      await Promise.all([
        db.projects.clear(),
        db.tasks.clear(),
        db.goals.clear(),
        db.notes.clear(),
        db.timeEntries.clear(),
        db.savedViews.clear(),
        db.blobs.clear(),
        ...extra.map((t) => t.clear()),
      ]);
    }
    for (const name of EXTRA_TABLES) {
      const rows = (b as unknown as Record<string, unknown[] | undefined>)[name];
      if (Array.isArray(rows) && rows.length) await db.table(name).bulkPut(rows);
    }
    if (Array.isArray(b.blobs) && b.blobs.length) await db.blobs.bulkPut(b.blobs);
    await db.projects.bulkPut(b.projects ?? []);
    await db.tasks.bulkPut((b.tasks ?? []).map((t) => sanitizeTaskAttachments(newTask(t))));
    await db.goals.bulkPut(b.goals ?? []);
    await db.notes.bulkPut(b.notes ?? []);
    await db.timeEntries.bulkPut(b.timeEntries ?? []);
    await db.savedViews.bulkPut(b.savedViews ?? []);
  });
  // Settings are not part of the database transaction: they follow once the records are safely in.
  updateSettings(mergePreferences(getSettings(), b.preferences, mode));
}

const exportPreferences = (): BackupPreferences => {
  const { customRoutines, wisdomFavorites, activeRoutine, routineCheckins } = getSettings();
  return { customRoutines, wisdomFavorites, activeRoutine, routineCheckins };
};

export async function downloadJSONBackup(): Promise<void> {
  const b = await exportBackup();
  downloadFile(`orbit-backup-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`, JSON.stringify(b, null, 2));
  noteBackupDownloaded();
}

export const TASK_CSV_COLUMNS = [
  'id', 'title', 'project', 'status', 'priority', 'startDate', 'dueDate',
  'estimatedHours', 'actualHours', 'progress', 'tags', 'milestone', 'description', 'completedDate',
];
export const PROJECT_CSV_COLUMNS = [
  'id', 'name', 'category', 'status', 'priority', 'startDate', 'endDate', 'progress', 'tags', 'description',
];

export async function downloadTasksCSV(): Promise<void> {
  const [tasks, projects] = await Promise.all([db.tasks.toArray(), db.projects.toArray()]);
  const name = new Map(projects.map((p) => [p.id, p.name]));
  const rows = tasks.map((t) => ({ ...t, project: t.projectId ? name.get(t.projectId) ?? '' : '', completedDate: doneDay(t) }));
  downloadFile(`orbit-tasks-${toISODate(new Date())}.csv`, EXCEL_BOM + toCSV(rows, TASK_CSV_COLUMNS), 'text/csv');
}

export async function downloadProjectsCSV(): Promise<void> {
  const projects = await db.projects.toArray();
  downloadFile(`orbit-projects-${toISODate(new Date())}.csv`, EXCEL_BOM + toCSV(projects as unknown as Record<string, unknown>[], PROJECT_CSV_COLUMNS), 'text/csv');
}

const pick = <T extends string>(value: string, allowed: readonly T[], fallback: T): T => {
  const norm = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (allowed.find((a) => a.toLowerCase() === norm || a.toLowerCase() === value.trim().toLowerCase()) ?? fallback) as T;
};
const num = (v: string, d = 0) => (v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const rating = (v: string, d: 1 | 2 | 3 | 4 | 5) => Math.min(5, Math.max(1, Math.round(num(v, d)))) as 1 | 2 | 3 | 4 | 5;
const date = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/**
 * Import CSV rows. Detects tasks (has `title`) or projects (has `name`). Tasks name their
 * project by name; unknown project names create new projects. Rows with an existing id update it.
 */
export async function importCSV(text: string): Promise<{ kind: 'tasks' | 'projects'; count: number }> {
  const rows = parseCSV(text);
  if (rows.length === 0) throw new Error('The CSV file has no data rows.');
  const keys = Object.keys(rows[0]);
  if (keys.includes('title')) {
    const projects = await db.projects.toArray();
    const byName = new Map(projects.map((p) => [p.name.toLowerCase(), p]));
    const created: Project[] = [];
    const tasks: Task[] = [];
    for (const r of rows) {
      if (!r.title) continue;
      let projectId: string | null = null;
      if (r.project) {
        let p = byName.get(r.project.toLowerCase());
        if (!p) {
          p = newProject({ name: r.project, status: 'active' });
          byName.set(p.name.toLowerCase(), p);
          created.push(p);
        }
        projectId = p.id;
      }
      const existing = r.id ? await db.tasks.get(r.id) : undefined;
      const prio = r.priority ? pick<Priority>(r.priority, PRIORITIES, 'medium') : undefined;
      tasks.push(
        newTask({
          ...(existing ?? {}),
          ...(r.id ? { id: r.id } : {}),
          title: r.title,
          description: r.description ?? existing?.description ?? '',
          projectId,
          status: pick<TaskStatus>(r.status ?? 'todo', TASK_STATUSES, 'todo'),
          importance: rating(r.importance ?? '', existing?.importance ?? 3),
          impact: rating(r.impact ?? '', existing?.impact ?? 3),
          urgency: rating(r.urgency ?? '', existing?.urgency ?? 2),
          ...(prio ? { priority: prio, priorityOverride: true } : {}),
          startDate: date(r.startDate ?? ''),
          dueDate: date(r.dueDate ?? ''),
          estimatedHours: num(r.estimatedHours ?? '', 1),
          actualHours: num(r.actualHours ?? '', 0),
          progress: num(r.progress ?? '', 0),
          owner: r.owner || getSettings().ownerName,
          tags: parseTags((r.tags ?? '').replace(/;/g, ',')),
          completedAt: completedAtFromDay(date(r.completedDate ?? ''), existing?.completedAt ?? null),
          milestone: /^(true|yes|1)$/i.test(r.milestone ?? ''),
        }),
      );
    }
    await db.transaction('rw', db.projects, db.tasks, async () => {
      await db.projects.bulkPut(created);
      await db.tasks.bulkPut(tasks);
    });
    return { kind: 'tasks', count: tasks.length };
  }
  if (keys.includes('name')) {
    const projects: Project[] = [];
    for (const r of rows) {
      if (!r.name) continue;
      const existing = r.id ? await db.projects.get(r.id) : undefined;
      projects.push(
        newProject({
          ...(existing ?? {}),
          ...(r.id ? { id: r.id } : {}),
          name: r.name,
          description: r.description ?? '',
          category: pick<ProjectCategory>(r.category ?? '', PROJECT_CATEGORIES, 'Work'),
          status: pick<ProjectStatus>(r.status ?? '', PROJECT_STATUSES, 'not_started'),
          priority: pick<Priority>(r.priority ?? '', PRIORITIES, 'medium'),
          owner: r.owner || getSettings().ownerName,
          startDate: date(r.startDate ?? ''),
          endDate: date(r.endDate ?? ''),
          progress: num(r.progress ?? '', 0),
          progressMode: r.progress ? 'manual' : 'auto',
          budget: r.budget ? num(r.budget, 0) : null,
          tags: parseTags((r.tags ?? '').replace(/;/g, ',')),
        }),
      );
    }
    await db.projects.bulkPut(projects);
    return { kind: 'projects', count: projects.length };
  }
  throw new Error('Unrecognised CSV: expected a "title" column (tasks) or a "name" column (projects).');
}

/* ------------------------------------------------------------------- LocalStorage backups */

export interface SnapshotInfo {
  savedAt: string;
  projects: number;
  tasks: number;
}

/** The latest snapshot exactly as stored, for the copy kept before an update. */
export function readLatestSnapshotRaw(): string | null {
  try {
    return localStorage.getItem(LATEST_KEY);
  } catch {
    return null;
  }
}

export function readLatestSnapshot(): BackupFile | null {
  try {
    const raw = localStorage.getItem(LATEST_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isBackupFile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function listSnapshots(): (SnapshotInfo & { key: string })[] {
  try {
    const list = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) ?? '[]') as (SnapshotInfo & { key: string })[];
    return list.filter((s) => localStorage.getItem(s.key));
  } catch {
    return [];
  }
}

export function readSnapshot(key: string): BackupFile | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isBackupFile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Write the latest snapshot, and a dated copy at most once per hour (keeps 5). */
export async function writeSnapshot(force = false, prebuilt?: { backup: BackupFile; json: string }): Promise<SnapshotInfo | null> {
  if (!force && !getSettings().autoBackup && !usingMemoryFallback) return null;
  const b = prebuilt?.backup ?? (await exportBackup());
  const json = prebuilt?.json ?? JSON.stringify(b);
  // Desktop already writes unlimited daily backups to disk; avoid guaranteed 5 MB LocalStorage quota failures.
  if (isDesktop && !usingMemoryFallback && json.length > 2_000_000) return null;
  try {
    localStorage.setItem(LATEST_KEY, json);
    const list = listSnapshots();
    const last = list[0];
    if (force || !last || Date.now() - new Date(last.savedAt).getTime() > 3600_000) {
      const key = `orbit:backup:${Date.now()}`;
      localStorage.setItem(key, json);
      const next = [{ key, savedAt: b.exportedAt, projects: b.projects.length, tasks: b.tasks.length }, ...list];
      next.slice(5).forEach((s) => localStorage.removeItem(s.key));
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(next.slice(0, 5)));
      // The same restore point in the backup folder, when there is one.
      void writeFolderRestorePoint(b);
    }
    localStorage.setItem('orbit:backup:savedAt', b.exportedAt);
    return { savedAt: b.exportedAt, projects: b.projects.length, tasks: b.tasks.length };
  } catch {
    return null;
  }
}

export function lastBackupTime(): string | null {
  // Storage can be blocked (private mode, strict settings): then there is simply no record.
  try {
    return localStorage.getItem('orbit:backup:savedAt');
  } catch {
    return null;
  }
}

/** Also run with every automatic backup (the Sync Folder writes this device's file here). */
export const afterBackup = new Set<() => Promise<unknown>>();

/** Watch every table and write a debounced snapshot after changes. Returns an unsubscribe. */
export function startAutoBackup(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let first = true;
  const runAll = async () => {
    const backup = await exportBackup();
    const json = JSON.stringify(backup);
    await Promise.all([
      writeSnapshot(false, { backup, json }),
      writeFolderBackup(backup),
      writeNativeBackup(json),
      ...[...afterBackup].map((run) => run()),
    ]);
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void runAll(), 2500);
  };
  const sub = liveQuery(() =>
    Promise.all([
      db.projects.count(),
      db.tasks.count(),
      db.tasks.orderBy('updatedAt').last(),
      db.projects.orderBy('updatedAt').last(),
      db.notes.orderBy('updatedAt').last(),
      db.goals.count(),
      db.timeEntries.count(),
      db.savedViews.count(),
      db.externalCalendars.toArray(),
      db.blobs.count(),
      ...EXTRA_TABLES.map((n) => db.table(n).count()),
    ]),
  ).subscribe({
    next: () => {
      if (first) {
        first = false;
        return;
      }
      soon();
    },
  });
  // Routines, favorites and check-ins live in settings but belong in every backup.
  let kept = exportPreferences();
  const unsubscribeSettings = settingsStore.subscribe(() => {
    const now = exportPreferences();
    if (now.customRoutines === kept.customRoutines && now.wisdomFavorites === kept.wisdomFavorites && now.routineCheckins === kept.routineCheckins && now.activeRoutine === kept.activeRoutine) return;
    kept = now;
    soon();
  });
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    void runAll();
  };
  document.addEventListener('visibilitychange', onHide);
  return () => {
    sub.unsubscribe();
    unsubscribeSettings();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
}

export async function clearAllData(): Promise<void> {
  const extra = EXTRA_TABLES.map((n) => db.table(n));
  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries, db.savedViews, db.blobs, ...extra], async () => {
    await Promise.all([
      db.projects.clear(),
      db.tasks.clear(),
      db.goals.clear(),
      db.notes.clear(),
      db.timeEntries.clear(),
      db.savedViews.clear(),
      db.blobs.clear(),
      ...extra.map((t) => t.clear()),
    ]);
  });
}

/**
 * Start fresh: keep a restore point of the current data, delete every record, and record an
 * empty latest snapshot so a reload does not bring the old data back.
 */
export async function startFresh(): Promise<void> {
  await writeSnapshot(true);
  await clearAllData();
  try {
    localStorage.setItem(LATEST_KEY, JSON.stringify(await exportBackup()));
  } catch {
    /* ignore quota errors */
  }
}
