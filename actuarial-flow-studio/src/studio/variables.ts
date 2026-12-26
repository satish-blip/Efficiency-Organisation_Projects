/** What the variables mean for the steps: who makes and uses them, lineage, auto-wire and live values. */
import { evaluate, namesInText, parse, variablesIn, type Expr } from './formula';
import { edgesAt, portsOf } from './graph';
import type { Flow, FlowContent, FlowEdge, FlowNode, ID, Variable } from './types';
import { uid, values } from './types';

export interface Usage {
  byKey: Map<string, Variable>;
  /** Step → variables it reads: declared, or named in its formula or notes. */
  reads: Map<ID, Set<ID>>;
  /** Step → variables it makes. */
  makes: Map<ID, Set<ID>>;
  /** Variable → steps that read it. */
  readers: Map<ID, Set<ID>>;
  /** Variable → variables in its formula, and the other way round. */
  inputs: Map<ID, Set<ID>>;
  dependents: Map<ID, Set<ID>>;
  /** Names that match no variable. */
  brokenInVariables: { id: ID; name: string }[];
  brokenInNodes: { id: ID; name: string }[];
  exprs: Map<ID, Expr | { error: string }>;
}

const add = (m: Map<ID, Set<ID>>, k: ID, v: ID) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);

const caches = new WeakMap<FlowContent['nodes'], { variables: FlowContent['variables']; usage: Usage }>();

export function usage(flow: FlowContent): Usage {
  const hit = caches.get(flow.nodes);
  if (hit && hit.variables === flow.variables) return hit.usage;
  const vars = values(flow.variables);
  const u: Usage = {
    byKey: new Map(vars.map((v) => [v.key, v])),
    reads: new Map(),
    makes: new Map(),
    readers: new Map(),
    inputs: new Map(),
    dependents: new Map(),
    brokenInVariables: [],
    brokenInNodes: [],
    exprs: new Map(),
  };
  for (const v of vars) {
    if (v.sourceId && flow.nodes[v.sourceId]) add(u.makes, v.sourceId, v.id);
    if (!v.formula.trim()) continue;
    try {
      const e = parse(v.formula);
      u.exprs.set(v.id, e);
      for (const name of variablesIn(e)) {
        const dep = u.byKey.get(name);
        if (!dep) u.brokenInVariables.push({ id: v.id, name });
        else {
          add(u.inputs, v.id, dep.id);
          add(u.dependents, dep.id, v.id);
        }
      }
    } catch (err) {
      u.exprs.set(v.id, { error: (err as Error).message });
    }
  }
  for (const n of values(flow.nodes)) {
    const reads = new Set(n.consumes.filter((id) => flow.variables[id]));
    if (n.formula.trim()) {
      for (const name of namesInText(n.formula).reads) {
        const v = u.byKey.get(name);
        if (v) reads.add(v.id);
        // Free text in a formula box is fine; only something shaped like a key counts as a broken one.
        else if (name.includes('_')) u.brokenInNodes.push({ id: n.id, name });
      }
    }
    const prose = `${n.subtitle}\n${n.notes}`;
    for (const m of prose.matchAll(/\{\{\s*([^{}\s]+)\s*\}\}/g)) {
      const v = u.byKey.get(m[1]);
      if (v) reads.add(v.id);
      else u.brokenInNodes.push({ id: n.id, name: m[1] });
    }
    // A plain word such as "rate" is not a reference; base_lr or ldf_12_24 is.
    for (const m of prose.matchAll(/(?<![\w.])[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+/g)) {
      const v = u.byKey.get(m[0]);
      if (v) reads.add(v.id);
    }
    for (const id of u.makes.get(n.id) ?? []) reads.delete(id);
    if (reads.size) u.reads.set(n.id, reads);
    for (const id of reads) add(u.readers, id, n.id);
  }
  caches.set(flow.nodes, { variables: flow.variables, usage: u });
  return u;
}

/* ------------------------------------------------------------------ lineage */

export interface Trace {
  kind: 'variable' | 'node';
  id: ID;
}

export interface Lineage {
  nodes: Set<ID>;
  edges: Set<ID>;
  variables: Set<ID>;
  up: Set<ID>;
  down: Set<ID>;
}

export function lineage(flow: FlowContent, start: Trace): Lineage {
  const u = usage(flow);
  const walk = (dir: 'up' | 'down', edges: Set<ID>) => {
    const seen = new Set<string>();
    const queue: Trace[] = [start];
    while (queue.length) {
      const at = queue.pop()!;
      const key = `${at.kind}:${at.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const go = (kind: Trace['kind'], ids: Iterable<ID> | undefined) => {
        for (const id of ids ?? []) queue.push({ kind, id });
      };
      if (at.kind === 'variable') {
        const v = flow.variables[at.id];
        if (!v) continue;
        if (dir === 'up') {
          go('variable', u.inputs.get(v.id));
          if (v.sourceId) go('node', [v.sourceId]);
        } else {
          go('variable', u.dependents.get(v.id));
          go('node', u.readers.get(v.id));
        }
      } else {
        if (dir === 'up') go('variable', u.reads.get(at.id));
        else {
          // With a formula we know exactly what a variable depends on; without one, on all the step reads.
          go('variable', [...(u.makes.get(at.id) ?? [])].filter((id) => (at.id === start.id && start.kind === 'node') || !u.inputs.get(id)?.size));
        }
        for (const e of edgesAt(flow, at.id)) {
          if (e.category === 'reference' || e.arrow === 'none') continue;
          const forward = dir === 'down';
          if ((forward ? e.from : e.to) === at.id) {
            edges.add(e.id);
            go('node', [forward ? e.to : e.from]);
          } else if (e.arrow === 'bidirectional') {
            edges.add(e.id);
            go('node', [forward ? e.from : e.to]);
          }
        }
      }
    }
    return seen;
  };
  const edges = new Set<ID>();
  const up = walk('up', edges);
  const down = walk('down', edges);
  const pick = (s: Set<string>, kind: string) => new Set([...s].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1)));
  const both = new Set([...up, ...down]);
  return { nodes: pick(both, 'node'), variables: pick(both, 'variable'), edges, up: pick(up, 'node'), down: pick(down, 'node') };
}

/** Everything a change to this variable reaches, by its formula links and the steps that read it. */
export function impact(flow: FlowContent, id: ID): { variables: ID[]; nodes: ID[] } {
  const l = lineage(flow, { kind: 'variable', id });
  const u = usage(flow);
  const vars = new Set<ID>();
  const queue = [...(u.dependents.get(id) ?? [])];
  while (queue.length) {
    const v = queue.pop()!;
    if (vars.has(v) || v === id) continue;
    vars.add(v);
    queue.push(...(u.dependents.get(v) ?? []));
  }
  return { variables: [...vars], nodes: [...l.down] };
}

/* ------------------------------------------------------------------ auto-wire */

/** Dashed arrows from the step that makes a variable to each step that reads it: one per pair of steps. */
export function autoWire(flow: Flow): { flow: Flow; added: number; removed: number; kept: number } {
  const u = usage(flow);
  const wanted = new Map<string, { from: ID; to: ID; keys: string[] }>();
  for (const v of values(flow.variables)) {
    if (!v.sourceId || !flow.nodes[v.sourceId]) continue;
    for (const to of u.readers.get(v.id) ?? []) {
      if (to === v.sourceId) continue;
      const k = `${v.sourceId}>${to}`;
      (wanted.get(k) ?? wanted.set(k, { from: v.sourceId, to, keys: [] }).get(k)!).keys.push(v.key);
    }
  }
  const edges: Flow['edges'] = {};
  const ports = { ...flow.ports };
  let removed = 0;
  let kept = 0;
  for (const e of values(flow.edges)) {
    if (!e.auto) {
      edges[e.id] = e;
      continue;
    }
    const k = `${e.from}>${e.to}`;
    const w = wanted.get(k);
    if (!w) {
      removed++;
      continue;
    }
    const label = w.keys.join(', ');
    edges[e.id] = e.label === label ? e : { ...e, label };
    wanted.delete(k);
    kept++;
  }
  const port = (nodeId: ID, dir: 'in' | 'out'): ID => {
    const own = portsOf(flow, nodeId).find((p) => p.dir === dir) ?? values(ports).find((p) => p.nodeId === nodeId && p.dir === dir);
    if (own) return own.id;
    const id = uid('p');
    ports[id] = { id, nodeId, dir, side: dir === 'in' ? 'left' : 'right', name: '' };
    return id;
  };
  for (const w of wanted.values()) {
    const e: FlowEdge = {
      id: uid('e'), from: w.from, fromPort: port(w.from, 'out'), to: w.to, toPort: port(w.to, 'in'),
      label: w.keys.join(', '), category: 'calculation', routing: 'bezier', width: 1.5, line: 'dashed', arrow: 'one-way', animated: false, auto: true,
    };
    edges[e.id] = e;
  }
  const same = !wanted.size && !removed && values(edges).every((e) => flow.edges[e.id] === e);
  return { flow: same ? flow : { ...flow, edges, ports }, added: wanted.size, removed, kept };
}

/* ------------------------------------------------------------------ live values */

export type Value = { ok: true; n: number } | { ok: false; why: string };

/** A typed-in value as a number. "5" and "5%" in a % variable both mean 5%. */
export function readValue(v: Pick<Variable, 'type'>, raw: string): Value {
  const s = raw.trim();
  if (!s) return { ok: false, why: 'No value yet' };
  if (v.type === 'boolean') {
    if (/^(true|yes|y|1)$/i.test(s)) return { ok: true, n: 1 };
    if (/^(false|no|n|0)$/i.test(s)) return { ok: true, n: 0 };
    return { ok: false, why: 'Use yes or no' };
  }
  if (v.type === 'text' || v.type === 'table') return { ok: false, why: 'Not a single number' };
  const pct = s.endsWith('%');
  const t = s.replace(/%$/, '').replace(/[\s,£$€¥₹]/g, '');
  const n = Number(t);
  if (!t || !Number.isFinite(n)) return { ok: false, why: 'Not a number' };
  return { ok: true, n: pct || v.type === 'percent' ? n / 100 : n };
}

/** Every variable's value, with formulas worked out. `overrides` are what-if values from the sandbox. */
export function evaluateAll(flow: FlowContent, overrides: Record<ID, string> = {}): Map<ID, Value> {
  const u = usage(flow);
  const out = new Map<ID, Value>();
  const busy = new Set<ID>();
  const calc = (v: Variable): Value => {
    const done = out.get(v.id);
    if (done) return done;
    if (busy.has(v.id)) return { ok: false, why: 'Depends on itself' };
    busy.add(v.id);
    let r: Value;
    const e = u.exprs.get(v.id);
    if (Object.hasOwn(overrides, v.id)) r = readValue(v, overrides[v.id]);
    else if (!e) r = readValue(v, v.value);
    else if ('error' in e) r = { ok: false, why: e.error };
    else {
      try {
        const n = evaluate(e, (name) => {
          const dep = u.byKey.get(name);
          if (!dep) throw new Error(`${name} is not a variable`);
          const x = calc(dep);
          if (!x.ok) throw new Error(x.why === 'Depends on itself' ? x.why : `${name}: ${x.why}`);
          return x.n;
        });
        r = Number.isFinite(n) ? { ok: true, n } : { ok: false, why: 'Not a finite number' };
      } catch (err) {
        r = { ok: false, why: (err as Error).message };
      }
    }
    busy.delete(v.id);
    out.set(v.id, r);
    return r;
  };
  for (const v of values(flow.variables)) calc(v);
  return out;
}

export function formatValue(v: Pick<Variable, 'type' | 'unit'>, n: number): string {
  if (v.type === 'boolean') return n ? 'Yes' : 'No';
  const pct = v.type === 'percent' || v.unit.trim() === '%';
  const x = pct ? n * 100 : n;
  const s = x.toLocaleString('en', { maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 1 ? 3 : 5 });
  if (pct) return `${s}%`;
  const unit = v.unit.trim();
  return !unit ? s : /^[£$€¥₹]$/.test(unit) ? `${s.startsWith('-') ? '-' : ''}${unit}${s.replace('-', '')}` : `${s} ${unit}`;
}

export interface Sandbox {
  base: Map<ID, Value>;
  now: Map<ID, Value>;
  changed: Set<ID>;
  /** Steps that make or read a changed variable. */
  nodes: Set<ID>;
}

export function runSandbox(flow: FlowContent, overrides: Record<ID, string>): Sandbox {
  const base = evaluateAll(flow);
  const now = evaluateAll(flow, overrides);
  const changed = new Set<ID>();
  const nodes = new Set<ID>();
  const u = usage(flow);
  for (const v of values(flow.variables)) {
    const [a, b] = [base.get(v.id)!, now.get(v.id)!];
    if (a.ok === b.ok && (a.ok && b.ok ? a.n === b.n : true)) continue;
    changed.add(v.id);
    if (v.sourceId && flow.nodes[v.sourceId]) nodes.add(v.sourceId);
    for (const n of u.readers.get(v.id) ?? []) nodes.add(n);
  }
  return { base, now, changed, nodes };
}

export const varsReadBy = (flow: FlowContent, n: FlowNode): Variable[] => [...(usage(flow).reads.get(n.id) ?? [])].map((id) => flow.variables[id]);
export const varsMadeBy = (flow: FlowContent, n: FlowNode): Variable[] => [...(usage(flow).makes.get(n.id) ?? [])].map((id) => flow.variables[id]);
