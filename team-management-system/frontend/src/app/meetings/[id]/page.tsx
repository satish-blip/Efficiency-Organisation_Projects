"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { FeedbackForm, FeedbackItem } from "@/components/feedback";
import { MeetingForm } from "@/components/meetings";
import { Badge, Card, Empty, ErrorBox, Loading, PersonLink, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDate, label, relDue } from "@/lib/format";
import type { Feedback, Meeting } from "@/lib/types";

export default function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const { data, error, reload } = useApi<{ meeting: Meeting; feedback: Feedback[]; action_item_owners: Record<string, string>; can_edit: boolean }>(`/meetings/${id}`);
  const [editing, setEditing] = useState(false);
  const [fb, setFb] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const m = data.meeting;
  const toggle = async (i: number) => {
    const items = m.action_items.map((a, k) => (k === i ? { ...a, done: !a.done } : a));
    try { await api(`/meetings/${m.id}`, { method: "PATCH", json: { action_items: items } }); reload(); } catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <div className="muted text-xs"><Link href="/meetings" className="hover:underline">Meeting notes</Link> / {fmtDate(m.date)}</div>
        <div className="mt-1 flex flex-wrap items-start gap-3">
          <div className="flex-1"><h1 className="text-xl font-semibold">{m.title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Badge tone="accent">{label(m.meeting_type)}</Badge>
              {m.project_id && <Link href={`/projects/${m.project_id}`} className="hover:underline">{m.project_name}</Link>}</div>
            <div className="mt-2 text-sm">Attendees: {m.attendee_ids.map((aid, i) => <span key={aid}>{i ? ", " : ""}<PersonLink id={aid} name={m.attendee_names[i]} /></span>)}</div></div>
          {data.can_edit && <button className="btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Notes" className="lg:col-span-2">
          {m.notes ? <p className="whitespace-pre-line text-sm">{m.notes}</p> : <Empty>No notes.</Empty>}
          {m.decisions && <><div className="label mt-4">Decisions</div><p className="whitespace-pre-line text-sm">{m.decisions}</p></>}
        </Card>
        <Card title="Action items">
          <ul className="space-y-2">{m.action_items.map((a, i) => (
            <li key={a.id ?? i} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={a.done} disabled={!data.can_edit} onChange={() => toggle(i)} aria-label="Done" />
              <div><div className={a.done ? "muted line-through" : ""}>{a.description}</div>
                <div className="muted text-xs">{a.owner_id ? data.action_item_owners[String(a.owner_id)] : "No owner"}{a.due_date && !a.done ? ` · ${relDue(a.due_date)}` : ""}</div></div></li>))}
            {!m.action_items.length && <Empty>No action items.</Empty>}</ul>
        </Card>
      </div>
      <Card title="Linked feedback" actions={<button className="btn" onClick={() => setFb(true)}>Record feedback from this meeting</button>}>
        <ul className="space-y-4">{data.feedback.map((f) => <FeedbackItem key={f.id} f={f} onChange={reload} showEmployee />)}
          {!data.feedback.length && <Empty>No feedback linked.</Empty>}</ul>
      </Card>
      {editing && <MeetingForm meeting={m} onClose={() => setEditing(false)} onSaved={(x) => x ? reload() : (window.location.href = "/meetings")} />}
      {fb && <FeedbackForm defaults={{ meeting_id: m.id, project_id: m.project_id, feedback_type: m.meeting_type === "coaching" || m.meeting_type === "one_on_one" ? "coaching" : "project", employee_id: m.attendee_ids[1] ?? m.attendee_ids[0] }} onClose={() => setFb(false)} onSaved={() => reload()} />}
    </div>
  );
}
