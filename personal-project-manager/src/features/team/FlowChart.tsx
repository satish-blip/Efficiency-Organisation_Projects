/**
 * The team as a flowchart: boxes and connector lines, top-down or left-to-right, that you can pan
 * and zoom like a diagram. Solid lines are the main reporting line; dashed lines are dotted-line,
 * functional and project managers. Each box shows the person's load, their projects and how many
 * questions are waiting on them in notes. Drag a box onto another to change who they report to,
 * drop a task on a box to assign it, click a name to open the person.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Maximize2, Minimize2, Minus, Plus, Scan, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/tabs';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { reportsByManager, responsibleId, subtreeIds } from '@/lib/team';
import { useFillHeight } from '@/lib/fillHeight';
import { cn, todayISO } from '@/lib/utils';
import { draggableProps, useDragging, useDropTarget } from '@/lib/drag';
import { RELATIONSHIPS, type Person, type Relationship } from '@/types/team';
import type { Project } from '@/types/models';
import { useAsks } from '@/features/notes/Asks';
import { assignTask, moveUnder } from './assign';
import { Avatar, LoadBar } from './ui';

type Dir = 'down' | 'right';

const W = 224;
const H = 108;
/** Gap between boxes side by side, and between levels. */
const GAP = 20;
const LEVEL = { down: 56, right: 64 };
/** A manager with this many reports and none of them managers gets a compact column. */
const STACK_AT = 4;
const STACK_INDENT = 26;
const STACK_GAP = 12;

interface Box {
  p: Person;
  x: number;
  y: number;
  /** Hidden people under a folded box. */
  hidden: number;
}

const HUES = [210, 160, 280, 20, 330, 45, 190, 100];
const teamHue = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
const LINE_COLOR: Record<Relationship, string> = { dotted: '#8b5cf6', functional: '#0ea5e9', project: '#f59e0b' };

/** Lay the visible tree out. Pure: positions and connector paths for the given folds and direction. */
function layout(roots: Person[], byManager: Map<string | null, Person[]>, closed: Set<string>, dir: Dir, people: Person[]) {
  const boxes: Box[] = [];
  const edges: string[] = [];
  const kidsOf = (id: string) => (closed.has(id) ? [] : byManager.get(id) ?? []);
  const isLeaf = (id: string) => kidsOf(id).length === 0;
  const stacked = (id: string) => {
    const k = kidsOf(id);
    return dir === 'down' && k.length >= STACK_AT && k.every((c) => isLeaf(c.id));
  };
  const breadth = dir === 'down' ? W : H;
  const depth = dir === 'down' ? H : W;
  const size = new Map<string, number>();
  const measure = (id: string): number => {
    const k = kidsOf(id);
    let s: number;
    if (!k.length) s = breadth;
    else if (stacked(id)) s = W + STACK_INDENT;
    else s = Math.max(breadth, k.reduce((a, c) => a + measure(c.id), 0) + GAP * (k.length - 1));
    size.set(id, s);
    return s;
  };
  const hiddenCount = (id: string) => (closed.has(id) ? subtreeIds(id, people).size - 1 : 0);
  /** `at` is the start on the breadth axis, `d` the position on the depth axis. Returns the box's centre on the breadth axis. */
  const place = (p: Person, at: number, d: number): number => {
    const s = size.get(p.id)!;
    const k = kidsOf(p.id);
    if (stacked(p.id)) {
      const x0 = at;
      boxes.push({ p, x: x0, y: d, hidden: 0 });
      const spine = x0 + STACK_INDENT / 2 - 2;
      const top = d + H;
      let y = top + 28;
      const cx = x0 + W / 2;
      edges.push(`M${cx},${top}V${top + 14}H${spine}`);
      let last = top + 14;
      for (const c of k) {
        boxes.push({ p: c, x: x0 + STACK_INDENT, y, hidden: hiddenCount(c.id) });
        const mid = y + H / 2;
        edges.push(`M${spine},${last}V${mid}H${x0 + STACK_INDENT}`);
        last = mid;
        y += H + STACK_GAP;
      }
      return cx;
    }
    if (!k.length) {
      if (dir === 'down') boxes.push({ p, x: at + (s - W) / 2, y: d, hidden: hiddenCount(p.id) });
      else boxes.push({ p, x: d, y: at + (s - H) / 2, hidden: hiddenCount(p.id) });
      return at + s / 2;
    }
    const kidsSpan = k.reduce((a, c) => a + size.get(c.id)!, 0) + GAP * (k.length - 1);
    let cur = at + (s - kidsSpan) / 2;
    const next = d + depth + LEVEL[dir];
    const centres: number[] = [];
    for (const c of k) {
      centres.push(place(c, cur, next));
      cur += size.get(c.id)! + GAP;
    }
    const mid = (centres[0] + centres[centres.length - 1]) / 2;
    const elbow = d + depth + LEVEL[dir] / 2;
    if (dir === 'down') {
      boxes.push({ p, x: mid - W / 2, y: d, hidden: 0 });
      edges.push(`M${mid},${d + H}V${elbow}`);
      edges.push(`M${centres[0]},${elbow}H${centres[centres.length - 1]}`);
      for (const c of centres) edges.push(`M${c},${elbow}V${next}`);
    } else {
      boxes.push({ p, x: d, y: mid - H / 2, hidden: 0 });
      edges.push(`M${d + W},${mid}H${elbow}`);
      edges.push(`M${elbow},${centres[0]}V${centres[centres.length - 1]}`);
      for (const c of centres) edges.push(`M${elbow},${c}H${next}`);
    }
    return mid;
  };
  let at = 0;
  for (const r of roots) {
    measure(r.id);
    place(r, at, 0);
    at += size.get(r.id)! + GAP * 3;
  }
  let w = 0;
  let h = 0;
  for (const b of boxes) {
    w = Math.max(w, b.x + W);
    h = Math.max(h, b.y + H);
  }
  return { boxes, edges, w, h };
}

export function FlowChart({ team, onAdd }: { team: TeamData; onAdd: (managerId: string | null) => void }) {
  const { tasks, projects, projectById } = useWorkspace();
  const { openByPerson } = useAsks();
  const [dir, setDir] = usePersistentState<Dir>('team-flow-dir', 'down');
  const [showProjects, setShowProjects] = usePersistentState('team-flow-projects', true);
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState('');
  const [full, setFull] = useState(false);
  const today = todayISO();
  const byManager = useMemo(() => reportsByManager(team.people), [team.people]);

  // First view: three levels open; deeper teams open with a click on their +N.
  const defaultClosed = useMemo(() => {
    const shut = new Set<string>();
    const walk = (id: string | null, d: number) => {
      for (const k of byManager.get(id) ?? []) {
        if (d >= 2 && (byManager.get(k.id) ?? []).length) shut.add(k.id);
        walk(k.id, d + 1);
      }
    };
    walk(null, 0);
    return shut;
  }, [byManager]);
  const [closedState, setClosed] = useState<Set<string> | null>(null);
  const q = query.trim().toLowerCase();
  const matches = useCallback((p: Person) => !!q && [p.name, p.job_title, ...(p.skills ?? [])].some((s) => s.toLowerCase().includes(q)), [q]);
  // A search opens the way to every match.
  const closed = useMemo(() => {
    const c = new Set(closedState ?? defaultClosed);
    if (q) for (const p of team.people) if (matches(p)) for (let m = p.manager_id ? team.personById.get(p.manager_id) : undefined; m; m = m.manager_id ? team.personById.get(m.manager_id) : undefined) c.delete(m.id);
    return c;
  }, [closedState, defaultClosed, q, matches, team.people, team.personById]);
  const toggle = (id: string) => setClosed((c) => {
    const n = new Set(c ?? defaultClosed);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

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

  const roots = mine && team.meId ? [team.personById.get(team.meId)!] : byManager.get(null) ?? [];
  const { boxes, edges, w, h } = useMemo(() => layout(roots, byManager, closed, dir, team.people), [roots, byManager, closed, dir, team.people]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = useMemo(() => new Map(boxes.map((b) => [b.p.id, b])), [boxes]);
  const dotted = team.lines.filter((l) => at.has(l.employee_id) && at.has(l.manager_id));
  const usedTeams = [...new Set(boxes.map((b) => b.p.team_id).filter(Boolean) as string[])].map((id) => team.unitById.get(id)).filter(Boolean);

  // Pan and zoom.
  const view = useRef<HTMLDivElement>(null);
  const fillView = useFillHeight((el) => (view.current = el));
  const [t, setT] = useState({ x: 24, y: 24, k: 1 });
  const fit = useCallback(() => {
    const el = view.current;
    if (!el || !w) return;
    const pad = 32;
    const k = Math.max(0.25, Math.min(1, (el.clientWidth - pad * 2) / w, (el.clientHeight - pad * 2) / h));
    // Too small to read: keep it readable and start at the top instead.
    if (k < 0.55) {
      const k2 = 0.8;
      const root = boxes.find((b) => b.p.id === roots[0]?.id);
      setT({ k: k2, x: root ? el.clientWidth / 2 - (root.x + W / 2) * k2 : pad, y: pad });
    } else setT({ k, x: (el.clientWidth - w * k) / 2, y: pad });
  }, [w, h, boxes, roots]);
  const fitted = useRef('');
  useLayoutEffect(() => {
    const key = `${dir}|${mine}|${full}|${roots.map((r) => r.id).join()}`;
    if (fitted.current === key || !boxes.length) return;
    fitted.current = key;
    fit();
  }, [dir, mine, full, roots, boxes.length, fit]);
  const zoomAt = (factor: number, cx?: number, cy?: number) => setT((v) => {
    const el = view.current;
    const px = cx ?? (el ? el.clientWidth / 2 : 0);
    const py = cy ?? (el ? el.clientHeight / 2 : 0);
    const k = Math.max(0.2, Math.min(2, v.k * factor));
    return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
  });
  // Wheel pans; pinch or Ctrl + wheel zooms around the pointer.
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      } else setT((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    // Boxes are for dragging people and clicking; the empty canvas pans.
    if ((e.target as HTMLElement).closest('[data-flow-node],button,input')) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) {
        const r = view.current!.getBoundingClientRect();
        zoomAt(d / pinch.current, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      }
      pinch.current = d;
      return;
    }
    setT((v) => ({ ...v, x: v.x + now.x - prev.x, y: v.y + now.y - prev.y }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const step = 60;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setT((v) => ({ ...v, x: v.x + moves[e.key][0], y: v.y + moves[e.key][1] }));
    } else if (e.key === '+' || e.key === '=') zoomAt(1.2);
    else if (e.key === '-') zoomAt(1 / 1.2);
    else if (e.key === '0') fit();
  };
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [full]);

  // A search moves the first match into view.
  useEffect(() => {
    if (!q) return;
    const b = boxes.find((x) => matches(x.p));
    const el = view.current;
    if (!b || !el) return;
    setT((v) => ({ ...v, x: el.clientWidth / 2 - (b.x + W / 2) * v.k, y: el.clientHeight / 3 - (b.y + H / 2) * v.k }));
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Dotted-line managers: a dashed curve from the person to their second manager. */
  const curve = (fromId: string, toId: string) => {
    const a = at.get(fromId)!;
    const b = at.get(toId)!;
    if (dir === 'down') {
      const [x1, y1] = [a.x + W * 0.7, a.y];
      const [x2, y2] = [b.x + W * 0.7, b.y + H];
      const bend = Math.max(40, Math.abs(y1 - y2) / 2);
      return `M${x1},${y1}C${x1},${y1 - bend} ${x2},${y2 + bend} ${x2},${y2}`;
    }
    const [x1, y1] = [a.x, a.y + H * 0.7];
    const [x2, y2] = [b.x + W, b.y + H * 0.7];
    const bend = Math.max(40, Math.abs(x1 - x2) / 2);
    return `M${x1},${y1}C${x1 - bend},${y1} ${x2 + bend},${y2} ${x2},${y2}`;
  };

  const anyClosed = boxes.some((b) => b.hidden > 0);

  return (
    <div className={cn('space-y-2', full && 'fixed inset-0 z-50 flex flex-col bg-background p-3')} data-flowchart>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-60">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a person or skill" className="pl-8" aria-label="Find a person or skill" />
        </div>
        <Segmented
          size="sm"
          value={dir}
          onChange={setDir}
          options={[
            { value: 'down', label: 'Top down', icon: <ArrowDown /> },
            { value: 'right', label: 'Left to right', icon: <ArrowRight /> },
          ]}
        />
        {team.meId && (
          <Button variant={mine ? 'secondary' : 'outline'} size="sm" aria-pressed={mine} onClick={() => setMine((m) => !m)}>
            {mine ? 'Showing my team' : 'Focus on my team'}
          </Button>
        )}
        <Button variant={showProjects ? 'secondary' : 'outline'} size="sm" aria-pressed={showProjects} onClick={() => setShowProjects(!showProjects)}>
          Projects
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setClosed(anyClosed ? new Set() : defaultClosed)}>
          {anyClosed ? 'Open all' : 'Fold deep teams'}
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => zoomAt(1 / 1.2)} aria-label="Zoom out" title="Zoom out (−)">
            <Minus />
          </Button>
          <span className="w-10 text-center text-[0.7rem] tabular-nums text-muted-foreground" aria-live="polite">{Math.round(t.k * 100)}%</span>
          <Button variant="outline" size="icon-sm" onClick={() => zoomAt(1.2)} aria-label="Zoom in" title="Zoom in (+)">
            <Plus />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={fit} aria-label="Fit to screen" title="Fit to screen (0)">
            <Scan />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => setFull((f) => !f)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen (Esc)' : 'Full screen'}>
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>

      <div
        ref={fillView}
        tabIndex={0}
        role="application"
        aria-label="Team flowchart. Drag the background or use the arrow keys to move, plus and minus to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className={cn(
          'relative touch-none overflow-hidden rounded-xl border bg-[radial-gradient(circle,color-mix(in_srgb,var(--foreground)_9%,transparent)_1px,transparent_1px)] [background-size:18px_18px] cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          full ? 'flex-1' : 'h-[max(420px,var(--fill))]',
        )}
      >
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`, width: w, height: h }}>
          <svg width={w} height={h} className="absolute inset-0 overflow-visible" aria-hidden>
            <g fill="none" stroke="color-mix(in srgb, var(--foreground) 28%, transparent)" strokeWidth={1.5} strokeLinejoin="round">
              {edges.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            <g fill="none" strokeWidth={1.5} strokeDasharray="5 4">
              {dotted.map((l) => (
                <path key={l.id} d={curve(l.employee_id, l.manager_id)} stroke={LINE_COLOR[l.relationship_type]} markerEnd={`url(#flow-arrow-${l.relationship_type})`} />
              ))}
            </g>
            <defs>
              {(Object.keys(LINE_COLOR) as Relationship[]).map((r) => (
                <marker key={r} id={`flow-arrow-${r}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0L10,5L0,10z" fill={LINE_COLOR[r]} />
                </marker>
              ))}
            </defs>
          </svg>
          {boxes.map((b) => (
            <FlowNode
              key={b.p.id}
              box={b}
              team={team}
              stats={own.get(b.p.id)}
              projectById={projectById}
              showProjects={showProjects}
              asks={openByPerson.get(b.p.id) ?? 0}
              hasKids={(byManager.get(b.p.id) ?? []).length > 0}
              folded={closed.has(b.p.id)}
              onToggle={() => toggle(b.p.id)}
              onAdd={() => onAdd(b.p.id)}
              dim={!!q && !matches(b.p)}
              hit={matches(b.p)}
              dir={dir}
            />
          ))}
        </div>
        {boxes.length === 0 && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Nobody to show.</p>}
      </div>

      <div data-below-fill className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.68rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden><path d="M0,3H22" stroke="currentColor" strokeWidth="1.5" /></svg> Reports to
        </span>
        {(Object.keys(RELATIONSHIPS) as Relationship[]).filter((r) => dotted.some((l) => l.relationship_type === r)).map((r) => (
          <span key={r} className="inline-flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden><path d="M0,3H22" stroke={LINE_COLOR[r]} strokeWidth="1.5" strokeDasharray="5 4" /></svg> {RELATIONSHIPS[r]} manager
          </span>
        ))}
        {usedTeams.map((u) => (
          <span key={u!.id} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-1 rounded-full" style={{ background: `hsl(${teamHue(u!.name)} 65% 50%)` }} /> {u!.name}
          </span>
        ))}
        <span data-guide className="ml-auto hidden sm:inline">Drag the background to move · Ctrl + scroll or pinch to zoom · drag a box onto someone to change their manager</span>
      </div>
    </div>
  );
}

function FlowNode({
  box, team, stats, projectById, showProjects, asks, hasKids, folded, onToggle, onAdd, dim, hit, dir,
}: {
  box: Box;
  team: TeamData;
  stats?: { open: number; overdue: number; projects: Set<string> };
  projectById: Map<string, Project>;
  showProjects: boolean;
  asks: number;
  hasKids: boolean;
  folded: boolean;
  onToggle: () => void;
  onAdd: () => void;
  dim: boolean;
  hit: boolean;
  dir: Dir;
}) {
  const { p } = box;
  const dragging = useDragging();
  const drop = useDropTarget({
    accept: ['person', 'task'],
    canDrop: (i) => i.kind === 'task' || i.id !== p.id,
    onDrop: (i) => (i.kind === 'person' ? moveUnder(team, i.id, p.id) : assignTask(team, i.id, p.id)),
  });
  const unit = p.team_id ? team.unitById.get(p.team_id) : undefined;
  const prj = [...(stats?.projects ?? [])].map((id) => projectById.get(id)).filter(Boolean) as Project[];
  return (
    <div
      {...draggableProps({ kind: 'person', id: p.id, label: p.name })}
      {...drop.props}
      data-flow-node={p.id}
      data-drag-preview
      className={cn(
        'group absolute flex flex-col rounded-xl border bg-card shadow-[var(--shadow-soft)] transition-[opacity,box-shadow] cursor-grab active:cursor-grabbing',
        p.id === team.meId && 'border-primary/60',
        hit && 'ring-2 ring-primary',
        dim && 'opacity-35',
        drop.active && 'border-dashed border-primary/60',
        drop.over && 'ring-2 ring-primary bg-primary/5',
        dragging?.kind === 'person' && dragging.id === p.id && 'opacity-50',
      )}
      style={{ left: box.x, top: box.y, width: W, height: H }}
    >
      <span className="absolute inset-y-0 left-0 w-1 rounded-l-xl" style={{ background: unit ? `hsl(${teamHue(unit.name)} 65% 50%)` : 'transparent' }} aria-hidden />
      <div className="flex min-h-0 flex-1 flex-col gap-1 py-2 pl-3 pr-2">
        <div className="flex items-start gap-2">
          <Avatar name={p.name} size="sm" className="mt-0.5" />
          <button className="min-w-0 flex-1 text-left cursor-pointer" onClick={() => navigate('team', p.id)} title={`Open ${p.name}`}>
            <span className="block truncate text-[0.8rem] font-semibold leading-tight hover:underline">
              {p.name}
              {p.id === team.meId && <span className="ml-1 text-[0.62rem] font-medium text-primary">You</span>}
            </span>
            <span className="block truncate text-[0.68rem] text-muted-foreground">
              {p.job_title || 'No title'}
              {unit && ` · ${unit.name}`}
            </span>
          </button>
          <button onClick={onAdd} className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100 cursor-pointer" aria-label={`Add someone reporting to ${p.name}`} title="Add a report">
            <Plus className="size-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <LoadBar open={stats?.open ?? 0} overdue={stats?.overdue ?? 0} />
          {asks > 0 && (
            <button onClick={() => navigate('team', p.id)} className="ml-auto rounded-full bg-amber-500/15 px-1.5 py-px text-[0.62rem] font-medium text-amber-800 hover:bg-amber-500/25 dark:text-amber-300 cursor-pointer" title={`${asks} question${asks === 1 ? '' : 's'} waiting on ${p.name} in your notes`}>
              {asks} to ask
            </button>
          )}
        </div>
        {showProjects && prj.length > 0 && (
          <div className="flex min-w-0 gap-1 overflow-hidden">
            {prj.slice(0, 2).map((x) => (
              <span key={x.id} className="inline-flex min-w-0 items-center gap-1 rounded bg-muted px-1 py-px text-[0.6rem]">
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: x.color }} />
                <span className="truncate">{x.name}</span>
              </span>
            ))}
            {prj.length > 2 && <span className="shrink-0 text-[0.6rem] text-muted-foreground">+{prj.length - 2}</span>}
          </div>
        )}
      </div>
      {hasKids && (
        <button
          onClick={onToggle}
          className={cn(
            'absolute rounded-full border bg-card px-1.5 text-[0.6rem] font-medium leading-4 text-muted-foreground shadow-sm hover:text-foreground cursor-pointer',
            dir === 'down' ? '-bottom-2.5 left-1/2 -translate-x-1/2' : '-right-2.5 top-1/2 -translate-y-1/2',
          )}
          aria-expanded={!folded}
          aria-label={folded ? `Show ${p.name}'s team (${box.hidden})` : `Fold ${p.name}'s team`}
          title={folded ? `Show ${box.hidden} more` : 'Fold this team'}
        >
          {folded ? `+${box.hidden}` : '−'}
        </button>
      )}
    </div>
  );
}
