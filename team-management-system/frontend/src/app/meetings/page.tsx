"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MEETING_TYPES, MeetingForm } from "@/components/meetings";
import { useLookups } from "@/components/session";
import { EmployeeSelect } from "@/components/tasks";
import { Badge, Empty, ErrorBox, Loading, PageHeader } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate, label } from "@/lib/format";
import type { Meeting } from "@/lib/types";

export default function MeetingsPage() {
  const { employees } = useLookups();
  const [type, setType] = useState("");
  const [person, setPerson] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [adding, setAdding] = useState(false);
  const qs = new URLSearchParams();
  if (type) qs.set("meeting_type", type);
  if (person) qs.set("employee_id", String(person));
  if (q.trim()) qs.set("q", q.trim());
  if (openOnly) qs.set("open_actions", "true");
  const { data, error, loading, reload } = useApi<Meeting[]>(`/meetings?${qs}`);
  return (
    <>
      <PageHeader title="Meeting notes" subtitle="1-on-1s, project reviews, team meetings and coaching sessions"
        actions={<button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> New notes</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Search notes…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{MEETING_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
        <div className="w-60"><EmployeeSelect value={person} onChange={setPerson} employees={employees} placeholder="Any attendee" /></div>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open actions only</label>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty>No meeting notes yet.</Empty> : (
        <div className="space-y-2">
          {data.map((m) => {
            const open = m.action_items.filter((a) => !a.done).length;
            return (
              <Link key={m.id} href={`/meetings/${m.id}`} className="panel block p-4 hover:shadow-md">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{m.title}</span><Badge tone="accent">{label(m.meeting_type)}</Badge>
                  {m.project_name && <Badge>{m.project_name}</Badge>}<span className="muted ml-auto text-xs">{fmtDate(m.date)}</span></div>
                <div className="muted mt-1 text-xs">{m.attendee_names.join(", ")}</div>
                {m.notes && <p className="mt-2 line-clamp-2 text-sm">{m.notes}</p>}
                {m.action_items.length > 0 && <div className="muted mt-2 text-xs">{open} open / {m.action_items.length} action items</div>}
              </Link>);
          })}
        </div>
      )}
      {adding && <MeetingForm onClose={() => setAdding(false)} onSaved={() => reload()} />}
    </>
  );
}
