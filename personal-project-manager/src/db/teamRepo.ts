/** Team mode writes: people, reporting lines, feedback and meetings, and the tasks they create. */
import { db } from './database';
import { newTask, saveTask } from './repository';
import { writeSnapshot } from './backup';
import type { ID, Task } from '@/types/models';
import type { Feedback, Meeting, Person, ReportingLine, TeamUnit } from '@/types/team';
import { nowISO, uid } from '@/lib/utils';
import { wouldLoop } from '@/lib/team';

export const newPerson = (p: Partial<Person> = {}): Person => ({
  id: uid(), name: '', job_title: '', manager_id: null, team_id: null, skills: [], responsibilities: '', notes: '', ...p,
});

export async function savePerson(p: Person): Promise<string | null> {
  const people = await db.people.toArray();
  if (!p.name.trim()) return 'A person needs a name.';
  if (people.some((x) => x.id !== p.id && x.name.trim().toLowerCase() === p.name.trim().toLowerCase())) return `There is already someone called ${p.name.trim()}.`;
  if (wouldLoop(p.id, p.manager_id, people)) return 'That manager would make a loop: someone would end up managing themself.';
  await db.people.put({ ...p, name: p.name.trim() });
  return null;
}

/** Change someone's manager (from a drag on the org chart). Returns an error message or null. */
export async function setManager(personId: ID, managerId: ID | null): Promise<string | null> {
  const people = await db.people.toArray();
  if (wouldLoop(personId, managerId, people)) return 'That would make a loop.';
  await db.people.update(personId, { manager_id: managerId });
  return null;
}

export interface PersonRemoval {
  person: Person;
  reports: ID[];
  tasks: ID[];
  lines: ReportingLine[];
}

/** Remove a person: their reports move up to their manager and their tasks become unassigned. */
export async function removePerson(id: ID): Promise<PersonRemoval | null> {
  const person = await db.people.get(id);
  if (!person) return null;
  const reports = await db.people.where('manager_id').equals(id).primaryKeys();
  const tasks = await db.tasks.where('assigneeId').equals(id).primaryKeys();
  const lines = (await db.reportingLines.toArray()).filter((l) => l.employee_id === id || l.manager_id === id);
  const allProjects = await db.projects.toArray();
  const allTasks = await db.tasks.toArray();
  const allNotes = await db.notes.toArray();
  await db.transaction('rw', [db.people, db.tasks, db.reportingLines, db.projects, db.notes], async () => {
    for (const r of reports) await db.people.update(r, { manager_id: person.manager_id });
    for (const t of tasks) await db.tasks.update(t, { assigneeId: null, updatedAt: nowISO() });
    for (const t of allTasks) {
      if (t.raci && (t.raci.accountableId === id || t.raci.consulted?.includes(id) || t.raci.informed?.includes(id))) {
        await db.tasks.update(t.id, {
          raci: {
            accountableId: t.raci.accountableId === id ? null : t.raci.accountableId,
            consulted: (t.raci.consulted ?? []).filter((x) => x !== id),
            informed: (t.raci.informed ?? []).filter((x) => x !== id),
          },
          updatedAt: nowISO(),
        });
      }
    }
    for (const p of allProjects) {
      if (
        p.team &&
        (p.team.accountableId === id ||
          p.team.consulted.includes(id) ||
          p.team.informed.includes(id) ||
          p.team.members?.some((m) => m.employee_id === id))
      ) {
        await db.projects.update(p.id, {
          team: {
            ...p.team,
            accountableId: p.team.accountableId === id ? null : p.team.accountableId,
            consulted: p.team.consulted.filter((x) => x !== id),
            informed: p.team.informed.filter((x) => x !== id),
            members: p.team.members?.filter((m) => m.employee_id !== id),
          },
          updatedAt: nowISO(),
        });
      }
    }
    for (const n of allNotes) {
      if (n.personId === id || n.personIds?.includes(id)) {
        const nextPids = (n.personIds ?? []).filter((x) => x !== id);
        await db.notes.update(n.id, {
          personId: nextPids[0] ?? null,
          personIds: nextPids,
          type: n.type === 'person' && !nextPids.length ? 'personal' : n.type,
        });
      }
    }
    await db.reportingLines.bulkDelete(lines.map((l) => l.id));
    await db.people.delete(id);
  });
  return { person, reports, tasks, lines };
}

export async function undoRemovePerson(r: PersonRemoval): Promise<void> {
  await db.transaction('rw', [db.people, db.tasks, db.reportingLines], async () => {
    await db.people.put(r.person);
    for (const id of r.reports) await db.people.update(id, { manager_id: r.person.id });
    for (const id of r.tasks) await db.tasks.update(id, { assigneeId: r.person.id });
    await db.reportingLines.bulkPut(r.lines);
  });
}

export async function saveTeamUnit(name: string): Promise<TeamUnit> {
  const all = await db.teamUnits.toArray();
  const ex = all.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  if (ex) return ex;
  const t: TeamUnit = { id: uid(), name: name.trim(), description: '', parent_team_id: null };
  await db.teamUnits.put(t);
  return t;
}

export async function renameTeamUnit(id: ID, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  await db.teamUnits.update(id, { name: clean });
}

export async function deleteTeamUnit(id: ID): Promise<void> {
  const [people, projects, notes] = await Promise.all([db.people.toArray(), db.projects.toArray(), db.notes.toArray()]);
  await db.transaction('rw', [db.teamUnits, db.people, db.projects, db.notes], async () => {
    for (const p of people) {
      if (p.team_id === id) await db.people.update(p.id, { team_id: null });
    }
    for (const pr of projects) {
      if (pr.team?.unitIds?.includes(id)) {
        await db.projects.update(pr.id, {
          team: { ...pr.team, unitIds: pr.team.unitIds.filter((x) => x !== id) },
          updatedAt: nowISO(),
        });
      }
    }
    for (const n of notes) {
      if (n.teamUnitIds?.includes(id)) {
        await db.notes.update(n.id, { teamUnitIds: n.teamUnitIds.filter((x) => x !== id) });
      }
    }
    await db.teamUnits.delete(id);
  });
}

export async function saveLine(l: Omit<ReportingLine, 'id'>): Promise<void> {
  if (l.employee_id === l.manager_id) return;
  const all = await db.reportingLines.toArray();
  if (all.some((x) => x.employee_id === l.employee_id && x.manager_id === l.manager_id && x.relationship_type === l.relationship_type)) return;
  await db.reportingLines.put({ ...l, id: uid() });
}

export const deleteLine = (id: ID) => db.reportingLines.delete(id);

/**
 * Make an SS task for every open follow-up and action item that has none yet, so they land on
 * Today and in Tasks, and keep the done state in step both ways.
 */
export async function syncLinkedTasks(): Promise<number> {
  const [feedback, meetings, tasks] = await Promise.all([db.feedback.toArray(), db.meetings.toArray(), db.tasks.toArray()]);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const newTasks: Task[] = [];
  const fbUpdates: Feedback[] = [];
  const meetUpdates: Meeting[] = [];
  const people = new Map((await db.people.toArray()).map((p) => [p.id, p.name]));
  const { getSettings } = await import('@/store/settings');
  const meId = getSettings().meId;
  const normAssignee = (id: ID | null) => (id && id === meId ? null : id);

  for (const f of feedback) {
    const open = f.follow_up_actions.trim() && (f.follow_up_status === 'open' || f.follow_up_status === 'in_progress');
    const linked = f.taskId ? byId.get(f.taskId) : undefined;
    if (open && !linked) {
      const t = newTask({
        title: f.follow_up_actions.trim().split('\n')[0].slice(0, 200),
        description: `Follow-up from ${people.get(f.employee_id) ?? 'feedback'} (${f.date}).`,
        assigneeId: normAssignee(f.reviewer_id),
        projectId: f.project_id,
        goalId: f.goal_id ?? null,
        tags: ['follow-up'],
        estimatedHours: 0.5,
      });
      newTasks.push(t);
      fbUpdates.push({ ...f, taskId: t.id });
    } else if (linked) {
      const st = linked.status === 'done' ? 'done' : f.follow_up_status === 'done' ? 'open' : f.follow_up_status;
      if (st !== f.follow_up_status) fbUpdates.push({ ...f, follow_up_status: st });
    }
  }
  for (const m of meetings) {
    let changed = false;
    const items = m.action_items.map((a) => {
      const linked = a.taskId ? byId.get(a.taskId) : undefined;
      if (!a.done && a.description.trim() && !linked) {
        const t = newTask({
          title: a.description.trim().slice(0, 200),
          description: `Action from "${m.title}" (${m.date}).`,
          assigneeId: normAssignee(a.owner_id),
          projectId: m.project_id,
          goalId: m.goal_id ?? null,
          dueDate: a.due_date,
          tags: ['action'],
          estimatedHours: 0.5,
        });
        newTasks.push(t);
        changed = true;
        return { ...a, taskId: t.id };
      }
      if (linked && (linked.status === 'done') !== a.done) {
        changed = true;
        return { ...a, done: linked.status === 'done' };
      }
      return a;
    });
    if (changed) meetUpdates.push({ ...m, action_items: items });
  }
  if (newTasks.length || fbUpdates.length || meetUpdates.length) {
    await db.transaction('rw', [db.tasks, db.feedback, db.meetings], async () => {
      await db.tasks.bulkPut(newTasks);
      await db.feedback.bulkPut(fbUpdates);
      await db.meetings.bulkPut(meetUpdates);
    });
  }
  return newTasks.length;
}

/** Set a linked task done or open to match what was ticked on the form. */
async function matchTask(taskId: ID | null | undefined, done: boolean): Promise<void> {
  if (!taskId) return;
  const t = await db.tasks.get(taskId);
  if (!t || (t.status === 'done') === done) return;
  await saveTask({ ...t, status: done ? 'done' : 'todo' });
}

export async function saveFeedback(f: Feedback): Promise<void> {
  await db.feedback.put(f);
  if (f.taskId) await matchTask(f.taskId, f.follow_up_status === 'done');
  await syncLinkedTasks();
}

export async function saveMeeting(m: Meeting): Promise<void> {
  await db.meetings.put(m);
  for (const a of m.action_items) await matchTask(a.taskId, a.done);
  await syncLinkedTasks();
}

export const deleteFeedback = (id: ID) => db.feedback.delete(id);
export const deleteMeeting = (id: ID) => db.meetings.delete(id);

/**
 * Start a new team: keeps a restore point, then clears people, teams, lines, feedback and
 * meetings. Projects and tasks stay; their assignees are cleared.
 */
export async function clearTeam(): Promise<void> {
  await writeSnapshot(true);
  const [projects, tasks, notes] = await Promise.all([db.projects.toArray(), db.tasks.toArray(), db.notes.toArray()]);
  await db.transaction('rw', [db.people, db.teamUnits, db.reportingLines, db.feedback, db.meetings, db.tasks, db.projects, db.notes], async () => {
    await Promise.all([db.people.clear(), db.teamUnits.clear(), db.reportingLines.clear(), db.feedback.clear(), db.meetings.clear()]);
    for (const t of tasks) {
      if (t.assigneeId || t.raci) await db.tasks.update(t.id, { assigneeId: null, raci: null });
    }
    for (const p of projects) {
      if (p.team) await db.projects.update(p.id, { team: null });
    }
    for (const n of notes) {
      if (n.personId || n.personIds?.length || n.teamUnitIds?.length) {
        await db.notes.update(n.id, { personId: null, personIds: [], teamUnitIds: [], type: n.type === 'person' ? 'personal' : n.type });
      }
    }
  });
}
