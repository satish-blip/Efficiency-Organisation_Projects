/** Look-ups over a flow. Each is worked out once per version of the part it reads. */
import type { Flow, FlowContent, FlowEdge, FlowGroup, ID, Port } from './types';
import { values } from './types';

function memo<K extends object, V>(make: (k: K) => V): (k: K) => V {
  const cache = new WeakMap<K, V>();
  return (k) => {
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = make(k)));
    return v;
  };
}

const portIndex = memo((ports: FlowContent['ports']) => {
  const m = new Map<ID, Port[]>();
  for (const p of values(ports)) (m.get(p.nodeId) ?? m.set(p.nodeId, []).get(p.nodeId)!).push(p);
  return m;
});
const NO_PORTS: Port[] = [];
export const portsOf = (flow: FlowContent, nodeId: ID): Port[] => portIndex(flow.ports).get(nodeId) ?? NO_PORTS;

const edgeIndex = memo((edges: FlowContent['edges']) => {
  const m = new Map<ID, FlowEdge[]>();
  const add = (id: ID, e: FlowEdge) => (m.get(id) ?? m.set(id, []).get(id)!).push(e);
  for (const e of values(edges)) {
    add(e.from, e);
    if (e.to !== e.from) add(e.to, e);
  }
  return m;
});
const NO_EDGES: FlowEdge[] = [];
export const edgesAt = (flow: FlowContent, nodeId: ID): FlowEdge[] => edgeIndex(flow.edges).get(nodeId) ?? NO_EDGES;

/** The group and every group inside it. */
export function groupTree(flow: FlowContent, id: ID): Set<ID> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const g of values(flow.groups)) {
      if (g.parentId && out.has(g.parentId) && !out.has(g.id)) {
        out.add(g.id);
        grew = true;
      }
    }
  }
  return out;
}

export function nodesInside(flow: FlowContent, groupId: ID): ID[] {
  const tree = groupTree(flow, groupId);
  return values(flow.nodes).filter((n) => n.groupId && tree.has(n.groupId)).map((n) => n.id);
}

/** Groups around a node or group, innermost first. */
export function ancestors(flow: FlowContent, parentId: ID | null): FlowGroup[] {
  const out: FlowGroup[] = [];
  for (let id = parentId; id && flow.groups[id] && out.length < 100; id = flow.groups[id].parentId) out.push(flow.groups[id]);
  return out;
}

export const depth = (flow: FlowContent, g: FlowGroup): number => ancestors(flow, g.parentId).length;

/** The outermost collapsed group hiding this, if any. */
export function hiddenBy(flow: FlowContent, parentId: ID | null): FlowGroup | null {
  let found: FlowGroup | null = null;
  for (const g of ancestors(flow, parentId)) if (g.collapsed) found = g;
  return found;
}

export const isEmpty = (flow: Flow): boolean => !values(flow.nodes).length && !values(flow.groups).length;
