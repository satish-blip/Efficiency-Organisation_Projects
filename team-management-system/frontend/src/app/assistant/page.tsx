"use client";

import { Printer, Send, Sparkles } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useLookups, useSession } from "@/components/session";
import { Card, ErrorBox, PageHeader, Tabs } from "@/components/ui";
import { api, useApi } from "@/lib/api";

interface Msg { role: "user" | "assistant"; content: string; note?: string }
const SUGGESTIONS = ["Who reports to whom?", "What is Satish currently working on?", "Which projects are behind schedule?",
  "Which employees are overloaded?", "Who has capacity available?", "Show recent feedback for Aisha", "Show all tasks for IFRS 17",
  "What are the biggest risks in the team?"];

function Chat({ aiEnabled }: { aiEnabled: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs]);
  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    const history = msgs.map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [...m, { role: "user", content: question }]);
    setQ(""); setBusy(true);
    try {
      const r = await api<{ answer: string; note?: string }>("/assistant/ask", { method: "POST", json: { question, history } });
      setMsgs((m) => [...m, { role: "assistant", content: r.answer, note: r.note }]);
    } catch (e) { setMsgs((m) => [...m, { role: "assistant", content: `⚠️ ${(e as Error).message}` }]); }
    finally { setBusy(false); }
  };
  return (
    <Card pad={false}>
      <div className="h-[58vh] space-y-4 overflow-y-auto p-4">
        {!msgs.length && (
          <div className="mx-auto max-w-xl py-8 text-center">
            <Sparkles className="mx-auto text-indigo-500" />
            <p className="mt-2 font-medium">Ask about your team</p>
            <p className="muted text-sm">{aiEnabled ? "Answers use live data you're allowed to see." : "Running in built-in mode (no AI key configured): common questions are answered directly from your data."}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{SUGGESTIONS.map((s) => <button key={s} className="btn text-xs" onClick={() => ask(s)}>{s}</button>)}</div>
          </div>)}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={m.role === "user" ? "max-w-[80%] rounded-2xl bg-indigo-600 px-3.5 py-2 text-sm text-white" : "prose-tms max-w-none"}>
              {m.role === "user" ? m.content : <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>}
              {m.note && <p className="muted text-xs">{m.note}</p>}
            </div>
          </div>))}
        {busy && <div className="muted animate-pulse text-sm">Thinking…</div>}
        <div ref={end} />
      </div>
      <form className="hairline flex gap-2 border-t p-3" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(q); }}>
        <input className="input" placeholder="Ask a question…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button className="btn btn-primary" disabled={busy || !q.trim()} aria-label="Send"><Send size={15} /></button>
      </form>
    </Card>
  );
}

function Reports({ types }: { types: Record<string, string> }) {
  const { isManager, me } = useSession();
  const { employees } = useLookups();
  const available = Object.entries(types).filter(([k]) => isManager || k === "development_summary");
  const [type, setType] = useState(available[0]?.[0] ?? "development_summary");
  const [person, setPerson] = useState(me?.employee?.name ?? "");
  const [narrative, setNarrative] = useState(true);
  const [out, setOut] = useState<{ title: string; markdown: string; ai_narrative: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true); setError(null);
    try { setOut(await api("/assistant/report", { method: "POST", json: { report_type: type, person: person || null, narrative } })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const downloadMd = () => {
    if (!out) return;
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([out.markdown], { type: "text/markdown" })), download: `${out.title}.md` });
    a.click();
  };
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label><span className="label">Report</span><select className="input" value={type} onChange={(e) => setType(e.target.value)}>{available.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {type === "development_summary" && <label><span className="label">Person</span>
            <select className="input" value={person} onChange={(e) => setPerson(e.target.value)}>{employees.map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}</select></label>}
          <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" checked={narrative} onChange={(e) => setNarrative(e.target.checked)} /> AI executive summary</label>
          <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? "Generating…" : "Generate"}</button>
        </div>
      </Card>
      <ErrorBox error={error} />
      {out && (
        <Card title={out.title} actions={<div className="no-print flex gap-2"><button className="btn" onClick={downloadMd}>Download .md</button><button className="btn" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button></div>}>
          <div className="prose-tms"><ReactMarkdown remarkPlugins={[remarkGfm]}>{out.markdown}</ReactMarkdown></div>
        </Card>)}
    </div>
  );
}

export default function AssistantPage() {
  const { data } = useApi<{ ai_enabled: boolean; report_types: Record<string, string> }>("/assistant/status");
  const [tab, setTab] = useState<"chat" | "reports">("chat");
  return (
    <>
      <PageHeader title="AI assistant" subtitle={data?.ai_enabled ? "Powered by Claude, using only data you have access to" : "Built-in mode"}
        actions={<Tabs value={tab} onChange={setTab} options={[{ value: "chat", label: "Ask" }, { value: "reports", label: "Reports" }]} />} />
      {tab === "chat" ? <Chat aiEnabled={!!data?.ai_enabled} /> : data && <Reports types={data.report_types} />}
    </>
  );
}
