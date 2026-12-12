"use client";

import {
  Background, Controls, Edge, Handle, MarkerType, MiniMap, Node, NodeProps, Position, ReactFlow, ReactFlowProvider,
  useNodesState, useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { hierarchy, tree } from "d3-hierarchy";
import { ChevronDown, ChevronRight, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { invalidateLookups } from "@/components/session";
import { Avatar, Badge, Card, Empty, ErrorBox, Loading, PageHeader, Tabs, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { label } from "@/lib/format";
import type { GraphEdge, GraphNode } from "@/lib/types";

interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; can_edit: boolean }
type View = "chart" | "tree" | "manager" | "team";
type PersonData = GraphNode & { collapsed: boolean; hiddenCount: number; highlight: boolean; onToggle: (id: number) => void; [k: string]: unknown };

const NODE_W = 220, NODE_H = 76;

const PersonNode = memo(function PersonNode({ data }: NodeProps<Node<PersonData>>) {
  const ring = data.highlight ? "ring-2 ring-indigo-500" : "";
  const wl = data.workload_status;
  return (
    <div className={`panel flex items-center gap-2.5 px-3 py-2 shadow-sm ${ring}`} style={{ width: NODE_W, height: NODE_H }}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-zinc-400" />
      <Avatar name={data.name} size={34} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{data.name}</div>
        <div className="muted truncate text-xs">{data.job_title}</div>
        <div className="mt-0.5 flex items-center gap-1">
          {data.team && <span className="muted truncate text-[10px]">{data.team}</span>}
          {wl && wl !== "balanced" && <span className={`ml-auto h-2 w-2 shrink-0 rounded-full ${wl === "overloaded" ? "bg-rose-500" : "bg-emerald-500"}`} title={label(wl)} />}
        </div>
      </div>
      {data.direct_reports > 0 && (
        <button className="nodrag absolute -bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full border hairline bg-[var(--panel)] px-1.5 text-[10px]"
          onClick={(e) => { e.stopPropagation(); data.onToggle(data.id); }} aria-label={data.collapsed ? "Expand" : "Collapse"}>
          {data.collapsed ? <><Plus size={10} />{data.hiddenCount}</> : <Minus size={10} />}
        </button>
      )}
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-zinc-400" />
    </div>
  );
});
const nodeTypes = { person: PersonNode };

function layout(people: GraphNode[], collapsed: Set<number>, rootId: number | null) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const children = new Map<number | "root", GraphNode[]>();
  for (const p of people) {
    const parent = p.manager_id && byId.has(p.manager_id) ? p.manager_id : "root";
    children.set(parent, [...(children.get(parent) ?? []), p]);
  }
  for (const list of children.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  const countDesc = (id: number): number => (children.get(id) ?? []).reduce((n, c) => n + 1 + countDesc(c.id), 0);
  type T = { id: number | "root"; person?: GraphNode; children?: T[] };
  const build = (id: number | "root"): T => ({
    id, person: id === "root" ? undefined : byId.get(id),
    children: id !== "root" && collapsed.has(id) ? [] : (children.get(id) ?? []).map((c) => build(c.id)),
  });
  const rootData: T = rootId && byId.has(rootId) ? { id: "root", children: [build(rootId)] } : build("root");
  const h = tree<T>().nodeSize([NODE_W + 28, NODE_H + 70])(hierarchy(rootData));
  const visible: { p: GraphNode; x: number; y: number }[] = [];
  h.each((n) => { if (n.data.person) visible.push({ p: n.data.person, x: n.x, y: n.y }); });
  return { visible, countDesc };
}

function OrgChart({ graph, rootId, search, onSelect, reload }: { graph: Graph; rootId: number | null; search: string; onSelect: (p: GraphNode) => void; reload: () => void }) {
  const toast = useToast();
  const { fitView, setCenter, getIntersectingNodes } = useReactFlow();
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const toggle = useCallback((id: number) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const { visible, countDesc } = useMemo(() => layout(graph.nodes, collapsed, rootId), [graph.nodes, collapsed, rootId]);
  const q = search.trim().toLowerCase();
  const built: Node<PersonData>[] = useMemo(() => visible.map(({ p, x, y }) => ({
    id: String(p.id), type: "person", position: { x: x - NODE_W / 2, y }, draggable: graph.can_edit,
    data: { ...p, collapsed: collapsed.has(p.id), hiddenCount: countDesc(p.id), highlight: !!q && p.name.toLowerCase().includes(q), onToggle: toggle },
  })), [visible, collapsed, countDesc, q, toggle, graph.can_edit]);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PersonData>>(built);
  useEffect(() => setNodes(built), [built, setNodes]);
  const ids = new Set(visible.map((v) => v.p.id));
  const edges: Edge[] = graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e, i) => ({
    id: `${e.type}-${e.source}-${e.target}-${i}`, source: String(e.source), target: String(e.target),
    type: e.type === "primary" ? "smoothstep" : "default", animated: false,
    style: e.type === "primary" ? { strokeWidth: 1.5 } : { strokeDasharray: "5 4", stroke: "var(--series-7, #6a4ce2)", strokeWidth: 1.5 },
    label: e.type === "primary" ? undefined : label(e.type), labelStyle: { fontSize: 10 },
    markerEnd: e.type === "primary" ? undefined : { type: MarkerType.ArrowClosed, width: 12, height: 12 },
  }));

  useEffect(() => {
    if (!q) return;
    const hit = nodes.find((n) => n.data.name.toLowerCase().includes(q));
    if (hit) setCenter(hit.position.x + NODE_W / 2, hit.position.y + NODE_H / 2, { zoom: 1.1, duration: 400 });
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 50); }, [rootId, fitView]);

  const onDragStop = async (_: unknown, node: Node<PersonData>) => {
    const target = getIntersectingNodes(node).find((n) => n.id !== node.id);
    if (!target) { setNodes(built); return; }
    const who = node.data.name, to = (target.data as PersonData).name;
    if (!window.confirm(`Change ${who}'s manager to ${to}?`)) { setNodes(built); return; }
    try {
      await api(`/employees/${node.id}/manager`, { method: "PUT", json: { manager_id: Number(target.id) } });
      toast(`${who} now reports to ${to}`); invalidateLookups(); reload();
    } catch (e) { toast((e as Error).message, "bad"); setNodes(built); }
  };

  return (
    <div className="panel h-[72vh] overflow-hidden">
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onNodeDragStop={onDragStop}
        onNodeClick={(_, n) => onSelect(n.data as PersonData)} fitView minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }} nodesConnectable={false}>
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeStrokeWidth={2} />
      </ReactFlow>
    </div>
  );
}

function TreeView({ graph, rootId, search, onSelect }: { graph: Graph; rootId: number | null; search: string; onSelect: (p: GraphNode) => void }) {
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const kids = useMemo(() => {
    const m = new Map<number | null, GraphNode[]>();
    graph.nodes.forEach((n) => m.set(n.manager_id, [...(m.get(n.manager_id) ?? []), n]));
    m.forEach((l) => l.sort((a, b) => a.name.localeCompare(b.name)));
    return m;
  }, [graph.nodes]);
  const q = search.toLowerCase();
  const Row = ({ n, depth }: { n: GraphNode; depth: number }) => {
    const c = kids.get(n.id) ?? [];
    const open = !closed.has(n.id);
    return (
      <>
        <div className={`flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${q && n.name.toLowerCase().includes(q) ? "bg-indigo-50 dark:bg-indigo-950" : ""}`} style={{ paddingLeft: depth * 20 + 8 }}>
          <button className="muted w-4" aria-label={open ? "Collapse" : "Expand"} onClick={() => setClosed((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}>
            {c.length ? open ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : null}</button>
          <button className="font-medium hover:underline" onClick={() => onSelect(n)}>{n.name}</button>
          <span className="muted truncate text-xs">{n.job_title}</span>
          {c.length > 0 && <span className="muted text-xs">· {c.length}</span>}
          {n.workload_status === "overloaded" && <Badge value="overloaded" />}
        </div>
        {open && c.map((k) => <Row key={k.id} n={k} depth={depth + 1} />)}
      </>
    );
  };
  const roots = rootId ? graph.nodes.filter((n) => n.id === rootId) : kids.get(null) ?? [];
  return <Card pad={false}><div className="p-2">{roots.map((r) => <Row key={r.id} n={r} depth={0} />)}</div></Card>;
}

function TeamView({ graph, onSelect }: { graph: Graph; onSelect: (p: GraphNode) => void }) {
  const teams = new Map<string, GraphNode[]>();
  graph.nodes.forEach((n) => teams.set(n.team ?? "No team", [...(teams.get(n.team ?? "No team") ?? []), n]));
  const names = new Map(graph.nodes.map((n) => [n.id, n.name]));
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {[...teams.entries()].sort().map(([t, members]) => (
        <Card key={t} title={`${t} · ${members.length}`}>
          <ul className="space-y-2">{members.sort((a, b) => a.name.localeCompare(b.name)).map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm"><Avatar name={m.name} size={26} />
              <button className="min-w-0 flex-1 text-left" onClick={() => onSelect(m)}><div className="truncate font-medium">{m.name}</div>
                <div className="muted truncate text-xs">{m.job_title}{m.manager_id ? ` · ↑ ${names.get(m.manager_id)}` : ""}</div></button>
              {m.workload_status && m.workload_status !== "balanced" && <Badge value={m.workload_status} />}
            </li>))}</ul>
        </Card>
      ))}
    </div>
  );
}

export default function OrgPage() {
  const { data, error, reload } = useApi<Graph>("/hierarchy/graph");
  const [view, setView] = useState<View>("chart");
  const [search, setSearch] = useState("");
  const [managerId, setManagerId] = useState<number | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const managers = (data?.nodes ?? []).filter((n) => n.direct_reports > 0).sort((a, b) => a.name.localeCompare(b.name));
  const rootId = view === "manager" ? managerId ?? managers[0]?.id ?? null : null;

  return (
    <>
      <PageHeader title="Organisation" subtitle={data?.can_edit ? "Drag a person onto their new manager to change reporting lines. Dashed lines are matrix (dotted-line) relationships." : "Reporting lines across the team"}
        actions={<Tabs value={view} onChange={setView} options={[{ value: "chart", label: "Org chart" }, { value: "tree", label: "Tree" }, { value: "manager", label: "Manager view" }, { value: "team", label: "Team view" }]} />} />
      <div className="mb-3 flex flex-wrap gap-2">
        {view !== "team" && <input className="input max-w-xs" placeholder="Find a person…" value={search} onChange={(e) => setSearch(e.target.value)} />}
        {view === "manager" && <select className="input max-w-xs" value={rootId ?? ""} onChange={(e) => setManagerId(Number(e.target.value))} aria-label="Manager">
          {managers.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.direct_reports} direct)</option>)}</select>}
      </div>
      <ErrorBox error={error} />
      {!data ? <Loading /> : !data.nodes.length ? <Empty>No people yet. Add people or import a spreadsheet.</Empty> : (
        <div className="relative">
          {(view === "chart" || view === "manager") && <ReactFlowProvider><OrgChart graph={data} rootId={rootId} search={search} onSelect={setSelected} reload={reload} /></ReactFlowProvider>}
          {view === "tree" && <TreeView graph={data} rootId={null} search={search} onSelect={setSelected} />}
          {view === "team" && <TeamView graph={data} onSelect={setSelected} />}
          {selected && (
            <div className="panel fixed bottom-4 right-4 z-30 w-80 p-4 shadow-xl" role="dialog" aria-label={selected.name}>
              <button className="muted absolute right-2 top-2 text-sm" onClick={() => setSelected(null)} aria-label="Close">✕</button>
              <div className="flex items-center gap-3"><Avatar name={selected.name} size={44} /><div><div className="font-semibold">{selected.name}</div><div className="muted text-sm">{selected.job_title}</div></div></div>
              <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
                <dt className="muted">Team</dt><dd>{selected.team ?? "—"}</dd>
                <dt className="muted">Manager</dt><dd>{data.nodes.find((n) => n.id === selected.manager_id)?.name ?? "—"}</dd>
                <dt className="muted">Direct reports</dt><dd>{selected.direct_reports}</dd>
                <dt className="muted">Allocation</dt><dd>{selected.allocation_pct ?? 0}%</dd>
                <dt className="muted">Open tasks</dt><dd>{selected.open_tasks ?? 0}</dd>
                <dt className="muted">Workload</dt><dd>{selected.workload_status ? <Badge value={selected.workload_status} /> : "—"}</dd>
              </dl>
              <Link href={`/people/${selected.id}`} className="btn btn-primary mt-3 w-full justify-center">Open profile</Link>
            </div>
          )}
        </div>
      )}
    </>
  );
}
