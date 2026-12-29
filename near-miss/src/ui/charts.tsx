import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export function useWidth(): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(0);
  useLayoutEffect(() => { const e = ref.current!; const f = () => { const x = Math.floor(e.clientWidth); if (x) set(x); }; f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, []);
  return [ref, w];
}
export function ticks(lo: number, hi: number, n: number): number[] {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= raw * 0.999)!;
  const out: number[] = []; for (let x = Math.ceil(lo / s - 1e-9) * s; x <= hi + s * 1e-6; x += s) out.push(Number(x.toPrecision(12))); return out;
}
export interface Plot { w: number; h: number; l: number; r: number; t: number; b: number; x: (v: number) => number; y: (v: number) => number }
interface Box { h: number; x: [number, number]; y: [number, number]; l?: number; r?: number; t?: number; b?: number; logx?: boolean; logy?: boolean; label: string; children: (p: Plot) => ComponentChildren; hover?: (v: number, p: Plot) => { at: number; tip: ComponentChildren } | null }
/** An SVG drawn at its real pixel width, so type never scales. Hovering or arrowing reads values. */
export function Chart({ h, x, y, l = 52, r = 14, t = 14, b = 30, logx, logy, label, children, hover }: Box) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null);
  const f = (v: number, d: [number, number], log?: boolean) => (log ? Math.log(v / d[0]) / Math.log(d[1] / d[0]) : (v - d[0]) / (d[1] - d[0] || 1));
  const p: Plot = { w, h, l, r, t, b, x: (v) => l + f(v, x, logx) * (w - l - r), y: (v) => h - b - f(v, y, logy) * (h - t - b) };
  const hit = at !== null && hover && w ? hover(at, p) : null;
  const move = (e: PointerEvent) => { if (!hover) return; const q = ((e.clientX - (e.currentTarget as Element).getBoundingClientRect().left) - l) / (w - l - r); setAt(q < -0.02 || q > 1.02 ? null : x[0] + Math.max(0, Math.min(1, q)) * (x[1] - x[0])); };
  const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d || !hover) return; e.preventDefault(); setAt(Math.max(x[0], Math.min(x[1], (at ?? x[0]) + (d * (x[1] - x[0])) / 60))); };
  return (
    <div class="chart" ref={ref} style={{ minHeight: h }}>
      {w > 0 && <svg width={w} height={h} role="img" aria-label={label} tabIndex={hover ? 0 : undefined} onPointerMove={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>{children(p)}{hit && <line class="cross" x1={hit.at} x2={hit.at} y1={t} y2={h - b} />}</svg>}
      {hit && <div class="tip" role="status" style={hit.at > w / 2 ? { right: w - hit.at + 12 } : { left: hit.at + 12 }}>{hit.tip}</div>}
    </div>
  );
}
export const XAxis = ({ p, at, fmt, title }: { p: Plot; at: number[]; fmt: (v: number) => string; title?: string }) => (
  <g>{at.map((v) => <text class="tick" x={Math.max(p.l, Math.min(p.w - 2, p.x(v)))} y={p.h - p.b + 18} text-anchor={p.x(v) > p.w - 26 ? 'end' : p.x(v) < 22 ? 'start' : 'middle'}>{fmt(v)}</text>)}{title && <text class="axis" x={p.w - p.r} y={p.h - 2} text-anchor="end">{title}</text>}</g>
);
export const YAxis = ({ p, at, fmt }: { p: Plot; at: number[]; fmt: (v: number) => string }) => (
  <g>{at.map((v) => <><line class="grid" x1={p.l} x2={p.w - p.r} y1={p.y(v)} y2={p.y(v)} /><text class="tick" x={p.l - 8} y={p.y(v) + 4} text-anchor="end">{fmt(v)}</text></>)}</g>
);
