import { useMemo, useRef, useState } from 'react';
import { CheckSquare, ExternalLink, FileText, Folder, Network, RotateCcw, Search, Target, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty';
import { FullscreenWrap } from '@/components/common/FullscreenWrap';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { openTask } from '@/store/ui';
import { buildNoteEntities, parseNoteLinks, type NoteEntityKind } from '@/lib/noteLinks';
import { cn } from '@/lib/utils';

interface MapNode {
  key: string;
  kind: NoteEntityKind;
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  degree: number;
}

interface MapEdge {
  id: string;
  from: string;
  to: string;
  color: string;
  kind: 'inline' | 'about' | 'hierarchy';
  lineText?: string;
}

const KIND_RING: Record<NoteEntityKind, number> = {
  goal: 130,
  project: 265,
  note: 390,
  task: 495,
};

/**
 * Interactive Mind Map / Knowledge Graph connecting Notes (including individual `[[...]]` lines),
 * Goals, Projects, and Tasks. Supports dragging nodes, pan/zoom, filtering, and click-to-inspect.
 */
export function MindMapView({ focusKey, onOpenNote }: { focusKey?: string | null; onOpenNote?: (id: string) => void }) {
  const { notes, goals, projects, tasks } = useWorkspace();
  const [search, setSearch] = useState('');
  const [onlyConnected, setOnlyConnected] = useState(true);
  const [showHierarchy, setShowHierarchy] = useState(true);
  const [showKinds, setShowKinds] = useState<Record<NoteEntityKind, boolean>>({
    goal: true,
    project: true,
    task: true,
    note: true,
  });
  const [zoom, setZoom] = useState(0.9);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selected, setSelected] = useState<string | null>(focusKey ?? null);
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const panRef = useRef<{ ox: number; oy: number; px: number; py: number } | null>(null);
  const dragNodeRef = useRef<{ key: string; ox: number; oy: number; sx: number; sy: number } | null>(null);

  const entities = useMemo(() => buildNoteEntities(goals, projects, tasks, notes), [goals, projects, tasks, notes]);

  const { nodes, edges, cx, cy, canvasW, canvasH } = useMemo(() => {
    const rawEdges: MapEdge[] = [];
    const seenEdge = new Set<string>();
    const pushEdge = (e: MapEdge) => {
      if (e.from === e.to) return;
      const sig = `${e.from}|${e.to}|${e.kind}|${e.lineText ?? ''}`;
      if (seenEdge.has(sig)) return;
      seenEdge.add(sig);
      rawEdges.push(e);
    };

    // 1. Note "About" links & inline `[[...]]` line links
    for (const n of notes) {
      const nKey = `note:${n.id}`;
      if (n.goalId) pushEdge({ id: `about:${nKey}->goal:${n.goalId}`, from: nKey, to: `goal:${n.goalId}`, color: '#5b5bd6', kind: 'about' });
      if (n.projectId) pushEdge({ id: `about:${nKey}->project:${n.projectId}`, from: nKey, to: `project:${n.projectId}`, color: '#5b5bd6', kind: 'about' });
      if (n.taskId) pushEdge({ id: `about:${nKey}->task:${n.taskId}`, from: nKey, to: `task:${n.taskId}`, color: '#5b5bd6', kind: 'about' });
      for (const link of parseNoteLinks(n.content, entities)) {
        if (!link.target) continue;
        const tKey = `${link.target.kind}:${link.target.id}`;
        pushEdge({
          id: `inline:${nKey}->${tKey}:${link.lineNumber}`,
          from: nKey,
          to: tKey,
          color: link.target.color,
          kind: 'inline',
          lineText: link.lineText,
        });
      }
    }

    // 2. Optional Goal → Project → Task hierarchy
    if (showHierarchy) {
      for (const g of goals) {
        for (const pid of g.projectIds) {
          pushEdge({ id: `h:goal:${g.id}->project:${pid}`, from: `goal:${g.id}`, to: `project:${pid}`, color: g.color, kind: 'hierarchy' });
        }
      }
      for (const t of tasks) {
        if (t.projectId) {
          pushEdge({ id: `h:project:${t.projectId}->task:${t.id}`, from: `project:${t.projectId}`, to: `task:${t.id}`, color: '#8b8d98', kind: 'hierarchy' });
        } else if (t.goalId) {
          pushEdge({ id: `h:goal:${t.goalId}->task:${t.id}`, from: `goal:${t.goalId}`, to: `task:${t.id}`, color: '#8b8d98', kind: 'hierarchy' });
        }
      }
    }

    // Filter entities by kind & search
    const q = search.trim().toLowerCase();
    const degree = new Map<string, number>();
    for (const e of rawEdges) {
      degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
      degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
    }

    const keptEntities = entities.filter((e) => {
      if (!showKinds[e.kind]) return false;
      const key = `${e.kind}:${e.id}`;
      if (onlyConnected && (degree.get(key) ?? 0) === 0) return false;
      if (q && !e.label.toLowerCase().includes(q)) return false;
      return true;
    });
    const keptKeys = new Set(keptEntities.map((e) => `${e.kind}:${e.id}`));
    const keptEdges = rawEdges.filter((e) => keptKeys.has(e.from) && keptKeys.has(e.to));

    const W = 1160;
    const H = 820;
    const centerX = W / 2;
    const centerY = H / 2;

    const byKind: Record<NoteEntityKind, typeof keptEntities> = { goal: [], project: [], note: [], task: [] };
    for (const e of keptEntities) byKind[e.kind].push(e);

    const outNodes: MapNode[] = [];
    (['goal', 'project', 'note', 'task'] as NoteEntityKind[]).forEach((kind, ki) => {
      const list = byKind[kind];
      const baseR = KIND_RING[kind];
      const angleOffset = ki * 0.45;
      list.forEach((e, idx) => {
        const angle = angleOffset + (idx / Math.max(1, list.length)) * Math.PI * 2;
        const r = list.length === 1 && kind === 'goal' ? 0 : baseR + (idx % 2) * 26;
        const key = `${e.kind}:${e.id}`;
        outNodes.push({
          key,
          kind: e.kind,
          id: e.id,
          label: e.label,
          color: e.color,
          x: centerX + r * Math.cos(angle),
          y: centerY + r * Math.sin(angle),
          degree: degree.get(key) ?? 0,
        });
      });
    });

    return { nodes: outNodes, edges: keptEdges, cx: centerX, cy: centerY, canvasW: W, canvasH: H };
  }, [notes, goals, projects, tasks, entities, showHierarchy, showKinds, onlyConnected, search]);

  const posOf = (n: MapNode) => {
    const off = offsets[n.key];
    return off ? { x: n.x + off.x, y: n.y + off.y } : { x: n.x, y: n.y };
  };
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);

  const selectedNode = selected ? nodeMap.get(selected) ?? null : null;
  const selectedEdges = useMemo(
    () => (selected ? edges.filter((e) => e.from === selected || e.to === selected) : []),
    [selected, edges],
  );
  const connectedKeys = useMemo(() => {
    if (!selected) return null;
    const s = new Set<string>([selected]);
    for (const e of selectedEdges) {
      s.add(e.from);
      s.add(e.to);
    }
    return s;
  }, [selected, selectedEdges]);

  const openEntity = (n: MapNode) => {
    if (n.kind === 'goal') navigate('goals', n.id);
    else if (n.kind === 'project') navigate('projects', n.id);
    else if (n.kind === 'task') openTask(n.id);
    else if (n.kind === 'note') {
      onOpenNote?.(n.id);
      navigate('notes', n.id);
    }
  };

  return (
    <FullscreenWrap title="Mind Map">
      {({ fullscreen, toggleButton }) => (
        <div className={cn('space-y-2.5', fullscreen && 'flex min-h-0 flex-1 flex-col')}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find node…" className="h-7 w-40 pl-7 text-xs" />
            </div>
            {(['goal', 'project', 'note', 'task'] as NoteEntityKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setShowKinds((prev) => ({ ...prev, [k]: !prev[k] }))}
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs capitalize transition-colors cursor-pointer',
                  showKinds[k] ? 'border-primary/40 bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-accent',
                )}
              >
                {k === 'goal' && <Target className="size-3" />}
                {k === 'project' && <Folder className="size-3" />}
                {k === 'note' && <FileText className="size-3" />}
                {k === 'task' && <CheckSquare className="size-3" />}
                {k}s
              </button>
            ))}
            <label className="flex items-center gap-1.5 text-muted-foreground">
              <Switch checked={onlyConnected} onCheckedChange={setOnlyConnected} aria-label="Only connected nodes" />
              Connected only
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              <Switch checked={showHierarchy} onCheckedChange={setShowHierarchy} aria-label="Show goal-project-task hierarchy" />
              Hierarchy
            </label>
            <div className="ml-auto flex items-center gap-1">
              <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.15).toFixed(2)))} aria-label="Zoom out">
                <ZoomOut />
              </Button>
              <Button variant="outline" size="sm" className="h-7 px-2 font-mono text-[0.7rem]" onClick={() => { setZoom(0.9); setPan({ x: 0, y: 0 }); setOffsets({}); }}>
                <RotateCcw className="size-3" /> {Math.round(zoom * 100)}%
              </Button>
              <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))} aria-label="Zoom in">
                <ZoomIn />
              </Button>
              {!fullscreen && toggleButton}
            </div>
          </div>

          {nodes.length === 0 ? (
            <div className="rounded-xl border bg-card">
              <EmptyState
                icon={<Network />}
                title="No connections yet"
                description="Type [[ or @ inside any note line to connect it to a Goal, Project, Task, or another Note — or turn off 'Connected only' to see all items."
              />
            </div>
          ) : (
            <div
              className={cn(
                'relative overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-soft)] select-none cursor-grab active:cursor-grabbing',
                fullscreen ? 'min-h-0 flex-1' : 'h-[calc(100dvh-260px)] min-h-[460px]',
              )}
              style={{
                backgroundImage: 'radial-gradient(color-mix(in srgb, var(--foreground) 11%, transparent) 1px, transparent 1px)',
                backgroundSize: '22px 22px',
              }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('[data-map-node]') || (e.target as HTMLElement).closest('[data-map-inspector]')) return;
                setSelected(null);
                panRef.current = { ox: e.clientX, oy: e.clientY, px: pan.x, py: pan.y };
              }}
              onPointerMove={(e) => {
                if (dragNodeRef.current) {
                  const d = dragNodeRef.current;
                  setOffsets((prev) => ({
                    ...prev,
                    [d.key]: { x: d.sx + (e.clientX - d.ox) / zoom, y: d.sy + (e.clientY - d.oy) / zoom },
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
              }}
              onPointerLeave={() => {
                panRef.current = null;
                dragNodeRef.current = null;
              }}
            >
              <div
                className="relative origin-center"
                style={{
                  width: canvasW,
                  height: canvasH,
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              >
                <svg width={canvasW} height={canvasH} className="pointer-events-none absolute inset-0">
                  {/* Subtle concentric guide rings */}
                  {[KIND_RING.goal, KIND_RING.project, KIND_RING.note].map((r) => (
                    <circle key={r} cx={cx} cy={cy} r={r} fill="none" stroke="var(--border)" strokeDasharray="3 5" opacity={0.45} />
                  ))}
                  {edges.map((e) => {
                    const a = nodeMap.get(e.from);
                    const b = nodeMap.get(e.to);
                    if (!a || !b) return null;
                    const pa = posOf(a);
                    const pb = posOf(b);
                    const active = !connectedKeys || (connectedKeys.has(e.from) && connectedKeys.has(e.to));
                    return (
                      <line
                        key={e.id}
                        x1={pa.x}
                        y1={pa.y}
                        x2={pb.x}
                        y2={pb.y}
                        stroke={e.kind === 'inline' ? e.color : 'var(--muted-foreground)'}
                        strokeWidth={e.kind === 'inline' ? (active ? 2.2 : 1) : 1.2}
                        strokeDasharray={e.kind === 'hierarchy' ? '4 4' : undefined}
                        opacity={active ? (e.kind === 'inline' ? 0.85 : 0.4) : 0.08}
                      />
                    );
                  })}
                </svg>

                {nodes.map((n) => {
                  const p = posOf(n);
                  const dim = !!connectedKeys && !connectedKeys.has(n.key);
                  const isSel = selected === n.key;
                  return (
                    <button
                      key={n.key}
                      type="button"
                      data-map-node="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const cur = offsets[n.key] ?? { x: 0, y: 0 };
                        dragNodeRef.current = { key: n.key, ox: e.clientX, oy: e.clientY, sx: cur.x, sy: cur.y };
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(n.key);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEntity(n);
                      }}
                      className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 inline-flex max-w-[180px] items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs shadow-[var(--shadow-soft)] transition-opacity hover:shadow-[var(--shadow-float)] cursor-grab active:cursor-grabbing',
                        n.kind === 'goal' && 'font-semibold border-2',
                        n.kind === 'note' && 'rounded-lg',
                        isSel && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                        dim && 'opacity-20',
                      )}
                      style={{
                        left: p.x,
                        top: p.y,
                        borderColor: n.kind === 'goal' || n.kind === 'project' ? n.color : undefined,
                      }}
                      title={`${n.label} (${n.kind}) · double-click to open`}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: n.color }} />
                      <span className="truncate">{n.label}</span>
                    </button>
                  );
                })}
              </div>

              {selectedNode && (
                <div data-map-inspector="true" className="absolute right-3 bottom-3 z-20 w-80 max-w-[calc(100%-1.5rem)] rounded-xl border bg-popover/95 p-3 text-xs shadow-lg backdrop-blur">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase text-muted-foreground">
                        {selectedNode.kind}
                      </span>
                      <p className="mt-1 truncate text-sm font-semibold">{selectedNode.label}</p>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => openEntity(selectedNode)}>
                      <ExternalLink className="size-3" /> Open
                    </Button>
                  </div>
                  {selectedEdges.length > 0 && (
                    <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto border-t pt-2">
                      <p className="text-[0.66rem] font-semibold text-muted-foreground">
                        Connected ({selectedEdges.length})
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
                            className="block w-full rounded-md bg-muted/40 px-2 py-1 text-left hover:bg-accent cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 font-medium">
                              <span className="size-1.5 shrink-0 rounded-full" style={{ background: other.color }} />
                              <span className="truncate">{other.label}</span>
                              <span className="ml-auto text-[0.6rem] capitalize text-muted-foreground">{other.kind}</span>
                            </div>
                            {e.lineText && <p className="mt-0.5 line-clamp-2 text-[0.66rem] text-muted-foreground">“{e.lineText}”</p>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="text-[0.7rem] text-muted-foreground">
            Tip: Type <code className="rounded bg-muted px-1">[[</code> or <code className="rounded bg-muted px-1">@</code> on any line in a note to link it to a Goal, Project, Task, or another Note. Drag nodes to arrange; double-click to open.
          </p>
        </div>
      )}
    </FullscreenWrap>
  );
}
