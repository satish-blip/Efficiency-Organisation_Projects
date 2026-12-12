"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { label, relDue } from "@/lib/format";
import type { Employee, Priority, Project, Task, TaskStatus } from "@/lib/types";
import { useLookups } from "./session";
import { Badge, ErrorBox, Field, Modal, useToast } from "./ui";

export const TASK_STATUSES: TaskStatus[] = ["not_started", "in_progress", "blocked", "waiting", "completed"];
export const PRIORITIES: Priority[] = ["low", "medium", "high", "critical"];

export function EmployeeSelect({ value, onChange, employees, placeholder = "— None —", required }: {
  value: number | null | undefined; onChange: (v: number | null) => void; employees: Employee[]; placeholder?: string; required?: boolean;
}) {
  return (
    <select className="input" value={value ?? ""} required={required} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {employees.map((e) => <option key={e.id} value={e.id}>{e.name}{e.job_title ? ` — ${e.job_title}` : ""}</option>)}
    </select>
  );
}

export function ProjectSelect({ value, onChange, projects }: { value: number | null | undefined; onChange: (v: number | null) => void; projects: Project[] }) {
  return (
    <select className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">— No project —</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

export function TaskRow({ task, onChange, showProject = true }: { task: Task; onChange?: () => void; showProject?: boolean }) {
  const toast = useToast();
  const [t, setT] = useState(task);
  const [edit, setEdit] = useState(false);
  const update = async (patch: Partial<Task>) => {
    try {
      const n = await api<Task>(`/tasks/${t.id}`, { method: "PATCH", json: patch });
      setT(n);
      onChange?.();
    } catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <div className="hairline flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 last:border-b-0">
      <input type="checkbox" aria-label="Mark complete" checked={t.status === "completed"} onChange={(e) => update({ status: e.target.checked ? "completed" : "in_progress" })} />
      <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(true)}>
        <div className={`truncate text-sm font-medium ${t.status === "completed" ? "muted line-through" : ""}`}>{t.name}</div>
        <div className="muted truncate text-xs">
          {t.assignee_name ?? "Unassigned"}{showProject && t.project_name ? ` · ${t.project_name}` : ""}
        </div>
      </button>
      <Badge value={t.priority} />
      <select aria-label="Status" className="rounded-md border hairline bg-transparent px-1.5 py-0.5 text-xs" value={t.status} onChange={(e) => update({ status: e.target.value as TaskStatus })}>
        {TASK_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
      </select>
      <span className={`w-24 text-right text-xs ${t.is_overdue ? "font-medium text-rose-600" : "muted"}`}>{t.status === "completed" ? "Done" : relDue(t.due_date)}</span>
      {edit && <TaskForm open onClose={() => setEdit(false)} task={t} onSaved={(n) => { if (n) setT(n); onChange?.(); }} />}
    </div>
  );
}

export function TaskForm({ open, onClose, task, defaults, onSaved }: {
  open: boolean; onClose: () => void; task?: Task; defaults?: Partial<Task>; onSaved: (t: Task | null) => void;
}) {
  const { employees, projects } = useLookups();
  const toast = useToast();
  const init = task ?? { name: "", description: "", assignee_id: null, project_id: null, priority: "medium", due_date: null, progress: 0, status: "not_started", ...defaults };
  const [f, setF] = useState<Partial<Task>>(init);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Task, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { name: f.name, description: f.description || null, assignee_id: f.assignee_id, project_id: f.project_id,
      priority: f.priority, due_date: f.due_date || null, progress: Number(f.progress ?? 0), status: f.status };
    try {
      const saved = task ? await api<Task>(`/tasks/${task.id}`, { method: "PATCH", json: body }) : await api<Task>("/tasks", { method: "POST", json: body });
      toast(task ? "Task updated" : "Task created");
      onSaved(saved); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  const remove = async () => {
    if (!task || !confirmDelete()) return;
    try { await api(`/tasks/${task.id}`, { method: "DELETE" }); toast("Task moved to recycle bin"); onSaved(null); onClose(); }
    catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open={open} onClose={onClose} title={task ? "Edit task" : "New task"}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Task name" className="col-span-2"><input className="input" required value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Description" className="col-span-2"><textarea className="input min-h-20" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label="Assignee"><EmployeeSelect value={f.assignee_id} onChange={(v) => set("assignee_id", v)} employees={employees} placeholder="Unassigned" /></Field>
        <Field label="Project"><ProjectSelect value={f.project_id} onChange={(v) => set("project_id", v)} projects={projects} /></Field>
        <Field label="Priority"><select className="input" value={f.priority} onChange={(e) => set("priority", e.target.value)}>{PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></Field>
        <Field label="Status"><select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field label="Due date"><input type="date" className="input" value={f.due_date ?? ""} onChange={(e) => set("due_date", e.target.value)} /></Field>
        <Field label={`Progress (${f.progress ?? 0}%)`}><input type="range" min={0} max={100} step={5} className="w-full" value={f.progress ?? 0} onChange={(e) => set("progress", Number(e.target.value))} /></Field>
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex items-center gap-2">
          {task && <button type="button" className="btn btn-danger" onClick={remove}>Delete</button>}
          {task?.project_id && <Link className="muted text-xs hover:underline" href={`/projects/${task.project_id}`}>Open project</Link>}
          <button type="button" className="btn ml-auto" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

export function confirmDelete(what = "this item") {
  return window.confirm(`Move ${what} to the recycle bin? You can restore it later.`);
}

/** Kanban board grouped by status; drag a card to another column to change its status. */
export function TaskBoard({ tasks, onChange }: { tasks: Task[]; onChange: () => void }) {
  const toast = useToast();
  const [drag, setDrag] = useState<number | null>(null);
  const [edit, setEdit] = useState<Task | null>(null);
  const move = async (id: number, status: TaskStatus) => {
    try { await api(`/tasks/${id}`, { method: "PATCH", json: { status } }); onChange(); }
    catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <div className="grid gap-3 overflow-x-auto md:grid-cols-5">
      {TASK_STATUSES.map((s) => {
        const col = tasks.filter((t) => t.status === s);
        return (
          <div key={s} className="min-w-56 rounded-xl bg-zinc-100/70 p-2 dark:bg-zinc-900"
            onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, s); setDrag(null); }}>
            <div className="mb-2 flex items-center justify-between px-1 text-xs font-medium"><span>{label(s)}</span><span className="muted">{col.length}</span></div>
            <div className="space-y-2">
              {col.map((t) => (
                <div key={t.id} draggable onDragStart={() => setDrag(t.id)} onClick={() => setEdit(t)}
                  className="panel cursor-grab p-2.5 text-sm shadow-sm active:cursor-grabbing">
                  <div className="font-medium">{t.name}</div>
                  <div className="muted mt-1 text-xs">{t.assignee_name ?? "Unassigned"}{t.project_name ? ` · ${t.project_name}` : ""}</div>
                  <div className="mt-2 flex items-center gap-2"><Badge value={t.priority} />
                    <span className={`ml-auto text-xs ${t.is_overdue ? "text-rose-600" : "muted"}`}>{t.status === "completed" ? "" : relDue(t.due_date)}</span></div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {edit && <TaskForm open onClose={() => setEdit(null)} task={edit} onSaved={() => onChange()} />}
    </div>
  );
}
