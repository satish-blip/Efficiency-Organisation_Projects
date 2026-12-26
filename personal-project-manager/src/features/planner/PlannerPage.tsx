import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Folder,
  FolderTree,
  LayoutGrid,
  ListTodo,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { PriorityBadge } from '@/components/common/badges';
import { Button } from '@/components/ui/button';
import { DraftInput, DraftTextarea } from '@/components/common/DraftFields';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { ProgressControl } from '@/components/common/ProgressControl';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { navigate } from '@/hooks/useRoute';
import { openMerge } from '@/components/forms/MergeDialog';
import { openGoal, openProject, openTask, toggleFullscreenMode, useUI } from '@/store/ui';
import { usePersistentState } from '@/hooks/usePersistentState';
import {
  newGoal,
  newProject,
  newTask,
  saveGoal,
  saveProject,
  saveTask,
  updateGoal,
  updateProject,
  updateTask,
} from '@/db/repository';
import { groupHistory } from '@/store/history';
import { projectsInGoals } from '@/lib/filters';
import {
  PRIORITIES,
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  TASK_STATUSES,
  type Goal,
  type ID,
  type Priority,
  type Project,
  type ProjectCategory,
  type ProjectStatus,
  type Task,
  type TaskStatus,
} from '@/types/models';
import { PRIORITY_META, resolveTaskColor, PROJECT_COLORS, PROJECT_STATUS_META, TASK_STATUS_META, categoryColor } from '@/lib/constants';
import { goalProgressMap } from '@/lib/metrics';
import { fillHeight, useFillHeight } from '@/lib/fillHeight';
import { cn, shortDate, uid } from '@/lib/utils';
import { toast } from '@/store/toast';
import { askDeleteGoal, askDeleteProject, askDeleteTasks } from '@/lib/deleteActions';
import { DeleteButton } from '@/components/common/DeleteButton';
import { setActiveSelection } from '@/store/clipboard';

type NodeKind = 'goal' | 'project' | 'subproject' | 'task';
type SelectedNode = { kind: NodeKind; id: ID };

interface CanvasNode {
  key: string;
  kind: NodeKind;
  id: ID;
  label: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parentKey?: string;
  goal?: Goal;
  project?: Project;
  task?: Task;
}

const NODE_W: Record<NodeKind, number> = {
  goal: 268,
  project: 248,
  subproject: 232,
  task: 224,
};

/** Tall enough for a title on two lines, so cards in a column never overlap. */
const NODE_H: Record<NodeKind, number> = {
  goal: 96,
  project: 96,
  subproject: 96,
  task: 96,
};

/** A parent sits beside the middle of its children, but never so far down that a long list hides it. */
const MAX_DROP = 160;

/** Cards this far outside the canvas are not drawn, so a plan with thousands of cards still moves smoothly. */
const DRAW_MARGIN = 300;

/** Guard against dropping a project into its own descendant sub-project. */
function isDescendantProject(candidateParentId: ID, draggedId: ID, projectById: Map<ID, Project>): boolean {
  let cur: ID | null | undefined = candidateParentId;
  const seen = new Set<ID>();
  while (cur) {
    if (cur === draggedId) return true;
    if (seen.has(cur)) break;
    seen.add(cur);
    cur = projectById.get(cur)?.parentProjectId;
  }
  return false;
}

/**
 * Whitespace Planner Canvas: design Goals → Projects → Sub-projects → Tasks visually on an
 * infinite dot-grid canvas with drag-and-drop positioning, drag-to-reparent, inline creation,
 * and a live Characteristics Inspector drawer.
 */
export function PlannerPage() {
  const { goals, projects, tasks, projectById, goalById, progress } = useWorkspace();
  const goalPct = useMemo(() => goalProgressMap(goals, projects, progress, tasks), [goals, projects, progress, tasks]);
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();
  const immersive = useUI((s) => s.fullscreenMode);

  const [goalFilter, setGoalFilter] = useState<string>('all');
  const [showDone, setShowDone] = useState(false);
  const [selected, setSelected] = useState<SelectedNode | null>(null);
  const [positions, setPositions] = usePersistentState<Record<string, { x: number; y: number }>>('sundial-planner-pos', {});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 32, y: 24 });
  const [panning, setPanning] = useState<{ startX: number; startY: number; ox: number; oy: number } | null>(null);
  const [dragging, setDragging] = useState<{
    key: string;
    kind: NodeKind;
    id: ID;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; kind: NodeKind; id: ID; hint: string } | null>(null);
  const [quickMenu, setQuickMenu] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fillCanvas = useFillHeight((el) => (canvasRef.current = el));
  const [view, setView] = useState({ w: 1200, h: 800 });
  /** A card just made: brought into view once it has a place. */
  const [reveal, setReveal] = useState<string | null>(null);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    // React's own wheel handler can't stop the browser zooming the whole page.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!e.ctrlKey && !e.metaKey) return setPan((p) => ({ x: p.x - (e.shiftKey ? e.deltaY : e.deltaX), y: p.y - (e.shiftKey ? 0 : e.deltaY) }));
      setZoom((z) => Math.min(1.6, Math.max(0.45, +(z - e.deltaY * 0.0015).toFixed(2))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const visibleGoals = useMemo(
    () => (goalFilter === 'all' ? goals : goals.filter((g) => g.id === goalFilter)),
    [goals, goalFilter],
  );

  // Build hierarchical tree layout (Goals → Projects → Sub-projects → Tasks).
  const { nodes, edges } = useMemo(() => {
    const outNodes: CanvasNode[] = [];
    const outEdges: { from: string; to: string; color: string }[] = [];
    const placedProjects = new Set<ID>();
    const placedTasks = new Set<ID>();

    const openTasks = showDone ? tasks : tasks.filter((t) => t.status !== 'done');
    const tasksByProject = new Map<ID, Task[]>();
    const tasksByGoal = new Map<ID, Task[]>();
    for (const t of openTasks) {
      if (t.projectId) {
        const arr = tasksByProject.get(t.projectId) ?? [];
        arr.push(t);
        tasksByProject.set(t.projectId, arr);
      } else if (t.goalId) {
        const arr = tasksByGoal.get(t.goalId) ?? [];
        arr.push(t);
        tasksByGoal.set(t.goalId, arr);
      }
    }

    const subProjectsByParent = new Map<ID, Project[]>();
    for (const p of projects) {
      if (p.parentProjectId && projectById.has(p.parentProjectId)) {
        const arr = subProjectsByParent.get(p.parentProjectId) ?? [];
        arr.push(p);
        subProjectsByParent.set(p.parentProjectId, arr);
      }
    }

    let colY = 24;
    const X_GOAL = 28;
    const X_PROJECT = 360;
    /** Each level of nesting is one column further right. */
    const X_STEP = 310;

    const addNode = (n: Omit<CanvasNode, 'x' | 'y'>, defX: number, defY: number) => {
      const saved = positions[n.key];
      const finalNode: CanvasNode = { ...n, x: saved?.x ?? defX, y: saved?.y ?? defY };
      outNodes.push(finalNode);
      if (n.parentKey) outEdges.push({ from: n.parentKey, to: n.key, color: n.color });
      return finalNode;
    };

    const placeProjectBranch = (p: Project, parentKey: string | undefined, depth: number, startY: number): number => {
      if (placedProjects.has(p.id)) return startY;
      placedProjects.add(p.id);
      const kind: NodeKind = depth || (p.parentProjectId && projectById.has(p.parentProjectId)) ? 'subproject' : 'project';
      const pKey = `p:${p.id}`;
      const subs = subProjectsByParent.get(p.id) ?? [];
      const pTasks = tasksByProject.get(p.id) ?? [];

      let childY = startY;
      for (const t of pTasks) {
        if (placedTasks.has(t.id)) continue;
        placedTasks.add(t.id);
        addNode(
          { key: `t:${t.id}`, kind: 'task', id: t.id, label: t.title, color: resolveTaskColor(t, projectById, goalById), w: NODE_W.task, h: NODE_H.task, parentKey: pKey, task: t },
          X_PROJECT + X_STEP * (depth + 1),
          childY,
        );
        childY += NODE_H.task + 16;
      }
      for (const sp of subs) {
        childY = placeProjectBranch(sp, pKey, depth + 1, childY);
      }

      const endY = Math.max(childY, startY + NODE_H[kind] + 22);
      const midY = startY + Math.min(MAX_DROP, Math.max(0, (endY - startY - NODE_H[kind] - 22) / 2));
      addNode(
        { key: pKey, kind, id: p.id, label: p.name, color: p.color, w: NODE_W[kind], h: NODE_H[kind], parentKey, project: p },
        X_PROJECT + X_STEP * depth,
        midY,
      );
      return endY + 8;
    };

    const inGoal = goalFilter === 'all' ? null : projectsInGoals(new Set([goalFilter]), goals, projects);
    for (const g of visibleGoals) {
      const gKey = `g:${g.id}`;
      const startY = colY;
      let curY = startY;
      const linked = g.projectIds
        .map((pid) => projectById.get(pid))
        .filter((p): p is Project => !!p)
        // A sub-project hangs under its parent when the parent is on the canvas; otherwise under this goal.
        .filter((p) => !p.parentProjectId || !projectById.has(p.parentProjectId) || (goalFilter !== 'all' && !inGoal!.has(p.parentProjectId)));
      for (const p of linked) {
        curY = placeProjectBranch(p, gKey, 0, curY);
      }
      const directTasks = tasksByGoal.get(g.id) ?? [];
      for (const t of directTasks) {
        if (placedTasks.has(t.id)) continue;
        placedTasks.add(t.id);
        addNode(
          { key: `t:${t.id}`, kind: 'task', id: t.id, label: t.title, color: resolveTaskColor(t, projectById, goalById), w: NODE_W.task, h: NODE_H.task, parentKey: gKey, task: t },
          X_PROJECT,
          curY,
        );
        curY += NODE_H.task + 16;
      }
      const endY = Math.max(curY, startY + NODE_H.goal + 24);
      const midY = startY + Math.min(MAX_DROP, Math.max(0, (endY - startY - NODE_H.goal - 24) / 2));
      addNode(
        { key: gKey, kind: 'goal', id: g.id, label: g.title, color: g.color, w: NODE_W.goal, h: NODE_H.goal, goal: g },
        X_GOAL,
        midY,
      );
      colY = endY + 28;
    }

    // Standalone / unlinked top-level projects when viewing All goals
    if (goalFilter === 'all') {
      const isTop = (p: Project) => !p.parentProjectId || !projectById.has(p.parentProjectId);
      // Top-level ones first. Whatever is still left sits in a parent loop (damaged data): show it rather than lose it.
      for (const p of [...projects.filter(isTop), ...projects]) {
        if (!placedProjects.has(p.id)) colY = placeProjectBranch(p, undefined, 0, colY);
      }
      const unlinkedTasks = openTasks.filter((t) => !placedTasks.has(t.id));
      for (const t of unlinkedTasks) {
        placedTasks.add(t.id);
        addNode(
          { key: `t:${t.id}`, kind: 'task', id: t.id, label: t.title, color: t.color || '#64748b', w: NODE_W.task, h: NODE_H.task, task: t },
          X_PROJECT,
          colY,
        );
        colY += NODE_H.task + 16;
      }
    }

    return { nodes: outNodes, edges: outEdges };
  }, [visibleGoals, goals, projects, tasks, projectById, goalById, positions, goalFilter, showDone]);

  const nodeByKey = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const inView = (n: CanvasNode) =>
    n.key === dragging?.key ||
    ((n.x + n.w) * zoom + pan.x > -DRAW_MARGIN && n.x * zoom + pan.x < view.w + DRAW_MARGIN && (n.y + n.h) * zoom + pan.y > -DRAW_MARGIN && n.y * zoom + pan.y < view.h + DRAW_MARGIN);

  useEffect(() => {
    const n = reveal ? nodeByKey.get(reveal) : undefined;
    if (!n) return;
    setReveal(null);
    const left = n.x * zoom + pan.x;
    const top = n.y * zoom + pan.y;
    const seen = left >= 0 && top >= 0 && left + n.w * zoom <= view.w && top + n.h * zoom <= view.h;
    if (!seen) setPan({ x: view.w / 2 - (n.x + n.w / 2) * zoom, y: view.h / 2 - (n.y + n.h / 2) * zoom });
    // Only when a new card gets its place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal, nodeByKey]);

  // The selected item can go away without the inspector knowing (Undo, another tab): close the empty panel.
  const stillThere = !selected || (selected.kind === 'goal' ? goalById.has(selected.id) : selected.kind === 'task' ? tasks.some((t) => t.id === selected.id) : projectById.has(selected.id));
  const open = selected && stillThere ? selected : null;

  const createGoalOnCanvas = async (pos?: { x: number; y: number }) => {
    const g = newGoal({ title: 'New Goal', category: 'Work', color: categoryColor('Work') });
    await saveGoal(g);
    if (pos) setPositions((prev) => ({ ...prev, [`g:${g.id}`]: pos }));
    setSelected({ kind: 'goal', id: g.id });
    setReveal(`g:${g.id}`);
    setQuickMenu(null);
    toast('Goal added to planner', { tone: 'success' });
  };

  const createProjectOnCanvas = async (opts?: { goalId?: ID; parentProjectId?: ID; pos?: { x: number; y: number } }) => {
    const parentProj = opts?.parentProjectId ? projectById.get(opts.parentProjectId) : undefined;
    const parentGoal = opts?.goalId ? goals.find((g) => g.id === opts.goalId) : undefined;
    const p = newProject({
      name: parentProj ? 'New Sub-project' : 'New Project',
      category: parentProj?.category ?? parentGoal?.category ?? 'Work',
      color: parentProj?.color ?? parentGoal?.color ?? categoryColor('Work'),
      parentProjectId: opts?.parentProjectId ?? null,
    });
    await groupHistory(`create project “${p.name}”`, async () => {
      await saveProject(p);
      if (parentGoal) await updateGoal(parentGoal.id, { projectIds: [...new Set([...parentGoal.projectIds, p.id])] });
    });
    if (opts?.pos) setPositions((prev) => ({ ...prev, [`p:${p.id}`]: opts.pos! }));
    setSelected({ kind: parentProj ? 'subproject' : 'project', id: p.id });
    setReveal(`p:${p.id}`);
    setQuickMenu(null);
    toast(parentProj ? 'Sub-project added' : 'Project added', { tone: 'success' });
  };

  const createTaskOnCanvas = async (opts?: { projectId?: ID; goalId?: ID; pos?: { x: number; y: number } }) => {
    const t = newTask({
      title: 'New Task',
      projectId: opts?.projectId ?? null,
      goalId: opts?.projectId ? null : opts?.goalId ?? null,
    });
    await saveTask(t);
    if (opts?.pos) setPositions((prev) => ({ ...prev, [`t:${t.id}`]: opts.pos! }));
    setSelected({ kind: 'task', id: t.id });
    setReveal(`t:${t.id}`);
    setQuickMenu(null);
    toast('Task added', { tone: 'success' });
  };

  const findDropTarget = useCallback(
    (dragKind: NodeKind, dragId: ID, cx: number, cy: number): { key: string; kind: NodeKind; id: ID; hint: string } | null => {
      for (const n of nodes) {
        if (n.id === dragId && n.kind === dragKind) continue;
        if (cx >= n.x - 10 && cx <= n.x + n.w + 10 && cy >= n.y - 10 && cy <= n.y + n.h + 10) {
          if ((dragKind === 'project' || dragKind === 'subproject') && n.kind === 'goal') {
            return { key: n.key, kind: n.kind, id: n.id, hint: 'Drop to link to Goal' };
          }
          if ((dragKind === 'project' || dragKind === 'subproject') && (n.kind === 'project' || n.kind === 'subproject')) {
            if (!isDescendantProject(n.id, dragId, projectById)) {
              return { key: n.key, kind: n.kind, id: n.id, hint: 'Drop to make Sub-project' };
            }
          }
          if (dragKind === 'goal' && n.kind === 'goal') {
            return { key: n.key, kind: n.kind, id: n.id, hint: 'Drop to merge Goals' };
          }
          if (dragKind === 'task' && (n.kind === 'project' || n.kind === 'subproject')) {
            return { key: n.key, kind: n.kind, id: n.id, hint: 'Drop to move Task here' };
          }
          if (dragKind === 'task' && n.kind === 'goal') {
            return { key: n.key, kind: n.kind, id: n.id, hint: 'Drop to attach Task to Goal' };
          }
        }
      }
      return null;
    },
    [nodes, projectById],
  );

  const commitReparent = async (dragKind: NodeKind, dragId: ID, target: { kind: NodeKind; id: ID }) => {
    if (dragKind === 'goal') return openMerge('goal', dragId, target.id);
    if (dragKind === 'task') {
      if (target.kind === 'project' || target.kind === 'subproject') {
        await updateTask(dragId, { projectId: target.id, goalId: null });
        toast('Task moved to project', { tone: 'success' });
      } else if (target.kind === 'goal') {
        await updateTask(dragId, { projectId: null, goalId: target.id });
        toast('Task attached to goal', { tone: 'success' });
      }
      return;
    }
    if (dragKind === 'project' || dragKind === 'subproject') {
      const proj = projectById.get(dragId);
      if (!proj) return;
      if (target.kind === 'goal') {
        await groupHistory(`link “${proj.name}”`, async () => {
          for (const g of goals) {
            if (g.id === target.id && !g.projectIds.includes(dragId)) {
              await saveGoal({ ...g, projectIds: [...g.projectIds, dragId] });
            } else if (g.id !== target.id && g.projectIds.includes(dragId)) {
              await saveGoal({ ...g, projectIds: g.projectIds.filter((x) => x !== dragId) });
            }
          }
          if (proj.parentProjectId) await updateProject(dragId, { parentProjectId: null });
        });
        toast('Project linked to goal', { tone: 'success' });
      } else if (target.kind === 'project' || target.kind === 'subproject') {
        if (isDescendantProject(target.id, dragId, projectById)) return;
        await updateProject(dragId, { parentProjectId: target.id });
        toast('Nested as sub-project', { tone: 'success' });
      }
    }
  };

  const onCanvasPointerMove = (e: React.PointerEvent) => {
    if (panning) {
      setPan({ x: panning.ox + (e.clientX - panning.startX), y: panning.oy + (e.clientY - panning.startY) });
      return;
    }
    if (dragging) {
      const dx = (e.clientX - dragging.startClientX) / zoom;
      const dy = (e.clientY - dragging.startClientY) / zoom;
      const moved = dragging.moved || Math.hypot(dx, dy) > 5;
      // From here on the canvas hears the pointer even outside its edges, so a card can't get stuck to it.
      if (moved && !dragging.moved) canvasRef.current?.setPointerCapture(e.pointerId);
      setDragging({ ...dragging, dx, dy, moved });
      if (moved) {
        const cx = dragging.origX + dx + NODE_W[dragging.kind] / 2;
        const cy = dragging.origY + dy + NODE_H[dragging.kind] / 2;
        setDropTarget(findDropTarget(dragging.kind, dragging.id, cx, cy));
      }
    }
  };

  const onCanvasPointerUp = () => {
    if (panning) {
      setPanning(null);
      return;
    }
    if (dragging) {
      const d = dragging;
      const target = dropTarget;
      setDragging(null);
      setDropTarget(null);
      if (!d.moved) {
        setSelected({ kind: d.kind, id: d.id });
        if (d.kind === 'goal') setActiveSelection(null);
        else if (d.kind === 'task') setActiveSelection({ kind: 'tasks', ids: [d.id] });
        else if (d.kind === 'project' || d.kind === 'subproject') setActiveSelection({ kind: 'project', id: d.id });
        return;
      }
      if (target) {
        void commitReparent(d.kind, d.id, target);
        // Clear custom position so the reparented node snaps cleanly under its new parent
        setPositions((prev) => {
          const next = { ...prev };
          delete next[d.key];
          return next;
        });
      } else {
        setPositions((prev) => ({
          ...prev,
          [d.key]: { x: Math.round(d.origX + d.dx), y: Math.round(d.origY + d.dy) },
        }));
      }
    }
  };

  const fitView = () => {
    setZoom(1);
    setPan({ x: 32, y: 24 });
  };

  const autoArrange = () => {
    setPositions({});
    fitView();
    toast('Planner layout auto-arranged', { tone: 'success' });
  };

  return (
    <div className="space-y-3">
      {!immersive && (
        <PageHeader
          icon={<Workflow />}
          title="Planner Canvas"
          guide="Design goals, projects, sub-projects and tasks on an open whitespace canvas — drag to arrange or reparent, click any card to edit characteristics"
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => void createGoalOnCanvas()}>
                <Target className="size-3.5" /> + Goal
              </Button>
              <Button size="sm" variant="outline" onClick={() => void createProjectOnCanvas()}>
                <Folder className="size-3.5" /> + Project
              </Button>
              <Button size="sm" onClick={() => void createTaskOnCanvas()}>
                <Plus className="size-3.5" /> + Task
              </Button>
            </div>
          }
        />
      )}

      {/* Compact Canvas Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs shadow-[var(--shadow-soft)]">
        {immersive && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Workflow className="size-4 text-primary" /> Planner
            </span>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => void createGoalOnCanvas()}>
              + Goal
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => void createProjectOnCanvas()}>
              + Project
            </Button>
            <Button size="sm" className="h-7 px-2 text-xs" onClick={() => void createTaskOnCanvas()}>
              + Task
            </Button>
            <span className="h-4 w-px bg-border" />
          </>
        )}
        <NativeSelect
          aria-label="Filter by goal"
          className="h-7 w-44 text-xs"
          value={goalFilter}
          onChange={(id) => {
            setGoalFilter(id);
            fitView();
            if (id !== 'all') setReveal(`g:${id}`);
          }}
          options={[{ value: 'all', label: 'All goals & projects' }, ...goals.map((g) => ({ value: g.id, label: g.title }))]}
        />
        <label className="inline-flex items-center gap-1.5 text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-primary" />
          Show done tasks
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={autoArrange} title="Reset card positions into a clean hierarchy">
            <Sparkles className="size-3.5" /> Auto-arrange
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.15).toFixed(2)))} aria-label="Zoom out">
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="w-10 text-center tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} aria-label="Zoom in">
            <ZoomIn className="size-3.5" />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={fitView} aria-label="Reset view" title="Reset view">
            <RotateCcw className="size-3.5" />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={toggleFullscreenMode} aria-label={immersive ? 'Exit full screen' : 'Full screen'} title="Full screen (Alt+F)" data-keys="alt F">
            {immersive ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
        </div>
      </div>

      {/* Main Whitespace Canvas + Characteristics Inspector */}
      <div className={cn('grid gap-3', open ? 'grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px]' : 'grid-cols-[minmax(0,1fr)]')}>
        <div
          ref={fillCanvas}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if ((e.target as HTMLElement).closest('[data-planner-node="true"]')) return;
            setQuickMenu(null);
            canvasRef.current?.setPointerCapture(e.pointerId);
            setPanning({ startX: e.clientX, startY: e.clientY, ox: pan.x, oy: pan.y });
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('[data-planner-node="true"]')) return;
            const rect = canvasRef.current?.getBoundingClientRect();
            if (!rect) return;
            const x = Math.round((e.clientX - rect.left - pan.x) / zoom);
            const y = Math.round((e.clientY - rect.top - pan.y) / zoom);
            setQuickMenu({ x, y });
          }}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={() => {
            setPanning(null);
            setDragging(null);
            setDropTarget(null);
          }}
          className={cn(
            'relative touch-none overflow-hidden rounded-2xl border bg-background select-none',
            'h-[var(--fill)]', immersive ? 'min-h-[320px]' : 'min-h-[420px]',
            panning ? 'cursor-grabbing' : 'cursor-grab',
          )}
          style={{
            backgroundImage: 'radial-gradient(color-mix(in srgb, var(--foreground) 12%, transparent) 1px, transparent 1px)',
            backgroundSize: `${Math.round(22 * zoom)}px ${Math.round(22 * zoom)}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        >
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
              <LayoutGrid className="size-8 opacity-40" />
              <p className="text-sm font-medium text-foreground">Your whitespace planning canvas is ready</p>
              <p className="text-xs">Click <strong>+ Goal</strong> above or double-click anywhere on the canvas to start designing.</p>
            </div>
          )}

          {/* Transformed world layer */}
          <div
            className="absolute inset-0 origin-top-left"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {/* Hierarchy Bézier Connectors */}
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1}>
              {edges.map((edge) => {
                const a = nodeByKey.get(edge.from);
                const b = nodeByKey.get(edge.to);
                if (!a || !b || (!inView(a) && !inView(b))) return null;
                const ax = a.x + (dragging?.key === a.key ? dragging.dx : 0) + a.w;
                const ay = a.y + (dragging?.key === a.key ? dragging.dy : 0) + a.h / 2;
                const bx = b.x + (dragging?.key === b.key ? dragging.dx : 0);
                const by = b.y + (dragging?.key === b.key ? dragging.dy : 0) + b.h / 2;
                const c = Math.max(40, Math.abs(bx - ax) * 0.48);
                return (
                  <path
                    key={`${edge.from}->${edge.to}`}
                    d={`M ${ax} ${ay} C ${ax + c} ${ay}, ${bx - c} ${by}, ${bx} ${by}`}
                    fill="none"
                    stroke={edge.color}
                    strokeOpacity={0.45}
                    strokeWidth={2}
                  />
                );
              })}
            </svg>

            {/* Interactive Nodes */}
            {nodes.filter(inView).map((n) => {
              const isDrag = dragging?.key === n.key;
              const x = n.x + (isDrag ? dragging.dx : 0);
              const y = n.y + (isDrag ? dragging.dy : 0);
              const isSel = selected?.id === n.id && selected?.kind === n.kind;
              const isTarget = dropTarget?.key === n.key;
              const pct = n.goal
                ? goalPct.get(n.goal.id) ?? 0
                : n.project
                  ? (progress.get(n.project.id) ?? 0)
                  : n.task
                    ? (n.task.status === 'done' ? 100 : n.task.progress)
                    : null;

              return (
                <div
                  key={n.key}
                  data-planner-node="true"
                  role="group"
                  tabIndex={0}
                  aria-label={`${n.kind === 'subproject' ? 'Sub-project' : n.kind[0].toUpperCase() + n.kind.slice(1)} ${n.label}`}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                    e.preventDefault();
                    setSelected({ kind: n.kind, id: n.id });
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    if ((e.target as HTMLElement).closest('button')) return;
                    e.stopPropagation();
                    setDragging({
                      key: n.key,
                      kind: n.kind,
                      id: n.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: n.x,
                      origY: n.y,
                      dx: 0,
                      dy: 0,
                      moved: false,
                    });
                  }}
                  style={{ left: x, top: y, width: n.w, minHeight: n.h }}
                  className={cn(
                    'group absolute rounded-xl border bg-card p-2.5 shadow-[var(--shadow-soft)] transition-shadow',
                    isDrag ? 'z-30 cursor-grabbing shadow-xl ring-2 ring-primary/50 opacity-95' : 'z-10 cursor-grab hover:shadow-md',
                    isSel && 'ring-2 ring-primary border-primary/50',
                    isTarget && 'ring-2 ring-dashed ring-emerald-500 bg-emerald-500/5',
                  )}
                >
                  <div className="absolute inset-x-0 top-0 h-1 rounded-t-xl" style={{ background: n.color }} />
                  {isTarget && (
                    <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600 px-2 py-0.5 text-[0.65rem] font-medium text-white shadow">
                      {dropTarget.hint}
                    </span>
                  )}

                  <div className="flex items-start gap-1.5">
                    {n.kind === 'goal' && <Target className="mt-0.5 size-3.5 shrink-0" style={{ color: n.color }} />}
                    {n.kind === 'project' && <Folder className="mt-0.5 size-3.5 shrink-0" style={{ color: n.color }} />}
                    {n.kind === 'subproject' && <FolderTree className="mt-0.5 size-3.5 shrink-0" style={{ color: n.color }} />}
                    {n.kind === 'task' && n.task && (
                      <button
                        type="button"
                        onClick={() => void updateTask(n.task!.id, { status: n.task!.status === 'done' ? 'todo' : 'done' })}
                        className={cn(
                          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border cursor-pointer',
                          n.task.status === 'done' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-muted-foreground/40 hover:border-primary',
                        )}
                        aria-label="Toggle task done"
                      >
                        {n.task.status === 'done' && <Check className="size-2.5" />}
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[0.62rem] font-semibold uppercase tracking-wider text-muted-foreground">
                        {n.kind === 'subproject' ? 'Sub-project' : n.kind}
                      </div>
                      <div className={cn('line-clamp-2 text-[0.8rem] font-semibold leading-snug', n.task?.status === 'done' && 'line-through text-muted-foreground')}>
                        {n.label}
                      </div>
                    </div>
                  </div>

                  {/* Meta & inline child-creation buttons */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[0.68rem] text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      {n.task && <PriorityBadge priority={n.task.priority} compact />}
                      {n.task?.dueDate && <span>{shortDate(n.task.dueDate)}</span>}
                      {pct !== null && <span className="tabular-nums">{pct}%</span>}
                    </div>
                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                      {n.kind === 'goal' && (
                        <button
                          type="button"
                          onClick={() => void createProjectOnCanvas({ goalId: n.id })}
                          className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-foreground hover:bg-primary/15 hover:text-primary cursor-pointer"
                        >
                          + Project
                        </button>
                      )}
                      {n.kind === 'goal' && (
                        <button
                          type="button"
                          onClick={() => void createTaskOnCanvas({ goalId: n.id })}
                          className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-foreground hover:bg-primary/15 hover:text-primary cursor-pointer"
                        >
                          + Task
                        </button>
                      )}
                      {(n.kind === 'project' || n.kind === 'subproject') && (
                        <>
                          <button
                            type="button"
                            onClick={() => void createProjectOnCanvas({ parentProjectId: n.id })}
                            className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-foreground hover:bg-primary/15 hover:text-primary cursor-pointer"
                          >
                            + Sub
                          </button>
                          <button
                            type="button"
                            onClick={() => void createTaskOnCanvas({ projectId: n.id })}
                            className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-foreground hover:bg-primary/15 hover:text-primary cursor-pointer"
                          >
                            + Task
                          </button>
                        </>
                      )}
                      <DeleteButton
                        label={`Delete ${n.label}`}
                        className="-my-1 size-6"
                        onClick={() => {
                          const after = () => setSelected((s) => (s?.id === n.id ? null : s));
                          if (n.kind === 'goal') void askDeleteGoal(n.id, { after });
                          else if (n.kind === 'task') void askDeleteTasks([n.id], { after });
                          else void askDeleteProject(n.id, { after });
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Double-click quick creator */}
            {quickMenu && (
              <div
                data-planner-node="true"
                style={{ left: quickMenu.x, top: quickMenu.y }}
                className="absolute z-40 flex items-center gap-1 rounded-xl border bg-popover p-1.5 shadow-xl"
              >
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void createGoalOnCanvas(quickMenu)}>
                  <Target className="size-3" /> Goal
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void createProjectOnCanvas({ pos: quickMenu })}>
                  <Folder className="size-3" /> Project
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void createTaskOnCanvas({ pos: quickMenu })}>
                  <ListTodo className="size-3" /> Task
                </Button>
                <button type="button" onClick={() => setQuickMenu(null)} className="rounded p-1 text-muted-foreground hover:bg-accent cursor-pointer" aria-label="Close">
                  <X className="size-3" />
                </button>
              </div>
            )}
          </div>

          <div data-guide className="pointer-events-none absolute bottom-2.5 left-3 rounded-lg bg-card/85 px-2.5 py-1 text-[0.68rem] text-muted-foreground backdrop-blur">
            Drag empty space or scroll to move around · Drop onto another card to nest/reparent · Double-click empty space to add
          </div>
        </div>

        {/* Right-Hand Live Characteristics Inspector */}
        {open && (
          <PlannerInspector
            // A fresh panel for each card, so what was typed for one is never saved to another.
            key={`${open.kind}:${open.id}`}
            selected={open}
            goals={goals}
            projects={projects}
            tasks={tasks}
            teamOn={teamOn}
            people={team.people}
            onClose={() => setSelected(null)}
            onAddProject={(goalId) => void createProjectOnCanvas({ goalId })}
            onAddSubproject={(parentProjectId) => void createProjectOnCanvas({ parentProjectId })}
            onAddTask={(home) => void createTaskOnCanvas(home)}
          />
        )}
      </div>
    </div>
  );
}

function PlannerInspector({
  selected,
  goals,
  projects,
  tasks,
  teamOn,
  people,
  onClose,
  onAddProject,
  onAddSubproject,
  onAddTask,
}: {
  selected: SelectedNode;
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  teamOn: boolean;
  people: { id: ID; name: string }[];
  onClose: () => void;
  onAddProject: (goalId: ID) => void;
  onAddSubproject: (parentProjectId: ID) => void;
  onAddTask: (home: { projectId?: ID; goalId?: ID }) => void;
}) {
  const { projectById } = useWorkspace();
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const goal = selected.kind === 'goal' ? goals.find((g) => g.id === selected.id) : undefined;
  const project = selected.kind === 'project' || selected.kind === 'subproject' ? projects.find((p) => p.id === selected.id) : undefined;
  const task = selected.kind === 'task' ? tasks.find((t) => t.id === selected.id) : undefined;

  if (!goal && !project && !task) {
    return null;
  }

  return (
    <div ref={fillHeight} className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-soft)] lg:max-h-[max(420px,var(--fill))]">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {selected.kind === 'subproject' ? 'Sub-project' : selected.kind} characteristics
        </span>
        <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-accent cursor-pointer" aria-label="Close inspector">
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        {goal && (
          <>
            <Field label="Goal title">
              <DraftTextarea required value={goal.title} onCommit={(title) => void updateGoal(goal.id, { title })} minRows={1} maxHeight={140} />
            </Field>
            <Field label="Why it matters">
              <DraftTextarea value={goal.description} onCommit={(description) => void updateGoal(goal.id, { description })} minRows={2} maxHeight={200} placeholder="Description…" />
            </Field>
            <Field label="Category">
              <NativeSelect value={goal.category} onChange={(c) => void updateGoal(goal.id, { category: c as ProjectCategory })} options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))} />
            </Field>
            <Field label={goal.ongoing ? 'Target date (ongoing: none)' : 'Target date'}>
              <DraftInput type="date" value={goal.targetDate ?? ''} onCommit={(v) => void updateGoal(goal.id, v ? { targetDate: v, ongoing: false } : { targetDate: null })} />
            </Field>
            <Field label="Colour">
              <div className="flex flex-wrap gap-1.5">
                {PROJECT_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => void updateGoal(goal.id, { color: c })} className={cn('size-5 rounded-md cursor-pointer', goal.color === c && 'ring-2 ring-foreground/60 ring-offset-1')} style={{ background: c }} />
                ))}
              </div>
            </Field>
            <div className="flex flex-wrap gap-1.5 pt-2">
              <Button size="sm" variant="outline" onClick={() => onAddProject(goal.id)}>
                <Plus className="size-3.5" /> Add project
              </Button>
              <Button size="sm" variant="outline" onClick={() => onAddTask({ goalId: goal.id })}>
                <Plus className="size-3.5" /> Add task
              </Button>
              <Button size="sm" variant="ghost" onClick={() => openGoal(goal.id)}>
                <ExternalLink className="size-3.5" /> Full editor
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-destructive hover:bg-destructive/10"
                aria-label="Delete goal"
                title="Delete goal"
                onClick={() => void askDeleteGoal(goal.id, { after: onClose })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </>
        )}

        {project && (
          <>
            <Field label={project.parentProjectId ? 'Sub-project name' : 'Project name'}>
              <DraftTextarea required value={project.name} onCommit={(name) => void updateProject(project.id, { name })} minRows={1} maxHeight={140} />
            </Field>
            <Field label="Description">
              <DraftTextarea value={project.description} onCommit={(description) => void updateProject(project.id, { description })} minRows={2} maxHeight={200} placeholder="Description…" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Status">
                <NativeSelect value={project.status} onChange={(s) => void updateProject(project.id, { status: s as ProjectStatus })} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label }))} />
              </Field>
              <Field label="Priority">
                <NativeSelect value={project.priority} onChange={(p) => void updateProject(project.id, { priority: p as Priority })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
              </Field>
            </div>
            <Field label="Parent project (nest as sub-project)">
              <NativeSelect
                value={project.parentProjectId ?? ''}
                onChange={(v) => void updateProject(project.id, { parentProjectId: v || null })}
                options={[{ value: '', label: 'None (top-level project)' }, ...projects.filter((p) => !isDescendantProject(p.id, project.id, projectById)).map((p) => ({ value: p.id, label: p.name }))]}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start">
                <DraftInput type="date" value={project.startDate ?? ''} onCommit={(v) => void updateProject(project.id, { startDate: v || null })} />
              </Field>
              <Field label="End">
                <DraftInput type="date" value={project.endDate ?? ''} onCommit={(v) => void updateProject(project.id, { endDate: v || null })} />
              </Field>
            </div>
            <Field label="Colour">
              <div className="flex flex-wrap gap-1.5">
                {PROJECT_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => void updateProject(project.id, { color: c })} className={cn('size-5 rounded-md cursor-pointer', project.color === c && 'ring-2 ring-foreground/60 ring-offset-1')} style={{ background: c }} />
                ))}
              </div>
            </Field>
            <div className="flex flex-wrap gap-1.5 pt-2">
              <Button size="sm" variant="outline" onClick={() => onAddSubproject(project.id)}>
                + Sub-project
              </Button>
              <Button size="sm" variant="outline" onClick={() => onAddTask({ projectId: project.id })}>
                + Task
              </Button>
              <Button size="sm" variant="ghost" onClick={() => navigate('projects', project.id)}>
                <ExternalLink className="size-3.5" /> Open
              </Button>
              <Button size="sm" variant="ghost" onClick={() => openProject(project.id)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-destructive hover:bg-destructive/10"
                aria-label="Delete project"
                title="Delete project"
                onClick={() => void askDeleteProject(project.id, { after: onClose })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </>
        )}

        {task && (
          <>
            <Field label="Task title">
              <DraftTextarea required value={task.title} onCommit={(title) => void updateTask(task.id, { title })} minRows={1} maxHeight={160} />
            </Field>
            <Field label="Description">
              <DraftTextarea value={task.description} onCommit={(description) => void updateTask(task.id, { description })} minRows={2} maxHeight={240} placeholder="Add description…" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Status">
                <NativeSelect value={task.status} onChange={(s) => void updateTask(task.id, { status: s as TaskStatus })} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} />
              </Field>
              <Field label="Priority">
                <NativeSelect value={task.priority} onChange={(p) => void updateTask(task.id, { priority: p as Priority, priorityOverride: true })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
              </Field>
            </div>
            <Field label="Project or goal">
              <NativeSelect
                value={task.projectId ?? (task.goalId ? `goal:${task.goalId}` : '')}
                onChange={(v) => void updateTask(task.id, v.startsWith('goal:') ? { projectId: null, goalId: v.slice(5) } : { projectId: v || null, goalId: null })}
                options={[
                  { value: '', label: 'None' },
                  ...projects.map((p) => ({ value: p.id, label: p.parentProjectId ? `↳ ${p.name}` : p.name })),
                  ...goals.map((g) => ({ value: `goal:${g.id}`, label: `Goal · ${g.title}` })),
                ]}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Due date">
                <DraftInput type="date" value={task.dueDate ?? ''} onCommit={(v) => void updateTask(task.id, { dueDate: v || null })} />
              </Field>
              <Field label="Estimate (hrs)">
                <DraftInput type="number" min={0} step={0.5} value={String(task.estimatedHours)} onCommit={(v) => void updateTask(task.id, { estimatedHours: Math.max(0, Number(v) || 0) })} />
              </Field>
            </div>
            {teamOn && people.length > 0 && (
              <Field label="Assignee">
                <NativeSelect
                  value={task.assigneeId ?? ''}
                  onChange={(v) => void updateTask(task.id, { assigneeId: v || null })}
                  options={[{ value: '', label: 'Me' }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
                />
              </Field>
            )}
            <Field label="Progress">
              <ProgressControl
                progress={task.progress}
                current={task.progressCurrent}
                target={task.progressTarget}
                onChange={(p) => void updateTask(task.id, p)}
              />
            </Field>
            <Field label={`Subtasks (${(task.subtasks ?? []).filter((s) => s.done).length}/${(task.subtasks ?? []).length})`}>
              <div className="space-y-1">
                {(task.subtasks ?? []).map((st) => (
                  <label key={st.id} className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={st.done}
                      onChange={() => {
                        const next = (task.subtasks ?? []).map((x) => (x.id === st.id ? { ...x, done: !x.done } : x));
                        const done = next.filter((x) => x.done).length;
                        void updateTask(task.id, { subtasks: next, progress: Math.round((done / next.length) * 100), progressCurrent: done, progressTarget: next.length });
                      }}
                      className="accent-primary"
                    />
                    <span className={cn('flex-1 truncate', st.done && 'line-through text-muted-foreground')}>{st.title}</span>
                  </label>
                ))}
                <div className="flex gap-1">
                  <Input
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && subtaskDraft.trim()) {
                        e.preventDefault();
                        const next = [...(task.subtasks ?? []), { id: uid(), title: subtaskDraft.trim(), done: false }];
                        const done = next.filter((x) => x.done).length;
                        void updateTask(task.id, { subtasks: next, progress: Math.round((done / next.length) * 100), progressCurrent: done, progressTarget: next.length });
                        setSubtaskDraft('');
                      }
                    }}
                    placeholder="Add subtask…"
                    className="h-7 text-xs"
                  />
                </div>
              </div>
            </Field>
            <div className="flex items-center gap-1.5 pt-2">
              <Button size="sm" variant="outline" onClick={() => openTask(task.id)}>
                <ExternalLink className="size-3.5" /> Full task dialog
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-destructive hover:bg-destructive/10"
                aria-label="Delete task"
                title="Delete task"
                onClick={() => void askDeleteTasks([task.id], { after: onClose })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
