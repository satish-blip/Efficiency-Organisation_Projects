/** Every change to a flow, as plain functions: flow in, new flow out. Nothing is changed in place. */
import { NODE_META } from './looks';
import { depth, groupTree, nodesInside, portsOf } from './graph';
import { boxOf, contains, GROUP_HEAD, groupBox, nodeBox, overlaps, union } from './measure';
import type { Box, Comment, Dir, Flow, FlowEdge, FlowGroup, FlowNode, ID, Look, NodeType, Port, Pt, Variable } from './types';
import { CATEGORIES, FLOW_APP, FLOW_VERSION, uid, values } from './types';
import { CATEGORY_META } from './looks';
import { isKey } from './formula';

export const GRID = 16;
export const snap = (v: number): number => Math.round(v / GRID) * GRID;

export function newFlow(name: string, author = ''): Flow {
  const at = new Date().toISOString();
  return {
    app: FLOW_APP,
    schemaVersion: FLOW_VERSION,
    meta: { id: uid('flow'), name, description: '', author, createdAt: at, updatedAt: at },
    groups: {}, nodes: {}, ports: {}, edges: {}, variables: {}, people: {}, snapshots: [],
  };
}

export function makeNode(type: NodeType, at: Pt, patch: Partial<FlowNode> = {}): FlowNode {
  return {
    id: uid('n'), type, title: NODE_META[type].label, subtitle: '', notes: '', formula: '', status: null, team: '', assignees: [], items: [],
    aiInstructions: '', x: at.x, y: at.y, w: type === 'note' ? 200 : 224, h: 64, groupId: null, look: {}, consumes: [], comments: [], ...patch,
  };
}

/** A step starts with one way in at the left and one way out at the right. A note has none. */
export function defaultPorts(n: Pick<FlowNode, 'id' | 'type'>): Port[] {
  if (n.type === 'note') return [];
  return [
    { id: uid('p'), nodeId: n.id, dir: 'in', side: 'left', name: '' },
    { id: uid('p'), nodeId: n.id, dir: 'out', side: 'right', name: '' },
  ];
}

export function addNode(flow: Flow, n: FlowNode, ports: Port[] = defaultPorts(n)): Flow {
  return { ...flow, nodes: { ...flow.nodes, [n.id]: n }, ports: { ...flow.ports, ...Object.fromEntries(ports.map((p) => [p.id, p])) } };
}

export function patchNodes(flow: Flow, ids: Iterable<ID>, patch: Partial<FlowNode> | ((n: FlowNode) => Partial<FlowNode>)): Flow {
  const nodes = { ...flow.nodes };
  for (const id of ids) if (nodes[id]) nodes[id] = { ...nodes[id], ...(typeof patch === 'function' ? patch(nodes[id]) : patch) };
  return { ...flow, nodes };
}
export const patchGroup = (flow: Flow, id: ID, patch: Partial<FlowGroup>): Flow =>
  flow.groups[id] ? { ...flow, groups: { ...flow.groups, [id]: { ...flow.groups[id], ...patch } } } : flow;
export function patchEdges(flow: Flow, ids: Iterable<ID>, patch: Partial<FlowEdge>): Flow {
  const edges = { ...flow.edges };
  for (const id of ids) if (edges[id]) edges[id] = { ...edges[id], ...patch };
  return { ...flow, edges };
}

/** Recolour steps and groups together. `null` clears back to the type's own colours. */
export function setLook(flow: Flow, ids: Iterable<ID>, patch: Partial<Look> | null): Flow {
  const nodes = { ...flow.nodes };
  const groups = { ...flow.groups };
  const next = (l: Look): Look => {
    if (!patch) return {};
    // A palette is a whole set of colours: choosing one drops the custom ones.
    const base: Look = patch.palette ? { line: l.line, radius: l.radius } : l;
    return Object.fromEntries(Object.entries({ ...base, ...patch }).filter(([, v]) => v !== undefined)) as Look;
  };
  for (const id of ids) {
    if (nodes[id]) nodes[id] = { ...nodes[id], look: next(nodes[id].look) };
    else if (groups[id]) groups[id] = { ...groups[id], look: next(groups[id].look) };
  }
  return { ...flow, nodes, groups };
}

/* ------------------------------------------------------------------ remove */

export function remove(flow: Flow, ids: Iterable<ID>): Flow {
  const gone = new Set(ids);
  for (const id of [...gone]) {
    if (!flow.groups[id]) continue;
    for (const g of groupTree(flow, id)) gone.add(g);
    for (const n of nodesInside(flow, id)) gone.add(n);
  }
  const keep = <T extends { id: ID }>(o: Record<ID, T>, ok: (x: T) => boolean = () => true) =>
    Object.fromEntries(Object.entries(o).filter(([id, x]) => !gone.has(id) && ok(x)));
  const variables = values(flow.variables).some((v) => v.sourceId && gone.has(v.sourceId))
    ? Object.fromEntries(values(flow.variables).map((v) => [v.id, v.sourceId && gone.has(v.sourceId) ? { ...v, sourceId: null } : v]))
    : flow.variables;
  return {
    ...flow,
    nodes: keep(flow.nodes),
    groups: keep(flow.groups),
    ports: keep(flow.ports, (p) => !gone.has(p.nodeId)),
    edges: keep(flow.edges, (e) => !gone.has(e.from) && !gone.has(e.to) && !gone.has(e.fromPort) && !gone.has(e.toPort)),
    variables,
  };
}

/* ------------------------------------------------------------------ ports and arrows */

export function addPort(flow: Flow, nodeId: ID, dir: Dir, name = ''): { flow: Flow; id: ID } {
  const mate = portsOf(flow, nodeId).find((p) => p.dir === dir);
  const p: Port = { id: uid('p'), nodeId, dir, side: mate?.side ?? (dir === 'in' ? 'left' : 'right'), name };
  return { flow: { ...flow, ports: { ...flow.ports, [p.id]: p } }, id: p.id };
}

export function connect(flow: Flow, fromPort: ID, toPort: ID, patch: Partial<FlowEdge> = {}): { flow: Flow; id: ID } {
  const [a, b] = [flow.ports[fromPort], flow.ports[toPort]];
  const types = [flow.nodes[a.nodeId].type, flow.nodes[b.nodeId].type];
  const category = types[0] === 'decision' ? 'control' : types.every((t) => t === 'screen') ? 'navigation' : types.includes('calculation') ? 'calculation' : 'data';
  const e: FlowEdge = {
    id: uid('e'), from: a.nodeId, fromPort, to: b.nodeId, toPort, label: '', category, routing: 'bezier', width: 1.5,
    line: CATEGORY_META[patch.category ?? category].line, arrow: 'one-way', animated: false, ...patch,
  };
  return { flow: { ...flow, edges: { ...flow.edges, [e.id]: e } }, id: e.id };
}

/** Connect a port to a whole step: its first fitting port is used, or one is made. */
export function connectToNode(flow: Flow, portId: ID, nodeId: ID): { flow: Flow; id: ID } {
  const p = flow.ports[portId];
  const want: Dir = p.dir === 'out' ? 'in' : 'out';
  let f = flow;
  let mate = portsOf(f, nodeId).find((x) => x.dir === want)?.id;
  if (!mate) ({ flow: f, id: mate } = addPort(f, nodeId, want));
  return p.dir === 'out' ? connect(f, portId, mate) : connect(f, mate, portId);
}

export const setCategory = (flow: Flow, ids: Iterable<ID>, category: FlowEdge['category']): Flow =>
  CATEGORIES.includes(category) ? patchEdges(flow, ids, { category, line: CATEGORY_META[category].line }) : flow;

/* ------------------------------------------------------------------ move */

/** Everything a selection moves: a group takes along what is inside it. */
export function movable(flow: Flow, ids: Iterable<ID>): { nodes: Set<ID>; groups: Set<ID> } {
  const nodes = new Set<ID>();
  const groups = new Set<ID>();
  for (const id of ids) {
    if (flow.nodes[id]) nodes.add(id);
    else if (flow.groups[id]) {
      for (const g of groupTree(flow, id)) groups.add(g);
      for (const n of nodesInside(flow, id)) nodes.add(n);
    }
  }
  return { nodes, groups };
}

export function moveBy(flow: Flow, what: { nodes: Set<ID>; groups: Set<ID> }, dx: number, dy: number): Flow {
  if (!dx && !dy) return flow;
  const nodes = { ...flow.nodes };
  const groups = { ...flow.groups };
  for (const id of what.nodes) nodes[id] = { ...nodes[id], x: nodes[id].x + dx, y: nodes[id].y + dy };
  for (const id of what.groups) groups[id] = { ...groups[id], x: groups[id].x + dx, y: groups[id].y + dy };
  let edges = flow.edges;
  for (const e of values(flow.edges)) {
    if (!e.via || (!what.nodes.has(e.from) && !what.nodes.has(e.to))) continue;
    if (edges === flow.edges) edges = { ...edges };
    const both = what.nodes.has(e.from) && what.nodes.has(e.to);
    edges[e.id] = { ...e, via: both ? e.via.map((p) => ({ x: p.x + dx, y: p.y + dy })) : undefined };
  }
  return { ...flow, nodes, groups, edges };
}

/** The innermost open group under a point, leaving out the ones being moved. */
export function groupAt(flow: Flow, p: Pt, skip: Set<ID>): FlowGroup | null {
  let best: FlowGroup | null = null;
  for (const g of values(flow.groups)) {
    if (skip.has(g.id) || g.collapsed || !contains(groupBox(g), p)) continue;
    if (!best || g.w * g.h < best.w * best.h) best = g;
  }
  return best;
}

/** After a drop, each moved step or group belongs to the group it now lies in. */
export function reparent(flow: Flow, ids: Iterable<ID>): Flow {
  const top = [...ids];
  const { groups: moving } = movable(flow, top);
  const nodes = { ...flow.nodes };
  const groups = { ...flow.groups };
  let changed = false;
  for (const id of top) {
    const b = boxOf(flow, id);
    if (!b) continue;
    const home = groupAt(flow, { x: b.x + b.w / 2, y: b.y + b.h / 2 }, moving)?.id ?? null;
    if (nodes[id]) {
      // Moved along with its own group: it stays put in there.
      if (nodes[id].groupId === home || (nodes[id].groupId && moving.has(nodes[id].groupId!))) continue;
      nodes[id] = { ...nodes[id], groupId: home };
      changed = true;
    } else if (groups[id].parentId !== home && !(groups[id].parentId && moving.has(groups[id].parentId!))) {
      groups[id] = { ...groups[id], parentId: home };
      changed = true;
    }
  }
  return changed ? { ...flow, nodes, groups } : flow;
}

/* ------------------------------------------------------------------ groups */

const GROUP_PAD = 24;

const wrapBox = (b: Box): Box => ({ x: b.x - GROUP_PAD, y: b.y - GROUP_HEAD - GROUP_PAD, w: b.w + GROUP_PAD * 2, h: b.h + GROUP_HEAD + GROUP_PAD * 2 });

/** Selected things without those that already sit inside another selected group. */
export function topmost(flow: Flow, ids: Iterable<ID>): ID[] {
  const set = new Set(ids);
  const inside = (parent: ID | null): boolean => {
    for (let p = parent; p; p = flow.groups[p]?.parentId ?? null) if (set.has(p)) return true;
    return false;
  };
  return [...set].filter((id) => (flow.nodes[id] ? !inside(flow.nodes[id].groupId) : flow.groups[id] ? !inside(flow.groups[id].parentId) : false));
}

export function group(flow: Flow, ids: Iterable<ID>, patch: Partial<FlowGroup> = {}): { flow: Flow; id: ID } | null {
  const top = topmost(flow, ids);
  const b = union(top.map((id) => boxOf(flow, id)!));
  if (!b) return null;
  const parents = new Set(top.map((id) => flow.nodes[id]?.groupId ?? flow.groups[id]?.parentId ?? null));
  const g: FlowGroup = {
    id: uid('g'), kind: 'group', title: `Group ${values(flow.groups).length + 1}`, description: '', ...wrapBox(b),
    parentId: parents.size === 1 ? [...parents][0] : null, collapsed: false, look: {}, ...patch,
  };
  let f: Flow = { ...flow, groups: { ...flow.groups, [g.id]: g } };
  f = patchNodes(f, top, { groupId: g.id });
  for (const id of top) if (f.groups[id]) f = patchGroup(f, id, { parentId: g.id });
  return { flow: f, id: g.id };
}

export function ungroup(flow: Flow, id: ID): { flow: Flow; ids: ID[] } {
  const g = flow.groups[id];
  if (!g) return { flow, ids: [] };
  const kids = [...values(flow.nodes).filter((n) => n.groupId === id), ...values(flow.groups).filter((x) => x.parentId === id)].map((x) => x.id);
  let f = patchNodes(flow, kids, { groupId: g.parentId });
  for (const k of kids) if (f.groups[k]) f = patchGroup(f, k, { parentId: g.parentId });
  const { [id]: _gone, ...groups } = f.groups;
  return { flow: { ...f, groups }, ids: kids };
}

/** Wrap a group tightly around what is in it. */
export function fitGroup(flow: Flow, id: ID): Flow {
  const boxes = [
    ...values(flow.nodes).filter((n) => n.groupId === id).map((n) => nodeBox(flow, n)),
    ...values(flow.groups).filter((g) => g.parentId === id).map(groupBox),
  ];
  const b = union(boxes);
  return b ? patchGroup(flow, id, wrapBox(b)) : flow;
}

const ROOM = 14;

/**
 * After a change: a group grows to hold a step that became bigger in it or was put in it, and what sits
 * right underneath (the next lane) moves down by as much.
 */
export function makeRoom(before: Flow, after: Flow): Flow {
  if (before.nodes === after.nodes) return after;
  const todo = new Set<ID>();
  for (const n of values(after.nodes)) {
    const old = before.nodes[n.id];
    if (!n.groupId || old === n) continue;
    const [a, b] = [old && nodeBox(before, old), nodeBox(after, n)];
    if (!a || old.groupId !== n.groupId || b.w > a.w || b.h > a.h) todo.add(n.groupId);
  }
  let f = after;
  while (todo.size) {
    const id = [...todo].sort((a, b) => depth(f, f.groups[b]) - depth(f, f.groups[a]))[0];
    todo.delete(id);
    const g = f.groups[id];
    const b = union([...values(f.nodes).filter((n) => n.groupId === id).map((n) => nodeBox(f, n)), ...values(f.groups).filter((x) => x.parentId === id).map(groupBox)]);
    if (!b || g.collapsed) continue;
    const x = Math.min(g.x, b.x - ROOM);
    const y = Math.min(g.y, b.y - GROUP_HEAD - ROOM);
    const box = { x, y, w: Math.max(g.x + g.w, b.x + b.w + ROOM) - x, h: Math.max(g.y + g.h, b.y + b.h + ROOM) - y };
    if (box.x === g.x && box.y === g.y && box.w === g.w && box.h === g.h) continue;
    const was = groupBox(g);
    const down = box.y + box.h - (was.y + was.h);
    f = patchGroup(f, id, box);
    if (g.parentId) todo.add(g.parentId);
    const beside = [...values(f.nodes).filter((n) => n.groupId === g.parentId).map((n) => ({ id: n.id, b: nodeBox(f, n) })), ...values(f.groups).filter((o) => o.parentId === g.parentId && o.id !== id).map((o) => ({ id: o.id, b: groupBox(o) }))]
      .filter((o) => o.b.y >= was.y + was.h && o.b.x < box.x + box.w && o.b.x + o.b.w > box.x);
    if (down > 0 && beside.some((o) => overlaps(o.b, box))) f = moveBy(f, movable(f, beside.map((o) => o.id)), 0, down);
  }
  return f;
}

/* ------------------------------------------------------------------ align */

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function align(flow: Flow, ids: Iterable<ID>, how: Align): Flow {
  const top = topmost(flow, ids);
  const all = union(top.map((id) => boxOf(flow, id)!));
  if (!all || top.length < 2) return flow;
  let f = flow;
  for (const id of top) {
    const b = boxOf(flow, id)!;
    const dx = how === 'left' ? all.x - b.x : how === 'center' ? all.x + all.w / 2 - (b.x + b.w / 2) : how === 'right' ? all.x + all.w - (b.x + b.w) : 0;
    const dy = how === 'top' ? all.y - b.y : how === 'middle' ? all.y + all.h / 2 - (b.y + b.h / 2) : how === 'bottom' ? all.y + all.h - (b.y + b.h) : 0;
    f = moveBy(f, movable(f, [id]), dx, dy);
  }
  return f;
}

/** Even gaps between three or more. */
export function distribute(flow: Flow, ids: Iterable<ID>, axis: 'h' | 'v'): Flow {
  const items = topmost(flow, ids).map((id) => ({ id, b: boxOf(flow, id)! }));
  if (items.length < 3) return flow;
  const pos = (b: Box) => (axis === 'h' ? b.x : b.y);
  const len = (b: Box) => (axis === 'h' ? b.w : b.h);
  items.sort((a, b) => pos(a.b) + len(a.b) / 2 - pos(b.b) - len(b.b) / 2);
  const first = pos(items[0].b);
  const last = Math.max(...items.map((i) => pos(i.b) + len(i.b)));
  const gap = (last - first - items.reduce((s, i) => s + len(i.b), 0)) / (items.length - 1);
  let f = flow;
  let at = first;
  for (const { id, b } of items) {
    const d = at - pos(b);
    f = moveBy(f, movable(f, [id]), axis === 'h' ? d : 0, axis === 'v' ? d : 0);
    at += len(b) + gap;
  }
  return f;
}

/* ------------------------------------------------------------------ copy */

export interface Clip {
  nodes: FlowNode[];
  groups: FlowGroup[];
  ports: Port[];
  edges: FlowEdge[];
  people: Flow['people'];
  /** Steps read variables by id; another flowchart may have the same key under another id. */
  variables: Flow['variables'];
}

export function copy(flow: Flow, ids: Iterable<ID>): Clip | null {
  const m = movable(flow, ids);
  if (!m.nodes.size && !m.groups.size) return null;
  const nodes = [...m.nodes].map((id) => flow.nodes[id]);
  const used = new Set(nodes.flatMap((n) => n.assignees));
  const read = new Set(nodes.flatMap((n) => n.consumes));
  return {
    nodes,
    groups: [...m.groups].map((id) => flow.groups[id]),
    ports: nodes.flatMap((n) => portsOf(flow, n.id)),
    edges: values(flow.edges).filter((e) => m.nodes.has(e.from) && m.nodes.has(e.to)),
    people: Object.fromEntries(Object.entries(flow.people).filter(([id]) => used.has(id))),
    variables: Object.fromEntries(Object.entries(flow.variables).filter(([id]) => read.has(id))),
  };
}

export function paste(flow: Flow, c: Clip, offset: Pt): { flow: Flow; ids: ID[] } {
  const map = new Map<ID, ID>();
  for (const [prefix, list] of [['n', c.nodes], ['g', c.groups], ['p', c.ports], ['e', c.edges]] as const) for (const x of list) map.set(x.id, uid(prefix));
  const home = (id: ID | null) => (id ? map.get(id) ?? (flow.groups[id] ? id : null) : null);
  const byKey = new Map(values(flow.variables).map((v) => [v.key, v.id]));
  const nodes = c.nodes.map((n): FlowNode => ({
    ...n, id: map.get(n.id)!, x: n.x + offset.x, y: n.y + offset.y, groupId: home(n.groupId), comments: [],
    consumes: n.consumes.map((id) => (flow.variables[id] ? id : byKey.get(c.variables[id]?.key ?? ''))).filter((id): id is ID => !!id),
  }));
  const groups = c.groups.map((g) => ({ ...g, id: map.get(g.id)!, x: g.x + offset.x, y: g.y + offset.y, parentId: home(g.parentId) }));
  const ports = c.ports.map((p) => ({ ...p, id: map.get(p.id)!, nodeId: map.get(p.nodeId)! }));
  const edges = c.edges.map((e): FlowEdge => ({
    ...e, id: map.get(e.id)!, from: map.get(e.from)!, to: map.get(e.to)!, fromPort: map.get(e.fromPort)!, toPort: map.get(e.toPort)!,
    via: e.via?.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })),
  }));
  const plus = <T extends { id: ID }>(o: Record<ID, T>, list: T[]) => ({ ...o, ...Object.fromEntries(list.map((x) => [x.id, x])) });
  const next: Flow = {
    ...flow, nodes: plus(flow.nodes, nodes), groups: plus(flow.groups, groups), ports: plus(flow.ports, ports), edges: plus(flow.edges, edges),
    people: { ...c.people, ...flow.people },
  };
  return { flow: next, ids: [...groups.filter((g) => !g.parentId || !groups.some((x) => x.id === g.parentId)), ...nodes.filter((n) => !n.groupId || !groups.some((g) => g.id === n.groupId))].map((x) => x.id) };
}

/** A whole flow under a new name, with ids of its own. */
export function duplicateFlow(flow: Flow, name: string): Flow {
  const at = new Date().toISOString();
  return { ...flow, meta: { ...flow.meta, id: uid('flow'), name, createdAt: at, updatedAt: at } };
}

/* ------------------------------------------------------------------ variables */

export function freshKey(flow: Flow, base = 'variable'): string {
  const keys = new Set(values(flow.variables).map((v) => v.key));
  if (base !== 'variable' && isKey(base) && !keys.has(base)) return base;
  for (let i = 1; ; i++) if (!keys.has(`${base}_${i}`)) return `${base}_${i}`;
}

export function addVariable(flow: Flow, patch: Partial<Variable> = {}): { flow: Flow; id: ID } {
  const v: Variable = { id: uid('v'), key: freshKey(flow, patch.key), label: '', category: '', type: 'number', value: '', unit: '', formula: '', sourceId: null, ...patch };
  v.key = freshKey(flow, patch.key);
  return { flow: { ...flow, variables: { ...flow.variables, [v.id]: v } }, id: v.id };
}

export const patchVariable = (flow: Flow, id: ID, patch: Partial<Variable>): Flow =>
  flow.variables[id] ? { ...flow, variables: { ...flow.variables, [id]: { ...flow.variables[id], ...patch } } } : flow;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rename a key everywhere it is used, so no formula breaks. Returns why not when it can't. */
export function renameKey(flow: Flow, id: ID, key: string): Flow | string {
  const v = flow.variables[id];
  if (!v || v.key === key) return flow;
  if (!isKey(key)) return 'Use letters, numbers and _ and start with a letter. Function names are taken.';
  if (values(flow.variables).some((x) => x.key === key)) return `${key} is already a variable`;
  const re = new RegExp(`(?<![\\w.])${escapeRe(v.key)}(?![\\w]|\\.\\w)`, 'g');
  const plain = /[_\d]/.test(v.key);
  const swap = (s: string) => s.replace(re, () => key);
  const prose = (s: string) => (plain ? swap(s) : s.replace(new RegExp(`\\{\\{\\s*${escapeRe(v.key)}\\s*\\}\\}`, 'g'), () => `{{${key}}}`));
  const variables = Object.fromEntries(values(flow.variables).map((x) => [x.id, x.id === id ? { ...x, key, formula: swap(x.formula) } : x.formula.includes(v.key) ? { ...x, formula: swap(x.formula) } : x]));
  const nodes = Object.fromEntries(
    values(flow.nodes).map((n) => {
      const next = { ...n, formula: swap(n.formula), notes: prose(n.notes), subtitle: prose(n.subtitle) };
      return [n.id, next.formula === n.formula && next.notes === n.notes && next.subtitle === n.subtitle ? n : next];
    }),
  );
  return { ...flow, variables, nodes };
}

export function removeVariable(flow: Flow, id: ID): Flow {
  const { [id]: _gone, ...variables } = flow.variables;
  const users = values(flow.nodes).filter((n) => n.consumes.includes(id)).map((n) => n.id);
  return patchNodes({ ...flow, variables }, users, (n) => ({ consumes: n.consumes.filter((x) => x !== id) }));
}

/* ------------------------------------------------------------------ people and comments */

export const samePerson = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function assign(flow: Flow, nodeIds: Iterable<ID>, person: { id: ID; name: string; role: string }, on: boolean): Flow {
  const f = on ? { ...flow, people: { ...flow.people, [person.id]: { id: person.id, name: person.name, role: person.role } } } : flow;
  return patchNodes(f, nodeIds, (n) => ({ assignees: on ? [...new Set([...n.assignees, person.id])] : n.assignees.filter((id) => id !== person.id) }));
}

/**
 * Line the file's people up with the app's own (Sundial's Team). The same id takes the current name;
 * a person with the same name is taken to be the same one, unless two in the team share it.
 */
export function matchPeople(flow: Flow, team: readonly { id: ID; name: string; role: string }[]): { flow: Flow; unmatched: string[] } {
  const swap = new Map<ID, ID>();
  const people: Flow['people'] = {};
  const unmatched: string[] = [];
  for (const p of values(flow.people)) {
    const byId = team.find((t) => t.id === p.id);
    const named = team.filter((t) => samePerson(t.name, p.name));
    const t = byId ?? (named.length === 1 ? named[0] : undefined);
    if (!t) {
      people[p.id] = p;
      if (values(flow.nodes).some((n) => n.assignees.includes(p.id))) unmatched.push(p.name);
      continue;
    }
    people[t.id] = t.name === p.name && t.role === p.role && t.id === p.id ? p : { id: t.id, name: t.name, role: t.role };
    if (t.id !== p.id) swap.set(p.id, t.id);
  }
  const same = !swap.size && Object.keys(people).length === Object.keys(flow.people).length && Object.keys(people).every((id) => people[id] === flow.people[id]);
  if (same) return { flow, unmatched };
  const touched = values(flow.nodes).filter((n) => n.assignees.some((id) => swap.has(id))).map((n) => n.id);
  return { flow: patchNodes({ ...flow, people }, touched, (n) => ({ assignees: [...new Set(n.assignees.map((id) => swap.get(id) ?? id))] })), unmatched };
}

export const addComment = (flow: Flow, nodeId: ID, author: string, text: string): Flow => {
  const c: Comment = { id: uid('c'), author, text, at: new Date().toISOString(), resolved: false };
  return patchNodes(flow, [nodeId], (n) => ({ comments: [...n.comments, c] }));
};
