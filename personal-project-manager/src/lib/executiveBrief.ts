/**
 * The Executive Brief: one page on how the portfolio stands, for a manager or a steering group.
 * Built in single passes over the data, with every list capped so it always fits one page.
 */
import { addDays, format } from 'date-fns';
import { entryHomes, inInterval, periodInterval, type Period } from './metrics';
import { computePortfolioHealth, type RagStatus } from './portfolioHealth';
import { accountableId, doneDay, loadTone, responsibleId } from './team';
import { taskHome } from './taskHome';
import { parseDate, pluralize, shortDate, toISODate } from './utils';
import type { Goal, ID, Project, Task, TimeEntry } from '@/types/models';
import type { Person } from '@/types/team';

export const RAG_LABEL: Record<RagStatus, string> = { green: 'On track', amber: 'At risk', red: 'Off track' };
const RAG_DOT: Record<RagStatus, string> = { green: '🟢', amber: '🟡', red: '🔴' };
const LOAD_LABEL = { ok: 'Balanced', busy: 'Busy', over: 'Over capacity' } as const;

/** Most rows per section; the rest is counted in "+N more". */
export const BRIEF_LIMITS = { health: 8, completed: 6, upcoming: 6, risks: 5, team: 6 } as const;
/** "Upcoming" always means the next two weeks, whatever the period. */
export const UPCOMING_DAYS = 14;

export interface Capped<T> {
  rows: T[];
  more: number;
}

export interface ExecutiveBrief {
  title: string;
  periodLabel: string;
  asOf: string;
  counts: Record<RagStatus, number>;
  tasksDone: number;
  hoursLogged: number;
  health: Capped<{ name: string; rag: RagStatus; progress: number; due: string | null; next: string | null }>;
  completed: Capped<{ title: string; project: string | null; date: string }>;
  upcoming: Capped<{ title: string; project: string | null; date: string }>;
  risks: Capped<{ title: string; detail: string; level: 'red' | 'amber' }>;
  /** Only in Team mode. */
  team: Capped<{ name: string; utilization: number; hours: number; capacity: number; overdue: number; tone: keyof typeof LOAD_LABEL }> | null;
}

export interface BriefInput {
  projects: Project[];
  /** Tasks can sit straight in a goal; without this they would be missed. */
  goals?: Goal[];
  tasks: Task[];
  timeEntries: TimeEntry[];
  progress: Map<ID, number>;
  /** People, when Team mode is on; null leaves the section out. */
  people: Person[] | null;
  meId: ID | null;
  period: Period;
  weekStartsOn: 0 | 1;
  /** Personal projects stay out of a page made to be shared, unless asked for. */
  includePersonal: boolean;
  now: Date;
}

const cap = <T>(rows: T[], n: number): Capped<T> => ({ rows: rows.slice(0, n), more: Math.max(0, rows.length - n) });

export function buildExecutiveBrief(input: BriefInput): ExecutiveBrief {
  const { now, people, meId } = input;
  const today = toISODate(now);
  const until = toISODate(addDays(now, UPCOMING_DAYS));
  const iv = periodInterval(input.period, now, input.weekStartsOn);
  const from = toISODate(iv.start);
  const to = toISODate(iv.end);

  const projects = input.includePersonal ? input.projects : input.projects.filter((p) => p.category !== 'Personal');
  const byId = new Map(projects.map((p) => [p.id, p]));
  const goals = input.goals ?? [];
  const goalById = new Map((input.includePersonal ? goals : goals.filter((g) => g.category !== 'Personal')).map((g) => [g.id, g]));
  // Work in no project and no goal is personal by nature here: it is only counted when personal work is.
  const tasks = input.tasks.filter((t) => (t.projectId ? byId.has(t.projectId) : input.includePersonal || !!(t.goalId && goalById.has(t.goalId))));
  const nameOf = (t: Task) => taskHome(t, byId, goalById)?.label ?? null;

  const health = computePortfolioHealth(projects, tasks, input.timeEntries, input.progress, now, meId);
  const counts: Record<RagStatus, number> = { green: 0, amber: 0, red: 0 };
  for (const r of health) counts[r.rag]++;

  let tasksDone = 0;
  const completed: ExecutiveBrief['completed']['rows'] = [];
  const upcoming: ExecutiveBrief['upcoming']['rows'] = [];
  const late: { task: Task; days: number }[] = [];
  const load = new Map<ID, { hours: number; open: number; overdue: number }>();
  const weekAhead = toISODate(addDays(now, 7));
  for (const t of tasks) {
    if (t.status === 'done') {
      const d = doneDay(t);
      if (!d || d < from || d > to) continue;
      tasksDone++;
      if (t.milestone) completed.push({ title: t.title, project: nameOf(t), date: d });
      continue;
    }
    if (t.milestone && t.dueDate && t.dueDate >= today && t.dueDate <= until) upcoming.push({ title: t.title, project: nameOf(t), date: t.dueDate });
    if (t.dueDate && t.dueDate < today && (t.priority === 'critical' || t.priority === 'high')) late.push({ task: t, days: Math.round((parseDate(today)!.getTime() - parseDate(t.dueDate)!.getTime()) / 86_400_000) });
    if (people) {
      const who = responsibleId(t, byId, meId);
      if (who) {
        const l = load.get(who) ?? { hours: 0, open: 0, overdue: 0 };
        l.open++;
        if (t.dueDate && t.dueDate <= weekAhead) l.hours += t.estimatedHours > 0 ? t.estimatedHours : 0.5;
        if (t.dueDate && t.dueDate < today) l.overdue++;
        load.set(who, l);
      }
    }
  }
  for (const p of projects) {
    if (p.endDate && p.endDate >= today && p.endDate <= until && p.status !== 'completed' && p.status !== 'cancelled') upcoming.push({ title: 'Project deadline', project: p.name, date: p.endDate });
  }
  completed.sort((a, b) => b.date.localeCompare(a.date));
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  late.sort((a, b) => Number(b.task.priority === 'critical') - Number(a.task.priority === 'critical') || b.days - a.days);

  const owner = (p: Project | undefined, t?: Task) => {
    if (!people || !p) return null;
    const id = t ? accountableId(t, byId) : p.team?.accountableId;
    return id ? (people.find((x) => x.id === id)?.name ?? null) : null;
  };
  const projectRisk = (level: 'red' | 'amber') =>
    health.filter((r) => r.rag === level).map((r) => ({ title: r.project.name, detail: [r.reasons.slice(0, 2).join('; '), owner(r.project)].filter(Boolean).join(' · '), level }));
  const risks: ExecutiveBrief['risks']['rows'] = [
    ...projectRisk('red'),
    ...late.map(({ task: t, days }) => ({
      title: t.title,
      detail: [`${t.priority === 'critical' ? 'Critical' : 'High'}, ${pluralize(days, 'day')} overdue`, nameOf(t)].filter(Boolean).join(' · '),
      level: t.priority === 'critical' ? ('red' as const) : ('amber' as const),
    })),
    ...projectRisk('amber'),
  ];

  const team = people
    ? cap(
        people
          .map((p) => {
            const l = load.get(p.id) ?? { hours: 0, open: 0, overdue: 0 };
            const capacity = Math.max(1, p.weeklyCapacityHours ?? 40);
            const utilization = Math.round((l.hours / capacity) * 100);
            return { name: p.name, utilization, hours: Math.round(l.hours * 10) / 10, capacity, overdue: l.overdue, tone: loadTone(l.open, l.overdue, utilization) };
          })
          .sort((a, b) => b.utilization - a.utilization || b.overdue - a.overdue || a.name.localeCompare(b.name)),
        BRIEF_LIMITS.team,
      )
    : null;

  const entryHome = entryHomes(projects, [...goalById.values()], input.tasks);
  let minutes = 0;
  for (const e of input.timeEntries) if (inInterval(e.start, iv) && (e.projectId ? byId.has(e.projectId) : input.includePersonal || !!entryHome(e))) minutes += e.minutes;

  return {
    title: { week: 'Weekly', month: 'Monthly', quarter: 'Quarterly' }[input.period as 'week' | 'month' | 'quarter'] + ' executive brief',
    periodLabel: `${format(iv.start, 'd MMM')} to ${format(iv.end, 'd MMM yyyy')}`,
    asOf: format(now, 'd MMM yyyy'),
    counts,
    tasksDone,
    hoursLogged: Math.round((minutes / 60) * 10) / 10,
    health: cap(
      health.map((r) => ({ name: r.project.name, rag: r.rag, progress: r.progress, due: r.project.endDate ?? null, next: r.nextMilestone?.replace(/ \(\d{4}-\d\d-\d\d\)$/, '') ?? null })),
      BRIEF_LIMITS.health,
    ),
    completed: cap(completed, BRIEF_LIMITS.completed),
    upcoming: cap(upcoming, BRIEF_LIMITS.upcoming),
    risks: cap(risks, BRIEF_LIMITS.risks),
    team,
  };
}

/** Names are typed by people: keep them on one line and stop them from starting formatting. */
const md = (s: string): string => s.replace(/\s+/g, ' ').trim().replace(/([*`[\]])/g, '\\$1');

/** Markdown with short lists instead of tables, which chat and email apps do not draw. */
export function briefToMarkdown(b: ExecutiveBrief): string {
  const out: string[] = [`**${b.title}** · ${b.periodLabel}`, '', summaryLine(b), ''];
  const section = <T>(title: string, list: Capped<T>, row: (x: T) => string, empty: string) => {
    out.push(`**${title}**`, '');
    if (!list.rows.length) out.push(empty);
    for (const x of list.rows) out.push(`- ${row(x)}`);
    if (list.more) out.push(`- +${list.more} more`);
    out.push('');
  };
  const where = (p: string | null) => (p ? ` (${md(p)})` : '');
  section(
    'Portfolio health',
    b.health,
    (r) => [`${RAG_DOT[r.rag]} ${md(r.name)}: ${RAG_LABEL[r.rag]}, ${r.progress}%`, r.due ? `due ${shortDate(r.due)}` : '', r.next ? `next: ${md(r.next)}` : ''].filter(Boolean).join(', '),
    'No active projects.',
  );
  section('Completed milestones', b.completed, (r) => `${md(r.title)}${where(r.project)}, ${shortDate(r.date)}`, 'None this period.');
  section(`Next ${UPCOMING_DAYS} days`, b.upcoming, (r) => `${shortDate(r.date)}: ${md(r.title)}${where(r.project)}`, 'No milestones due.');
  section('Top risks and blockers', b.risks, (r) => `${RAG_DOT[r.level]} ${md(r.title)}: ${md(r.detail)}`, 'None right now.');
  if (b.team) section('Team load, next 7 days', b.team, (r) => `${md(r.name)}: ${r.utilization}% (${r.hours}h of ${r.capacity}h), ${LOAD_LABEL[r.tone]}${r.overdue ? `, ${r.overdue} overdue` : ''}`, 'No people yet.');
  return `${out.join('\n').trim()}\n`;
}

export function summaryLine(b: ExecutiveBrief): string {
  const n = b.counts.green + b.counts.amber + b.counts.red;
  return [
    n ? `${pluralize(n, 'active project')}: ${b.counts.green} on track, ${b.counts.amber} at risk, ${b.counts.red} off track.` : 'No active projects.',
    `${pluralize(b.tasksDone, 'task')} completed${b.hoursLogged ? `, ${b.hoursLogged}h logged` : ''}.`,
  ].join(' ');
}

export const loadLabel = (tone: keyof typeof LOAD_LABEL): string => LOAD_LABEL[tone];
