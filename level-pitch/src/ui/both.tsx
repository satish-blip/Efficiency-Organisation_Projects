/** Any two players, with bat and ball together. */
import { useLayoutEffect, useState } from 'preact/hooks';
import type { Fmt } from '../core/data.ts';
import { FMT_NAMES } from '../core/data.ts';
import type { Verdict } from '../core/compare.ts';
import { D, metricsOf, pair, playIntro, set, setCfg, useLever, useStore, verdicts, type Kind, type Pair } from './store.ts';
import { EndCard } from './cards.tsx';
import { Haul, Shift, ShiftAxis, levelPar, mix, scaleOf, ticks } from './charts.tsx';
import { Big, Dock, ParNote, ParYears, Swap } from './arena.tsx';
import { Info, Next, Panel, Picker, Seg, useWidth } from './kit.tsx';
import { INFO, code, describe, int, num, shortNames, signed } from './words.ts';

const JOB: Record<Kind, [string, string]> = { bat: ['with the bat', 'batting'], bowl: ['with the ball', 'bowling'] };
/** One clause for each discipline, no stronger than its verdict on average. */
function clause(kind: Kind, v: Verdict | undefined, n: [string, string]): string {
  if (!v || v.call === 'none') return `There is too little ${JOB[kind][1]} to compare`;
  if (v.call === 'tie') return `Nothing separates them ${JOB[kind][0]}`;
  return `${n[v.ahead === 'a' ? 0 : 1]} ${v.call === 'clear' ? 'is clearly ahead' : 'shades it'} ${JOB[kind][0]}`;
}
/** Batting average across, bowling average up. Each player travels from the books to the level; the cross is par. */
function Plane({ bat, bowl, names }: { bat: Pair; bowl: Pair; names: [string, string] }) {
  const t = useLever(), [ref, W] = useWidth<HTMLDivElement>(), phone = W < 600, H = phone ? 320 : 400, pl = 44, pr = 16, pt = 22, pb = 42;
  const who = [0, 1].map((i) => { const x = i ? bat.b : bat.a, y = i ? bowl.b : bowl.a; return { x0: x.raw.avg, x1: x.lev.avg, y0: y.raw.avg, y1: y.lev.avg }; }).map((p, i) => ({ ...p, name: names[i], ok: [p.x0, p.x1, p.y0, p.y1].every(Number.isFinite) }));
  const px = mix(bat.ref.par.avg, levelPar(bat, 'avg'), t), py = mix(bowl.ref.par.avg, levelPar(bowl, 'avg'), t);
  const on = who.filter((p) => p.ok), xs = [bat.ref.par.avg, levelPar(bat, 'avg'), ...on.flatMap((p) => [p.x0, p.x1])], ys = [bowl.ref.par.avg, levelPar(bowl, 'avg'), ...on.flatMap((p) => [p.y0, p.y1])];
  // One run is the same length across and up.
  const ends = (q: number[]) => [Math.min(...q), Math.max(...q)], [xa, xb] = ends(xs), [ya, yb] = ends(ys), iw = Math.max(1, W - pl - pr), ih = H - pt - pb, run = Math.max((xb - xa + 9) / iw, (yb - ya + 9) / ih, 24 / ih);
  const around = (a: number, b: number, size: number) => { const lo = Math.max(0, (a + b - size * run) / 2); return [lo, lo + size * run]; }, [x0, x1] = around(xa, xb, iw), [y0, y1] = around(ya, yb, ih);
  const X = (q: number) => pl + ((q - x0) / (x1 - x0)) * (W - pl - pr), Y = (q: number) => pt + ((q - y0) / (y1 - y0)) * (H - pt - pb);
  return (
    <div class="plane" ref={ref}>
      {W > 0 && <svg width={W} height={H} role="img" aria-label={on.map((p) => `${p.name}: batting average ${num(p.x0)} as played, ${num(p.x1)} on level; bowling average ${num(p.y0)} as played, ${num(p.y1)} on level`).join('. ')}>
        <rect class="best" x={X(px)} y={pt} width={W - pr - X(px)} height={Y(py) - pt} />
        {ticks(x0, x1, phone ? 4 : 9).map((q) => <g><line class="grid" x1={X(q)} x2={X(q)} y1={pt} y2={H - pb} /><text class="tick" x={X(q)} y={H - pb + 18} text-anchor="middle">{num(q, q % 1 ? 1 : 0)}</text></g>)}
        {ticks(y0, y1, 5).map((q) => <g><line class="grid" x1={pl} x2={W - pr} y1={Y(q)} y2={Y(q)} /><text class="tick" x={pl - 8} y={Y(q) + 4} text-anchor="end">{num(q, q % 1 ? 1 : 0)}</text></g>)}
        <line class="flag" x1={X(px)} x2={X(px)} y1={pt} y2={H - pb} /><line class="flag" x1={pl} x2={W - pr} y1={Y(py)} y2={Y(py)} />
        <text class="tick" x={W - pr} y={H - 4} text-anchor="end">batting average →</text><text class="tick" x={2} y={12}>↑ bowling average, lower is higher</text>
        {who.map((p, i) => p.ok && (() => { const a = X(mix(p.x0, p.x1, t)), b = Y(mix(p.y0, p.y1, t)), end = a > W - 130, o = who[1 - i], under = o.ok && Y(o.y1) < Y(p.y1) && b < H - pb - 30; return (
          <g class={i ? 'b' : 'a'}><line class="trail" x1={X(p.x0)} y1={Y(p.y0)} x2={a} y2={b} /><circle class="ring" cx={X(p.x0)} cy={Y(p.y0)} r="6" /><circle class="dot" cx={a} cy={b} r="11" />
            <text class="val" x={end ? a - 18 : a + 18} y={b + (under ? 17 : -7)} text-anchor={end ? 'end' : 'start'}>{p.name}</text></g>); })())}
      </svg>}
    </div>
  );
}
export function Both() {
  const { minimal, cfg, a, b } = useStore(), names = shortNames(a, b), bat = pair(cfg, 'bat', a, b), bowl = pair(cfg, 'bowl', a, b), off = describe(cfg), [more, setMore] = useState(false);
  const scale = scaleOf([['bat', bat, verdicts(cfg, 'bat', a, b)], ['bowl', bowl, verdicts(cfg, 'bowl', a, b)]]);
  const vb = verdicts(cfg, 'bat', a, b), vw = verdicts(cfg, 'bowl', a, b), any = !!(bat || bowl);
  useLayoutEffect(() => { if (any) playIntro(); }, [any]);
  const gap = (i: 0 | 1, w: 'raw' | 'lev') => (bat && bowl ? (i ? bat.b : bat.a)[w].avg - (i ? bowl.b : bowl.a)[w].avg : NaN), draw = !!(bat && bowl && [bowl.a, bowl.b].every((c) => c.raw.matches && Number.isFinite(c.raw.avg)) && [bat.a, bat.b].every((c) => Number.isFinite(c.raw.avg)));
  const thin = bowl ? ([bowl.a, bowl.b] as const).map((c, i) => (c.kind === 'bowl' && c.raw.wkts < 10 ? `${names[i]} took only ${c.raw.wkts} wicket${c.raw.wkts === 1 ? '' : 's'}` : '')).filter(Boolean) : [];
  const c1 = clause('bat', vb?.avg, names), c2 = clause('bowl', vw?.avg, names);
  return (
    <main class="arena both" id="main">
      <div class="bar">
        <Seg label="Discipline" value={'both' as Kind | 'both'} options={[['bat', 'Batting'], ['bowl', 'Bowling'], ['both', 'Both']] as const} onPick={(k) => { if (k !== 'both') set({ view: 'compare', kind: k, metric: 'avg' }, 'push'); }} />
        <Seg label="Format" value={cfg.fmt} options={[[0, 'Test'], [1, 'ODI'], [2, 'T20I']] as const} onPick={(f) => setCfg({ fmt: f as Fmt })} />
        <ParYears />
        <button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{off.length ? <em>{off.length} changed</em> : <em>defaults</em>}</button>
      </div>
      <section class="face" aria-label="The two players">
        {(['a', 'b'] as const).map((side) => { const id = side === 'a' ? a : b, x = bat?.[side], y = bowl?.[side], team = D.teams[D.players[id].team], yrs = (x ?? y)?.years; return (
          <div class={`half ${side}`}>
            <Picker side={side} id={id} onPick={(n) => set({ [side]: n })} />
            <p class="bio"><span class="lg">{team}{yrs ? `, ${FMT_NAMES[cfg.fmt]}s ${yrs[0].year} to ${yrs.at(-1)!.year}` : ''}</span><span class="sm">{code(team)}{yrs ? ` · ${yrs[0].year}–${yrs.at(-1)!.year}` : ''}</span></p>
            <div class="stats"><div class="bigs">
              {x ? <Big c={x} m="avg" kind="bat" side={side} label="Batting average" /> : <div class="metric"><b class="na">none</b><span>Batting average</span></div>}
              {y ? <Big c={y} m="avg" kind="bowl" side={side} label="Bowling average" /> : <div class="metric"><b class="na">none</b><span>Bowling average</span></div>}</div>
              <dl class="facts"><div class="vol"><dt>Runs</dt><dd>{x?.kind === 'bat' ? int(x.raw.runs) : '0'}</dd></div><div class="vol"><dt>Wickets</dt><dd>{y?.kind === 'bowl' ? int(y.raw.wkts) : '0'}</dd></div></dl></div>
          </div>); })}
        <Swap />
      </section>
      <h1 class="verdict">{any ? `${c1}. ${c2}.` : `These two have no ${FMT_NAMES[cfg.fmt]} record to compare.`}</h1>
      {any && <>
        <p class="under">Judged on averages, with both records at the {cfg.level} level. {thin.length > 0 && `${thin.join(', and ')}. `}<Info title="How sure are we?">{INFO.sure}</Info></p>
        <Next>Pick any two players above, then switch between “As played” and “On level”.</Next>
        <Dock />
        {draw && bat && bowl ? <Panel k="01 The all-round picture" title="Bat across, ball up" guide="A run is the same distance across as up. Right is a higher batting average. Up is a lower bowling average. The dashed cross is par: over the years they played while “As played” is on, and in the level year on level. The shaded corner is better than par at both. Batting par is for the top seven in the order, which is a stiff test for a bowler who bats. The hollow ring is the record as played.">
          <Plane bat={bat} bowl={bowl} names={names} />
          <p class="gap">Batting average less bowling average: <b class="a">{names[0]} {signed(gap(0, 'raw'))} <i>→</i> {signed(gap(0, 'lev'))}</b> <b class="b">{names[1]} {signed(gap(1, 'raw'))} <i>→</i> {signed(gap(1, 'lev'))}</b> <Info title="Average difference">A quick yardstick for all-rounders: runs made per dismissal, less runs given per wicket. It says nothing about how much of each they did, and it has no error bar here.</Info></p>
        </Panel> : <p class="quiet mid">{bowl ? 'One of these players has no average with bat or ball in this format, so there is no all-round picture to draw.' : `One of them has no ${FMT_NAMES[cfg.fmt]} bowling on record. Their batting is below.`}</p>}
        {([['bat', bat, vb], ['bowl', bowl, vw]] as const).map(([k, p, v], i) => p && v && (
          <Panel k={`0${i + 2} ${k === 'bat' ? 'With the bat' : 'With the ball'}`} title={k === 'bat' ? 'Batting, from the books to the level' : 'Bowling, from the books to the level'}
            tools={<button type="button" class="ghost" onClick={() => set({ view: 'compare', kind: k, metric: 'avg' }, 'push')}>Full {JOB[k][1]} view</button>}
            guide="Batting and bowling share one scale: how far a figure sits from par, in per cent. Right is always better. The numbers beside the dots are the real figures. The hollow ring is the record books, read against par over the years played. The solid dot is the same record on level, read against par in the level year. An arrow beside a number means it lies off the scale. The pale bar is where the levelled figure could plausibly sit. The full view adds the yearly river, the stress test, the working and the Excel file.">
            {metricsOf(k).filter((_, j) => more || j < 2).map((m) => <Shift p={p} kind={k} m={m} names={names} v={v[m]} scale={scale} />)}
            <ShiftAxis scale={scale} />
            {k === 'bowl' && !minimal && <Haul p={p} kind={k} names={names} />}
            <ParNote p={p} />
            {k === 'bowl' && <button type="button" class="ghost more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Hide bowling strike rate' : 'Show bowling strike rate'}</button>}
          </Panel>))}
        <EndCard ids={[a, b]} show="both" k="The card" />
      </>}
    </main>
  );
}
