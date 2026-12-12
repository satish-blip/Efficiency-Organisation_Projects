"use client";

import { Bookmark, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Badge, Card, Empty, PageHeader, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";

interface Result { type: string; id: number; title: string; subtitle: string | null; url: string }
interface Saved { id: number; name: string; query: string; filters: { types?: string } | null }
const TYPES = ["employee", "project", "task", "feedback", "meeting"];

function SearchInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [types, setTypes] = useState<string[]>(sp.get("types")?.split(",") ?? []);
  const [results, setResults] = useState<Result[] | null>(null);
  const saved = useApi<Saved[]>("/saved-searches");
  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return; }
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ q, limit: "30" });
      if (types.length) qs.set("types", types.join(","));
      api<{ results: Result[] }>(`/search?${qs}`).then((r) => setResults(r.results)).catch(() => {});
      router.replace(`/search?${qs}`);
    }, 200);
    return () => clearTimeout(t);
  }, [q, types, router]);
  const save = async () => {
    const name = window.prompt("Name this search", q);
    if (!name) return;
    await api("/saved-searches", { method: "POST", json: { name, query: q, filters: types.length ? { types: types.join(",") } : null } });
    toast("Search saved"); saved.reload();
  };
  return (
    <>
      <PageHeader title="Search" subtitle="Full-text search across people, projects, tasks, feedback and meeting notes" />
      <div className="grid gap-4 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-3">
          <div className="flex gap-2"><input className="input text-base" autoFocus placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn" onClick={save} disabled={q.trim().length < 2}><Bookmark size={14} /> Save</button></div>
          <div className="flex flex-wrap gap-2">{TYPES.map((t) => (
            <label key={t} className="flex items-center gap-1.5 text-sm capitalize"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))} />{t}</label>))}</div>
          <Card pad={false}>
            {results === null ? <Empty>Type at least two characters.</Empty> : !results.length ? <Empty>No results.</Empty> : (
              <ul>{results.map((r) => (
                <li key={`${r.type}-${r.id}`} className="hairline border-b last:border-b-0"><Link href={r.url} className="flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <Badge>{r.type}</Badge><div className="min-w-0"><div className="truncate font-medium">{r.title}</div>{r.subtitle && <div className="muted truncate text-xs">{r.subtitle}</div>}</div></Link></li>))}</ul>)}
          </Card>
        </div>
        <Card title="Saved searches">
          <ul className="space-y-1.5 text-sm">{saved.data?.map((s) => (
            <li key={s.id} className="flex items-center gap-2"><button className="flex-1 text-left hover:underline" onClick={() => { setQ(s.query); setTypes(s.filters?.types?.split(",") ?? []); }}>{s.name}</button>
              <button className="muted" aria-label="Delete saved search" onClick={async () => { await api(`/saved-searches/${s.id}`, { method: "DELETE" }); saved.reload(); }}><Trash2 size={13} /></button></li>))}
            {!saved.data?.length && <li className="muted text-xs">Save a search to reuse it.</li>}</ul>
        </Card>
      </div>
    </>
  );
}

export default function SearchPage() { return <Suspense><SearchInner /></Suspense>; }
