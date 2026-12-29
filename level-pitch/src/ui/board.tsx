import { useMemo, useState } from 'preact/hooks';
import { board, LISTED, ranked, usual, type Rank } from '../core/board.ts';
import { spanText, type Span } from '../core/period.ts';
import { FMT_NAMES, type Fmt } from '../core/data.ts';
import { D, levelsFor, metricsOf, once, openCard, set, setCfg, useStore } from './store.ts';
import { Countries, Filters } from './lands.tsx';
import { EVIDENCE } from '../core/compare.ts';
import { Info, Name, Next, Panel, Seg, useWidth } from './kit.tsx';
import { EVID, INFO, MADE, METRIC, brief, code, describe, digits, int, num, surname } from './words.ts';

export function Board() {
  const { cfg, kind, metric, land, from, to, min, sum } = useStore(), m = metricsOf(kind).includes(metric) ? metric : 'avg', [picked, setPicked] = useState<number[]>([]), [full, setFull] = useState(false), [any, setEvery] = useState(false), every = any || sum, by: Rank = sum ? 'sum' : m, [hot, setHot] = useState(-1), [ref, W] = useWidth<HTMLDivElement>();
  const use = { ...cfg, onlyPool: !every, sameLength: false }, years: Span | undefined = from ? [from, to] : undefined, key = `b${JSON.stringify(use)}${kind}${by}${from}-${to}`;
  const normal = usual(kind, cfg.fmt, years, land >= 0), need = min || normal, [Made, made] = MADE[kind];
  const world = useMemo(() => once(`${key}m${need}`, () => board(D, levelsFor(use), kind, by, years, need)), [key, need]), rows = useMemo(() => (land < 0 ? world : ranked(world.filter((r) => D.players[r.pid].team === land), kind, by)), [world, land]);
  const when = years ? spanText([years]) : '', where = land < 0 ? '' : D.teams[land], n15 = Math.min(15, rows.length);
  const top = rows.slice(0, full ? 50 : 20), d = sum ? 0 : digits(kind, m), ev = EVIDENCE[kind][sum ? (kind === 'bat' ? 'avg' : 'sr') : m][cfg.fmt], tally = (r: { made: number; total: number }) => (r.made === r.total ? int(r.made) : `${int(r.made)} of ${int(r.total)}`), what = sum ? made : METRIC[kind][m].toLowerCase();
  const old = [...rows].sort((a, b) => a.rawRank - b.rawRank).slice(0, 15), now = rows.slice(0, 15), ids = new Set([...old, ...now].map((r) => r.pid)), H = n15 * 30 + 50, two = W > 700;
  const y = (k: number) => 44 + (Math.min(k, n15 + 1.2) - 1) * 30, side = two ? 250 : Math.min(118, W * 0.34), xl = side, xr = W - side;
  const shown = [...ids].map(surname), tag = (id: number) => { const s = surname(id); return shown.filter((x) => x === s).length > 1 ? `${D.players[id].name[0]} ${s}` : s; }, one = rows.find((r) => r.pid === hot);
  const toggle = (id: number) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked.slice(-1), id]);
  const go = () => set({ view: 'compare', a: picked[0], b: picked[1] }, 'push');
  return (
    <main class="page" id="main">
      <div class="lead"><p class="k">Everyone, on one level</p><h1>The all-time table, <em>redrawn</em></h1><p>{rows.length} {rows.length === 1 ? 'player' : 'players'}{where && ` from ${where}`} with at least {int(need)} {made} and {LISTED[cfg.fmt]} innings{when && ` in ${when}`}, brought to {cfg.level}. {when && 'Only what they did inside those years counts. '}It ranks standing against contemporaries, not ability. <Info title="What this cannot say">{INFO.limit}</Info></p></div>
      <Next>Tick two players in the table, then compare them.</Next>
      <div class="bar">
        <Seg label="Discipline" value={kind} options={[['bat', 'Batting'], ['bowl', 'Bowling']] as const} onPick={(k) => { set({ kind: k, metric: 'avg' }); setPicked([]); }} />
        <Seg label="Format" value={cfg.fmt} options={[[0, 'Test'], [1, 'ODI'], [2, 'T20I']] as const} onPick={(f) => { setCfg({ fmt: f as Fmt }); setPicked([]); }} />
        <Seg label="Statistic" value={by} options={[...metricsOf(kind).map((x) => [x as Rank, METRIC[kind][x]] as const), ['sum', Made] as const]} onPick={(x) => set(x === 'sum' ? { sum: true } : { sum: false, metric: x })} />
        {!sum && <Seg label="Opponents" value={any} options={[[false, 'v pool teams'], [true, 'v everyone']] as const} onPick={setEvery} />}
        <button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{describe({ ...cfg, onlyPool: false }).length ? <em>{describe({ ...cfg, onlyPool: false }).length} changed</em> : <em>defaults</em>}</button>
      </div>
      <Filters world={world} normal={normal} />
      {!rows.length ? <p class="lede">Nobody{where && ` from ${where}`} qualifies{when && ` in ${when}`}. Try a lower minimum, a longer period{every ? '.' : ', or “v everyone”.'}</p> : <>
        <Panel k="Rise and fall" title={`${FMT_NAMES[cfg.fmt]} ${what}: the books, then the level`} guide="Left is the ranking in the record books. Right is the ranking once every record is brought to the level year. Lines that climb belong to players whose era hid them. Lines that leave the foot of the chart rank below fifteenth on that side.">
          <p class={`evid ${ev}`}>{EVID[ev][0]} <Info title={EVID[ev][0]}>{EVID[ev][1]}{sum && ` ${INFO.haul[kind]}`}</Info></p>
          <div class="slope" ref={ref}>{W > 0 && <svg width={W} height={H} role="img" aria-label="Rank as played against rank on level" onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHot(-1); }}>
            <text class="tick" x={two ? xl : 0} y="18" text-anchor={two ? 'end' : 'start'}>As played</text><text class="tick" x={two ? xr : W} y="18" text-anchor={two ? 'start' : 'end'}>{`On level, ${cfg.level}`}</text>
            {rows.filter((r) => ids.has(r.pid)).map((r) => { const up = r.rank < r.rawRank, a = y(r.rawRank), b = y(r.rank), nm = D.players[r.pid].name; return (
              <g class={`${up ? 'up' : r.rank > r.rawRank ? 'down' : 'same'}${hot === r.pid ? ' hot' : hot >= 0 ? ' off' : ''}${Math.max(r.rank, r.rawRank) > 15 ? ' gone' : ''}`} onPointerEnter={() => setHot(r.pid)} onPointerDown={() => setHot(r.pid)}>
                <path class="hit" d={`M${two ? xl + 8 : 0},${a}L${xl + 8},${a}C${(xl + xr) / 2},${a} ${(xl + xr) / 2},${b} ${xr - 8},${b}L${two ? xr - 8 : W},${b}`} />
                <path d={`M${xl + 8},${a}C${(xl + xr) / 2},${a} ${(xl + xr) / 2},${b} ${xr - 8},${b}`} />
                {r.rawRank <= 15 && <><circle cx={xl + 8} cy={a} r="4" />{two ? <text class="go" onClick={() => openCard([r.pid])} x={xl - 4} y={a + 4} text-anchor="end">{`${nm}  ${num(r.raw, d)}`}</text> : <text x={xl - 4} y={a + 4} text-anchor="end">{`${tag(r.pid)} ${r.rawRank}`}</text>}</>}
                {r.rank <= 15 && <><circle cx={xr - 8} cy={b} r="4" />{two ? <text class="go" onClick={() => openCard([r.pid])} x={xr + 4} y={b + 4}>{`${num(r.lev, d)}  ${nm}`}</text> : <text x={xr + 4} y={b + 4}>{`${r.rank} ${tag(r.pid)}`}</text>}</>}
              </g>); })}
          </svg>}</div>
          <p class="callout" role="status">{one ? <><b><Name id={one.pid}>{D.players[one.pid].name}</Name></b> {num(one.raw, d)} as played, rank {one.rawRank}. {num(one.lev, d)} on level, rank {one.rank}. {!sum && `${tally(one)} ${made}.`}</> : <i>Point at or tap a line for the player.</i>}</p>
        </Panel>
        <Countries kind={kind} m={m} cfg={use} world={world} />
        <Panel k="The table" title={`${where || (when ? `Best of ${when}` : 'Top')}${where ? `, top ${top.length}` : when ? '' : ` ${top.length}`}`} guide={`Rank and figure on level, with the change from the record books. ${every ? '' : `Where the ${made} column shows two numbers, the first counts only matches against the eight teams that set par, and the ranking uses that. The second is all of them. `}Tick any two to compare them.`}>
          <table class="lb"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col" class="wide">Years</th>{!sum && <th scope="col" class="wide">{Made}</th>}<th scope="col"><span class="lg">As played</span><span class="sm">Played</span></th><th scope="col"><span class="lg">On level</span><span class="sm">Level</span></th><th scope="col" class="wide">Move</th><th scope="col"><span class="lg">Compare</span><span class="sm">Pick</span></th></tr></thead>
            <tbody>{top.map((r) => { const mv = r.rawRank - r.rank, cls = mv > 0 ? 'up' : mv < 0 ? 'down' : '', move = mv > 0 ? `▲ ${mv}` : mv < 0 ? `▼ ${-mv}` : 'same', team = D.teams[D.players[r.pid].team]; return <tr class={picked.includes(r.pid) ? 'sel' : ''}><td>{r.rank}</td><th scope="row"><Name id={r.pid}><span class="lg">{D.players[r.pid].name}</span><span class="sm">{brief(r.pid)}</span></Name><small><span class="lg">{team}</span><span class="sm">{code(team)} · {r.from}–{String(r.to).slice(2)} · <span class={cls}>{move}</span></span>{!sum && <span class="sm">{tally(r)} {made}</span>}</small></th><td class="wide">{r.from}–{r.to}</td>{!sum && <td class="wide">{tally(r)}</td>}<td>{num(r.raw, d)}</td><td><b>{num(r.lev, d)}</b></td><td class={`wide ${cls}`}>{move}</td><td><label class="tickbox"><input type="checkbox" checked={picked.includes(r.pid)} aria-label={`Compare ${D.players[r.pid].name}`} onChange={() => toggle(r.pid)} /></label></td></tr>; })}</tbody></table>
          {!full && rows.length > 20 && <button type="button" class="ghost" onClick={() => setFull(true)}>Show 50</button>}
        </Panel>
      </>}
      {picked.length > 0 && <div class="tray" role="status"><span>{picked.map((x) => D.players[x].name).join(' v ')}{picked.length === 1 && ' v …'}{when && <small> whole careers</small>}</span><button type="button" class="solid" disabled={picked.length < 2} onClick={go}>Compare</button></div>}
    </main>
  );
}
