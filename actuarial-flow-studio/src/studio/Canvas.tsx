/** The infinite canvas: pan, zoom, select, move, resize, connect, and rename in place. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { CardArt, EdgeArt, EdgeLabel, edgeColor, FrameArt, NodeArt, outline, PortDots } from './Art';
import { CHANGE_META, diff, type Diff } from './diff';
import { findIn, isFinding, type Find } from './find';
import { nodesInside, portsOf } from './graph';
import { RADIUS_PX } from './looks';
import { boxOf, CARD, GROUP_HEAD, groupBox, MIN_W, nodeBox, nodeLayout, overlaps, portPoint, union } from './measure';
import { addNode, connect, connectToNode, GRID, groupAt, makeNode, movable, moveBy, patchEdges, patchGroup, patchNodes, reparent, snap, topmost } from './ops';
import { route, scene, sceneBounds, type Scene } from './scene';
import { useFlowState, useStudio, type State, type View } from './store';
import { fontGeneration, setMeasureFonts } from './text';
import type { Box, Flow, FlowContent, ID, NodeType, Pt } from './types';
import { NODE_TYPES } from './types';
import { formatValue, lineage, runSandbox, varsMadeBy, type Sandbox } from './variables';

const MIN_K = 0.08;
const MAX_K = 4;
export const DRAG_TYPE = 'application/x-flow-step';

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type Gesture =
  | { kind: 'pan'; at: Pt; view: View; moved: boolean; click: ID | null }
  | { kind: 'pinch'; dist: number; mid: Pt; view: View }
  | { kind: 'marquee'; from: Pt; keep: ReadonlySet<ID>; click: ID | null }
  | { kind: 'move'; from: Pt; ids: ID[]; lead: ID; started: boolean; clickOnly: ID | null }
  | { kind: 'resize'; id: ID; handle: Handle; from: Pt; box: Box }
  | { kind: 'link'; port: ID };

interface Overlay {
  marquee: Box | null;
  guides: { x1: number; y1: number; x2: number; y2: number }[];
  target: ID | null;
  link: { d: string; over: ID | null } | null;
}
const CLEAR: Overlay = { marquee: null, guides: [], target: null, link: null };

/** What stands out and what steps back: tracing, finding, one person's steps, what-if changes, comparing versions. */
interface Emphasis {
  dim: ReadonlySet<ID> | null;
  lit: ReadonlyMap<ID, string>;
}

function useSandbox(): Sandbox | null {
  const flow = useFlowState((s) => s.flow);
  const over = useFlowState((s) => s.sandbox);
  return useMemo(() => (over ? runSandbox(flow, over) : null), [flow, over]);
}

export function useDiff(): { d: Diff; before: FlowContent } | null {
  const flow = useFlowState((s) => s.flow);
  const id = useFlowState((s) => s.compare);
  return useMemo(() => {
    const before = flow.snapshots.find((x) => x.id === id)?.content;
    return before ? { d: diff(before, flow), before } : null;
  }, [flow, id]);
}

function emphasis(flow: Flow, s: Pick<State, 'trace' | 'person'> & { find: Find | null }, sandbox: Sandbox | null, changes: Diff | null, sc: Scene): Emphasis {
  const lit = new Map<ID, string>();
  let keep: Set<ID> | null = null;
  if (s.find && isFinding(s.find)) {
    keep = new Set(findIn(flow, s.find).map((m) => m.id));
    for (const id of keep) lit.set(id, 'var(--fs-changed)');
  } else if (s.trace) {
    const l = lineage(flow, s.trace);
    keep = new Set([...l.nodes, ...l.edges]);
    for (const id of l.up) lit.set(id, 'var(--fs-up)');
    for (const id of l.down) lit.set(id, 'var(--fs-down)');
    if (s.trace.kind === 'node') lit.set(s.trace.id, 'var(--primary)');
  } else if (s.person) {
    keep = new Set(Object.values(flow.nodes).filter((n) => n.assignees.includes(s.person!)).map((n) => n.id));
  }
  if (sandbox?.changed.size) for (const id of sandbox.nodes) lit.set(id, 'var(--fs-changed)');
  if (changes) for (const [id, c] of [...changes.nodes, ...changes.groups, ...changes.edges]) if (c !== 'removed') lit.set(id, CHANGE_META[c].color);
  // A folded group stands for the steps in it.
  for (const g of sc.cards) {
    const inside = nodesInside(flow, g.id);
    if (keep && inside.some((id) => keep!.has(id))) keep.add(g.id);
    const c = inside.map((id) => lit.get(id)).find(Boolean);
    if (c && !lit.has(g.id)) lit.set(g.id, c);
  }
  if (!keep) return { dim: null, lit };
  const dim = new Set<ID>();
  for (const x of [...sc.nodes, ...sc.cards]) if (!keep.has(x.id)) dim.add(x.id);
  for (const e of sc.edges) if (s.person && !s.find ? !(keep.has(e.from) && keep.has(e.to)) : !keep.has(e.edge.id)) dim.add(e.edge.id);
  return { dim, lit };
}

/* ------------------------------------------------------------------ the drawing */

const SceneLayer = memo(function SceneLayer({ target, fonts }: { target: ID | null; fonts: number }) {
  const flow = useFlowState((s) => s.flow);
  const hidden = useFlowState((s) => s.hidden);
  const selection = useFlowState((s) => s.selection);
  const trace = useFlowState((s) => s.trace);
  const person = useFlowState((s) => s.person);
  const find = useFlowState((s) => (s.finding ? s.find : null));
  const present = useFlowState((s) => s.present);
  const editing = useFlowState((s) => s.editing);
  const sandbox = useSandbox();
  const compare = useDiff();
  const sc = useMemo(() => scene(flow, hidden), [flow, hidden, fonts]);
  const look = useMemo(() => emphasis(flow, { trace, person, find }, sandbox, compare?.d ?? null, sc), [flow, trace, person, find, sandbox, compare, sc]);
  // Steps that are gone are drawn where they were; arrows that are gone join whatever is there now.
  const ghosts = useMemo(() => {
    if (!compare) return null;
    const { d, before } = compare;
    const gone = (m: ReadonlyMap<ID, string>) => [...m].filter(([, c]) => c === 'removed').map(([id]) => id);
    const pick = <V,>(o: Record<ID, V>, ids: ID[]) => Object.fromEntries(ids.map((id) => [id, o[id]]));
    const content: FlowContent = {
      ...flow, nodes: { ...flow.nodes, ...Object.fromEntries(gone(d.nodes).map((id) => [id, { ...before.nodes[id], groupId: null }])) }, ports: { ...before.ports, ...flow.ports },
      edges: pick(before.edges, gone(d.edges)), groups: { ...flow.groups, ...Object.fromEntries(gone(d.groups).map((id) => [id, { ...before.groups[id], parentId: null, collapsed: false }])) },
    };
    const all = scene(content);
    return { content, nodes: all.nodes.filter((n) => !flow.nodes[n.id]), groups: all.frames.filter((g) => !flow.groups[g.id]), edges: all.edges };
  }, [compare, flow]);
  const cls = (id: ID, base: string) => `${base}${look.dim?.has(id) ? ' fs-dim' : ''}${selection.has(id) ? ' fs-on' : ''}`;
  const single = selection.size === 1 && !present ? [...selection][0] : null;

  return (
    <>
      {sc.frames.map((g) => (
        <g key={g.id} transform={`translate(${g.x} ${g.y})`} className={cls(g.id, 'fs-frame')}>
          <rect width={g.w} height={g.h} data-hit="inside" data-id={g.id} fill="transparent" />
          <g pointerEvents="none"><FrameArt g={g} /></g>
          <rect width={g.w} height={Math.min(GROUP_HEAD, g.h)} data-hit="frame" data-id={g.id} fill="transparent" className="fs-grab"><title>{g.description || g.title}</title></rect>
          <rect x={4} y={4} width={26} height={26} data-hit="fold" data-id={g.id} fill="transparent" className="fs-click"><title>Fold into one card</title></rect>
          {(selection.has(g.id) || target === g.id || look.lit.has(g.id)) && (
            <rect x={-3} y={-3} width={g.w + 6} height={g.h + 6} rx={12} fill={target === g.id ? 'color-mix(in srgb, var(--primary) 8%, transparent)' : 'none'} pointerEvents="none" className="fs-ring" style={{ stroke: target === g.id || selection.has(g.id) ? 'var(--primary)' : look.lit.get(g.id) }} />
          )}
        </g>
      ))}
      {ghosts?.groups.map((g) => (
        <g key={g.id} transform={`translate(${g.x} ${g.y})`} className="fs-ghost"><FrameArt g={g} /><rect width={g.w} height={g.h} rx={10} fill="none" className="fs-ring" style={{ stroke: CHANGE_META.removed.color }} /></g>
      ))}
      {ghosts?.edges.map((e) => <g key={e.edge.id} className="fs-ghost"><EdgeArt e={{ ...e, edge: { ...e.edge, color: CHANGE_META.removed.color, line: 'dashed', animated: false } }} /></g>)}
      {sc.edges.map((e) => (
        <g key={e.edge.id} className={cls(e.edge.id, 'fs-edge')} style={{ color: edgeColor(e.edge) }}>
          {(selection.has(e.edge.id) || look.lit.has(e.edge.id)) && <path d={e.d} fill="none" strokeWidth={e.edge.width + 7} className="fs-halo" style={{ stroke: selection.has(e.edge.id) ? 'var(--primary)' : look.lit.get(e.edge.id) }} />}
          <path d={e.d} data-hit="edge" data-id={e.edge.id} fill="none" stroke="transparent" strokeWidth={14} className="fs-click" />
          <g pointerEvents="none"><EdgeArt e={e} /></g>
        </g>
      ))}
      {sc.cards.map((g) => (
        <g key={g.id} transform={`translate(${g.x} ${g.y})`} className={cls(g.id, 'fs-node')}>
          <CardArt g={g} count={nodesInside(flow, g.id).length} />
          <rect width={CARD.w} height={CARD.h} rx={9} data-hit="node" data-id={g.id} fill="transparent" className="fs-grab" />
          <rect x={4} y={4} width={28} height={28} data-hit="fold" data-id={g.id} fill="transparent" className="fs-click"><title>Open the group</title></rect>
          {(selection.has(g.id) || look.lit.has(g.id)) && <rect x={-3} y={-3} width={CARD.w + 6} height={CARD.h + 6} rx={12} fill="none" className="fs-ring" style={{ stroke: selection.has(g.id) ? 'var(--primary)' : look.lit.get(g.id) }} />}
        </g>
      ))}
      {ghosts?.nodes.map((n) => {
        const l = nodeLayout(ghosts.content, n);
        return (
          <g key={n.id} transform={`translate(${n.x} ${n.y})`} className="fs-ghost">
            <NodeArt n={n} l={l} ports={portsOf(ghosts.content, n.id)} people={ghosts.content.people} />
            <path d={outline(n.type, n.w, l.h, 8)} fill="none" className="fs-ring" style={{ stroke: CHANGE_META.removed.color }} />
          </g>
        );
      })}
      {sc.nodes.map((n) => {
        const l = nodeLayout(flow, n);
        const ports = portsOf(flow, n.id);
        const at = ports.map((p) => portPoint(flow, p));
        const live = sandbox ? varsMadeBy(flow, n).map((v) => { const x = sandbox.now.get(v.id)!; return x.ok ? `${v.key} = ${formatValue(v, x.n)}` : v.key; }).join(', ') : undefined;
        return (
          <g key={n.id} transform={`translate(${n.x} ${n.y})`} className={cls(n.id, 'fs-node')}>
            <NodeArt n={n} l={l} ports={ports} people={flow.people} live={live} />
            <path d={outline(n.type, n.w, l.h, 8)} data-hit="node" data-id={n.id} fill="transparent" className="fs-grab">{n.notes && <title>{n.notes}</title>}</path>
            {(selection.has(n.id) || look.lit.has(n.id)) && (
              <path d={outline(n.type, n.w, l.h, Math.min(RADIUS_PX[n.look.radius ?? 'soft'], l.h / 2))} fill="none" className="fs-ring" style={{ stroke: selection.has(n.id) ? 'var(--primary)' : look.lit.get(n.id) }} />
            )}
            <g pointerEvents="none"><PortDots n={n} ports={ports} at={at} /></g>
            {!present && ports.map((p, i) => (
              <circle key={p.id} cx={at[i].x - n.x} cy={at[i].y - n.y} r={9} data-hit="port" data-id={p.id} className="fs-port"><title>{`${p.name || (p.dir === 'in' ? 'In' : 'Out')}: drag to connect`}</title></circle>
            ))}
          </g>
        );
      })}
      {sc.edges.map((e) => (
        <g key={e.edge.id} data-hit="edge" data-id={e.edge.id} className={cls(e.edge.id, 'fs-click')} style={{ visibility: editing === e.edge.id ? 'hidden' : undefined }}><EdgeLabel e={e} /></g>
      ))}
      {single && (flow.nodes[single] || (flow.groups[single] && !flow.groups[single].collapsed)) && <Handles id={single} box={boxOf(flow, single)!} />}
    </>
  );
});

function Handles({ id, box }: { id: ID; box: Box }) {
  const k = useFlowState((s) => s.view.k);
  const r = 4.5 / k;
  const spots: [Handle, number, number][] = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]];
  const sides: [Handle, number, number, number, number][] = [['n', 0, 0, box.w, 0], ['s', 0, box.h, box.w, box.h], ['w', 0, 0, 0, box.h], ['e', box.w, 0, box.w, box.h]];
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      {sides.map(([h, x1, y1, x2, y2]) => <line key={h} x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={6 / k} data-hit="resize" data-id={id} data-handle={h} style={{ cursor: h === 'n' || h === 's' ? 'ns-resize' : 'ew-resize' }} />)}
      {spots.map(([h, fx, fy]) => <rect key={h} x={fx * box.w - r} y={fy * box.h - r} width={r * 2} height={r * 2} rx={1.5 / k} data-hit="resize" data-id={id} data-handle={h} style={{ fill: 'var(--card)', stroke: 'var(--primary)', strokeWidth: 1.5 / k, cursor: h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize' }} />)}
    </g>
  );
}

/* ------------------------------------------------------------------ smart guides */

/** Pull a moving box onto the edges and middles of others nearby, and say which lines it met. */
export function alignTo(moving: Box, others: Box[], reach: number): { dx: number; dy: number; guides: Overlay['guides']; hitX: boolean; hitY: boolean } {
  const best = { x: { d: Infinity, at: 0, o: null as Box | null }, y: { d: Infinity, at: 0, o: null as Box | null } };
  const xs = (b: Box) => [b.x, b.x + b.w / 2, b.x + b.w];
  const ys = (b: Box) => [b.y, b.y + b.h / 2, b.y + b.h];
  const [mx, my] = [xs(moving), ys(moving)];
  for (const o of others) {
    for (const [i, a] of xs(o).entries()) for (const [j, m] of mx.entries()) if ((i === 1) === (j === 1) && Math.abs(a - m) < Math.abs(best.x.d)) best.x = { d: a - m, at: a, o };
    for (const [i, a] of ys(o).entries()) for (const [j, m] of my.entries()) if ((i === 1) === (j === 1) && Math.abs(a - m) < Math.abs(best.y.d)) best.y = { d: a - m, at: a, o };
  }
  const hitX = Math.abs(best.x.d) <= reach;
  const hitY = Math.abs(best.y.d) <= reach;
  const [dx, dy] = [hitX ? best.x.d : 0, hitY ? best.y.d : 0];
  const now = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: Overlay['guides'] = [];
  if (hitX) {
    const o = best.x.o!;
    guides.push({ x1: best.x.at, x2: best.x.at, y1: Math.min(o.y, now.y) - 8, y2: Math.max(o.y + o.h, now.y + now.h) + 8 });
  }
  if (hitY) {
    const o = best.y.o!;
    guides.push({ y1: best.y.at, y2: best.y.at, x1: Math.min(o.x, now.x) - 8, x2: Math.max(o.x + o.w, now.x + now.w) + 8 });
  }
  return { dx, dy, guides, hitX, hitY };
}

/* ------------------------------------------------------------------ the canvas */

export function Canvas() {
  const studio = useStudio();
  const root = useRef<HTMLDivElement>(null);
  const view = useFlowState((s) => s.view);
  const tool = useFlowState((s) => s.tool);
  const grid = useFlowState((s) => s.grid);
  const present = useFlowState((s) => s.present);
  const editing = useFlowState((s) => s.editing);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [over, setOver] = useState<Overlay>(CLEAR);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [fonts, setFonts] = useState(fontGeneration());
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  /** The size the view was last set for. */
  const seen = useRef({ w: 0, h: 0 });

  const local = useCallback((e: { clientX: number; clientY: number }): Pt => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }, []);
  const toFlow = useCallback((p: Pt): Pt => {
    const v = studio.get().view;
    return { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k };
  }, [studio]);
  const zoomAt = useCallback((p: Pt, k: number) => {
    const v = studio.get().view;
    const next = Math.min(MAX_K, Math.max(MIN_K, k));
    studio.set({ view: { k: next, x: p.x - ((p.x - v.x) * next) / v.k, y: p.y - ((p.y - v.y) * next) / v.k } });
  }, [studio]);

  useLayoutEffect(() => {
    const el = root.current!;
    seen.current = { w: el.clientWidth, h: el.clientHeight };
    setSize(seen.current);
    const measure = () => {
      const now = { w: el.clientWidth, h: el.clientHeight };
      // A panel opened or closed: what was in the middle stays in the middle.
      const v = studio.get().view;
      const last = seen.current;
      if (last.w && now.w) studio.set({ view: { ...v, x: v.x + (now.w - last.w) / 2, y: v.y + (now.h - last.h) / 2 } });
      seen.current = now;
      setSize(now);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const useFonts = () => {
      const s = getComputedStyle(el);
      if (setMeasureFonts(s.fontFamily, s.getPropertyValue('--app-font-mono').trim() || 'ui-monospace, Menlo, Consolas, monospace')) setFonts(fontGeneration());
    };
    useFonts();
    // A web font or another design theme changes every width.
    const again = () => {
      setMeasureFonts('', '');
      useFonts();
    };
    document.fonts?.addEventListener?.('loadingdone', again);
    const mo = new MutationObserver(() => requestAnimationFrame(useFonts));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-design', 'class', 'style'] });
    return () => {
      ro.disconnect();
      mo.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', again);
    };
  }, [studio]);

  useEffect(() => {
    studio.fit = (ids) => {
      const el = root.current;
      if (!el) return;
      const { flow, hidden } = studio.get();
      const b = ids ? union([...ids].map((id) => boxOf(flow, id)).filter((x): x is Box => !!x)) : sceneBounds(scene(flow, hidden), flow);
      const [w, h] = [el.clientWidth, el.clientHeight];
      seen.current = { w, h };
      if (!b) return studio.set({ view: { x: w / 2, y: h / 2, k: 1 } });
      const pad = Math.min(56, w * 0.06);
      const k = Math.min(MAX_K, Math.max(MIN_K, Math.min((w - pad * 2) / b.w, (h - pad * 2) / b.h, ids ? 1.1 : 1.15)));
      studio.set({ view: { k, x: w / 2 - (b.x + b.w / 2) * k, y: h / 2 - (b.y + b.h / 2) * k } });
    };
    studio.zoomTo = (k) => zoomAt({ x: root.current!.clientWidth / 2, y: root.current!.clientHeight / 2 }, k);
    studio.centre = () => toFlow({ x: root.current!.clientWidth / 2, y: root.current!.clientHeight / 2 });
    studio.fit();
  }, [studio, zoomAt, toFlow]);

  // React listens to wheel passively, and the page must not scroll or zoom.
  useEffect(() => {
    const el = root.current!;
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.fs-inline')) return;
      e.preventDefault();
      const line = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const v = studio.get().view;
      if (e.shiftKey && !e.ctrlKey) {
        const d = (e.deltaX || e.deltaY) * line;
        studio.set({ view: { ...v, x: v.x - d } });
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && !e.ctrlKey) {
        studio.set({ view: { ...v, x: v.x - e.deltaX * line } });
      } else {
        // A trackpad pinch arrives as a wheel with Ctrl held, in much smaller steps.
        const speed = e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.0016;
        zoomAt(local(e), v.k * Math.exp(-Math.max(-240, Math.min(240, e.deltaY * line)) * speed));
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [studio, zoomAt, local]);

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target) || (e.target instanceof HTMLElement && e.target.closest('button,a,[role="dialog"]'))) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    const off = () => setSpace(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, []);

  const hitAt = (e: { clientX: number; clientY: number }) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>('[data-hit]');
    return el && root.current!.contains(el) ? { kind: el.dataset.hit!, id: el.dataset.id!, handle: el.dataset.handle as Handle | undefined } : null;
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('.fs-inline')) return;
    const s = studio.get();
    const at = local(e);
    if (s.editing) (document.activeElement as HTMLElement | null)?.blur?.();
    root.current!.focus({ preventScroll: true });
    // A press sent by Sundial's shortcuts on screen has no pointer to capture.
    if (e.nativeEvent.isTrusted) root.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size === 2) {
      studio.cancel();
      setOver(CLEAR);
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: s.view };
      return;
    }
    if (e.button === 2) return;
    const hit = hitAt(e);
    const pan = (click: ID | null) => {
      gesture.current = { kind: 'pan', at, view: s.view, moved: false, click };
      setPanning(true);
    };
    if (space || e.button === 1) return pan(null);
    if (hit?.kind === 'fold') return fold(hit.id);
    if (s.present) return pan(hit && (hit.kind === 'node' || hit.kind === 'edge') ? hit.id : null);
    if (hit?.kind === 'port') {
      gesture.current = { kind: 'link', port: hit.id };
      return;
    }
    if (hit?.kind === 'resize') {
      gesture.current = { kind: 'resize', id: hit.id, handle: hit.handle!, from: toFlow(at), box: boxOf(s.flow, hit.id)! };
      studio.hold('Resize');
      return;
    }
    if (hit && (hit.kind === 'node' || hit.kind === 'frame')) {
      const was = s.selection.has(hit.id);
      const next = new Set(s.selection);
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        if (was) next.delete(hit.id);
        else next.add(hit.id);
        studio.select(next);
        if (was) return;
      } else if (!was) studio.select([hit.id]);
      gesture.current = { kind: 'move', from: toFlow(at), ids: topmost(s.flow, was || e.shiftKey ? next : [hit.id]), lead: hit.id, started: false, clickOnly: was && !e.shiftKey ? hit.id : null };
      return;
    }
    if (hit?.kind === 'edge') {
      const next = new Set(e.shiftKey ? s.selection : []);
      if (e.shiftKey && next.has(hit.id)) next.delete(hit.id);
      else next.add(hit.id);
      return studio.select(next);
    }
    const inside = hit?.kind === 'inside' ? hit.id : null;
    if (e.shiftKey || s.tool === 'marquee') {
      gesture.current = { kind: 'marquee', from: toFlow(at), keep: e.shiftKey ? s.selection : new Set(), click: inside };
      return;
    }
    pan(inside);
  };

  const fold = (id: ID) => {
    const g = studio.get().flow.groups[id];
    if (g) studio.update(g.collapsed ? 'Open group' : 'Fold group', (f) => patchGroup(f, id, { collapsed: !g.collapsed }));
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const at = local(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, at);
    const g = gesture.current;
    if (!g) return;
    const s = studio.get();
    const p = toFlow(at);
    const free = e.altKey;
    switch (g.kind) {
      case 'pinch': {
        const [a, b] = [...pointers.current.values()];
        if (!b) return;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const k = Math.min(MAX_K, Math.max(MIN_K, (g.view.k * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
        studio.set({ view: { k, x: mid.x - ((g.mid.x - g.view.x) * k) / g.view.k, y: mid.y - ((g.mid.y - g.view.y) * k) / g.view.k } });
        return;
      }
      case 'pan': {
        const [dx, dy] = [at.x - g.at.x, at.y - g.at.y];
        if (!g.moved && Math.hypot(dx, dy) < 4) return;
        g.moved = true;
        studio.set({ view: { ...g.view, x: g.view.x + dx, y: g.view.y + dy } });
        return;
      }
      case 'marquee': {
        const b = { x: Math.min(g.from.x, p.x), y: Math.min(g.from.y, p.y), w: Math.abs(p.x - g.from.x), h: Math.abs(p.y - g.from.y) };
        if (Math.max(b.w, b.h) * s.view.k < 4) return;
        const sc = scene(s.flow, s.hidden);
        const inside = (x: Box) => x.x >= b.x && x.y >= b.y && x.x + x.w <= b.x + b.w && x.y + x.h <= b.y + b.h;
        const ids = [...sc.nodes.filter((n) => overlaps(nodeBox(s.flow, n), b)), ...sc.cards.filter((c) => overlaps(groupBox(c), b)), ...sc.frames.filter((c) => inside(groupBox(c)))].map((x) => x.id);
        g.click = null;
        studio.select([...g.keep, ...ids]);
        setOver({ ...CLEAR, marquee: b });
        return;
      }
      case 'move': {
        const raw = { x: p.x - g.from.x, y: p.y - g.from.y };
        if (!g.started) {
          if (Math.hypot(raw.x, raw.y) * s.view.k < 4) return;
          g.started = true;
          studio.hold('Move');
        }
        studio.preview((f) => {
          const what = movable(f, g.ids);
          const start = union(g.ids.map((id) => boxOf(f, id)!))!;
          let [dx, dy] = [raw.x, raw.y];
          let guides: Overlay['guides'] = [];
          let [hitX, hitY] = [false, false];
          if (s.guides && !free) {
            const sc = scene(f, s.hidden);
            const near = { x: start.x + dx - 1200, y: start.y + dy - 900, w: start.w + 2400, h: start.h + 1800 };
            const others = [...sc.nodes.filter((n) => !what.nodes.has(n.id)).map((n) => nodeBox(f, n)), ...[...sc.cards, ...sc.frames].filter((x) => !what.groups.has(x.id)).map(groupBox)].filter((o) => overlaps(o, near));
            const r = alignTo({ ...start, x: start.x + dx, y: start.y + dy }, others, 6 / s.view.k);
            dx += r.dx;
            dy += r.dy;
            ({ guides, hitX, hitY } = r);
          }
          if (s.snap && !free) {
            const lead = boxOf(f, g.lead) ?? start;
            if (!hitX) dx = snap(lead.x + dx) - lead.x;
            if (!hitY) dy = snap(lead.y + dy) - lead.y;
          }
          const lead = boxOf(f, g.lead) ?? start;
          const home = groupAt(f, { x: lead.x + dx + lead.w / 2, y: lead.y + dy + lead.h / 2 }, what.groups);
          const was = f.nodes[g.lead]?.groupId ?? f.groups[g.lead]?.parentId ?? null;
          setOver({ ...CLEAR, guides, target: home && home.id !== was ? home.id : null });
          return moveBy(f, what, dx, dy);
        });
        return;
      }
      case 'resize': {
        const h = g.handle;
        const by = (v: number) => (s.snap && !free ? snap(v) : Math.round(v));
        const b = { ...g.box };
        const isNode = !!s.flow.nodes[g.id];
        const [minW, minH] = isNode ? [MIN_W, 40] : [160, GROUP_HEAD + 30];
        if (h.includes('e')) b.w = Math.max(minW, by(g.box.x + g.box.w + p.x - g.from.x) - b.x);
        if (h.includes('s')) b.h = Math.max(minH, by(g.box.y + g.box.h + p.y - g.from.y) - b.y);
        if (h.includes('w')) {
          const x = Math.min(by(g.box.x + p.x - g.from.x), g.box.x + g.box.w - minW);
          b.w = g.box.x + g.box.w - x;
          b.x = x;
        }
        if (h.includes('n')) {
          const y = Math.min(by(g.box.y + p.y - g.from.y), g.box.y + g.box.h - minH);
          b.h = g.box.y + g.box.h - y;
          b.y = y;
        }
        studio.preview((f) => (isNode ? patchNodes(f, [g.id], b) : patchGroup(f, g.id, b)));
        return;
      }
      case 'link': {
        const port = s.flow.ports[g.port];
        const from = portPoint(s.flow, port);
        const hit = hitAt(e);
        const good = hit && ((hit.kind === 'port' && s.flow.ports[hit.id].nodeId !== port.nodeId) || (hit.kind === 'node' && s.flow.nodes[hit.id] && hit.id !== port.nodeId));
        const point: Box = { ...p, w: 0, h: 0 };
        const side = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
        const shape = route({ box: nodeBox(s.flow, s.flow.nodes[port.nodeId]), side: port.side, at: from }, { box: point, side: side[port.side], at: p }, 'bezier', 0);
        setOver({ ...CLEAR, link: { d: shape.d, over: good ? hit!.id : null } });
      }
    }
  };

  const finish = (e: RPointerEvent<HTMLDivElement>, cancelled = false) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    gesture.current = null;
    setPanning(false);
    setOver(CLEAR);
    if (!g) return;
    if (cancelled) return studio.cancel();
    const s = studio.get();
    switch (g.kind) {
      case 'pinch': {
        // One finger is left: carry on as a pan.
        const [rest] = pointers.current.values();
        if (rest) gesture.current = { kind: 'pan', at: rest, view: s.view, moved: true, click: null };
        return;
      }
      case 'pan':
        if (!g.moved) studio.select(g.click ? [g.click] : []);
        return;
      case 'marquee':
        if (g.click) studio.select([g.click]);
        else if (!s.selection.size || s.selection === g.keep) studio.select(g.keep);
        return;
      case 'move':
        if (g.started) studio.drop((f) => reparent(f, g.ids));
        else if (g.clickOnly) studio.select([g.clickOnly]);
        return;
      case 'resize':
        return studio.drop();
      case 'link': {
        const from = s.flow.ports[g.port];
        const hit = hitAt(e);
        const at = toFlow(local(e));
        if (hit?.kind === 'port') {
          const to = s.flow.ports[hit.id];
          if (to.nodeId === from.nodeId) return;
          return studio.update('Connect', (f) => {
            if (from.dir === to.dir) return connectToNode(f, from.id, to.nodeId).flow;
            return connect(f, from.dir === 'out' ? from.id : to.id, from.dir === 'out' ? to.id : from.id).flow;
          });
        }
        if (hit?.kind === 'node' && s.flow.nodes[hit.id]) {
          if (hit.id !== from.nodeId) studio.update('Connect', (f) => connectToNode(f, from.id, hit.id).flow);
          return;
        }
        // Let go on empty canvas: a new step, already connected and ready to be named.
        const start = portPoint(s.flow, from);
        if (Math.hypot(at.x - start.x, at.y - start.y) * s.view.k < 24) return;
        const n = makeNode('process', at, { title: '' });
        const pos = { x: from.side === 'left' ? at.x - n.w : from.side === 'right' ? at.x : at.x - n.w / 2, y: from.side === 'top' ? at.y - 64 : from.side === 'bottom' ? at.y : at.y - 32 };
        n.x = s.snap ? snap(pos.x) : pos.x;
        n.y = s.snap ? snap(pos.y) : pos.y;
        studio.update('Add step', (f) => reparent(connectToNode(addNode(f, n), from.id, n.id).flow, [n.id]), { select: [n.id] });
        studio.set({ editing: n.id });
      }
    }
  };

  const onDouble = (e: React.MouseEvent) => {
    if (studio.get().present || (e.target as Element).closest('.fs-inline')) return;
    const hit = hitAt(e);
    if (hit?.kind === 'port' || hit?.kind === 'resize' || hit?.kind === 'fold') return;
    if (hit && hit.kind !== 'inside') return studio.set({ editing: hit.id });
    const at = toFlow(local(e));
    addStep('process', { x: at.x - 112, y: at.y - 32 }, true);
  };

  const addStep = (type: NodeType, at: Pt, edit: boolean) => {
    const s = studio.get();
    const n = makeNode(type, { x: s.snap ? snap(at.x) : at.x, y: s.snap ? snap(at.y) : at.y }, edit ? { title: '' } : {});
    studio.update('Add step', (f) => reparent(addNode(f, n), [n.id]), { select: [n.id] });
    if (edit) studio.set({ editing: n.id });
  };

  const step = GRID * view.k * (view.k < 0.5 ? 4 : view.k < 0.9 ? 2 : 1);
  return (
    <div
      ref={root}
      className={`fs-canvas${space || panning ? ' fs-pan' : ''}${tool === 'marquee' ? ' fs-cross' : ''}${over.link ? ' fs-linking' : ''}`}
      tabIndex={0}
      role="application"
      aria-label="Flowchart canvas"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => finish(e)}
      onPointerCancel={(e) => finish(e, true)}
      onDoubleClick={onDouble}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        const type = e.dataTransfer.getData(DRAG_TYPE) as NodeType;
        if (!NODE_TYPES.includes(type)) return;
        e.preventDefault();
        const at = toFlow(local(e));
        addStep(type, { x: at.x - 112, y: at.y - 20 }, false);
      }}
    >
      <svg width={size.w} height={size.h} className="fs-svg">
        {grid !== 'off' && !present && (
          <>
            <defs>
              <pattern id="fs-grid" width={step} height={step} patternUnits="userSpaceOnUse" x={view.x % step} y={view.y % step}>
                {grid === 'dots' ? <circle cx={1} cy={1} r={1} className="fs-dot" /> : <path d={`M${step} 0H0V${step}`} fill="none" className="fs-rule" />}
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#fs-grid)" pointerEvents="none" />
          </>
        )}
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <SceneLayer target={over.target ?? null} fonts={fonts} />
          {over.link && <LinkLine {...over.link} />}
          {over.guides.map((g, i) => <line key={i} {...g} className="fs-align" strokeWidth={1 / view.k} />)}
          {over.marquee && <rect x={over.marquee.x} y={over.marquee.y} width={over.marquee.w} height={over.marquee.h} className="fs-marquee" strokeWidth={1 / view.k} />}
        </g>
      </svg>
      {editing && <InlineEditor key={editing} id={editing} />}
    </div>
  );
}

function LinkLine({ d, over }: { d: string; over: ID | null }) {
  const flow = useFlowState((s) => s.flow);
  const b = over ? boxOf(flow, flow.ports[over]?.nodeId ?? over) : null;
  return (
    <g pointerEvents="none">
      {b && <rect x={b.x - 3} y={b.y - 3} width={b.w + 6} height={b.h + 6} rx={11} fill="none" className="fs-ring" style={{ stroke: 'var(--primary)' }} />}
      <path d={d} fill="none" style={{ stroke: 'var(--primary)', strokeWidth: 2, strokeDasharray: over ? undefined : '5 4' }} />
    </g>
  );
}

/** Rename a step, group or arrow right where it is. */
function InlineEditor({ id }: { id: ID }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const hidden = useFlowState((s) => s.hidden);
  const view = useFlowState((s) => s.view);
  const n = flow.nodes[id];
  const g = flow.groups[id];
  const e = flow.edges[id];
  const [text, setText] = useState(n?.title ?? g?.title ?? e?.label ?? '');
  const done = useRef(false);
  const shape = e && scene(flow, hidden).edges.find((x) => x.edge.id === id);
  const b = n ? { x: n.x + 6, y: n.y + 28, w: n.w - 12 } : g ? { x: g.x + 26, y: g.y + 4, w: Math.min((g.collapsed ? CARD.w : g.w) - 34, 320) } : shape ? { x: shape.mid.x - 80, y: shape.mid.y - 13, w: 160 } : null;
  if (!b) return null;
  const close = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const t = text.trim();
    if (keep) {
      if (n && (t || !n.title) && t !== n.title) studio.update('Rename step', (f) => patchNodes(f, [id], { title: t || 'Untitled' }));
      else if (n && !n.title) studio.update('Rename step', (f) => patchNodes(f, [id], { title: 'Untitled' }));
      if (g && t && t !== g.title) studio.update('Rename group', (f) => patchGroup(f, id, { title: t }));
      if (e && t !== e.label) studio.update('Label arrow', (f) => patchEdges(f, [id], { label: t }));
    } else if (n && !n.title) studio.update('Rename step', (f) => patchNodes(f, [id], { title: 'Untitled' }));
    studio.set({ editing: null });
    document.querySelector<HTMLElement>('.fs-canvas')?.focus({ preventScroll: true });
  };
  return (
    <textarea
      className="fs-inline"
      autoFocus
      rows={1}
      aria-label={e ? 'Arrow label' : 'Name'}
      placeholder={e ? 'Label' : 'Name this step'}
      value={text}
      onFocus={(ev) => ev.target.select()}
      onChange={(ev) => setText(ev.target.value.replace(/\n/g, ' '))}
      onBlur={() => close(true)}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.nativeEvent.isComposing) return;
        if (ev.key === 'Enter' || ev.key === 'Tab') {
          ev.preventDefault();
          close(true);
        } else if (ev.key === 'Escape') close(false);
      }}
      style={{ left: view.x + b.x * view.k, top: view.y + b.y * view.k, width: Math.max(120, b.w * view.k), fontSize: Math.max(12, (e ? 11 : 13.5) * view.k) }}
    />
  );
}

/* ------------------------------------------------------------------ minimap */

export function Minimap() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const hidden = useFlowState((s) => s.hidden);
  const view = useFlowState((s) => s.view);
  const ref = useRef<SVGSVGElement>(null);
  const [W, H] = [180, 112];
  const sc = scene(flow, hidden);
  const el = document.querySelector('.fs-canvas');
  const see: Box = { x: -view.x / view.k, y: -view.y / view.k, w: (el?.clientWidth ?? 800) / view.k, h: (el?.clientHeight ?? 600) / view.k };
  const all = sceneBounds(sc, flow) ?? see;
  const b = { x: all.x - all.w * 0.08 - 40, y: all.y - all.h * 0.08 - 40, w: all.w * 1.16 + 80, h: all.h * 1.16 + 80 };
  const k = Math.min(W / b.w, H / b.h);
  const go = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left - (W - b.w * k) / 2) / k + b.x;
    const y = (e.clientY - r.top - (H - b.h * k) / 2) / k + b.y;
    studio.set({ view: { ...view, x: (see.w / 2 - x) * view.k, y: (see.h / 2 - y) * view.k } });
  };
  const rect = (x: Box, id: ID, style: React.CSSProperties) => <rect key={id} x={x.x} y={x.y} width={x.w} height={x.h} rx={6} style={style} />;
  return (
    <svg
      ref={ref} width={W} height={H} viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} className="fs-minimap" role="img" aria-label="Map of the whole flowchart"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }}
      onPointerMove={(e) => e.buttons === 1 && go(e)}
    >
      {sc.frames.map((g) => rect(groupBox(g), g.id, { fill: 'var(--muted)', stroke: 'var(--border)', strokeWidth: 1 / k }))}
      {[...sc.nodes.map((n) => rect(nodeBox(flow, n), n.id, { fill: 'var(--muted-foreground)', opacity: 0.55 })), ...sc.cards.map((g) => rect(groupBox(g), g.id, { fill: 'var(--muted-foreground)', opacity: 0.8 }))]}
      <rect x={see.x} y={see.y} width={see.w} height={see.h} style={{ fill: 'color-mix(in srgb, var(--primary) 10%, transparent)', stroke: 'var(--primary)', strokeWidth: 1.5 / k }} />
    </svg>
  );
}
