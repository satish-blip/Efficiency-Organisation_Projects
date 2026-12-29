/**
 * Smart Merge: bring another device's records together with this one's. Pure functions over
 * backups, so the rules are unit-tested directly.
 *
 *  - Records are matched by `id`. The one changed last (`updatedAt`) wins as a whole.
 *  - Some records (people, meals, time entries…) have no `updatedAt`. Each device notes when it saw
 *    such a record change ("stamps", kept in the sync state) and those are compared instead.
 *  - On a tie, or when nobody knows, this device's version stays.
 *  - A deletion is only ever proposed from an explicit mark ("tombstone") the other device wrote when
 *    a record it had was gone. A record that is simply missing over there is never deleted here.
 *  - Nothing is applied by planning: a plan is shown first.
 *
 * Every step is one pass over the records.
 */
import type { BackupFile } from '@/types/models';

export const SYNC_COLLECTIONS = [
  'projects', 'tasks', 'goals', 'notes', 'timeEntries', 'savedViews',
  'people', 'teamUnits', 'reportingLines', 'feedback', 'meetings', 'meals', 'activities', 'foods',
  'externalCalendars', 'flows', 'keyring', 'logins', 'finance', 'customRoutines', 'wisdomFavorites',
] as const;
export type SyncCollection = (typeof SYNC_COLLECTIONS)[number];

/** Shown one by one in the preview; everything else is counted. */
export const MAIN_COLLECTIONS: readonly SyncCollection[] = ['projects', 'tasks', 'goals', 'notes'];

export const COLLECTION_LABEL: Record<SyncCollection, [one: string, many: string]> = {
  projects: ['project', 'projects'],
  tasks: ['task', 'tasks'],
  goals: ['goal', 'goals'],
  notes: ['note', 'notes'],
  timeEntries: ['time entry', 'time entries'],
  savedViews: ['saved view', 'saved views'],
  people: ['person', 'people'],
  teamUnits: ['team', 'teams'],
  reportingLines: ['reporting line', 'reporting lines'],
  feedback: ['feedback entry', 'feedback entries'],
  meetings: ['meeting', 'meetings'],
  meals: ['meal', 'meals'],
  activities: ['activity', 'activities'],
  foods: ['food', 'foods'],
  externalCalendars: ['calendar', 'calendars'],
  flows: ['flowchart', 'flowcharts'],
  keyring: ['vault lock', 'vault locks'],
  logins: ['saved login', 'saved logins'],
  finance: ['finance record', 'finance records'],
  customRoutines: ['routine', 'routines'],
  wisdomFavorites: ['saved quote', 'saved quotes'],
};

export type Row = { id: string; updatedAt?: string } & Record<string, unknown>;

/** What a device remembers between syncs. Keys are "collection:id". */
export interface SyncState {
  /** Last change known for each record; `hash` only for records without their own `updatedAt`. */
  rows: Record<string, { at: string; hash?: string }>;
  tombstones: Record<string, string>;
  /** Deletions from another device the person chose not to follow. */
  kept: Record<string, string>;
}

export const emptySyncState = (): SyncState => ({ rows: {}, tombstones: {}, kept: {} });

/** One device's file in the Sync Folder. */
export interface SyncFile {
  app: 'orbit';
  kind: 'sync';
  format: 1;
  deviceId: string;
  deviceName: string;
  savedAt: string;
  /** Still the built-in sample workspace: other devices leave it alone. */
  sampleData: boolean;
  /** Change times for records without `updatedAt`. */
  stamps: Record<string, string>;
  tombstones: Record<string, string>;
  backup: BackupFile;
}

const isStringMap = (x: unknown): x is Record<string, string> => typeof x === 'object' && x !== null && !Array.isArray(x) && Object.values(x).every((v) => typeof v === 'string');

export function isSyncFile(x: unknown): x is SyncFile {
  const f = x as SyncFile;
  return (
    !!f && typeof f === 'object' && f.app === 'orbit' && f.kind === 'sync' && f.format === 1 &&
    typeof f.deviceId === 'string' && typeof f.deviceName === 'string' && typeof f.savedAt === 'string' &&
    isStringMap(f.stamps) && isStringMap(f.tombstones) &&
    !!f.backup && f.backup.app === 'orbit' && Array.isArray(f.backup.projects) && Array.isArray(f.backup.tasks)
  );
}

const isRow = (x: unknown): x is Row => typeof x === 'object' && x !== null && typeof (x as Row).id === 'string' && (x as Row).id !== '';

/** The records of one kind in a backup, wherever they are kept in it. */
export function rowsOf(b: BackupFile, c: SyncCollection): Row[] {
  const raw: unknown = c === 'customRoutines' ? b.preferences?.customRoutines : c === 'wisdomFavorites' ? b.preferences?.wisdomFavorites?.map((id) => ({ id })) : (b as unknown as Record<string, unknown>)[c];
  return Array.isArray(raw) ? raw.filter(isRow) : [];
}

export const rowKey = (c: SyncCollection, id: string): string => `${c}:${id}`;
export function splitKey(key: string): { collection: SyncCollection; id: string } | null {
  const i = key.indexOf(':');
  const collection = key.slice(0, i) as SyncCollection;
  return i > 0 && SYNC_COLLECTIONS.includes(collection) ? { collection, id: key.slice(i + 1) } : null;
}

/** The same text for the same content, whatever order its fields were written in. */
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((v) => canonical(v ?? null)).join(',')}]`;
  if (typeof x === 'object' && x !== null) {
    const o = x as Record<string, unknown>;
    // A missing field and an empty one mean the same thing here.
    return `{${Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}

/** A short fingerprint (cyrb53) for spotting changes; not for security. */
export function fingerprint(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const sameContent = (a: Row, b: Row): boolean => {
  const { updatedAt: _a, ...x } = a;
  const { updatedAt: _b, ...y } = b;
  return canonical(x) === canonical(y);
};

/** Deletion marks are kept half a year: longer than any device is likely to stay away. */
export const TOMBSTONE_DAYS = 180;

/**
 * Compare the workspace with what was remembered: note when records without `updatedAt` changed,
 * and mark records that are gone. The first time, nothing counts as changed or deleted.
 */
export function trackChanges(before: SyncState, backup: BackupFile, now: string): SyncState {
  const rows: SyncState['rows'] = {};
  const first = Object.keys(before.rows).length === 0;
  for (const c of SYNC_COLLECTIONS) {
    for (const r of rowsOf(backup, c)) {
      const key = rowKey(c, r.id);
      if (r.updatedAt) {
        rows[key] = { at: r.updatedAt };
        continue;
      }
      const hash = fingerprint(canonical(r));
      const prev = before.rows[key];
      rows[key] = { at: prev?.hash === hash ? prev.at : first ? '' : now, hash };
    }
  }
  const oldest = new Date(Date.parse(now) - TOMBSTONE_DAYS * 86_400_000).toISOString();
  const alive = (map: Record<string, string>) => Object.fromEntries(Object.entries(map).filter(([k, at]) => !Object.hasOwn(rows, k) && at >= oldest));
  const tombstones: Record<string, string> = alive(before.tombstones);
  for (const key of Object.keys(before.rows)) if (!Object.hasOwn(rows, key) && !tombstones[key]) tombstones[key] = now;
  const kept = Object.fromEntries(Object.entries(before.kept).filter(([k, at]) => Object.hasOwn(rows, k) && at >= oldest));
  return { rows, tombstones, kept };
}

/** Change times to publish: only for records that do not carry their own. */
export const stampsOf = (s: SyncState): Record<string, string> => Object.fromEntries(Object.entries(s.rows).filter(([, r]) => r.hash !== undefined && r.at).map(([k, r]) => [k, r.at]));

export interface MergeChange {
  collection: SyncCollection;
  key: string;
  /** The other device's version. */
  row: Row;
  /** This device's version, when there is one. */
  local: Row | null;
  at: string;
}

export interface MergePlan {
  deviceId: string;
  deviceName: string;
  savedAt: string;
  added: MergeChange[];
  updated: MergeChange[];
  /** Records the other device deleted after their last change here. */
  deleted: { collection: SyncCollection; key: string; row: Row; at: string }[];
  /** Records that differ but were changed here more recently, so they stay as they are. */
  keptLocal: number;
  /** Routine check-ins to add, by day. */
  checkins: Record<string, string[]>;
}

/** Work out what the other device's file would change here. `local` must be up to date with `backup`. */
export function planMerge(backup: BackupFile, local: SyncState, remote: SyncFile): MergePlan {
  const plan: MergePlan = { deviceId: remote.deviceId, deviceName: remote.deviceName, savedAt: remote.savedAt, added: [], updated: [], deleted: [], keptLocal: 0, checkins: {} };
  for (const c of SYNC_COLLECTIONS) {
    const here = new Map(rowsOf(backup, c).map((r) => [r.id, r]));
    const there = new Set<string>();
    for (const row of rowsOf(remote.backup, c)) {
      there.add(row.id);
      const key = rowKey(c, row.id);
      const at = row.updatedAt ?? remote.stamps[key] ?? '';
      const mine = here.get(row.id);
      if (!mine) {
        // Deleted here after its last change there: it stays deleted.
        const gone = local.tombstones[key];
        if (!gone || at > gone) plan.added.push({ collection: c, key, row, local: null, at });
        continue;
      }
      const mineAt = local.rows[key]?.at ?? mine.updatedAt ?? '';
      if (at === mineAt && row.updatedAt) continue;
      if (sameContent(mine, row)) continue;
      if (at > mineAt) plan.updated.push({ collection: c, key, row, local: mine, at });
      else plan.keptLocal++;
    }
    for (const [id, row] of here) {
      if (there.has(id)) continue;
      const key = rowKey(c, id);
      const at = remote.tombstones[key];
      if (!at || at < (local.rows[key]?.at ?? row.updatedAt ?? '') || local.kept[key] === at) continue;
      plan.deleted.push({ collection: c, key, row, at });
    }
  }
  const mine = backup.preferences?.routineCheckins ?? {};
  const theirs = remote.backup.preferences?.routineCheckins;
  if (typeof theirs === 'object' && theirs !== null) {
    for (const [day, ids] of Object.entries(theirs)) {
      if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Array.isArray(ids)) continue;
      const extra = ids.filter((id) => typeof id === 'string' && !mine[day]?.includes(id));
      if (extra.length) plan.checkins[day] = extra;
    }
  }
  return plan;
}

export const planSize = (p: MergePlan): number => p.added.length + p.updated.length + p.deleted.length + Object.keys(p.checkins).length;

/** Deletions start switched on only when they are few: a device that was cleared should not clear this one. */
export const deletionsLookSafe = (p: MergePlan, localRecords: number): boolean => p.deleted.length <= Math.max(5, localRecords * 0.1);

/** Counts by kind for the summary, main kinds first. */
export function planCounts(p: MergePlan): { collection: SyncCollection; added: number; updated: number; deleted: number }[] {
  const m = new Map<SyncCollection, { added: number; updated: number; deleted: number }>();
  const bump = (c: SyncCollection, k: 'added' | 'updated' | 'deleted') => {
    const v = m.get(c) ?? { added: 0, updated: 0, deleted: 0 };
    v[k]++;
    m.set(c, v);
  };
  p.added.forEach((x) => bump(x.collection, 'added'));
  p.updated.forEach((x) => bump(x.collection, 'updated'));
  p.deleted.forEach((x) => bump(x.collection, 'deleted'));
  return SYNC_COLLECTIONS.filter((c) => m.has(c)).map((c) => ({ collection: c, ...m.get(c)! }));
}

/** "3 tasks, 1 note" */
export function planSummary(p: MergePlan): string {
  const parts = planCounts(p).map(({ collection, added, updated, deleted }) => {
    const n = added + updated + deleted;
    return `${n} ${COLLECTION_LABEL[collection][n === 1 ? 0 : 1]}`;
  });
  const days = Object.keys(p.checkins).length;
  if (days) parts.push(`routine check-ins for ${days} ${days === 1 ? 'day' : 'days'}`);
  return parts.length > 4 ? `${parts.slice(0, 3).join(', ')} and more` : parts.join(', ');
}

/** The remembered state once a plan has been applied. */
export function stateAfterMerge(state: SyncState, plan: MergePlan, withDeletions: boolean): SyncState {
  const rows = { ...state.rows };
  const tombstones = { ...state.tombstones };
  const kept = { ...state.kept };
  for (const x of [...plan.added, ...plan.updated]) {
    rows[x.key] = x.row.updatedAt ? { at: x.row.updatedAt } : { at: x.at, hash: fingerprint(canonical(x.row)) };
    delete tombstones[x.key];
  }
  for (const x of plan.deleted) {
    if (withDeletions) {
      delete rows[x.key];
      tombstones[x.key] = x.at;
    } else kept[x.key] = x.at;
  }
  return { rows, tombstones, kept };
}

/** What to call a record in the preview. */
export function rowTitle(c: SyncCollection, r: Row): string {
  // Encrypted: there is no name to show.
  if (c === 'keyring' || c === 'logins' || c === 'finance') return COLLECTION_LABEL[c][0].replace(/^./, (x) => x.toUpperCase());
  const t = c === 'tasks' || c === 'goals' || c === 'notes' ? r.title : r.name;
  return typeof t === 'string' && t.trim() ? t.trim() : 'Untitled';
}

const FIELD_LABEL: Record<string, string> = {
  title: 'Title', name: 'Name', status: 'Status', priority: 'Priority', dueDate: 'Due', startDate: 'Start', endDate: 'End', targetDate: 'Target', scheduledAt: 'Time on Today',
  progress: 'Progress', projectId: 'Project', description: 'Description', content: 'Text', tags: 'Tags', estimatedHours: 'Estimate', milestone: 'Milestone', attachments: 'Attachments',
  dependencies: 'Order', raci: 'People', team: 'People', assigneeId: 'Assignee', pinned: 'Pinned',
};
/** Follow from other fields, so saying them too would only add noise. */
const QUIET_FIELDS = new Set(['id', 'updatedAt', 'createdAt', 'completedAt', 'order', 'datesFromParent', 'importance', 'impact', 'urgency', 'priorityOverride', 'progressMode']);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-24T09:00" as "24 Dec, 09:00"; "in_progress" as "in progress". */
const readable = (v: string): string => {
  const d = /^\d{4}-(\d\d)-(\d\d)(?:T(\d\d:\d\d))?/.exec(v);
  return d ? `${+d[2]} ${MONTHS[+d[1] - 1]}${d[3] ? `, ${d[3]}` : ''}` : v.replace(/_/g, ' ');
};

/** What changed between two versions of a record: "Status: todo → done", "Text". */
export function changedFields(local: Row, row: Row): string[] {
  const out: string[] = [];
  let other = false;
  for (const k of new Set([...Object.keys(local), ...Object.keys(row)])) {
    if (QUIET_FIELDS.has(k) || canonical(local[k] ?? null) === canonical(row[k] ?? null)) continue;
    const label = FIELD_LABEL[k];
    if (!label) {
      other = true;
      continue;
    }
    const plain = (v: unknown) => (v === null || v === undefined || v === '' ? 'none' : typeof v === 'string' || typeof v === 'number' ? readable(String(v)) : null);
    const [a, b] = [plain(local[k]), plain(row[k])];
    const short = ['title', 'name', 'status', 'priority', 'dueDate', 'startDate', 'endDate', 'targetDate', 'scheduledAt', 'progress', 'estimatedHours'].includes(k);
    const text = short && a !== null && b !== null ? `${label}: ${a} → ${b}` : label;
    if (!out.includes(text)) out.push(text);
  }
  if (!out.length && other) out.push('Details');
  return out;
}
