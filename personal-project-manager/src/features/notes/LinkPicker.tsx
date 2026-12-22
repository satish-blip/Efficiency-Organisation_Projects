/**
 * Many-to-many connection picker for a Note: attach any combination of Projects, Goals, Tasks,
 * People, and Team Units simultaneously — or none (Personal note).
 */
import { useMemo, useState } from 'react';
import { Check, CheckSquare, Folder, Link2, Plus, Search, Target, Users, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { Avatar } from '@/features/team/ui';
import { getNoteLinks, type NoteLinks } from '@/lib/noteLinks';
import { cn } from '@/lib/utils';
import type { ID } from '@/types/models';

export interface NoteLink {
  projectId: string | null;
  goalId: string | null;
  taskId: string | null;
  personId?: string | null;
  projectIds?: string[];
  goalIds?: string[];
  taskIds?: string[];
  personIds?: string[];
  teamUnitIds?: string[];
}

function toggleId(list: ID[], id: ID): ID[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function LinkPicker({ value, onChange }: { value: NoteLink; onChange: (l: NoteLinks) => void }) {
  const { projects, goals, tasks, projectById, taskById } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();

  const links = useMemo(() => getNoteLinks(value), [value]);
  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const unitById = useMemo(() => new Map(team.units.map((u) => [u.id, u])), [team.units]);

  const needle = q.trim().toLowerCase();
  const filteredProjects = useMemo(
    () => projects.filter((p) => p.status !== 'cancelled' && (!needle || p.name.toLowerCase().includes(needle))).sort((a, b) => a.name.localeCompare(b.name)),
    [projects, needle],
  );
  const filteredGoals = useMemo(
    () => goals.filter((g) => !needle || g.title.toLowerCase().includes(needle)).sort((a, b) => a.title.localeCompare(b.title)),
    [goals, needle],
  );
  const filteredTasks = useMemo(
    () => tasks.filter((t) => (t.status !== 'done' || links.taskIds.includes(t.id)) && (!needle || t.title.toLowerCase().includes(needle))).slice(0, 40),
    [tasks, links.taskIds, needle],
  );
  const filteredPeople = useMemo(
    () => (teamOn ? team.people.filter((p) => !needle || p.name.toLowerCase().includes(needle)) : []),
    [teamOn, team.people, needle],
  );
  const filteredUnits = useMemo(
    () => (teamOn ? team.units.filter((u) => !needle || u.name.toLowerCase().includes(needle)) : []),
    [teamOn, team.units, needle],
  );

  const totalCount =
    links.projectIds.length + links.goalIds.length + links.taskIds.length + links.personIds.length + links.teamUnitIds.length;

  const update = (patch: Partial<NoteLinks>) => onChange({ ...links, ...patch });

  const row = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.78rem] hover:bg-accent cursor-pointer';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {links.projectIds.map((pid) => {
        const p = projectById.get(pid);
        if (!p) return null;
        return (
          <span key={`p:${pid}`} className="inline-flex h-6 max-w-44 items-center gap-1 rounded-full border bg-background px-2 text-[0.7rem]">
            <ProjectDot color={p.color} />
            <span className="truncate">{p.name}</span>
            <button type="button" onClick={() => update({ projectIds: links.projectIds.filter((x) => x !== pid) })} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Unlink ${p.name}`}>
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      {links.goalIds.map((gid) => {
        const g = goalById.get(gid);
        if (!g) return null;
        return (
          <span key={`g:${gid}`} className="inline-flex h-6 max-w-44 items-center gap-1 rounded-full border bg-background px-2 text-[0.7rem]">
            <Target className="size-3 shrink-0" style={{ color: g.color }} />
            <span className="truncate">{g.title}</span>
            <button type="button" onClick={() => update({ goalIds: links.goalIds.filter((x) => x !== gid) })} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Unlink ${g.title}`}>
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      {links.taskIds.map((tid) => {
        const t = taskById.get(tid);
        if (!t) return null;
        return (
          <span key={`t:${tid}`} className="inline-flex h-6 max-w-44 items-center gap-1 rounded-full border bg-background px-2 text-[0.7rem]">
            <CheckSquare className="size-3 shrink-0 text-primary" />
            <span className="truncate">{t.title}</span>
            <button type="button" onClick={() => update({ taskIds: links.taskIds.filter((x) => x !== tid) })} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Unlink ${t.title}`}>
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      {links.personIds.map((pid) => {
        const p = team.personById.get(pid);
        if (!p) return null;
        return (
          <span key={`pe:${pid}`} className="inline-flex h-6 max-w-44 items-center gap-1 rounded-full border bg-background px-2 text-[0.7rem]">
            <Avatar name={p.name} size="sm" className="size-3.5 text-[0.42rem]" />
            <span className="truncate">{p.name}</span>
            <button type="button" onClick={() => update({ personIds: links.personIds.filter((x) => x !== pid) })} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Unlink ${p.name}`}>
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      {links.teamUnitIds.map((uid) => {
        const u = unitById.get(uid);
        if (!u) return null;
        return (
          <span key={`u:${uid}`} className="inline-flex h-6 max-w-44 items-center gap-1 rounded-full border bg-background px-2 text-[0.7rem]">
            <Users className="size-3 shrink-0 text-teal-600" />
            <span className="truncate">{u.name}</span>
            <button type="button" onClick={() => update({ teamUnitIds: links.teamUnitIds.filter((x) => x !== uid) })} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Unlink ${u.name}`}>
              <X className="size-3" />
            </button>
          </span>
        );
      })}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed bg-background px-2 text-[0.7rem] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
            aria-label="Connect note to projects, goals, tasks, people, or teams"
          >
            {totalCount === 0 ? <Link2 className="size-3" /> : <Plus className="size-3" />}
            <span>{totalCount === 0 ? 'Personal (connect…)' : 'Connect'}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(92vw,360px)] p-1.5">
          <div className="relative mb-1.5">
            <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={teamOn ? 'Connect project, goal, task, person, team…' : 'Connect project, goal, or task…'}
              className="h-8 w-full rounded-md border bg-background pl-7 pr-2 text-xs outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <div className="max-h-[52dvh] space-y-1 overflow-y-auto">
            {totalCount > 0 && (
              <button
                type="button"
                className={cn(row, 'text-muted-foreground')}
                onClick={() => update({ projectIds: [], goalIds: [], taskIds: [], personIds: [], teamUnitIds: [] })}
              >
                <X className="size-3.5" /> Clear all (make Personal note)
              </button>
            )}

            {filteredProjects.length > 0 && (
              <div>
                <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Projects</p>
                {filteredProjects.map((p) => {
                  const on = links.projectIds.includes(p.id);
                  return (
                    <button key={p.id} type="button" className={cn(row, on && 'bg-primary/10 font-medium text-primary')} onClick={() => update({ projectIds: toggleId(links.projectIds, p.id) })}>
                      <Folder className="size-3.5 shrink-0" style={{ color: p.color }} />
                      <span className="flex-1 truncate">{p.name}</span>
                      {on && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredGoals.length > 0 && (
              <div className="border-t pt-1">
                <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Goals</p>
                {filteredGoals.map((g) => {
                  const on = links.goalIds.includes(g.id);
                  return (
                    <button key={g.id} type="button" className={cn(row, on && 'bg-primary/10 font-medium text-primary')} onClick={() => update({ goalIds: toggleId(links.goalIds, g.id) })}>
                      <Target className="size-3.5 shrink-0" style={{ color: g.color }} />
                      <span className="flex-1 truncate">{g.title}</span>
                      {on && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredPeople.length > 0 && (
              <div className="border-t pt-1">
                <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">People</p>
                {filteredPeople.map((p) => {
                  const on = links.personIds.includes(p.id);
                  return (
                    <button key={p.id} type="button" className={cn(row, on && 'bg-primary/10 font-medium text-primary')} onClick={() => update({ personIds: toggleId(links.personIds, p.id) })}>
                      <Avatar name={p.name} size="sm" className="size-4 text-[0.45rem]" />
                      <span className="flex-1 truncate">{p.name}</span>
                      {on && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredUnits.length > 0 && (
              <div className="border-t pt-1">
                <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Teams</p>
                {filteredUnits.map((u) => {
                  const on = links.teamUnitIds.includes(u.id);
                  return (
                    <button key={u.id} type="button" className={cn(row, on && 'bg-primary/10 font-medium text-primary')} onClick={() => update({ teamUnitIds: toggleId(links.teamUnitIds, u.id) })}>
                      <Users className="size-3.5 shrink-0 text-teal-600" />
                      <span className="flex-1 truncate">{u.name}</span>
                      {on && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredTasks.length > 0 && (
              <div className="border-t pt-1">
                <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Tasks</p>
                {filteredTasks.map((t) => {
                  const on = links.taskIds.includes(t.id);
                  return (
                    <button key={t.id} type="button" className={cn(row, on && 'bg-primary/10 font-medium text-primary')} onClick={() => update({ taskIds: toggleId(links.taskIds, t.id) })}>
                      <CheckSquare className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="flex-1 truncate">{t.title}</span>
                      {on && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
