/** Method: one innings followed through every sum, from the scorecards to the verdict. */
import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { workedExample, type Window } from '../core/example.ts';
import { dateOf } from '../core/data.ts';
import { D, find, hrefTo, once } from './store.ts';
import { int, num } from './words.ts';

const Step = ({ n, t, children }: { n: number; t: string; children: ComponentChildren }) => <li class="ex"><b class="ex-n">{n}</b><div><h3>{t}</h3>{children}</div></li>;
const Frac = ({ top, foot }: { top: string; foot: string }) => <span class="frac"><span>{top}</span><span class="over"><span class="sr">divided by</span></span><span>{foot}</span></span>;
function Weights({ w, now }: { w: Window; now: number }) {
  return (
    <table class="win"><thead><tr><th scope="col">Year</th><th scope="col">Weight</th><th scope="col">Runs</th><th scope="col">Dismissals</th><th scope="col">That year alone</th></tr></thead>
      <tbody>{w.rows.map((r) => <tr class={r.year === now ? 'sel' : ''}><th scope="row">{r.year}</th><td><span class="wt" aria-hidden="true">{Array.from({ length: 4 }, (_, i) => <i class={i < r.w ? 'y' : ''} />)}</span>{r.w}</td><td>{int(r.runs - r.own)}</td><td>{int(r.outs - r.ownOuts)}</td><td>{num((r.runs - r.own) / (r.outs - r.ownOuts))}</td></tr>)}</tbody></table>
  );
}
export function WorkedExample() {
  const e = useMemo(() => once('example', () => workedExample(D, { bat: find('Sachin Tendulkar').id, rival: find('Virat Kohli').id, bowl: find('Glenn McGrath').id })), []);
  const [all, setAll] = useState(false), { c, inns: z, window: w, level: l, factor: f, v, bowlYear: q } = e, Y = c.years.find((y) => y.year === e.year)!, lv = e.cfg.level;
  const day = dateOf(D.mDay[z.m]).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), pct = Math.round(Math.max(v.p, 1 - v.p) * 1000) / 10;
  const own = q.runs / q.wkts, parA = (q.parE * q.parS) / 6, parAL = (q.parEL * q.parSL) / 6, rows = all ? c.years : c.years.slice(0, 6);
  return (
    <ol class="example">
      <Step n={1} t="Take one innings">
        <p>On {day}, Sachin Tendulkar made <b>{z.runs}{z.out ? '' : ' not out'}</b> off {z.balls} balls against {D.teams[z.opp]}. What is that worth in {lv}?</p>
      </Step>
      <Step n={2} t={`Find par for ${e.year}`}>
        <p>Add up what the top seven batters made when two of the eight strongest teams met. The year itself counts four times, its neighbours three, two and one. Tendulkar’s own figures are already taken out, so he is not measured against himself.</p>
        <Weights w={w} now={e.year} />
        <p class="sum"><span>par({e.year}) =</span> <Frac top={`${int(w.runs)} runs`} foot={`${int(w.outs)} dismissals`} /> <span>=</span> <b>{num(w.par, 2)}</b></p>
        <p class="aside">{int(w.runs)} is each year’s runs times its weight, added up: {w.rows.map((r) => `${r.w} × ${int(r.runs - r.own)}`).slice(0, 2).join(' + ')} and so on. Dismissals work the same way.</p>
      </Step>
      <Step n={3} t={`Find par for ${lv}`}>
        <p>The same sum, centred on {lv}. Later years have not been played, so only four count. This time nobody is left out: it is the one par that every player is brought to.</p>
        <Weights w={l} now={lv} />
        <p class="sum"><span>par({lv}) =</span> <Frac top={int(l.runs)} foot={int(l.outs)} /> <span>=</span> <b>{num(l.par, 2)}</b></p>
      </Step>
      <Step n={4} t="Divide one by the other">
        <p class="sum"><span>factor =</span> <Frac top={num(l.par, 2)} foot={num(w.par, 2)} /> <span>=</span> <b>{num(f, 3)}</b></p>
        <p>A run in {lv} is {num((f - 1) * 100, 0)}% easier to come by than it was in {e.year}, so every {e.year} run counts as {num(f, 3)}.</p>
      </Step>
      <Step n={5} t="Move the innings, then the year">
        <p class="sum"><span>{z.runs} × {num(f, 3)} =</span> <b>{num(z.lRuns, 0)}</b></p>
        <p>He made {int(Y.runs)} runs in {e.year} and was out {Y.outs} times, an average of {num(Y.runs / Y.outs)}. The runs move. The dismissals do not.</p>
        <p class="sum"><Frac top={`${int(Y.runs)} × ${num(f, 3)}`} foot={String(Y.outs)} /> <span>=</span> <b>{num(Y.lRuns / Y.outs)}</b></p>
      </Step>
      <Step n={6} t="Do it for every year and add up">
        <table class="yrs"><thead><tr><th scope="col">Year</th><th scope="col">Runs</th><th scope="col">Factor</th><th scope="col">On level</th><th scope="col">Out</th></tr></thead>
          <tbody>{rows.map((y) => <tr class={y.year === e.year ? 'sel' : ''}><th scope="row">{y.year}</th><td>{int(y.runs)}</td><td>{num(y.parL / y.par, 3)}</td><td>{int(y.lRuns)}</td><td>{y.outs}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">All {c.years.length} years</th><td>{int(c.raw.runs)}</td><td /><td>{int(c.lev.runs)}</td><td>{c.raw.outs}</td></tr></tfoot></table>
        <p><button type="button" class="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show the first 6 years' : `Show all ${c.years.length} years`}</button></p>
        <p class="sum"><span>as played</span> <Frac top={int(c.raw.runs)} foot={String(c.raw.outs)} /> <span>=</span> <b>{num(c.raw.avg)}</b></p>
        <p class="sum"><span>on level</span> <Frac top={int(c.lev.runs)} foot={String(c.lev.outs)} /> <span>=</span> <b>{num(c.lev.avg)}</b></p>
        <p>Strike rate is the same sum with balls in place of dismissals. It takes him from {num(c.raw.sr)} to {num(c.lev.sr)}.</p>
      </Step>
      <Step n={7} t="Ask how sure we are">
        <p>Kohli goes through the same steps and lands on {num(e.rival.lev.avg)}. Is {num(c.lev.avg)} v {num(e.rival.lev.avg)} a real gap, or luck? Shuffle each man’s series with replacement, recompute both averages, add the error in par, and repeat 1,000 times.</p>
        <p class="sum"><span>Kohli is ahead in</span> <b>{num(pct)}%</b> <span>of redraws</span></p>
        <p>Under 84% would be a tie, and 97.5% or more would be “clearly”. This lands between them, so the site says it <b>leans to Kohli</b>. Tendulkar’s bar runs from {num(v.a.lo)} to {num(v.a.hi)}, and Kohli’s from {num(v.b.lo)} to {num(v.b.hi)}.</p>
      </Step>
      <Step n={8} t="The same idea with the ball">
        <p>A bowling average is two things multiplied: runs an over, and balls a wicket. Each has its own par, so each gets its own factor. In {q.year}, Glenn McGrath took {q.wkts} Test wickets for {int(q.runs)}, an average of {num(own, 2)}.</p>
        <table class="yrs"><thead><tr><th scope="col">Test par</th><th scope="col">{q.year}</th><th scope="col">{lv}</th><th scope="col">Factor</th></tr></thead><tbody>
          <tr><th scope="row">Economy</th><td>{num(q.parE, 2)}</td><td>{num(q.parEL, 2)}</td><td>{num(q.parEL / q.parE, 3)}</td></tr>
          <tr><th scope="row">Balls a wicket</th><td>{num(q.parS, 1)}</td><td>{num(q.parSL, 1)}</td><td>{num(q.parSL / q.parS, 3)}</td></tr>
          <tr><th scope="row">Average</th><td>{num(parA, 2)}</td><td>{num(parAL, 2)}</td><td>{num(parAL / parA, 3)}</td></tr></tbody></table>
        <p class="sum"><span>{num(own, 2)} × {num(q.parEL / q.parE, 3)} × {num(q.parSL / q.parS, 3)} =</span> <b>{num(q.lRuns / q.lWkts, 1)}</b></p>
        <p>Runs cost more now and wickets come sooner, and the wickets win. His average comes down a little. Overs a match are moved to {lv} as well. That changes how many wickets he would take, not his average.</p>
      </Step>
      <li class="ex end"><p>These numbers are worked out by the same engine as the rest of the site, from the scorecards in this page. <a class="link" href={hrefTo({ view: 'compare', kind: 'bat', cfg: e.cfg, a: c.pid, b: e.rival.pid, metric: 'avg', deep: 'working' })}>Open this comparison and its Excel file</a></p></li>
    </ol>
  );
}
