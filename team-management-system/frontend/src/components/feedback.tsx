"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, label, today } from "@/lib/format";
import type { Feedback, FeedbackType, FollowUpStatus } from "@/lib/types";
import { useLookups, useSession } from "./session";
import { confirmDelete, EmployeeSelect, ProjectSelect } from "./tasks";
import { Badge, ErrorBox, Field, Modal, PersonLink, useToast } from "./ui";

export const FEEDBACK_TYPES: FeedbackType[] = ["manager", "project", "peer", "development", "coaching"];
export const FOLLOW_UP: FollowUpStatus[] = ["none", "open", "in_progress", "done"];

export function Stars({ n }: { n: number | null }) {
  if (!n) return null;
  return <span className="text-amber-500" aria-label={`${n} out of 5`}>{"★".repeat(n)}<span className="text-zinc-300 dark:text-zinc-700">{"★".repeat(5 - n)}</span></span>;
}

export function FeedbackItem({ f, onChange, showEmployee }: { f: Feedback; onChange?: () => void; showEmployee?: boolean }) {
  const [edit, setEdit] = useState(false);
  const { me, isAdmin, isManager } = useSession();
  const toast = useToast();
  const isSubject = me?.employee?.id === f.employee_id;
  const canEdit = isAdmin || me?.employee?.id === f.reviewer_id || (isManager && !isSubject);
  const setStatus = async (s: FollowUpStatus) => {
    try { await api(`/feedback/${f.id}`, { method: "PATCH", json: { follow_up_status: s } }); onChange?.(); }
    catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <li className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {showEmployee && <span className="font-medium"><PersonLink id={f.employee_id} name={f.employee_name} /></span>}
        <Badge value={f.feedback_type} />
        <span className="muted text-xs">from {f.reviewer_name ?? "—"} · {fmtDate(f.date)}</span>
        <Stars n={f.rating} />
        {canEdit && <button className="muted ml-auto text-xs hover:underline" onClick={() => setEdit(true)}>Edit</button>}
      </div>
      <p className="mt-1 whitespace-pre-line">{f.comments}</p>
      {f.follow_up_actions && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-md bg-zinc-50 px-2 py-1.5 text-xs dark:bg-zinc-900">
          <span className="font-medium">Follow-up:</span><span className="flex-1">{f.follow_up_actions}</span>
          {(canEdit || isSubject) ? (
            <select aria-label="Follow-up status" className="rounded border hairline bg-transparent px-1 py-0.5" value={f.follow_up_status} onChange={(e) => setStatus(e.target.value as FollowUpStatus)}>
              {FOLLOW_UP.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>) : <Badge value={f.follow_up_status} />}
        </div>
      )}
      {edit && <FeedbackForm feedback={f} onClose={() => setEdit(false)} onSaved={() => onChange?.()} />}
    </li>
  );
}

export function FeedbackForm({ feedback, defaults, onClose, onSaved }: {
  feedback?: Feedback; defaults?: Partial<Feedback>; onClose: () => void; onSaved: () => void;
}) {
  const { employees, projects } = useLookups();
  const { isManager, isAdmin, me } = useSession();
  const toast = useToast();
  const [f, setF] = useState<Partial<Feedback>>(feedback ?? {
    date: today(), feedback_type: isManager ? "manager" : "peer", rating: null, follow_up_status: "none", ...defaults,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Feedback, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const types = isManager ? FEEDBACK_TYPES : (["peer", "project"] as FeedbackType[]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { date: f.date, employee_id: f.employee_id, reviewer_id: isAdmin ? f.reviewer_id ?? null : undefined,
      feedback_type: f.feedback_type, comments: f.comments, rating: f.rating || null, follow_up_actions: f.follow_up_actions || null,
      follow_up_status: f.follow_up_status, project_id: f.project_id ?? null, meeting_id: f.meeting_id ?? null };
    try {
      if (feedback) await api(`/feedback/${feedback.id}`, { method: "PATCH", json: body });
      else await api("/feedback", { method: "POST", json: body });
      toast("Feedback saved"); onSaved(); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  const remove = async () => {
    if (!feedback || !confirmDelete("this feedback")) return;
    try { await api(`/feedback/${feedback.id}`, { method: "DELETE" }); toast("Feedback moved to recycle bin"); onSaved(); onClose(); }
    catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open onClose={onClose} title={feedback ? "Edit feedback" : "Record feedback"}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="About"><EmployeeSelect required value={f.employee_id} onChange={(v) => set("employee_id", v)} employees={employees.filter((x) => x.id !== me?.employee?.id || isAdmin)} placeholder="Choose person" /></Field>
        <Field label="Date"><input type="date" required className="input" value={f.date ?? ""} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Type"><select className="input" value={f.feedback_type} onChange={(e) => set("feedback_type", e.target.value)}>{types.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="Rating (optional)">
          <select className="input" value={f.rating ?? ""} onChange={(e) => set("rating", e.target.value ? Number(e.target.value) : null)}>
            <option value="">No rating</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} – {["Needs significant improvement", "Below expectations", "Meets expectations", "Exceeds expectations", "Outstanding"][n - 1]}</option>)}
          </select>
        </Field>
        {isAdmin && <Field label="Reviewer"><EmployeeSelect value={f.reviewer_id} onChange={(v) => set("reviewer_id", v)} employees={employees} /></Field>}
        <Field label="Project (optional)" className={isAdmin ? "" : "col-span-2"}><ProjectSelect value={f.project_id} onChange={(v) => set("project_id", v)} projects={projects} /></Field>
        <Field label="Comments" className="col-span-2"><textarea required className="input min-h-24" value={f.comments ?? ""} onChange={(e) => set("comments", e.target.value)} /></Field>
        <Field label="Follow-up actions" className="col-span-2"><textarea className="input min-h-14" value={f.follow_up_actions ?? ""} onChange={(e) => set("follow_up_actions", e.target.value)} /></Field>
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex gap-2">
          {feedback && <button type="button" className="btn btn-danger" onClick={remove}>Delete</button>}
          <button type="button" className="btn ml-auto" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
