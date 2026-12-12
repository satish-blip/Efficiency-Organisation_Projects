"use client";

import { Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FeedbackMonth, FeedbackTrendChart, RatingTrendChart } from "@/components/charts";
import { FEEDBACK_TYPES, FeedbackForm, FeedbackItem, Stars } from "@/components/feedback";
import { useLookups } from "@/components/session";
import { EmployeeSelect } from "@/components/tasks";
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate, label } from "@/lib/format";
import type { Feedback } from "@/lib/types";

interface TimelineItem { kind: "feedback" | "meeting"; date: string; title: string; by?: string; rating?: number | null; body: string | null;
  follow_up?: string | null; follow_up_status?: string; decisions?: string | null; id: number; action_items?: { description: string; done: boolean }[] }
interface Timeline { items: TimelineItem[]; rating_trend: { direction: string; recent_avg: number | null; previous_avg: number | null }; open_follow_ups: number; completed_follow_ups: number }

function TimelineView({ employeeId }: { employeeId: number }) {
  const { data, error } = useApi<Timeline>(`/feedback/timeline/${employeeId}`);
  const trends = useApi<{ monthly: FeedbackMonth[] }>(`/feedback/trends?employee_id=${employeeId}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Coaching timeline" className="lg:col-span-2">
        <ol className="hairline relative ml-2 border-l">
          {data.items.map((i) => (
            <li key={`${i.kind}${i.id}`} className="mb-5 ml-4">
              <span className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-[var(--panel)] ${i.kind === "meeting" ? "bg-indigo-500" : "bg-amber-400"}`} />
              <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{i.title}</span>{i.by && <span className="muted text-xs">by {i.by}</span>}
                <Stars n={i.rating ?? null} /><span className="muted ml-auto text-xs">{fmtDate(i.date)}</span></div>
              {i.body && <p className="mt-1 whitespace-pre-line text-sm">{i.body}</p>}
              {i.decisions && <p className="muted mt-1 text-xs"><b>Decisions:</b> {i.decisions}</p>}
              {i.follow_up && <p className="mt-1 text-xs"><b>Follow-up:</b> {i.follow_up} <Badge value={i.follow_up_status} /></p>}
              {i.action_items?.map((a, k) => <p key={k} className="muted text-xs">{a.done ? "☑" : "☐"} {a.description}</p>)}
            </li>
          ))}
        </ol>
        {!data.items.length && <Empty>No feedback or coaching sessions yet.</Empty>}
      </Card>
      <div className="space-y-4">
        <Card title="Improvement tracking">
          <div className="text-sm">Rating trend: <Badge value={data.rating_trend.direction} tone={data.rating_trend.direction === "improving" ? "ok" : data.rating_trend.direction === "declining" ? "bad" : "neutral"}>{label(data.rating_trend.direction)}</Badge></div>
          <div className="muted mt-1 text-xs">Recent average {data.rating_trend.recent_avg ?? "—"} vs previous {data.rating_trend.previous_avg ?? "—"}</div>
          <div className="mt-3 text-sm">Follow-ups: <b>{data.completed_follow_ups}</b> done, <b>{data.open_follow_ups}</b> open</div>
        </Card>
        <Card title="Average rating by month">{trends.data ? <RatingTrendChart data={trends.data.monthly} /> : <Loading />}</Card>
      </div>
    </div>
  );
}

function FeedbackPageInner() {
  const sp = useSearchParams();
  const { employees } = useLookups();
  const [employee, setEmployee] = useState<number | null>(sp.get("employee") ? Number(sp.get("employee")) : null);
  const [type, setType] = useState("");
  const [view, setView] = useState<"list" | "timeline">(sp.get("employee") ? "timeline" : "list");
  const [adding, setAdding] = useState(false);
  const qs = new URLSearchParams();
  if (employee) qs.set("employee_id", String(employee));
  if (type) qs.set("feedback_type", type);
  const { data, error, loading, reload } = useApi<Feedback[]>(`/feedback?${qs}`);
  const trends = useApi<{ monthly: FeedbackMonth[] }>(`/feedback/trends?months=12${employee ? `&employee_id=${employee}` : ""}`);
  return (
    <>
      <PageHeader title="Feedback & development" subtitle="Coaching, feedback and development log"
        actions={<button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Record feedback</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-64"><EmployeeSelect value={employee} onChange={(v) => { setEmployee(v); if (!v) setView("list"); }} employees={employees} placeholder="Everyone I can see" /></div>
        <select className="input max-w-48" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{FEEDBACK_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
        {employee && <Tabs value={view} onChange={setView} options={[{ value: "timeline", label: "Coaching timeline" }, { value: "list", label: "List" }]} />}
      </div>
      {view === "timeline" && employee ? <TimelineView employeeId={employee} /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title={`Feedback history${data ? ` · ${data.length}` : ""}`} className="lg:col-span-2">
            <ErrorBox error={error} />
            {loading && !data ? <Loading /> : <ul className="space-y-5">{data?.map((f) => <FeedbackItem key={`${f.id}-${f.version}`} f={f} onChange={reload} showEmployee />)}
              {!data?.length && <Empty>No feedback yet.</Empty>}</ul>}
          </Card>
          <Card title="Trend analysis (12 months)">{trends.data ? <><FeedbackTrendChart data={trends.data.monthly} /><div className="mt-4"><div className="label">Average rating</div><RatingTrendChart data={trends.data.monthly} /></div></> : <Loading />}</Card>
        </div>
      )}
      {adding && <FeedbackForm defaults={employee ? { employee_id: employee } : undefined} onClose={() => setAdding(false)} onSaved={() => { reload(); trends.reload(); }} />}
    </>
  );
}

export default function FeedbackPage() { return <Suspense><FeedbackPageInner /></Suspense>; }
