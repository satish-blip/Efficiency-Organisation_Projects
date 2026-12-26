/** What changed between a saved version and now. Only moving or resizing something is not a change. */
import type { FlowContent, ID } from './types';

export type Change = 'added' | 'modified' | 'removed';
export interface Diff {
  nodes: Map<ID, Change>;
  groups: Map<ID, Change>;
  edges: Map<ID, Change>;
  variables: Map<ID, Change>;
  total: number;
}

const IGNORE = new Set(['x', 'y', 'w', 'h', 'via', 'collapsed', 'comments']);

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]));
  return v;
}
const print = (o: object, extra: unknown) => JSON.stringify([canonical(Object.fromEntries(Object.entries(o).filter(([k]) => !IGNORE.has(k)))), extra]);

function compare<T extends object>(before: Record<ID, T>, now: Record<ID, T>, a: (x: T) => unknown = () => 0, b: (x: T) => unknown = () => 0): Map<ID, Change> {
  const out = new Map<ID, Change>();
  for (const [id, x] of Object.entries(now)) {
    const old = before[id];
    if (!old) out.set(id, 'added');
    else if ((old !== x || a !== b) && print(old, a(old)) !== print(x, b(x))) out.set(id, 'modified');
  }
  for (const id of Object.keys(before)) if (!now[id]) out.set(id, 'removed');
  return out;
}

export function diff(before: FlowContent, now: FlowContent): Diff {
  // A step's ports are part of it: a new or renamed one counts as a change to the step.
  const ports = (f: FlowContent) => {
    const m = new Map<ID, string[]>();
    for (const p of Object.values(f.ports)) if (p.name) (m.get(p.nodeId) ?? m.set(p.nodeId, []).get(p.nodeId)!).push(`${p.dir}:${p.name}`);
    return (n: { id: ID }) => m.get(n.id)?.sort() ?? [];
  };
  const d = {
    nodes: compare(before.nodes, now.nodes, ports(before), ports(now)),
    groups: compare(before.groups, now.groups),
    edges: compare(before.edges, now.edges),
    variables: compare(before.variables, now.variables),
  };
  return { ...d, total: d.nodes.size + d.groups.size + d.edges.size + d.variables.size };
}

export const CHANGE_META: Record<Change, { label: string; color: string }> = {
  added: { label: 'Added', color: '#059669' },
  modified: { label: 'Changed', color: '#d97706' },
  removed: { label: 'Removed', color: '#dc2626' },
};
