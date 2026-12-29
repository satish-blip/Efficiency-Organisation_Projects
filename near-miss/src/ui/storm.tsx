import { useEffect, useMemo, useState } from 'preact/hooks';
import { points, loss } from '../core/book.ts';
import { grossAt } from '../core/breaker.ts';
import { bearing, category, change, landfall, MI, stormName, title, where } from '../core/describe.ts';
import { layerName, money, pct } from '../core/format.ts';
import { sigmaTrack } from '../core/lead.ts';
import { type Case, layerLoss } from '../core/model.ts';
import { rowOf } from '../core/record.ts';
import { type Path, type Sib, sibling, STORMS, track, ZERO } from '../core/storms.ts';
import { Chart, XAxis } from './charts.tsx';
import { Advanced, Exhibit, Fold, Metric, NextStep } from './kit.tsx';
import { StormMap } from './map.tsx';
import { go, pickStorm, type Result, useBreaker, useStorm, useStore } from './store.ts';

export function Tower({ attach, limit, gross, band, was }: { attach: number; limit: number; gross: number; band: [number, number]; was: number }) {
  const top = attach + limit, max = top * 1.22, H = 264, L = 88, W = 64, y = (v: number) => H - 8 - (Math.min(v, max) / max) * (H - 26);
  const over = gross > max;
  return (
    <svg class="tower" viewBox={`0 0 252 ${H}`} role="img" aria-label={`Loss tower. The layer runs from ${money(attach)} to ${money(top)}. This version costs ${money(gross)}, somewhere between ${money(band[0])} and ${money(band[1])}. The recorded storm cost ${money(was)}.`}>
      <rect class="tw-shaft" x={L} y={y(max)} width={W} height={y(0) - y(max)} />
      <rect class="tw-layer" x={L - 6} y={y(top)} width={W + 12} height={y(attach) - y(top)} />
      <rect class="tw-fill low" x={L} y={y(Math.min(gross, attach))} width={W} height={y(0) - y(Math.min(gross, attach))} />
      {gross > attach && <rect class="tw-fill in" x={L} y={y(Math.min(gross, top))} width={W} height={y(attach) - y(Math.min(gross, top))} />}
      {gross > top && <rect class="tw-fill low" x={L} y={y(gross)} width={W} height={y(top) - y(gross)} />}
      <rect class="tw-frame" x={L - 6} y={y(top)} width={W + 12} height={y(attach) - y(top)} />
      <g class="tw-band"><line x1={L + W / 2} x2={L + W / 2} y1={y(band[0])} y2={y(band[1])} /><line x1={L + W / 2 - 6} x2={L + W / 2 + 6} y1={y(band[0])} y2={y(band[0])} />{band[1] <= max && <line x1={L + W / 2 - 6} x2={L + W / 2 + 6} y1={y(band[1])} y2={y(band[1])} />}</g>
      <text class="tick strong" x={L - 12} y={y(top) + 4} text-anchor="end">{money(top)}</text>
      <text class="tick strong" x={L - 12} y={y(attach) + 4} text-anchor="end">{money(attach)}</text>
      <text class="tick" x={L - 12} y={y((attach + top) / 2) + 4} text-anchor="end">Layer</text>
      <line class="tw-was" x1={L + W + 4} x2={L + W + 16} y1={y(was)} y2={y(was)} />
      <text class="tick" x={L + W + 20} y={Math.min(y(was) + 4, H - 20)}>recorded</text>
      {over && <text class="tick" x={L + W / 2} y={12} text-anchor="middle">above</text>}
      <line class="tw-base" x1={L - 14} x2={L + W + 14} y1={y(0)} y2={y(0)} />
    </svg>
  );
}

function Siblings({ res, i, c, now }: { res: Result; i: number; c: Case; now: number }) {
  const { x } = res, k = x.gross.length > 1 ? 1 : 0, act = x.actual[k][i], g = x.gross[k].subarray(i * x.m, (i + 1) * x.m);
  const d = useMemo(() => {
    const top = c.attach + c.limit; let nil = 0, peak = 0; g.forEach((v, b) => { if (v < top / 1000) nil += x.w[b]; peak = Math.max(peak, v); });
    const max = Math.max(top * 1.15, Math.min(peak, top * 1.6)), n = 48, bins = new Float64Array(n + 1);
    g.forEach((v, b) => { if (v >= top / 1000) bins[Math.min(n, Math.floor((v / max) * n))] += x.w[b]; });
    return { nil, max, n, bins, hi: Math.max(...bins) };
  }, [g, c.attach, c.limit]);
  const row = rowOf(x, i, c.attach, c.limit, k), s = STORMS[x.storms[i]];
  return (
    <Exhibit n={1} title={`What ${stormName(s)}’s siblings would have cost`}
      guide={<><p>Each bar is a share of the storms that forecasters could not have ruled out {c.lead} hours before this one came closest. Bars in the stronger colour reach your layer.</p><p>Look at how much of the picture lies to the right of what happened. That is the part your loss record cannot show you.</p></>}
      table={{ head: ['Loss before the layer', 'Share of siblings'], rows: [[`Under ${money((c.attach + c.limit) / 1000)}`, pct(d.nil, 1)], ...Array.from({ length: 12 }, (_, j): [string, string] => [`${money((d.max * j) / 12)} to ${money((d.max * (j + 1)) / 12)}`, pct(d.bins.slice(j * 4, j * 4 + 4).reduce((a, b) => a + b, 0), 1)]), [`Above ${money(d.max)}`, pct(d.bins[d.n], 1)]] }}
      note={`${pct(d.nil)} of siblings cost next to nothing. ${pct(row.attach)} reach the layer. The average sibling costs ${money(row.mean)} against ${money(act)} as recorded.`}>
      <Chart h={230} x={[0, d.max]} y={[0, d.hi * 1.18 || 1]} l={6} r={20} t={34} label={`Distribution of sibling losses. ${pct(row.attach)} reach the layer.`}
        hover={(v, p) => { const j = Math.min(d.n - 1, Math.floor((v / d.max) * d.n)); let past = d.bins[d.n]; for (let q = j; q < d.n; q++) past += d.bins[q]; return { at: p.x(((j + 0.5) / d.n) * d.max), tip: <><b>{money((d.max * j) / d.n)} or more</b><br /><span>{pct(past, 1)} of siblings</span></> }; }}>
        {(p) => { const bw = (p.x(d.max) - p.x(0)) / d.n, aw = p.x(act), a = p.x(c.attach), clash = Math.abs(aw - a) < 150; return <>
          <rect class="band" x={a} y={p.t - 6} width={Math.max(0, p.x(Math.min(d.max, c.attach + c.limit)) - a)} height={p.h - p.b - p.t + 6} />
          {Array.from(d.bins.slice(0, d.n), (b, j) => b > 0 && <rect class={`hbar${((j + 0.5) / d.n) * d.max > c.attach ? ' in' : ''}`} x={p.x((j / d.n) * d.max) + 0.75} width={Math.max(1, bw - 1.5)} y={p.y(b)} height={p.h - p.b - p.y(b)} />)}
          <text class="tick strong" x={a + 6} y={p.t + 6}>Your layer</text>
          {act <= d.max && <><line class="ref solid" x1={aw} x2={aw} y1={clash ? p.t - 18 : p.t - 4} y2={p.h - p.b} /><text class="tick strong" x={aw + (aw > p.w - 120 ? -6 : 6)} y={p.t - (clash ? 12 : 2) - (aw > a ? 10 : 0)} text-anchor={aw > p.w - 120 ? 'end' : 'start'}>What happened</text></>}
          {now !== act && now <= d.max && <path class="now" d={`M${p.x(now)} ${p.h - p.b + 1}l4.5 6h-9z`} />}
          <line class="axis-line" x1={p.l} x2={p.w - p.r} y1={p.h - p.b} y2={p.h - p.b} />
          <XAxis p={p} at={[0, c.attach, c.attach + c.limit]} fmt={(v) => (v ? money(v) : '$0')} />
        </>; }}
      </Chart>
    </Exhibit>
  );
}

export function StormScreen({ c, res }: { c: Case; res: Result }) {
  const { minimal } = useStore();
  const { storm, i: si } = useStorm(c, res.r), k = track(storm), i = res.x.storms.indexOf(si);
  const [q, setQ] = useState<Sib>(ZERO);
  useEffect(() => setQ(ZERO), [storm.id, c.id, c.lead]);
  const p = useMemo(() => points(c), [c.locs, c.kind, c.damage]);
  const wind = useMemo(() => new Float32Array(p.n), [p]);
  const live = useMemo(() => {
    const gross = grossAt(p, k, q, c.lead, wind, 1), each = new Float64Array(c.kind === 'book' ? p.n : 0);
    if (c.kind === 'book') loss(p, wind, 1, each);
    return { gross, lo: loss(p, wind, 0), hi: loss(p, wind, 2), each };
  }, [p, k, q.shift, q.dv, q.ds, c.lead]);
  const row = res.r.rows[i], act = row.actual, max = Math.round(3 * sigmaTrack(c.lead));
  const fan = useMemo<Path[]>(() => Array.from({ length: 25 }, (_, j) => sibling(k, { shift: ((j - 12) / 12) * 2.2 * sigmaTrack(c.lead), dv: 0, ds: 0 }, c.lead)), [k, c.lead]);
  const reached = act > c.attach, near = !reached && row.attach >= 0.005;
  const { b, busy } = useBreaker(c, si, near);
  const path = sibling(k, q, c.lead), fall = landfall(path), moved = q.shift !== 0 || q.dv !== 0 || q.ds !== 0, pays = layerLoss(live.gross, c.attach, c.limit);
  const lists = useMemo(() => {
    const top = [...res.r.rows].filter((r) => r.attach > 0.005).sort((a, x) => x.attach - a.attach).slice(0, 12).map((r) => STORMS[r.storm]);
    return { top, all: res.x.storms.map((s) => STORMS[s]).reverse() };
  }, [res]);
  const set = (d: Partial<Sib>) => setQ((o) => ({ ...o, ...d }));
  const band = q.shift === 0 ? 'as recorded' : `${Math.round(Math.abs(q.shift) * MI)} miles ${bearing(k, q.shift > 0)}`;
  return (
    <>
      <header class="lede storm-lede">
        <h1>{reached ? <><em>{title(storm)}</em>, would have reached this layer</> : near ? <><em>{title(storm)}</em>, missed this layer. {pct(row.attach)} of its siblings would not have</> : <><em>{title(storm)}</em>, was never close to this layer</>}</h1>
        <div class="pick">
          <label for="storm">Storm</label>
          <select id="storm" value={storm.id} onChange={(e) => pickStorm(e.currentTarget.value)}>
            <optgroup label="Most to say about this layer">{lists.top.map((s) => <option value={s.id}>{title(s)}</option>)}</optgroup>
            <optgroup label="Every storm in the period">{lists.all.filter((s) => !lists.top.includes(s)).map((s) => <option value={s.id}>{title(s)}</option>)}</optgroup>
          </select>
        </div>
      </header>
      {minimal && <NextStep text={moved ? 'See which other storms came close to this layer.' : near ? 'Move the storm with the slider below, or jump to the nearest version that pays.' : 'Move the storm with the slider below.'} action={moved || !near ? 'Nearest misses' : undefined} onGo={() => go('misses')} />}
      <section class="stage" aria-label="The storm and the layer">
        <figure class="exhibit wide">
          <StormMap c={c} k={k} q={q} lead={c.lead} each={live.each} onShift={(shift) => set({ shift })} fan={minimal ? undefined : fan} max={max}
            label={`Map. ${title(storm)}, ${band}: ${where(path)}. Drag, or use the arrow keys, to move the storm.`} />
        </figure>
        <aside class="readout">
          <Tower attach={c.attach} limit={c.limit} gross={live.gross} band={[live.lo, live.hi]} was={act} />
          <dl class="metrics">
            <Metric label="As recorded" value={money(act)} note={reached ? `${money(row.paid)} to the layer` : 'nothing to the layer'} />
            <Metric label="This version" value={money(live.gross)} note={`${pays > 0 ? money(pays) : 'nothing'} to the layer`} />
            <Metric label="Siblings that cost more" value={pct(row.worse)} note="than what happened" />
          </dl>
          <div class="actions">
            {near && <button type="button" class="btn primary" disabled={!b} onClick={() => b && setQ(b.sib)}>{busy ? 'Searching…' : 'Show the nearest payout'}</button>}
            <button type="button" class="btn quiet" disabled={!moved} onClick={() => setQ(ZERO)}>Put it back</button>
          </div>
        </aside>
      </section>
      <section class="split even under">
        <div class="moves">
          <h2>{moved ? change(k, q)[0].toUpperCase() + change(k, q).slice(1) : 'Move the storm'}</h2>
          <p class="hint" role="status">{fall ? `${where(path)[0].toUpperCase()}${where(path).slice(1)} as a ${category(fall.v)}.` : 'Stays offshore.'} {c.kind === 'book' && moved && `Damage curves put it between ${money(live.lo)} and ${money(live.hi)}.`}</p>
          <label class="slide"><span>Track <b>{band}</b></span><input type="range" min={-max} max={max} step="1" value={Math.round(q.shift)} aria-valuetext={band} onInput={(e) => set({ shift: Number(e.currentTarget.value) })} /><span class="ends" aria-hidden="true"><i>{bearing(k, false)}</i><i>{bearing(k, true)}</i></span></label>
          <Advanced label="Strength and size">
            <div class="inline">
              <label class="slide"><span>Strength <b>{q.dv ? `${q.dv > 0 ? '+' : '−'}${Math.abs(q.dv)} kt` : 'as recorded'}</b></span><input type="range" min="-35" max="35" step="1" value={q.dv} onInput={(e) => set({ dv: Number(e.currentTarget.value) })} /></label>
              <label class="slide"><span>Size <b>{Math.abs(q.ds) > 0.005 ? `${Math.round(Math.exp(q.ds) * 100)}%` : 'as recorded'}</b></span><input type="range" min="-100" max="100" step="5" value={Math.round(q.ds * 100)} aria-valuetext={`${Math.round(Math.exp(q.ds) * 100)}% of recorded size`} onInput={(e) => set({ ds: Number(e.currentTarget.value) / 100 })} /></label>
            </div>
          </Advanced>
          {b && <p class="hint after">The nearest version that pays: {change(k, b.sib)}. It costs {money(b.gross)} against an attachment of {money(c.attach)}.</p>}
          <Fold label="What is a sibling?"><p>A storm the forecasters could not have ruled out. Near Miss rewinds the storm {c.lead} hours from its closest approach and lets it drift by as much as National Hurricane Center forecasts at that range are typically wrong. A sibling that meets land early weakens early. One that stays over water does not.</p><p>The layer is {layerName(c.attach, c.limit)}. Losses are wind only and use today’s schedule.</p></Fold>
        </div>
        <Siblings res={res} i={i} c={c} now={live.gross} />
      </section>
    </>
  );
}
