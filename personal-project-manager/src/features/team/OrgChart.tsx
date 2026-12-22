/**
 * The org chart with work on it: each person's card shows their projects and load, and a manager's
 * card adds up their whole team. Drag a card onto another person to change their manager (or onto
 * the drop dock's "No manager"), and drop a task on a card to assign it.
 */
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, UserPlus } from 'lucide-react';
import { Input, NativeSelect } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { reportsByManager, responsibleId, subtreeIds } from '@/lib/team';
import { cn, todayISO } from '@/lib/utils';
import { draggableProps, useDragging, useDropTarget } from '@/lib/drag';
import { updateSettings } from '@/store/settings';
import type { Project } from '@/types/models';
import { assignTask, moveUnder } from './assign';
import { useAsks } from '@/features/notes/Asks';
import type { Person } from '@/types/team';
import { Avatar, LoadBar } from './ui';
import { RELATIONSHIPS } from '@/types/team';

export function OrgChart({ team, onAdd }: { team: TeamData; onAdd: (managerId: string | null) => void }) {
  const { tasks, projects, projectById } = useWorkspace();
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  const today = todayISO();
  const { openByPerson } = useAsks();
  const byManager = useMemo(() => reportsByManager(team.people), [team.people]);
  // A short first view: the top two levels are open; deeper teams open with one click.
  const defaultClosed = useMemo(() => {
    const shut = new Set<string>();
    const walk = (id: string | null, depth: number) => {
      for (const k of byManager.get(id) ?? []) {
        if (depth >= 1 && (byManager.get(k.id) ?? []).length) shut.add(k.id);
        walk(k.id, depth + 1);
      }
    };
    walk(null, 0);
    return shut;
  }, [byManager]);
  const [closedState, setClosed] = useState<Set<string> | null>(null);
  const closed = closedState ?? defaultClosed;
  /** Per person: open, overdue, and their projects. */
  const own = useMemo(() => {
    const m = new Map<string, { open: number; overdue: number; projects: Set<string> }>();
    for (const p of team.people) m.set(p.id, { open: 0, overdue: 0, projects: new Set() });
    for (const t of tasks) {
      const r = responsibleId(t, projectById, team.meId);
      const s = r ? m.get(r) : undefined;
      if (!s) continue;
      if (t.projectId && projectById.get(t.projectId)?.team) s.projects.add(t.projectId);
      if (t.status === 'done') continue;
      s.open++;
      if (t.dueDate && t.dueDate < today) s.overdue++;
    }
    for (const p of projects) if (p.team?.accountableId && p.status !== 'completed' && p.status !== 'cancelled') m.get(p.team.accountableId)?.projects.add(p.id);
    return m;
  }, [tasks, projects, projectById, team.people, team.meId, today]);
  const rollup = (id: string) => {
    let open = 0, overdue = 0, size = 0;
    for (const x of subtreeIds(id, team.people, team.lines)) {
      if (x === id) continue;
      size++;
      open += own.get(x)?.open ?? 0;
      overdue += own.get(x)?.overdue ?? 0;
    }
    return { open, overdue, size };
  };

  const q = query.trim().toLowerCase();
  const matches = (p: Person) => !q || [p.name, p.job_title, ...(p.skills ?? [])].some((s) => s.toLowerCase().includes(q));
  const visibleIds = useMemo(() => {
    if (!q) return null;
    // A match keeps its managers on screen, so it is still shown in place.
    const keep = new Set<string>();
    for (const p of team.people) {
      if (!matches(p)) continue;
      let cur: Person | undefined = p;
      while (cur && !keep.has(cur.id)) {
        keep.add(cur.id);
        cur = cur.manager_id ? team.personById.get(cur.manager_id) : undefined;
      }
    }
    return keep;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, team.people]);

  const roots = mine && team.meId ? [team.personById.get(team.meId)!] : byManager.get(null) ?? [];

  const ctx: CardCtx = { team, byManager, own, rollup, q, matches, visibleIds, closed, toggle: (id) => setClosed((c) => {
    const n = new Set(c ?? defaultClosed);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  }), onAdd, projectById, asks: openByPerson };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a person or skill" className="pl-8" aria-label="Find a person or skill" title="Drag a card onto someone to change who they report to" />
        </div>
        {team.meId ? (
          <Button variant={mine ? 'secondary' : 'outline'} size="sm" aria-pressed={mine} onClick={() => setMine((m) => !m)}>
            {mine ? 'Showing my team' : 'Focus on my team'}
          </Button>
        ) : (
          <NativeSelect aria-label="Which one is you?" className="w-44" value="" placeholder="Which one is you?" onChange={(v) => v && updateSettings({ meId: v })} options={team.people.map((p) => ({ value: p.id, label: p.name }))} />
        )}
        {closed.size > 0 && !q && (
          <Button variant="ghost" size="sm" onClick={() => setClosed(new Set())}>
            Expand all
          </Button>
        )}
      </div>
      <ul className="space-y-2">{roots.map((p) => <OrgNode key={p.id} p={p} ctx={ctx} />)}</ul>
    </div>
  );
}

interface CardCtx {
  team: TeamData;
  byManager: Map<string | null, Person[]>;
  own: Map<string, { open: number; overdue: number; projects: Set<string> }>;
  rollup: (id: string) => { open: number; overdue: number; size: number };
  q: string;
  matches: (p: Person) => boolean;
  visibleIds: Set<string> | null;
  closed: Set<string>;
  toggle: (id: string) => void;
  onAdd: (managerId: string | null) => void;
  projectById: Map<string, Project>;
  /** Open questions waiting on each person in notes. */
  asks: Map<string, number>;
}

function OrgNode({ p, ctx }: { p: Person; ctx: CardCtx }) {
  const { team, byManager, own, rollup, q, matches, visibleIds, closed, toggle, onAdd, projectById } = ctx;
  const dragging = useDragging();
  const asks = ctx.asks.get(p.id) ?? 0;
  // A person dropped here now reports to this card; a task dropped here is assigned to them.
  const drop = useDropTarget({
    accept: ['person', 'task'],
    canDrop: (i) => i.kind === 'task' || i.id !== p.id,
    onDrop: (i) => (i.kind === 'person' ? moveUnder(team, i.id, p.id) : assignTask(team, i.id, p.id)),
  });
  if (visibleIds && !visibleIds.has(p.id)) return null;
  const kids = byManager.get(p.id) ?? [];
  const dotted = team.lines.filter((l) => l.manager_id === p.id);
  const isClosed = closed.has(p.id) && !q;
  const s = own.get(p.id) ?? { open: 0, overdue: 0, projects: new Set<string>() };
  const r = kids.length ? rollup(p.id) : null;
  const prj = [...s.projects].map((id) => projectById.get(id)).filter(Boolean);
  return (
    <li className="relative">
      <div
        {...draggableProps({ kind: 'person', id: p.id, label: p.name })}
        {...drop.props}
        data-drag-preview
        className={cn(
          'group flex max-w-xl items-start gap-2.5 rounded-xl border bg-card p-2.5 pr-3 shadow-[var(--shadow-soft)] transition-colors cursor-grab active:cursor-grabbing',
          q && matches(p) && 'ring-2 ring-primary/40',
          drop.active && 'border-dashed border-primary/60',
          drop.over && 'ring-2 ring-primary bg-primary/5',
          dragging?.kind === 'person' && dragging.id === p.id && 'opacity-50',
          p.id === team.meId && 'border-primary/50',
        )}
      >
        {kids.length > 0 ? (
          <button
            onClick={() => toggle(p.id)}
            className="mt-1.5 -ml-1 rounded p-0.5 text-muted-foreground hover:bg-accent cursor-pointer"
            aria-label={isClosed ? `Show ${p.name}'s team` : `Hide ${p.name}'s team`}
            aria-expanded={!isClosed}
          >
            {isClosed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
        ) : (
          <span className="w-4" />
        )}
        <Avatar name={p.name} />
        <button className="min-w-0 flex-1 text-left cursor-pointer" onClick={() => navigate('team', p.id)}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[0.85rem] font-semibold">{p.name}</span>
            {p.id === team.meId && <Badge tone="blue">You</Badge>}
            {p.team_id && <span className="text-[0.68rem] text-muted-foreground">{team.unitById.get(p.team_id)?.name}</span>}
          </div>
          <div className="truncate text-[0.72rem] text-muted-foreground">{p.job_title || 'No title'}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <LoadBar open={s.open} overdue={s.overdue} />
            {asks > 0 && <span className="rounded-full bg-amber-500/15 px-1.5 py-px text-[0.62rem] font-medium text-amber-800 dark:text-amber-300">{asks} to ask</span>}
            {r && (
              <span className="text-[0.68rem] text-muted-foreground">
                Team of {r.size} · {r.open} open{r.overdue > 0 && <span className="text-red-700 dark:text-red-400"> · {r.overdue} late</span>}
              </span>
            )}
          </div>
          {prj.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {prj.slice(0, 3).map((x) => (
                <span key={x!.id} className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[0.65rem]">
                  <span className="size-1.5 rounded-full" style={{ background: x!.color }} />
                  {x!.name}
                </span>
              ))}
              {prj.length > 3 && <span className="text-[0.65rem] text-muted-foreground">+{prj.length - 3}</span>}
            </div>
          )}
          {dotted.length > 0 && (
            <div className="mt-1 text-[0.65rem] text-muted-foreground">
              Dotted line: {dotted.map((l) => `${team.nameOf(l.employee_id)} (${RELATIONSHIPS[l.relationship_type].toLowerCase()})`).join(', ')}
            </div>
          )}
        </button>
        <button onClick={() => onAdd(p.id)} className="mt-1 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100 cursor-pointer" aria-label={`Add someone reporting to ${p.name}`} title="Add a report">
          <UserPlus className="size-4" />
        </button>
      </div>
      {kids.length > 0 && !isClosed && (
        <ul className="ml-5 mt-2 space-y-2 border-l border-dashed pl-4">{kids.map((k) => <OrgNode key={k.id} p={k} ctx={ctx} />)}</ul>
      )}
    </li>
  );
}
