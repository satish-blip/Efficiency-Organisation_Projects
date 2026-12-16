/**
 * Responsibility (RACI) matrix for a team project: tasks down the side, people across.
 * Click a cell to step through R → A → C → I → none.
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, UserPlus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { useTeam } from '@/hooks/useTeam';
import { useWorkspace } from '@/hooks/useData';
import { saveTask, updateProject } from '@/db/repository';
import { raciGaps, rolesOn, type RaciRole } from '@/lib/team';
import { openTask } from '@/store/ui';
import { cn } from '@/lib/utils';
import type { Project, Task } from '@/types/models';

const NEXT: Record<string, RaciRole | ''> = { '': 'R', R: 'A', A: 'C', C: 'I', I: '' };
const STYLE: Record<RaciRole, string> = {
  R: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  A: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  C: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  I: 'bg-muted text-muted-foreground',
};

/** Give `personId` exactly `role` on the task (clearing their other roles on it). */
function withRole(t: Task, personId: string, role: RaciRole | '', meId: string | null): Task {
  const raci = { accountableId: t.raci?.accountableId ?? null, consulted: (t.raci?.consulted ?? []).filter((x) => x !== personId), informed: (t.raci?.informed ?? []).filter((x) => x !== personId) };
  let assigneeId = t.assigneeId ?? null;
  if (assigneeId === personId || (!assigneeId && personId === meId)) assigneeId = null;
  if (raci.accountableId === personId) raci.accountableId = null;
  if (role === 'R') assigneeId = personId === meId ? null : personId;
  if (role === 'A') raci.accountableId = personId;
  if (role === 'C') raci.consulted.push(personId);
  if (role === 'I') raci.informed.push(personId);
  return { ...t, assigneeId, raci };
}

export function ProjectRaci({ project }: { project: Project }) {
  const team = useTeam();
  const { tasks, projectById } = useWorkspace();
  const [extra, setExtra] = useState<string[]>([]);
  const own = tasks.filter((t) => t.projectId === project.id && t.status !== 'done').sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const pt = project.team!;
  const peopleIds = useMemo(() => {
    const s = new Set<string>(extra);
    if (pt.accountableId) s.add(pt.accountableId);
    pt.consulted.forEach((x) => s.add(x));
    pt.informed.forEach((x) => s.add(x));
    (pt.members ?? []).forEach((m) => s.add(m.employee_id));
    for (const t of own) {
      if (t.assigneeId) s.add(t.assigneeId);
      else if (team.meId) s.add(team.meId);
      if (t.raci?.accountableId) s.add(t.raci.accountableId);
      t.raci?.consulted?.forEach((x) => s.add(x));
      t.raci?.informed?.forEach((x) => s.add(x));
    }
    return [...s].filter((id) => team.personById.has(id)).sort((a, b) => team.nameOf(a).localeCompare(team.nameOf(b)));
  }, [own, pt, extra, team]);
  const gaps = raciGaps(project, tasks);
  const noA = own.filter((t) => !t.raci?.accountableId && !pt.accountableId).length;

  const projectRole = (id: string): RaciRole | '' => (pt.accountableId === id ? 'A' : pt.consulted.includes(id) ? 'C' : pt.informed.includes(id) ? 'I' : '');
  const stepProject = (id: string) => {
    const cur = projectRole(id);
    const next = ({ '': 'A', A: 'C', C: 'I', I: '', R: 'A' } as Record<string, RaciRole | ''>)[cur];
    const t = { ...pt, consulted: pt.consulted.filter((x) => x !== id), informed: pt.informed.filter((x) => x !== id), accountableId: pt.accountableId === id ? null : pt.accountableId };
    if (next === 'A') t.accountableId = id;
    if (next === 'C') t.consulted.push(id);
    if (next === 'I') t.informed.push(id);
    void updateProject(project.id, { team: t });
  };

  if (!team.people.length) return <Card className="p-4 text-[0.8rem] text-muted-foreground">Add people on the Team page to set who is responsible and accountable.</Card>;

  return (
    <Card className="space-y-3 p-4">
      {(gaps.length > 0 || noA > 0) && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[0.78rem] text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{gaps.join(' ') || `${noA} open tasks have no Accountable person.`}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[0.72rem] text-muted-foreground">
        {(['R', 'A', 'C', 'I'] as RaciRole[]).map((r) => (
          <span key={r} className="flex items-center gap-1">
            <span className={cn('inline-flex size-5 items-center justify-center rounded font-semibold', STYLE[r])}>{r}</span>
            {{ R: 'Responsible: does it', A: 'Accountable: signs it off', C: 'Consulted: gives input', I: 'Informed: kept up to date' }[r]}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          <UserPlus className="size-3.5" />
          <NativeSelect aria-label="Add a person to the matrix" className="w-44" value="" onChange={(v) => v && setExtra((e) => [...e, v])} placeholder="Add a person" options={team.people.filter((p) => !peopleIds.includes(p.id)).map((p) => ({ value: p.id, label: p.name }))} />
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="text-[0.78rem]">
          <thead>
            <tr>
              <th className="min-w-56 px-2 py-1.5 text-left text-[0.7rem] font-medium text-muted-foreground">Open tasks ({own.length})</th>
              {peopleIds.map((id) => (
                <th key={id} className="w-16 px-1 py-1.5 text-center text-[0.68rem] font-medium" title={team.nameOf(id)}>
                  <span className="block max-w-16 truncate">{team.nameOf(id).split(' ')[0]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            <tr className="bg-muted/40">
              <td className="px-2 py-1.5 font-medium">Whole project</td>
              {peopleIds.map((id) => {
                const r = projectRole(id);
                return (
                  <td key={id} className="p-0.5 text-center">
                    <button onClick={() => stepProject(id)} aria-label={`${team.nameOf(id)} on the project: ${r || 'no role'}. Click to change.`} className={cn('inline-flex size-7 items-center justify-center rounded font-semibold cursor-pointer hover:ring-1 hover:ring-border', r && STYLE[r])}>
                      {r}
                    </button>
                  </td>
                );
              })}
            </tr>
            {own.map((t) => (
              <tr key={t.id}>
                <td className="max-w-72 px-2 py-1">
                  <button className="w-full truncate text-left hover:underline cursor-pointer" onClick={() => openTask(t.id)}>
                    {t.title}
                  </button>
                </td>
                {peopleIds.map((id) => {
                  const roles = rolesOn(t, id, projectById, team.meId);
                  const shown = roles.filter((r) => !(r === 'A' && !t.raci?.accountableId));
                  const inherited = roles.includes('A') && !t.raci?.accountableId;
                  const key = shown[0] ?? '';
                  return (
                    <td key={id} className="p-0.5 text-center">
                      <button
                        onClick={() => void saveTask(withRole(t, id, NEXT[key], team.meId))}
                        aria-label={`${team.nameOf(id)} on ${t.title}: ${roles.join(', ') || 'no role'}. Click to change.`}
                        className={cn('inline-flex h-7 min-w-7 items-center justify-center rounded px-1 font-semibold cursor-pointer hover:ring-1 hover:ring-border', key && STYLE[key as RaciRole], !key && inherited && 'text-violet-500/60')}
                        title={inherited ? 'Accountable through the project' : undefined}
                      >
                        {shown.join('') || (inherited ? 'a' : '')}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[0.7rem] text-muted-foreground">A small "a" means accountable through the project. Click any cell to change a role.</p>
    </Card>
  );
}
