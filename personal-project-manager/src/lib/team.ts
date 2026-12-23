/**
 * Team mode logic: the org tree, who is responsible for what, and the figures behind the people,
 * team and project reports. Pure functions, so they are easy to test and reuse.
 *
 * Privacy rule: a task counts for the team only when it is assigned to someone or sits in a team
 * project. Personal tasks never show up in team views or reports.
 */
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import type { ID, Project, Task } from '@/types/models';
import type { Feedback, Person, ReportingLine } from '@/types/team';

export type PersonMap = Map<ID, Person>;

/** People grouped by manager (null = top of the tree), each list sorted by name. */
export function reportsByManager(people: Person[]): Map<ID | null, Person[]> {
  const ids = new Set(people.map((p) => p.id));
  const out = new Map<ID | null, Person[]>();
  for (const p of people) {
    const m = p.manager_id && ids.has(p.manager_id) ? p.manager_id : null;
    if (!out.has(m)) out.set(m, []);
    out.get(m)!.push(p);
  }
  // Imported data can hold a loop (two people who manage each other). Someone in it goes to the top, so nobody is hidden.
  const seen = new Set<ID>();
  const reach = (id: ID | null) => {
    const todo = [id];
    while (todo.length) for (const p of out.get(todo.pop()!) ?? []) if (!seen.has(p.id)) (seen.add(p.id), todo.push(p.id));
  };
  reach(null);
  for (const p of people) {
    if (seen.has(p.id)) continue;
    const list = out.get(p.manager_id!)!;
    list.splice(list.indexOf(p), 1);
    if (!out.has(null)) out.set(null, []);
    out.get(null)!.push(p);
    seen.add(p.id);
    reach(p.id);
  }
  for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** A person and everyone under them on the main line, plus their dotted-line reports' trees. */
export function subtreeIds(rootId: ID, people: Person[], lines: ReportingLine[] = []): Set<ID> {
  const byManager = reportsByManager(people);
  const out = new Set<ID>();
  const walk = (id: ID) => {
    if (out.has(id)) return;
    out.add(id);
    for (const c of byManager.get(id) ?? []) walk(c.id);
    for (const l of lines) if (l.manager_id === id) walk(l.employee_id);
  };
  walk(rootId);
  return out;
}

/** True when giving `personId` the manager `managerId` would make a loop (someone managing themself). */
export function wouldLoop(personId: ID, managerId: ID | null, people: Person[]): boolean {
  if (!managerId) return false;
  if (managerId === personId) return true;
  const byId = new Map(people.map((p) => [p.id, p]));
  let cur = byId.get(managerId);
  const seen = new Set<ID>();
  while (cur && !seen.has(cur.id)) {
    if (cur.id === personId) return true;
    seen.add(cur.id);
    cur = cur.manager_id ? byId.get(cur.manager_id) : undefined;
  }
  return false;
}

export const isTeamTask = (t: Task, projectById: Map<ID, Project>): boolean =>
  !!t.assigneeId || !!(t.projectId && projectById.get(t.projectId)?.team);

/** Responsible: the assignee; a team task with no assignee is yours. */
export function responsibleId(t: Task, projectById: Map<ID, Project>, meId: ID | null): ID | null {
  if (t.assigneeId) return t.assigneeId;
  return t.projectId && projectById.get(t.projectId)?.team ? meId : null;
}

/** Accountable: the task's own override, else the project's accountable owner. */
export function accountableId(t: Task, projectById: Map<ID, Project>): ID | null {
  if (t.raci?.accountableId) return t.raci.accountableId;
  return (t.projectId && projectById.get(t.projectId)?.team?.accountableId) || null;
}

export type RaciRole = 'R' | 'A' | 'C' | 'I';

/** The roles a person holds on a task ("RA" for a person who does and signs off). */
export function rolesOn(t: Task, personId: ID, projectById: Map<ID, Project>, meId: ID | null): RaciRole[] {
  const r: RaciRole[] = [];
  if (responsibleId(t, projectById, meId) === personId) r.push('R');
  if (accountableId(t, projectById) === personId) r.push('A');
  if (t.raci?.consulted?.includes(personId)) r.push('C');
  if (t.raci?.informed?.includes(personId)) r.push('I');
  return r;
}

/** Local calendar date (`yyyy-MM-dd`) for an ISO timestamp, avoiding UTC off-by-one shifts. */
export function localDayOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  try {
    const d = parseISO(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return format(d, 'yyyy-MM-dd');
  } catch {
    return iso.slice(0, 10);
  }
}

export const doneDay = (t: Task): string | null => localDayOf(t.completedAt);
export const createdDay = (t: Task): string => localDayOf(t.createdAt) ?? t.createdAt.slice(0, 10);

export interface PersonStats {
  open: number;
  overdue: number;
  /** Tasks finished in the period. */
  done: number;
  /** Finished in the period by their due date, as a % of finished ones that had a due date (null when none). */
  onTimePct: number | null;
  /** Average days late for tasks finished late in the period. */
  avgDaysLate: number | null;
  /** Projects where they hold any role (R, A, C, I, or project member). */
  projectIds: ID[];
  /** Open tasks at the end of each week, oldest first (8 weeks up to min(to, today)). */
  loadByWeek: { week: string; open: number }[];
  /** Effort & capacity metrics. */
  openHours: number;
  dueThisWeekHours: number;
  overdueHours: number;
  capacityHours: number;
  utilizationPct: number;
  accountableCount: number;
  consultedCount: number;
  completedTasks: Task[];
}

export function personStats(
  personId: ID,
  tasks: Task[],
  projects: Project[],
  meId: ID | null,
  period: { from: string; to: string },
  today: string,
  person?: Person,
  weekStartsOn: 0 | 1 = 1,
): PersonStats {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const mine = tasks.filter((t) => responsibleId(t, projectById, meId) === personId);
  const open = mine.filter((t) => t.status !== 'done');
  const finished = mine.filter((t) => {
    const d = doneDay(t);
    return t.status === 'done' && d && d >= period.from && d <= period.to;
  });
  const dated = finished.filter((t) => t.dueDate);
  const late = dated.filter((t) => doneDay(t)! > t.dueDate!);

  // Include ALL projects where the person is R, A, C, I, or a project member
  const projectIds = new Set<ID>(mine.map((t) => t.projectId).filter((x): x is ID => !!x));
  for (const t of tasks) {
    if (!t.projectId) continue;
    if (
      t.raci?.accountableId === personId ||
      t.raci?.consulted?.includes(personId) ||
      t.raci?.informed?.includes(personId)
    ) {
      projectIds.add(t.projectId);
    }
  }
  for (const p of projects) {
    if (
      p.team?.accountableId === personId ||
      p.team?.consulted?.includes(personId) ||
      p.team?.informed?.includes(personId) ||
      p.team?.members?.some((m) => m.employee_id === personId)
    ) {
      projectIds.add(p.id);
    }
  }

  // Clamp 8-week load chart end date to today so future weeks aren't plotted flat
  const effectiveEnd = period.to > today ? today : period.to;
  const weeks: { week: string; open: number }[] = [];
  const end = parseISO(effectiveEnd);
  for (let i = 7; i >= 0; i--) {
    const wEnd = format(addDays(startOfWeek(addDays(end, -7 * i), { weekStartsOn }), 6), 'yyyy-MM-dd');
    const n = mine.filter((t) => {
      if (createdDay(t) > wEnd) return false;
      if (t.status !== 'done') return true;
      const d = doneDay(t);
      return !!d && d > wEnd;
    }).length;
    weeks.push({ week: format(parseISO(wEnd), 'd MMM'), open: n });
  }

  const weekAhead = format(addDays(parseISO(today), 7), 'yyyy-MM-dd');
  const taskHrs = (t: Task) => (t.estimatedHours > 0 ? t.estimatedHours : 0.5);
  const openHours = Math.round(open.reduce((s, t) => s + taskHrs(t), 0) * 10) / 10;
  const overdueTasks = open.filter((t) => t.dueDate && t.dueDate < today);
  const overdueHours = Math.round(overdueTasks.reduce((s, t) => s + taskHrs(t), 0) * 10) / 10;
  const dueThisWeek = open.filter((t) => t.dueDate && t.dueDate <= weekAhead);
  const dueThisWeekHours = Math.round(dueThisWeek.reduce((s, t) => s + taskHrs(t), 0) * 10) / 10;
  const capacityHours = Math.max(1, person?.weeklyCapacityHours ?? 40);
  const utilizationPct = Math.round((dueThisWeekHours / capacityHours) * 100);

  const accountableCount = tasks.filter(
    (t) => t.status !== 'done' && accountableId(t, projectById) === personId && responsibleId(t, projectById, meId) !== personId,
  ).length;
  const consultedCount = tasks.filter(
    (t) => t.status !== 'done' && (t.raci?.consulted?.includes(personId) || t.raci?.informed?.includes(personId)),
  ).length;

  return {
    open: open.length,
    overdue: overdueTasks.length,
    done: finished.length,
    onTimePct: dated.length ? Math.round((100 * (dated.length - late.length)) / dated.length) : null,
    avgDaysLate: late.length
      ? Math.round((10 * late.reduce((s, t) => s + differenceInCalendarDays(parseISO(doneDay(t)!), parseISO(t.dueDate!)), 0)) / late.length) / 10
      : null,
    projectIds: [...projectIds],
    loadByWeek: weeks,
    openHours,
    dueThisWeekHours,
    overdueHours,
    capacityHours,
    utilizationPct,
    accountableCount,
    consultedCount,
    completedTasks: finished,
  };
}

/** Feedback about a person in a period, newest first, with the average rating. */
export function feedbackFor(personId: ID, feedback: Feedback[], period?: { from: string; to: string }) {
  const list = feedback
    .filter((f) => f.employee_id === personId && (!period || (f.date >= period.from && f.date <= period.to)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const rated = list.filter((f) => f.rating);
  return {
    list,
    avgRating: rated.length ? Math.round((10 * rated.reduce((s, f) => s + (f.rating ?? 0), 0)) / rated.length) / 10 : null,
    openFollowUps: list.filter((f) => f.follow_up_status === 'open' || f.follow_up_status === 'in_progress').length,
  };
}

/** Accountability gaps on a team project: missing Accountable owner, unassigned tasks, or tasks with no Accountable person. */
export function raciGaps(project: Project, tasks: Task[], meId: ID | null = null): string[] {
  if (!project.team) return [];
  const gaps: string[] = [];
  if (!project.team.accountableId) gaps.push('The project has no Accountable owner.');
  const own = tasks.filter((t) => t.projectId === project.id && t.status !== 'done');
  const noA = own.filter((t) => !t.raci?.accountableId && !project.team?.accountableId).length;
  if (noA > 0) gaps.push(`${noA} open ${noA === 1 ? 'task has' : 'tasks have'} no Accountable person.`);
  const pMap = new Map([[project.id, project]]);
  const noR = own.filter((t) => !responsibleId(t, pMap, meId)).length;
  if (noR > 0) gaps.push(`${noR} open ${noR === 1 ? 'task has' : 'tasks have'} no Responsible assignee.`);
  return gaps;
}

/** Load colour for a person: considers overdue, utilization % (when available), and open task count. */
export function loadTone(open: number, overdue: number, utilizationPct?: number): 'ok' | 'busy' | 'over' {
  if (overdue >= 3 || (utilizationPct != null && utilizationPct >= 100) || open >= 12) return 'over';
  if (overdue >= 1 || (utilizationPct != null && utilizationPct >= 75) || open >= 7) return 'busy';
  return 'ok';
}

/** Initials for an avatar: "Asha Rao" → "AR". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/** Find a person by name: exact, then first name, then prefix (case-insensitive). */
export function findPerson(people: Person[], q: string): Person | undefined {
  const n = q.trim().toLowerCase().replace(/[-_.]+/g, ' ');
  if (!n) return undefined;
  return (
    people.find((p) => p.name.toLowerCase() === n) ??
    people.find((p) => p.name.toLowerCase().split(/\s+/)[0] === n) ??
    people.find((p) => p.name.toLowerCase().startsWith(n))
  );
}

/** The `+token` that selects a person in quick add, e.g. "asha-rao". */
export const personSlug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
