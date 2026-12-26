/** What is visible and where: collapsed groups fold their steps away and take over their arrows. */
import { depth, hiddenBy } from './graph';
import { groupBox, nodeBox, portPoint, union } from './measure';
import type { Box, Category, FlowContent, FlowEdge, FlowGroup, FlowNode, ID, Pt, Side } from './types';
import { values } from './types';

export interface EdgeShape {
  edge: FlowEdge;
  /** The step, or the collapsed group standing in for it. */
  from: ID;
  to: ID;
  d: string;
  start: Pt;
  end: Pt;
  /** Which way each arrow head points, in degrees. */
  startAngle: number;
  endAngle: number;
  mid: Pt;
}

export interface Scene {
  frames: FlowGroup[];
  cards: FlowGroup[];
  nodes: FlowNode[];
  edges: EdgeShape[];
}

const cache = new WeakMap<FlowContent, { hidden: ReadonlySet<Category>; scene: Scene }>();
const NONE: ReadonlySet<Category> = new Set();

export function scene(flow: FlowContent, hidden: ReadonlySet<Category> = NONE): Scene {
  const hit = cache.get(flow);
  if (hit && hit.hidden === hidden) return hit.scene;
  const cover = new Map<ID | null, FlowGroup | null>([[null, null]]);
  const covering = (parentId: ID | null) => {
    if (!cover.has(parentId)) cover.set(parentId, hiddenBy(flow, parentId));
    return cover.get(parentId)!;
  };
  const groups = values(flow.groups).filter((g) => !covering(g.parentId));
  const s: Scene = {
    frames: groups.filter((g) => !g.collapsed).sort((a, b) => depth(flow, a) - depth(flow, b)),
    cards: groups.filter((g) => g.collapsed),
    nodes: values(flow.nodes).filter((n) => !covering(n.groupId)),
    edges: [],
  };

  interface End { id: ID; box: Box; port: string; side: Side; at: Pt | null }
  const live: { edge: FlowEdge; a: End; b: End }[] = [];
  const end = (nodeId: ID, portId: ID, out: boolean): End | null => {
    const n = flow.nodes[nodeId];
    const p = flow.ports[portId];
    if (!n || !p) return null;
    const g = covering(n.groupId);
    if (g) return { id: g.id, box: groupBox(g), port: g.id, side: out ? 'right' : 'left', at: null };
    return { id: n.id, box: nodeBox(flow, n), port: p.id, side: p.side, at: portPoint(flow, p) };
  };
  for (const edge of values(flow.edges)) {
    if (hidden.has(edge.category)) continue;
    const a = end(edge.from, edge.fromPort, true);
    const b = end(edge.to, edge.toPort, false);
    if (!a || !b || (a.id === b.id && !a.at)) continue;
    live.push({ edge, a, b });
  }

  // A collapsed group's edge faces whatever is at the other end; its arrows share the sides evenly.
  const onCard = new Map<string, End[]>();
  for (const { a, b } of live) {
    for (const [me, other] of [[a, b], [b, a]] as const) {
      if (me.at) continue;
      const dx = other.box.x + other.box.w / 2 - (me.box.x + me.box.w / 2);
      const dy = other.box.y + other.box.h / 2 - (me.box.y + me.box.h / 2);
      me.side = Math.abs(dx) * me.box.h >= Math.abs(dy) * me.box.w ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
      const k = `${me.id}|${me.side}`;
      (onCard.get(k) ?? onCard.set(k, []).get(k)!).push(me);
    }
  }
  for (const ends of onCard.values()) {
    ends.forEach((me, i) => {
      const t = (i + 1) / (ends.length + 1);
      const { x, y, w, h } = me.box;
      me.at = me.side === 'left' ? { x, y: y + h * t } : me.side === 'right' ? { x: x + w, y: y + h * t } : me.side === 'top' ? { x: x + w * t, y } : { x: x + w * t, y: y + h };
    });
  }

  // Arrows between the same two things fan out, so none hides another.
  const lanes = new Map<string, number>();
  const pairKey = (x: (typeof live)[number]) => [x.a.id, x.b.id].sort().join('|');
  for (const x of live) lanes.set(pairKey(x), (lanes.get(pairKey(x)) ?? 0) + 1);
  const used = new Map<string, number>();
  for (const x of live) {
    const k = pairKey(x);
    const i = used.get(k) ?? 0;
    used.set(k, i + 1);
    const lane = (i - (lanes.get(k)! - 1) / 2);
    const via = x.edge.via && x.a.id === x.edge.from && x.b.id === x.edge.to ? x.edge.via : [];
    s.edges.push({ edge: x.edge, from: x.a.id, to: x.b.id, ...route(x.a, x.b, x.edge.routing, lane, via) });
  }
  cache.set(flow, { hidden, scene: s });
  return s;
}

const OUT: Record<Side, Pt> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };
const r1 = (v: number) => Math.round(v * 10) / 10;
const pt = (p: Pt) => `${r1(p.x)} ${r1(p.y)}`;
const angle = (from: Pt, to: Pt) => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

type RouteEnd = { box: Box; side: Side; at: Pt | null };
type Shape = Omit<EdgeShape, 'edge' | 'from' | 'to'>;

export function route(a: RouteEnd, b: RouteEnd, routing: FlowEdge['routing'], lane: number, via: Pt[] = []): Shape {
  const [oa, ob] = [OUT[a.side], OUT[b.side]];
  let start = a.at!;
  let end = b.at!;
  if (routing !== 'bezier' && lane) {
    // Straight and elbow arrows leave side by side.
    const step = lane * 9;
    start = { x: start.x + (oa.y ? step : 0), y: start.y + (oa.x ? step : 0) };
    end = { x: end.x + (ob.y ? step : 0), y: end.y + (ob.x ? step : 0) };
  }
  if (routing === 'straight') return poly([start, ...via, end], 0);
  if (routing === 'orthogonal') return poly(elbow(start, oa, end, ob, lane, via, a.box, b.box), 8);
  if (via.length < 2) {
    const around = loop(start, oa, end, ob, lane, a.box, b.box, via[0]);
    if (around) return around;
  }
  return curve(start, oa, end, ob, lane, via);
}

/** An arrow going back goes round the steps at its ends instead of behind them, level with `through` if it has one. */
function loop(start: Pt, oa: Pt, end: Pt, ob: Pt, lane: number, abox: Box, bbox: Box, through?: Pt): Shape | null {
  const across = oa.x !== 0;
  if (oa.x !== -ob.x || oa.y !== -ob.y) return null;
  const dir = across ? oa.x : oa.y;
  if ((across ? end.x - start.x : end.y - start.y) * dir > -40) return null;
  const m = (through ? (across ? through.y : through.x) : across ? between(abox.y, abox.h, bbox.y, bbox.h) : between(abox.x, abox.w, bbox.x, bbox.w)) + lane * 16;
  const at = (along: number, over: number): Pt => (across ? { x: along, y: over } : { x: over, y: along });
  const [s, e] = across ? [start.x, end.x] : [start.y, end.y];
  const reach = (from: number) => dir * Math.max(26, Math.min(60, Math.abs(m - from) * 0.75));
  const [r1s, r1e] = [reach(across ? start.y : start.x), reach(across ? end.y : end.x)];
  const c = (p: Pt, q: Pt, z: Pt) => `C${pt(p)} ${pt(q)} ${pt(z)}`;
  const d = `M${pt(start)}${c(at(s + r1s, across ? start.y : start.x), at(s + r1s, m), at(s, m))}L${pt(at(e, m))}${c(at(e - r1e, m), at(e - r1e, across ? end.y : end.x), end)}`;
  const deg = (o: Pt) => (Math.atan2(-o.y, -o.x) * 180) / Math.PI;
  return { d, start, end, startAngle: deg(oa), endAngle: deg(ob), mid: at((s + e) / 2, m) };
}

function poly(pts: Pt[], radius: number): Shape {
  const p = pts.filter((q, i) => !i || Math.abs(q.x - pts[i - 1].x) > 0.1 || Math.abs(q.y - pts[i - 1].y) > 0.1);
  if (p.length < 2) p.push({ x: p[0].x + 1, y: p[0].y });
  let d = `M${pt(p[0])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [u, v, w] = [p[i - 1], p[i], p[i + 1]];
    const l1 = Math.hypot(v.x - u.x, v.y - u.y);
    const l2 = Math.hypot(w.x - v.x, w.y - v.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    if (r < 0.5) d += `L${pt(v)}`;
    else d += `L${pt({ x: v.x + ((u.x - v.x) * r) / l1, y: v.y + ((u.y - v.y) * r) / l1 })}Q${pt(v)} ${pt({ x: v.x + ((w.x - v.x) * r) / l2, y: v.y + ((w.y - v.y) * r) / l2 })}`;
  }
  d += `L${pt(p[p.length - 1])}`;
  // The label goes in the middle of the longest stretch.
  let best = 1;
  const len = (i: number) => Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  for (let i = 2; i < p.length; i++) if (len(i) > len(best) + 1) best = i;
  return {
    d,
    start: p[0],
    end: p[p.length - 1],
    startAngle: angle(p[1], p[0]),
    endAngle: angle(p[p.length - 2], p[p.length - 1]),
    mid: { x: (p[best].x + p[best - 1].x) / 2, y: (p[best].y + p[best - 1].y) / 2 },
  };
}

const STUB = 22;

function elbow(start: Pt, oa: Pt, end: Pt, ob: Pt, lane: number, via: Pt[], abox: Box, bbox: Box): Pt[] {
  const s = { x: start.x + oa.x * STUB, y: start.y + oa.y * STUB };
  const e = { x: end.x + ob.x * STUB, y: end.y + ob.y * STUB };
  const shift = lane * 14;
  const out: Pt[] = [start];
  if (via.length > 1) {
    // Keep to the tidy-up's own lines: along the flow, across it, and along again.
    let at = start;
    for (const v of [...via, end]) {
      if (oa.x) {
        const m = (at.x + v.x) / 2 + shift;
        out.push({ x: m, y: at.y }, { x: m, y: v.y }, v);
      } else {
        const m = (at.y + v.y) / 2 + shift;
        out.push({ x: at.x, y: m }, { x: v.x, y: m }, v);
      }
      at = v;
    }
    return out;
  }
  if (oa.x && ob.x) {
    const ahead = oa.x > 0 ? e.x >= s.x : e.x <= s.x;
    if (oa.x === -ob.x && ahead) {
      const m = (s.x + e.x) / 2 + shift;
      out.push({ x: m, y: start.y }, { x: m, y: end.y });
    } else if (oa.x === ob.x) {
      const m = (oa.x > 0 ? Math.max(s.x, e.x) : Math.min(s.x, e.x)) + Math.abs(shift) * oa.x;
      out.push({ x: m, y: start.y }, { x: m, y: end.y });
    } else {
      const m = (via[0]?.y ?? between(abox.y, abox.h, bbox.y, bbox.h)) + shift;
      out.push({ x: s.x, y: start.y }, { x: s.x, y: m }, { x: e.x, y: m }, { x: e.x, y: end.y });
    }
  } else if (oa.y && ob.y) {
    const ahead = oa.y > 0 ? e.y >= s.y : e.y <= s.y;
    if (oa.y === -ob.y && ahead) {
      const m = (s.y + e.y) / 2 + shift;
      out.push({ x: start.x, y: m }, { x: end.x, y: m });
    } else if (oa.y === ob.y) {
      const m = (oa.y > 0 ? Math.max(s.y, e.y) : Math.min(s.y, e.y)) + Math.abs(shift) * oa.y;
      out.push({ x: start.x, y: m }, { x: end.x, y: m });
    } else {
      const m = (via[0]?.x ?? between(abox.x, abox.w, bbox.x, bbox.w)) + shift;
      out.push({ x: start.x, y: s.y }, { x: m, y: s.y }, { x: m, y: e.y }, { x: end.x, y: e.y });
    }
  } else if (oa.x) {
    const direct = (e.x - s.x) * oa.x >= 0 && (s.y - e.y) * ob.y >= 0;
    if (direct) out.push({ x: end.x, y: start.y });
    else out.push({ x: s.x, y: start.y }, { x: s.x, y: e.y }, { x: end.x, y: e.y });
  } else {
    const direct = (e.y - s.y) * oa.y >= 0 && (s.x - e.x) * ob.x >= 0;
    if (direct) out.push({ x: start.x, y: end.y });
    else out.push({ x: start.x, y: s.y }, { x: e.x, y: s.y }, { x: e.x, y: end.y });
  }
  out.push(end);
  return out;
}

/** The middle of the gap between two spans, or past both when they overlap. */
function between(a: number, al: number, b: number, bl: number): number {
  if (a + al <= b) return (a + al + b) / 2;
  if (b + bl <= a) return (b + bl + a) / 2;
  return Math.max(a + al, b + bl) + STUB;
}

function curve(start: Pt, oa: Pt, end: Pt, ob: Pt, lane: number, via: Pt[]): Shape {
  const len = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const nrm = { x: -(end.y - start.y) / len, y: (end.x - start.x) / len };
  // A curve bows to its own left, so one going the other way needs the other sign.
  const bow = lane * 34 * (start.x < end.x || (start.x === end.x && start.y < end.y) ? 1 : -1);
  const pts = [start, ...via, end];
  let d = `M${pt(start)}`;
  let mid = start;
  const flow = oa;
  for (let i = 1; i < pts.length; i++) {
    const [p, q] = [pts[i - 1], pts[i]];
    const u = i === 1 ? oa : flow;
    const v = i === pts.length - 1 ? ob : { x: -flow.x, y: -flow.y };
    // Backwards arrows need a wider loop to be seen leaving and arriving.
    const ahead = (q.x - p.x) * u.x + (q.y - p.y) * u.y;
    const dist = Math.hypot(q.x - p.x, q.y - p.y);
    const reach = ahead > 0 ? Math.max(18, Math.min(dist * 0.45, 160)) : Math.min(60 + dist * 0.3, 220);
    const b = via.length ? { x: 0, y: 0 } : { x: nrm.x * bow, y: nrm.y * bow };
    const c1 = { x: p.x + u.x * reach + b.x, y: p.y + u.y * reach + b.y };
    const c2 = { x: q.x + v.x * reach + b.x, y: q.y + v.y * reach + b.y };
    d += `C${pt(c1)} ${pt(c2)} ${pt(q)}`;
    if (i === Math.ceil((pts.length - 1) / 2)) mid = { x: (p.x + 3 * c1.x + 3 * c2.x + q.x) / 8, y: (p.y + 3 * c1.y + 3 * c2.y + q.y) / 8 };
  }
  const deg = (o: Pt) => (Math.atan2(-o.y, -o.x) * 180) / Math.PI;
  return { d, start, end, startAngle: deg(oa), endAngle: deg(ob), mid };
}

export function sceneBounds(s: Scene, flow: FlowContent): Box | null {
  const boxes = [...s.frames.map(groupBox), ...s.cards.map(groupBox), ...s.nodes.map((n) => nodeBox(flow, n))];
  for (const e of s.edges) boxes.push({ x: e.mid.x - 30, y: e.mid.y - 12, w: 60, h: 24 });
  return union(boxes);
}
