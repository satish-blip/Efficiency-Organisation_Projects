/**
 * Custom routines: duplicate one of the ten built-in routines or start from scratch, then edit it.
 *
 * Pure functions (no storage, no React) so they are unit-tested directly. The editor only ever
 * moves the line between two neighbouring blocks, splits a block or merges one away, so a day
 * stays gapless from 00:00 to 24:00 while it is being edited; `validateRoutine` still checks every
 * day before saving, and `sanitizeCustomRoutine` checks routines that arrive in a backup.
 */
import {
  applyOverrides,
  fmtMin,
  ROUTINE_CATEGORIES,
  type CustomRoutine,
  type RoutineBasis,
  type RoutineBlock,
  type RoutineCategory,
  type RoutineDayOverride,
  type RoutineMonthWeek,
  type RoutineTemplate,
} from './routines';

export const SLEEP_FLOOR_MIN = 420;
export const MIN_BLOCK_MIN = 5;
export const DAY_MIN = 1440;
export const MAX_CUSTOM_ROUTINES = 50;
const MAX_NAME = 80;
const MAX_TEXT = 300;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export interface RoutineIssue {
  /** null = the everyday schedule, 0–6 = Monday–Sunday. */
  weekday: number | null;
  message: string;
}

export const sleepMinutesOf = (blocks: readonly RoutineBlock[]): number =>
  blocks.reduce((s, x) => (x.category === 'sleep' ? s + (x.endMin - x.startMin) : s), 0);

/** Everything wrong with one 24-hour day: gaps, overlaps, empty names and less than 7 hours of sleep. */
export function validateDay(blocks: readonly RoutineBlock[]): string[] {
  if (!blocks.length) return ['Add at least one block.'];
  const out: string[] = [];
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
  let at = 0;
  for (const seg of sorted) {
    const span = `${fmtMin(seg.startMin)}–${fmtMin(seg.endMin)}`;
    if (!Number.isInteger(seg.startMin) || !Number.isInteger(seg.endMin) || seg.startMin < 0 || seg.endMin > DAY_MIN || seg.endMin <= seg.startMin) {
      out.push(`${span} is not a valid time range.`);
      continue;
    }
    if (seg.startMin > at) out.push(`Nothing is planned from ${fmtMin(at)} to ${fmtMin(seg.startMin)}.`);
    if (seg.startMin < at) out.push(`Two blocks overlap at ${fmtMin(seg.startMin)}.`);
    if (!seg.activity.trim()) out.push(`Name the ${span} block.`);
    if (!ROUTINE_CATEGORIES[seg.category]) out.push(`Pick a category for the ${span} block.`);
    at = Math.max(at, seg.endMin);
  }
  if (at < DAY_MIN) out.push(`Nothing is planned from ${fmtMin(at)} to 24:00.`);
  const sleep = sleepMinutesOf(sorted);
  if (sleep < SLEEP_FLOOR_MIN) out.push(`Sleep adds up to ${formatSpan(sleep)}. Keep at least 7h.`);
  return out;
}

export function formatSpan(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** The full 24 hours a weekday ends up with (0 = Monday). */
export function dayBlocks(r: Pick<RoutineTemplate, 'baseDay' | 'week'>, weekday: number): RoutineBlock[] {
  return applyOverrides(r.baseDay, r.week.find((w) => w.weekday === weekday)?.overrides ?? []);
}

/** Check the name, the everyday schedule and every weekday that differs from it. */
export function validateRoutine(r: Pick<RoutineTemplate, 'name' | 'baseDay' | 'week'>): RoutineIssue[] {
  const issues: RoutineIssue[] = [];
  if (!r.name.trim()) issues.push({ weekday: null, message: 'Give the routine a name.' });
  for (const message of validateDay(r.baseDay)) issues.push({ weekday: null, message });
  for (const w of r.week) {
    if (!w.overrides.length) continue;
    for (const message of validateDay(dayBlocks(r, w.weekday))) issues.push({ weekday: w.weekday, message });
  }
  return issues;
}

/* ------------------------------------------------------------------------------- Editing a day */

const mine = (x: RoutineBlock, patch: Partial<RoutineBlock>): RoutineBlock => ({ ...x, ...patch, basis: 'custom' });

/** Change a block's name or category. The block becomes "Yours": its source no longer applies. */
export function editBlock(blocks: readonly RoutineBlock[], i: number, patch: Partial<Pick<RoutineBlock, 'activity' | 'category'>>): RoutineBlock[] {
  return blocks.map((x, k) => (k === i ? mine(x, patch) : x));
}

/** Move the line between block `i - 1` and block `i` to `min`, keeping both at least five minutes long. */
export function moveBoundary(blocks: readonly RoutineBlock[], i: number, min: number): RoutineBlock[] {
  if (i <= 0 || i >= blocks.length) return [...blocks];
  const at = Math.max(blocks[i - 1].startMin + MIN_BLOCK_MIN, Math.min(blocks[i].endMin - MIN_BLOCK_MIN, Math.round(min)));
  return blocks.map((x, k) => (k === i - 1 ? mine(x, { endMin: at }) : k === i ? mine(x, { startMin: at }) : x));
}

/** The times the line above block `i` can move to, every five minutes, including where it is now. */
export function boundaryOptions(blocks: readonly RoutineBlock[], i: number): number[] {
  if (i <= 0 || i >= blocks.length) return [];
  const lo = blocks[i - 1].startMin + MIN_BLOCK_MIN;
  const hi = blocks[i].endMin - MIN_BLOCK_MIN;
  const out = new Set<number>([blocks[i].startMin]);
  for (let m = Math.ceil(lo / 5) * 5; m <= hi; m += 5) out.add(m);
  return [...out].sort((a, b) => a - b);
}

/** Split a block in two at its middle (to the nearest five minutes); the second half is ready to be renamed. */
export function splitBlock(blocks: readonly RoutineBlock[], i: number): RoutineBlock[] {
  const x = blocks[i];
  if (!x || x.endMin - x.startMin < MIN_BLOCK_MIN * 2) return [...blocks];
  const mid = Math.max(x.startMin + MIN_BLOCK_MIN, Math.min(x.endMin - MIN_BLOCK_MIN, Math.round((x.startMin + x.endMin) / 10) * 5));
  return [...blocks.slice(0, i), mine(x, { endMin: mid }), mine(x, { startMin: mid }), ...blocks.slice(i + 1)];
}

/** Remove a block; the one before it (or after, for the first) takes over its time. */
export function removeBlock(blocks: readonly RoutineBlock[], i: number): RoutineBlock[] {
  if (blocks.length <= 1 || !blocks[i]) return [...blocks];
  const gone = blocks[i];
  const rest = blocks.filter((_, k) => k !== i);
  const heir = i === 0 ? 0 : i - 1;
  return rest.map((x, k) => (k === heir ? mine(x, i === 0 ? { startMin: gone.startMin } : { endMin: gone.endMin }) : x));
}

/* ------------------------------------------------------------------------- Creating and saving */

const sameBlocks = (a: readonly RoutineBlock[], b: readonly RoutineBlock[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => x.startMin === b[i].startMin && x.endMin === b[i].endMin && x.activity === b[i].activity && x.category === b[i].category);

/** Wake and lights-out times, sleep and evidence hours, worked out from the everyday schedule. */
export function deriveFacts(base: readonly RoutineBlock[]): Pick<RoutineTemplate, 'defaultWakeMinutes' | 'defaultLightsOutMinutes' | 'sleepHours' | 'darHours'> {
  const day = [...base].sort((a, b) => a.startMin - b.startMin);
  // Join sleep blocks that touch (also across midnight): the longest run is the night.
  const runs: { start: number; end: number }[] = [];
  for (const x of day) {
    if (x.category !== 'sleep') continue;
    const last = runs[runs.length - 1];
    if (last && last.end === x.startMin) last.end = x.endMin;
    else runs.push({ start: x.startMin, end: x.endMin });
  }
  if (runs.length > 1 && runs[0].start === 0 && runs[runs.length - 1].end === DAY_MIN) {
    const evening = runs.pop()!;
    runs[0] = { start: evening.start - DAY_MIN, end: runs[0].end };
  }
  const night = [...runs].sort((a, b) => b.end - b.start - (a.end - a.start))[0] ?? { start: 0, end: 0 };
  const hours = (basis: RoutineBasis) => Math.round((day.reduce((s, x) => (x.basis === basis ? s + x.endMin - x.startMin : s), 0) / 60) * 100) / 100;
  return {
    defaultWakeMinutes: night.end % DAY_MIN,
    defaultLightsOutMinutes: (night.start + DAY_MIN) % DAY_MIN,
    sleepHours: Math.round((sleepMinutesOf(day) / 60) * 100) / 100,
    darHours: { d: hours('documented'), a: hours('adapted'), r: hours('reconstructed') },
  };
}

const plainWeek = (): RoutineDayOverride[] =>
  WEEKDAYS.map((_, weekday) => ({
    weekday: weekday as RoutineDayOverride['weekday'],
    dayType: 'Everyday',
    basis: 'custom' as const,
    summary: 'Same as every day',
    overrides: [],
  }));

const GENTLE_MONTH: RoutineMonthWeek[] = [
  { week: 1, focus: 'Settle the edges', switchOn: 'Wake time, bedtime and meals', change: 'Keep the same wake time all week', basis: 'custom', anchorCategories: ['meals'] },
  { week: 2, focus: 'Add movement', switchOn: 'Move blocks', change: 'Shorten anything that felt too long', basis: 'custom', anchorCategories: ['meals', 'move'] },
  { week: 3, focus: 'Protect focus', switchOn: 'Work and Study blocks', change: 'Move your hardest block to your best hour', basis: 'custom', anchorCategories: ['meals', 'move', 'work', 'study'] },
  { week: 4, focus: 'The whole day', switchOn: 'Every block', change: 'Drop what did not help', basis: 'custom', anchorCategories: ['meals', 'move', 'work', 'study', 'reflect', 'chores', 'social'] },
];

/** "High Desert Studio (copy)", then "(copy 2)" and so on, never clashing with a name already in use. */
export function copyName(name: string, taken: readonly string[]): string {
  const root = name.replace(/ \(copy(?: \d+)?\)$/, '');
  const used = new Set(taken.map((x) => x.toLowerCase()));
  for (let n = 1; ; n++) {
    const next = `${root} (copy${n > 1 ? ` ${n}` : ''})`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

/** An editable copy of any routine. Its unedited blocks keep their evidence labels. */
export function duplicateRoutine(source: RoutineTemplate, id: string, now: string, taken: readonly string[] = []): CustomRoutine {
  const copy = structuredClone(source) as RoutineTemplate;
  return {
    ...copy,
    id,
    name: copyName(source.name, taken),
    genre: 'Custom',
    categoryLabel: 'Yours',
    // Zen Temple Day follows calendar dates, which a weekday editor cannot show: the copy starts as a plain week.
    week: source.dateBasedMonth ? plainWeek() : copy.week,
    dateBasedMonth: undefined,
    custom: true,
    sourceName: source.name,
    createdAt: now,
    updatedAt: now,
  };
}

/** A new routine with just a night's sleep and an open day to split up. */
export function blankRoutine(id: string, now: string): CustomRoutine {
  const seg = (startMin: number, endMin: number, activity: string, category: RoutineCategory): RoutineBlock => ({ startMin, endMin, activity, category, basis: 'custom' });
  const baseDay = [seg(0, 420, 'Sleep', 'sleep'), seg(420, 1350, 'Open time', 'social'), seg(1350, DAY_MIN, 'Sleep', 'sleep')];
  return {
    id,
    name: '',
    tagline: '',
    genre: 'Custom',
    categoryLabel: 'Yours',
    ...deriveFacts(baseDay),
    evidenceSummary: 'Your own routine. No historical source is claimed.',
    adaptedNote: '',
    themePalette: { bg: '#FBFBFC', surface: '#F4F4F5', text: '#18181B', accent: '#5B5BD6', accent2: '#12A594' },
    baseDay,
    week: plainWeek(),
    month: structuredClone(GENTLE_MONTH),
    custom: true,
    sourceName: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** Tidy a routine before saving: trim names, drop weekday changes that equal the everyday schedule, refresh the facts. */
export function finishRoutine(r: CustomRoutine, now: string): CustomRoutine {
  const tidy = (list: readonly RoutineBlock[]) => [...list].sort((a, b) => a.startMin - b.startMin).map((x) => ({ ...x, activity: x.activity.trim().slice(0, MAX_TEXT) }));
  const baseDay = tidy(r.baseDay);
  return {
    ...r,
    name: r.name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME),
    tagline: r.tagline.trim().slice(0, MAX_TEXT),
    baseDay,
    week: r.week.map((w) => {
      const same = !w.overrides.length || sameBlocks(applyOverrides(baseDay, tidy(w.overrides)), baseDay);
      return { ...w, dayType: w.dayType.trim().slice(0, MAX_NAME) || 'Everyday', overrides: same ? [] : tidy(w.overrides) };
    }),
    ...deriveFacts(baseDay),
    updatedAt: now,
  };
}

/* -------------------------------------------------------------------- Routines from a backup */

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max = MAX_TEXT, d = ''): string => (typeof x === 'string' ? x.slice(0, max) : d);
const BASES = new Set<RoutineBasis>(['documented', 'adapted', 'reconstructed', 'custom']);
const basisOf = (x: unknown): RoutineBasis => (BASES.has(x as RoutineBasis) ? (x as RoutineBasis) : 'custom');
const HEX = /^#[0-9a-f]{6}$/i;

function readBlocks(x: unknown): RoutineBlock[] | null {
  if (!Array.isArray(x) || x.length > 288) return null;
  const out: RoutineBlock[] = [];
  for (const row of x) {
    if (!isObj(row) || typeof row.startMin !== 'number' || typeof row.endMin !== 'number') return null;
    if (typeof row.category !== 'string' || !Object.hasOwn(ROUTINE_CATEGORIES, row.category)) return null;
    out.push({ startMin: row.startMin, endMin: row.endMin, activity: str(row.activity), category: row.category as RoutineCategory, basis: basisOf(row.basis) });
  }
  return out;
}

/** Rebuild a routine from untrusted JSON, or null when it is not a valid 24-hour routine. */
export function sanitizeCustomRoutine(x: unknown): CustomRoutine | null {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id || x.id.length > 100) return null;
  const baseDay = readBlocks(x.baseDay);
  if (!baseDay) return null;
  const created = str(x.createdAt, 40) || new Date(0).toISOString();
  const blank = blankRoutine(x.id, created);
  const week = plainWeek();
  if (Array.isArray(x.week)) {
    for (const w of x.week) {
      if (!isObj(w) || typeof w.weekday !== 'number' || !week[w.weekday]) continue;
      const overrides = readBlocks(w.overrides);
      if (!overrides) return null;
      week[w.weekday] = { ...week[w.weekday], dayType: str(w.dayType, MAX_NAME, 'Everyday'), summary: str(w.summary), basis: basisOf(w.basis), overrides };
    }
  }
  const month = GENTLE_MONTH.map((m, i): RoutineMonthWeek => {
    const row: unknown = Array.isArray(x.month) ? x.month[i] : null;
    if (!isObj(row) || !Array.isArray(row.anchorCategories)) return structuredClone(m);
    return {
      week: m.week,
      focus: str(row.focus),
      switchOn: str(row.switchOn),
      change: str(row.change),
      basis: basisOf(row.basis),
      anchorCategories: row.anchorCategories.filter((c): c is RoutineCategory => typeof c === 'string' && Object.hasOwn(ROUTINE_CATEGORIES, c)),
    };
  });
  const palette = isObj(x.themePalette) ? x.themePalette : {};
  const hex = (k: keyof RoutineTemplate['themePalette']) => (HEX.test(str(palette[k])) ? str(palette[k]) : blank.themePalette[k]);
  const out: CustomRoutine = {
    ...blank,
    name: str(x.name, MAX_NAME),
    tagline: str(x.tagline),
    evidenceSummary: str(x.evidenceSummary, 600, blank.evidenceSummary),
    adaptedNote: str(x.adaptedNote, 600),
    themePalette: { bg: hex('bg'), surface: hex('surface'), text: hex('text'), accent: hex('accent'), accent2: hex('accent2') },
    ...(x.clinicianPrompt === true ? { clinicianPrompt: true } : {}),
    ...(typeof x.scaledSession === 'string' ? { scaledSession: str(x.scaledSession, 600) } : {}),
    ...(x.noReflectScoring === true ? { noReflectScoring: true } : {}),
    baseDay,
    week,
    month,
    sourceName: typeof x.sourceName === 'string' ? str(x.sourceName, MAX_NAME) : null,
  };
  if (validateRoutine(out).length) return null;
  return finishRoutine(out, str(x.updatedAt, 40) || created);
}
