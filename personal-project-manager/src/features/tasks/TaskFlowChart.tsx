import { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, GitBranch, GitFork, RotateCcw, Target, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { openTask } from '@/store/ui';
import { resolveTaskColor, TASK_STATUS_META } from '@/lib/constants';
import { goalProgressMap } from '@/lib/metrics';
import { projectsInGoals } from '@/lib/filters';
import { useFillHeight } from '@/lib/fillHeight';
import { cn, formatHours, shortDate } from '@/lib/utils';
import type { Goal, Project, Task } from '@/types/models';

const COL_X = { goal: 32, project: 340, task: 660 };
const CARD_W = { goal: 224, project: 228, task: 268 };
const CARD_H = { goal: 64, project: 58, task: 46 };
const GAP_Y = 14;

interface FlowNode {
  id: string;
  kind: 'goal' | 'project' | 'task';
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  color: string;
  progress?: number;
  task?: Task;
  project?: Project;
  goal?: Goal;
}

interface FlowEdge {
  id: string;
  from: string;
  to: string;
  color: string;
  dashed?: boolean;
}

function PriorityGlyph({ priority, color }: { priority: Task['priority']; color: string }) {
  if (priority === 'critical') {
    return <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0"><polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill={color} /></svg>;
  }
  if (priority === 'high') {
    return <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0"><polygon points="5,1 9.5,8.5 0.5,8.5" fill={color} /></svg>;
  }
  if (priority === 'low') {
    return <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0"><rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill={color} /></svg>;
  }
  return <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0"><circle cx="5" cy="5" r="3.8" fill={color} /></svg>;
}

/**
 * Interactive Goals → Projects → Tasks hierarchy flowchart on clean dotted whitespace,
 * showing every connection and optional task dependencies with hover chain highlighting.
 */
export function TaskFlowChart({ tasks }: { tasks: Task[] }) {
  const { tasks: everyTask, projects, goals, projectById, goalById, progress } = useWorkspace();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showDeps, setShowDeps] = useState(true);
  const [hovered, setHovered] = useState<string | null>(null);
  const dragRef = useRef<{ ox: number; oy: number; px: number; py: number } | null>(null);

  const { nodes, edges, canvasW, canvasH, neighbors } = useMemo(() => {
    const outNodes: FlowNode[] = [];
    const outEdges: FlowEdge[] = [];

    const tasksByProject = new Map<string, Task[]>();
    const directGoalTasks = new Map<string, Task[]>();
    const orphanTasks: Task[] = [];
    const addTo = (map: Map<string, Task[]>, key: string, t: Task) => {
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    };

    for (const t of tasks) {
      if (t.projectId && projectById.has(t.projectId)) {
        addTo(tasksByProject, t.projectId, t);
      } else if (t.goalId && goalById.has(t.goalId)) {
        addTo(directGoalTasks, t.goalId, t);
      } else {
        orphanTasks.push(t);
      }
    }

    const activeProjectIds = new Set(tasksByProject.keys());
    const usedProjectIds = new Set<string>();
    // Sub-projects count as part of the goal their parent serves, as everywhere else.
    const inGoal = new Map(goals.map((g) => [g.id, [...projectsInGoals(new Set([g.id]), goals, projects)]]));
    const activeGoals = goals.filter((g) => directGoalTasks.has(g.id) || inGoal.get(g.id)!.some((pid) => activeProjectIds.has(pid)));
    // A goal's progress is about all its tasks, not only the ones the filters let through.
    const goalPct = goalProgressMap(goals, projects, progress, everyTask);

    let cursorY = 32;

    const placeTask = (t: Task, y: number): FlowNode => {
      const color = resolveTaskColor(t, projectById, goalById);
      const bits = [TASK_STATUS_META[t.status].label];
      if (t.dueDate) bits.push(shortDate(t.dueDate));
      if (t.estimatedHours) bits.push(formatHours(t.estimatedHours));
      const n: FlowNode = {
        id: `task:${t.id}`,
        kind: 'task',
        x: COL_X.task,
        y,
        w: CARD_W.task,
        h: CARD_H.task,
        title: t.title,
        subtitle: bits.join(' · '),
        color,
        task: t,
      };
      outNodes.push(n);
      return n;
    };

    for (const g of activeGoals) {
      const gId = `goal:${g.id}`;
      const gStartY = cursorY;
      const linkedProjects = inGoal.get(g.id)!
        .map((pid) => projectById.get(pid))
        .filter((p): p is Project => !!p && activeProjectIds.has(p.id) && !usedProjectIds.has(p.id));
      const direct = directGoalTasks.get(g.id) ?? [];

      for (const p of linkedProjects) {
        usedProjectIds.add(p.id);
        const pTasks = tasksByProject.get(p.id) ?? [];
        const pStartY = cursorY;
        const pId = `project:${p.id}`;
        for (const t of pTasks) {
          const tn = placeTask(t, cursorY);
          outEdges.push({ id: `${pId}->${tn.id}`, from: pId, to: tn.id, color: p.color });
          cursorY += CARD_H.task + GAP_Y;
        }
        const pEndY = Math.max(pStartY + CARD_H.project, cursorY - GAP_Y);
        const py = pStartY + (pEndY - pStartY - CARD_H.project) / 2;
        outNodes.push({
          id: pId,
          kind: 'project',
          x: COL_X.project,
          y: py,
          w: CARD_W.project,
          h: CARD_H.project,
          title: p.name,
          subtitle: `${pTasks.length} ${pTasks.length === 1 ? 'task' : 'tasks'} · ${progress.get(p.id) ?? 0}%`,
          color: p.color,
          progress: progress.get(p.id) ?? 0,
          project: p,
        });
        outEdges.push({ id: `${gId}->${pId}`, from: gId, to: pId, color: g.color });
        cursorY = Math.max(cursorY, pEndY + GAP_Y + 8);
      }

      for (const t of direct) {
        const tn = placeTask(t, cursorY);
        outEdges.push({ id: `${gId}->${tn.id}`, from: gId, to: tn.id, color: g.color });
        cursorY += CARD_H.task + GAP_Y;
      }

      const gEndY = Math.max(gStartY + CARD_H.goal, cursorY - GAP_Y);
      const gy = gStartY + (gEndY - gStartY - CARD_H.goal) / 2;
      const pct = goalPct.get(g.id) ?? 0;
      outNodes.push({
        id: gId,
        kind: 'goal',
        x: COL_X.goal,
        y: gy,
        w: CARD_W.goal,
        h: CARD_H.goal,
        title: g.title,
        subtitle: `${g.category} · ${pct}%`,
        color: g.color,
        progress: pct,
        goal: g,
      });
      cursorY = Math.max(cursorY, gEndY + GAP_Y + 18);
    }

    // Standalone projects (not linked to any active goal)
    for (const pid of activeProjectIds) {
      if (usedProjectIds.has(pid)) continue;
      const p = projectById.get(pid);
      if (!p) continue;
      const pTasks = tasksByProject.get(pid) ?? [];
      const pStartY = cursorY;
      const pId = `project:${p.id}`;
      for (const t of pTasks) {
        const tn = placeTask(t, cursorY);
        outEdges.push({ id: `${pId}->${tn.id}`, from: pId, to: tn.id, color: p.color });
        cursorY += CARD_H.task + GAP_Y;
      }
      const pEndY = Math.max(pStartY + CARD_H.project, cursorY - GAP_Y);
      const py = pStartY + (pEndY - pStartY - CARD_H.project) / 2;
      outNodes.push({
        id: pId,
        kind: 'project',
        x: COL_X.project,
        y: py,
        w: CARD_W.project,
        h: CARD_H.project,
        title: p.name,
        subtitle: `${pTasks.length} ${pTasks.length === 1 ? 'task' : 'tasks'} · ${progress.get(p.id) ?? 0}%`,
        color: p.color,
        progress: progress.get(p.id) ?? 0,
        project: p,
      });
      cursorY = Math.max(cursorY, pEndY + GAP_Y + 14);
    }

    // Unassigned tasks
    if (orphanTasks.length) {
      const uStartY = cursorY;
      const uId = 'project:unassigned';
      for (const t of orphanTasks) {
        const tn = placeTask(t, cursorY);
        outEdges.push({ id: `${uId}->${tn.id}`, from: uId, to: tn.id, color: '#8b8d98' });
        cursorY += CARD_H.task + GAP_Y;
      }
      const uEndY = Math.max(uStartY + CARD_H.project, cursorY - GAP_Y);
      outNodes.push({
        id: uId,
        kind: 'project',
        x: COL_X.project,
        y: uStartY + (uEndY - uStartY - CARD_H.project) / 2,
        w: CARD_W.project,
        h: CARD_H.project,
        title: 'Unassigned tasks',
        subtitle: `${orphanTasks.length} ${orphanTasks.length === 1 ? 'task' : 'tasks'}`,
        color: '#8b8d98',
      });
      cursorY = Math.max(cursorY, uEndY + GAP_Y + 14);
    }

    // Task dependency edges
    if (showDeps) {
      const taskSet = new Set(tasks.map((t) => t.id));
      for (const t of tasks) {
        for (const dep of t.dependencies ?? []) {
          if (taskSet.has(dep)) {
            outEdges.push({
              id: `dep:${dep}->${t.id}`,
              from: `task:${dep}`,
              to: `task:${t.id}`,
              color: '#e5484d',
              dashed: true,
            });
          }
        }
      }
    }

    // Adjacency map for hover chain highlighting
    const adj = new Map<string, Set<string>>();
    const addAdj = (a: string, b: string) => {
      if (!adj.has(a)) adj.set(a, new Set());
      adj.get(a)!.add(b);
    };
    for (const e of outEdges) {
      addAdj(e.from, e.to);
      addAdj(e.to, e.from);
    }

    return {
      nodes: outNodes,
      edges: outEdges,
      canvasW: COL_X.task + CARD_W.task + 90,
      canvasH: Math.max(420, cursorY + 40),
      neighbors: adj,
    };
  }, [tasks, everyTask, projects, goals, projectById, goalById, progress, showDeps]);

  // Only the part on the screen is drawn, so a chart of 20,000 tasks opens as fast as a small one.
  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null);
  const fillBox = useFillHeight((el) => setBoxEl(el));
  const [seen, setSeen] = useState({ top: 0, height: 0 });
  useEffect(() => {
    if (!boxEl) return;
    const read = () => setSeen({ top: boxEl.scrollTop, height: boxEl.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(boxEl);
    boxEl.addEventListener('scroll', read, { passive: true });
    return () => {
      ro.disconnect();
      boxEl.removeEventListener('scroll', read);
    };
  }, [boxEl]);
  const viewTop = (seen.top - pan.y) / zoom - 300;
  const viewBottom = viewTop + seen.height / zoom + 600;
  const inView = (top: number, bottom: number) => bottom >= viewTop && top <= viewBottom;

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const highlighted = useMemo(() => {
    if (!hovered) return null;
    const set = new Set<string>([hovered]);
    const queue = [hovered];
    for (const cur of queue) {
      for (const next of neighbors.get(cur) ?? []) {
        if (!set.has(next)) {
          set.add(next);
          queue.push(next);
        }
      }
    }
    return set;
  }, [hovered, neighbors]);

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border bg-card">
        <EmptyState icon={<GitFork />} title="No tasks to map" description="Add tasks or clear filters to see the Goals → Projects → Tasks hierarchy." />
      </div>
    );
  }

  return (
    <FullscreenWrap title="Task Hierarchy Flowchart">
      {({ fullscreen, toggleButton }) => (
        <div className={cn('space-y-2.5', fullscreen && 'flex min-h-0 flex-1 flex-col')}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.15).toFixed(2)))} aria-label="Zoom out" title="Zoom out">
                <ZoomOut />
              </Button>
              <Button variant="outline" size="sm" className="h-7 px-2 font-mono text-[0.7rem] tabular-nums" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Reset view">
                <RotateCcw className="size-3" /> {Math.round(zoom * 100)}%
              </Button>
              <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))} aria-label="Zoom in" title="Zoom in">
                <ZoomIn />
              </Button>
            </div>
            <label htmlFor="flow-deps" className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch id="flow-deps" checked={showDeps} onCheckedChange={setShowDeps} />
              <GitBranch className="size-3.5" /> Dependencies
            </label>
            <div className="hidden sm:flex items-center gap-3 pl-2 text-[0.7rem] text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Target className="size-3 text-primary" /> Goals</span>
              <span>→</span>
              <span className="inline-flex items-center gap-1"><Folder className="size-3 text-primary" /> Projects</span>
              <span>→</span>
              <span>Tasks</span>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {!fullscreen && toggleButton}
            </div>
          </div>

          <div
            ref={fillBox}
            className={cn(
              'relative overflow-auto rounded-xl border bg-card shadow-[var(--shadow-soft)] select-none cursor-grab active:cursor-grabbing',
              fullscreen ? 'min-h-0 flex-1' : 'h-[var(--fill)] min-h-[420px]',
            )}
            style={{
              backgroundImage: 'radial-gradient(color-mix(in srgb, var(--foreground) 12%, transparent) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              dragRef.current = { ox: e.clientX, oy: e.clientY, px: pan.x, py: pan.y };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              setPan({
                x: dragRef.current.px + (e.clientX - dragRef.current.ox),
                y: dragRef.current.py + (e.clientY - dragRef.current.oy),
              });
            }}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerLeave={() => { dragRef.current = null; }}
          >
            <div
              className="relative origin-top-left"
              style={{
                width: canvasW,
                height: canvasH,
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              {/* Column headers */}
              <div className="pointer-events-none absolute top-2 text-[0.66rem] font-semibold uppercase tracking-wider text-muted-foreground" style={{ left: COL_X.goal }}>Goals</div>
              <div className="pointer-events-none absolute top-2 text-[0.66rem] font-semibold uppercase tracking-wider text-muted-foreground" style={{ left: COL_X.project }}>Projects</div>
              <div className="pointer-events-none absolute top-2 text-[0.66rem] font-semibold uppercase tracking-wider text-muted-foreground" style={{ left: COL_X.task }}>Tasks</div>

              {/* SVG Edges */}
              <svg width={canvasW} height={canvasH} className="pointer-events-none absolute inset-0">
                <defs>
                  <marker id="flow-dep-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M0,0 L8,4 L0,8 z" fill="#e5484d" />
                  </marker>
                </defs>
                {edges.map((e) => {
                  const a = nodeMap.get(e.from);
                  const b = nodeMap.get(e.to);
                  if (!a || !b || !inView(Math.min(a.y, b.y), Math.max(a.y + a.h, b.y + b.h))) return null;
                  const active = !highlighted || (highlighted.has(e.from) && highlighted.has(e.to));
                  if (e.dashed) {
                    const x1 = a.x + a.w;
                    const y1 = a.y + a.h / 2;
                    const x2 = b.x + b.w;
                    const y2 = b.y + b.h / 2;
                    const cpx = Math.max(x1, x2) + 38;
                    return (
                      <path
                        key={e.id}
                        d={`M${x1},${y1} C${cpx},${y1} ${cpx},${y2} ${x2 + 2},${y2}`}
                        fill="none"
                        stroke={e.color}
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                        opacity={active ? 0.85 : 0.15}
                        markerEnd="url(#flow-dep-arrow)"
                      />
                    );
                  }
                  const x1 = a.x + a.w;
                  const y1 = a.y + a.h / 2;
                  const x2 = b.x;
                  const y2 = b.y + b.h / 2;
                  const mid = (x1 + x2) / 2;
                  return (
                    <path
                      key={e.id}
                      d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                      fill="none"
                      stroke={e.color}
                      strokeWidth={active && highlighted ? 2.4 : 1.7}
                      opacity={active ? 0.7 : 0.12}
                    />
                  );
                })}
              </svg>

              {/* Nodes */}
              {nodes.map((n) => {
                if (!inView(n.y, n.y + n.h)) return null;
                const dim = !!highlighted && !highlighted.has(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onMouseEnter={() => setHovered(n.id)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => {
                      if (n.goal) navigate('goals', n.goal.id);
                      else if (n.project) navigate('projects', n.project.id);
                      else if (n.task) openTask(n.task.id);
                    }}
                    className={cn(
                      'absolute flex flex-col justify-center overflow-hidden rounded-xl border bg-card px-3 text-left shadow-[var(--shadow-soft)] transition-all hover:shadow-[var(--shadow-float)] cursor-pointer',
                      dim && 'opacity-25',
                      n.task?.status === 'done' && 'opacity-65',
                    )}
                    style={{
                      left: n.x,
                      top: n.y,
                      width: n.w,
                      height: n.h,
                      borderLeftWidth: 4,
                      borderLeftColor: n.color,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      {n.kind === 'goal' && <Target className="size-3.5 shrink-0" style={{ color: n.color }} />}
                      {n.kind === 'project' && <Folder className="size-3.5 shrink-0" style={{ color: n.color }} />}
                      {n.task && <PriorityGlyph priority={n.task.priority} color={n.color} />}
                      <span className={cn('truncate text-xs font-semibold', n.task?.status === 'done' && 'line-through text-muted-foreground')}>
                        {n.title}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[0.68rem] text-muted-foreground">{n.subtitle}</p>
                    {n.progress !== undefined && (
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${n.progress}%`, background: n.color }} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[0.7rem] text-muted-foreground">
            Hover any goal, project, or task to trace its connected chain. Drag empty space to pan; click any card to open it.
          </p>
        </div>
      )}
    </FullscreenWrap>
  );
}
