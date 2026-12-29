import calib from '../data/calib.json' with { type: 'json' };
import { money, num, pct, plural } from '../core/format.ts';
import { LEADS, NHC, sigmaSize, sigmaTrack, sigmaWind } from '../core/lead.ts';
import type { Case } from '../core/model.ts';
import type { Check } from '../core/checks.ts';
import { MISS, TEST, VERDICT } from '../core/words.ts';
import { Chart, XAxis, YAxis } from './charts.tsx';
import { Advanced, DataTable, Exhibit, Fold, NextStep, Status } from './kit.tsx';
import { go, type Result, useChecks, useStore } from './store.ts';

const val = (k: Check, x: number) => (k.unit === '%' ? pct(x, 1) : k.unit === 'm' ? money(x, 4) : num(x, 4));
function Fit() {
  const rows = calib.rows, lo = 1, hi = 400, bn = (v: number) => `$${v}bn`;
  const named = new Set(['Andrew', 'Carla', 'Katrina', 'Fort Lauderdale', 'Wilma']);
  return (
    <Exhibit n={1} title="Modelled against published loss, for 28 storms"
      guide={<><p>Each dot is a storm. On the diagonal, the model agrees with the published economic loss. The inner lines mark a factor of three either way.</p><p>Every modelled figure was made with that storm left out of the fit. Hollow dots are storms where most damage came from water, which this model does not cover and was not fitted to.</p></>}
      table={{ head: ['Storm', 'Published, $bn', 'Modelled, $bn', 'Mostly water'], rows: rows.map((q) => [`${q.n}, ${q.y}`, num(q.published), num(q.held), q.water ? 'Yes' : '']) }}
      note={`On the wind-driven storms the model is typically out by a factor of ${num(MISS, 2)}. Order is right more often than size: the rank correlation is ${num(calib.rho, 2)}. The worst misses are Carla in 1961, far too low, and Fort Lauderdale in 1947, far too high.`}>
      <Chart h={380} x={[lo, hi]} y={[lo, hi]} l={58} t={26} b={48} logx logy label="Scatter of modelled against published losses on logarithmic axes.">
        {(p) => <><YAxis p={p} at={[1, 10, 100]} fmt={bn} /><XAxis p={p} at={[1, 10, 100]} fmt={bn} title="Published loss" />
          <path class="band" d={`M${p.x(lo)} ${p.y(lo)}L${p.x(lo)} ${p.y(3)}L${p.x(hi / 3)} ${p.y(hi)}L${p.x(hi)} ${p.y(hi)}L${p.x(hi)} ${p.y(hi / 3)}L${p.x(3)} ${p.y(lo)}Z`} />
          <line class="ref" x1={p.x(lo)} y1={p.y(lo)} x2={p.x(hi)} y2={p.y(hi)} />
          <text class="axis" x={p.l} y={14}>Modelled loss</text>
          {rows.map((q) => <circle class={q.water ? 'obs' : 'dot judge'} cx={p.x(q.published)} cy={p.y(q.held)} r="5" />)}
          {rows.filter((q) => named.has(q.n)).map((q) => { const left = p.x(q.published) > p.w - 110 || q.n === 'Wilma' || q.n === 'Fort Lauderdale'; return <text class="tick" x={p.x(q.published) + (left ? -10 : 10)} y={p.y(q.held) + 4} text-anchor={left ? 'end' : 'start'}>{q.n}</text>; })}
        </>}
      </Chart>
    </Exhibit>
  );
}

export function MethodScreen({ c, res, busy }: { c: Case; res: Result; busy: boolean }) {
  const { minimal } = useStore(), checks = useChecks(c, res, busy);
  const bad = checks?.filter((k) => k.status !== 'PASS').length ?? 0;
  return (
    <>
      <header class="lede"><h1>{!checks ? 'Working every result a second way' : bad ? <>{plural(bad, 'check needs', 'checks need')} a look</> : <>Every check <em>agrees</em></>}</h1>
        <p>Each result on the other pages is worked out by a second, independent route. The larger figure is the one the pages use. The smaller one beneath it is the second opinion.</p></header>
      {minimal && <NextStep text="If the checks agree, take the exhibit for the file." action="Open the exhibit" onGo={() => go('exhibit')} />}
      {checks ? <ul class="checks">{checks.map((k) => <li><Status s={k.status} /><div><b>{k.name}</b><p>{k.how}. Rule: {k.tol}.</p></div><div class="n">{val(k, k.a)}<small>{val(k, k.b)}</small></div></li>)}</ul> : <p class="working" role="status">Running {c.kind === 'coast' ? 'a few hundred' : 'thousands of'} random siblings…</p>}
      <div class="split even method">
        <section>
          <h2>Does rewinding mean anything?</h2>
          <p>{VERDICT}</p>
          <DataTable caption="Split test by rewind" head={['Rewind', 'Beat raw history', 'Error saved', 'Total against the record']} rows={[...LEADS.map((l, i) => [`${l} hours`, pct(TEST.rows[i].wins, TEST.rows[i].wins < 1 ? 1 : 0), pct(TEST.rows[i].gain), pct(TEST.bias[String(l) as '48'])]), ['Same everywhere', pct(TEST.flat.wins, 1), `${Math.round(TEST.flat.gain * 100)}%`.replace('-', '−'), '–']]} />
          <p class="ex-note">The coast is cut into {TEST.gates} stretches. Half the seasons since 1900 are used to predict how often each stretch sees hurricane wind in the other half, {TEST.splits} times over. The pass mark of 90%, set before the first run, applies to 48 hours. The last column compares each rewind’s total with the record’s, so 100% means it neither adds nor loses storms overall. The last row spreads all storms evenly along the coast: it does worse than raw history, so the gain is not just from smoothing.</p>
        </section>
        <Fit />
      </div>
      <Advanced label="How it works, sources and limits">
        <div class="split even method">
          <section>
            <h2>How it works</h2>
            <Fold label="Siblings" open><p>Each storm is rewound {c.lead} hours from its strongest US landfall, or from its closest approach if it stayed at sea. Three things may then change: the track moves left or right, the storm strengthens or weakens, and it grows or shrinks. Each change starts at zero and grows steadily until the storm arrives.</p>
              <DataTable caption="Spread of siblings" head={['Rewind', 'Track, n mi', 'Strength, kt', 'Size']} rows={LEADS.map((l) => [`${l} hours`, num(sigmaTrack(l), 3), num(sigmaWind(l), 3), `×/÷ ${num(Math.exp(sigmaSize(l, 2010)), 3)}`])} />
              <p>The spreads turn the National Hurricane Center’s mean errors for 2019 to 2023 ({NHC[c.lead].track} n mi and {NHC[c.lead].wind} kt at {c.lead} hours) into one-direction standard deviations. Siblings centre on the storm that happened. The forecast error sets how far they spread; it does not claim the forecaster’s centre was right.</p></Fold>
            <Fold label="Wind"><p>Wind falls away from the eye along the Willoughby, Darling and Rahn (2006) profile, with recorded wind radii where they exist. A correction for the 50 and 64 kt radii was fitted on even seasons since 2004 and checked on odd ones, where modelled radii came out within about 10% at the median.</p><p>Over land, storms weaken as in Kaplan and DeMaria (1995). A sibling that comes ashore early starts to weaken early. Over water, strength is capped by the strongest storms seen at that latitude.</p></Fold>
            <Fold label="Damage"><p>Emanuel’s (2011) curve. Damage starts at 50 kt and half the value is lost at 145 kt. Two others, at 170 and 120 kt, give the range shown on the tower.</p><p class="formula">x = (V − 50) ÷ (145 − 50)<br />damage = x³ ÷ (1 + x³)</p><p>Loss at each location is damage less the wind deductible, both as shares of value. Published losses cannot tell the three curves apart, which is why all three are shown.</p></Fold>
            <Fold label="The two burns"><p>The burn as it happened is the layer loss of each recorded storm, summed and divided by {plural(res.r.years, 'season')}. The rewound burn puts the weighted average over {res.x.m} siblings in its place. The 80% range redraws whole seasons 1,000 times.</p></Fold>
            <Fold label="The nearest version that pays"><p>Changes in track, strength and size are each divided by their spread, then combined as a straight-line distance. The search works outward from the recorded storm until the loss passes the attachment, then walks back along the edge to the nearest point.</p></Fold>
          </section>
          <section>
            <h2>Limits</h2>
            <ul class="rows plain">
              <li><p><b>Wind only.</b> No surge, flood or rain. Katrina, Ike and Galveston are understated.</p></li>
              <li><p><b>One damage curve for all buildings.</b> No construction, age or height, and no demand surge.</p></li>
              <li><p><b>Not a catastrophe model.</b> The rewound burn borrows only from storms that happened. It has no storms where none ever formed.</p></li>
              <li><p><b>The climate is taken as it was.</b> Seasons are weighted equally and no trend is applied.</p></li>
              <li><p><b>One loss per storm.</b> No reinstatements, aggregates or hours clause.</p></li>
              <li><p><b>Example schedules are invented.</b> The storms are real.</p></li>
            </ul>
            <h2>Sources</h2>
            <ul class="rows plain sources">
              <li><p>Storm tracks and wind radii: NOAA National Hurricane Center, HURDAT2, seasons to 2025.</p></li>
              <li><p>Forecast errors: NHC Forecast Verification Report for 2024, mean official errors 2019 to 2023.</p></li>
              <li><p>Published losses: Weinkle and others (2018), Nature Sustainability 1, 808 to 813, in 2018 dollars.</p></li>
              <li><p>Property index: US census tract population, with 2010 housing units and median values by county.</p></li>
              <li><p>Wind profile: Willoughby, Darling and Rahn (2006). Inland weakening: Kaplan and DeMaria (1995). Damage: Emanuel (2011).</p></li>
              <li><p>Coastline and borders: Natural Earth and the US Census Bureau.</p></li>
            </ul>
          </section>
        </div>
      </Advanced>
      <section class="method"><h2>Decisions on this case</h2>
        {c.log.length ? <ul class="log">{[...c.log].reverse().map((l) => <li><time>{l.at}</time><div>{l.what} changed from {l.from} to {l.to}.{l.why && <><br /><small>{l.why}</small></>}</div></li>)}</ul> : <p class="hint">None yet. Changes to the layer, the period, the rewind, the schedule or the damage factor are listed here and in the audit trail.</p>}
      </section>
    </>
  );
}
