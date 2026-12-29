import { useMemo, useState } from 'preact/hooks';
import { board, QUALIFY } from '../core/board.ts';
import { FMT_NAMES, type Fmt } from '../core/data.ts';
import { D, levelsFor, metricsOf, once, set, setCfg, useStore } from './store.ts';
import { EVIDENCE } from '../core/compare.ts';
import { Info, Next, Panel, Seg, useWidth } from './kit.tsx';
import { EVID, INFO, METRIC, describe, digits, num } from './words.ts';

export function Board() {
  const { cfg, kind, metric } = useStore(), m = metricsOf(kind).includes(metric) ? metric : 'avg', [picked, setPicked] = useState<number[]>([]), [full, setFull] = useState(false), [every, setEvery] = useState(false), [hot, setHot] = useState(-1), [ref, W] = useWidth<HTMLDivElement>();
  const use = { ...cfg, onlyPool: !every, sameLength: false }, key = `b${JSON.stringify(use)}${kind}${m}`;
  const rows = useMemo(() => once(key, () => board(D, levelsFor(use), kind, m)), [key]);
  const top = rows.slice(0, full ? 50 : 20), d = digits(kind, m), need = QUALIFY[kind][cfg.fmt], ev = EVIDENCE[kind][m][cfg.fmt];
  const old = [...rows].sort((a, b) => a.rawRank - b.rawRank).slice(0, 15), now = rows.slice(0, 15), ids = new Set([...old, ...now].map((r) => r.pid)), H = 15 * 30 + 50, two = W > 700;
  const y = (k: number) => 44 + (Math.min(k, 16.2) - 1) * 30, xl = two ? 250 : 40, xr = W - (two ? 250 : 40);
  const toggle = (id: number) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked.slice(-1), id]);
  const go = () => set({ view: 'compare', a: picked[0], b: picked[1] }, 'push');
  return (
    <main class="page" id="main">
      <div class="lead"><p class="k">Everyone, on one level</p><h1>The all-time table, <em>redrawn</em></h1><p>{rows.length} players with at least {need} {kind === 'bat' ? 'dismissals' : 'wickets'}, brought to {cfg.level}. It ranks standing against contemporaries, not ability. <Info title="What this cannot say">{INFO.limit}</Info></p></div>
      <Next>Tick two players in the table, then compare them.</Next>
      <div class="bar">
        <Seg label="Discipline" value={kind} options={[['bat', 'Batting'], ['bowl', 'Bowling']] as const} onPick={(k) => { set({ kind: k, metric: 'avg' }); setPicked([]); }} />
        <Seg label="Format" value={cfg.fmt} options={[[0, 'Test'], [1, 'ODI'], [2, 'T20I']] as const} onPick={(f) => { setCfg({ fmt: f as Fmt }); setPicked([]); }} />
        <Seg label="Statistic" value={m} options={metricsOf(kind).map((x) => [x, METRIC[kind][x]] as const)} onPick={(x) => set({ metric: x })} />
        <Seg label="Opponents" value={every} options={[[false, 'v pool teams'], [true, 'v everyone']] as const} onPick={setEvery} />
        <button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{describe({ ...cfg, onlyPool: false }).length ? <em>{describe({ ...cfg, onlyPool: false }).length} changed</em> : <em>defaults</em>}</button>
      </div>
      {!rows.length ? <p class="lede">Nobody qualifies under these settings.</p> : <>
        <Panel k="Rise and fall" title={`${FMT_NAMES[cfg.fmt]} ${METRIC[kind][m].toLowerCase()}: the books, then the level`} guide="Left is the ranking in the record books. Right is the ranking once every record is brought to the level year. Lines that climb belong to players whose era hid them. Lines that leave the foot of the chart rank below fifteenth on that side.">
          <p class={`evid ${ev}`}>{EVID[ev][0]} <Info title={EVID[ev][0]}>{EVID[ev][1]}</Info></p>
          <div class="slope" ref={ref}>{W > 0 && <svg width={W} height={H} role="img" aria-label="Rank as played against rank on level" onPointerLeave={() => setHot(-1)}>
            <text class="tick" x={xl} y="18" text-anchor={two ? 'end' : 'start'}>As played</text><text class="tick" x={xr} y="18" text-anchor={two ? 'start' : 'end'}>{`On level, ${cfg.level}`}</text>
            {rows.filter((r) => ids.has(r.pid)).map((r) => { const up = r.rank < r.rawRank, a = y(r.rawRank), b = y(r.rank), nm = D.players[r.pid].name; return (
              <g class={`${up ? 'up' : r.rank > r.rawRank ? 'down' : 'same'}${hot === r.pid ? ' hot' : hot >= 0 ? ' off' : ''}`} onPointerEnter={() => setHot(r.pid)}>
                <path d={`M${xl + 8},${a}C${(xl + xr) / 2},${a} ${(xl + xr) / 2},${b} ${xr - 8},${b}`} />
                {r.rawRank <= 15 && <><circle cx={xl + 8} cy={a} r="4" />{two ? <text x={xl - 4} y={a + 4} text-anchor="end">{`${nm}  ${num(r.raw, d)}`}</text> : <text x={xl - 6} y={a + 4} text-anchor="end">{r.rawRank}</text>}</>}
                {r.rank <= 15 && <><circle cx={xr - 8} cy={b} r="4" />{two ? <text x={xr + 4} y={b + 4}>{`${num(r.lev, d)}  ${nm}`}</text> : <text x={xr + 6} y={b + 4}>{r.rank}</text>}</>}
              </g>); })}
          </svg>}</div>
        </Panel>
        <Panel k="The table" title={`Top ${top.length}`} guide="Rank and figure on level, with the change from the record books. Tick any two to compare them.">
          <div class="scroll" tabIndex={0} role="region" aria-label="Leaderboard"><table class="lb"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Years</th><th scope="col">As played</th><th scope="col">On level</th><th scope="col">Move</th><th scope="col">Compare</th></tr></thead>
            <tbody>{top.map((r) => { const mv = r.rawRank - r.rank; return <tr class={picked.includes(r.pid) ? 'sel' : ''}><td>{r.rank}</td><th scope="row">{D.players[r.pid].name}<small>{D.teams[D.players[r.pid].team]}</small></th><td>{r.from}–{r.to}</td><td>{num(r.raw, d)}</td><td><b>{num(r.lev, d)}</b></td><td class={mv > 0 ? 'up' : mv < 0 ? 'down' : ''}>{mv > 0 ? `▲ ${mv}` : mv < 0 ? `▼ ${-mv}` : 'same'}</td><td><label class="tickbox"><input type="checkbox" checked={picked.includes(r.pid)} aria-label={`Compare ${D.players[r.pid].name}`} onChange={() => toggle(r.pid)} /></label></td></tr>; })}</tbody></table></div>
          {!full && rows.length > 20 && <button type="button" class="ghost" onClick={() => setFull(true)}>Show 50</button>}
        </Panel>
      </>}
      {picked.length > 0 && <div class="tray" role="status"><span>{picked.map((x) => D.players[x].name).join(' v ')}{picked.length === 1 && ' v …'}</span><button type="button" class="solid" disabled={picked.length < 2} onClick={go}>Compare</button></div>}
    </main>
  );
}
