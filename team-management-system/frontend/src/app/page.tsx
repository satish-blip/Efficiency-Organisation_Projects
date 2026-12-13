"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FeedbackMonth, FeedbackTrendChart, HealthBar, WorkloadChart } from "@/components/charts";
import { useSession } from "@/components/session";
import { TaskRow } from "@/components/tasks";
import { Badge, Card, Empty, ErrorBox, HealthDot, Loading, PageHeader, PersonLink, Progress, Stat, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate, label, relDue } from "@/lib/format";
import type { Feedback, Project, Task, Workload } from "@/lib/types";
import { AdvancedOptions } from "@/lib/minimalMode";

interface Executive {
  team_size: number; active_projects: number; project_health: Record<string, number>; at_risk_projects: Project[];
  open_tasks: number; overdue_tasks: number; blocked_tasks: number; capacity_utilisation_pct: number;
  workload_summary: Record<string, number>; overloaded: Workload[]; feedback_trends: FeedbackMonth[];
  upcoming_milestones: { id: number; name: string; due_date: string; project_id: number; project_name: string; overdue: boolean }[];
}
interface ManagerDash {
  direct_reports: { id: number; name: string; job_title: string | null }[]; team_size: number; workload: Workload[];
  overloaded: Workload[]; available: Workload[];
  allocation: { employee_id: number; employee_name: string; project_id: number; project_name: string; allocation_pct: number }[];
  upcoming_deadlines: Task[]; blocked_tasks: Task[]; recent_feedback: Feedback[]; no_feedback_90_days: { employee_id: number; name: string }[];
}
interface EmployeeDash {
  employee: { id: number; name: string; job_title: string | null } | null; current_projects: Project[]; tasks_due: Task[];
  overdue_count: number; due_this_week: number; feedback_received: Feedback[]; development_actions: Feedback[];
  meeting_actions: { id: number; description: string; due_date: string | null; meeting: string; meeting_date: string }[];
  workload: Workload | null;
}

function ExecutiveView() {
  const { data: d, error } = useApi<Executive>("/dashboards/executive");
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Team size" value={d.team_size} />
        <Stat label="Active projects" value={d.active_projects} />
        <Stat label="Open tasks" value={d.open_tasks} />
        <Stat label="Overdue tasks" value={d.overdue_tasks} tone={d.overdue_tasks ? "bad" : "ok"} />
        <Stat label="Blocked" value={d.blocked_tasks} tone={d.blocked_tasks ? "warn" : undefined} />
        <Stat label="Capacity utilisation" value={`${d.capacity_utilisation_pct}%`} hint={`${d.workload_summary.overloaded ?? 0} overloaded · ${d.workload_summary.available ?? 0} available`}
          tone={d.capacity_utilisation_pct > 95 ? "bad" : d.capacity_utilisation_pct > 85 ? "warn" : undefined} />
      </div>
      <AdvancedOptions block label="Charts, risks and milestones">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Project health">
          <HealthBar counts={d.project_health} />
          <ul className="mt-4 space-y-2">
            {d.at_risk_projects.map((p) => (
              <li key={p.id} className="flex items-start gap-2 text-sm">
                <span className="mt-1.5"><HealthDot health={p.health} /></span>
                <div className="min-w-0 flex-1"><Link href={`/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                  <div className="muted text-xs">{p.health_reasons.join(" · ")}</div></div>
                <span className="muted text-xs tabular-nums">{p.progress}%</span>
              </li>
            ))}
            {!d.at_risk_projects.length && <Empty>All active projects are on track.</Empty>}
          </ul>
        </Card>
        <Card title="Feedback trends (last 6 months)"><FeedbackTrendChart data={d.feedback_trends} /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Overloaded people">
          {d.overloaded.length ? (
            <table className="table"><thead><tr><th>Person</th><th>Allocation</th><th>Open</th><th>Overdue</th></tr></thead><tbody>
              {d.overloaded.map((w) => <tr key={w.employee_id}><td><PersonLink id={w.employee_id} name={w.name} /></td><td className="tabular-nums">{w.allocation_pct}%</td><td>{w.open_tasks}</td><td>{w.overdue_tasks}</td></tr>)}
            </tbody></table>) : <Empty>Nobody is overloaded.</Empty>}
        </Card>
        <Card title="Milestones in the next 30 days">
          <ul className="space-y-1.5 text-sm">
            {d.upcoming_milestones.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate"><Link className="hover:underline" href={`/projects/${m.project_id}`}>{m.project_name}</Link> · {m.name}</span>
                <span className={`shrink-0 text-xs ${m.overdue ? "text-rose-600" : "muted"}`}>{m.overdue ? relDue(m.due_date) : fmtDate(m.due_date)}</span>
              </li>
            ))}
            {!d.upcoming_milestones.length && <Empty>No milestones due.</Empty>}
          </ul>
        </Card>
      </div>
      </AdvancedOptions>
    </div>
  );
}

function ManagerView() {
  const { data: d, error, reload } = useApi<ManagerDash>("/dashboards/manager");
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="People in my team" value={d.team_size} hint={`${d.direct_reports.length} direct reports`} />
        <Stat label="Overloaded" value={d.overloaded.length} tone={d.overloaded.length ? "bad" : "ok"} />
        <Stat label="Available capacity" value={d.available.length} hint="people under 70% allocated" />
        <Stat label="Blocked / waiting" value={d.blocked_tasks.length} tone={d.blocked_tasks.length ? "warn" : undefined} />
      </div>
      <AdvancedOptions block label="Workload, deadlines and feedback">
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Workload distribution" className="xl:col-span-3"><WorkloadChart data={d.workload} /></Card>
        <Card title="Direct reports" className="xl:col-span-2">
          <ul className="space-y-2">{d.direct_reports.map((r) => {
            const w = d.workload.find((x) => x.employee_id === r.id);
            return (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                <div><PersonLink id={r.id} name={r.name} /><div className="muted text-xs">{r.job_title}</div></div>
                {w && <Badge value={w.status} />}
              </li>);
          })}</ul>
          {!!d.no_feedback_90_days.length && (
            <div className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              No feedback recorded in 90 days for: {d.no_feedback_90_days.map((x) => x.name).join(", ")}
            </div>)}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Upcoming deadlines (14 days)" pad={false}>
          {d.upcoming_deadlines.length ? d.upcoming_deadlines.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />) : <Empty>Nothing due.</Empty>}
        </Card>
        <Card title="Blocked work" pad={false}>
          {d.blocked_tasks.length ? d.blocked_tasks.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />) : <Empty>Nothing blocked.</Empty>}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Project allocation">
          <table className="table"><thead><tr><th>Person</th><th>Project</th><th className="text-right">Allocation</th></tr></thead><tbody>
            {d.allocation.map((a) => <tr key={`${a.employee_id}-${a.project_id}`}><td><PersonLink id={a.employee_id} name={a.employee_name} /></td>
              <td><Link href={`/projects/${a.project_id}`} className="hover:underline">{a.project_name}</Link></td><td className="text-right tabular-nums">{a.allocation_pct}%</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Recent feedback">
          <ul className="space-y-3">{d.recent_feedback.map((f) => (
            <li key={f.id} className="text-sm"><div className="flex items-center gap-2"><PersonLink id={f.employee_id} name={f.employee_name} /><Badge value={f.feedback_type} />
              <span className="muted ml-auto text-xs">{fmtDate(f.date)}</span></div><p className="muted mt-0.5 line-clamp-2">{f.comments}</p></li>))}
            {!d.recent_feedback.length && <Empty>No feedback yet.</Empty>}
          </ul>
        </Card>
      </div>
      </AdvancedOptions>
    </div>
  );
}

function EmployeeView() {
  const { data: d, error, reload } = useApi<EmployeeDash>("/dashboards/employee");
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  if (!d.employee) return <Empty>Your login isn&apos;t linked to a person in the directory yet. Ask an admin to link it.</Empty>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Current projects" value={d.current_projects.length} />
        <Stat label="Open tasks" value={d.tasks_due.length} hint={`${d.due_this_week} due this week`} />
        <Stat label="Overdue" value={d.overdue_count} tone={d.overdue_count ? "bad" : "ok"} />
        <Stat label="Allocation" value={`${d.workload?.allocation_pct ?? 0}%`} hint={label(d.workload?.status)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="My tasks" pad={false} actions={<Link href="/tasks" className="muted text-xs hover:underline">All tasks →</Link>}>
          {d.tasks_due.length ? d.tasks_due.slice(0, 12).map((t) => <TaskRow key={t.id} task={t} onChange={reload} />) : <Empty>No open tasks.</Empty>}
        </Card>
      <AdvancedOptions block label="Projects, actions and feedback">
        <Card title="My projects">
          <ul className="space-y-3">{d.current_projects.map((p) => (
            <li key={p.id}><div className="flex items-center gap-2 text-sm"><HealthDot health={p.health} /><Link href={`/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
              <span className="muted ml-auto text-xs">{fmtDate(p.end_date)}</span></div><div className="mt-1.5"><Progress value={p.progress} /></div></li>))}
            {!d.current_projects.length && <Empty>No active projects.</Empty>}
          </ul>
        </Card>
        <Card title="Development actions">
          <ul className="space-y-2 text-sm">
            {d.development_actions.map((f) => <li key={f.id} className="flex gap-2"><Badge value={f.follow_up_status} /><span>{f.follow_up_actions}</span></li>)}
            {d.meeting_actions.map((a) => <li key={`m${a.id}`} className="flex gap-2"><Badge tone="accent">Action</Badge><span>{a.description} <span className="muted text-xs">({a.meeting})</span></span></li>)}
            {!d.development_actions.length && !d.meeting_actions.length && <Empty>No open actions.</Empty>}
          </ul>
        </Card>
        <Card title="Feedback received">
          <ul className="space-y-3">{d.feedback_received.map((f) => (
            <li key={f.id} className="text-sm"><div className="flex items-center gap-2"><Badge value={f.feedback_type} /><span className="muted text-xs">from {f.reviewer_name ?? "—"}</span>
              {f.rating && <span className="text-xs">{"★".repeat(f.rating)}</span>}<span className="muted ml-auto text-xs">{fmtDate(f.date)}</span></div>
              <p className="mt-0.5">{f.comments}</p></li>))}
            {!d.feedback_received.length && <Empty>No feedback yet.</Empty>}
          </ul>
        </Card>
      </AdvancedOptions>
      </div>
    </div>
  );
}

type View = "executive" | "manager" | "me";

export default function Dashboard() {
  const { me, isManager, isAdmin } = useSession();
  const [view, setView] = useState<View>("me");
  useEffect(() => { setView(isAdmin ? "executive" : isManager ? "manager" : "me"); }, [isAdmin, isManager]);
  const options: { value: View; label: string }[] = [
    ...(isManager ? [{ value: "executive" as View, label: "Executive" }, { value: "manager" as View, label: "Manager" }] : []),
    ...(me?.employee ? [{ value: "me" as View, label: "My work" }] : []),
  ];
  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}${me?.employee ? ", " + me.employee.name.split(" ")[0] : ""}`}
        subtitle={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        actions={options.length > 1 ? <Tabs value={view} onChange={setView} options={options} /> : undefined} />
      {view === "executive" && <ExecutiveView />}
      {view === "manager" && <ManagerView />}
      {view === "me" && <EmployeeView />}
    </>
  );
}
