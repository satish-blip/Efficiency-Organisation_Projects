"use client";

import { ChevronRight, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { FeedbackForm, FeedbackItem } from "@/components/feedback";
import { EmployeeForm } from "@/components/people";
import { invalidateLookups, useSession } from "@/components/session";
import { confirmDelete, TaskRow } from "@/components/tasks";
import { Avatar, Badge, Card, Empty, ErrorBox, Loading, PersonLink, Progress, Stat, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDate, label } from "@/lib/format";
import type { Employee, Feedback, Task, Workload } from "@/lib/types";

interface ProjectLink { project_id: number; name: string; client: string | null; status: string; role: string | null; allocation_pct: number; start_date: string | null; end_date: string | null }
interface Profile {
  employee: Employee; reporting_chain: { id: number; name: string; job_title: string | null }[];
  direct_reports: { id: number; name: string; job_title: string | null }[];
  matrix_managers: { id: number; name: string; type: string }[]; matrix_reports: { id: number; name: string; type: string }[];
  current_projects: ProjectLink[]; past_projects: ProjectLink[]; managed_projects: { id: number; name: string; status: string }[];
  can_edit: boolean; can_view_details: boolean; active_tasks?: Task[]; feedback?: Feedback[];
  rating_trend?: { direction: string; recent_avg: number | null; previous_avg: number | null }; workload?: Workload | null;
}

export default function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, isManager } = useSession();
  const toast = useToast();
  const { data: p, error, reload } = useApi<Profile>(`/employees/${id}`);
  const [editing, setEditing] = useState(false);
  const [giving, setGiving] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!p) return <Loading />;
  const e = p.employee;
  const isSelf = me?.employee?.id === e.id;
  const canDelete = p.can_edit && !isSelf && isManager;

  const remove = async () => {
    if (!confirmDelete(e.name)) return;
    try { await api(`/employees/${e.id}`, { method: "DELETE" }); invalidateLookups(); toast(`${e.name} moved to recycle bin`); window.location.href = "/people"; }
    catch (err) { toast((err as Error).message, "bad"); }
  };

  return (
    <div className="space-y-4">
      {/* 1. Who is this person / who do they report to */}
      <div className="panel p-5">
        <nav className="muted mb-3 flex flex-wrap items-center gap-1 text-xs" aria-label="Reporting chain">
          {[...p.reporting_chain].reverse().map((m) => <span key={m.id} className="inline-flex items-center gap-1"><Link className="hover:underline" href={`/people/${m.id}`}>{m.name}</Link><ChevronRight size={12} /></span>)}
          <span className="font-medium text-[var(--text)]">{e.name}</span>
        </nav>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={e.name} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">{e.name}</h1>
            <div className="muted">{e.job_title}{e.team_name ? ` · ${e.team_name}` : ""}</div>
            <div className="mt-2 text-sm">Reports to <PersonLink id={e.manager_id} name={e.manager_name ?? "nobody (top of organisation)"} />
              {p.matrix_managers.map((m) => <span key={m.id}> · <Badge tone="accent">{label(m.type)}</Badge> <PersonLink id={m.id} name={m.name} /></span>)}
            </div>
            {!!e.skills.length && <div className="mt-2 flex flex-wrap gap-1">{e.skills.map((s) => <Badge key={s}>{s}</Badge>)}</div>}
          </div>
          <div className="flex gap-2">
            {p.can_view_details && !isSelf && <button className="btn" onClick={() => setGiving(true)}>Give feedback</button>}
            {(p.can_edit || isSelf) && <button className="btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>}
            {canDelete && <button className="btn btn-danger" onClick={remove} aria-label="Delete"><Trash2 size={14} /></button>}
          </div>
        </div>
        {/* 2. What do they do */}
        {(e.responsibilities || e.notes) && (
          <div className="hairline mt-4 grid gap-4 border-t pt-4 text-sm md:grid-cols-2">
            {e.responsibilities && <div><div className="label">Areas of responsibility</div><p className="whitespace-pre-line">{e.responsibilities}</p></div>}
            {e.notes && <div><div className="label">Manager notes</div><p className="whitespace-pre-line">{e.notes}</p></div>}
          </div>
        )}
      </div>

      {p.workload && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Allocation" value={`${p.workload.allocation_pct}%`} hint={label(p.workload.status)} tone={p.workload.status === "overloaded" ? "bad" : p.workload.status === "available" ? "ok" : undefined} />
          <Stat label="Active projects" value={p.workload.active_projects} />
          <Stat label="Open tasks" value={p.workload.open_tasks} hint={`${p.workload.due_this_week} due this week`} />
          <Stat label="Overdue" value={p.workload.overdue_tasks} tone={p.workload.overdue_tasks ? "bad" : undefined} />
        </div>
      )}

      {/* 3. What work are they currently doing */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Current projects">
          <ul className="space-y-3">{p.current_projects.map((x) => (
            <li key={x.project_id}><div className="flex items-center gap-2 text-sm"><Link href={`/projects/${x.project_id}`} className="font-medium hover:underline">{x.name}</Link>
              <Badge value={x.status} /><span className="muted ml-auto text-xs">{x.role} · {x.allocation_pct}%</span></div>
              <div className="mt-1.5"><Progress value={x.allocation_pct} /></div></li>))}
            {!p.current_projects.length && <Empty>No current projects.</Empty>}
          </ul>
          {!!p.managed_projects.length && <div className="muted mt-4 text-xs">Project manager of: {p.managed_projects.map((m, i) => <span key={m.id}>{i ? ", " : ""}<Link href={`/projects/${m.id}`} className="hover:underline">{m.name}</Link></span>)}</div>}
        </Card>
        <Card title="Active tasks" pad={false}>
          {!p.can_view_details ? <Empty>Task details are visible to this person&apos;s managers.</Empty>
            : p.active_tasks?.length ? p.active_tasks.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />) : <Empty>No open tasks.</Empty>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={`Direct reports (${p.direct_reports.length})`}>
          <ul className="space-y-2 text-sm">{p.direct_reports.map((r) => <li key={r.id}><PersonLink id={r.id} name={r.name} /><div className="muted text-xs">{r.job_title}</div></li>)}
            {p.matrix_reports.map((r) => <li key={`m${r.id}`}><PersonLink id={r.id} name={r.name} /> <Badge tone="accent">{label(r.type)}</Badge></li>)}
            {!p.direct_reports.length && !p.matrix_reports.length && <Empty>No reports.</Empty>}</ul>
        </Card>
        <Card title="Feedback history" className="lg:col-span-2"
          actions={p.rating_trend && p.rating_trend.direction !== "insufficient-data" && <Badge value={p.rating_trend.direction} tone={p.rating_trend.direction === "improving" ? "ok" : p.rating_trend.direction === "declining" ? "bad" : "neutral"}>{label(p.rating_trend.direction)} · avg {p.rating_trend.recent_avg}</Badge>}>
          {!p.can_view_details ? <Empty>Feedback is visible to this person and their managers.</Empty> : (
            <ul className="space-y-4">{p.feedback?.map((f) => <FeedbackItem key={f.id} f={f} onChange={reload} />)}
              {!p.feedback?.length && <Empty>No feedback recorded.</Empty>}</ul>)}
          {p.can_view_details && <Link href={`/feedback?employee=${e.id}`} className="muted mt-3 block text-xs hover:underline">Open coaching timeline →</Link>}
        </Card>
      </div>

      {!!p.past_projects.length && (
        <Card title="Past projects">
          <table className="table"><thead><tr><th>Project</th><th>Client</th><th>Role</th><th>Period</th></tr></thead><tbody>
            {p.past_projects.map((x) => <tr key={x.project_id}><td><Link href={`/projects/${x.project_id}`} className="hover:underline">{x.name}</Link></td><td>{x.client}</td><td>{x.role}</td><td className="muted">{fmtDate(x.start_date)} – {fmtDate(x.end_date)}</td></tr>)}
          </tbody></table>
        </Card>
      )}

      {editing && <EmployeeForm employee={e} selfOnly={isSelf && !isManager} onClose={() => setEditing(false)} onSaved={() => reload()} />}
      {giving && <FeedbackForm defaults={{ employee_id: e.id }} onClose={() => setGiving(false)} onSaved={() => reload()} />}
    </div>
  );
}
