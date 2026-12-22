/** Team mode fields for the task and project dialogs. They render nothing in personal mode. */
import { Field, NativeSelect } from '@/components/ui/input';
import { MultiSelect } from '@/components/common/MultiSelect';
import { personOptions, useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import type { Project, Task } from '@/types/models';

export const useTeamMode = () => useSettings((s) => s.teamMode);

export function AssigneeField({ task, onChange }: { task: Task; onChange: (patch: Partial<Task>) => void }) {
  const team = useTeam();
  if (!useTeamMode()) return null;
  return (
    <Field label="Assignee">
      <NativeSelect value={task.assigneeId ?? ''} onChange={(v) => onChange({ assigneeId: v || null })} options={personOptions(team)} />
    </Field>
  );
}

export function TaskRaciFields({ task, project, onChange }: { task: Task; project: Project | undefined; onChange: (patch: Partial<Task>) => void }) {
  const team = useTeam();
  const on = useTeamMode();
  if (!on || !team.people.length) return null;
  const raci = task.raci ?? {};
  const opts = team.people.map((p) => ({ value: p.id, label: p.name }));
  const inherited = project?.team?.accountableId ? `Project: ${team.nameOf(project.team.accountableId)}` : 'Nobody';
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Accountable" hint="Signs it off. Leave as the project's to inherit it.">
        <NativeSelect value={raci.accountableId ?? ''} onChange={(v) => onChange({ raci: { ...raci, accountableId: v || null } })} options={[{ value: '', label: inherited }, ...opts]} />
      </Field>
      <Field label="Consulted">
        <MultiSelect label="People" options={opts} selected={raci.consulted ?? []} onChange={(consulted) => onChange({ raci: { ...raci, consulted } })} />
      </Field>
      <Field label="Informed">
        <MultiSelect label="People" options={opts} selected={raci.informed ?? []} onChange={(informed) => onChange({ raci: { ...raci, informed } })} />
      </Field>
    </div>
  );
}

export function ProjectTeamFields({ project, onChange }: { project: Project; onChange: (patch: Partial<Project>) => void }) {
  const team = useTeam();
  if (!useTeamMode()) return null;
  const t = project.team;
  const opts = team.people.map((p) => ({ value: p.id, label: p.name }));
  return (
    <div className="space-y-3 rounded-lg border border-dashed p-3 sm:col-span-2">
      <label className="flex items-center gap-2 text-[0.8rem] font-medium cursor-pointer">
        <input
          type="checkbox"
          className="size-4 accent-[var(--primary)]"
          checked={!!t}
          onChange={(e) => onChange({ team: e.target.checked ? { accountableId: team.meId, consulted: [], informed: [] } : null })}
        />
        Team project
        <span className="font-normal text-muted-foreground">Shows in team views and reports. Leave off to keep it personal.</span>
      </label>
      {t && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Accountable owner">
              <NativeSelect value={t.accountableId ?? ''} onChange={(v) => onChange({ team: { ...t, accountableId: v || null } })} placeholder="Nobody yet" options={opts} />
            </Field>
            <Field label="Consulted">
              <MultiSelect label="People" options={opts} selected={t.consulted} onChange={(consulted) => onChange({ team: { ...t, consulted } })} />
            </Field>
            <Field label="Informed">
              <MultiSelect label="People" options={opts} selected={t.informed} onChange={(informed) => onChange({ team: { ...t, informed } })} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {team.units.length > 0 && (
              <Field label="Assigned teams / units">
                <MultiSelect
                  label="Teams"
                  options={team.units.map((u) => ({ value: u.id, label: u.name }))}
                  selected={t.unitIds ?? []}
                  onChange={(unitIds) => onChange({ team: { ...t, unitIds } })}
                />
              </Field>
            )}
            <Field label="Project team members">
              <MultiSelect
                label="Contributors"
                options={opts}
                selected={(t.members ?? []).map((m) => m.employee_id)}
                onChange={(ids) => {
                  const prev = new Map((t.members ?? []).map((m) => [m.employee_id, m]));
                  onChange({
                    team: {
                      ...t,
                      members: ids.map((employee_id) => prev.get(employee_id) ?? { employee_id }),
                    },
                  });
                }}
              />
            </Field>
          </div>
        </div>
      )}
    </div>
  );
}
