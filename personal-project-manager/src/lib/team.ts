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

export interface PersonStats {
  open: number;
  overdue: number;
  /** Tasks finished in the period. */
  done: number;
  /** Finished in the period by their due date, as a % of finished ones that had a due date (null when none). */
  onTimePct: number | null;
  /** Average days late for tasks finished late in the period. */
  avgDaysLate: number | null;
  /** Projects where they are Accountable, or Responsible for at least one task. */
  projectIds: ID[];
  /** Open tasks at the end of each week, oldest first (8 weeks to `to`). */
  loadByWeek: { week: string; open: number }[];
}

const doneDay = (t: Task) => (t.completedAt ? t.completedAt.slice(0, 10) : null);

export function personStats(
  personId: ID,
  tasks: Task[],
  projects: Project[],
  meId: ID | null,
  period: { from: string; to: string },
  today: string,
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
  const projectIds = new Set<ID>(mine.map((t) => t.projectId).filter((x): x is ID => !!x));
  for (const p of projects) if (p.team?.accountableId === personId) projectIds.add(p.id);

  const weeks: { week: string; open: number }[] = [];
  const end = parseISO(period.to);
  for (let i = 7; i >= 0; i--) {
    const wEnd = format(addDays(startOfWeek(addDays(end, -7 * i), { weekStartsOn: 1 }), 6), 'yyyy-MM-dd');
    const n = mine.filter((t) => t.createdAt.slice(0, 10) <= wEnd && (!doneDay(t) || doneDay(t)! > wEnd)).length;
    weeks.push({ week: format(parseISO(wEnd), 'd MMM'), open: n });
  }

  return {
    open: open.length,
    overdue: open.filter((t) => t.dueDate && t.dueDate < today).length,
    done: finished.length,
    onTimePct: dated.length ? Math.round((100 * (dated.length - late.length)) / dated.length) : null,
    avgDaysLate: late.length
      ? Math.round((10 * late.reduce((s, t) => s + differenceInCalendarDays(parseISO(doneDay(t)!), parseISO(t.dueDate!)), 0)) / late.length) / 10
      : null,
    projectIds: [...projectIds],
    loadByWeek: weeks,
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

/** Accountability gaps on a team project: tasks with nobody accountable, and no project owner. */
export function raciGaps(project: Project, tasks: Task[]): string[] {
  if (!project.team) return [];
  const gaps: string[] = [];
  if (!project.team.accountableId) gaps.push('The project has no Accountable owner.');
  const own = tasks.filter((t) => t.projectId === project.id && t.status !== 'done');
  const noA = own.filter((t) => !t.raci?.accountableId && !project.team?.accountableId).length;
  if (noA && project.team.accountableId) gaps.push(`${noA} open tasks have no Accountable person.`);
  return gaps;
}

/** Load colour for a count of open tasks: calm, busy, overloaded. */
export function loadTone(open: number, overdue: number): 'ok' | 'busy' | 'over' {
  if (overdue >= 3 || open >= 12) return 'over';
  if (overdue >= 1 || open >= 7) return 'busy';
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
