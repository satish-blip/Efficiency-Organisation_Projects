import { plainLine } from '@/lib/plainText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  GitFork,
  GripHorizontal,
  Link2,
  Maximize2,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Search,
  Target,
  UnfoldHorizontal,
  User,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { navigate } from '@/hooks/useRoute';
import { openTask } from '@/store/ui';
import { buildNoteEntities, type NoteEntityKind } from '@/lib/noteLinks';
import {
  computeMindMapLayout,
  type MindMapEdge,
  type MindMapIsland,
  type MindMapLayoutMode,
  type MindMapNode,
} from '@/lib/mindMapLayout';
import { useFillHeight } from '@/lib/fillHeight';
import { cn } from '@/lib/utils';
import type { Priority } from '@/types/models';

function PriorityGlyph({ priority, color }: { priority: Priority; color: string }) {
  if (priority === 'critical') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0">
        <polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill={color} />
      </svg>
    );
  }
  if (priority === 'high') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0">
        <polygon points="5,1 9.5,8.5 0.5,8.5" fill={color} />
      </svg>
    );
  }
  if (priority === 'low') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0">
        <rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill={color} />
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="shrink-0">
      <circle cx="5" cy="5" r="3.8" fill={color} />
    </svg>
  );
}

/**
 * XMind + Miro inspired Goal-Island Mind Map:
 * - Each Goal is its own color-tinted Island with direct sub-projects, tasks, and notes
 *   clustered right beside it via organic tapered Bézier branches.
 * - Cross-island `[[...]]` note links and shared projects arch cleanly between islands.
 * - Supports Balanced / Tree layouts, collapsible branches, draggable islands & nodes,
 *   auto-fit viewport, wheel pan/zoom, compact minimap, and fullscreen mode.
 */
export function MindMapView({ focusKey, onOpenNote }: { focusKey?: string | null; onOpenNote?: (id: string) => void }) {
  const { notes, goals, projects, tasks, progress } = useWorkspace();
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();

  const [search, setSearch] = useState('');
  const [layoutMode, setLayoutMode] = useState<MindMapLayoutMode>('balanced');
  const [pickedGoalId, setGoalFilterId] = useState<string>('');
  const goalFilterId = goals.some((g) => g.id === pickedGoalId) ? pickedGoalId : '';
  const [onlyConnected, setOnlyConnected] = useState(false);
  const [showHierarchy, setShowHierarchy] = useState(true);
  const [showKinds, setShowKinds] = useState<Record<NoteEntityKind, boolean>>({
    goal: true,
    project: true,
    task: true,
    note: true,
    person: true,
    team: true,
  });
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<string | null>(focusKey ?? null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [islandOffsets, setIslandOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });

  /** The map's box. Kept in state, since it only exists while there is something to show. */
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const fillMap = useFillHeight((el) => setViewportEl(el));
  const panRef = useRef<{ ox: number; oy: number; px: number; py: number } | null>(null);
  const dragNodeRef = useRef<{ key: string; ox: number; oy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const dragIslandRef = useRef<{ id: string; ox: number; oy: number; sx: number; sy: number } | null>(null);
  const didInitialFitRef = useRef(false);
  /** Goes up when everything is folded or unfolded, so the map is fitted to the screen again. */
  const [fitCount, setFitCount] = useState(0);

  const entities = useMemo(
    () => buildNoteEntities(goals, projects, tasks, notes, teamOn ? team.people : [], teamOn ? team.units : []),
    [goals, projects, tasks, notes, teamOn, team.people, team.units],
  );

  const { islands, nodes, edges, canvasW, canvasH } = useMemo(
    () =>
      computeMindMapLayout({
        goals,
        projects,
        tasks,
        notes,
        people: teamOn ? team.people : [],
        teamUnits: teamOn ? team.units : [],
        entities,
        progress,
        layout: layoutMode,
        showKinds,
        onlyConnected,
        showHierarchy,
        search,
        collapsed,
        goalFilterId: goalFilterId || null,
      }),
    [goals, projects, tasks, notes, teamOn, team.people, team.units, entities, progress, layoutMode, showKinds, onlyConnected, showHierarchy, search, collapsed, goalFilterId],
  );

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);

  const posOfNode = useCallback(
    (n: MindMapNode) => {
      const iOff = islandOffsets[n.islandId];
      const nOff = nodeOffsets[n.key];
      return {
        x: n.x + (iOff?.x ?? 0) + (nOff?.x ?? 0),
        y: n.y + (iOff?.y ?? 0) + (nOff?.y ?? 0),
      };
    },
    [islandOffsets, nodeOffsets],
  );

  const posOfIsland = useCallback(
    (isl: MindMapIsland) => {
      const off = islandOffsets[isl.id];
      return { x: isl.x + (off?.x ?? 0), y: isl.y + (off?.y ?? 0) };
    },
    [islandOffsets],
  );

  // Measure viewport container
  useEffect(() => {
    const el = viewportEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewportEl]);

  const fitToView = useCallback(
    (customIslands?: MindMapIsland[]) => {
      const list = customIslands ?? islands;
      if (list.length === 0) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const isl of list) {
        const p = posOfIsland(isl);
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x + isl.w);
        maxY = Math.max(maxY, p.y + isl.h);
      }
      const contentW = Math.max(200, maxX - minX);
      const contentH = Math.max(150, maxY - minY);
      const pad = 44;
      const vw = Math.max(320, viewportSize.w - pad * 2);
      const vh = Math.max(240, viewportSize.h - pad * 2);
      const nextZoom = Math.min(1.05, Math.max(0.35, Math.min(vw / contentW, vh / contentH)));
      const nextPanX = (viewportSize.w - contentW * nextZoom) / 2 - minX * nextZoom;
      const nextPanY = (viewportSize.h - contentH * nextZoom) / 2 - minY * nextZoom;
      setZoom(+nextZoom.toFixed(3));
      setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
    },
    [islands, posOfIsland, viewportSize.w, viewportSize.h],
  );

  // Auto-fit once viewport is measured, and whenever layout mode or goal filter changes
  useEffect(() => {
    if (islands.length === 0 || viewportSize.w < 100) return;
    if (!didInitialFitRef.current) {
      didInitialFitRef.current = true;
      fitToView();
    }
  }, [islands.length, viewportSize.w, fitToView]);

  useEffect(() => {
    if (didInitialFitRef.current && islands.length > 0) {
      fitToView();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutMode, goalFilterId, search, fitCount, viewportSize.w > 0 && Math.round(viewportSize.h / 200)]);

  // Smooth non-passive wheel pan & Ctrl/Cmd+wheel cursor-centered zoom
  useEffect(() => {
    const el = viewportEl;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        setZoom((prevZoom) => {
          const next = Math.min(1.8, Math.max(0.3, +(prevZoom * factor).toFixed(3)));
          const ratio = next / prevZoom;
          setPan((prevPan) => ({
            x: mx - (mx - prevPan.x) * ratio,
            y: my - (my - prevPan.y) * ratio,
          }));
          return next;
        });
      } else {
        setPan((prev) => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewportEl]);

  const activeFocusKey = hovered ?? selected;
  const connectedKeys = useMemo(() => {
    if (!activeFocusKey) return null;
    const s = new Set<string>([activeFocusKey]);
    for (const e of edges) {
      if (e.from === activeFocusKey || e.to === activeFocusKey) {
        s.add(e.from);
        s.add(e.to);
      }
    }
    return s;
  }, [activeFocusKey, edges]);

  const selectedNode = selected ? nodeMap.get(selected) ?? null : null;
  const selectedEdges = useMemo(
    () => (selected ? edges.filter((e) => e.from === selected || e.to === selected) : []),
    [selected, edges],
  );

  const toggleCollapse = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const hasAnyCollapsible = useMemo(() => nodes.some((n) => n.childCount > 0 || n.hiddenCount > 0), [nodes]);
  const allCollapsed = collapsed.size > 0;

  const toggleAllCollapsed = () => {
    setFitCount((n) => n + 1);
    if (allCollapsed) {
      setCollapsed(new Set());
    } else {
      const next = new Set<string>();
      for (const n of nodes) {
        if ((n.kind === 'goal' || n.kind === 'project') && n.childCount > 0) {
          next.add(n.key);
        }
      }
      setCollapsed(next);
    }
  };

  const openEntity = (n: MindMapNode) => {
    if (n.kind === 'goal') navigate('goals', n.id);
    else if (n.kind === 'project') navigate('projects', n.id);
    else if (n.kind === 'task') openTask(n.id);
    else if (n.kind === 'person') navigate('team', n.id);
    else if (n.kind === 'team') navigate('team');
    else if (n.kind === 'note') {
      onOpenNote?.(n.id);
      navigate('notes', n.id);
    }
  };

  const branchEdges = useMemo(() => edges.filter((e) => e.kind === 'branch'), [edges]);
  const overlayEdges = useMemo(() => edges.filter((e) => e.kind !== 'branch'), [edges]);

  /**
   * Only what is on the screen (and a little around it) is drawn. With 20,000 tasks, drawing
   * every card would take seconds, and nobody can see more than a screenful at once.
   */
  const onScreen = (x1: number, y1: number, x2: number, y2: number, margin: number) => {
    if (!viewportSize.w) return false;
    const left = -pan.x / zoom - margin;
    const top = -pan.y / zoom - margin;
    return x2 >= left && x1 <= left + viewportSize.w / zoom + margin * 2 && y2 >= top && y1 <= top + viewportSize.h / zoom + margin * 2;
  };
  const nodeOnScreen = (n: MindMapNode) => {
    // The card being dragged stays, or it would drop out of the pointer's hand.
    if (dragNodeRef.current?.key === n.key) return true;
    const p = posOfNode(n);
    return onScreen(p.x - n.w / 2, p.y - n.h / 2, p.x + n.w / 2, p.y + n.h / 2, 120);
  };
  const edgeOnScreen = (e: MindMapEdge) => {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) return false;
    const pa = posOfNode(a);
    const pb = posOfNode(b);
    return onScreen(Math.min(pa.x, pb.x), Math.min(pa.y, pb.y), Math.max(pa.x, pb.x), Math.max(pa.y, pb.y), 200);
  };

  const renderBranchPath = (e: MindMapEdge) => {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) return null;
    const pa = posOfNode(a);
    const pb = posOfNode(b);
    const goLeft = b.side === 'left' || pb.x < pa.x - 10;
    const x1 = goLeft ? pa.x - a.w / 2 : pa.x + a.w / 2;
    const y1 = pa.y;
    const x2 = goLeft ? pb.x + b.w / 2 : pb.x - b.w / 2;
    const y2 = pb.y;
    const mx = (x1 + x2) / 2;
    const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    const active = !connectedKeys || (connectedKeys.has(e.from) && connectedKeys.has(e.to));
    const sw = e.depth === 1 ? 2.6 : e.depth === 2 ? 1.9 : 1.5;
    const isNoteEdge = b.kind === 'note';
    return (
      <g key={e.id} opacity={active ? (e.depth === 1 ? 0.85 : 0.65) : 0.12}>
        <path
          d={d}
          fill="none"
          stroke={e.color}
          strokeWidth={active ? sw : sw * 0.8}
          strokeLinecap="round"
          strokeDasharray={isNoteEdge ? '5 4' : undefined}
        />
        <circle cx={x2} cy={y2} r={2.8} fill={e.color} />
      </g>
    );
  };

  const renderOverlayEdge = (e: MindMapEdge) => {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) return null;
    const pa = posOfNode(a);
    const pb = posOfNode(b);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 1;
    // Bow curve gently perpendicular to segment so it arches over islands
    const bend = Math.min(95, Math.max(32, dist * 0.18));
    const nx = -dy / dist;
    const ny = dx / dist;
    const cx = (pa.x + pb.x) / 2 + nx * bend;
    const cy = (pa.y + pb.y) / 2 + ny * bend;
    const d = `M ${pa.x} ${pa.y} Q ${cx} ${cy} ${pb.x} ${pb.y}`;
    // Point on quadratic Bézier at t=0.5
    const midX = 0.25 * pa.x + 0.5 * cx + 0.25 * pb.x;
    const midY = 0.25 * pa.y + 0.5 * cy + 0.25 * pb.y;
    const active = !connectedKeys || (connectedKeys.has(e.from) && connectedKeys.has(e.to)) || hoveredEdgeId === e.id;
    const strokeColor = e.kind === 'inline' ? '#6366f1' : e.color;

    return (
      <g
        key={e.id}
        opacity={active ? 0.92 : 0.14}
        className="pointer-events-auto cursor-pointer"
        onMouseEnter={() => setHoveredEdgeId(e.id)}
        onMouseLeave={() => setHoveredEdgeId(null)}
        onClick={(ev) => {
          ev.stopPropagation();
          setSelected(e.from);
        }}
      >
        <path
          d={d}
          fill="none"
          stroke={strokeColor}
          strokeWidth={hoveredEdgeId === e.id ? 2.8 : 2}
          strokeDasharray={e.kind === 'cross' ? '6 4' : undefined}
          markerEnd="url(#mm-arrow)"
        />
        {e.kind === 'inline' && (
          <g transform={`translate(${midX}, ${midY})`}>
            <rect
              x={-11}
              y={-9}
              width={22}
              height={18}
              rx={9}
              fill="var(--popover)"
              stroke={strokeColor}
              strokeWidth={1.4}
            />
            <text
              x={0}
              y={3.5}
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fill={strokeColor}
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              [[
            </text>
          </g>
        )}
      </g>
    );
  };

  // Minimap geometry
  const minimapW = 160;
  const minimapH = 104;
  const mmScale = Math.min((minimapW - 12) / Math.max(1, canvasW), (minimapH - 12) / Math.max(1, canvasH));
  const mmOffX = (minimapW - canvasW * mmScale) / 2;
  const mmOffY = (minimapH - canvasH * mmScale) / 2;
  const viewRectX = (-pan.x / zoom) * mmScale + mmOffX;
  const viewRectY = (-pan.y / zoom) * mmScale + mmOffY;
  const viewRectW = (viewportSize.w / zoom) * mmScale;
  const viewRectH = (viewportSize.h / zoom) * mmScale;

  const hoveredEdge = hoveredEdgeId ? overlayEdges.find((e) => e.id === hoveredEdgeId) : null;

  return (
    <FullscreenWrap title="Mind Map">
      {({ fullscreen, toggleButton }) => (
        <div className={cn('space-y-2.5', fullscreen && 'flex min-h-0 flex-1 flex-col')}>
          {/* Compact XMind/Miro Toolbar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find node…"
                className="h-7 w-40 pl-7 text-xs"
              />
            </div>

            <Segmented
              size="sm"
              value={layoutMode}
              onChange={setLayoutMode}
              options={[
                { value: 'balanced', label: 'Islands', icon: <Network className="size-3" /> },
                { value: 'tree', label: 'Tree', icon: <GitFork className="size-3" /> },
              ]}
            />

            {goals.length > 1 && (
              <select
                value={goalFilterId}
                onChange={(e) => setGoalFilterId(e.target.value)}
                aria-label="Filter by goal island"
                className="h-7 max-w-[165px] rounded-md border bg-background px-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="">All goal islands ({goals.length})</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap items-center gap-1">
              {((teamOn ? ['goal', 'project', 'task', 'note', 'person', 'team'] : ['goal', 'project', 'task', 'note']) as NoteEntityKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setShowKinds((prev) => ({ ...prev, [k]: !prev[k] }))}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs capitalize transition-colors cursor-pointer',
                    showKinds[k]
                      ? 'border-primary/40 bg-primary/10 font-medium text-primary'
                      : 'text-muted-foreground hover:bg-accent',
                  )}
                >
                  {k === 'goal' && <Target className="size-3" />}
                  {k === 'project' && <Folder className="size-3" />}
                  {k === 'task' && <CheckSquare className="size-3" />}
                  {k === 'note' && <FileText className="size-3" />}
                  {k === 'person' && <User className="size-3" />}
                  {k === 'team' && <Users className="size-3" />}
                  {k === 'person' ? 'People' : `${k}s`}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1.5 text-muted-foreground">
              <Switch checked={onlyConnected} onCheckedChange={setOnlyConnected} aria-label="Only connected nodes" />
              Connected
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              <Switch checked={showHierarchy} onCheckedChange={setShowHierarchy} aria-label="Show goal-project-task hierarchy" />
              Hierarchy
            </label>

            <div className="ml-auto flex items-center gap-1">
              {hasAnyCollapsible && (
                <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={toggleAllCollapsed}>
                  <UnfoldHorizontal className="size-3" />
                  {allCollapsed ? 'Expand all' : 'Collapse'}
                </Button>
              )}
              {!fullscreen && toggleButton}
            </div>
          </div>

          {nodes.length === 0 ? (
            <div className="rounded-xl border bg-card">
              <EmptyState
                icon={<Network />}
                title="No items match this view"
                description="Add a Goal, Project, Task, or Note — or turn off 'Connected' / clear your search to see all Goal islands."
              />
            </div>
          ) : (
            <div
              ref={fillMap}
              className={cn(
                'relative overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-soft)] select-none cursor-grab active:cursor-grabbing',
                fullscreen ? 'min-h-0 flex-1' : 'h-[var(--fill)] min-h-[420px]',
              )}
              style={{
                backgroundImage: 'radial-gradient(color-mix(in srgb, var(--foreground) 12%, transparent) 1px, transparent 1px)',
                backgroundSize: `${Math.max(14, Math.round(22 * zoom))}px ${Math.max(14, Math.round(22 * zoom))}px`,
                backgroundPosition: `${pan.x % 22}px ${pan.y % 22}px`,
              }}
              onPointerDown={(e) => {
                if (
                  (e.target as HTMLElement).closest('[data-map-node]') ||
                  (e.target as HTMLElement).closest('[data-map-island-handle]') ||
                  (e.target as HTMLElement).closest('[data-map-ui]')
                ) {
                  return;
                }
                setSelected(null);
                panRef.current = { ox: e.clientX, oy: e.clientY, px: pan.x, py: pan.y };
              }}
              onPointerMove={(e) => {
                if (dragNodeRef.current) {
                  const d = dragNodeRef.current;
                  const dx = (e.clientX - d.ox) / zoom;
                  const dy = (e.clientY - d.oy) / zoom;
                  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
                  setNodeOffsets((prev) => ({
                    ...prev,
                    [d.key]: { x: d.sx + dx, y: d.sy + dy },
                  }));
                  return;
                }
                if (dragIslandRef.current) {
                  const d = dragIslandRef.current;
                  setIslandOffsets((prev) => ({
                    ...prev,
                    [d.id]: {
                      x: d.sx + (e.clientX - d.ox) / zoom,
                      y: d.sy + (e.clientY - d.oy) / zoom,
                    },
                  }));
                  return;
                }
                if (panRef.current) {
                  setPan({
                    x: panRef.current.px + (e.clientX - panRef.current.ox),
                    y: panRef.current.py + (e.clientY - panRef.current.oy),
                  });
                }
              }}
              onPointerUp={() => {
                panRef.current = null;
                dragNodeRef.current = null;
                dragIslandRef.current = null;
              }}
              onPointerLeave={() => {
                panRef.current = null;
                dragNodeRef.current = null;
                dragIslandRef.current = null;
              }}
            >
              {/* Transformed World Layer */}
              <div
                className="relative origin-top-left"
                style={{
                  width: canvasW,
                  height: canvasH,
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              >
                {/* Layer 1: Miro-style Goal Island Backdrops */}
                {islands.map((isl) => {
                  const p = posOfIsland(isl);
                  return (
                    <div
                      key={isl.id}
                      className="absolute rounded-2xl transition-shadow"
                      style={{
                        left: p.x,
                        top: p.y,
                        width: isl.w,
                        height: isl.h,
                        backgroundColor: isl.isStandalone
                          ? 'color-mix(in srgb, var(--muted) 45%, var(--card))'
                          : `color-mix(in srgb, ${isl.color} 5.5%, var(--card))`,
                        border: isl.isStandalone
                          ? '1.5px dashed color-mix(in srgb, var(--border) 95%, transparent)'
                          : `1.5px dashed color-mix(in srgb, ${isl.color} 32%, transparent)`,
                      }}
                    >
                      {/* Draggable Island Header Bar */}
                      <div
                        data-map-island-handle="true"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const cur = islandOffsets[isl.id] ?? { x: 0, y: 0 };
                          dragIslandRef.current = { id: isl.id, ox: e.clientX, oy: e.clientY, sx: cur.x, sy: cur.y };
                        }}
                        className="group flex items-center gap-2 rounded-t-2xl px-3.5 py-2 text-[0.68rem] cursor-grab active:cursor-grabbing"
                        title="Drag to move this Goal island"
                      >
                        <span className="size-2 shrink-0 rounded-full" style={{ background: isl.color }} />
                        <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                          {isl.category || 'GOAL ISLAND'}
                        </span>
                        <span className="text-muted-foreground/70">·</span>
                        <span className="truncate font-medium text-foreground/80">{isl.title}</span>
                        <span className="ml-auto inline-flex items-center gap-1.5 text-muted-foreground">
                          {isl.progress !== undefined && (
                            <span className="rounded-full bg-background/70 px-1.5 py-0.5 font-mono text-[0.62rem]">
                              {isl.progress}%
                            </span>
                          )}
                          <span>{isl.itemCount}</span>
                          <GripHorizontal className="size-3.5 opacity-40 transition-opacity group-hover:opacity-100" />
                        </span>
                      </div>
                    </div>
                  );
                })}

                {/* Layer 2: Intra-Island Organic XMind Bézier Branches */}
                <svg
                  width={canvasW}
                  height={canvasH}
                  className="pointer-events-none absolute inset-0 overflow-visible"
                >
                  {branchEdges.filter(edgeOnScreen).map(renderBranchPath)}
                </svg>

                {/* Layer 3: XMind + Miro Differentiated Node Cards */}
                {nodes.filter(nodeOnScreen).map((n) => {
                  const p = posOfNode(n);
                  const dim = !!connectedKeys && !connectedKeys.has(n.key);
                  const isSel = selected === n.key;
                  const canCollapse = (n.kind === 'goal' || n.kind === 'project') && (n.childCount > 0 || n.hiddenCount > 0);
                  const collapseSide = n.side === 'left' ? 'left' : 'right';

                  return (
                    <div
                      key={n.key}
                      data-map-node="true"
                      style={{
                        left: p.x,
                        top: p.y,
                        width: n.w,
                        minHeight: n.h,
                      }}
                      className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 transition-opacity',
                        dim && 'opacity-20',
                      )}
                      onMouseEnter={() => setHovered(n.key)}
                      onMouseLeave={() => setHovered(null)}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).closest('[data-collapse-btn]')) return;
                        e.stopPropagation();
                        const cur = nodeOffsets[n.key] ?? { x: 0, y: 0 };
                        dragNodeRef.current = { key: n.key, ox: e.clientX, oy: e.clientY, sx: cur.x, sy: cur.y, moved: false };
                      }}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('[data-collapse-btn]')) return;
                        e.stopPropagation();
                        if (dragNodeRef.current?.moved) return;
                        setSelected(n.key);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEntity(n);
                      }}
                      title={`${n.label} (${n.kind}) · drag to move · double-click to open`}
                    >
                      {/* GOAL: Bold XMind Central Topic */}
                      {n.kind === 'goal' && (
                        <div
                          className={cn(
                            'relative flex h-full w-full flex-col justify-center rounded-2xl px-3.5 py-2.5 text-left text-white shadow-md transition-shadow hover:shadow-lg cursor-grab active:cursor-grabbing',
                            isSel && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
                          )}
                          style={{
                            background: `linear-gradient(135deg, ${n.color}, color-mix(in srgb, ${n.color} 82%, #000))`,
                          }}
                        >
                          <div className="flex items-start gap-2">
                            <Target className="mt-0.5 size-4 shrink-0 opacity-90" />
                            <span className="line-clamp-2 text-[0.8rem] font-semibold leading-snug">{n.label}</span>
                          </div>
                          {n.subtitle && (
                            <div className="mt-1 flex items-center gap-2 pl-6 text-[0.66rem] text-white/85">
                              <span>{n.subtitle}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* PROJECT: Main Branch Card */}
                      {n.kind === 'project' && (
                        <div
                          className={cn(
                            'relative flex h-full w-full flex-col justify-center rounded-xl border-2 bg-card px-3 py-2 text-left shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-float)] cursor-grab active:cursor-grabbing',
                            isSel && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                          )}
                          style={{ borderColor: n.color }}
                        >
                          <div className="flex items-start gap-1.5">
                            <Folder className="mt-0.5 size-3.5 shrink-0" style={{ color: n.color }} />
                            <span className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
                              {n.label}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${Math.min(100, n.progress ?? 0)}%`, background: n.color }}
                              />
                            </div>
                            <span className="font-mono text-[0.62rem] text-muted-foreground">{n.progress ?? 0}%</span>
                          </div>
                        </div>
                      )}

                      {/* TASK: Clean XMind Sub-Topic with Priority Glyph */}
                      {n.kind === 'task' && (
                        <div
                          className={cn(
                            'relative flex h-full w-full items-center gap-2 rounded-lg border bg-card/95 px-2.5 py-2 text-left shadow-xs transition-shadow hover:shadow-[var(--shadow-soft)] cursor-grab active:cursor-grabbing',
                            isSel && 'ring-2 ring-primary ring-offset-1 ring-offset-card',
                            n.done && 'opacity-70',
                          )}
                          style={{ borderLeftWidth: 3.5, borderLeftColor: n.color }}
                        >
                          {n.done ? (
                            <span className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
                              <Check className="size-2.5" />
                            </span>
                          ) : (
                            <PriorityGlyph priority={n.priority ?? 'medium'} color={n.color} />
                          )}
                          <span
                            className={cn(
                              'line-clamp-2 text-[0.74rem] leading-snug text-foreground',
                              n.done && 'line-through text-muted-foreground',
                            )}
                          >
                            {n.label}
                          </span>
                        </div>
                      )}

                      {/* NOTE: Miro Sticky-Note Card */}
                      {n.kind === 'note' && (
                        <div
                          className={cn(
                            'relative flex h-full w-full flex-col justify-center overflow-hidden rounded-lg border px-2.5 py-2 text-left shadow-xs transition-shadow hover:shadow-[var(--shadow-soft)] cursor-grab active:cursor-grabbing',
                            isSel && 'ring-2 ring-amber-500 ring-offset-1 ring-offset-card',
                          )}
                          style={{
                            backgroundColor: 'color-mix(in srgb, #f59e0b 11%, var(--card))',
                            borderColor: 'color-mix(in srgb, #d97706 42%, var(--border))',
                          }}
                        >
                          <div className="flex items-start gap-1.5">
                            <FileText className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                            <span className="line-clamp-2 text-[0.74rem] font-medium leading-snug text-foreground">
                              {n.label}
                            </span>
                          </div>
                          {n.subtitle && (
                            <span className="mt-0.5 pl-5 text-[0.62rem] text-amber-700/80 dark:text-amber-300/80">
                              {n.subtitle}
                            </span>
                          )}
                        </div>
                      )}

                      {/* PERSON / TEAM: Sky & Teal Pill Cards */}
                      {(n.kind === 'person' || n.kind === 'team') && (
                        <div
                          className={cn(
                            'relative flex h-full w-full flex-col justify-center rounded-xl border-2 bg-card px-3 py-2 text-left shadow-xs transition-shadow hover:shadow-[var(--shadow-soft)] cursor-grab active:cursor-grabbing',
                            isSel && 'ring-2 ring-sky-500 ring-offset-1 ring-offset-card',
                          )}
                          style={{ borderColor: n.color }}
                        >
                          <div className="flex items-center gap-1.5">
                            {n.kind === 'person' ? <User className="size-3.5 shrink-0 text-sky-600" /> : <Users className="size-3.5 shrink-0 text-teal-600" />}
                            <span className="truncate text-xs font-semibold text-foreground">{n.label}</span>
                          </div>
                          {n.subtitle && <span className="mt-0.5 truncate pl-5 text-[0.62rem] text-muted-foreground">{n.subtitle}</span>}
                        </div>
                      )}

                      {/* XMind-style Collapse / Expand Pill */}
                      {canCollapse && (
                        <button
                          type="button"
                          data-collapse-btn="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCollapse(n.key);
                          }}
                          title={n.hiddenCount > 0 ? `Expand ${n.hiddenCount} hidden items` : 'Collapse branch'}
                          className={cn(
                            'absolute top-1/2 -translate-y-1/2 z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full border bg-popover px-1 text-[0.62rem] font-semibold text-foreground shadow-sm hover:bg-accent cursor-pointer',
                            collapseSide === 'left' ? '-left-3' : '-right-3',
                          )}
                        >
                          {n.hiddenCount > 0 ? (
                            <span className="inline-flex items-center">
                              <Plus className="size-2.5" />
                              {n.hiddenCount}
                            </span>
                          ) : (
                            <Minus className="size-2.5 text-muted-foreground" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Layer 4: Cross-Island & Inline `[[...]]` Note Arcs */}
                {overlayEdges.length > 0 && (
                  <svg
                    width={canvasW}
                    height={canvasH}
                    className="pointer-events-none absolute inset-0 overflow-visible"
                  >
                    <defs>
                      <marker
                        id="mm-arrow"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#6366f1" />
                      </marker>
                    </defs>
                    {overlayEdges.filter(edgeOnScreen).map(renderOverlayEdge)}
                  </svg>
                )}
              </div>

              {/* Hovered Inline Note Link Quote Toast */}
              {hoveredEdge?.lineText && (
                <div
                  data-map-ui="true"
                  className="pointer-events-none absolute left-1/2 top-3 z-20 max-w-md -translate-x-1/2 rounded-lg border bg-popover/95 px-3 py-1.5 text-xs shadow-md backdrop-blur"
                >
                  <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-semibold text-primary">
                    <Link2 className="size-3" /> Inline note link
                  </span>
                  <p className="mt-0.5 line-clamp-2 text-muted-foreground">“{plainLine(hoveredEdge.lineText)}”</p>
                </div>
              )}

              {/* Selected Node Inspector (Top-Right inside canvas) */}
              {selectedNode && (
                <div
                  data-map-ui="true"
                  className="absolute right-3 top-3 z-20 w-76 max-w-[calc(100%-1.5rem)] rounded-xl border bg-popover/95 p-3 text-xs shadow-lg backdrop-blur"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase text-muted-foreground">
                        <span className="size-1.5 rounded-full" style={{ background: selectedNode.color }} />
                        {selectedNode.kind}
                      </span>
                      <p className="mt-1 text-sm font-semibold leading-snug">{selectedNode.label}</p>
                      {selectedNode.subtitle && (
                        <p className="mt-0.5 text-[0.7rem] text-muted-foreground">{selectedNode.subtitle}</p>
                      )}
                    </div>
                    <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => openEntity(selectedNode)}>
                      <ExternalLink className="size-3" /> Open
                    </Button>
                  </div>
                  {selectedEdges.length > 0 && (
                    <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto border-t pt-2">
                      <p className="text-[0.66rem] font-semibold text-muted-foreground">
                        Connections ({selectedEdges.length})
                      </p>
                      {selectedEdges.map((e) => {
                        const otherKey = e.from === selectedNode.key ? e.to : e.from;
                        const other = nodeMap.get(otherKey);
                        if (!other) return null;
                        return (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => setSelected(other.key)}
                            className="block w-full rounded-md bg-muted/40 px-2 py-1.5 text-left hover:bg-accent cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 font-medium">
                              <span className="size-1.5 shrink-0 rounded-full" style={{ background: other.color }} />
                              <span className="truncate">{other.label}</span>
                              <ChevronRight className="ml-auto size-3 shrink-0 text-muted-foreground" />
                            </div>
                            {e.lineText && (
                              <p className="mt-0.5 line-clamp-2 text-[0.66rem] text-muted-foreground">“{plainLine(e.lineText)}”</p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Miro Minimap (Bottom-Left, when 2+ islands) */}
              {islands.length >= 2 && (
                <div
                  data-map-ui="true"
                  className="absolute bottom-3 left-3 z-20 hidden overflow-hidden rounded-lg border bg-popover/90 shadow-md backdrop-blur sm:block"
                  title="Click to jump to an island"
                >
                  <svg
                    width={minimapW}
                    height={minimapH}
                    className="block cursor-pointer"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const clickX = (e.clientX - rect.left - mmOffX) / mmScale;
                      const clickY = (e.clientY - rect.top - mmOffY) / mmScale;
                      setPan({
                        x: viewportSize.w / 2 - clickX * zoom,
                        y: viewportSize.h / 2 - clickY * zoom,
                      });
                    }}
                  >
                    {islands.map((isl) => {
                      const p = posOfIsland(isl);
                      return (
                        <rect
                          key={isl.id}
                          x={p.x * mmScale + mmOffX}
                          y={p.y * mmScale + mmOffY}
                          width={Math.max(6, isl.w * mmScale)}
                          height={Math.max(4, isl.h * mmScale)}
                          rx={3}
                          fill={isl.color}
                          fillOpacity={isl.isStandalone ? 0.25 : 0.35}
                          stroke={isl.color}
                          strokeWidth={0.8}
                        />
                      );
                    })}
                    <rect
                      x={Math.max(1, viewRectX)}
                      y={Math.max(1, viewRectY)}
                      width={Math.min(minimapW - 2, Math.max(12, viewRectW))}
                      height={Math.min(minimapH - 2, Math.max(10, viewRectH))}
                      rx={2}
                      fill="none"
                      stroke="var(--primary)"
                      strokeWidth={1.4}
                    />
                  </svg>
                </div>
              )}

              {/* Miro-Style Floating Zoom & Fit Bar (Bottom-Right) */}
              <div
                data-map-ui="true"
                className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border bg-popover/95 p-1 shadow-md backdrop-blur"
              >
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.15).toFixed(2)))}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <span className="min-w-10 text-center font-mono text-[0.7rem] text-muted-foreground">
                  {Math.round(zoom * 100)}%
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
                <div className="mx-0.5 h-4 w-px bg-border" />
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => fitToView()} title="Fit all islands to view">
                  <Maximize2 className="size-3" /> Fit
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  onClick={() => {
                    setNodeOffsets({});
                    setIslandOffsets({});
                    setCollapsed(new Set());
                    requestAnimationFrame(() => fitToView());
                  }}
                  title="Reset layout"
                  aria-label="Reset layout"
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              </div>
            </div>
          )}

          <p className="text-[0.7rem] text-muted-foreground">
            Tip: Each Goal is its own island — drag an island header to reposition it, click <code className="rounded bg-muted px-1">− / +</code> to fold branches, scroll to pan, <code className="rounded bg-muted px-1">⌘/Ctrl + scroll</code> to zoom, and double-click any card to open it.
          </p>
        </div>
      )}
    </FullscreenWrap>
  );
}
