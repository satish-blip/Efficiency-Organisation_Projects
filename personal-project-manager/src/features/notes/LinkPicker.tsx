/**
 * What a note is about, in one picker: a project, a goal, a task or (in Team mode) a person. Projects and goals open to show
 * their tasks for a quick pick; tasks with neither sit under Unattached. Typing filters everything.
 */
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { cn } from '@/lib/utils';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { Avatar } from '@/features/team/ui';
import type { Task } from '@/types/models';

export interface NoteLink {
  projectId: string | null;
  goalId: string | null;
  taskId: string | null;
  /** A person on the team (Team mode). */
  personId?: string | null;
}

interface Group {
  key: string;
  label: string;
  color?: string;
  /** What picking the group itself links to (Unattached can't be picked, only opened). */
  link: NoteLink | null;
  tasks: Task[];
}

export function LinkPicker({ value, onChange }: { value: NoteLink; onChange: (l: NoteLink) => void }) {
  const { projects, goals, tasks, projectById, taskById } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();
  const people = teamOn ? team.people.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())) : [];

  const groups = useMemo(() => {
    const live = tasks.filter((t) => t.status !== 'done' || t.id === value.taskId);
    const goalIds = new Set(goals.map((g) => g.id));
    const out: Group[] = [
      ...projects
        .filter((p) => p.status !== 'cancelled' && (p.status !== 'completed' || p.id === value.projectId))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({ key: p.id, label: p.name, color: p.color, link: { projectId: p.id, goalId: null, taskId: null }, tasks: live.filter((t) => t.projectId === p.id) })),
      ...goals
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((g) => ({ key: `goal:${g.id}`, label: `Goal · ${g.title}`, color: g.color, link: { projectId: null, goalId: g.id, taskId: null }, tasks: live.filter((t) => !t.projectId && t.goalId === g.id) })),
      { key: 'none', label: 'Unattached', link: null, tasks: live.filter((t) => (!t.projectId || !projectById.has(t.projectId)) && !(t.goalId && goalIds.has(t.goalId))) },
    ];
    const n = q.trim().toLowerCase();
    if (!n) return out.filter((g) => g.link || g.tasks.length);
    return out
      .map((g) => (g.label.toLowerCase().includes(n) ? g : { ...g, tasks: g.tasks.filter((t) => t.title.toLowerCase().includes(n)) }))
      .filter((g) => (g.link && g.label.toLowerCase().includes(n)) || g.tasks.length);
  }, [projects, goals, tasks, projectById, q, value.projectId, value.taskId]);

  const project = value.projectId ? projectById.get(value.projectId) : undefined;
  const goal = value.goalId ? goals.find((g) => g.id === value.goalId) : undefined;
  const task = value.taskId ? taskById.get(value.taskId) : undefined;
  const person = value.personId ? team.personById.get(value.personId) : undefined;
  const current = person ? person.name : task ? task.title : project ? project.name : goal ? `Goal · ${goal.title}` : 'Personal note (no link)';
  const color = project?.color ?? goal?.color;

  const pick = (l: NoteLink) => {
    onChange(l);
    setOpen(false);
    setQ('');
  };
  const pickTask = (t: Task) => pick({ projectId: t.projectId ?? null, goalId: t.projectId ? null : t.goalId ?? null, taskId: t.id });
  const toggle = (key: string) => setExpanded((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  });
  const row = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] hover:bg-accent cursor-pointer';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="inline-flex h-7 min-w-0 max-w-72 items-center gap-1.5 rounded-md border bg-background px-2 text-xs hover:bg-accent cursor-pointer" aria-label={`Linked to: ${current}. Change`}>
          {person ? <Avatar name={person.name} size="sm" className="size-4 text-[0.45rem]" /> : <Link2 className="size-3.5 shrink-0 text-muted-foreground" />}
          {color && <ProjectDot color={color} />}
          <span className="truncate">{task && (project || goal) ? `${project?.name ?? goal?.title} › ${task.title}` : current}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(92vw,360px)] p-1.5">
        <div className="relative mb-1">
          <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={teamOn ? 'Find a project, goal, task or person' : 'Find a project, goal or task'} aria-label="Find a project, goal or task" className="h-8 w-full rounded-md border bg-background pl-7 pr-2 text-xs outline-none focus:ring-2 focus:ring-primary/20" />
        </div>
        <div className="max-h-[50dvh] overflow-y-auto" role="listbox" aria-label="Link the note to">
          <button className={cn(row, !project && !goal && !task && !person && 'font-medium text-primary')} onClick={() => pick({ projectId: null, goalId: null, taskId: null })}>
            Personal note (no link)
          </button>
          {groups.map((g) => {
            const isOpen = !!q.trim() || expanded.has(g.key);
            const chosen = g.link && !task && ((g.link.projectId && g.link.projectId === value.projectId) || (g.link.goalId && g.link.goalId === value.goalId));
            return (
              <div key={g.key}>
                <div className="flex items-center">
                  <button className="rounded p-1 text-muted-foreground hover:bg-accent cursor-pointer disabled:opacity-30" disabled={!g.tasks.length} onClick={() => toggle(g.key)} aria-label={`${isOpen ? 'Hide' : 'Show'} tasks in ${g.label}`} aria-expanded={isOpen}>
                    {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  </button>
                  <button className={cn(row, 'flex-1', chosen && 'font-medium text-primary', !g.link && 'text-muted-foreground')} onClick={() => (g.link ? pick(g.link) : toggle(g.key))}>
                    {g.color && <ProjectDot color={g.color} />}
                    <span className="flex-1 truncate">{g.label}</span>
                    {g.tasks.length > 0 && <span className="text-[0.68rem] text-muted-foreground">{g.tasks.length}</span>}
                  </button>
                </div>
                {isOpen &&
                  g.tasks.map((t) => (
                    <button key={t.id} className={cn(row, 'pl-9 text-[0.78rem]', t.id === value.taskId && 'font-medium text-primary')} onClick={() => pickTask(t)}>
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
              </div>
            );
          })}
          {people.length > 0 && (
            <div className="mt-1 border-t pt-1">
              <p className="px-2 py-1 text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground">People</p>
              {people.map((p) => (
                <button key={p.id} className={cn(row, p.id === value.personId && 'font-medium text-primary')} onClick={() => pick({ projectId: null, goalId: null, taskId: null, personId: p.id })}>
                  <Avatar name={p.name} size="sm" className="size-5 text-[0.5rem]" />
                  <span className="flex-1 truncate">{p.name}</span>
                </button>
              ))}
            </div>
          )}
          {groups.length === 0 && people.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing matches.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
