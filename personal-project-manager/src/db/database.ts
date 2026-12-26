/**
 * Persistence layer.
 *
 * Primary store: IndexedDB through Dexie (database "orbit").
 * Fallback: when IndexedDB is unavailable (some browsers block it for file:// pages or private
 * windows) the same Dexie schema runs on an in-memory IndexedDB (fake-indexeddb), hydrated from
 * and saved to the LocalStorage backup, so the app keeps working everywhere.
 */
import Dexie, { type Table } from 'dexie';
import type { Goal, Note, Project, SavedView, StoredBlob, Task, TimeEntry } from '@/types/models';
import type { Feedback, Meeting, Person, ReportingLine, TeamUnit } from '@/types/team';
import type { Activity, Meal, MyFood } from '@/types/wellness';
import type { ExternalCalendar, ExternalEvent } from '@/types/external';
import type { StoredFlow } from '@/types/flows';

export const SCHEMA_VERSION = 5;

/** Tables added after version 1 (Team mode, Wellness, imported calendars, flowcharts). Backups carry them when present. */
export const EXTRA_TABLES = ['people', 'teamUnits', 'reportingLines', 'feedback', 'meetings', 'meals', 'activities', 'foods', 'externalCalendars', 'externalEvents', 'flows'] as const;
export type ExtraTable = (typeof EXTRA_TABLES)[number];

export class OrbitDB extends Dexie {
  projects!: Table<Project, string>;
  tasks!: Table<Task, string>;
  goals!: Table<Goal, string>;
  notes!: Table<Note, string>;
  timeEntries!: Table<TimeEntry, string>;
  savedViews!: Table<SavedView, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  people!: Table<Person, string>;
  teamUnits!: Table<TeamUnit, string>;
  reportingLines!: Table<ReportingLine, string>;
  feedback!: Table<Feedback, string>;
  meetings!: Table<Meeting, string>;
  meals!: Table<Meal, string>;
  activities!: Table<Activity, string>;
  foods!: Table<MyFood, string>;
  blobs!: Table<StoredBlob, string>;
  externalCalendars!: Table<ExternalCalendar, string>;
  externalEvents!: Table<ExternalEvent, string>;
  flows!: Table<StoredFlow, string>;

  constructor(options?: ConstructorParameters<typeof Dexie>[1]) {
    super('orbit', options);
    this.version(1).stores({
      projects: 'id, name, status, category, priority, owner, startDate, endDate, updatedAt, *tags',
      tasks: 'id, title, status, projectId, priority, dueDate, startDate, completedAt, createdAt, updatedAt, inSprint, *tags, *dependencies',
      goals: 'id, title, targetDate, *projectIds',
      notes: 'id, title, type, projectId, taskId, pinned, updatedAt, *tags',
      timeEntries: 'id, taskId, projectId, start, source',
      savedViews: 'id, name',
      meta: 'key',
    });
    // Version 2 adds tables only; existing records are untouched.
    this.version(2).stores({
      tasks: 'id, title, status, projectId, priority, dueDate, startDate, completedAt, createdAt, updatedAt, inSprint, assigneeId, *tags, *dependencies',
      people: 'id, name, manager_id, team_id',
      teamUnits: 'id, name',
      reportingLines: 'id, employee_id, manager_id',
      feedback: 'id, date, employee_id, project_id',
      meetings: 'id, date, project_id',
      meals: 'id, date',
      activities: 'id, date',
      foods: 'id, name',
    });
    // Version 3 adds out-of-line blob storage; existing tables and records are untouched.
    this.version(3).stores({
      blobs: 'id, mime, size, createdAt',
    });
    // Version 4 adds imported calendars; existing tables and records are untouched.
    this.version(4).stores({
      externalCalendars: 'id, name',
      externalEvents: 'id, calendarId',
    });
    // Version 5 adds flowcharts; existing tables and records are untouched.
    this.version(5).stores({
      flows: 'id, name, updatedAt',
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
