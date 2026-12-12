"use client";

import { LayoutGrid, List, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmployeeForm } from "@/components/people";
import { useLookups, useSession } from "@/components/session";
import { Avatar, Badge, Empty, ErrorBox, Loading, PageHeader, PersonLink } from "@/components/ui";
import { useApi } from "@/lib/api";
import type { Employee } from "@/lib/types";

export default function PeoplePage() {
  const { isManager } = useSession();
  const { teams } = useLookups();
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [manager, setManager] = useState("");
  const [grid, setGrid] = useState(true);
  const [adding, setAdding] = useState(false);
  const { data, error, loading, reload } = useApi<Employee[]>("/employees");
  const managers = useMemo(() => (data ?? []).filter((e) => e.direct_report_count > 0), [data]);
  const rows = (data ?? []).filter((e) =>
    (!q || `${e.name} ${e.job_title ?? ""} ${e.skills.join(" ")}`.toLowerCase().includes(q.toLowerCase())) &&
    (!team || String(e.team_id) === team) && (!manager || String(e.manager_id) === manager));

  return (
    <>
      <PageHeader title="People" subtitle={`${data?.length ?? "…"} people in the team directory`}
        actions={isManager && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add person</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search name, title or skill…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <select className="input max-w-48" value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Filter by team">
          <option value="">All teams</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.member_count})</option>)}
        </select>
        <select className="input max-w-56" value={manager} onChange={(e) => setManager(e.target.value)} aria-label="Filter by manager">
          <option value="">Any manager</option>{managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <div className="ml-auto flex gap-1">
          <button className={`btn ${grid ? "bg-zinc-100 dark:bg-zinc-800" : ""}`} onClick={() => setGrid(true)} aria-label="Card view"><LayoutGrid size={15} /></button>
          <button className={`btn ${!grid ? "bg-zinc-100 dark:bg-zinc-800" : ""}`} onClick={() => setGrid(false)} aria-label="Table view"><List size={15} /></button>
        </div>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : !rows.length ? <Empty>No one matches those filters.</Empty> : grid ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map((e) => (
            <Link key={e.id} href={`/people/${e.id}`} className="panel flex gap-3 p-4 transition hover:shadow-md">
              <Avatar name={e.name} size={40} />
              <div className="min-w-0">
                <div className="truncate font-medium">{e.name}</div>
                <div className="muted truncate text-sm">{e.job_title}</div>
                <div className="muted mt-1 truncate text-xs">{e.team_name ?? "No team"}{e.manager_name ? ` · reports to ${e.manager_name}` : ""}</div>
                <div className="mt-2 flex flex-wrap gap-1">{e.skills.slice(0, 3).map((s) => <Badge key={s} tone="neutral">{s}</Badge>)}</div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table"><thead><tr><th>Name</th><th>Job title</th><th>Team</th><th>Manager</th><th>Reports</th><th>Skills</th></tr></thead><tbody>
            {rows.map((e) => <tr key={e.id}><td><PersonLink id={e.id} name={e.name} /></td><td>{e.job_title}</td><td>{e.team_name}</td>
              <td><PersonLink id={e.manager_id} name={e.manager_name} /></td><td className="tabular-nums">{e.direct_report_count || ""}</td><td className="muted text-xs">{e.skills.join(", ")}</td></tr>)}
          </tbody></table>
        </div>
      )}
      {adding && <EmployeeForm onClose={() => setAdding(false)} onSaved={() => reload()} />}
    </>
  );
}
