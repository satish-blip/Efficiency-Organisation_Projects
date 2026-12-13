"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { Gantt, ProjectForm } from "@/components/projects";
import { invalidateLookups, useLookups } from "@/components/session";
import { confirmDelete, EmployeeSelect, QuickAdd, TaskBoard, TaskForm, TaskRow } from "@/components/tasks";
import { Badge, Card, Empty, ErrorBox, HealthDot, Loading, PersonLink, Progress, Stat, Tabs, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDate, label, relDue } from "@/lib/format";
import type { Member, Meeting, ProjectDetail, Task } from "@/lib/types";

// Tasks carry only a due date, so the Gantt shows each as the working week leading up to it.
const weekBefore = (d: string | null) => d ? new Date(new Date(d + "T00:00:00").getTime() - 6 * 86400000).toISOString().slice(0, 10) : null;

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const { employees } = useLookups();
  const { data, error, reload } = useApi<{ project: ProjectDetail; tasks: Task[]; can_edit: boolean }>(`/projects/${id}`);
  const meetings = useApi<Meeting[]>(`/meetings?project_id=${id}`);
  const [editing, setEditing] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [taskView, setTaskView] = useState<"list" | "board" | "gantt">("list");
  const [newMember, setNewMember] = useState<{ employee_id: number | null; allocation_pct: number; role: string }>({ employee_id: null, allocation_pct: 20, role: "" });
  const [milestone, setMilestone] = useState({ name: "", due_date: "" });
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const { project: p, tasks, can_edit } = data;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast(ok); reload(); } catch (e) { toast((e as Error).message, "bad"); }
  };
  const saveMembers = (members: Partial<Member>[]) => run(() => api(`/projects/${p.id}/members`, { method: "PUT", json: members.map((m) => ({
    employee_id: m.employee_id, role: m.role || null, allocation_pct: Number(m.allocation_pct ?? 0), start_date: m.start_date ?? null, end_date: m.end_date ?? null })) }), "Team updated");
  const remove = async () => {
    if (!confirmDelete(p.name)) return;
    await run(() => api(`/projects/${p.id}`, { method: "DELETE" }));
    invalidateLookups(); window.location.href = "/projects";
  };

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <div className="muted text-xs"><Link href="/projects" className="hover:underline">Projects</Link> / {p.client ?? "Internal"}</div>
        <div className="mt-1 flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-xl font-semibold"><HealthDot health={p.health} />{p.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Badge value={p.status} /><Badge value={p.priority} />
              <span className="muted">PM: <PersonLink id={p.project_manager_id} name={p.project_manager_name} /> · {fmtDate(p.start_date)} – {fmtDate(p.end_date)}</span></div>
            {p.description && <p className="mt-3 max-w-3xl whitespace-pre-line text-sm">{p.description}</p>}
          </div>
          {can_edit && <div className="flex gap-2"><button className="btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button className="btn btn-danger" onClick={remove} aria-label="Delete project"><Trash2 size={14} /></button></div>}
        </div>
        {p.status !== "completed" && p.health_reasons.length > 0 && (
          <div className={`mt-4 rounded-lg px-3 py-2 text-sm ${p.health === "red" ? "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200" : "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200"}`}>
            <b>{label(p.health)}:</b> {p.health_reasons.join(" · ")}
          </div>)}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Progress" value={`${p.progress}%`} hint={<Progress value={p.progress} />} />
        <Stat label="Open tasks" value={p.open_tasks} />
        <Stat label="Overdue" value={p.overdue_tasks ?? 0} tone={p.overdue_tasks ? "bad" : undefined} />
        <Stat label="Team" value={p.members.length} hint={`${p.members.reduce((a, m) => a + m.allocation_pct, 0)}% total allocation`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Team members & allocation">
          <ul className="space-y-2">
            {p.members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <div className="min-w-0 flex-1"><PersonLink id={m.employee_id} name={m.employee_name} /><div className="muted text-xs">{m.role ?? "Member"}</div></div>
                {can_edit ? <input type="number" min={0} max={100} className="input w-20 text-right" defaultValue={m.allocation_pct} aria-label="Allocation %"
                  onBlur={(e) => Number(e.target.value) !== m.allocation_pct && saveMembers(p.members.map((x) => x.id === m.id ? { ...x, allocation_pct: Number(e.target.value) } : x))} />
                  : <span className="tabular-nums">{m.allocation_pct}%</span>}
                {can_edit && <button className="muted p-1" aria-label="Remove member" onClick={() => saveMembers(p.members.filter((x) => x.id !== m.id))}><X size={14} /></button>}
              </li>))}
            {!p.members.length && <Empty>No team members yet.</Empty>}
          </ul>
          {can_edit && (
            <div className="hairline mt-3 space-y-2 border-t pt-3">
              <EmployeeSelect value={newMember.employee_id} onChange={(v) => setNewMember({ ...newMember, employee_id: v })} employees={employees.filter((e) => !p.members.some((m) => m.employee_id === e.id))} placeholder="Add a person…" />
              <div className="flex gap-2"><input className="input" placeholder="Role" value={newMember.role} onChange={(e) => setNewMember({ ...newMember, role: e.target.value })} />
                <input type="number" className="input w-20" min={0} max={100} value={newMember.allocation_pct} onChange={(e) => setNewMember({ ...newMember, allocation_pct: Number(e.target.value) })} aria-label="Allocation %" />
                <button className="btn" disabled={!newMember.employee_id} onClick={() => { saveMembers([...p.members, newMember as Partial<Member>]); setNewMember({ employee_id: null, allocation_pct: 20, role: "" }); }}><Plus size={14} /></button></div>
            </div>)}
        </Card>
        <Card title="Milestones">
          <ul className="space-y-2">{p.milestones.map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={!can_edit} checked={m.status === "done"} aria-label="Done"
                onChange={(e) => run(() => api(`/projects/${p.id}/milestones/${m.id}`, { method: "PATCH", json: { name: m.name, due_date: m.due_date, status: e.target.checked ? "done" : "pending" } }))} />
              <span className={`flex-1 ${m.status === "done" ? "muted line-through" : ""}`}>{m.name}</span>
              <span className={`text-xs ${m.status === "pending" && relDue(m.due_date).includes("overdue") ? "text-rose-600" : "muted"}`}>{m.status === "pending" ? relDue(m.due_date) : fmtDate(m.due_date)}</span>
              {can_edit && <button className="muted p-1" aria-label="Delete milestone" onClick={() => run(() => api(`/projects/${p.id}/milestones/${m.id}`, { method: "DELETE" }))}><X size={13} /></button>}
            </li>))}
            {!p.milestones.length && <Empty>No milestones.</Empty>}</ul>
          {can_edit && <form className="hairline mt-3 flex gap-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/projects/${p.id}/milestones`, { method: "POST", json: { name: milestone.name, due_date: milestone.due_date || null } }), "Milestone added"); setMilestone({ name: "", due_date: "" }); }}>
            <input className="input" required placeholder="New milestone" value={milestone.name} onChange={(e) => setMilestone({ ...milestone, name: e.target.value })} />
            <input type="date" className="input w-40" value={milestone.due_date} onChange={(e) => setMilestone({ ...milestone, due_date: e.target.value })} aria-label="Due date" />
            <button className="btn"><Plus size={14} /></button></form>}
        </Card>
        <Card title="Deliverables">
          <ul className="space-y-2">{p.deliverables.map((d) => (
            <li key={d.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={!can_edit} checked={d.done} aria-label="Done" onChange={(e) => run(() => api(`/projects/${p.id}/deliverables/${d.id}`, { method: "PATCH", json: { ...d, done: e.target.checked } }))} />
              <span className={`flex-1 ${d.done ? "muted line-through" : ""}`}>{d.name}</span><span className="muted text-xs">{fmtDate(d.due_date)}</span>
            </li>))}
            {!p.deliverables.length && <Empty>No deliverables.</Empty>}</ul>
          {can_edit && <button className="btn mt-3" onClick={() => { const name = prompt("Deliverable name"); if (name) run(() => api(`/projects/${p.id}/deliverables`, { method: "POST", json: { name } })); }}><Plus size={14} /> Add deliverable</button>}
        </Card>
      </div>

      <QuickAdd preset={{ project_id: p.id }} onAdded={reload} placeholder={`Add a task to ${p.name}… e.g. Draft paper @name fri`} />
      <Card title={`Tasks · ${tasks.length}`} pad={taskView !== "list"} actions={<div className="flex items-center gap-2">
        <Tabs value={taskView} onChange={setTaskView} options={[{ value: "list", label: "List" }, { value: "board", label: "Board" }, { value: "gantt", label: "Gantt" }]} />
        <button className="btn" onClick={() => setAddingTask(true)}><Plus size={14} /> Task</button></div>}>
        {!tasks.length ? <Empty>No tasks yet.</Empty> : taskView === "list" ? tasks.map((t) => <TaskRow key={`${t.id}-${t.version}`} task={t} onChange={reload} showProject={false} />)
          : taskView === "board" ? <TaskBoard tasks={tasks} onChange={reload} />
            : <Gantt rows={tasks.map((t) => ({ id: t.id, name: t.name, sub: t.assignee_name ?? undefined, start: weekBefore(t.due_date),
              end: t.due_date, progress: t.progress, tone: t.status === "completed" ? "completed" : t.is_overdue ? "red" : t.status === "blocked" ? "amber" : "neutral" }))} />}
      </Card>

      <Card title="Meeting notes">
        <ul className="space-y-2 text-sm">{meetings.data?.map((m) => <li key={m.id} className="flex gap-2"><Link className="hover:underline" href={`/meetings/${m.id}`}>{m.title}</Link><span className="muted ml-auto text-xs">{fmtDate(m.date)}</span></li>)}
          {!meetings.data?.length && <Empty>No meetings linked to this project.</Empty>}</ul>
      </Card>

      {editing && <ProjectForm project={p} onClose={() => setEditing(false)} onSaved={() => reload()} />}
      {addingTask && <TaskForm open onClose={() => setAddingTask(false)} defaults={{ project_id: p.id }} onSaved={() => reload()} />}
    </div>
  );
}
