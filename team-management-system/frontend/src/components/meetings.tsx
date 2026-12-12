"use client";

import { Plus, X } from "lucide-react";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { label, today } from "@/lib/format";
import type { ActionItem, Meeting, MeetingType } from "@/lib/types";
import { useLookups } from "./session";
import { confirmDelete, EmployeeSelect, ProjectSelect } from "./tasks";
import { ErrorBox, Field, Modal, useToast } from "./ui";

export const MEETING_TYPES: MeetingType[] = ["one_on_one", "project_review", "team_meeting", "coaching"];

export function MeetingForm({ meeting, defaults, onClose, onSaved }: { meeting?: Meeting; defaults?: Partial<Meeting>; onClose: () => void; onSaved: (m: Meeting | null) => void }) {
  const { employees, projects } = useLookups();
  const toast = useToast();
  const [f, setF] = useState<Partial<Meeting>>(meeting ?? { date: today(), meeting_type: "one_on_one", title: "", attendee_ids: [], action_items: [], ...defaults });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Meeting, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const items = f.action_items ?? [];
  const setItem = (i: number, patch: Partial<ActionItem>) => set("action_items", items.map((a, k) => (k === i ? { ...a, ...patch } : a)));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { date: f.date, meeting_type: f.meeting_type, title: f.title, notes: f.notes || null, decisions: f.decisions || null,
      project_id: f.project_id ?? null, attendee_ids: f.attendee_ids ?? [], action_items: items.filter((a) => a.description.trim()) };
    try {
      const saved = meeting ? await api<Meeting>(`/meetings/${meeting.id}`, { method: "PATCH", json: body }) : await api<Meeting>("/meetings", { method: "POST", json: body });
      toast("Meeting saved"); onSaved(saved); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  const remove = async () => {
    if (!meeting || !confirmDelete("these notes")) return;
    try { await api(`/meetings/${meeting.id}`, { method: "DELETE" }); toast("Moved to recycle bin"); onSaved(null); onClose(); } catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open onClose={onClose} title={meeting ? "Edit meeting notes" : "New meeting notes"} wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Title" className="col-span-2"><input className="input" required value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} /></Field>
        <Field label="Date"><input type="date" className="input" required value={f.date ?? ""} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Type"><select className="input" value={f.meeting_type} onChange={(e) => set("meeting_type", e.target.value)}>{MEETING_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="Attendees" className="col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {(f.attendee_ids ?? []).map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-sm dark:bg-zinc-800">
              {employees.find((e) => e.id === id)?.name ?? id}<button type="button" aria-label="Remove" onClick={() => set("attendee_ids", (f.attendee_ids ?? []).filter((x) => x !== id))}><X size={12} /></button></span>)}
          </div>
          <div className="mt-1.5"><EmployeeSelect value={null} onChange={(v) => v && set("attendee_ids", [...new Set([...(f.attendee_ids ?? []), v])])} employees={employees.filter((e) => !(f.attendee_ids ?? []).includes(e.id))} placeholder="Add attendee…" /></div>
        </Field>
        <Field label="Linked project" className="col-span-2"><ProjectSelect value={f.project_id} onChange={(v) => set("project_id", v)} projects={projects} /></Field>
        <Field label="Notes" className="col-span-2"><textarea className="input min-h-28" value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></Field>
        <Field label="Decisions" className="col-span-2"><textarea className="input min-h-16" value={f.decisions ?? ""} onChange={(e) => set("decisions", e.target.value)} /></Field>
        <div className="col-span-2">
          <span className="label">Action items</span>
          <div className="space-y-1.5">
            {items.map((a, i) => (
              <div key={i} className="flex gap-2">
                <input type="checkbox" checked={a.done} onChange={(e) => setItem(i, { done: e.target.checked })} aria-label="Done" />
                <input className="input" value={a.description} placeholder="Action" onChange={(e) => setItem(i, { description: e.target.value })} />
                <div className="w-48 shrink-0"><EmployeeSelect value={a.owner_id} onChange={(v) => setItem(i, { owner_id: v })} employees={employees} placeholder="Owner" /></div>
                <input type="date" className="input w-36 shrink-0" value={a.due_date ?? ""} onChange={(e) => setItem(i, { due_date: e.target.value || null })} aria-label="Due" />
                <button type="button" className="muted" aria-label="Remove" onClick={() => set("action_items", items.filter((_, k) => k !== i))}><X size={14} /></button>
              </div>))}
          </div>
          <button type="button" className="btn mt-2" onClick={() => set("action_items", [...items, { description: "", owner_id: null, due_date: null, done: false }])}><Plus size={14} /> Action item</button>
        </div>
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex gap-2">{meeting && <button type="button" className="btn btn-danger" onClick={remove}>Delete</button>}
          <button type="button" className="btn ml-auto" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}
