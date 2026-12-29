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
import Dexie from 'dexie';
import { db, type ExtraTable, EXTRA_TABLES, SCHEMA_VERSION, SEALED_TABLES, usingMemoryFallback } from './database';
import { newGoal, newProject, newTask } from './repository';
import type { BackupFile, BackupPreferences, Goal, Priority, Project, ProjectCategory, ProjectStatus, Task, TaskStatus } from '@/types/models';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_STATUSES, TASK_STATUSES } from '@/types/models';
import { EXCEL_BOM, parseCSV, toCSV } from '@/lib/csv';
import { downloadFile, nowISO, parseTags, toISODate } from '@/lib/utils';
import { clearHistory } from '@/store/history';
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

/** Add sealed records that are missing here, and take the newer of two versions. */
async function putNewer(name: string, rows: unknown[]): Promise<void> {
  type Row = { id: string; updatedAt: string };
  const given = rows.filter((r): r is Row => typeof (r as Row | null)?.id === 'string' && typeof (r as Row).updatedAt === 'string');
  const have = (await db.table(name).bulkGet(given.map((r) => r.id))) as (Row | undefined)[];
  await db.table(name).bulkPut(given.filter((r, i) => !have[i] || r.updatedAt > have[i].updatedAt));
}

/** Restore a backup. 'replace' wipes current data first; 'merge' upserts by id. Encrypted tables are only ever added to. */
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
        ...extra.filter((t) => !SEALED_TABLES.includes(t.name as ExtraTable)).map((t) => t.clear()),
      ]);
    }
    for (const name of EXTRA_TABLES) {
      const rows = (b as unknown as Record<string, unknown[] | undefined>)[name];
      if (!Array.isArray(rows) || !rows.length) continue;
      if (SEALED_TABLES.includes(name)) await putNewer(name, rows);
      else await db.table(name).bulkPut(rows);
    }
    if (Array.isArray(b.blobs) && b.blobs.length) await db.blobs.bulkPut(b.blobs);
    await db.projects.bulkPut(b.projects ?? []);
    await db.tasks.bulkPut((b.tasks ?? []).map((t) => sanitizeTaskAttachments(newTask(t))));
    await db.goals.bulkPut(b.goals ?? []);
    await db.notes.bulkPut(b.notes ?? []);
    await db.timeEntries.bulkPut(b.timeEntries ?? []);
    await db.savedViews.bulkPut(b.savedViews ?? []);
  });
  if (mode === 'replace') clearHistory();
  // Settings are not part of the database transaction: they follow once the records are safely in.
  updateSettings(mergePreferences(getSettings(), b.preferences, mode));
}

const exportPreferences = (): BackupPreferences => {
  const { customRoutines, wisdomFavorites, activeRoutine, routineCheckins } = getSettings();
  return { customRoutines, wisdomFavorites, activeRoutine, routineCheckins };
};

export async function downloadJSONBackup(): Promise<void> {
  const b = await exportBackup();
  downloadFile(`sundial-backup-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`, JSON.stringify(b, null, 2));
  noteBackupDownloaded();
}

export const TASK_CSV_COLUMNS = [
  'id', 'title', 'project', 'goal', 'status', 'priority', 'startDate', 'dueDate',
  'estimatedHours', 'actualHours', 'progress', 'tags', 'milestone', 'description', 'completedDate',
];
export const PROJECT_CSV_COLUMNS = [
  'id', 'name', 'category', 'status', 'priority', 'startDate', 'endDate', 'progress', 'tags', 'description',
];

export async function downloadTasksCSV(): Promise<void> {
  const [tasks, projects, goals] = await Promise.all([db.tasks.toArray(), db.projects.toArray(), db.goals.toArray()]);
  const name = new Map(projects.map((p) => [p.id, p.name]));
  const goal = new Map(goals.map((g) => [g.id, g.title]));
  const rows = tasks.map((t) => ({ ...t, project: t.projectId ? name.get(t.projectId) ?? '' : '', goal: !t.projectId && t.goalId ? goal.get(t.goalId) ?? '' : '', completedDate: doneDay(t) }));
  downloadFile(`sundial-tasks-${toISODate(new Date())}.csv`, EXCEL_BOM + toCSV(rows, TASK_CSV_COLUMNS), 'text/csv');
}

export async function downloadProjectsCSV(): Promise<void> {
  const projects = await db.projects.toArray();
  downloadFile(`sundial-projects-${toISODate(new Date())}.csv`, EXCEL_BOM + toCSV(projects as unknown as Record<string, unknown>[], PROJECT_CSV_COLUMNS), 'text/csv');
}

const pick = <T extends string>(value: string, allowed: readonly T[], fallback: T): T => {
  const norm = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (allowed.find((a) => a.toLowerCase() === norm || a.toLowerCase() === value.trim().toLowerCase()) ?? fallback) as T;
};
const num = (v: string, d = 0) => (v === '' || Number.isNaN(Number(v)) ? d : Number(v));
/** An empty cell clears the date. A missing column, or a date Excel rewrote in its own format, leaves it as it was. */
const day = (v: string | undefined, before: string | null | undefined): string | null => (v === '' ? null : date(v ?? '') ?? before ?? null);
const percent = (v: string, d: number) => Math.round(Math.min(100, Math.max(0, num(v.trim().replace(/%$/, ''), d))));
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
  // A password export has a name or title column too, and must not turn into projects or tasks.
  if (keys.some((k) => /^(login_)?password$/i.test(k))) throw new Error('This file holds passwords. Import it on the Passwords page, where they are encrypted.');
  if (keys.includes('title')) {
    const [projects, goals] = await Promise.all([db.projects.toArray(), db.goals.toArray()]);
    const byName = new Map(projects.map((p) => [p.name.toLowerCase(), p]));
    const byTitle = new Map(goals.map((g) => [g.title.toLowerCase(), g]));
    const projectById = new Map(projects.map((p) => [p.id, p]));
    const goalById = new Map(goals.map((g) => [g.id, g]));
    const created: Project[] = [];
    const createdGoals: Goal[] = [];
    const tasks: Task[] = [];
    for (const r of rows) {
      if (!r.title) continue;
      const existing = r.id ? await db.tasks.get(r.id) : undefined;
      // A column the sheet leaves out says nothing: the task keeps what it had.
      const has = (key: string) => r[key] !== undefined;
      let projectId = existing?.projectId ?? null;
      let goalId = existing?.goalId ?? null;
      if (has('project')) {
        const name = (r.project ?? '').trim().toLowerCase();
        if (!name) projectId = null;
        // Two projects can share a name; a task stays in its own.
        else if (!projectId || projectById.get(projectId)?.name.toLowerCase() !== name) {
          let p = byName.get(name);
          if (!p) {
            p = newProject({ name: r.project!.trim(), status: 'active' });
            byName.set(name, p);
            created.push(p);
          }
          projectId = p.id;
        }
      }
      if (projectId) goalId = null;
      else if (has('goal')) {
        const title = (r.goal ?? '').trim().toLowerCase();
        if (!title) goalId = null;
        else if (!goalId || goalById.get(goalId)?.title.toLowerCase() !== title) {
          let g = byTitle.get(title);
          if (!g) {
            g = newGoal({ title: r.goal!.trim() });
            byTitle.set(title, g);
            createdGoals.push(g);
          }
          goalId = g.id;
        }
      }
      const prio = r.priority ? pick<Priority>(r.priority, PRIORITIES, existing?.priority ?? 'medium') : undefined;
      const progress = has('progress') ? percent(r.progress!, existing?.progress ?? 0) : existing?.progress ?? 0;
      tasks.push(
        newTask({
          ...(existing ?? {}),
          ...(r.id ? { id: r.id } : {}),
          title: r.title,
          description: r.description ?? existing?.description ?? '',
          projectId,
          goalId,
          status: has('status') ? pick<TaskStatus>(r.status!, TASK_STATUSES, existing?.status ?? 'todo') : existing?.status ?? 'todo',
          importance: rating(r.importance ?? '', existing?.importance ?? 3),
          impact: rating(r.impact ?? '', existing?.impact ?? 3),
          urgency: rating(r.urgency ?? '', existing?.urgency ?? 2),
          ...(prio && prio !== existing?.priority ? { priority: prio, priorityOverride: true } : {}),
          startDate: day(r.startDate, existing?.startDate),
          dueDate: day(r.dueDate, existing?.dueDate),
          estimatedHours: Math.max(0, num(r.estimatedHours ?? '', existing?.estimatedHours ?? 1)),
          actualHours: Math.max(0, num(r.actualHours ?? '', existing?.actualHours ?? 0)),
          progress,
          // "20 of 100" no longer holds once the sheet gives another percentage.
          ...(existing && existing.progress !== progress ? { progressCurrent: null, progressTarget: null } : {}),
          owner: r.owner || existing?.owner || getSettings().ownerName,
          tags: has('tags') ? parseTags(r.tags!.replace(/;/g, ',')) : existing?.tags ?? [],
          completedAt: completedAtFromDay(date(r.completedDate ?? ''), existing?.completedAt ?? null),
          milestone: has('milestone') ? /^(true|yes|1)$/i.test(r.milestone!) : existing?.milestone ?? false,
        }),
      );
    }
    await db.transaction('rw', db.projects, db.goals, db.tasks, async () => {
      await db.projects.bulkPut(created);
      await db.goals.bulkPut(createdGoals);
      await db.tasks.bulkPut(tasks);
    });
    return { kind: 'tasks', count: tasks.length };
  }
  if (keys.includes('name')) {
    const projects: Project[] = [];
    for (const r of rows) {
      if (!r.name) continue;
      const existing = r.id ? await db.projects.get(r.id) : undefined;
      const has = (key: string) => r[key] !== undefined;
      projects.push(
        newProject({
          ...(existing ?? {}),
          ...(r.id ? { id: r.id } : {}),
          name: r.name,
          description: r.description ?? existing?.description ?? '',
          category: pick<ProjectCategory>(r.category ?? '', PROJECT_CATEGORIES, existing?.category ?? 'Work'),
          status: pick<ProjectStatus>(r.status ?? '', PROJECT_STATUSES, existing?.status ?? 'not_started'),
          priority: pick<Priority>(r.priority ?? '', PRIORITIES, existing?.priority ?? 'medium'),
          owner: r.owner || existing?.owner || getSettings().ownerName,
          startDate: day(r.startDate, existing?.startDate),
          endDate: day(r.endDate, existing?.endDate),
          progress: has('progress') ? percent(r.progress!, existing?.progress ?? 0) : existing?.progress ?? 0,
          // A project that works its progress out from its tasks keeps doing so after a trip through a spreadsheet.
          progressMode: existing?.progressMode ?? (r.progress ? 'manual' : 'auto'),
          budget: r.budget ? num(r.budget, 0) : existing?.budget ?? null,
          tags: has('tags') ? parseTags(r.tags!.replace(/;/g, ',')) : existing?.tags ?? [],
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
  // Any saved change counts, in every table: renaming a goal or a person is worth a backup as much as adding a task.
  const tables = new Set<string>(['projects', 'tasks', 'goals', 'notes', 'timeEntries', 'savedViews', 'blobs', ...EXTRA_TABLES]);
  const onChange = (parts: object) => {
    for (const part of Object.keys(parts)) {
      // "idb://orbit/goals/…"
      if (tables.has(part.split('/')[3] ?? '')) return soon();
    }
  };
  Dexie.on('storagemutated', onChange);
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
    Dexie.on.storagemutated.unsubscribe(onChange);
    unsubscribeSettings();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
}

/** Delete every record. Encrypted ones stay unless `sealed` says they go too. */
export async function clearAllData(sealed = false): Promise<void> {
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
      ...extra.filter((t) => sealed || !SEALED_TABLES.includes(t.name as ExtraTable)).map((t) => t.clear()),
    ]);
  });
}

/**
 * Start fresh: keep a restore point of the current data, delete every record, and record an
 * empty latest snapshot so a reload does not bring the old data back. Saved logins stay unless
 * `everything` is set (Delete all data).
 */
export async function startFresh(everything = false): Promise<void> {
  await writeSnapshot(true);
  await clearAllData(everything);
  clearHistory();
  try {
    localStorage.setItem(LATEST_KEY, JSON.stringify(await exportBackup()));
  } catch {
    /* ignore quota errors */
  }
}
