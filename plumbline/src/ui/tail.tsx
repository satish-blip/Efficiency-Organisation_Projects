import { useState } from 'preact/hooks';
import type { Case } from '../core/model.ts';
import { MAX_BYTES, MAX_LOSSES, parseLosses } from '../core/io.ts';
import { expertName } from '../core/brief.ts';
import { layerName, money, num, pct } from '../core/format.ts';
import { changeCase, go, type Result } from './store.ts';
import { Advanced, Exhibit, Field, FileButton, Fold, NextStep, NumberField } from './kit.tsx';
import { RangeRows, SeverityCurve, ShareCurve, type RangeRow } from './charts.tsx';
import { ShareGuide, ViewsGuide, viewRows, viewsTable } from './brief.tsx';

export function TailScreen({ c, r }: { c: Case; r: Result }) {
  const a = r.analysis;
  const t = a.tail;
  const [tab, setTab] = useState<'curve' | 'share' | 'who'>('curve');
  const T = c.tail;
  const set = (k: 'threshold' | 'years' | 'attach' | 'limit', label: string, show: (v: number) => string) => (v: number) =>
    changeCase((x) => { x.tail[k] = v; }, { log: [`${label}: ${show(T[k])} → ${show(v)}`, ''], undo: `${label} is now ${show(v)}.` });
  const base = t?.blend.cost ?? 0;
  const variants: RangeRow[] = [
    ...a.byRule.map((v) => ({ key: v.key, label: v.label, lo: v.lo, mid: v.cost, hi: v.hi, value: money(v.cost), tone: v.key === a.pool.rule ? ('ink' as const) : ('mute' as const) })),
    ...a.without.filter((v) => Math.abs(v.cost / base - 1) > 0.005).map((v) => ({ key: v.key, label: `Without ${expertName(c, v.key)}`, lo: v.lo, mid: v.cost, hi: v.hi, value: money(v.cost), tone: 'judge' as const })),
  ];
  return (
    <>
      <header class="lede">
        <h1>{!t ? 'Tell it what you know' : t.n === 0 ? <>There is <em>no experience</em> here</> : !t.panel ? <>Experience alone says <em>{money(t.blend.cost)}</em></> : t.data ? <>Experience says {money(t.data.cost)}. With the panel, <em>{money(t.blend.cost)}</em></> : <>Only {t.n} loss{t.n === 1 ? '' : 'es'}, so this is <em>mostly judgement</em></>}</h1>
        <p>{t ? `${t.n} losses above ${money(T.threshold)} in ${num(T.years)} years. The largest was ${t.n ? money(Math.max(...t.excesses) + T.threshold) : 'none'}. The layer is ${layerName(T.attach, T.limit)}.${t.panel ? '' : ' There is no panel view yet.'}` : 'Enter the losses above a threshold, or collect the panel’s view of the 1-in-10 and 1-in-100 loss. Either one is enough to start.'}</p>
      </header>
      <div class="only-min"><NextStep text={t ? 'Check the layer and losses are right, then read the brief.' : 'Paste your losses below.'} action={t ? 'Read the brief' : undefined} onGo={() => go('brief')} /></div>
      <div class="split tail">
        <div>
          {t && <>
            <div class="seg" role="group" aria-label="View" hidden={!t.panel && variants.length < 2}>
              <button type="button" aria-pressed={tab === 'curve'} onClick={() => setTab('curve')}>Loss sizes</button>
              {t.panel && <button type="button" aria-pressed={tab === 'share'} onClick={() => setTab('share')}>Who sets the price</button>}
              {variants.length > 1 && <button type="button" aria-pressed={tab === 'who'} onClick={() => setTab('who')}>If you chose differently</button>}
            </div>
            {tab === 'curve' && <Exhibit n={1} title="How often losses pass each size" note={t.panel && t.data ? "Each line is an average over what is still uncertain. Combining the two views removes some of that uncertainty, so far out the solid line can sit below both." : undefined}
              guide={<><p>Read across to a loss size and up to how often it is exceeded. Both scales are logarithmic, so a straight line is a power-law tail.</p><p>Look at where the dots stop. Everything to the right of the last dot is extrapolation, and the gap between the two thinner lines is what the panel changes.</p></>}
              table={{ head: ['Loss size', 'Experience, a year', 'Panel, a year', 'Both, a year'], rows: t.exceed.filter((_, i) => i % 3 === 0).map((p) => [money(p.x), num(p.data), num(p.panel), num(p.blend)]) }}>
              <SeverityCurve t={t} threshold={T.threshold} years={T.years} attach={T.attach} limit={T.limit} />
            </Exhibit>}
            {tab === 'share' && t.panel && <Exhibit n={1} title="Where experience runs out" guide={<ShareGuide />} table={{ head: ['Attachment', 'From experience', 'From judgement'], rows: t.curve.filter((_, i) => i % 3 === 0).map((p) => [money(p.x), pct(p.share), pct(1 - p.share!)]) }}><ShareCurve curve={t.curve} attach={T.attach} limit={T.limit} height={380} /></Exhibit>}
            {tab === 'who' && <Exhibit n={1} title="The price under other choices" note={`People whose absence changes the figure by less than half a percent are left out.`}
              guide={<><p>The first rows change how views are weighted. The rest take one person off the panel. The dashed line is your current figure.</p><p>If one row sits far from the line, that choice is carrying the price. Be ready to defend it.</p></>}
              table={{ head: ['Choice', 'Expected annual loss', '90% range', 'Change'], rows: variants.map((v) => [v.label, v.value, `${money(v.lo)} to ${money(v.hi)}`, `${v.mid >= base ? '+' : '−'}${pct(Math.abs(v.mid / base - 1), 1)}`]) }}>
              <RangeRows rows={variants} fmt={money} mark={base} markLabel={`Current figure, ${money(base)}`} />
            </Exhibit>}
            <Advanced label="Compare the three views"><Exhibit n={2} title="Three views of the same layer" guide={<ViewsGuide />} table={viewsTable(c, r)}><RangeRows rows={viewRows(r)} fmt={money} /></Exhibit></Advanced>
          </>}
          {!t && <Losses c={c} />}
        </div>
        <aside>
          <h2>The layer</h2>
          <div class="inline">
            <NumberField label="Limit, $m" value={T.limit} onCommit={set('limit', 'Layer limit', money)} check={(v) => (v <= 0 ? 'The limit must be above zero.' : null)} />
            <NumberField label="Attaches at, $m" value={T.attach} onCommit={set('attach', 'Attachment', money)} check={(v) => (v < T.threshold ? `It cannot be below the ${money(T.threshold)} threshold.` : null)} />
          </div>
          <Advanced label="Experience and threshold">
            <h2>The experience</h2>
            <div class="inline">
              <NumberField label="Threshold, $m" value={T.threshold} onCommit={set('threshold', 'Threshold', money)} check={(v) => (v <= 0 ? 'It must be above zero.' : v > T.attach ? 'It cannot be above the attachment.' : null)} />
              <NumberField label="Years" value={T.years} onCommit={set('years', 'Years of experience', (v) => num(v))} check={(v) => (v < 0.1 ? 'Use at least 0.1.' : v > 1000 ? 'Use 1,000 or fewer.' : null)} />
            </div>
            {c.experts.length > 0 && <p class="hint">The panel answered for losses above a set amount. If you move the threshold, ask them again.</p>}
            {t && <Losses c={c} />}
            {t && <Fold label="Fitted curve"><dl class="defs"><dt>Large losses a year</dt><dd>{num(t.params.lambda)}</dd><dt>Scale σ</dt><dd>{money(t.params.sigma)}</dd><dt>Tail index ξ</dt><dd>{num(t.params.xi)}</dd></dl><p class="hint">Averages over the blended posterior. Above ξ = 0.5 the variance is infinite, and above 1 the mean is too.</p></Fold>}
          </Advanced>
        </aside>
      </div>
    </>
  );
}

function Losses({ c }: { c: Case }) {
  const [text, setText] = useState<string | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const shown = text ?? c.tail.losses.slice(0, 2000).map((x) => num(x, 6).replaceAll(',', '')).join(', ');
  const apply = (s: string) => {
    const r = parseLosses(s);
    setSkip(r.skipped); setErr('');
    if (!r.losses.length && s.trim()) return setErr('No loss amounts were found in that.');
    if (r.losses.join() !== c.tail.losses.join()) changeCase((x) => { x.tail.losses = r.losses; }, { log: [`Losses replaced: ${c.tail.losses.length} → ${r.losses.length} values`, ''], undo: `${r.losses.length} losses loaded.` });
    setText(null);
  };
  const big = c.tail.losses.length > 2000;
  return (
    <div>
      <Field label={`Losses, $m${c.tail.losses.length ? ` (${c.tail.losses.length.toLocaleString('en-GB')})` : ''}`} error={err} hint={big ? `Showing the first 2,000. Load a file to replace them all.` : 'Paste a column or a list. 7.5, $7.5m and 7,500,000 all work.'}>
        {(a) => <textarea {...a} rows={5} class="mono" readOnly={big} value={shown} onInput={(e) => setText(e.currentTarget.value)} onBlur={() => text !== null && apply(text)}
          onPaste={(e) => { const t = e.clipboardData?.getData('text') ?? ''; if (t.length > 20000 && !big) { e.preventDefault(); apply(t); } /* browsers take many seconds to insert thousands of lines */ }} />}
      </Field>
      {skip.length > 0 && <p class="hint">Skipped {skip.length} entr{skip.length === 1 ? 'y' : 'ies'} that are not amounts: {skip.slice(0, 5).join(', ')}{skip.length > 5 ? '…' : ''}</p>}
      <FileButton className="link" label="Load from a file" accept=".csv,.txt" onFile={async ([f]) => { if (!/\.(csv|txt)$/i.test(f.name)) setErr('Use a .csv or .txt file.'); else if (f.size > MAX_BYTES) setErr(`The file is larger than 5 MB. The most it can use is ${MAX_LOSSES.toLocaleString('en-GB')} losses.`); else apply(await f.text()); }} />
    </div>
  );
}
