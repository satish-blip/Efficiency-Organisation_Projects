
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CurvePoint, TailResult } from '../core/tail.ts';
import type { Score } from '../core/cooke.ts';
import { money, num, pct } from '../core/format.ts';

export function useWidth(): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    setW(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const logTicks = (lo: number, hi: number, max: number): number[] => {
  const all: number[][] = [[1], [1, 3], [1, 2, 5]].map((ms) => {
    const out: number[] = [];
    for (let d = Math.floor(Math.log10(lo)); d <= Math.ceil(Math.log10(hi)); d++) for (const m of ms) { const v = Number((m * 10 ** d).toPrecision(3)); if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v); }
    return out;
  });
  return all.reverse().find((t) => t.length <= max) ?? all[all.length - 1].filter((_, i) => i % 2 === 0);
};

interface Row { label: string; value: string }
/** Pointer and arrow-key crosshair over ordered x positions. */
function useCrosshair(xs: number[]) {
  const [i, setI] = useState<number | null>(null);
  return {
    i, bind: {
      tabIndex: 0,
      onPointerMove: (e: PointerEvent) => { const b = (e.currentTarget as Element).getBoundingClientRect(); const x = e.clientX - b.left; let k = 0; xs.forEach((v, j) => { if (Math.abs(v - x) < Math.abs(xs[k] - x)) k = j; }); setI(k); },
      onPointerLeave: () => setI(null),
      onBlur: () => setI(null),
      onKeyDown: (e: KeyboardEvent) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { e.preventDefault(); setI((o) => Math.max(0, Math.min(xs.length - 1, (o ?? (d > 0 ? -1 : xs.length)) + d))); }
        if (e.key === 'Escape') setI(null);
      },
    },
  };
}
const Tip = ({ x, w, title, rows }: { x: number; w: number; title: string; rows: Row[] }) => (
  <div class="tip" role="status" style={x > w / 2 ? { right: `${w - x + 12}px` } : { left: `${x + 12}px` }}>
    <span>{title}</span>{rows.map((r) => <div><b>{r.value}</b> {r.label}</div>)}
  </div>
);

const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** The signature exhibit: how much of the precision comes from data as the layer moves out. */
export function ShareCurve({ curve, attach, limit, height = 340 }: { curve: CurvePoint[]; attach: number; limit: number; height?: number }) {
  const [ref, w] = useWidth();
  const m = { t: 30, r: 24, b: 42, l: 44 };
  const W = Math.max(w - m.l - m.r, 10), H = height - m.t - m.b;
  const lo = curve[0].x, hi = curve[curve.length - 1].x;
  const X = (v: number) => m.l + (Math.log(v / lo) / Math.log(hi / lo)) * W;
  const Y = (v: number) => m.t + (1 - v) * H;
  const xs = curve.map((p) => X(p.x));
  const { i, bind } = useCrosshair(xs);
  const line = curve.map((p): [number, number] => [X(p.x), Y(p.share!)]);
  const at = curve.reduce((a, p) => (Math.abs(p.x - attach) < Math.abs(a.x - attach) ? p : a));
  const here = [X(attach), Y(at.share!)] as const;
  const band = [X(attach), X(Math.min(attach + limit, hi))];
  // each label sits clear of the line along its whole width, or is left off where its area is too thin
  const under = line.filter(([x]) => x < m.l + 112).map(([, y]) => y);
  const low = Math.max(...under), high = Math.min(...under);
  return (
    <div class="chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`Share of precision by attachment point. Experience supplies ${pct(curve[0].share)} at ${money(lo)} and ${pct(at.share)} at ${money(attach)}. Use the arrow keys to read values.`} {...bind}>
          <path class="wash judge" d={`${path(line)}L${m.l + W} ${m.t}L${m.l} ${m.t}Z`} />
          <path class="wash data" d={`${path(line)}L${m.l + W} ${m.t + H}L${m.l} ${m.t + H}Z`} />
          <rect class="band" x={band[0]} width={Math.max(2, band[1] - band[0])} y={m.t} height={H} />
          {[0, 0.25, 0.5, 0.75, 1].map((v) => <g><line class="grid" x1={m.l} x2={m.l + W} y1={Y(v)} y2={Y(v)} /><text class="tick" x={m.l - 8} y={Y(v) + 4} text-anchor="end">{100 * v}%</text></g>)}
          {logTicks(lo, hi, W / 64).map((v) => <text class="tick" x={X(v)} y={m.t + H + 18} text-anchor="middle">{money(v)}</text>)}
          <text class="axis" x={m.l + W} y={height - 4} text-anchor="end">Attachment point, log scale</text>
          <path class="line ink" d={path(line)} />
          {m.t + H - low > 34 && <text class="zone" x={m.l + 14} y={low + 26}>Experience</text>}
          {high - m.t > 40 && <text class="zone" x={m.l + 14} y={m.t + 28}>Judgement</text>}
          <text class="tick strong" x={Math.min((band[0] + band[1]) / 2, m.l + W - 34)} y={m.t - 10} text-anchor="middle">Your layer</text>
          <circle class="dot ink" cx={here[0]} cy={here[1]} r="5" />
          {i !== null && <g><line class="cross" x1={xs[i]} x2={xs[i]} y1={m.t} y2={m.t + H} /><circle class="dot ink" cx={xs[i]} cy={line[i][1]} r="4" /></g>}
        </svg>
      )}
      {i !== null && <Tip x={xs[i]} w={w} title={`Attaching at ${money(curve[i].x)}`} rows={[{ value: pct(curve[i].share), label: 'from experience' }, { value: pct(1 - curve[i].share!), label: 'from judgement' }, { value: money(curve[i].blend), label: 'a year, both' }]} />}
    </div>
  );
}

/** How often losses exceed each size, on two log scales, with the observed losses. */
export function SeverityCurve({ t, threshold, years, attach, limit, height = 360 }: { t: TailResult; threshold: number; years: number; attach: number; limit: number; height?: number }) {
  const [ref, w] = useWidth();
  const m = { t: 30, r: 24, b: 42, l: 70 };
  const W = Math.max(w - m.l - m.r, 10), H = height - m.t - m.b;
  const c = t.exceed;
  const lo = c[0].x, hi = c[c.length - 1].x;
  const all = c.flatMap((p) => [p.data, p.panel, p.blend]).filter((v): v is number => v !== null && v > 0);
  const obs = [...t.excesses].sort((a, b) => b - a).map((y, k) => ({ x: y + threshold, f: (k + 1) / years }));
  const top = Math.max(...all, obs.length / years) * 1.3;
  const bot = Math.max(Math.min(...all), 1e-4);
  const X = (v: number) => m.l + (Math.log(v / lo) / Math.log(hi / lo)) * W;
  const Y = (v: number) => m.t + (Math.log(top / Math.max(v, bot)) / Math.log(top / bot)) * H;
  const xs = c.map((p) => X(p.x));
  const { i, bind } = useCrosshair(xs);
  const L = (k: 'data' | 'panel' | 'blend') => path(c.filter((p) => p[k] !== null && p[k]! >= bot).map((p) => [X(p.x), Y(p[k]!)]));
  const every = (f: number) => (f >= 1 ? `${num(f, 2)} a year` : `1 in ${num(1 / f, 2)} years`);
  const ticks = [10, 1, 0.1, 0.01, 0.001, 0.0001].filter((v) => v <= top && v >= bot);
  const b = [X(attach), X(Math.min(attach + limit, hi))];
  return (
    <div class="chart" ref={ref}>
      <ul class="legend">
        {t.data && t.panel && <li><i class="key data" />Experience only</li>}{t.panel && <li><i class="key judge dash" />Panel only</li>}<li><i class="key ink" />{t.panel ? 'Both together' : 'Fitted curve'}</li><li><i class="key obs" />Your losses</li>
      </ul>
      {w > 0 && (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Frequency of losses above each size, for experience, panel and both. Use the arrow keys to read values." {...bind}>
          <rect class="band" x={b[0]} width={Math.max(2, b[1] - b[0])} y={m.t} height={H} />
          <text class="tick strong" x={Math.min((b[0] + b[1]) / 2, m.l + W - 34)} y={m.t - 10} text-anchor="middle">Your layer</text>
          {ticks.map((v) => <g><line class="grid" x1={m.l} x2={m.l + W} y1={Y(v)} y2={Y(v)} /><text class="tick" x={m.l - 8} y={Y(v) + 4} text-anchor="end">{v >= 1 ? `${v} a year` : `1 in ${num(1 / v)}`}</text></g>)}
          {logTicks(lo, hi, W / 64).map((v) => <text class="tick" x={X(v)} y={m.t + H + 18} text-anchor="middle">{money(v)}</text>)}
          <text class="axis" x={m.l + W} y={height - 4} text-anchor="end">Loss size, log scale</text>
          {obs.slice(0, 1500).map((o) => <circle class="obs" cx={X(o.x)} cy={Y(o.f)} r="4" />)}
          {t.data && t.panel && <path class="line data" d={L('data')} />}
          {t.panel && <path class="line judge dash" d={L('panel')} />}
          <path class="line ink" d={L('blend')} />
          {i !== null && <line class="cross" x1={xs[i]} x2={xs[i]} y1={m.t} y2={m.t + H} />}
        </svg>
      )}
      {i !== null && <Tip x={xs[i]} w={w} title={`Losses above ${money(c[i].x)}`} rows={[...(c[i].data !== null ? [{ value: every(c[i].data!), label: 'experience' }] : []), ...(c[i].panel !== null ? [{ value: every(c[i].panel!), label: 'panel' }] : []), { value: every(c[i].blend), label: 'both' }]} />}
    </div>
  );
}

export interface RangeRow { key: string; label: string; sub?: string; lo: number; mid: number; hi: number; value: string; range?: string; tone: 'data' | 'judge' | 'ink' | 'mute'; dim?: boolean; before?: number }
/** Rows of dot-and-range marks on one shared scale. */
export function RangeRows({ rows, scale = 'log', mark, markLabel, fmt }: { rows: RangeRow[]; scale?: 'log' | 'linear'; mark?: number; markLabel?: string; fmt: (v: number) => string }) {
  const vals = rows.flatMap((r) => [r.lo, r.mid, r.hi, r.before ?? r.mid]).concat(mark ?? []).filter((v) => Number.isFinite(v) && (scale === 'linear' || v > 0));
  const f = (v: number) => (scale === 'log' ? Math.log(v) : v);
  const mid = Math.max(...rows.map((r) => r.mid));
  // a very wide lower tail on a log axis would squash everything else, so clip it and say so
  const floor = scale === 'log' ? Math.max(Math.min(...vals), mid / 400) : Math.min(...vals);
  let lo = f(floor), hi = f(Math.max(...vals));
  const pad = (hi - lo || 1) * 0.04; lo -= pad; hi += pad;
  const P = (v: number) => Math.min(100, Math.max(0, (100 * (f(Math.max(v, scale === 'log' ? floor : -Infinity)) - lo)) / (hi - lo)));
  return (
    <div class="ranges" role="table" aria-label="Ranges">
      {rows.map((r) => (
        <div class={r.dim ? 'rr dim' : 'rr'} role="row">
          <span class="rr-label" role="rowheader">{r.label}{r.sub && <small>{r.sub}</small>}</span>
          <span class="rr-track" role="presentation" title={`${r.label}: ${r.value}, 90% range ${fmt(r.lo)} to ${fmt(r.hi)}`}>
            <svg width="100%" height="28" aria-hidden="true">
              <line class="grid" x1="0" x2="100%" y1="14" y2="14" />
              {mark !== undefined && <line class="ref" x1={`${P(mark)}%`} x2={`${P(mark)}%`} y1="0" y2="28" />}
              <line class={`bar ${r.tone}`} x1={`${P(r.lo)}%`} x2={`${P(r.hi)}%`} y1="14" y2="14" />
              {scale === 'log' && r.lo < floor && <text class="tick" x="0" y="10">‹</text>}
              {r.before !== undefined && <circle class={`hollow ${r.tone}`} cx={`${P(r.before)}%`} cy="14" r="5" />}
              <circle class={`dot ${r.tone}`} cx={`${P(r.mid)}%`} cy="14" r="6" />
            </svg>
          </span>
          <span class="rr-value" role="cell"><b>{r.value}</b><small>{r.range ?? `${fmt(r.lo)} to ${fmt(r.hi)}`}</small></span>
        </div>
      ))}
      {mark !== undefined && markLabel && <p class="ref-key"><i class="key ref" />{markLabel}</p>}
    </div>
  );
}

/** Where the truth landed inside each stated range. The product's own visual signature. */
export function PlumbStrip({ hits, label }: { hits: Score['hits']; label: string }) {
  const [ref, w] = useWidth();
  // the outer bins are 5% wide by definition, so each gets a readable fixed width
  const edge = Math.max(26, w * 0.13);
  const mid = w - 2 * edge;
  const X = (p: number) => (p <= 0.05 ? (p / 0.05) * (edge - 8) + 6 : p >= 0.95 ? w - edge + 8 + ((p - 0.95) / 0.05) * (edge - 14) : edge + ((p - 0.05) / 0.9) * mid);
  const placed: { x: number; y: number; miss: boolean }[] = [];
  for (const h of [...hits].sort((a, b) => a.at - b.at)) {
    const x = X(h.at);
    let k = 0;
    while (placed.some((o) => Math.abs(o.x - x) < 9 && o.y === k)) k++;
    placed.push({ x, y: k, miss: h.bin === 0 || h.bin === 3 });
  }
  const rows = Math.max(2, ...placed.map((p) => p.y + 1));
  const H = 14 + Math.min(rows, 9) * 10;
  const inside = hits.filter((h) => h.bin === 1 || h.bin === 2).length;
  return (
    <div class="strip" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`${label}: ${inside} of ${hits.length} known answers fell inside the stated range.`}>
          <rect class="inside" x={edge} width={mid} y="0" height={H} />
          <line class="plumb" x1={w / 2} x2={w / 2} y1="0" y2={H} />
          {placed.map((p) => <circle class={p.miss ? 'hit miss' : 'hit'} cx={p.x} cy={H - 9 - Math.min(p.y, 8) * 10} r="4" />)}
        </svg>
      )}
    </div>
  );
}
export const StripScale = () => <div class="strip-scale" aria-hidden="true"><span>Below 5%</span><span>Median</span><span>Above 95%</span></div>;

/** One answered question: the stated range, and where the truth hangs. */
export function Landing({ t, truth, scale, fmt }: { t: number[]; truth: number; scale: 'log' | 'linear'; fmt: (v: number) => string }) {
  const f = (v: number) => (scale === 'log' ? Math.log(v) : v);
  const all = [...t, truth].map(f);
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.12;
  const P = (v: number) => (100 * (f(v) - lo + pad)) / (hi - lo + 2 * pad);
  const miss = truth <= t[0] || truth > t[2];
  return (
    <div class="landing">
      <svg width="100%" height="64" role="img" aria-label={`Your range runs from ${fmt(t[0])} to ${fmt(t[2])}. The answer is ${fmt(truth)}, ${miss ? 'outside' : 'inside'} it.`}>
        <line class="grid" x1="0" x2="100%" y1="40" y2="40" />
        <line class="bar judge" x1={`${P(t[0])}%`} x2={`${P(t[2])}%`} y1="40" y2="40" />
        <circle class="dot judge" cx={`${P(t[1])}%`} cy="40" r="6" />
        <line class="truth" x1={`${P(truth)}%`} x2={`${P(truth)}%`} y1="4" y2="56" />
        <circle class={miss ? 'bob miss' : 'bob'} cx={`${P(truth)}%`} cy="56" r="6" />
      </svg>
    </div>
  );
}

export interface ReliabilityPoint { said: number; got: number; n: number; lo: number; hi: number }
export function Reliability({ pts, height = 300 }: { pts: ReliabilityPoint[]; height?: number }) {
  const [ref, w] = useWidth();
  const m = { t: 12, r: 24, b: 42, l: 48 };
  const W = Math.max(w - m.l - m.r, 10), H = height - m.t - m.b;
  const X = (v: number) => m.l + v * W, Y = (v: number) => m.t + (1 - v) * H;
  const [i, setI] = useState<number | null>(null);
  return (
    <div class="chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Stated chance against how often it happened">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => <g><line class="grid" x1={m.l} x2={m.l + W} y1={Y(v)} y2={Y(v)} /><text class="tick" x={m.l - 8} y={Y(v) + 4} text-anchor="end">{100 * v}%</text><text class="tick" x={X(v)} y={m.t + H + 18} text-anchor="middle">{100 * v}%</text></g>)}
          <line class="ref" x1={X(0)} x2={X(1)} y1={Y(0)} y2={Y(1)} />
          <text class="axis" x={m.l + W} y={height - 4} text-anchor="end">What you said</text>
          {pts.map((p, k) => (
            <g tabIndex={0} role="img" aria-label={`Said about ${pct(p.said)}, happened ${pct(p.got)}, ${p.n} calls`} onPointerEnter={() => setI(k)} onPointerLeave={() => setI(null)} onFocus={() => setI(k)} onBlur={() => setI(null)}>
              <rect x={X(p.said) - 14} width="28" y={m.t} height={H} fill="transparent" />
              <line class="bar thin judge" x1={X(p.said)} x2={X(p.said)} y1={Y(p.lo)} y2={Y(p.hi)} />
              <circle class="dot judge" cx={X(p.said)} cy={Y(p.got)} r={5 + Math.min(4, p.n / 2)} />
            </g>
          ))}
        </svg>
      )}
      {i !== null && pts[i] && <Tip x={X(pts[i].said)} w={w} title={`${pts[i].n} calls near ${pct(pts[i].said)}`} rows={[{ value: pct(pts[i].got), label: 'came true' }]} />}
    </div>
  );
}

