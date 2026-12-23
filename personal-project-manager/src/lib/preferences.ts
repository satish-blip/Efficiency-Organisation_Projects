/** Personal content kept in settings (your routines, saved quotes, check-ins) as part of a backup. */
import type { BackupPreferences } from '@/types/models';
import { MAX_CUSTOM_ROUTINES, sanitizeCustomRoutine } from './customRoutines';
import { getRoutineById, type ActiveRoutineConfig, type CustomRoutine } from './routines';

export type Preferences = Required<BackupPreferences>;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const strings = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length < 100))] : []);

function readActive(x: unknown, routines: readonly CustomRoutine[]): ActiveRoutineConfig | null {
  if (!isObj(x) || typeof x.routineId !== 'string' || !getRoutineById(x.routineId, routines)) return null;
  const wake = Number(x.wakeMinutes);
  const week = Number(x.weekNumber);
  return {
    routineId: x.routineId,
    wakeMinutes: Number.isInteger(wake) && wake >= 0 && wake < 1440 ? wake : getRoutineById(x.routineId, routines)!.defaultWakeMinutes,
    mode: x.mode === 'anchors' ? 'anchors' : 'full',
    weekNumber: (week >= 1 && week <= 4 ? Math.floor(week) : 1) as 1 | 2 | 3 | 4,
    startDate: typeof x.startDate === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.startDate) ? x.startDate : '2026-01-01',
    disabledBlockIds: strings(x.disabledBlockIds),
    showOnToday: x.showOnToday !== false,
    showOnCalendar: x.showOnCalendar === true,
  };
}

function readCheckins(x: unknown): Record<string, string[]> {
  if (!isObj(x)) return {};
  return Object.fromEntries(Object.entries(x).filter(([day]) => /^\d{4}-\d\d-\d\d$/.test(day)).map(([day, ids]) => [day, strings(ids)]));
}

/** Add check-ins day by day, keeping the 60 most recent days. */
export function mergeCheckins(a: Record<string, string[]>, b: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = { ...a };
  for (const [day, ids] of Object.entries(b)) out[day] = [...new Set([...(out[day] ?? []), ...ids])];
  for (const old of Object.keys(out).sort().slice(0, -60)) delete out[old];
  return out;
}

/** Your routines from two places: matched by id, the one edited last wins. */
export function mergeRoutines(mine: readonly CustomRoutine[], theirs: readonly CustomRoutine[]): CustomRoutine[] {
  const out = new Map(mine.map((r) => [r.id, r]));
  for (const r of theirs) {
    const have = out.get(r.id);
    if (!have || r.updatedAt > have.updatedAt) out.set(r.id, r);
  }
  return [...out.values()].slice(0, MAX_CUSTOM_ROUTINES);
}

/**
 * The settings a restore should change. 'replace' brings back what the backup holds; 'merge' adds to
 * what is here and leaves the active routine alone. Backups from before 2.4.0 carry nothing here, and
 * change nothing. Everything read is checked, since a backup is a file anyone can edit.
 */
export function mergePreferences(now: Preferences, saved: unknown, mode: 'replace' | 'merge'): Partial<Preferences> {
  if (!isObj(saved)) return {};
  const out: Partial<Preferences> = {};
  if (Array.isArray(saved.customRoutines)) {
    const theirs = saved.customRoutines.slice(0, MAX_CUSTOM_ROUTINES).map(sanitizeCustomRoutine).filter((r): r is CustomRoutine => r !== null);
    out.customRoutines = mode === 'replace' ? theirs : mergeRoutines(now.customRoutines, theirs);
  }
  if (Array.isArray(saved.wisdomFavorites)) {
    const theirs = strings(saved.wisdomFavorites);
    out.wisdomFavorites = mode === 'replace' ? theirs : [...new Set([...now.wisdomFavorites, ...theirs])];
  }
  if (isObj(saved.routineCheckins)) {
    const theirs = readCheckins(saved.routineCheckins);
    out.routineCheckins = mode === 'replace' ? theirs : mergeCheckins(now.routineCheckins, theirs);
  }
  if (mode === 'replace' && 'activeRoutine' in saved) out.activeRoutine = readActive(saved.activeRoutine, out.customRoutines ?? now.customRoutines);
  return out;
}
