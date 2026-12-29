import { useMemo, useState } from 'preact/hooks';
import { layerName, money, oneIn, pct, plural } from '../core/format.ts';
import { LEADS } from '../core/lead.ts';
import type { Case } from '../core/model.ts';
import { career, type Record as Rec } from '../core/record.ts';
import { LAST_YEAR } from '../core/storms.ts';
import { TEST, VERDICT } from '../core/words.ts';
import { Chart, ticks, XAxis, YAxis } from './charts.tsx';
import { Advanced, Exhibit, NextStep } from './kit.tsx';
import { go, type Result, useLeads, useStore } from './store.ts';

function Cumulative({ r, c }: { r: Rec; c: Case }) {
  const d = useMemo(() => { let a = 0, b = 0; return r.byYear.map((y) => ({ y: y.y, a: (a += y.paid), b: (b += y.rewound) })); }, [r]);
  const end = d[d.length - 1], top = Math.max(end.a, end.b, c.limit * 0.02) * 1.12, ys = ticks(0, top, 4);
  const path = (k: 'a' | 'b') => (p: { x: (v: number) => number; y: (v: number) => number }) => d.map((q, i) => `${i ? (k === 'a' ? `H${p.x(q.y).toFixed(1)}V` : 'L' + p.x(q.y).toFixed(1) + ' ') : `M${p.x(q.y).toFixed(1)} `}${p.y(q[k]).toFixed(1)}`).join('');
  return (
    <Exhibit n={1} title="What the layer has paid, added up season by season"
      guide={<><p>The dark steps are the storms as recorded. The coloured line gives every storm its siblings and adds up the average.</p><p>Where steps stay flat while the line climbs, the layer was being missed, not being safe.</p></>}
      table={{ head: ['Season', 'As it happened, that season', 'Rewound, that season', 'As it happened, so far', 'Rewound, so far'], rows: d.map((q, i): (string | number)[] => [q.y, money(r.byYear[i].paid), money(r.byYear[i].rewound), money(q.a), money(q.b)]).filter((_, i) => r.byYear[i].rewound > c.limit / 5000 || r.byYear[i].paid > 0 || i === d.length - 1) }}>
      <ul class="legend"><li><i class="key ink" />As it happened</li><li><i class="key judge" style={{ borderTopStyle: 'solid' }} />Rewound</li></ul>
      <Chart h={330} x={[c.from, LAST_YEAR]} y={[0, top]} l={64} label={`Cumulative layer loss: ${money(end.a)} as it happened, ${money(end.b)} rewound.`}
        hover={(v, p) => { const q = d[Math.round(v) - c.from]; if (!q) return null; return { at: p.x(q.y), tip: <><b>By {q.y}</b><br /><span>As it happened</span> {money(q.a)}<br /><span>Rewound</span> {money(q.b)}</> }; }}>
        {(p) => <><YAxis p={p} at={ys} fmt={(v) => (v ? money(v) : '$0')} /><path class="line judge" d={path('b')(p)} /><path class="line ink" d={path('a')(p)} /><XAxis p={p} at={ticks(c.from, LAST_YEAR, p.w < 520 ? 3 : 7)} fmt={String} /></>}
      </Chart>
    </Exhibit>
  );
}

function Careers({ r }: { r: Rec }) {
  const [n, setN] = useState(12), q = career(r, n), N = Array.from({ length: 41 }, (_, i) => career(r, i));
  return (
    <Exhibit n={2} title="How long a career can go without seeing a loss"
      guide={<><p>Read up from a number of years to the chance that nobody working that long has ever seen this layer pay. The shaded band is an 80% range from redrawing whole seasons.</p><p>If the chance is high, “it has never happened” tells you about the length of the career, not the risk.</p></>}
      table={{ head: ['Years', 'Chance of no loss', '80% range'], rows: [5, 10, 15, 20, 25, 30, 35, 40].map((y) => { const k = career(r, y); return [y, pct(k.rewound), `${pct(k.lo)} to ${pct(k.hi)}`]; }) }}
      note={<>A <b>{n}-year</b> career has a <b>{pct(q.rewound)}</b> chance of never seeing this layer pay.</>}>
      <Chart h={230} x={[0, 40]} y={[0, 1]} l={48} label={`Chance of never seeing a loss, by career length. At ${n} years it is ${pct(q.rewound)}.`} hover={(v, p) => { const k = career(r, Math.round(v)); return { at: p.x(k.n), tip: <><b>{plural(k.n, 'year')}</b><br />{pct(k.rewound)} <span>({pct(k.lo)} to {pct(k.hi)})</span></> }; }}>
        {(p) => <><YAxis p={p} at={[0, 0.5, 1]} fmt={(v) => pct(v)} /><path class="wash judge" d={`${N.map((k, i) => `${i ? 'L' : 'M'}${p.x(k.n)} ${p.y(k.hi)}`).join('')}${[...N].reverse().map((k) => `L${p.x(k.n)} ${p.y(k.lo)}`).join('')}Z`} /><path class="line judge" d={N.map((k, i) => `${i ? 'L' : 'M'}${p.x(k.n)} ${p.y(k.rewound)}`).join('')} /><circle class="dot judge" cx={p.x(n)} cy={p.y(q.rewound)} r="6" /><XAxis p={p} at={[0, 10, 20, 30, 40]} fmt={(v) => (v === 40 ? '40 years' : String(v))} /></>}
      </Chart>
      <label class="slide"><span>Career <b>{plural(n, 'year')}</b></span><input type="range" min="1" max="40" value={n} onInput={(e) => setN(Number(e.currentTarget.value))} /></label>
    </Exhibit>
  );
}

function Leads({ c, r }: { c: Case; r: Rec }) {
  const rs = useLeads(c, LEADS), top = Math.max(c.limit * 0.001, r.paid, ...rs.map((x) => x?.hi ?? 0)) * 1.1;
  return (
    <Exhibit n={3} title="The answer for four different rewinds" note={rs.every(Boolean) ? undefined : 'Working through the other rewinds…'}
      guide={<><p>A longer rewind lets the storm wander further. Each line is an 80% range from redrawing whole seasons, with the average as a dot. The dashed rule is the burn as it happened.</p><p>If the dots agree, the result does not hang on the choice. The last column is how much better each rewind predicted seasons it had not seen.</p></>}
      table={{ head: ['Rewind', 'Rewound burn a year', '80% range', 'Error saved on unseen seasons'], rows: LEADS.map((l, i) => { const x = rs[i]; return [`${l} hours`, x ? money(x.rewound) : '–', x ? `${money(x.lo)} to ${money(x.hi)}` : '–', pct(TEST.rows[i].gain)]; }) }}>
      <div class="leads" role="list">
        <div class="lead-row head" aria-hidden="true"><span>Rewind</span><span /><span>A year</span><span>Error saved</span></div>
        {LEADS.map((l, i) => { const x = rs[i]; return <div class={`lead-row${l === c.lead ? ' on' : ''}`} role="listitem"><span>{l} hours</span>
          <Chart h={34} x={[0, top]} y={[0, 1]} l={4} r={8} t={0} b={0} label={x ? `${money(x.rewound)}, from ${money(x.lo)} to ${money(x.hi)}` : 'Working'}>{(p) => <><line class="ref" x1={p.x(r.paid)} x2={p.x(r.paid)} y1="0" y2="34" />{x && <><line class="bar judge" x1={p.x(x.lo)} x2={p.x(x.hi)} y1="17" y2="17" /><circle class="dot judge" cx={p.x(x.rewound)} cy="17" r="6" /></>}</>}</Chart>
          <span class="n">{x ? money(x.rewound) : '…'}</span><span class="n">{pct(TEST.rows[i].gain)}</span></div>; })}
      </div>
    </Exhibit>
  );
}

export function RecordScreen({ c, res }: { c: Case; res: Result }) {
  const { r } = res, { minimal } = useStore(), ratio = r.paid > 0 ? r.rewound / r.paid : Infinity, q = career(r, 12);
  const none = r.paid === 0;
  return (
    <>
      <header class="lede">
        <h1>{none ? <>This layer has paid nothing in {r.years} years. Rewound, it pays <em>{money(r.rewound)}</em> a year</> : ratio > 1.15 ? <>The record {r.paid < r.lo ? 'has been' : 'is on the'} <em>kind</em>{r.paid < r.lo ? '' : ' side'}: {money(r.paid)} a year paid, {money(r.rewound)} rewound</> : ratio < 0.87 ? <>The record {r.paid > r.hi ? 'has been' : 'is on the'} <em>harsh</em>{r.paid > r.hi ? '' : ' side'}: {money(r.paid)} a year paid, {money(r.rewound)} rewound</> : <>The record is about <em>what you would expect</em>: {money(r.paid)} a year</>}</h1>
        <p>{layerName(c.attach, c.limit)}, on today’s schedule, over {plural(r.rows.length, 'storm')} since {c.from}. The rewound burn gives each storm the siblings it could have been {c.lead} hours out, and averages what they cost.</p>
        <dl class="metrics">
          <Metric2 label="Burn as it happened" value={money(r.paid)} note="a year" />
          <Metric2 label="Rewound burn" value={money(r.rewound)} note={`80% range ${money(r.lo)} to ${money(r.hi)}`} />
          <Metric2 label="Chance of a loss in a year" value={pct(r.hit, 1)} note={r.hit > 0 ? oneIn(r.hit) : 'none found'} />
          <Metric2 label="A 12-year career sees none" value={pct(q.rewound)} note={`80% range ${pct(q.lo)} to ${pct(q.hi)}`} />
        </dl>
      </header>
      {minimal && <NextStep text="Take the one-page version for the file." action="Open the exhibit" onGo={() => go('exhibit')} />}
      <div class="split">
        <Cumulative r={r} c={c} />
        <aside><div class="verdict"><h2>Does rewinding mean anything?</h2><p>{VERDICT} The rule for passing was fixed before the test was run.</p><button type="button" class="link" onClick={() => go('method')}>See the test</button></div>
          <p class="hint after">The range covers the luck of which seasons fell in the record. It does not cover error in the wind and damage models, which is larger. Read the two burns against each other: both share the same models.</p></aside>
      </div>
      <Advanced label="Careers and other rewinds"><div class="split even under"><Careers r={r} /><Leads c={c} r={r} /></div></Advanced>
    </>
  );
}
const Metric2 = ({ label, value, note }: { label: string; value: string; note: string }) => <div class="metric"><dt>{label}</dt><dd><b>{value}</b><span>{note}</span></dd></div>;
