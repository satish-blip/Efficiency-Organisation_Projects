"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { QuickAdd, TASK_STATUSES, TaskBoard, TaskForm, TaskRow } from "@/components/tasks";
import { Card, Empty, ErrorBox, Loading, PageHeader, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { label } from "@/lib/format";
import type { Task } from "@/lib/types";

type Scope = "mine" | "team" | "all";
type Filter = "open" | "overdue" | "due" | "blocked" | "all";

export default function TasksPage() {
  const { isManager, me } = useSession();
  const [scope, setScope] = useState<Scope>(me?.employee ? "mine" : "all");
  const [filter, setFilter] = useState<Filter>("open");
  const [layout, setLayout] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const params = new URLSearchParams({ view: scope });
  if (filter === "open") params.set("include_completed", "false");
  if (filter === "overdue") params.set("overdue", "true");
  if (filter === "due") params.set("due_within_days", "14");
  if (filter === "blocked") params.set("status", "blocked");
  if (q.trim()) params.set("q", q.trim());
  const { data, error, loading, reload } = useApi<Task[]>(`/tasks?${params}`);

  const groups = filter === "overdue" || filter === "due" ? null : TASK_STATUSES.filter((s) => s !== "completed" || filter === "all");

  return (
    <>
      <PageHeader title="Tasks" subtitle="Day-to-day work across projects"
        actions={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New task</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={scope} onChange={setScope} options={[
          ...(me?.employee ? [{ value: "mine" as Scope, label: "My tasks" }] : []),
          ...(isManager ? [{ value: "team" as Scope, label: "Team tasks" }] : []),
          { value: "all", label: "All visible" }]} />
        <Tabs value={filter} onChange={setFilter} options={[
          { value: "open", label: "Open" }, { value: "due", label: "Due ≤14d" }, { value: "overdue", label: "Overdue" },
          { value: "blocked", label: "Blocked" }, { value: "all", label: "Everything" }]} />
        <input className="input max-w-56" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ml-auto"><Tabs value={layout} onChange={setLayout} options={[{ value: "list", label: "List" }, { value: "board", label: "Board" }]} /></div>
      </div>
      <QuickAdd preset={scope === "mine" && me?.employee ? { assignee_id: me.employee.id } : {}} onAdded={reload}
        placeholder={scope === "mine" ? "Add a task for yourself… e.g. Send pack #IFRS fri (or @name for someone else)" : undefined} />
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty>No tasks match.</Empty> : layout === "board" ? (
        <TaskBoard tasks={data} onChange={reload} />
      ) : groups ? (
        <div className="space-y-4">
          {groups.map((s) => {
            const items = data.filter((t) => t.status === s);
            return items.length ? (
              <Card key={s} title={`${label(s)} · ${items.length}`} pad={false}>
                {items.map((t) => <TaskRow key={`${t.id}-${t.version}`} task={t} onChange={reload} />)}
              </Card>) : null;
          })}
        </div>
      ) : (
        <Card pad={false}>{data.map((t) => <TaskRow key={`${t.id}-${t.version}`} task={t} onChange={reload} />)}</Card>
      )}
      {creating && <TaskForm open onClose={() => setCreating(false)} defaults={{ assignee_id: me?.employee?.id ?? null }} onSaved={() => reload()} />}
    </>
  );
}
