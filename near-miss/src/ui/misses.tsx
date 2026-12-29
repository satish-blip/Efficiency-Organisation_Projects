import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Breaker } from '../core/breaker.ts';
import { change, title, where } from '../core/describe.ts';
import { money, pct, plural } from '../core/format.ts';
import type { Case } from '../core/model.ts';
import { rowOf } from '../core/record.ts';
import { sibling, STORMS, track } from '../core/storms.ts';
import { grossAt } from '../core/breaker.ts';
import { loss, points } from '../core/book.ts';
import { Info, NextStep } from './kit.tsx';
import { StormMap } from './map.tsx';
import { go, pickStorm, type Result, useStore } from './store.ts';

/** Of the five storms with the largest share of siblings in the layer, how many keep their place under both other damage curves? */
export function steady(res: Result, attach: number, limit: number): number | null {
  if (res.x.gross.length < 3) return null;
  const missed = res.x.storms.map((_, i) => i).filter((i) => res.x.actual[1][i] <= attach);
  const five = [0, 1, 2].map((k) => missed.map((i) => ({ i, a: rowOf(res.x, i, attach, limit, k).attach })).filter((q) => q.a > 0).sort((a, b) => b.a - a.a).slice(0, 5).map((q) => q.i));
  return five[1].length < 5 ? null : five[1].filter((i) => five[0].includes(i) && five[2].includes(i)).length;
}

export function MissesScreen({ c, res, list }: { c: Case; res: Result; list: Breaker[] | null }) {
  const { minimal } = useStore();
  const [sel, setSel] = useState(0);
  useEffect(() => setSel(0), [list]);
  const p = useMemo(() => points(c), [c.locs, c.kind, c.damage]);
  const firm = useMemo(() => steady(res, c.attach, c.limit), [res]);
  const b = list?.[Math.min(sel, (list?.length ?? 1) - 1)];
  const k = b ? track(STORMS[b.storm]) : null;
  const each = useMemo(() => { if (!b || !k || c.kind !== 'book') return null; const w = new Float32Array(p.n), e = new Float64Array(p.n); grossAt(p, k, b.sib, c.lead, w); loss(p, w, 1, e); return e; }, [b, p]);
  if (!list) return <><header class="lede"><h1>Searching for the storm that breaks this layer</h1><p role="status">Trying versions of each storm, nearest first.</p></header><div class="map wait" /></>;
  if (!b || !k) return <section class="empty"><h1>{res.r.hits ? 'Every storm that could reach this layer already did' : 'Nothing in this period comes near the layer'}</h1><p>{res.r.hits ? `${plural(res.r.hits, 'storm')} since ${c.from} would have reached it as recorded. No other has a plausible version that does.` : `No storm since ${c.from} has a version within reach that costs more than ${money(c.attach)}. Lower the attachment, or start the record earlier.`}</p><button type="button" class="btn primary" onClick={() => go('book')}>Open the book</button></section>;
  const first = track(STORMS[list[0].storm]);
  return (
    <>
      <header class="lede">
        <h1>The closest call was <em>{title(first.s)}</em></h1>
        <p>{change(first, list[0].sib)[0].toUpperCase() + change(first, list[0].sib).slice(1)}, and the layer pays. {res.r.hits ? `${plural(res.r.hits, 'storm')} since ${c.from} reached it without any help and ${res.r.hits === 1 ? 'is' : 'are'} not listed here.` : `No storm since ${c.from} reached it as recorded.`}</p>
      </header>
      {minimal && <NextStep text="Pick a storm to see where it would have gone, then compare the whole record." action="Has this layer been lucky?" onGo={() => go('record')} />}
      <div class="split misses">
        <section aria-label="Nearest misses">
          <div class="sec-head"><h2>Nearest misses</h2><span class="ex-tools"><Info title="Nearest misses"><p>For each storm that missed, this is the smallest change that makes the layer pay. Changes in track, strength and size are weighed together, each against how far a {c.lead}-hour forecast is typically out.</p><p>The first in the list needed the least help. On the right is the share of all its siblings that reach the layer.</p></Info></span></div>
          <ol class="picker ranked">{list.slice(0, 8).map((x, j) => { const t = track(STORMS[x.storm]), r = res.r.rows.find((q) => q.storm === x.storm)!; return (
            <li><button type="button" aria-pressed={j === sel} onClick={() => setSel(j)}><b>{title(t.s)}</b><span>{pct(r.attach)} of siblings</span><small>{change(t, x.sib)}</small></button></li>); })}</ol>
          {firm !== null && <p class="ex-note">{firm === 5 ? 'The five storms with the largest share of siblings in the layer are the same whichever of the three damage curves is used.' : `Ranked by share of siblings, ${firm} of the top five stay there under both other damage curves. Treat the rest as close calls whose order depends on the curve.`}</p>}
        </section>
        <figure class="exhibit">
          <figcaption><span class="ex-n">Exhibit 1</span><span class="ex-tools"><Info title="The nearest version that pays"><p>The thin line is the storm as recorded. The heavy line is the smallest change that costs more than {money(c.attach)}. Shading shows its strongest winds.</p></Info></span><h3>{title(k.s)}: {change(k, b.sib)}</h3></figcaption>
          <StormMap c={c} k={k} q={b.sib} lead={c.lead} each={each} label={`Map of ${title(k.s)}, changed by ${change(k, b.sib)}: ${where(sibling(k, b.sib, c.lead))}.`} />
          <div class="actions after"><button type="button" class="btn" onClick={() => { pickStorm(k.s.id); go('storm'); }}>Open {title(k.s)}</button><span class="hint">Costs {money(b.gross)} before the layer.</span></div>
        </figure>
      </div>
    </>
  );
}
