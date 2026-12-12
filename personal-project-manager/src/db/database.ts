/**
 * Persistence layer.
 *
 * Primary store: IndexedDB through Dexie (database "orbit").
 * Fallback: when IndexedDB is unavailable (some browsers block it for file:// pages or private
 * windows) the same Dexie schema runs on an in-memory IndexedDB (fake-indexeddb), hydrated from
 * and saved to the LocalStorage backup, so the app keeps working everywhere.
 */
import Dexie, { type Table } from 'dexie';
import type { Goal, Note, Project, SavedView, Task, TimeEntry } from '@/types/models';

export const SCHEMA_VERSION = 1;

export class OrbitDB extends Dexie {
  projects!: Table<Project, string>;
  tasks!: Table<Task, string>;
  goals!: Table<Goal, string>;
  notes!: Table<Note, string>;
  timeEntries!: Table<TimeEntry, string>;
  savedViews!: Table<SavedView, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(options?: ConstructorParameters<typeof Dexie>[1]) {
    super('orbit', options);
    this.version(SCHEMA_VERSION).stores({
      projects: 'id, name, status, category, priority, owner, startDate, endDate, updatedAt, *tags',
      tasks: 'id, title, status, projectId, priority, dueDate, startDate, completedAt, createdAt, updatedAt, inSprint, *tags, *dependencies',
      goals: 'id, title, targetDate, *projectIds',
      notes: 'id, title, type, projectId, taskId, pinned, updatedAt, *tags',
      timeEntries: 'id, taskId, projectId, start, source',
      savedViews: 'id, name',
      meta: 'key',
    });
  }
}

/** The active database. Replaced by `initDatabase` if IndexedDB cannot be opened. */
export let db = new OrbitDB();

/** True when running on the in-memory fallback rather than real IndexedDB. */
export let usingMemoryFallback = false;

async function canOpen(database: OrbitDB): Promise<boolean> {
  try {
    await database.open();
    return true;
  } catch {
    return false;
  }
}

/** Open the database, falling back to in-memory IndexedDB if the browser refuses. */
export async function initDatabase(): Promise<OrbitDB> {
  let hasIDB = false;
  try {
    hasIDB = typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    hasIDB = false;
  }
  if (hasIDB && (await canOpen(db))) return db;
  const fake = await import('fake-indexeddb');
  db = new OrbitDB({ indexedDB: fake.indexedDB, IDBKeyRange: fake.IDBKeyRange });
  await db.open();
  usingMemoryFallback = true;
  return db;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
