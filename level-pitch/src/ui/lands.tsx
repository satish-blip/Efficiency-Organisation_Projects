/** All-time: narrowing by country and period, and the countries against each other. */
import { useMemo, useState } from 'preact/hooks';
import { countries } from '../core/period.ts';
import { periodPar, spanText, type Span } from '../core/period.ts';
import { FIRST_YEAR, LAST_FULL_YEAR, type Config } from '../core/config.ts';
import { levelYears } from '../core/levels.ts';
import { FMT_NAMES } from '../core/data.ts';
import type { Row } from '../core/board.ts';
import type { Metric } from '../core/compare.ts';
import { D, levelsFor, once, set, setCfg, useStore, type Kind } from './store.ts';
import { Axis, better, parOf, place, scaleTicks, type Scale } from './charts.tsx';
import { Info, Panel, Seg, useWidth } from './kit.tsx';
import { INFO, MADE, METRIC, code, digits, int, num } from './words.ts';

const STEPS = { bat: [200, 500, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000], bowl: [15, 25, 50, 75, 100, 150, 200, 250, 300, 400] };
export function Filters({ world, normal }: { world: Row[]; normal: number }) {
  const { cfg, kind, land, from, to, min } = useStore(), first = FIRST_YEAR[cfg.fmt], [own, setOwn] = useState(from > 0 && (from % 10 !== 0 || to !== Math.min(LAST_FULL_YEAR, from + 9)));
  const decades = Array.from({ length: Math.floor(LAST_FULL_YEAR / 10) - Math.floor(first / 10) + 1 }, (_, i) => (Math.floor(LAST_FULL_YEAR / 10) - i) * 10);
  const tally = new Map<number, number>(); for (const r of world) { const t = D.players[r.pid].team; tally.set(t, (tally.get(t) ?? 0) + 1); }
  if (land >= 0 && !tally.has(land)) tally.set(land, 0);
  const years = Array.from({ length: LAST_FULL_YEAR - first + 1 }, (_, i) => LAST_FULL_YEAR - i), value = own ? 'own' : from ? String(Math.floor(from / 10) * 10) : '';
  const num4 = (e: Event) => Number((e.target as HTMLSelectElement).value);
  return (
    <div class="bar filters" role="group" aria-label="Narrow the list">
      <label class="pick"><span>Country</span><select value={String(land)} onChange={(e) => set({ land: num4(e) })}><option value="-1">All countries</option>{[...tally].sort((a, b) => b[1] - a[1] || D.teams[a[0]].localeCompare(D.teams[b[0]])).map(([t, n]) => <option value={String(t)}>{`${D.teams[t]} (${n})`}</option>)}</select></label>
      <label class="pick"><span>Period</span><select value={value} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setOwn(v === 'own'); if (v === 'own') { if (!from) set({ from: Math.max(first, LAST_FULL_YEAR - 9), to: LAST_FULL_YEAR }); } else set(v ? { from: Math.max(first, Number(v)), to: Math.min(LAST_FULL_YEAR, Number(v) + 9) } : { from: 0, to: 0 }); }}>
        <option value="">All years</option>{decades.map((y) => <option value={String(y)}>{`${y}s`}</option>)}<option value="own">Choose the years</option></select></label>
      {own && from > 0 && <><label class="pick"><span>From</span><select value={String(from)} onChange={(e) => { const y = num4(e); set({ from: y, to: Math.max(y, to) }); }}>{years.map((y) => <option value={String(y)}>{y}</option>)}</select></label>
        <label class="pick"><span>To</span><select value={String(to)} onChange={(e) => { const y = num4(e); set({ to: y, from: Math.min(y, from) }); }}>{years.map((y) => <option value={String(y)}>{y}</option>)}</select></label></>}
      <label class="pick least"><span>At least</span><select value={String(min)} onChange={(e) => set({ min: num4(e) })}><option value="0">{`${int(normal)} ${MADE[kind][1]} (usual)`}</option>{[...new Set([...STEPS[kind], ...(min ? [min] : [])])].filter((n) => n !== normal || n === min).sort((a, b) => a - b).map((n) => <option value={String(n)}>{`${int(n)} ${MADE[kind][1]}`}</option>)}</select></label>
      {(land >= 0 || from > 0 || min > 0) && <button type="button" class="ghost" onClick={() => { setOwn(false); set({ land: -1, from: 0, to: 0, min: 0 }); }}>Clear</button>}
    </div>
  );
}

/** Every country on one scale. Tapping a row narrows the page to it. */
export function Countries({ kind, m, cfg, world }: { kind: Kind; m: Metric; cfg: Config; world: Row[] }) {
  const { land, from, to } = useStore(), [ref, W] = useWidth<HTMLDivElement>(), [all, setAll] = useState(false), L = levelsFor(cfg), span: Span = from ? [from, to] : [levelYears(L)[0], LAST_FULL_YEAR], dg = digits(kind, m);
  const rows = useMemo(() => once(`c${JSON.stringify(cfg)}${kind}${span}`, () => countries(D, L, kind, span, cfg.onlyPool)), [cfg, kind, from, to]);
  const was = periodPar(D, L, kind, cfg.parYears === 'all' ? [[levelYears(L)[0], LAST_FULL_YEAR]] : [span])[m], par = parOf(L, kind, m, cfg.level), s = kind === 'bat' ? -1 : 1;
  const list = rows.filter((r) => Number.isFinite(r.lev[m]) && Number.isFinite(r.raw[m])).sort((a, b) => s * (a.lev[m] - b.lev[m])), shown = all ? list : list.slice(0, 12);
  if (!list.length) return null;
  const q = [-0.05, 0.05, ...shown.flatMap((r) => [better(kind, r.lev[m], par), better(kind, r.raw[m], was)])], lo = Math.min(...q), hi = Math.max(...q), pad = (hi - lo) * 0.06, scale: Scale = { lo: lo - pad, hi: hi + pad }, w = Math.max(60, W), x = place(scale, w);
  return (
    <Panel k="Country by country" title={`${FMT_NAMES[cfg.fmt]} ${METRIC[kind][m].toLowerCase()}${from ? `, ${spanText([span])}` : ''}`} tools={<Seg small label="Par as played is taken from" value={cfg.parYears} options={[['theirs', from ? 'Par: this period' : 'Par: these years'], ['all', 'Par: all years']] as const} onPick={(parYears) => setCfg({ parYears })} />}
      guide={`Each row pools every innings by a country’s ${kind === 'bat' ? (cfg.peers === 'top7' ? 'top seven batters' : 'batters') : 'bowlers'} in these years, not only by the players ranked below. All rows share one scale: how far the figure sits from par, with better to the right. The hollow ring is as played, against par over these years. The solid dot is on level, against par in the level year.`}>
      <div class="lands">
        <div class="ld head"><span>Country</span><div ref={ref} /><span class="n"><span class="lg">Played</span></span><span class="n">Level</span><span class="who1">Best ranked</span></div>
        {shown.map((r) => { const a = x(better(kind, r.raw[m], was)), b = x(better(kind, r.lev[m], par)), top = world.find((p) => D.players[p.pid].team === r.team); return (
          <button type="button" class={`ld${land === r.team ? ' sel' : ''}`} aria-pressed={land === r.team} onClick={() => set({ land: land === r.team ? -1 : r.team })}>
            <span class="nm1"><span class="lg">{D.teams[r.team]}</span><span class="sm">{code(D.teams[r.team])}</span></span>
            <svg width={w} height="30" aria-hidden="true">{scaleTicks(scale, w).map((u) => <line class="grid" x1={x(u)} x2={x(u)} y1="0" y2="30" />)}<line class="par" x1={x(0)} x2={x(0)} y1="0" y2="30" /><line class="trail" x1={a} x2={b} y1="15" y2="15" /><circle class="ring" cx={a} cy="15" r="5" /><circle class="dot" cx={b} cy="15" r="7" /></svg>
            <span class="n"><span class="lg">{num(r.raw[m], dg)}</span></span><span class="n"><b>{num(r.lev[m], dg)}</b></span><span class="who1">{top ? D.players[top.pid].name : 'nobody qualifies'}</span>
          </button>); })}
        <div class="ld foot1"><span />{W > 0 && <Axis scale={scale} W={w} />}<span /><span /><span class="who1" /></div>
      </div>
      <p class="parnote">Par is {num(was, dg)} as played ({cfg.parYears === 'all' ? 'all years' : spanText([span])}) and {num(par, dg)} on level. Tap a country to see only its players. <Info title="Which par?">{INFO.parYears}</Info></p>
      {list.length > 12 && <button type="button" class="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show the first 12' : `Show all ${list.length} countries`}</button>}
    </Panel>
  );
}
