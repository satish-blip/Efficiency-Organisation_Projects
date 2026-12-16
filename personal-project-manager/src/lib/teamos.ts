/**
 * Moving a team between Team OS and Orbit.
 *
 *  - In: the Team OS data saved in this browser (same site, key `teamos-lite-v1`), a Team OS backup
 *    (.json), an Employees sheet (.csv), or pasted lines/rows.
 *  - Out: a Team OS backup Team OS can restore, an Employees CSV, or straight into Team OS on this
 *    device (Team OS's current data is kept as a Team OS snapshot first).
 *
 * Records are matched by name (people, teams, projects) so importing again updates rather than
 * duplicates. Each import is planned first (new / changed / unchanged / errors), then applied.
 */
import { db } from '@/db/database';
import { newProject, newTask } from '@/db/repository';
import type { ID, Priority, Project, ProjectStatus, Task, TaskStatus } from '@/types/models';
import type { Feedback, Meeting, Person, ReportingLine, TeamUnit } from '@/types/team';
import { parseCSV } from './csv';
import { nowISO, todayISO, toISODate, uid } from './utils';
import { addDays, parseISO } from 'date-fns';
import { wouldLoop } from './team';

export const TEAMOS_KEY = 'teamos-lite-v1';
const TEAMOS_SNAPS = 'teamos-lite-snaps';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface TeamOSProject {
  id: string;
  name: string;
  client?: string;
  description?: string;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  priority?: string;
  project_manager_id?: string | null;
  members?: { employee_id: string; role?: string; allocation_pct?: number }[];
  milestones?: { name: string; due_date: string | null; status: string }[];
}
export interface TeamOSTask {
  id: string;
  name: string;
  description?: string;
  project_id?: string | null;
  assignee_id?: string | null;
  priority?: string;
  due_date?: string | null;
  status?: string;
  progress?: number;
  completed_at?: string | null;
}
export interface TeamOSData {
  v: number;
  teams: TeamUnit[];
  people: Person[];
  lines: ReportingLine[];
  projects: TeamOSProject[];
  tasks: TeamOSTask[];
  feedback: Feedback[];
  meetings: Meeting[];
  bin?: unknown[];
  audit?: { at: string; what: string }[];
}

export const emptyTeamOS = (): TeamOSData => ({ v: 1, teams: [], people: [], lines: [], projects: [], tasks: [], feedback: [], meetings: [], bin: [], audit: [] });

export function isTeamOSData(x: unknown): x is TeamOSData {
  const d = x as TeamOSData;
  return !!d && typeof d === 'object' && Array.isArray(d.people) && (Array.isArray(d.teams) || Array.isArray(d.projects));
}

/** Team OS data saved in this browser, or null when there is none. */
export function readTeamOSLocal(): TeamOSData | null {
  try {
    const raw = localStorage.getItem(TEAMOS_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return isTeamOSData(d) && d.people.length ? { ...emptyTeamOS(), ...d } : null;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- status mapping */
const P_IN: Record<string, ProjectStatus> = { not_started: 'not_started', in_progress: 'active', on_hold: 'on_hold', completed: 'completed' };
const T_IN: Record<string, TaskStatus> = { not_started: 'todo', in_progress: 'in_progress', blocked: 'in_progress', waiting: 'in_progress', completed: 'done' };
const P_OUT: Record<ProjectStatus, string> = {
  not_started: 'not_started', planning: 'not_started', active: 'in_progress', blocked: 'in_progress', waiting: 'in_progress',
  on_hold: 'on_hold', completed: 'completed', cancelled: 'completed',
};
const T_OUT: Record<TaskStatus, string> = { todo: 'not_started', in_progress: 'in_progress', review: 'in_progress', done: 'completed' };
const PRIOS: Priority[] = ['critical', 'high', 'medium', 'low'];
const prio = (v?: string): Priority => (PRIOS.includes(v as Priority) ? (v as Priority) : 'medium');

const key = (s: string | null | undefined) => String(s ?? '').trim().toLowerCase();

/* ---------------------------------------------------------------- planning an import */
export type Kind = 'people' | 'teams' | 'lines' | 'projects' | 'tasks' | 'feedback' | 'meetings';
export interface ImportPlan {
  counts: Record<Kind, { new: number; changed: number; unchanged: number }>;
  errors: string[];
  /** Writes the plan in one transaction. */
  apply: () => Promise<void>;
  empty: boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Plan merging Team OS data into Orbit. Ids in the file are mapped to existing Orbit ids by name,
 * so the same team imported twice changes nothing the second time.
 */
export async function planTeamImport(src: TeamOSData): Promise<ImportPlan> {
  const [people, teams, lines, feedback, meetings, projects, tasks] = await Promise.all([
    db.people.toArray(), db.teamUnits.toArray(), db.reportingLines.toArray(), db.feedback.toArray(), db.meetings.toArray(),
    db.projects.toArray(), db.tasks.toArray(),
  ]);
  const counts = Object.fromEntries(
    (['people', 'teams', 'lines', 'projects', 'tasks', 'feedback', 'meetings'] as Kind[]).map((k) => [k, { new: 0, changed: 0, unchanged: 0 }]),
  ) as ImportPlan['counts'];
  const errors: string[] = [];
  const tally = (k: Kind, before: unknown, after: unknown) => counts[k][before === undefined ? 'new' : same(before, after) ? 'unchanged' : 'changed']++;

  // Teams
  const teamId = new Map<string, ID>();
  const teamByName = new Map(teams.map((t) => [key(t.name), t]));
  const outTeams: TeamUnit[] = [];
  for (const t of src.teams ?? []) {
    if (!t?.name) continue;
    const ex = teamByName.get(key(t.name));
    const rec: TeamUnit = { id: ex?.id ?? uid(), name: t.name.trim(), description: t.description ?? ex?.description ?? '', parent_team_id: null };
    teamId.set(t.id, rec.id);
    teamByName.set(key(rec.name), rec);
    outTeams.push(rec);
  }
  for (const t of src.teams ?? []) {
    const rec = outTeams.find((x) => x.id === teamId.get(t.id));
    if (rec) rec.parent_team_id = t.parent_team_id ? teamId.get(t.parent_team_id) ?? null : null;
  }
  for (const rec of outTeams) tally('teams', teams.find((x) => x.id === rec.id), rec);

  // People (two passes: ids first, then managers)
  const personId = new Map<string, ID>();
  const personByName = new Map(people.map((p) => [key(p.name), p]));
  const seen = new Set<string>();
  const outPeople: Person[] = [];
  for (const p of src.people ?? []) {
    if (!p?.name?.trim()) {
      errors.push('A person with no name was skipped.');
      continue;
    }
    if (seen.has(key(p.name))) {
      errors.push(`"${p.name}" appears twice; the first one was used.`);
      personId.set(p.id, personByName.get(key(p.name))!.id);
      continue;
    }
    seen.add(key(p.name));
    const ex = personByName.get(key(p.name));
    const rec: Person = {
      id: ex?.id ?? uid(),
      name: p.name.trim(),
      job_title: p.job_title ?? '',
      manager_id: null,
      team_id: p.team_id ? teamId.get(p.team_id) ?? null : null,
      skills: Array.isArray(p.skills) ? p.skills : [],
      responsibilities: p.responsibilities ?? '',
      notes: p.notes ?? '',
    };
    personId.set(p.id, rec.id);
    personByName.set(key(rec.name), rec);
    outPeople.push(rec);
  }
  const merged = [...people.filter((p) => !outPeople.some((o) => o.id === p.id)), ...outPeople];
  for (const p of src.people ?? []) {
    const rec = outPeople.find((x) => x.id === personId.get(p.id));
    if (!rec || !p.manager_id) continue;
    const m = personId.get(p.manager_id) ?? null;
    if (m && wouldLoop(rec.id, m, merged)) errors.push(`${rec.name}: manager not set, it would make a loop.`);
    else rec.manager_id = m;
  }
  for (const rec of outPeople) tally('people', people.find((x) => x.id === rec.id), rec);
  const pid = (id?: string | null) => (id ? personId.get(id) ?? null : null);

  // Matrix lines
  const outLines: ReportingLine[] = [];
  for (const l of src.lines ?? []) {
    const e = pid(l.employee_id), m = pid(l.manager_id);
    if (!e || !m || e === m) continue;
    const ex = lines.find((x) => x.employee_id === e && x.manager_id === m && x.relationship_type === l.relationship_type);
    const rec: ReportingLine = { id: ex?.id ?? uid(), employee_id: e, manager_id: m, relationship_type: l.relationship_type ?? 'dotted' };
    tally('lines', ex, rec);
    outLines.push(rec);
  }

  // Projects: matched by name among projects
  const projectId = new Map<string, ID>();
  const projectByName = new Map(projects.map((p) => [key(p.name), p]));
  const outProjects: Project[] = [];
  for (const p of src.projects ?? []) {
    if (!p?.name) continue;
    const ex = projectByName.get(key(p.name));
    const status = P_IN[p.status ?? ''] ?? 'not_started';
    const base: Project = ex ?? newProject({ name: p.name.trim(), category: 'Work', startDate: null });
    const rec: Project = {
      ...base,
      name: p.name.trim(),
      description: p.description ?? base.description,
      status,
      priority: prio(p.priority),
      startDate: p.start_date ?? null,
      endDate: p.end_date ?? null,
      team: {
        accountableId: pid(p.project_manager_id),
        consulted: base.team?.consulted ?? [],
        informed: base.team?.informed ?? [],
        client: p.client ?? '',
        members: (p.members ?? []).flatMap((m) => {
          const e = pid(m.employee_id);
          return e ? [{ ...m, employee_id: e }] : [];
        }),
        milestones: p.milestones ?? [],
        teamosStatus: p.status && P_IN[p.status] !== undefined ? p.status : undefined,
      },
    };
    projectId.set(p.id, rec.id);
    const strip = (x?: Project) => x && { ...x, updatedAt: '' };
    if (ex && same(strip(ex), strip(rec))) counts.projects.unchanged++;
    else {
      tally('projects', ex, rec);
      rec.updatedAt = nowISO();
      outProjects.push(rec);
    }
  }
  const prj = (id?: string | null) => (id ? projectId.get(id) ?? null : null);

  // Tasks: matched by name + project
  const outTasks: Task[] = [];
  for (const t of src.tasks ?? []) {
    if (!t?.name) continue;
    const projectIdNew = prj(t.project_id);
    const ex = tasks.find((x) => key(x.title) === key(t.name) && (x.projectId ?? null) === projectIdNew);
    const status = T_IN[t.status ?? ''] ?? 'todo';
    // A new task's history starts when its project did (or two weeks before it is due), so load charts are not blank.
    const srcProject = (src.projects ?? []).find((p) => p.id === t.project_id);
    const startedOn = srcProject?.start_date ?? (t.due_date ? toISODate(addDays(parseISO(t.due_date), -14)) : null);
    const created = startedOn && startedOn < todayISO() ? `${startedOn}T09:00:00.000Z` : nowISO();
    const base = ex ?? newTask({ title: t.name.trim(), projectId: projectIdNew, createdAt: created });
    const rec: Task = {
      ...base,
      title: t.name.trim(),
      description: t.description ?? base.description,
      projectId: projectIdNew,
      assigneeId: pid(t.assignee_id),
      priority: prio(t.priority),
      priorityOverride: true,
      dueDate: t.due_date ?? null,
      status,
      progress: status === 'done' ? 100 : Math.max(0, Math.min(100, Number(t.progress) || 0)),
      completedAt: status === 'done' ? (t.completed_at ? `${t.completed_at.slice(0, 10)}T12:00:00.000Z` : base.completedAt ?? nowISO()) : null,
      teamosStatus: t.status === 'blocked' || t.status === 'waiting' ? t.status : null,
    };
    const strip = (x?: Task) => x && { ...x, updatedAt: '' };
    if (ex && same(strip(ex), strip(rec))) counts.tasks.unchanged++;
    else {
      tally('tasks', ex, rec);
      rec.updatedAt = nowISO();
      outTasks.push(rec);
    }
  }

  // Feedback: matched by date + person + type + comments
  const outFeedback: Feedback[] = [];
  for (const f of src.feedback ?? []) {
    const e = pid(f.employee_id);
    if (!e || !f.comments) continue;
    const ex = feedback.find((x) => x.date === f.date && x.employee_id === e && x.feedback_type === f.feedback_type && x.comments === f.comments);
    const rec: Feedback = { ...f, id: ex?.id ?? uid(), employee_id: e, reviewer_id: pid(f.reviewer_id), project_id: prj(f.project_id), taskId: ex?.taskId ?? null, follow_up_actions: f.follow_up_actions ?? '', rating: f.rating ?? null };
    tally('feedback', ex, rec);
    outFeedback.push(rec);
  }

  // Meetings: matched by date + title
  const outMeetings: Meeting[] = [];
  for (const m of src.meetings ?? []) {
    if (!m?.title) continue;
    const ex = meetings.find((x) => x.date === m.date && key(x.title) === key(m.title));
    const rec: Meeting = {
      ...m,
      id: ex?.id ?? uid(),
      project_id: prj(m.project_id),
      attendee_ids: (m.attendee_ids ?? []).map((a) => pid(a)).filter((x): x is ID => !!x),
      notes: m.notes ?? '',
      decisions: m.decisions ?? '',
      action_items: (m.action_items ?? []).map((a, i) => ({ ...a, owner_id: pid(a.owner_id), taskId: ex?.action_items[i]?.taskId ?? null })),
    };
    tally('meetings', ex, rec);
    outMeetings.push(rec);
  }

  const total = Object.values(counts).reduce((s, c) => s + c.new + c.changed, 0);
  return {
    counts,
    errors,
    empty: total === 0,
    apply: async () => {
      await db.transaction('rw', [db.teamUnits, db.people, db.reportingLines, db.projects, db.tasks, db.feedback, db.meetings], async () => {
        await db.teamUnits.bulkPut(outTeams);
        await db.people.bulkPut(outPeople);
        await db.reportingLines.bulkPut(outLines);
        await db.projects.bulkPut(outProjects);
        await db.tasks.bulkPut(outTasks);
        await db.feedback.bulkPut(outFeedback);
        await db.meetings.bulkPut(outMeetings);
      });
    },
  };
}

/* ---------------------------------------------------------------- spreadsheets and pasted lists */
const ALIAS: Record<string, string> = {
  name: 'name', 'full name': 'name', 'employee name': 'name', employee: 'name', person: 'name',
  'job title': 'title', title: 'title', 'role title': 'title', position: 'title', role: 'title',
  manager: 'manager', 'reports to': 'manager', 'line manager': 'manager', 'manager name': 'manager',
  team: 'team', department: 'team', 'team name': 'team',
  skills: 'skills', 'areas of responsibility': 'resp', responsibilities: 'resp', notes: 'notes',
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

/**
 * People from an Employees sheet (CSV, or rows pasted from Excel with a header row), or from plain
 * lines such as "Asha Rao, Senior Analyst, reports to Ben Lee" or "Ben Lee - Manager".
 */
export function peopleFromText(text: string): TeamOSData {
  const d = emptyTeamOS();
  const trimmed = text.trim();
  if (!trimmed) return d;
  const first = trimmed.split(/\r?\n/)[0];
  const tabbed = first.includes('\t');
  const headerCells = first.split(tabbed ? '\t' : ',').map(norm);
  const hasHeader = headerCells.some((h) => ALIAS[h] === 'name');
  type Row = { name: string; title: string; manager: string; team: string; skills: string; resp: string; notes: string };
  const rows: Row[] = [];
  if (hasHeader) {
    const csv = tabbed ? trimmed.split(/\r?\n/).map((l) => l.split('\t').map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n') : trimmed;
    for (const r of parseCSV(csv)) {
      const o: Record<string, string> = {};
      for (const [k, v] of Object.entries(r)) {
        const f = ALIAS[norm(k)];
        if (f && !o[f]) o[f] = String(v ?? '').trim();
      }
      if (o.name) rows.push({ name: o.name, title: o.title ?? '', manager: o.manager ?? '', team: o.team ?? '', skills: o.skills ?? '', resp: o.resp ?? '', notes: o.notes ?? '' });
    }
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      const l = line.trim().replace(/^[-*•]\s+/, '');
      if (!l) continue;
      const m = /(?:,|\s)\s*(?:reports to|reporting to|under|manager:?)\s+(.+)$/i.exec(l);
      const head = m ? l.slice(0, m.index) : l;
      const [name, ...rest] = head.split(/\s*(?:,|\s-\s|\t|\|)\s*/).filter(Boolean);
      if (name) rows.push({ name, title: rest.join(', '), manager: m?.[1]?.trim() ?? '', team: '', skills: '', resp: '', notes: '' });
    }
  }
  const idOf = new Map<string, string>();
  const teamOf = new Map<string, string>();
  for (const r of rows) {
    if (r.team && !teamOf.has(key(r.team))) {
      const t = { id: uid(), name: r.team, description: '', parent_team_id: null };
      teamOf.set(key(r.team), t.id);
      d.teams.push(t);
    }
    const id = uid();
    idOf.set(key(r.name), id);
    d.people.push({
      id, name: r.name, job_title: r.title, manager_id: null, team_id: r.team ? teamOf.get(key(r.team))! : null,
      skills: r.skills ? r.skills.split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [], responsibilities: r.resp, notes: r.notes,
    });
  }
  // Managers named in the list but not on it are added, so the tree is complete.
  for (const r of rows) {
    if (!r.manager) continue;
    if (!idOf.has(key(r.manager))) {
      const id = uid();
      idOf.set(key(r.manager), id);
      d.people.push({ id, name: r.manager, job_title: '', manager_id: null, team_id: null, skills: [], responsibilities: '', notes: '' });
    }
    d.people.find((p) => p.id === idOf.get(key(r.name)))!.manager_id = idOf.get(key(r.manager))!;
  }
  return d;
}

/** Plan an import from existing Orbit people only; names in the list that match current people keep their links. */
export async function planPeopleText(text: string): Promise<ImportPlan> {
  const d = peopleFromText(text);
  // Managers that already exist in Orbit but are only named in the list keep their current details.
  const existing = await db.people.toArray();
  for (const p of d.people) {
    const ex = existing.find((x) => key(x.name) === key(p.name));
    if (ex && !p.job_title) {
      p.job_title = ex.job_title;
      if (!p.manager_id && ex.manager_id) {
        const mgr = existing.find((x) => x.id === ex.manager_id);
        const inList = mgr && d.people.find((x) => key(x.name) === key(mgr.name));
        if (inList) p.manager_id = inList.id;
        else if (mgr) {
          d.people.push({ ...mgr });
          p.manager_id = mgr.id;
        }
      }
      p.skills = p.skills.length ? p.skills : ex.skills;
      p.responsibilities ||= ex.responsibilities;
      p.notes ||= ex.notes;
      if (!p.team_id && ex.team_id) {
        const t = await db.teamUnits.get(ex.team_id);
        if (t) {
          d.teams.push({ ...t, parent_team_id: null });
          p.team_id = t.id;
        }
      }
    }
  }
  return planTeamImport(d);
}

/* ---------------------------------------------------------------- export */
/** Everything in Team mode as a Team OS backup. Personal projects and tasks are left out. */
export async function buildTeamOSExport(): Promise<TeamOSData> {
  const [teams, people, lines, feedback, meetings, projects, tasks] = await Promise.all([
    db.teamUnits.toArray(), db.people.toArray(), db.reportingLines.toArray(), db.feedback.toArray(), db.meetings.toArray(),
    db.projects.toArray(), db.tasks.toArray(),
  ]);
  const teamProjects = projects.filter((p) => p.team);
  const teamIds = new Set(teamProjects.map((p) => p.id));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const d = emptyTeamOS();
  d.teams = teams.map((t) => ({ id: t.id, name: t.name, description: t.description ?? '', parent_team_id: t.parent_team_id ?? null }));
  d.people = people.map((p) => ({ ...p }));
  d.lines = lines.map((l) => ({ ...l }));
  d.projects = teamProjects.map((p) => {
    const ts = p.team!.teamosStatus;
    return {
      id: p.id, name: p.name, client: p.team!.client ?? '', description: p.description, start_date: p.startDate, end_date: p.endDate,
      status: ts && P_IN[ts] === p.status ? ts : P_OUT[p.status], priority: p.priority, project_manager_id: p.team!.accountableId,
      members: p.team!.members ?? [], milestones: p.team!.milestones ?? [],
    };
  });
  d.tasks = tasks
    .filter((t) => t.assigneeId || (t.projectId && teamIds.has(t.projectId)))
    .map((t) => ({
      id: t.id, name: t.title, description: t.description, project_id: t.projectId && teamIds.has(t.projectId) ? t.projectId : null,
      assignee_id: t.assigneeId ?? null, priority: t.priority, due_date: t.dueDate,
      status: t.teamosStatus && T_IN[t.teamosStatus] === t.status ? t.teamosStatus : T_OUT[t.status],
      progress: t.status === 'done' ? 100 : t.progress, completed_at: t.completedAt ? t.completedAt.slice(0, 10) : null,
    }));
  d.feedback = feedback.map(({ taskId, ...f }) => {
    const t = taskId ? taskById.get(taskId) : undefined;
    return { ...f, follow_up_status: t ? (t.status === 'done' ? 'done' : f.follow_up_status === 'none' ? 'open' : f.follow_up_status) : f.follow_up_status };
  });
  d.meetings = meetings.map((m) => ({
    ...m,
    action_items: m.action_items.map(({ taskId, ...a }) => {
      const t = taskId ? taskById.get(taskId) : undefined;
      return { ...a, done: t ? t.status === 'done' : a.done };
    }),
  }));
  d.audit = [{ at: nowISO(), what: 'Exported from Orbit' }];
  return d;
}

/** Put the team into Team OS on this device. Team OS's current data is saved as a Team OS snapshot first. */
export async function sendToTeamOSLocal(): Promise<number> {
  const data = await buildTeamOSExport();
  const prev = localStorage.getItem(TEAMOS_KEY);
  if (prev) {
    let snaps: unknown[] = [];
    try {
      snaps = JSON.parse(localStorage.getItem(TEAMOS_SNAPS) ?? '[]');
    } catch {
      snaps = [];
    }
    snaps.unshift({ at: nowISO(), label: 'Before Orbit export', data: prev });
    localStorage.setItem(TEAMOS_SNAPS, JSON.stringify(snaps.slice(0, 10)));
  }
  let base: Record<string, unknown> = {};
  try {
    base = prev ? JSON.parse(prev) : {};
  } catch {
    base = {};
  }
  localStorage.setItem(TEAMOS_KEY, JSON.stringify({ ...emptyTeamOS(), bin: base.bin ?? [], ...data, audit: [...((base.audit as unknown[]) ?? []), ...(data.audit ?? [])].slice(-200) }));
  return data.people.length;
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The Employees sheet, with Team OS's column names. */
export async function employeesCSV(): Promise<string> {
  const [people, teams] = await Promise.all([db.people.toArray(), db.teamUnits.toArray()]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const team = new Map(teams.map((t) => [t.id, t.name]));
  const head = ['Name', 'Job Title', 'Manager', 'Team', 'Skills', 'Areas of Responsibility', 'Notes'];
  const rows = people
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => [p.name, p.job_title, p.manager_id ? name.get(p.manager_id) : '', p.team_id ? team.get(p.team_id) : '', p.skills.join(', '), p.responsibilities, p.notes]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export const exportFileName = () => `team-os-backup-${todayISO()}.json`;

/**
 * Put a Team OS backup (from the backup folder) back into Team OS on this device. Team OS's current
 * data is kept as one of its snapshots first. Returns what was there, for Undo.
 */
export function restoreTeamOSLocal(data: unknown): string | null {
  const prev = localStorage.getItem(TEAMOS_KEY);
  if (prev) {
    let snaps: unknown[] = [];
    try {
      snaps = JSON.parse(localStorage.getItem(TEAMOS_SNAPS) ?? '[]');
    } catch {
      snaps = [];
    }
    snaps.unshift({ at: nowISO(), label: 'Before restore from Orbit', data: prev });
    localStorage.setItem(TEAMOS_SNAPS, JSON.stringify(snaps.slice(0, 12)));
  }
  localStorage.setItem(TEAMOS_KEY, JSON.stringify(data));
  return prev;
}

export function undoTeamOSRestore(prev: string | null) {
  if (prev) localStorage.setItem(TEAMOS_KEY, prev);
  else localStorage.removeItem(TEAMOS_KEY);
}
