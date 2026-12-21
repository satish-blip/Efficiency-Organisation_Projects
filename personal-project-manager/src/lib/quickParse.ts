/**
 * Natural quick-add syntax:
 *   Draft abstract #research @conference !high ~3h friday every week // notes for the description
 *
 *   #tag              add a tag                  @project      assign to a project (name prefix, - for spaces)
 *   +person           Team mode: assign to a person (first name or name prefix, - for spaces)
 *   !critical !high !medium !low  (also !1…!4, !p1…!p4, !urgent, !!! = critical, !! = high)
 *   ~2h  ~30m  ~1h30m ~1.5h       estimate
 *   today tonight tomorrow tmr  mon…sun  next fri  in 3 days  in 2 weeks  next week  next month
 *   eow (Friday)  eom (end of month)  15 jan  jan 15  15/1  15/01/2027  2027-01-15   due date
 *   every day | every week | every 2 weeks | every monday | every month   repeat
 *   *sprint  *milestone  *doing  *review  *done   flags and status
 *   // text           everything after a spaced // becomes the description (URLs such as https:// are kept)
 */
import { addDays, addMonths, addWeeks, endOfMonth, isBefore, nextDay, setYear, startOfDay, type Day } from 'date-fns';
import type { Priority, Project, Recurrence, Task, TaskStatus } from '@/types/models';
import { MAX_ESTIMATE_HOURS, toISODate } from './utils';

export interface QuickParse {
  title: string;
  description: string;
  tags: string[];
  projectId: string | null;
  priority: Priority | null;
  estimatedHours: number | null;
  dueDate: string | null;
  inSprint: boolean;
  milestone: boolean;
  status: TaskStatus | null;
  recurrence: Recurrence | null;
  /** Team mode: the person typed as +name. */
  assigneeId?: string | null;
  /** `@name` that matched a goal rather than a project. */
  goalId?: string | null;
}

/** Goals for `@name`, so a task can go straight to a goal (set by the app shell). */
let quickGoals: { id: string; title: string }[] = [];
export const setQuickGoals = (goals: { id: string; title: string }[]) => {
  quickGoals = goals;
};

/** People for +name (set while Team mode is on; empty otherwise, so + stays plain text). */
let quickPeople: { id: string; name: string }[] = [];
export const setQuickPeople = (people: { id: string; name: string }[]) => {
  quickPeople = people;
};

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAY = '(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday|s)?';
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';

/** Lower-case words only, so "@monthly-reporting-dec-2026" matches "Monthly reporting · Dec 2026". */
const normName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The `@token` that selects a project, e.g. "monthly-reporting-dec-2026". */
export const projectSlug = (name: string) => normName(name).replace(/ /g, '-');

/** A date in the coming year: "15 jan" on 20 Jan means next year's 15 Jan. */
function upcoming(month: number, day: number, today: Date): Date | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  let d = new Date(today.getFullYear(), month, day);
  if (d.getMonth() !== month) return null;
  if (isBefore(d, today)) d = setYear(d, today.getFullYear() + 1);
  return d;
}

export function parseQuickAdd(input: string, projects: Project[], now: Date = new Date()): QuickParse {
  const out: QuickParse = {
    title: '',
    description: '',
    tags: [],
    projectId: null,
    priority: null,
    estimatedHours: null,
    dueDate: null,
    inSprint: false,
    milestone: false,
    status: null,
    recurrence: null,
  };
  const today = startOfDay(now);
  // Only a "//" that starts a word splits off the description, so links (https://…) stay whole.
  const sep = /(^|\s)\/\/(?=\s|$)/.exec(input);
  const desc = sep ? sep.index + sep[1].length : -1;
  let text = ` ${desc >= 0 ? input.slice(0, desc) : input} `;
  if (desc >= 0) out.description = input.slice(desc + 2).trim();
  const take = (re: RegExp, fn: (...m: string[]) => boolean | void) => {
    text = text.replace(re, (...args) => (fn(...(args as string[])) === false ? args[0] : ' '));
  };

  take(/\s#([\w/-]+)/g, (_m, t) => {
    out.tags.push(t.toLowerCase());
  });
  take(/\s!(critical|urgent|high|medium|med|low|p[1-4]|[1-4]|[chml])(?=\s)/gi, (_m, p) => {
    const k = p.toLowerCase();
    const map: Record<string, Priority> = { p1: 'critical', p2: 'high', p3: 'medium', p4: 'low', 1: 'critical', 2: 'high', 3: 'medium', 4: 'low', c: 'critical', h: 'high', m: 'medium', l: 'low', urgent: 'critical', med: 'medium' };
    out.priority = map[k] ?? (k as Priority);
  });
  take(/\s(!{2,3})(?=\s)/g, (_m, bangs) => {
    out.priority = bangs.length === 3 ? 'critical' : 'high';
  });
  take(/\s~(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m)?(?=\s)/gi, (_m, h, mins) => {
    if (!h && !mins) return false;
    out.estimatedHours = Math.min(MAX_ESTIMATE_HOURS, Math.round(((h ? Number(h) : 0) + (mins ? Number(mins) / 60 : 0)) * 100) / 100);
  });
  take(/\s\*(sprint|milestone|ms|doing|progress|review|done|todo)\b/gi, (_m, f) => {
    const k = f.toLowerCase();
    if (k === 'sprint') out.inSprint = true;
    else if (k === 'milestone' || k === 'ms') out.milestone = true;
    else out.status = k === 'doing' || k === 'progress' ? 'in_progress' : (k as TaskStatus);
  });
  take(/\s@([\w-]+)/g, (_m, name) => {
    const q = normName(name);
    const p = projects.find((x) => normName(x.name) === q) ?? projects.find((x) => normName(x.name).startsWith(q)) ?? projects.find((x) => normName(x.name).includes(q));
    if (p) {
      out.projectId = p.id;
      return;
    }
    const g = quickGoals.find((x) => normName(x.title) === q) ?? quickGoals.find((x) => normName(x.title).startsWith(q)) ?? quickGoals.find((x) => normName(x.title).includes(q));
    if (!g) return false;
    out.goalId = g.id;
  });
  if (quickPeople.length)
    take(/\s\+([\p{L}\p{N}][\p{L}\p{N}_.-]*)/gu, (_m, name) => {
      const q = normName(name);
      const p =
        quickPeople.find((x) => normName(x.name) === q) ??
        quickPeople.find((x) => normName(x.name).split(' ')[0] === q) ??
        quickPeople.find((x) => normName(x.name).startsWith(q));
      if (!p) return false;
      out.assigneeId = p.id;
    });

  // Repeats (before dates, so "every monday" also sets the first due date).
  take(new RegExp(`\\s(?:every|each)\\s${WEEKDAY}\\b`, 'i'), (_m, d) => {
    out.recurrence = { frequency: 'weekly', interval: 1, until: null };
    out.dueDate ??= toISODate(nextDay(today, DAYS.indexOf(d.toLowerCase()) as Day));
  });
  take(/\s(?:every|each)\s(?:(\d+)\s)?(day|week|month)s?\b/i, (_m, n, unit) => {
    const u = unit.toLowerCase();
    out.recurrence = { frequency: u === 'day' ? 'daily' : u === 'week' ? 'weekly' : 'monthly', interval: Math.max(1, Number(n) || 1), until: null };
  });

  // Due dates: the first one found wins.
  const due = (d: Date | null) => {
    if (!d || out.dueDate) return false;
    out.dueDate = toISODate(d);
  };
  take(/\s(?:due:?\s?)?(\d{4}-\d{2}-\d{2})(?=\s)/i, (_m, d) => due(new Date(`${d}T00:00:00`)));
  take(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/, (_m, d, mo, y) => {
    if (y) return due(new Date(Number(y.length === 2 ? `20${y}` : y), Number(mo) - 1, Number(d)));
    return due(upcoming(Number(mo) - 1, Number(d), today));
  });
  take(new RegExp(`\\s(\\d{1,2})(?:st|nd|rd|th)?\\s${MONTH}\\b`, 'i'), (_m, d, mo) => due(upcoming(MONTHS.indexOf(mo.toLowerCase()), Number(d), today)));
  take(new RegExp(`\\s${MONTH}\\s(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (_m, mo, d) => due(upcoming(MONTHS.indexOf(mo.toLowerCase()), Number(d), today)));
  take(/\sin\s(\d+)\s(day|week|month)s?\b/i, (_m, n, unit) => {
    const k = Number(n);
    const u = unit.toLowerCase();
    return due(u === 'day' ? addDays(today, k) : u === 'week' ? addWeeks(today, k) : addMonths(today, k));
  });
  take(/\s(next week|next month|end of month|end of week|eom|eow)\b/i, (_m, w) => {
    const k = w.toLowerCase();
    if (k === 'next week') return due(nextDay(today, 1));
    if (k === 'next month') return due(addMonths(today, 1));
    if (k === 'eom' || k === 'end of month') return due(endOfMonth(today));
    return due(today.getDay() === 5 ? today : nextDay(today, 5));
  });
  take(new RegExp(`\\s(?:(?:next|this|on|by)\\s)?${WEEKDAY}\\b`, 'i'), (_m, d) => due(nextDay(today, DAYS.indexOf(d.toLowerCase()) as Day)));
  take(/\s(today|tonight|tomorrow|tmr|tmrw)\b/i, (_m, w) => {
    const k = w.toLowerCase();
    return due(k === 'today' || k === 'tonight' ? today : addDays(today, 1));
  });

  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}

/** Strip list markers so pasted lists ("- ", "1. ", "[ ] ", "• ") become clean task titles. */
export function cleanLine(line: string): { text: string; done: boolean } {
  let text = line.trim();
  let done = false;
  text = text.replace(/^(?:[-*•–]\s+)?\[( |x|X)\]\s*/, (_m, x: string) => {
    done = x.toLowerCase() === 'x';
    return '';
  });
  text = text.replace(/^(?:[-*•–]|\d+[.)])\s+/, '');
  return { text: text.trim(), done };
}

/** Split pasted text into one entry per non-empty line. */
export function splitLines(input: string): { text: string; done: boolean }[] {
  return input
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.text.length > 0);
}

/** Field values picked with buttons in the quick-add bar; typed tokens win over these. */
export type QuickPicks = Partial<Pick<Task, 'projectId' | 'goalId' | 'dueDate' | 'priority' | 'estimatedHours' | 'inSprint' | 'status'>>;

/** Merge a parsed line with picked values and caller defaults into the fields for `newTask`. */
export function quickTaskFields(parsed: QuickParse, picks: QuickPicks = {}, defaults: Partial<Task> = {}): Partial<Task> {
  const priority = parsed.priority ?? picks.priority ?? null;
  let projectId: string | null = defaults.projectId ?? null;
  let goalId: string | null = defaults.goalId ?? null;
  if (parsed.projectId) {
    projectId = parsed.projectId;
    goalId = null;
  } else if (parsed.goalId) {
    goalId = parsed.goalId;
    projectId = null;
  } else if (picks.projectId !== undefined && picks.projectId !== null) {
    projectId = picks.projectId;
    goalId = null;
  } else if (picks.goalId !== undefined && picks.goalId !== null) {
    goalId = picks.goalId;
    projectId = null;
  } else if (picks.projectId === null && picks.goalId === null) {
    projectId = null;
    goalId = null;
  } else if (picks.projectId === null) {
    projectId = null;
  } else if (picks.goalId === null) {
    goalId = null;
  }
  return {
    ...defaults,
    title: parsed.title,
    description: parsed.description || defaults.description || '',
    tags: Array.from(new Set([...(defaults.tags ?? []), ...parsed.tags])),
    projectId,
    goalId,
    dueDate: parsed.dueDate ?? (picks.dueDate !== undefined ? picks.dueDate : defaults.dueDate ?? null),
    estimatedHours: parsed.estimatedHours ?? picks.estimatedHours ?? defaults.estimatedHours ?? 1,
    inSprint: parsed.inSprint || !!picks.inSprint || !!defaults.inSprint,
    milestone: parsed.milestone || !!defaults.milestone,
    status: parsed.status ?? picks.status ?? defaults.status ?? 'todo',
    recurrence: parsed.recurrence ?? defaults.recurrence ?? null,
    ...(parsed.assigneeId ? { assigneeId: parsed.assigneeId } : {}),
    ...(priority ? { priority, priorityOverride: true } : {}),
  };
}
