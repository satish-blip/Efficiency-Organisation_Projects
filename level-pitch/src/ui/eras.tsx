import { useMemo, useState } from 'preact/hooks';
import type { Metric } from '../core/compare.ts';
import { FMT_NAMES, type Fmt } from '../core/data.ts';
import { levelYears, parBalls, Y0 } from '../core/levels.ts';
import { FIRST_YEAR } from '../core/config.ts';
import { D, levelsFor, set, setCfg, useStore, type Kind } from './store.ts';
import { parOf, ticks } from './charts.tsx';
import { Info, Next, Panel, Seg, save, useWidth } from './kit.tsx';
import { INFO, METRIC, describe, int, num } from './words.ts';

type Stat = 'bat-avg' | 'bat-sr' | 'bowl-econ' | 'bowl-sr';
const STATS: readonly (readonly [Stat, string])[] = [['bat-avg', 'Batting average'], ['bat-sr', 'Batting strike rate'], ['bowl-econ', 'Economy'], ['bowl-sr', 'Balls per wicket']];
const split = (s: Stat) => s.split('-') as [Kind, Metric];
/** Only events whose date is a matter of record. No claim that they caused the movement beside them. */
const NOTES: Record<Fmt, [number, string][]> = { 0: [[1914, 'War'], [1939, 'War'], [1971, 'First ODI']], 1: [[1992, 'Coloured-kit World Cup'], [2005, 'Powerplays'], [2011, 'Two new balls']], 2: [[2007, 'First World T20']] };

export function Eras() {
  const { cfg } = useStore(), L = levelsFor(cfg), [st, setSt] = useState<Stat>('bat-avg'), [kind, m] = split(st), [ref, W] = useWidth<HTMLDivElement>(), [hot, setHot] = useState<number | null>(null);
  const rows = useMemo(() => {
    const o: { y: number; par: number; one: number; n: number }[] = [];
    for (let y = FIRST_YEAR[cfg.fmt]; y <= 2026; y++) {
      const i = y - Y0; if (!L.matches[i]) continue;
      const one = st === 'bat-avg' ? L.runs[i] / L.outs[i] : st === 'bat-sr' ? (100 * L.srRuns[i]) / L.srBalls[i] : st === 'bowl-econ' ? (6 * L.wR[i * 3]) / L.wB[i * 3] : L.wB[i * 3] / L.wW[i * 3];
      o.push({ y, par: parOf(L, kind, m, y), one, n: L.matches[i] });
    }
    return o;
  }, [st, cfg.fmt, cfg.pool, cfg.peers, cfg.smooth]);
  const H = W < 600 ? 320 : 440, pl = 44, pr = 16, pt = 40, pb = 34, y0 = rows[0].y, y1 = rows.at(-1)!.y, vals = rows.flatMap((r) => [r.par, r.n > 2 ? r.one : r.par]).filter(Number.isFinite), lo = Math.min(...vals) * 0.92, hi = Math.max(...vals) * 1.05;
  const x = (y: number) => pl + ((y - y0) / (y1 - y0)) * (W - pl - pr), yy = (v: number) => pt + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - pt - pb), d = st === 'bowl-econ' ? 2 : 1;
  let path = '', last = -9; for (const r of rows) { path += `${r.y - last > 1 && r.y - last > 4 ? 'M' : 'L'}${x(r.y).toFixed(1)},${yy(r.par).toFixed(1)}`; last = r.y; } path = path.replace(/^L/, 'M');
  const at = rows.find((r) => r.y === hot), lev = rows.find((r) => r.y === cfg.level) ?? rows.at(-1)!, g = ticks(lo, hi, 5).filter((v) => v > lo + (hi - lo) * 0.04 && v < hi - (hi - lo) * 0.04), shift = at ? lev.par / at.par - 1 : 0;
  const pick = (e: PointerEvent) => { const r = (e.currentTarget as Element).getBoundingClientRect(), t = y0 + ((e.clientX - r.left - pl) / (W - pl - pr)) * (y1 - y0); setHot(rows.reduce((a, b) => (Math.abs(b.y - t) < Math.abs(a.y - t) ? b : a)).y); };
  const csv = () => save(`level-pitch-par-${FMT_NAMES[cfg.fmt].toLowerCase()}.csv`, `year,matches_in_pool,batting_average,batting_strike_rate,economy,balls_per_wicket,balls_per_side,pool\n${rows.map((r) => [r.y, r.n, ...STATS.map(([s]) => parOf(L, ...split(s), r.y).toFixed(3)), parBalls(L, r.y).toFixed(0), `"${L.pool[r.y - Y0].slice(0, 20).map((t) => D.teams[t]).join('; ')}"`].join(',')).join('\n')}\n`, 'text/csv');
  const poolY = hot ?? cfg.level;
  return (
    <main class="page" id="main">
      <div class="lead"><p class="k">The assumptions</p><h1>What was normal, <em>year by year</em></h1><p>Before two players can be compared, each year needs a par. This is it, built from {int(D.nM)} men’s internationals. <Info title="Par">{INFO.par}</Info></p></div>
      <Next>Point at a year on the chart, or type a figure into the converter below it.</Next>
      <div class="bar">
        <Seg label="Format" value={cfg.fmt} options={[[0, 'Test'], [1, 'ODI'], [2, 'T20I']] as const} onPick={(f) => setCfg({ fmt: f as Fmt })} />
        <Seg label="Statistic" value={st} options={STATS} onPick={setSt} />
        <button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{describe(cfg).length ? <em>{describe(cfg).length} changed</em> : <em>defaults</em>}</button>
      </div>
      <Panel k={`${FMT_NAMES[cfg.fmt]} par`} title={STATS.find((s) => s[0] === st)![1]} tools={<button type="button" class="ghost" onClick={csv}>CSV of all pars</button>} guide="The bright line is par after smoothing. The faint dots are single years, sized by matches. The scale does not start at zero. Dated notes are for orientation and do not explain the movement beside them.">
        <div class="erachart" ref={ref}>{W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${FMT_NAMES[cfg.fmt]} ${METRIC[kind][m]} par from ${y0} to ${y1}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHot(null)}>
            <defs><linearGradient id="era" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="g0" /><stop offset="1" class="g1" /></linearGradient></defs>
            {g.map((v) => <g><line class="grid" x1={pl} x2={W - pr} y1={yy(v)} y2={yy(v)} /><text class="tick" x={pl - 8} y={yy(v) + 4} text-anchor="end">{num(v, v % 1 ? 1 : 0)}</text></g>)}
            {NOTES[cfg.fmt].filter(([y]) => y >= y0).map(([y, t], i, all) => <g class="note"><line x1={x(y)} x2={x(y)} y1={pt} y2={H - pb} /><text x={x(y) + 5} y={pt + 4 + (i && x(y) - x(all[i - 1][0]) < 170 ? 16 * (i % 3) : 0)}>{t}</text></g>)}
            {rows.map((r) => <circle class="one" cx={x(r.y)} cy={yy(r.one)} r={1.5 + Math.sqrt(r.n) * 0.45} />)}
            <path class="water" d={`${path.split('M').filter(Boolean).map((s) => { const p = s.split('L'); return `M${s}L${p.at(-1)!.split(',')[0]},${H - pb}L${p[0].split(',')[0]},${H - pb}Z`; }).join('')}`} fill="url(#era)" />
            <path class="surface glow" d={path} /><path class="surface" d={path} />
            {ticks(y0, y1, Math.max(2, Math.floor(W / 80))).filter((y) => y % 1 === 0).map((y) => <text class="tick" x={x(y)} y={H - 10} text-anchor={x(y) < pl + 16 ? 'start' : x(y) > W - 24 ? 'end' : 'middle'}>{y}</text>)}
            <line class="flag" x1={x(lev.y)} x2={x(lev.y)} y1={pt - 14} y2={H - pb} /><text class="flag-t" x={x(lev.y) + (x(lev.y) > W / 2 ? 0 : 0)} y={pt - 20} text-anchor={x(lev.y) > W - 60 ? 'end' : x(lev.y) < 60 ? 'start' : 'middle'}>{`level ${lev.y}`}</text>
            {at && <g class="hot"><line class="hair" x1={x(at.y)} x2={x(at.y)} y1={pt} y2={H - pb} /><circle cx={x(at.y)} cy={yy(at.par)} r="7" /></g>}
          </svg>)}</div>
        <p class="read" aria-live="polite">{at ? <><b>{at.y}</b><span class="w">par {num(at.par, d)}</span><span>that year alone {num(at.one, d)}, {at.n} matches</span><span>{Math.abs(shift) < 0.0005 ? 'the level year itself' : `${num(Math.abs(shift) * 100, 0)}% ${shift > 0 ? 'higher' : 'lower'} by ${lev.y}`}</span></> : <><span class="w">par {num(lev.par, d)} in {lev.y}</span><i>Point at any year.</i></>}</p>
        <p class="pool"><b>{poolY} pool</b>{cfg.pool === 'all' ? ` ${L.pool[poolY - Y0].length} teams` : L.pool[poolY - Y0].map((t, i) => <span><i>{i + 1}</i>{D.teams[t]}</span>)}<Info title="Pool">{INFO.pool}</Info></p>
      </Panel>
      <Convert key={st + cfg.fmt} st={st} />
    </main>
  );
}

function Convert({ st }: { st: Stat }) {
  const { cfg } = useStore(), L = levelsFor(cfg), [kind, m] = split(st), ys = levelYears(L), def = { 'bat-avg': [40, 45, 25], 'bat-sr': [45, 80, 120], 'bowl-econ': [2.6, 4.2, 7], 'bowl-sr': [60, 35, 20] }[st][cfg.fmt];
  const [v, setV] = useState(String(def)), [from, setFrom] = useState(ys.includes(1996) ? 1996 : ys[0]), to = cfg.level, a = parOf(L, kind, m, from), b = parOf(L, kind, m, to), n = Number(v), d = st === 'bowl-econ' ? 2 : 1, ok = v.trim() !== '' && Number.isFinite(n) && n >= 0 && n < 1000;
  const yr = (value: number, on: (y: number) => void, label: string) => <select aria-label={label} value={value} onChange={(e) => on(Number((e.target as HTMLSelectElement).value))}>{ys.map((y) => <option value={y}>{y}</option>)}</select>;
  return (
    <Panel k="Converter" title="Take any figure across time" cls="conv" guide="This applies the par factor and nothing else. It uses the format, statistic and assumptions chosen above.">
      <div class="convert"><label>{STATS.find((s) => s[0] === st)![1]} of <input type="text" inputMode="decimal" value={v} aria-invalid={!ok} onInput={(e) => setV((e.target as HTMLInputElement).value)} /></label><span>in {yr(from, setFrom, 'From year')}</span><span>stands where</span><output>{ok ? num((n * b) / a, d) : 'type a number'}</output><span>stands in {yr(to, (level) => setCfg({ level }), 'To year')}</span></div>
      <p class="lede">{ok && <>{num(n, d)} × {num(b, d)} ÷ {num(a, d)}. Factor {num(b / a, 3)}. <Info title="On-level factor">{INFO.factor}</Info></>}</p>
    </Panel>
  );
}
