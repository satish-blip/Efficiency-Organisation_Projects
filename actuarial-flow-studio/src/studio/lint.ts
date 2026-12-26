/** Checks that run as you work: loops, broken names, and things nothing uses. */
import { edgesAt } from './graph';
import type { FlowContent, ID } from './types';
import { values } from './types';
import { usage } from './variables';

export interface Issue {
  id: string;
  level: 'error' | 'warning' | 'info';
  text: string;
  /** What to show when it is clicked. */
  nodes: ID[];
  variable?: ID;
}

/** Groups of ids that can all reach each other (Tarjan), without recursion so long chains are fine. */
export function loops(ids: Iterable<ID>, next: (id: ID) => Iterable<ID>): ID[][] {
  const index = new Map<ID, number>();
  const low = new Map<ID, number>();
  const on = new Set<ID>();
  const stack: ID[] = [];
  const out: ID[][] = [];
  for (const root of ids) {
    if (index.has(root)) continue;
    const work: { id: ID; it: Iterator<ID> }[] = [];
    const open = (id: ID) => {
      index.set(id, index.size);
      low.set(id, index.get(id)!);
      stack.push(id);
      on.add(id);
      work.push({ id, it: next(id)[Symbol.iterator]() });
    };
    open(root);
    while (work.length) {
      const { id, it } = work[work.length - 1];
      const step = it.next();
      if (!step.done) {
        const to = step.value;
        if (!index.has(to)) open(to);
        else if (on.has(to)) low.set(id, Math.min(low.get(id)!, index.get(to)!));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(id)!));
      if (low.get(id) === index.get(id)) {
        const part: ID[] = [];
        let x: ID;
        do {
          x = stack.pop()!;
          on.delete(x);
          part.push(x);
        } while (x !== id);
        if (part.length > 1 || [...next(id)].includes(id)) out.push(part.reverse());
      }
    }
  }
  return out;
}

const cache = new WeakMap<FlowContent, Issue[]>();

export function lint(flow: FlowContent): Issue[] {
  const hit = cache.get(flow);
  if (hit) return hit;
  const u = usage(flow);
  const out: Issue[] = [];
  const title = (id: ID) => flow.nodes[id]?.title || 'Untitled';
  const list = (names: string[]) => (names.length > 4 ? `${names.slice(0, 4).join(' → ')} → …` : names.join(' → '));

  for (const part of loops(Object.keys(flow.variables), (id) => u.inputs.get(id) ?? [])) {
    out.push({ id: `vloop:${part.join()}`, level: 'error', text: `Variables depend on each other: ${list(part.map((id) => flow.variables[id].key))}`, nodes: [], variable: part[0] });
  }
  for (const v of values(flow.variables)) {
    const e = u.exprs.get(v.id);
    if (e && 'error' in e) out.push({ id: `expr:${v.id}`, level: 'error', text: `${v.key}: ${e.error}`, nodes: [], variable: v.id });
  }
  for (const b of u.brokenInVariables) out.push({ id: `vref:${b.id}:${b.name}`, level: 'error', text: `${flow.variables[b.id].key} uses ${b.name}, which is not a variable`, nodes: [], variable: b.id });
  const seen = new Set<string>();
  for (const b of u.brokenInNodes) {
    const id = `nref:${b.id}:${b.name}`;
    if (!seen.has(id)) out.push({ id, level: 'error', text: `“${title(b.id)}” uses ${b.name}, which is not a variable`, nodes: [b.id] });
    seen.add(id);
  }
  // A loop between steps can be meant, so it is only a warning; one that a decision sends back is only worth knowing.
  const next = (id: ID) => edgesAt(flow, id).filter((e) => e.from === id && e.arrow === 'one-way' && e.category !== 'reference').map((e) => e.to);
  for (const part of loops(Object.keys(flow.nodes), next)) {
    const inside = new Set(part);
    const meant = part.some((id) => edgesAt(flow, id).some((e) => e.category === 'control' && inside.has(e.from) && inside.has(e.to)));
    out.push({ id: `loop:${part.join()}`, level: meant ? 'info' : 'warning', text: part.length === 1 ? `“${title(part[0])}” leads back to itself` : `${meant ? 'A decision goes back' : 'Loop'}: ${list(part.map(title))}`, nodes: part });
  }
  for (const v of values(flow.variables)) {
    if (!u.readers.get(v.id)?.size && !u.dependents.get(v.id)?.size) {
      out.push({ id: `unused:${v.id}`, level: 'info', text: `${v.key} is not used by any step or formula`, nodes: v.sourceId ? [v.sourceId] : [], variable: v.id });
    }
  }
  const nodes = values(flow.nodes);
  if (nodes.length > 1) {
    for (const n of nodes) if (n.type !== 'note' && !edgesAt(flow, n.id).some((e) => e.from !== e.to)) out.push({ id: `alone:${n.id}`, level: 'warning', text: `“${title(n.id)}” is not connected to anything`, nodes: [n.id] });
  }
  const rank = { error: 0, warning: 1, info: 2 };
  out.sort((a, b) => rank[a.level] - rank[b.level]);
  cache.set(flow, out);
  return out;
}
