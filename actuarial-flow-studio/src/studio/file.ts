/**
 * Reading and writing flowchart files. A file can come from anywhere, so every field is checked:
 * what does not fit is dropped or replaced by a default, and nothing can point at something missing.
 * Files from Actuarial Flow Studio (the app this one replaced) are converted.
 */
import { isKey } from './formula';
import { isHex } from './looks';
import { defaultPorts, fitGroup, freshKey, makeNode, newFlow, patchGroup } from './ops';
import { groupTree } from './graph';
import {
  ARROWS, CATEGORIES, FLOW_APP, FLOW_VERSION, GROUP_KINDS, LINE_STYLES, NODE_TYPES, PALETTE_KEYS, RADII, ROUTINGS, SIDES, STATUSES, uid, values, VAR_TYPES,
  type Category, type Flow, type FlowContent, type FlowEdge, type FlowGroup, type FlowNode, type ID, type Look, type NodeType, type PaletteKey, type Person, type Port, type Snapshot, type Variable,
} from './types';

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 20_000): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const num = (v: unknown, d: number, lo = -1e6, hi = 1e6): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const one = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const goodId = (id: unknown): id is ID => typeof id === 'string' && /^[\w.:-]{1,120}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
const date = (v: unknown): string => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());

function table<T>(v: unknown, read: (x: Raw, id: ID) => T | null): Record<ID, T> {
  const out: Record<ID, T> = {};
  const list = Array.isArray(v) ? v.map((x) => [obj(x).id, x] as const) : Object.entries(obj(v));
  for (const [id, x] of list) {
    if (!goodId(id) || !x || typeof x !== 'object') continue;
    const t = read(x as Raw, id);
    if (t) out[id] = t;
  }
  return out;
}

function look(v: unknown): Look {
  const l = obj(v);
  const out: Look = {};
  if (PALETTE_KEYS.includes(l.palette as PaletteKey)) out.palette = l.palette as PaletteKey;
  for (const k of ['fill', 'accent', 'border', 'text'] as const) if (isHex(l[k])) out[k] = l[k] as string;
  if (LINE_STYLES.includes(l.line as never)) out.line = l.line as Look['line'];
  if (RADII.includes(l.radius as never)) out.radius = l.radius as Look['radius'];
  return out;
}

function content(raw: Raw): FlowContent {
  const m = obj(raw.meta);
  const f: FlowContent = {
    meta: { id: goodId(m.id) ? m.id : uid('flow'), name: str(m.name, 200).trim() || 'Untitled flowchart', description: str(m.description), author: str(m.author, 200), createdAt: date(m.createdAt), updatedAt: date(m.updatedAt) },
    groups: table<FlowGroup>(raw.groups, (g, id) => ({
      id, kind: one(g.kind, GROUP_KINDS, 'group'), title: str(g.title, 500), description: str(g.description), x: num(g.x, 0), y: num(g.y, 0), w: num(g.w, 320, 80), h: num(g.h, 200, 60),
      parentId: goodId(g.parentId) ? g.parentId : null, collapsed: g.collapsed === true, look: look(g.look),
    })),
    variables: {},
    people: table<Person>(raw.people, (p, id) => (str(p.name, 200).trim() ? { id, name: str(p.name, 200).trim(), role: str(p.role, 200) } : null)),
    nodes: {}, ports: {}, edges: {},
  };
  for (const g of values(f.groups)) if (g.parentId && (!f.groups[g.parentId] || groupTree(f, g.id).has(g.parentId))) f.groups[g.id] = { ...g, parentId: null };

  const keys = new Set<string>();
  f.variables = table<Variable>(raw.variables, (v, id) => {
    let key = str(v.key, 80).trim();
    if (!isKey(key)) key = key.replace(/[^\w.]+/g, '_').replace(/^(?=\d)/, '_');
    if (!isKey(key) || keys.has(key)) {
      const base = isKey(key) ? key : 'variable';
      let i = 2;
      while (keys.has(`${base}_${i}`)) i++;
      key = `${base}_${i}`;
    }
    keys.add(key);
    return { id, key, label: str(v.label, 500), category: str(v.category, 200), type: one(v.type, VAR_TYPES, 'number'), value: str(v.value), unit: str(v.unit, 60), formula: str(v.formula, 4000), sourceId: goodId(v.sourceId) ? v.sourceId : null };
  });

  f.nodes = table<FlowNode>(raw.nodes, (n, id) => ({
    id, type: one(n.type, NODE_TYPES, 'process'), title: str(n.title, 1000), subtitle: str(n.subtitle), notes: str(n.notes), formula: str(n.formula, 4000),
    status: STATUSES.includes(n.status as never) ? (n.status as FlowNode['status']) : null, team: str(n.team, 200),
    assignees: [...new Set(arr(n.assignees).filter((x): x is ID => goodId(x) && !!f.people[x]))],
    items: arr(n.items).slice(0, 500).map((x) => ({ id: goodId(obj(x).id) ? (obj(x).id as ID) : uid('i'), text: str(typeof x === 'string' ? x : obj(x).text, 1000) })).filter((x) => x.text),
    aiInstructions: str(n.aiInstructions, 50_000), x: num(n.x, 0), y: num(n.y, 0), w: num(n.w, 224, 100, 2000), h: num(n.h, 64, 40, 4000),
    groupId: goodId(n.groupId) && f.groups[n.groupId] ? n.groupId : null, look: look(n.look),
    consumes: [...new Set(arr(n.consumes).filter((x): x is ID => goodId(x) && !!f.variables[x]))],
    comments: arr(n.comments).map(obj).filter((c) => str(c.text).trim()).map((c) => ({ id: goodId(c.id) ? c.id : uid('c'), author: str(c.author, 200), text: str(c.text, 5000), at: date(c.at), resolved: c.resolved === true })),
  }));
  for (const v of values(f.variables)) if (v.sourceId && !f.nodes[v.sourceId]) f.variables[v.id] = { ...v, sourceId: null };

  f.ports = table<Port>(raw.ports, (p, id) => (goodId(p.nodeId) && f.nodes[p.nodeId] ? { id, nodeId: p.nodeId, dir: one(p.dir, ['in', 'out'] as const, 'in'), side: one(p.side, SIDES, p.dir === 'out' ? 'right' : 'left'), name: str(p.name, 120) } : null));
  const portFor = (nodeId: ID, given: unknown, dir: Port['dir']): ID => {
    if (goodId(given) && f.ports[given]?.nodeId === nodeId) return given;
    const own = values(f.ports).find((p) => p.nodeId === nodeId && p.dir === dir);
    if (own) return own.id;
    const id = uid('p');
    f.ports[id] = { id, nodeId, dir, side: dir === 'in' ? 'left' : 'right', name: '' };
    return id;
  };
  f.edges = table<FlowEdge>(raw.edges, (e, id) => {
    if (!goodId(e.from) || !goodId(e.to) || !f.nodes[e.from] || !f.nodes[e.to]) return null;
    const via = arr(e.via).map(obj).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ x: num(p.x, 0), y: num(p.y, 0) }));
    return {
      id, from: e.from, to: e.to, fromPort: portFor(e.from, e.fromPort, 'out'), toPort: portFor(e.to, e.toPort, 'in'), label: str(e.label, 1000),
      category: one(e.category, CATEGORIES, 'data'), routing: one(e.routing, ROUTINGS, 'bezier'), ...(isHex(e.color) ? { color: e.color } : {}), width: num(e.width, 1.5, 0.5, 12),
      line: one(e.line, LINE_STYLES, 'solid'), arrow: one(e.arrow, ARROWS, 'one-way'), animated: e.animated === true, ...(e.auto === true ? { auto: true } : {}), ...(via.length ? { via } : {}),
    };
  });
  return f;
}

/** A stored or imported object as a flow that is safe to open. */
export function cleanFlow(raw: unknown): Flow {
  const r = obj(raw);
  return {
    app: FLOW_APP, schemaVersion: FLOW_VERSION, ...content(r),
    snapshots: arr(r.snapshots).map(obj).filter((s) => s.content).map((s): Snapshot => ({ id: goodId(s.id) ? s.id : uid('s'), name: str(s.name, 200) || 'Version', at: date(s.at), content: content(obj(s.content)) })),
  };
}

export class NotAFlow extends Error {}

export function parseFlow(text: string): Flow {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new NotAFlow('This is not a flowchart file: it is not JSON.');
  }
  const r = obj(raw);
  if (r.app === FLOW_APP) {
    if (typeof r.schemaVersion === 'number' && r.schemaVersion > FLOW_VERSION) throw new NotAFlow('This flowchart was saved by a newer version. Update this app to open it.');
    return cleanFlow(raw);
  }
  if (isLegacy(r)) return fromLegacy(r);
  if (r.app === 'orbit') throw new NotAFlow('This is a Sundial backup, not a flowchart. Restore it in Settings.');
  throw new NotAFlow('This is not a flowchart file.');
}

export const fileText = (flow: Flow): string => JSON.stringify(flow, null, 2);

export function fileName(name: string, ext: string): string {
  const base = name.normalize('NFKD').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80).trim();
  return `${base || 'flowchart'}.${ext}`;
}

/* ------------------------------------------------------------------ Actuarial Flow Studio files */

export const isLegacy = (r: Raw): boolean => r.app === undefined && Array.isArray(r.nodes) && Array.isArray(r.edges) && typeof r.name === 'string' && (r.nodes.length === 0 || !!obj(obj(r.nodes[0]).data).kind);

const KIND_TYPE: Record<string, NodeType> = {
  'source-dataset': 'data', 'lookup-join': 'process', 'filter-segment': 'process', 'reconciliation-gate': 'decision', aggregation: 'process', 'output-table': 'output',
  'base-rate': 'data', 'factor-table': 'data', 'formula-step': 'calculation', 'cap-floor': 'calculation', 'min-max-premium': 'calculation', 'decision-rule': 'decision', 'load-tax': 'calculation',
  'txn-rollup': 'process', 'loss-triangle': 'data', 'ldf-selection': 'calculation', 'reserving-method': 'calculation', 'large-loss-cat': 'process', 'ibnr-blend': 'calculation', 'ifrs17-discount': 'calculation',
  'freq-sev-dist': 'calculation', 'cat-model': 'calculation', 'copula-dep': 'calculation', 'reinsurance-treaty': 'process', 'risk-aggregation': 'calculation', 'capital-metric': 'output',
  'custom-blank': 'process', 'control-gate': 'decision', 'assumption-note': 'note',
};
const DOMAIN_COLOR: Record<string, PaletteKey> = { pricing: 'blue', reserving: 'teal', capital: 'violet', data: 'neutral', structure: 'amber' };

/** Fields the new step has no box for: kept in its notes, one per line, so nothing is lost. */
const EXTRA: [string, string][] = [
  ['variableName', 'Variable'], ['operator', 'Operator'], ['roundingRule', 'Rounding'], ['capValue', 'Cap'], ['floorValue', 'Floor'], ['effectiveDate', 'Effective'],
  ['triangleBasis', 'Triangle basis'], ['originPeriod', 'Origin period'], ['methodName', 'Method'], ['aprioriLR', 'A-priori loss ratio'], ['cohortTag', 'Cohort'],
  ['treatyType', 'Treaty'], ['attachment', 'Attachment'], ['limit', 'Limit'], ['cessionPct', 'Cession'], ['reinstatements', 'Reinstatements'], ['distribution', 'Distribution'], ['returnPeriod', 'Return period'], ['simulations', 'Simulations'],
  ['grain', 'Grain'], ['keyFields', 'Key fields'], ['controlTotal', 'Control total'], ['reviewer', 'Reviewer'], ['asopNotes', 'Governance'], ['customTag', 'Tag'], ['summaryMetric', 'Summary'],
];

export function fromLegacy(r: Raw): Flow {
  const flow = newFlow(str(r.name, 200) || 'Untitled flowchart', str(r.author, 200));
  // The same old file always becomes the same flowchart, so opening it twice does not make two.
  if (goodId(r.id)) flow.meta.id = `afs-${r.id}`;
  flow.meta.description = str(r.description);
  flow.meta.updatedAt = flow.meta.createdAt = date(r.updatedAt);
  const raws = arr(r.nodes).map(obj).filter((n) => goodId(n.id));
  const byId = new Map(raws.map((n) => [n.id as ID, n]));
  const isBox = (n: Raw) => ['swimlane', 'subflow'].includes(str(obj(n.data).kind));
  const abs = (n: Raw, hops = 0): { x: number; y: number } => {
    const p = obj(n.position);
    const up = goodId(n.parentId) && hops < 50 ? byId.get(n.parentId) : undefined;
    const base = up ? abs(up, hops + 1) : { x: 0, y: 0 };
    return { x: base.x + num(p.x, 0), y: base.y + num(p.y, 0) };
  };
  const parent = (n: Raw): ID | null => (goodId(n.parentId) && byId.has(n.parentId) && isBox(byId.get(n.parentId)!) ? n.parentId : null);
  const people = new Map<string, ID>();

  const extras = (d: Raw) => EXTRA.flatMap(([k, label]) => (str(d[k]) ? [`${label}: ${str(d[k])}`] : []));
  for (const n of raws) {
    const d = obj(n.data);
    const at = abs(n);
    const size = { ...obj(n.style), ...obj(n.measured), ...(n.width ? { width: n.width } : {}), ...(n.height ? { height: n.height } : {}) } as Raw;
    const id = n.id as ID;
    const colour: Look = isHex(d.accentColor) ? { accent: d.accentColor } : { palette: DOMAIN_COLOR[str(d.domain)] ?? 'neutral' };
    const name = str(d.label, 1000) || str(d.stepId, 100);
    if (isBox(n)) {
      const wide = obj(d.expandedSize);
      flow.groups[id] = {
        id, kind: d.kind === 'swimlane' ? 'swimlane' : 'group', title: name, description: [str(d.subtitle), str(d.description), str(d.formula), str(d.owner) && `Owner: ${str(d.owner)}`, ...extras(d)].filter(Boolean).join('\n'), ...at,
        w: num(wide.width, num(size.width, 480), 80), h: num(wide.height, num(size.height, 240), 60), parentId: parent(n), collapsed: d.collapsed === true, look: colour,
      };
      continue;
    }
    const type = KIND_TYPE[str(d.kind)] ?? 'process';
    const notes = [str(d.description), ...extras(d), ...arr(d.customFields).map(obj).filter((c) => str(c.key) || str(c.value)).map((c) => `${str(c.key)}: ${str(c.value)}`)].filter(Boolean).join('\n');
    const assignees: ID[] = [];
    const owner = str(d.owner, 200).trim();
    if (owner) {
      if (!people.has(owner.toLowerCase())) {
        const pid = uid('u');
        people.set(owner.toLowerCase(), pid);
        flow.people[pid] = { id: pid, name: owner, role: '' };
      }
      assignees.push(people.get(owner.toLowerCase())!);
    }
    const node = makeNode(type, at, {
      id, title: name, subtitle: str(d.subtitle), formula: str(d.formula, 4000), notes, assignees, groupId: parent(n), w: num(size.width, 224, 160, 480),
      look: { ...colour, ...(d.borderStyle === 'dashed' ? { line: 'dashed' as const } : {}) },
      items: arr(d.factorRows).map(obj).map((f) => ({ id: uid('i'), text: [str(f.key), str(f.factor)].filter(Boolean).join(': ') + (str(f.note) ? ` (${str(f.note)})` : '') })).filter((i) => i.text),
    });
    flow.nodes[id] = node;
    for (const p of defaultPorts({ id, type: 'process' })) flow.ports[p.id] = p;
    const key = str(d.variableName, 80).trim();
    if (isKey(key) && !values(flow.variables).some((v) => v.key === key)) {
      const v: Variable = { id: uid('v'), key: freshKey(flow, key), label: name, category: '', type: 'number', value: '', unit: '', formula: '', sourceId: id };
      flow.variables[v.id] = v;
    }
  }

  // Arrows used to end on groups too. Now they join steps: the first or last one inside that group.
  const inner = new Map<string, { from: ID; to: ID }[]>();
  const links = arr(r.edges).map(obj).filter((e) => goodId(e.source) && goodId(e.target) && byId.has(e.source as ID) && byId.has(e.target as ID));
  const stepFor = (id: ID, end: 'from' | 'to'): ID | null => {
    if (flow.nodes[id]) return id;
    if (!inner.has(id)) inner.set(id, links.map((e) => ({ from: e.source as ID, to: e.target as ID })));
    const tree = groupTree(flow, id);
    const inside = values(flow.nodes).filter((n) => n.groupId && tree.has(n.groupId) && n.type !== 'note').sort((a, b) => a.x - b.x || a.y - b.y);
    const ids = new Set(inside.map((n) => n.id));
    const edge = end === 'from' ? inside.filter((n) => !inner.get(id)!.some((l) => l.from === n.id && ids.has(l.to))).pop() : inside.find((n) => !inner.get(id)!.some((l) => l.to === n.id && ids.has(l.from)));
    return edge?.id ?? inside[0]?.id ?? null;
  };
  const EMPHASIS: Record<string, string> = { ceded: '#d97706', warning: '#dc2626' };
  for (const e of links) {
    const [from, to] = [stepFor(e.source as ID, 'from'), stepFor(e.target as ID, 'to')];
    if (!from || !to || from === to) continue;
    const d = obj(e.data);
    const id = goodId(e.id) ? e.id : uid('e');
    const category: Category = flow.nodes[from].type === 'decision' ? 'control' : flow.nodes[from].type === 'note' || flow.nodes[to].type === 'note' ? 'reference' : 'data';
    const port = (nodeId: ID, dir: Port['dir']) => values(flow.ports).find((p) => p.nodeId === nodeId && p.dir === dir)!.id;
    flow.edges[id] = {
      id, from, to, fromPort: port(from, 'out'), toPort: port(to, 'in'), label: str(d.label, 1000), category, routing: d.edgeStyle === 'straight' ? 'straight' : d.edgeStyle === 'smoothstep' ? 'orthogonal' : 'bezier',
      ...(EMPHASIS[str(d.emphasis)] ? { color: EMPHASIS[str(d.emphasis)] } : {}), width: d.emphasis === 'primary' ? 2.5 : 1.5, line: d.dashed === true ? 'dashed' : 'solid', arrow: 'one-way', animated: false,
    };
  }
  let out = cleanFlow(flow);
  // Steps are a little taller than they were, so make sure each group still holds its own.
  for (const g of values(out.groups).sort((a, b) => groupTree(out, a.id).size - groupTree(out, b.id).size)) {
    const fit = fitGroup(out, g.id).groups[g.id];
    const x = Math.min(g.x, fit.x);
    const y = Math.min(g.y, fit.y);
    out = patchGroup(out, g.id, { x, y, w: Math.max(g.x + g.w, fit.x + fit.w) - x, h: Math.max(g.y + g.h, fit.y + fit.h) - y });
  }
  return out;
}
