"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { HealthBar } from "@/components/charts";
import { Gantt, PROJECT_STATUSES, ProjectCard, ProjectForm } from "@/components/projects";
import { useSession } from "@/components/session";
import { Badge, Card, Empty, ErrorBox, HealthDot, Loading, PageHeader, PersonLink, Progress, Stat, Tabs, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDate, label } from "@/lib/format";
import type { Project, ProjectStatus } from "@/lib/types";

type View = "dashboard" | "board" | "timeline";

export default function ProjectsPage() {
  const { isManager } = useSession();
  const toast = useToast();
  const [view, setView] = useState<View>("dashboard");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const { data, error, loading, reload } = useApi<Project[]>("/projects");
  const rows = (data ?? []).filter((p) => (!q || `${p.name} ${p.client ?? ""}`.toLowerCase().includes(q.toLowerCase())) && (!status || p.status === status));
  const active = (data ?? []).filter((p) => p.status !== "completed");
  const health = { green: 0, amber: 0, red: 0 } as Record<string, number>;
  active.forEach((p) => { health[p.health]++; });

  const move = async (id: number, s: ProjectStatus) => {
    try { await api(`/projects/${id}`, { method: "PATCH", json: { status: s } }); reload(); } catch (e) { toast((e as Error).message, "bad"); }
  };

  return (
    <>
      <PageHeader title="Projects" subtitle="Client and internal work"
        actions={isManager && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> New project</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={view} onChange={setView} options={[{ value: "dashboard", label: "Dashboard" }, { value: "board", label: "Kanban" }, { value: "timeline", label: "Timeline / Gantt" }]} />
        <input className="input max-w-xs" placeholder="Search projects or clients…" value={q} onChange={(e) => setQ(e.target.value)} />
        {view !== "board" && <select className="input max-w-44" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>}
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : view === "dashboard" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="In progress" value={(data ?? []).filter((p) => p.status === "in_progress").length} />
            <Stat label="Not started" value={(data ?? []).filter((p) => p.status === "not_started").length} />
            <Stat label="On hold" value={(data ?? []).filter((p) => p.status === "on_hold").length} />
            <div className="panel px-4 py-3"><div className="muted mb-2 text-xs font-medium">Health of active projects</div><HealthBar counts={health} /></div>
          </div>
          <div className="panel overflow-x-auto">
            <table className="table"><thead><tr><th></th><th>Project</th><th>Client</th><th>Manager</th><th>Status</th><th>Priority</th><th className="w-40">Progress</th><th>End</th><th>Issues</th></tr></thead><tbody>
              {rows.map((p) => (
                <tr key={p.id}><td><HealthDot health={p.health} /></td><td><Link className="font-medium hover:underline" href={`/projects/${p.id}`}>{p.name}</Link></td>
                  <td>{p.client}</td><td><PersonLink id={p.project_manager_id} name={p.project_manager_name} /></td><td><Badge value={p.status} /></td><td><Badge value={p.priority} /></td>
                  <td><div className="flex items-center gap-2"><Progress value={p.progress} /><span className="muted w-9 text-xs tabular-nums">{p.progress}%</span></div></td>
                  <td className="muted whitespace-nowrap">{fmtDate(p.end_date)}</td><td className="muted max-w-xs text-xs">{p.status !== "completed" && p.health_reasons.join(" · ")}</td></tr>))}
            </tbody></table>
            {!rows.length && <Empty>No projects.</Empty>}
          </div>
        </div>
      ) : view === "board" ? (
        <div className="grid gap-3 md:grid-cols-4">
          {PROJECT_STATUSES.map((s) => (
            <div key={s} className="rounded-xl bg-zinc-100/70 p-2 dark:bg-zinc-900" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && isManager) move(drag, s); setDrag(null); }}>
              <div className="mb-2 flex justify-between px-1 text-xs font-medium"><span>{label(s)}</span><span className="muted">{rows.filter((p) => p.status === s).length}</span></div>
              <div className="space-y-2">{rows.filter((p) => p.status === s).map((p) => <div key={p.id} draggable={isManager} onDragStart={() => setDrag(p.id)}><ProjectCard p={p} /></div>)}</div>
            </div>
          ))}
        </div>
      ) : (
        <Card pad={false}><div className="p-3"><Gantt rows={rows.map((p) => ({ id: p.id, name: p.name, href: `/projects/${p.id}`, start: p.start_date, end: p.end_date,
          progress: p.progress, tone: p.status === "completed" ? "completed" : p.health, sub: p.client ?? undefined }))} /></div></Card>
      )}
      {adding && <ProjectForm onClose={() => setAdding(false)} onSaved={() => reload()} />}
    </>
  );
}
