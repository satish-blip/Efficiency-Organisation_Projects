"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { label, relDue } from "@/lib/format";
import { friday, inDays, nextMonday, parseQuick, type QuickTask } from "@/lib/quickAdd";
import type { Employee, Priority, Project, Task, TaskStatus } from "@/lib/types";
import { useLookups, useSession } from "./session";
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

/**
 * Quick add: type a task in plain words and press Enter ("Draft paper @Aisha #IFRS !high fri"), or paste many lines to add
 * them all. Shift+Enter starts a new line. The preview shows what was understood before anything is saved.
 */
export function QuickAdd({ preset = {}, onAdded, placeholder = "Add a task… e.g. Send pack @Tom #IFRS fri" }: {
  preset?: Partial<QuickTask>; onAdded: () => void; placeholder?: string;
}) {
  const { employees, projects } = useLookups();
  const { me } = useSession();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const ctx = { people: employees, projects, meId: me?.employee?.id ?? null };
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const parsed = lines.map((l) => parseQuick(l, ctx, preset)).filter((q) => q.name);
  const nameOf = (id: number | null | undefined, list: { id: number; name: string }[]) => list.find((x) => x.id === id)?.name;
  const submit = async () => {
    if (!parsed.length || busy) return;
    setBusy(true);
    let ok = 0;
    for (const q of parsed) {
      try {
        await api<Task>("/tasks", { method: "POST", json: { name: q.name, description: null, assignee_id: q.assignee_id ?? null, project_id: q.project_id ?? null,
          priority: q.priority ?? "medium", due_date: q.due_date ?? null, progress: q.status === "completed" ? 100 : 0, status: q.status ?? "not_started" } });
        ok++;
      } catch (e) { toast((e as Error).message, "bad"); break; }
    }
    setBusy(false);
    if (ok) { toast(ok === 1 ? `Added “${parsed[0].name}”` : `Added ${ok} tasks`); setText(""); onAdded(); }
    ref.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === "Escape" && text) { e.preventDefault(); setText(""); }
  };
  const chips = (q: QuickTask) => (
    <>
      {q.assignee_id ? <Badge tone="accent">👤 {nameOf(q.assignee_id, employees)}</Badge> : null}
      {q.project_id ? <Badge tone="accent">📁 {nameOf(q.project_id, projects)}</Badge> : null}
      {q.due_date ? <Badge tone="neutral">📅 {relDue(q.due_date)}</Badge> : null}
      {q.priority && q.priority !== "medium" ? <Badge value={q.priority} /> : null}
      {q.status ? <Badge value={q.status} /> : null}
      {q.missPerson ? <Badge tone="warn">No one called “{q.missPerson}”</Badge> : null}
      {q.missProject ? <Badge tone="warn">No project “{q.missProject}”</Badge> : null}
    </>
  );
  return (
    <div className="mb-4">
      <div className="panel flex items-start gap-2 p-1.5 pl-3 focus-within:ring-2 focus-within:ring-indigo-400/50">
        <span className="muted pt-1.5 text-lg leading-none" aria-hidden>+</span>
        <textarea ref={ref} rows={Math.min(8, Math.max(1, text.split("\n").length))} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
          placeholder={placeholder} aria-label="Quick add a task: press Enter to add" className="min-h-8 flex-1 resize-none bg-transparent py-1 text-sm outline-none" />
        <button type="button" className="btn btn-primary" disabled={!parsed.length || busy} onClick={submit}>Add</button>
      </div>
      {parsed.length === 1 && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs"><span className="muted">Will add:</span><b>{parsed[0].name}</b>{chips(parsed[0])}</div>}
      {parsed.length > 1 && (
        <div className="mt-1.5 text-xs"><b>{parsed.length} tasks</b> <span className="muted">will be added. Press Enter or Add.</span>
          <ul className="panel mt-1 max-h-44 divide-y overflow-auto">{parsed.slice(0, 50).map((q, i) => <li key={i} className="flex flex-wrap items-center gap-1.5 px-2 py-1"><b>{q.name}</b>{chips(q)}</li>)}</ul>
        </div>
      )}
      {!text && <p className="muted mt-1 text-xs">@name assignee · #project · !high priority · a day at the end (fri, tomorrow, 20 dec, in 2w) · paste many lines to add many · Shift+Enter for a new line</p>}
    </div>
  );
}

const DUE_CHIPS = () => [["Today", inDays(0)], ["Tomorrow", inDays(1)], ["Friday", friday()], ["Next week", nextMonday()], ["In 2 weeks", inDays(14)], ["No date", ""]] as const;

export function TaskForm({ open, onClose, task, defaults, onSaved }: {
  open: boolean; onClose: () => void; task?: Task; defaults?: Partial<Task>; onSaved: (t: Task | null) => void;
}) {
  const { employees, projects } = useLookups();
  const toast = useToast();
  const init = task ?? { name: "", description: "", assignee_id: null, project_id: null, priority: "medium", due_date: null, progress: 0, status: "not_started", ...defaults };
  const [f, setF] = useState<Partial<Task>>(init);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(!!(task && (task.description || task.progress)));
  const set = (k: keyof Task, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent, again = false) => {
    e.preventDefault();
    const body = { name: f.name, description: f.description || null, assignee_id: f.assignee_id, project_id: f.project_id,
      priority: f.priority, due_date: f.due_date || null, progress: Number(f.progress ?? 0), status: f.status };
    try {
      const saved = task ? await api<Task>(`/tasks/${task.id}`, { method: "PATCH", json: body }) : await api<Task>("/tasks", { method: "POST", json: body });
      onSaved(saved);
      if (again) { toast("Saved. Ready for the next one."); setF((x) => ({ ...init, assignee_id: x.assignee_id, project_id: x.project_id, due_date: x.due_date, priority: x.priority })); setError(null); return; }
      toast(task ? "Task updated" : "Task created");
      onClose();
    } catch (err) { setError((err as Error).message); }
  };
  const remove = async () => {
    if (!task || !confirmDelete()) return;
    try { await api(`/tasks/${task.id}`, { method: "DELETE" }); toast("Task moved to recycle bin"); onSaved(null); onClose(); }
    catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open={open} onClose={onClose} title={task ? "Edit task" : "New task"}>
      <form onSubmit={(e) => submit(e)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }} className="grid grid-cols-2 gap-3">
        <Field label="Task name" className="col-span-2"><input className="input text-base font-medium" required autoFocus value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} placeholder="What needs doing?" /></Field>
        <Field label="Assignee"><EmployeeSelect value={f.assignee_id} onChange={(v) => set("assignee_id", v)} employees={employees} placeholder="Unassigned" /></Field>
        <Field label="Project"><ProjectSelect value={f.project_id} onChange={(v) => set("project_id", v)} projects={projects} /></Field>
        <Field label="Due date" className="col-span-2">
          <input type="date" className="input" value={f.due_date ?? ""} onChange={(e) => set("due_date", e.target.value)} />
          <span className="mt-1.5 flex flex-wrap gap-1">{DUE_CHIPS().map(([l, d]) => (
            <button key={l} type="button" onClick={() => set("due_date", d || null)}
              className={`rounded-full border hairline px-2 py-0.5 text-xs ${(f.due_date ?? "") === d ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "muted"}`}>{l}</button>))}</span>
        </Field>
        <Field label="Priority" className="col-span-2"><span className="flex flex-wrap gap-1.5">{PRIORITIES.map((p) => (
          <button key={p} type="button" aria-pressed={f.priority === p} onClick={() => set("priority", p)}
            className={`rounded-full border hairline px-3 py-1 text-sm ${f.priority === p ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : ""}`}>{label(p)}</button>))}</span></Field>
        {task && <Field label="Status" className="col-span-2"><select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>}
        <div className="col-span-2">
          <button type="button" className="muted text-xs font-medium hover:underline" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "▾" : "▸"} More details (progress, description{task ? "" : ", status"})</button>
        </div>
        {more && <>
          {!task && <Field label="Status"><select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>}
          <Field label={`Progress (${f.progress ?? 0}%)`} className={task ? "col-span-2" : ""}><input type="range" min={0} max={100} step={5} className="w-full" value={f.progress ?? 0} onChange={(e) => set("progress", Number(e.target.value))} /></Field>
          <Field label="Description" className="col-span-2"><textarea className="input min-h-20" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
        </>}
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex flex-wrap items-center gap-2">
          {task && <button type="button" className="btn btn-danger" onClick={remove}>Delete</button>}
          {task?.project_id && <Link className="muted text-xs hover:underline" href={`/projects/${task.project_id}`}>Open project</Link>}
          {!task && <button type="button" className="btn" onClick={(e) => submit(e, true)}>Save &amp; add another</button>}
          <span className="muted ml-auto hidden text-xs sm:inline">Ctrl+Enter saves</span>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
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
