/** How a step is laid out inside its box, and where its ports sit. */
import { portsOf } from './graph';
import { clip, fontGeneration, wrap, type Font } from './text';
import type { Box, FlowContent, FlowGroup, FlowNode, ID, Port, Pt, Side } from './types';
import { usage } from './variables';

export const F = {
  head: { size: 11, weight: 600 },
  title: { size: 13.5, weight: 600 },
  sub: { size: 12 },
  formula: { size: 11.5, mono: true },
  small: { size: 11 },
  key: { size: 10.5, mono: true },
} satisfies Record<string, Font>;

export const HEAD_H = 24;
export const PAD = 12;
export const PORT_ROW = 20;
export const MIN_W = 140;
export const GROUP_HEAD = 34;
export const CARD = { w: 232, h: 88 };

export interface NodeLayout {
  h: number;
  title: string[];
  titleY: number;
  sub: string[];
  subY: number;
  formula: string[];
  formulaY: number;
  items: string[];
  more: number;
  itemsY: number;
  reads: string;
  readsY: number;
  makes: string;
  makesY: number;
  portsY: number;
  footY: number;
  hasFoot: boolean;
}

interface Entry {
  ports: Port[];
  people: object;
  uses: object;
  font: number;
  out: NodeLayout;
}
const cache = new WeakMap<FlowNode, Entry>();
const ITEMS_SHOWN = 6;

export function nodeLayout(flow: FlowContent, n: FlowNode): NodeLayout {
  const ports = portsOf(flow, n.id);
  const u = usage(flow);
  const hit = cache.get(n);
  if (hit && hit.ports === ports && hit.uses === u && hit.font === fontGeneration()) return hit.out;

  const inner = n.w - PAD * 2 - (n.type === 'decision' ? 12 : 0);
  const names = (ids: Set<ID> | undefined) => [...(ids ?? [])].map((id) => flow.variables[id].key).sort().join(', ');
  let y = HEAD_H + 9;
  const block = (lines: string[], lineH: number, gap: number): number => {
    const at = y;
    if (lines.length) y += lines.length * lineH + gap;
    return at;
  };
  const title = wrap(n.title || 'Untitled', inner, F.title, 3);
  const titleY = block(title, 18, 5);
  const sub = n.subtitle ? wrap(n.subtitle, inner, F.sub, n.type === 'note' ? 14 : 4) : [];
  const subY = block(sub, 16, 6);
  const formula = n.formula ? wrap(n.formula, inner - 14, F.formula, 3) : [];
  const formulaY = block(formula, 16, 18);
  const shown = n.items.slice(0, ITEMS_SHOWN);
  const items = shown.map((i) => clip(i.text, inner - 14, F.sub));
  const more = n.items.length - shown.length;
  const itemsY = block(more ? [...items, ''] : items, 17, 6);
  const readsText = names(u.reads.get(n.id));
  const makesText = names(u.makes.get(n.id));
  const reads = readsText ? clip(readsText, inner - 34, F.key) : '';
  const readsY = block(reads ? [reads] : [], 16, 2);
  const makes = makesText ? clip(makesText, inner - 40, F.key) : '';
  const makesY = block(makes ? [makes] : [], 16, 2);
  if (reads || makes) y += 4;
  const portsY = y;
  y += Math.max(portRows(ports, 'left'), portRows(ports, 'right')) * PORT_ROW;
  const footY = y;
  const hasFoot = !!n.team || n.assignees.length > 0 || n.comments.length > 0;
  if (hasFoot) y += 28;
  const out: NodeLayout = { h: Math.max(n.h, Math.ceil(y + 4)), title, titleY, sub, subY, formula, formulaY, items, more, itemsY, reads, readsY, makes, makesY, portsY, footY, hasFoot };
  cache.set(n, { ports, people: flow.people, uses: u, font: fontGeneration(), out });
  return out;
}

const onSide = (ports: Port[], side: Side) => ports.filter((p) => p.side === side);
/** Named ports at the left and right get a line each, so their names have room. */
function portRows(ports: Port[], side: 'left' | 'right'): number {
  const own = onSide(ports, side);
  return own.some((p) => p.name) ? own.length : 0;
}

export const nodeBox = (flow: FlowContent, n: FlowNode): Box => ({ x: n.x, y: n.y, w: n.w, h: nodeLayout(flow, n).h });
export const groupBox = (g: FlowGroup): Box => (g.collapsed ? { x: g.x, y: g.y, w: CARD.w, h: CARD.h } : { x: g.x, y: g.y, w: g.w, h: g.h });

export function boxOf(flow: FlowContent, id: ID): Box | null {
  const n = flow.nodes[id];
  if (n) return nodeBox(flow, n);
  const g = flow.groups[id];
  return g ? groupBox(g) : null;
}

export function portPoint(flow: FlowContent, p: Port): Pt {
  const n = flow.nodes[p.nodeId];
  const l = nodeLayout(flow, n);
  const own = onSide(portsOf(flow, n.id), p.side);
  const i = own.findIndex((x) => x.id === p.id);
  if (p.side === 'top' || p.side === 'bottom') return { x: n.x + (n.w * (i + 1)) / (own.length + 1), y: p.side === 'top' ? n.y : n.y + l.h };
  const x = p.side === 'left' ? n.x : n.x + n.w;
  if (own.some((q) => q.name)) return { x, y: n.y + l.portsY + PORT_ROW * (i + 0.5) };
  return { x, y: n.y + (l.h * (i + 1)) / (own.length + 1) };
}

export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const contains = (b: Box, p: Pt): boolean => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
