"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, label } from "@/lib/format";
import type { Priority, Project, ProjectStatus } from "@/lib/types";
import { invalidateLookups, useLookups } from "./session";
import { EmployeeSelect, PRIORITIES } from "./tasks";
import { ErrorBox, Field, HealthDot, Modal, useToast } from "./ui";

export const PROJECT_STATUSES: ProjectStatus[] = ["not_started", "in_progress", "on_hold", "completed"];

export function ProjectForm({ project, onClose, onSaved }: { project?: Project; onClose: () => void; onSaved: (p: Project) => void }) {
  const { employees } = useLookups();
  const toast = useToast();
  const [f, setF] = useState<Partial<Project>>(project ?? { name: "", status: "not_started", priority: "medium" });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Project, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { name: f.name, client: f.client || null, description: f.description || null, start_date: f.start_date || null,
      end_date: f.end_date || null, status: f.status, priority: f.priority, project_manager_id: f.project_manager_id ?? null };
    try {
      const saved = project ? await api<Project>(`/projects/${project.id}`, { method: "PATCH", json: body })
        : await api<Project>("/projects", { method: "POST", json: body });
      invalidateLookups(); toast("Project saved"); onSaved(saved); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open onClose={onClose} title={project ? "Edit project" : "New project"}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Project name" className="col-span-2"><input className="input" required value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Client"><input className="input" value={f.client ?? ""} onChange={(e) => set("client", e.target.value)} /></Field>
        <Field label="Project manager"><EmployeeSelect value={f.project_manager_id} onChange={(v) => set("project_manager_id", v)} employees={employees} /></Field>
        <Field label="Description" className="col-span-2"><textarea className="input min-h-20" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label="Start date"><input type="date" className="input" value={f.start_date ?? ""} onChange={(e) => set("start_date", e.target.value)} /></Field>
        <Field label="End date"><input type="date" className="input" value={f.end_date ?? ""} onChange={(e) => set("end_date", e.target.value)} /></Field>
        <Field label="Status"><select className="input" value={f.status} onChange={(e) => set("status", e.target.value as ProjectStatus)}>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field label="Priority"><select className="input" value={f.priority} onChange={(e) => set("priority", e.target.value as Priority)}>{PRIORITIES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}

export interface GanttRow { id: number; name: string; href?: string; start: string | null; end: string | null; progress: number; tone: string; sub?: string }

/** Lightweight Gantt/timeline: month grid, one bar per row, today marker. */
export function Gantt({ rows }: { rows: GanttRow[] }) {
  const dated = rows.filter((r) => r.start || r.end);
  const { min, max, months } = useMemo(() => {
    const ds = dated.flatMap((r) => [r.start, r.end]).filter(Boolean).map((d) => new Date(d + "T00:00:00").getTime());
    const now = Date.now();
    let lo = Math.min(...ds, now), hi = Math.max(...ds, now);
    const a = new Date(lo); a.setDate(1); lo = a.getTime();
    const b = new Date(hi); b.setMonth(b.getMonth() + 1, 1); hi = b.getTime();
    const ms: Date[] = [];
    for (const d = new Date(lo); d.getTime() < hi; d.setMonth(d.getMonth() + 1)) ms.push(new Date(d));
    return { min: lo, max: hi, months: ms };
  }, [dated]);
  if (!dated.length) return <div className="muted py-6 text-center text-sm">Add start and end dates to see the timeline.</div>;
  const pct = (d: string | number) => ((typeof d === "number" ? d : new Date(d + "T00:00:00").getTime()) - min) / (max - min) * 100;
  const color: Record<string, string> = { green: "var(--status-good)", amber: "var(--status-warn)", red: "var(--status-bad)", completed: "var(--muted)", neutral: "var(--series-1)" };
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[720px]">
        <div className="hairline ml-56 flex border-b text-xs">
          {months.map((m) => <div key={m.toISOString()} className="muted hairline flex-1 border-l px-1 py-1">{m.toLocaleDateString(undefined, { month: "short", year: "2-digit" })}</div>)}
        </div>
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 ml-56" style={{ left: 0, right: 0 }}>
            <div className="absolute inset-y-0 w-px bg-rose-500" style={{ left: `${pct(Date.now())}%` }} title="Today" />
          </div>
          {dated.map((r) => {
            const s = r.start ?? r.end!, e = r.end ?? r.start!;
            const left = pct(s), width = Math.max(pct(e) - left, 0.8);
            return (
              <div key={r.id} className="hairline flex items-center border-b py-1.5 text-sm">
                <div className="w-56 shrink-0 truncate pr-3">{r.href ? <Link href={r.href} className="hover:underline">{r.name}</Link> : r.name}
                  {r.sub && <div className="muted truncate text-xs">{r.sub}</div>}</div>
                <div className="relative h-6 flex-1">
                  <div className="absolute top-1 h-4 overflow-hidden rounded" title={`${r.name}: ${fmtDate(s)} – ${fmtDate(e)} · ${r.progress}%`}
                    style={{ left: `${left}%`, width: `${width}%`, background: `color-mix(in oklch, ${color[r.tone] ?? color.neutral} 30%, transparent)` }}>
                    <div className="h-full rounded" style={{ width: `${r.progress}%`, background: color[r.tone] ?? color.neutral }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ProjectCard({ p }: { p: Project }) {
  return (
    <Link href={`/projects/${p.id}`} className="panel block p-3 text-sm shadow-sm hover:shadow-md">
      <div className="flex items-center gap-2"><HealthDot health={p.health} /><span className="font-medium">{p.name}</span></div>
      <div className="muted mt-1 text-xs">{p.client ?? "Internal"} · {p.project_manager_name ?? "No PM"}</div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-full bg-indigo-500" style={{ width: `${p.progress}%` }} /></div>
      <div className="muted mt-1.5 flex justify-between text-xs"><span>{p.progress}% · {p.open_tasks} open</span><span>{fmtDate(p.end_date)}</span></div>
    </Link>
  );
}
