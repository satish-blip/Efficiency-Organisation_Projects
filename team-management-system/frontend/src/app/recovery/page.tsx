"use client";

import { History, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Tabs, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

interface BinItem { entity_type: string; id: number; label: string; deleted_at: string; deleted_by: string | null }
interface Version { id: number; version: number; action: string; changed_at: string; changed_by: string | null; snapshot: Record<string, unknown> }
interface AuditEntry { id: number; at: string; username: string | null; action: string; entity_type: string | null; entity_id: number | null; summary: string | null; changes: Record<string, [unknown, unknown]> | null }

const TYPES = ["employee", "project", "task", "feedback", "meeting", "team"];
const HIDDEN = new Set(["id", "created_at", "updated_at", "deleted_by_id"]);

export function VersionHistory({ type, id, onClose }: { type: string; id: number; onClose: () => void }) {
  const toast = useToast();
  const { data, error, reload } = useApi<Version[]>(`/versions/${type}/${id}`);
  const revert = async (v: Version) => {
    if (!window.confirm(`Revert to version ${v.version}? The current state stays in the history.`)) return;
    try { await api(`/versions/${type}/${id}/revert/${v.id}`, { method: "POST" }); toast("Reverted"); reload(); } catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <Modal open onClose={onClose} title={`Version history · ${type} #${id}`} wide>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <ol className="space-y-3">
          {data.map((v, i) => {
            const prev = data[i + 1]?.snapshot ?? {};
            const changed = Object.entries(v.snapshot).filter(([k, val]) => !HIDDEN.has(k) && JSON.stringify(prev[k]) !== JSON.stringify(val));
            return (
              <li key={v.id} className="panel p-3">
                <div className="flex items-center gap-2 text-sm"><b>v{v.version}</b><Badge>{v.action}</Badge><span className="muted text-xs">{fmtDateTime(v.changed_at)} by {v.changed_by ?? "system"}</span>
                  {i > 0 && v.action !== "delete" && <button className="btn ml-auto text-xs" onClick={() => revert(v)}><RotateCcw size={12} /> Revert to this</button>}</div>
                <div className="mt-2 grid gap-x-4 text-xs sm:grid-cols-2">{changed.map(([k, val]) => <div key={k}><span className="muted">{k}:</span> {String(Array.isArray(val) ? val.join(", ") : val ?? "—").slice(0, 160)}</div>)}</div>
              </li>);
          })}
        </ol>)}
    </Modal>
  );
}

function RecycleBin() {
  const toast = useToast();
  const { isAdmin } = useSession();
  const [type, setType] = useState("");
  const { data, error, loading, reload } = useApi<BinItem[]>(`/recycle-bin${type ? `?entity_type=${type}` : ""}`);
  const [history, setHistory] = useState<BinItem | null>(null);
  const restore = async (i: BinItem) => { try { await api(`/recycle-bin/${i.entity_type}/${i.id}/restore`, { method: "POST" }); toast(`Restored ${i.label}`); reload(); } catch (e) { toast((e as Error).message, "bad"); } };
  const purge = async (i: BinItem) => {
    if (!window.confirm(`Permanently delete "${i.label}"? This cannot be undone (backups still contain it).`)) return;
    try { await api(`/recycle-bin/${i.entity_type}/${i.id}`, { method: "DELETE" }); toast("Deleted permanently"); reload(); } catch (e) { toast((e as Error).message, "bad"); }
  };
  return (
    <Card pad={false} title="Recycle bin" actions={<select className="input w-40" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>}>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty>The recycle bin is empty.</Empty> : (
        <table className="table"><thead><tr><th>Item</th><th>Type</th><th>Deleted</th><th>By</th><th></th></tr></thead><tbody>
          {data.map((i) => <tr key={`${i.entity_type}-${i.id}`}><td className="font-medium">{i.label}</td><td><Badge>{i.entity_type}</Badge></td><td>{fmtDateTime(i.deleted_at)}</td><td>{i.deleted_by ?? "—"}</td>
            <td className="whitespace-nowrap text-right"><button className="btn mr-1 text-xs" onClick={() => setHistory(i)}><History size={12} /> History</button>
              <button className="btn btn-primary mr-1 text-xs" onClick={() => restore(i)}><RotateCcw size={12} /> Restore</button>
              {isAdmin && <button className="btn btn-danger text-xs" onClick={() => purge(i)} aria-label="Delete permanently"><Trash2 size={12} /></button>}</td></tr>)}
        </tbody></table>)}
      {history && <VersionHistory type={history.entity_type} id={history.id} onClose={() => setHistory(null)} />}
    </Card>
  );
}

export function AuditLog() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [type, setType] = useState("");
  const qs = new URLSearchParams({ limit: "200" });
  if (q) qs.set("q", q); if (action) qs.set("action", action); if (type) qs.set("entity_type", type);
  const { data, error } = useApi<AuditEntry[]>(`/audit-log?${qs}`);
  const [history, setHistory] = useState<{ type: string; id: number } | null>(null);
  return (
    <Card pad={false} title="Audit log" actions={<div className="flex gap-2">
      <input className="input w-48" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      <select className="input w-32" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action"><option value="">Any action</option>
        {["create", "update", "delete", "restore", "revert", "import", "export", "backup", "restore", "login", "login_failed", "assistant"].map((a, i) => <option key={a + i}>{a}</option>)}</select>
      <select className="input w-32" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">Any type</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>}>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <table className="table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th><th>Changes</th></tr></thead><tbody>
          {data.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{fmtDateTime(a.at)}</td><td>{a.username}</td><td><Badge>{a.action}</Badge></td>
            <td>{a.summary}{a.entity_type && a.entity_id && TYPES.includes(a.entity_type) && <button className="muted ml-2 text-xs hover:underline" onClick={() => setHistory({ type: a.entity_type!, id: a.entity_id! })}>history</button>}</td>
            <td className="muted max-w-sm text-xs">{a.changes && Object.entries(a.changes).slice(0, 4).map(([k, v]) => <div key={k}>{k}: {Array.isArray(v) ? `${String(v[0] ?? "—")} → ${String(v[1] ?? "—")}` : String(v)}</div>)}</td></tr>)}
        </tbody></table>)}
      {history && <VersionHistory type={history.type} id={history.id} onClose={() => setHistory(null)} />}
    </Card>
  );
}

export default function RecoveryPage() {
  const [tab, setTab] = useState<"bin" | "audit">("bin");
  return (
    <>
      <PageHeader title="Recycle bin & history" subtitle="Restore deleted items, roll back changes and review the audit trail"
        actions={<Tabs value={tab} onChange={setTab} options={[{ value: "bin", label: "Recycle bin" }, { value: "audit", label: "Audit log" }]} />} />
      {tab === "bin" ? <RecycleBin /> : <AuditLog />}
    </>
  );
}
