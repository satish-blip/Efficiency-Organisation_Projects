"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { label } from "@/lib/format";
import type { Workload } from "@/lib/types";

const axis = { fontSize: 11, fill: "var(--muted)" };
const tooltipStyle = {
  contentStyle: { background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--text)" },
  labelStyle: { color: "var(--text)", fontWeight: 600 },
  cursor: { fill: "var(--panel-2)" },
};
const STATUS_FILL: Record<string, string> = { overloaded: "var(--status-bad)", balanced: "var(--series-1)", available: "var(--status-good)" };

/** Allocation % per person. Bars coloured by workload state (status colours, labelled in tooltip + legend below). */
export function WorkloadChart({ data }: { data: Workload[] }) {
  const rows = [...data].sort((a, b) => b.allocation_pct - a.allocation_pct).map((w) => ({ ...w, short: w.name.split(" ")[0] }));
  return (
    <div>
      <div style={{ height: Math.max(220, rows.length * 26) }}>
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={2}>
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
            <XAxis type="number" domain={[0, (max: number) => Math.max(120, Math.ceil(max / 20) * 20)]} tick={axis} unit="%" />
            <YAxis type="category" dataKey="name" width={120} tick={axis} />
            <ReferenceLine x={100} stroke="var(--muted)" strokeDasharray="3 3" label={{ value: "100%", fontSize: 10, fill: "var(--muted)", position: "top" }} />
            <Tooltip {...tooltipStyle} formatter={(v, _n, p) => [`${v}% allocated · ${p.payload.open_tasks} open tasks (${p.payload.overdue_tasks} overdue) · ${label(p.payload.status)}`, ""]} />
            <Bar dataKey="allocation_pct" radius={[0, 4, 4, 0]} barSize={14}>
              {rows.map((r) => <Cell key={r.employee_id} fill={STATUS_FILL[r.status]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="muted mt-2 flex flex-wrap gap-4 text-xs">
        {Object.entries(STATUS_FILL).map(([k, c]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{label(k)}</span>
        ))}
      </div>
    </div>
  );
}

const FB_TYPES = ["manager", "project", "peer", "development", "coaching"] as const;

export interface FeedbackMonth { month: string; count: number; avg_rating: number | null; by_type: Record<string, number> }

export function FeedbackTrendChart({ data }: { data: FeedbackMonth[] }) {
  const rows = data.map((m) => ({ month: m.month.slice(2), ...Object.fromEntries(FB_TYPES.map((t) => [t, m.by_type[t] ?? 0])) }));
  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ left: -16, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tick={axis} />
          <YAxis allowDecimals={false} tick={axis} />
          <Tooltip {...tooltipStyle} formatter={(v, n) => [v, label(String(n))]} />
          <Legend formatter={(v) => <span style={{ color: "var(--muted)", fontSize: 11 }}>{label(String(v))}</span>} iconSize={8} />
          {FB_TYPES.map((t, i) => (
            <Bar key={t} dataKey={t} stackId="a" fill={`var(--series-${i + 1})`} stroke="var(--panel)" strokeWidth={1}
              radius={i === FB_TYPES.length - 1 ? [4, 4, 0, 0] : undefined} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RatingTrendChart({ data }: { data: FeedbackMonth[] }) {
  const rows = data.filter((d) => d.avg_rating !== null).map((d) => ({ month: d.month.slice(2), rating: d.avg_rating }));
  if (rows.length < 2) return <div className="muted py-6 text-center text-sm">Not enough rated feedback yet.</div>;
  return (
    <div style={{ height: 180 }}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ left: -20, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tick={axis} />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={axis} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--muted)" }} formatter={(v) => [`${v} / 5`, "Average rating"]} />
          <Line dataKey="rating" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "var(--panel)" }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal stacked bar of project health with counts written in the legend (identity never colour-alone). */
export function HealthBar({ counts }: { counts: Record<string, number> }) {
  const total = (counts.green ?? 0) + (counts.amber ?? 0) + (counts.red ?? 0);
  const parts = [["red", "var(--status-bad)"], ["amber", "var(--status-warn)"], ["green", "var(--status-good)"]] as const;
  if (!total) return <div className="muted text-sm">No active projects.</div>;
  return (
    <div>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded">
        {parts.map(([k, c]) => counts[k] ? <div key={k} title={`${label(k)}: ${counts[k]}`} style={{ width: `${(counts[k] / total) * 100}%`, background: c }} /> : null)}
      </div>
      <div className="mt-2 flex gap-4 text-xs">
        {parts.map(([k, c]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
            <span className="muted">{label(k)}</span> <b className="tabular-nums">{counts[k] ?? 0}</b></span>
        ))}
      </div>
    </div>
  );
}
