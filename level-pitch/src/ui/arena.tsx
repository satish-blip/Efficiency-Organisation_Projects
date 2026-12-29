import { ShiftAxis, scaleOf } from './charts.tsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BatCareer, BowlCareer, Career } from '../core/career.ts';
import { weakShare } from '../core/career.ts';
import { levelYears } from '../core/levels.ts';
import { FMT_NAMES, dateOf, type Fmt } from '../core/data.ts';
import type { Metric } from '../core/compare.ts';
import { comparisonBook } from '../core/excel.ts';
import { D, getLever, glide, levelsFor, metricsOf, pair, set, setCfg, setLever, playIntro, slugOf, takeHold, useLever, useStore, verdicts, type Deep, type Kind } from './store.ts';
import { EndCard } from './cards.tsx';
import { Burst, Haul, River, Shift, Stress, alternatives, mix } from './charts.tsx';
import { Advanced, Info, Next, Panel, Picker, Seg, save } from './kit.tsx';
import { MADE, INFO, METRIC, code, describe, digits, headline, int, num, ownYear, possessive, shortNames, signed, stat } from './words.ts';

const hero = (k: Kind): Metric[] => (k === 'bat' ? ['avg', 'sr'] : ['avg', 'econ']);

export function Big({ c, m, kind, side, label = METRIC[kind][m] }: { c: Career; m: Metric; kind: Kind; side: 'a' | 'b'; label?: string }) {
  const t = useLever(), d = digits(kind, m), r = stat(c, m, 'raw'), l = stat(c, m, 'lev');
  if (c.kind === 'bat' && m === 'sr' && c.raw.ballsKnown < 0.5) return <div class={`metric ${side}`}><b class="na">not recorded</b><span>{label}</span><small>balls known for {int(c.raw.ballsKnown * 100)}% of innings</small></div>;
  return <div class={`metric ${side}`}><b>{num(mix(r, l, t), d)}</b><span>{label}</span><small>{t > 0.5 ? <><span class="lg">{num(r, d)} as played, {signed((l / r - 1) * 100, 0)}%</span><span class="sm">{num(r, d)} raw · {signed((l / r - 1) * 100, 0)}%</span></> : 'as played'}</small></div>;
}

/** One lever and one dial. The whole page follows them. */
export const Swap = () => { const { a, b } = useStore(); return <button type="button" class="vs" aria-label="Swap the two players" onClick={() => set({ a: b, b: a })}>v</button>; };
export const ParYears = () => { const { cfg } = useStore(); return <Seg small label="Par as played is taken from" value={cfg.parYears} options={[['theirs', 'Par: their years'], ['all', 'Par: all years']] as const} onPick={(parYears) => setCfg({ parYears })} />; };
export const ParNote = ({ p }: { p: { ref: { years: string }; L: { cfg: { level: number } } } }) => <p class="parnote">Par as played is the average over {p.ref.years}. On level, it is par in {p.L.cfg.level}. <Info title="Which par?">{INFO.parYears}</Info></p>;
export function Dock() {
  const t = useLever(), { cfg } = useStore(), ys = useMemo(() => { const p = levelYearsFor(cfg); return p; }, [cfg.fmt, cfg.pool, cfg.peers, cfg.smooth]), i = Math.max(0, ys.indexOf(cfg.level));
  const mark = useRef<HTMLDivElement>(null), [pinned, setPinned] = useState(false);
  useEffect(() => {
    const off = () => (innerWidth <= 700 ? 49 : 1);
    const o = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < off() + 1), { rootMargin: `-${off()}px 0px 0px 0px` });
    o.observe(mark.current!); return () => o.disconnect();
  }, []);
  const pull = (to: number) => { takeHold(); glide(to); };
  return (<>
    <div class="dock-mark" ref={mark} />
    <div class={`dock${pinned ? ' pinned' : ''}`} role="group" aria-label="Level controls"><div class="dock-in">
      <div class="lever">
        <button type="button" aria-pressed={t < 0.5} onClick={() => pull(0)}>As played</button>
        <input type="range" min="0" max="1" step="0.01" value={t} aria-label="Move both players between as played and on level" onInput={(e) => { takeHold(); setLever(Number((e.target as HTMLInputElement).value)); }} onChange={() => glide(getLever() > 0.5 ? 1 : 0, 300)} />
        <button type="button" aria-pressed={t >= 0.5} onClick={() => pull(1)}>On level</button>
      </div>
      <div class="dial">
        <label for="year">Level year</label><output for="year">{cfg.level}</output>
        <input id="year" type="range" min="0" max={ys.length - 1} step="1" value={i} aria-valuetext={String(cfg.level)} onInput={(e) => { takeHold(); if (getLever() < 1 && getLever() > 0) setLever(1); setCfg({ level: ys[Number((e.target as HTMLInputElement).value)] }); }} />
        {cfg.level !== ys.at(-1) && <button type="button" class="mini" onClick={() => setCfg({ level: ys.at(-1)! })}>today</button>}
      </div>
    </div></div>
  </>);
}
const levelYearsFor = (cfg: Parameters<typeof levelsFor>[0]) => levelYears(levelsFor(cfg));

export function Arena() {
  const s = useStore(), { cfg, kind, a, b } = s, p = pair(cfg, kind, a, b), v = verdicts(cfg, kind, a, b), names = shortNames(a, b);
  const scale = scaleOf([[kind, p, v]]), m = metricsOf(kind).includes(s.metric) ? s.metric : 'avg';
  useLayoutEffect(() => { if (p) playIntro(); }, [!!p]);
  const swap = (x: { a?: number; b?: number }) => set(x), off = describe(cfg);
  return (
    <main class="arena" id="main">
      <div class="bar">
        <Seg label="Discipline" value={kind as Kind | 'both'} options={[['bat', 'Batting'], ['bowl', 'Bowling'], ['both', 'Both']] as const} onPick={(k) => (k === 'both' ? set({ view: 'both' }, 'push') : set({ kind: k, metric: 'avg' }))} />
        <Seg label="Format" value={cfg.fmt} options={[[0, 'Test'], [1, 'ODI'], [2, 'T20I']] as const} onPick={(f) => setCfg({ fmt: f as Fmt })} />
        <button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{off.length ? <em>{off.length} changed</em> : <em>defaults</em>}</button>
      </div>
      <section class="face" aria-label="The two players">
        {([['a', a, p?.a], ['b', b, p?.b]] as const).map(([side, id, c]) => (
          <div class={`half ${side}`}>
            <Picker side={side} id={id} onPick={(x) => swap({ [side]: x })} />
            <p class="bio"><span class="lg">{D.teams[D.players[id].team]}{c ? `, ${FMT_NAMES[cfg.fmt]}s ${ownYear(c)}` : ''}</span><span class="sm">{code(D.teams[D.players[id].team])}{c ? ` · ${c.years[0].year}–${c.years.at(-1)!.year}` : ''}</span></p>
            {c && <div class="stats"><div class="bigs">{hero(kind).map((x) => <Big c={c} m={x} kind={kind} side={side} />)}</div>
              <dl class="facts"><div><dt>Matches</dt><dd>{int(c.raw.matches)}</dd></div><div><dt>Innings</dt><dd>{int(c.raw.inns)}</dd></div><div class="vol"><dt>{MADE[c.kind][0]}</dt><dd>{int(c.kind === 'bat' ? c.raw.runs : c.raw.wkts)}</dd></div></dl></div>}
          </div>
        ))}
        <Swap />
      </section>
      <h1 class="verdict">{p && v ? headline(kind, v, names) : `One of these players has no ${FMT_NAMES[cfg.fmt]} ${kind === 'bat' ? 'batting' : 'bowling'} on record.`}</h1>
      {p && v ? <>
        <p class="under">Judged with both records at the {cfg.level} level. {off.length > 0 && `${off.join(', ')}. `}{[a, b].some((x) => D.teams[D.players[x].team] === 'Afghanistan') && 'Records of Afghanistan’s players here end in March 2024. '}<Info title="How sure are we?">{INFO.sure} In simulations, “leans” was right 86% of the time and “clearly” 97%; between two greats, 75% and 91%.</Info></p>
        <Next>Switch between “As played” and “On level” in the bar below, then read the first chart.</Next>
        <Dock />
        <Panel k="01 The shift" title="From the books to the level" tools={<ParYears />} guide="Every row uses the same scale: how far a figure sits from par, in per cent. Equal distances mean equal amounts, par is one straight line, and right is always better. The numbers beside the dots are the real figures. The hollow ring is the record books, read against par over the years played. The solid dot is the same record on level, read against par in the level year. An arrow beside a number means it lies off the scale. The pale bar is where the levelled figure could plausibly sit.">
          {metricsOf(kind).map((x) => <Shift p={p} kind={kind} m={x} names={names} v={v[x]} scale={scale} />)}
          <ShiftAxis scale={scale} />
          <Haul p={p} kind={kind} names={names} />
          <ParNote p={p} />
        </Panel>
        <Panel k="02 The river" title={cfg.fmt === 0 ? 'What was normal kept moving' : 'What was normal kept rising'} tools={<Seg small label="Statistic" value={m} options={metricsOf(kind).map((x) => [x, METRIC[kind][x]] as const)} onPick={(x) => set({ metric: x })} />}
          guide="The pale line is par: what was normal that year. Each dot is one player’s year, and the stem is the distance from par. On level, the line goes flat, its old course stays as a dotted trace, and every dot keeps its proportion to it. For bowlers the chart is turned over, so higher is better.">
          <River p={p} kind={kind} m={m} names={names} />
        </Panel>
        <Advanced label="Careers, stress test and working">
          <DeepTabs p={p} kind={kind} />
          <div id="deeper" role="tabpanel" aria-labelledby={`tab-${s.deep}`}>
            {s.deep === 'careers' && <Panel k="03 The careers" title="Every innings, in order" guide={kind === 'bat' ? 'Read clockwise from the top. Each spoke is one innings and its length is the score. Bright spokes are hundreds as played or, on level, innings as rare as a hundred in the level year. The dotted ring marks 100.' : 'Read clockwise from the top. Each spoke is one bowling innings and its length is the wickets taken. Bright spokes are five-wicket hauls. The dotted ring marks five.'}>
          <div class="bursts"><Burst c={p.a} side="a" name={D.players[a].name} /><Burst c={p.b} side="b" name={D.players[b].name} /></div>
        </Panel>}
            {s.deep === 'stress' && <Panel k="04 The stress test" title="Does the answer survive a different judgement?" tools={<Seg small label="Statistic for the stress test" value={m} options={metricsOf(kind).map((x) => [x, METRIC[kind][x]] as const)} onPick={(x) => set({ metric: x })} />}
            guide="Each row changes one assumption and leaves the rest alone. The scale is the one used in the first chart. Faint ticks show the answer under your settings. Rows where the order flips are marked. Press “use” to adopt a setting.">
            <Stress p={p} kind={kind} m={m} names={names} scale={scale} onUse={(c) => { set({ cfg: c }); }} />
          </Panel>}
            {s.deep === 'working' && <Ledger a={p.a} b={p.b} names={names} m={m} />}
          </div>
        </Advanced>
        <EndCard ids={[a, b]} show={kind} k="The card" />
      </> : <p class="under">Try another format, or pick a different player above.</p>}
    </main>
  );
}

/** Three panels, one open at a time. Each tab says what is inside before it is opened. */
function DeepTabs({ p, kind }: { p: { a: Career; b: Career }; kind: Kind }) {
  const { deep, cfg } = useStore(), n = alternatives(cfg, kind).length;
  const tabs: [Deep, string, string][] = [['careers', 'Careers', `Every innings: ${int(p.a.inns.length)} v ${int(p.b.inns.length)}`], ['stress', 'Stress test', `The same answer under ${n} other judgements?`], ['working', 'Working and exports', 'Year by year, Excel and CSV']];
  const key = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t[0] === deep), to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : NaN;
    if (Number.isNaN(to)) return;
    e.preventDefault(); const k = tabs[(to + 3) % 3][0]; set({ deep: k }); document.getElementById(`tab-${k}`)?.focus();
  };
  return <div class="tabs" role="tablist" aria-label="Look deeper" onKeyDown={key}>{tabs.map(([k, t, line]) => <button type="button" role="tab" id={`tab-${k}`} aria-selected={k === deep} aria-controls="deeper" tabIndex={k === deep ? 0 : -1} onClick={() => set({ deep: k })}><b>{t}</b><span>{line}</span></button>)}</div>;
}

const FIRST = 6;
function Ledger({ a, b, names, m }: { a: Career; b: Career; names: [string, string]; m: Metric }) {
  const { cfg, kind } = useStore(), [who, setWho] = useState<'a' | 'b'>('a'), [all, setAll] = useState(false), c = who === 'a' ? a : b, name = names[who === 'a' ? 0 : 1];
  const L = levelsFor(cfg), weak = weakShare(D, L, c);
  const rows = c.years.map((q) => {
    if (c.kind === 'bat') { const z = q as BatCareer['years'][0]; return m === 'sr' ? { y: z.year, n: z.inns, x: `${int(z.srRuns)} off ${int(z.balls)}`, own: (100 * z.srRuns) / z.balls, par: z.parSr, to: z.parSrL, lev: (100 * z.lSr) / z.balls, w: z.balls } : { y: z.year, n: z.inns, x: `${int(z.runs)}, out ${z.outs}`, own: z.runs / z.outs, par: z.par, to: z.parL, lev: z.lRuns / z.outs, w: z.runs }; }
    const z = q as BowlCareer['years'][0], parA = (z.parE * z.parS) / 6, parAL = (z.parEL * z.parSL) / 6, x = `${int(z.wkts)} for ${int(z.runs)}`;
    return m === 'econ' ? { y: z.year, n: z.matches, x, own: (6 * z.runs) / z.balls, par: z.parE, to: z.parEL, lev: (6 * z.lRuns) / z.lBalls, w: z.balls } : m === 'sr' ? { y: z.year, n: z.matches, x, own: z.balls / z.wkts, par: z.parS, to: z.parSL, lev: z.lBalls / z.lWkts, w: z.wkts } : { y: z.year, n: z.matches, x, own: z.runs / z.wkts, par: parA, to: parAL, lev: z.lRuns / z.lWkts, w: z.wkts };
  });
  const top = rows.reduce((x, y) => (y.w > x.w && Number.isFinite(y.own) ? y : x)), d = Math.max(1, digits(kind, m));
  const best = c.kind === 'bat' ? [...c.inns].sort((x, y) => y.lRuns - x.lRuns).slice(0, 5) : [];
  const csv = () => { const head = 'player,year,played,figures,own,par,par_in_level_year,factor,on_level'; save(`level-pitch-${slugOf(c.pid)}-${METRIC[kind][m].toLowerCase().replace(' ', '-')}.csv`, `${head}\n${rows.map((r) => [D.players[c.pid].name, r.y, r.n, `"${r.x}"`, r.own, r.par, r.to, r.to / r.par, r.lev].join(',')).join('\n')}\n`, 'text/csv'); };
  const book = () => save(`level-pitch-${slugOf(a.pid)}-v-${slugOf(b.pid)}.xlsx`, comparisonBook(a, b, [D.players[a.pid].name, D.players[b.pid].name], cfg, describe(cfg)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return (
    <Panel k="05 The working" title="Where every number comes from" tools={<Seg small label="Player" value={who} options={[['a', names[0]], ['b', names[1]]] as const} onPick={setWho} />} guide="One row per calendar year. Factor is par in the level year over par in that year. The levelled column also carries any opposition, workload or compression setting that is switched on, so it can differ slightly from own figure times factor.">
      <p class="lede">{Number.isFinite(top.own) && <>In {top.y}, {name} had {METRIC[kind][m] === 'Average' ? 'an average' : METRIC[kind][m] === 'Economy' ? 'an economy' : 'a strike rate'} of <b>{num(top.own, d)}</b> while par was <b>{num(top.par, d)}</b>. Par in {cfg.level} is <b>{num(top.to, d)}</b>. So {num(top.own, d)} × {num(top.to, d)} ÷ {num(top.par, d)} = <b class="mk">{num((top.own * top.to) / top.par, d)}</b>. <Info title="On-level factor">{INFO.factor}</Info></>}</p>
      <div class="rows" id="years">
        <table class="yr"><thead><tr><th scope="col">Year</th><th scope="col">{kind === 'bat' ? 'Innings' : 'Matches'}</th><th scope="col">Figures</th><th scope="col">Own</th><th scope="col">Par</th><th scope="col">Factor</th><th scope="col">On level</th></tr></thead>
          <tbody>{(all ? rows : rows.slice(0, FIRST)).map((r) => <tr><th scope="row">{r.y}</th><td>{r.n}</td><td>{r.x}</td><td>{num(r.own, d)}</td><td>{num(r.par, d)}</td><td>{num(r.to / r.par, 3)}</td><td>{num(r.lev, d)}</td></tr>)}</tbody></table>
      </div>
      {rows.length > FIRST && <button type="button" class="ghost more" aria-expanded={all} aria-controls="years" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST} years` : `Show all ${rows.length} years`}</button>}
      <div class="foot">
        {best.length > 0 && <div><h3>{possessive(name)} biggest innings, on level</h3><ol>{best.map((z) => <li><b>{z.runs}{z.out ? '' : '*'}</b> v {D.teams[z.opp]}, {dateOf(D.mDay[z.m]).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })} <span>counts as {int(z.lRuns)}</span></li>)}</ol></div>}
        <div><h3>Worth knowing</h3><p>{int(weak * 100)}% of {possessive(name)} {kind === 'bat' ? 'innings' : 'bowling innings'} came against teams outside the par-setting pool. {c.kind === 'bowl' ? `Expected wickets on level: ${int(c.lev.wkts)}, from ${int(c.raw.wkts)} taken, over ${num(c.lev.balls / 6 / c.raw.matches, 1)} overs a match.` : `Runs on level: ${int(c.lev.runs)}, from ${int(c.raw.runs)} scored in ${c.raw.inns} innings.`}</p>
          <p class="acts"><button type="button" class="ghost" onClick={book}>Excel with live formulas</button><button type="button" class="ghost" onClick={csv}>CSV of this table</button></p></div>
      </div>
    </Panel>
  );
}
