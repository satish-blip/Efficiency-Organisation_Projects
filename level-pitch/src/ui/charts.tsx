import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BatCareer, BowlCareer, Career } from '../core/career.ts';
import { hundredsRange } from '../core/career.ts';
import type { Metric, Verdict } from '../core/compare.ts';
import { EVIDENCE } from '../core/compare.ts';
import { FMT_NAMES } from '../core/data.ts';
import { parAverage, parBowlAvg, parBowlSR, parEconomy, parStrike, type Levels } from '../core/levels.ts';
import type { Config } from '../core/config.ts';
import { D, careerTotal, getState, metricsOf, once, pair, pairKey, useLever, type Kind, type Pair } from './store.ts';
import { CALL, EVID, INFO, MADE, METRIC, UNIT, describe, digits, int, num, stat } from './words.ts';
import { Info, Name, useWidth } from './kit.tsx';

export const mix = (a: number, b: number, t: number) => (a > 0 && b > 0 ? a * (b / a) ** t : a + (b - a) * t);
export const parOf = (L: Levels, kind: Kind, m: Metric, y: number, type = 0) =>
  kind === 'bat' ? (m === 'avg' ? parAverage(L, y) : parStrike(L, y)) : m === 'econ' ? parEconomy(L, y, type) : m === 'sr' ? parBowlSR(L, y, type) : parBowlAvg(L, y, type);
export const ticks = (lo: number, hi: number, n: number) => {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw)!;
  const out: number[] = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(Number(v.toFixed(6))); return out;
};

/** One scale for every statistic: how far a figure sits from par in the level year, with better always to the right. */
export interface Scale { lo: number; hi: number }
export const better = (kind: Kind, q: number, par: number) => (kind === 'bat' ? q / par - 1 : 1 - q / par);
/** Par in the level year, as this pair is measured. */
export const levelPar = (p: Pair, m: Metric) => { const y = p.a.years[0]; return 'par' in y ? (m === 'avg' ? y.parL : y.parSrL) : m === 'avg' ? (y.parEL * y.parSL) / 6 : m === 'econ' ? y.parEL : y.parSL; };
export const noBalls = (p: Pair, m: Metric) => m === 'sr' && [p.a, p.b].some((c) => c.kind === 'bat' && c.raw.ballsKnown < 0.5);
/** Records with too little cricket do not stretch the scale; they sit at its end with an arrow. */
export function scaleOf(parts: [Kind, Pair | null, Record<Metric, Verdict> | null][]): Scale {
  const q = [-0.1, 0.1];
  for (const [kind, p, v] of parts) if (p && v) for (const m of metricsOf(kind)) if (!noBalls(p, m) && v[m].call !== 'none') {
    const par = levelPar(p, m), was = p.ref.par[m];
    for (const x of [stat(p.a, m, 'lev'), stat(p.b, m, 'lev'), v[m].a.lo, v[m].a.hi, v[m].b.lo, v[m].b.hi]) if (Number.isFinite(x)) q.push(better(kind, x, par));
    for (const x of [stat(p.a, m, 'raw'), stat(p.b, m, 'raw')]) if (Number.isFinite(x)) q.push(better(kind, x, was));
  }
  const lo = Math.max(-1, Math.min(...q)), hi = Math.min(2.5, Math.max(...q)), pad = (hi - lo) * 0.05;
  return { lo: lo - pad, hi: hi + pad };
}
export const place = (s: Scale, W: number) => (u: number) => 8 + (Math.min(1, Math.max(0, (u - s.lo) / (s.hi - s.lo)))) * (W - 16);
export const scaleTicks = (s: Scale, W: number) => ticks(s.lo, s.hi, Math.max(3, Math.min(8, Math.floor(W / 58))));
const pct = (u: number) => (Math.abs(u) < 1e-9 ? 'par' : `${u > 0 ? '+' : '−'}${num(Math.abs(u) * 100, 0)}%`);
/** The numbers under a stack of rows. */
export function Axis({ scale, W }: { scale: Scale; W: number }) {
  const x = place(scale, W);
  return <svg class="axis" width={W} height="42" role="img" aria-label="Scale: per cent better or worse than par"><line class="lane" x1="0" x2={W} y1="1" y2="1" />
    {scaleTicks(scale, W).map((u) => <text class={`tick${Math.abs(u) < 1e-9 ? ' zero' : ''}`} x={x(u)} y="18" text-anchor={x(u) < 24 ? 'start' : x(u) > W - 24 ? 'end' : 'middle'}>{pct(u)}</text>)}
    <text class="tick" x="0" y="38">← worse than par</text><text class="tick" x={W} y="38" text-anchor="end">better →</text></svg>;
}
export function ShiftAxis({ scale }: { scale: Scale }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  return <div class="shift axis-row"><span class="sh-head" /><div class="sh-plot" ref={ref}>{W > 0 && <Axis scale={scale} W={W} />}</div><span /></div>;
}

/** One statistic: both players slide from the number in the books to the number on level. */
export function Shift({ p, kind, m, names, v, scale }: { p: Pair; kind: Kind; m: Metric; names: [string, string]; v: Verdict; scale: Scale }) {
  const t = useLever(), [ref, W] = useWidth<HTMLDivElement>(), dg = digits(kind, m);
  const ev = EVIDENCE[kind][m][p.L.cfg.fmt], cs: Career[] = [p.a, p.b], target = levelPar(p, m), was = p.ref.par[m], hidden = noBalls(p, m);
  const at = place(scale, W), x = (q: number) => at(better(kind, q, target)), off = (u: number) => (u < scale.lo ? '◂ ' : u > scale.hi ? ' ▸' : '');
  const H = 118, lead = v.call === 'lean' || v.call === 'clear' ? names[v.ahead === 'a' ? 0 : 1] : '';
  return (
    <article class="shift">
      <div class="sh-head">
        <h3>{METRIC[kind][m]}</h3><p>{UNIT[kind][m]}</p>
        <p class={`call ${v.call} ${lead ? v.ahead : ''}`}>{lead ? (v.call === 'clear' ? `Clearly ${lead}` : `Leans to ${lead}`) : CALL[v.call]}</p>
        <p class={`evid ${ev}`}>{EVID[ev][0]} <Info title={`${METRIC[kind][m]}: ${EVID[ev][0].toLowerCase()}`}>{EVID[ev][1]}{v.capped && ' The careers are more than ten years apart, so the call here is held at “leans”.'}</Info></p>
      </div>
      <div class="sh-plot" ref={ref}>
        {hidden ? <p class="quiet">Fewer than half of the balls one of these players faced were written down, so no strike rate is shown.</p> : W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${METRIC[kind][m]}: ${names.map((n, i) => `${n} ${num(stat(cs[i], m, 'raw'), dg)} as played, ${num(stat(cs[i], m, 'lev'), dg)} on level`).join('; ')}`}>
            {scaleTicks(scale, W).map((u) => <line class="grid" x1={at(u)} x2={at(u)} y1={6} y2={H - 18} />)}
            <line class="par" x1={x(target)} x2={x(target)} y1={6} y2={H - 18} />
            <text class="tick" x={x(target)} y={H - 4} text-anchor={x(target) < 75 ? 'start' : x(target) > W - 75 ? 'end' : 'middle'}>{`par ${num(was, dg)} → ${num(target, dg)}`}</text>
            {cs.map((c, i) => {
              const y = 31 + i * 47, r = stat(c, m, 'raw'), l = stat(c, m, 'lev'), now = mix(r, l, t), b = i ? v.b : v.a, k = i ? 'b' : 'a', u0 = better(kind, r, was), u1 = better(kind, l, target), u = u0 + (u1 - u0) * t, o = off(u);
              if (!Number.isFinite(r)) return null;
              const px = at(u), left = px < 40, right = px > W - 40;
              return (
                <g class={k}>
                  <line class="lane" x1={0} x2={W} y1={y} y2={y} />
                  {Number.isFinite(b.hi) && <rect class="band" x={Math.min(x(b.lo), x(b.hi))} width={Math.abs(x(b.hi) - x(b.lo))} y={y - 7} height={14} rx={7} style={{ opacity: 0.32 * t }} />}
                  <line class="trail" x1={at(u0)} x2={px} y1={y} y2={y} />
                  <circle class="ring" cx={at(u0)} cy={y} r={6} />
                  <circle class="dot" cx={px} cy={y} r={9} />
                  <text class="val" x={px} y={y - 15} text-anchor={left ? 'start' : right ? 'end' : 'middle'}>{o === '◂ ' ? o : ''}{num(now, dg)}{o === ' ▸' ? o : ''}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {!hidden && <dl class="sh-vals">{cs.map((c, i) => <div class={i ? 'b' : 'a'}><dt><Name id={cs[i].pid}>{names[i]}</Name></dt><dd><s>{num(stat(c, m, 'raw'), dg)}</s><i aria-hidden="true">→</i><b>{num(stat(c, m, 'lev'), dg)}</b></dd></div>)}</dl>}
    </article>
  );
}

/** How much of it there was: runs or wickets, both players on one scale that starts at nothing. */
export function Haul({ p, kind, names }: { p: Pair; kind: Kind; names: [string, string] }) {
  const t = useLever(), cs: Career[] = [p.a, p.b], all = cs.map((c) => careerTotal(c.pid, p.L.cfg.fmt, kind));
  const q = cs.map((c, i) => { const [raw, lev] = c.kind === 'bat' ? [c.raw.runs, c.lev.runs] : [c.raw.wkts, c.lev.wkts]; return { raw, lev, matches: c.raw.matches, all: all[i] }; }), top = Math.max(...q.flatMap((x) => [x.raw, x.lev]), 1), [Made] = MADE[kind];
  return (
    <article class="shift haul">
      <div class="sh-head"><h3>{Made}</h3><p>in all <Info title={`${Made} on level`}>{INFO.haul[kind]}</Info></p>{q.some((x) => x.all !== x.raw) && <p>counted here, of {int(q[0].all)} and {int(q[1].all)} in full careers</p>}</div>
      <div class="sh-plot"><ul>{q.map((x, i) => <li class={i ? 'b' : 'a'}><i style={`--f:${(mix(x.raw, x.lev, t) / top).toFixed(4)}`} /><b>{int(mix(x.raw, x.lev, t))}</b><span>{num(mix(x.raw, x.lev, t) / x.matches, 1)} a match</span></li>)}</ul></div>
      <dl class="sh-vals">{q.map((x, i) => <div class={i ? 'b' : 'a'}><dt><Name id={cs[i].pid}>{names[i]}</Name></dt><dd><s>{int(x.raw)}</s><i aria-hidden="true">→</i><b>{int(x.lev)}</b></dd></div>)}</dl>
    </article>
  );
}

interface Dot { y: number; raw: number; lev: number; n: number; from: number; to: number }
/** The signature view: par is a river that rises and falls; pull the lever and it runs flat, carrying both careers with it. */
export function River({ p, kind, m, names }: { p: Pair; kind: Kind; m: Metric; names: [string, string] }) {
  const t = useLever(), [ref, W] = useWidth<HTMLDivElement>(), [hot, setHot] = useState<number | null>(null);
  const { L } = p, Y = L.cfg.level, dg = digits(kind, m);
  const series = useMemo(() => [p.a, p.b].map((c): Dot[] => c.years.map((q) => {
    if (c.kind === 'bat') { const z = q as BatCareer['years'][0]; return m === 'avg' ? { y: z.year, raw: z.runs / z.outs, lev: z.lRuns / z.outs, n: z.outs, from: z.par, to: z.parL } : { y: z.year, raw: (100 * z.srRuns) / z.balls, lev: (100 * z.lSr) / z.balls, n: z.balls / 60, from: z.parSr, to: z.parSrL }; }
    const z = q as BowlCareer['years'][0];
    return m === 'econ' ? { y: z.year, raw: (6 * z.runs) / z.balls, lev: (6 * z.lRuns) / z.lBalls, n: z.balls / 90, from: z.parE, to: z.parEL } : m === 'sr' ? { y: z.year, raw: z.balls / z.wkts, lev: z.lBalls / z.lWkts, n: z.wkts, from: z.parS, to: z.parSL } : { y: z.year, raw: z.runs / z.wkts, lev: z.lRuns / z.lWkts, n: z.wkts, from: (z.parE * z.parS) / 6, to: (z.parEL * z.parSL) / 6 };
  }).filter((q) => Number.isFinite(q.raw) && q.n >= 3)), [p, m]);
  const y0 = Math.min(Y, p.a.years[0].year, p.b.years[0].year), y1 = Math.max(Y, p.a.years.at(-1)!.year, p.b.years.at(-1)!.year);
  const river = useMemo(() => { const o: [number, number][] = []; for (let y = y0; y <= y1; y++) { const q = L.matches[y - 1877] ? parOf(L, kind, m, y) : NaN; o.push([y, q]); } return o; }, [p, m, y0, y1]);
  const target = parOf(L, kind, m, Y), usual = p.ref.par[m], H = W < 600 ? 260 : 350, pl = 40, pr = 14, pt = 34, pb = 30;
  const all = series.flat().flatMap((q) => [q.raw, q.lev]).sort((a, b) => a - b), top = Math.max(1.15 * Math.max(...river.map((q) => q[1] || 0)), all[Math.floor(all.length * 0.96)] ?? 1) * 1.06;
  const floor = kind === 'bat' && m === 'avg' ? 0 : Math.min(...all, ...river.map((q) => q[1]).filter(Number.isFinite)) * 0.9;
  const x = (y: number) => pl + ((y - y0) / Math.max(1, y1 - y0)) * (W - pl - pr), low = kind === 'bowl';
  const yy = (q: number) => { const u = Math.min(1, Math.max(0, (q - floor) / (top - floor))); return pt + (low ? u : 1 - u) * (H - pt - pb); };
  let pen = false, d = '';
  for (const [y, q] of river) { if (!Number.isFinite(q)) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${x(y).toFixed(1)},${yy(mix(q, target, t)).toFixed(1)}`; pen = true; }
  // one shape for each unbroken run of years, so the war years stay empty
  const foot = low ? pt : H - pb, water = d.split('M').filter(Boolean).map((run) => { const q = run.split('L'); return `M${run}L${q.at(-1)!.split(',')[0]},${foot}L${q[0].split(',')[0]},${foot}Z`; }).join('');
  let was = ''; pen = false;
  for (const [y, q] of river) { if (!Number.isFinite(q)) { pen = false; continue; } was += `${pen ? 'L' : 'M'}${x(y).toFixed(1)},${yy(q).toFixed(1)}`; pen = true; }
  const spots = series.map((s) => s.map((q) => ({ ...q, now: mix(q.raw, q.lev, t) })));
  const pick = (e: PointerEvent) => { const r = (e.currentTarget as Element).getBoundingClientRect(); const y = Math.round(y0 + ((e.clientX - r.left - pl) / (W - pl - pr)) * (y1 - y0)); setHot(y >= y0 && y <= y1 ? y : null); };
  const say = hot === null ? null : spots.map((s) => s.find((q) => q.y === hot));
  return (
    <div class="river" ref={ref}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={`Yearly ${METRIC[kind][m].toLowerCase()} of ${names[0]} and ${names[1]} against par, ${y0} to ${y1}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHot(null)}>
          <defs><linearGradient id="deep" x1="0" x2="0" y1={low ? 1 : 0} y2={low ? 0 : 1}><stop offset="0" class="g0" /><stop offset="1" class="g1" /></linearGradient></defs>
          {ticks(floor, top, 4).map((q) => <g><line class="grid" x1={pl} x2={W - pr} y1={yy(q)} y2={yy(q)} /><text class="tick" x={pl - 8} y={yy(q) + 4} text-anchor="end">{num(q, q % 1 ? 1 : 0)}</text></g>)}
          {ticks(y0, y1, Math.max(2, Math.floor(W / 150))).filter((q) => q % 1 === 0).map((q) => <text class="tick" x={x(q)} y={H - 8} text-anchor={x(q) < pl + 16 ? 'start' : x(q) > W - 24 ? 'end' : 'middle'}>{q}</text>)}
          <path class="water" d={water} fill="url(#deep)" />
          <path class="was" d={was} style={{ opacity: t * 0.75 }} /><path class="surface glow" d={d} /><path class="surface" d={d} />
          {t < 0.98 && <g style={{ opacity: 1 - t }}><line class="usual" x1={pl} x2={W - pr} y1={yy(usual)} y2={yy(usual)} /></g>}
          <line class="flag" x1={x(Y)} x2={x(Y)} y1={pt - 8} y2={H - pb} /><text class="flag-t" x={x(Y)} y={pt - 14} text-anchor={x(Y) > W - 90 ? 'end' : x(Y) < 90 ? 'start' : 'middle'}>{`level year ${Y}`}</text>
          {spots.map((s, i) => <g class={i ? 'b' : 'a'}>{s.map((q) => <line class="stem" x1={x(q.y) + (i ? 2 : -2)} x2={x(q.y) + (i ? 2 : -2)} y1={yy(mix(q.from, q.to, t))} y2={yy(q.now)} />)}{s.map((q) => (q.now > top ? <path class="dot over" d={`M${x(q.y) + (i ? 2 : -2)},${low ? H - pb + 1 : pt - 1}l-5,${low ? -8 : 8}h10z`} /> : <circle class="dot" cx={x(q.y) + (i ? 2 : -2)} cy={yy(q.now)} r={Math.min(9, 2 + Math.sqrt(q.n) * 1.15)} />))}</g>)}
          {hot !== null && <line class="hair" x1={x(hot)} x2={x(hot)} y1={pt} y2={H - pb} />}
        </svg>
      )}
      <p class="read" aria-live="polite">
        {say && (say[0] || say[1]) ? <><b>{hot}</b>{say.map((q, i) => q && <span class={i ? 'b' : 'a'}>{names[i]} {num(q.raw, dg)} against a par of {num(q.from, dg)}; {num(q.lev, dg)} on level</span>)}</> : <><span class="a">{names[0]}</span><span class="b">{names[1]}</span><span class="w">par each year</span>{t < 0.98 && <span class="w dots">par over {p.ref.years}: {num(usual, dg)}</span>}<i>Bigger dots mean more cricket that year. Point at or tap a year for its numbers.</i></>}
      </p>
    </div>
  );
}

/** Every innings of a career, clockwise from debut. Spoke length is runs, or wickets. */
export function Burst({ c, side, name }: { c: Career; side: 'a' | 'b'; name: string }) {
  const t = useLever(), S = 340, r0 = 58, R = 158, n = c.inns.length, bat = c.kind === 'bat', full = bat ? (getState().cfg.fmt === 0 ? 260 : getState().cfg.fmt === 1 ? 210 : 130) : 9;
  const th = useMemo(() => (c.kind === 'bat' ? new Map(c.years.map((y) => [y.year, y.t100])) : null), [c]);
  let dim = '', lit = '';
  for (let i = 0; i < n; i++) {
    const z = c.inns[i], raw = bat ? z.runs : (z as BowlCareer['inns'][0]).wkts, lev = bat ? z.lRuns : (z as BowlCareer['inns'][0]).lWkts, v = mix(raw, lev, t);
    if (v <= 0) continue;
    const a = (i / n) * 2 * Math.PI - Math.PI / 2, r = r0 + (R - r0) * Math.min(1.08, v / full), k = Math.cos(a), s = Math.sin(a);
    const seg = `M${(170 + r0 * k).toFixed(1)},${(170 + r0 * s).toFixed(1)}L${(170 + r * k).toFixed(1)},${(170 + r * s).toFixed(1)}`;
    if (bat ? raw >= (t > 0.5 ? th!.get(z.year)! : 100) - 1e-9 : raw >= 5) lit += seg; else dim += seg;
  }
  const w = Math.max(0.7, Math.min(2.6, (2 * Math.PI * r0) / n * 0.62)), ring = r0 + (R - r0) * ((bat ? 100 : 5) / full);
  const T20 = getState().cfg.fmt === 2, rg = c.kind === 'bat' && !T20 ? hundredsRange(c) : null;
  return (
    <figure class={`burst ${side}`}>
      <svg viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`${name}: ${n} innings drawn as spokes, in order from ${c.years[0].year} to ${c.years.at(-1)!.year}`}>
        <circle class="halo" cx="170" cy="170" r={r0} /><circle class="mark" cx="170" cy="170" r={ring} />
        <path class="dim" d={dim} stroke-width={w} /><path class="lit" d={lit} stroke-width={Math.max(1.4, w)} />
        <text class="big" x="170" y="168" text-anchor="middle">{n}</text><text class="tick in" x="170" y="195" text-anchor="middle">innings</text>
      </svg>
      <figcaption>
        <b><Name id={c.pid}>{name}</Name></b><span class="sm">{int(n)} innings. </span>
        {c.kind === 'bat' ? (T20 ? <span>{c.raw.hundreds} hundreds and {c.raw.fifties} fifties made. T20I hundreds are too rare to level.</span>
          : <span>{c.raw.hundreds} hundreds made, as rare as about <strong>{c.lev.hundreds}</strong> in {getState().cfg.level}{rg && rg[0] !== rg[1] ? ` (${rg[0]} to ${rg[1]})` : ''} <Info title="Hundreds by rarity">{INFO.rarity}</Info></span>)
          : <span>{c.raw.fives} five-wicket hauls, best {c.raw.best}. <strong>{num(c.raw.wpm, 2)}</strong> wickets a match as played, <strong>{num(c.lev.wpm, 2)}</strong> on level.</span>}
      </figcaption>
    </figure>
  );
}

interface Alt { label: string; note: string; cfg: Config }
export function alternatives(c: Config, kind: Kind): Alt[] {
  const o: Alt[] = [], add = (label: string, p: Partial<Config>, note: string) => { const cfg = { ...c, ...p }; if (JSON.stringify(cfg) !== JSON.stringify(c)) o.push({ label, note, cfg }); };
  add('Top 10 teams set the par', { pool: 10 }, ''); add('Every team sets the par', { pool: 'all' }, '');
  add('Three-year smoothing', { smooth: 'near' }, ''); add('Single years', { smooth: 'raw' }, '');
  add(c.opposition ? 'Ignore the opposition' : 'Adjust for opposition', { opposition: !c.opposition }, '');
  add('Pool opponents only', { onlyPool: true }, ''); add('Same number of innings', { sameLength: true }, '');
  if (kind === 'bat') { add('All eleven set the par', { peers: 'all' }, ''); add('Strike rate by points', { strikeRate: 'points' }, ''); }
  else { add('Pace and spin apart', { byType: true }, ''); add('Wickets as bowled', { wickets: 'asBowled' }, ''); add('Compressed economy edge', { economy: 'compressed' }, ''); }
  return o;
}
/** Does the answer survive if one assumption changes? */
export function Stress({ p, kind, m, names, scale, onUse }: { p: Pair; kind: Kind; m: Metric; names: [string, string]; scale: Scale; onUse: (c: Config) => void }) {
  const { a, b, cfg } = getState(), key = pairKey(cfg, kind, a, b), [ref, W] = useWidth<HTMLDivElement>(), low = kind === 'bowl', dg = digits(kind, m);
  const [rows, setRows] = useState<{ alt: Alt; x: number; y: number }[]>([]);
  const alts = useMemo(() => alternatives(cfg, kind), [key]);
  useEffect(() => {
    let live = true; setRows([]);
    const out: { alt: Alt; x: number; y: number }[] = [];
    const go = (i: number) => {
      if (!live || i >= alts.length) return;
      const q = pair(alts[i].cfg, kind, a, b);
      if (q) out.push({ alt: alts[i], x: stat(q.a, m, 'lev'), y: stat(q.b, m, 'lev') });
      setRows([...out]); setTimeout(() => go(i + 1), 0);
    };
    const id = setTimeout(() => go(0), 250);
    return () => { live = false; clearTimeout(id); };
  }, [key, m]);
  const base = { x: stat(p.a, m, 'lev'), y: stat(p.b, m, 'lev') }, target = levelPar(p, m), w = Math.max(60, W), at = place(scale, w), px = (v: number) => at(better(kind, v, target));
  const leads = (r: { x: number; y: number }) => (low ? r.x < r.y : r.x > r.y), flips = rows.filter((r) => leads(r) !== leads(base)).length, done = rows.length === alts.length;
  const line = (r: { x: number; y: number }) => <svg width={w} height="26" aria-hidden="true">{scaleTicks(scale, w).map((u) => <line class="grid" x1={at(u)} x2={at(u)} y1="0" y2="26" />)}<line class="lane" x1="0" x2={w} y1="13" y2="13" /><line class="tk a" x1={px(base.x)} x2={px(base.x)} y1="2" y2="24" /><line class="tk b" x1={px(base.y)} x2={px(base.y)} y1="2" y2="24" /><circle class="a dot" cx={px(r.x)} cy="13" r="6" /><circle class="b dot" cx={px(r.y)} cy="13" r="6" /></svg>;
  return (
    <div class="stress" data-wait={done ? undefined : ''}>
      <p class="lede">{!done ? 'Working through the alternatives.' : flips === 0 ? `Whoever leads, leads under all ${alts.length} alternatives.` : `The order flips under ${flips} of ${alts.length} alternatives.`}</p>
      <div class="st-row head"><span>Change one assumption</span><div ref={ref} /><span class="n a">{names[0]}</span><span class="n b">{names[1]}</span><span /></div>
      <div class="st-row base"><span>Your settings</span>{W > 0 && line(base)}<span class="n">{num(base.x, dg)}</span><span class="n">{num(base.y, dg)}</span><span /></div>
      {rows.map((r) => <div class={`st-row${leads(r) !== leads(base) ? ' flip' : ''}`}><span>{r.alt.label}{leads(r) !== leads(base) && <em>order flips</em>}</span>{W > 0 && line(r)}<span class="n">{num(r.x, dg)}</span><span class="n">{num(r.y, dg)}</span><button type="button" class="mini" onClick={() => onUse(r.alt.cfg)} aria-label={`Use this setting: ${r.alt.label}`}>use</button></div>)}
      <div class="st-row st-axis"><span />{W > 0 && <Axis scale={scale} W={w} />}<span /><span /><span /></div>
    </div>
  );
}

/** Art for the front stage, drawn from the same records. */
export function Art({ kind, cfg, a, b, style }: { kind: Kind; cfg: Config; a: number; b: number; style: 'burst' | 'skyline' | 'swing' | 'spiral' | 'wave' }) {
  const p = pair(cfg, kind, a, b);
  const g = useMemo(() => {
    if (!p) return null;
    const v = (c: Career) => (c.inns as { runs: number; wkts?: number; lRuns: number; lWkts?: number }[]).map((z) => (c.kind === 'bat' ? z.lRuns : z.lWkts!)), A = v(p.a), B = v(p.b);
    const poly = (cx: number, cy: number, r0: number, r1: number, xs: number[], full: number) => xs.map((q, i) => { const u = (i / xs.length) * 2 * Math.PI - Math.PI / 2, r = r0 + (r1 - r0) * Math.min(1.1, q / full); return q > 0 ? `M${(cx + r0 * Math.cos(u)).toFixed(1)},${(cy + r0 * Math.sin(u)).toFixed(1)}L${(cx + r * Math.cos(u)).toFixed(1)},${(cy + r * Math.sin(u)).toFixed(1)}` : ''; }).join('');
    if (style === 'burst') return <><g class="spin slow"><path class="a" d={poly(148, 148, 38, 132, A, 210)} /></g><g class="spin back"><path class="b" d={poly(284, 278, 38, 132, B, 210)} /></g><circle class="ring" cx="148" cy="148" r="83" /><circle class="ring" cx="284" cy="278" r="83" /></>;
    if (style === 'spiral') {
      const sp = (xs: number[], cx: number, cy: number, dir: number, cls: string) => <g class={`spin ${dir > 0 ? 'slow' : 'back'}`} style={{ transformOrigin: `${cx}px ${cy}px` }}>{xs.map((q, i) => { const u = i / xs.length, th = dir * u * 7 * Math.PI, r = 8 + 128 * Math.sqrt(u); return q > 0 && <circle class={cls} cx={cx + r * Math.cos(th)} cy={cy + r * Math.sin(th)} r={0.8 + q * 0.72} />; })}</g>;
      return <>{sp(A, 150, 160, 1, 'a f')}{sp(B, 290, 262, -1, 'b f')}</>;
    }
    if (style === 'swing') {
      const arc = (c: Career, s: number, cls: string) => c.years.map((y, i) => { const z = y as BowlCareer['years'][0], w = Math.sqrt(z.lWkts) * 1.25, k = (i / c.years.length) * 2 - 1; return <path class={cls} style={{ animationDelay: `${(i * 0.21).toFixed(2)}s` }} stroke-width={Math.max(1, w)} d={`M${210 + s * 26},380 C${210 + s * (60 + 90 * Math.abs(k))},${270} ${210 + s * (150 * k + 40)},${150} ${210 + s * (8 + k * 26)},${40}`} />; });
      return <><rect class="strip" x="176" y="20" width="68" height="370" rx="4" />{arc(p.a, -1, 'a fly')}{arc(p.b, 1, 'b fly')}<g class="stumps"><path d="M198,26V58M210,26V58M222,26V58" /></g></>;
    }
    const ys = (c: Career) => c.years.map((q) => { const z = q as BatCareer['years'][0]; return style === 'wave' ? (100 * z.lSr) / Math.max(1, z.balls) : z.lRuns / Math.max(1, z.outs); });
    if (style === 'skyline') { const n = p.a.years.length + p.b.years.length + 2, step = 390 / n, bar = (xs: number[], x0: number, cls: string) => xs.map((q, i) => { const h = Math.min(300, q * 1.9); return <rect class={`${cls} rise`} style={{ animationDelay: `${(i * 0.06).toFixed(2)}s` }} x={x0 + i * step} y={340 - h} width={step * 0.72} height={h} rx="2" />; }); return <>{bar(ys(p.b), 15 + (p.a.years.length + 2) * step, 'b f')}{bar(ys(p.a), 15, 'a f')}<line class="parline" x1="10" x2="410" y1={340 - (p.a as BatCareer).years[0].parL * 1.9} y2={340 - (p.a as BatCareer).years[0].parL * 1.9} /><line class="ring" x1="10" x2="410" y1="340" y2="340" /></>; }
    const long = Math.max(p.a.years.length, p.b.years.length) - 1, wave = (xs: number[], cls: string, off: number) => [0, 1, 2, 3, 4, 5].map((k) => { const pts = xs.map((q, i) => [10 + (400 * i) / long, 330 - off - q * (1.05 + k * 0.07) + k * 26]); return <path class={cls} style={{ opacity: 1 - k * 0.14 }} d={pts.map(([x, y], i) => (i ? `S${(x - 14).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}` : `M${x},${y}`)).join('')} />; });
    return <>{wave(ys(p.a), 'a wv', 0)}{wave(ys(p.b), 'b wv', 0)}</>;
  }, [p]);
  return <svg viewBox="0 0 420 400" aria-hidden="true" class={`art ${style}`}>{g}</svg>;
}
export const usedCfg = (c: Config) => describe(c);
export const fmtLine = (c: Career) => `${FMT_NAMES[getState().cfg.fmt]}s, ${c.years[0].year} to ${c.years.at(-1)!.year}`;
export const metricList = metricsOf;
export { once, D, int };
