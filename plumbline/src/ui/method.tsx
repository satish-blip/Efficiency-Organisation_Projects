import type { Case } from '../core/model.ts';
import { auditMarkdown, expertName, redact } from '../core/brief.ts';
import { relativeInformation } from '../core/cooke.ts';
import type { Check } from '../core/checks.ts';
import { list, money, num, pct } from '../core/format.ts';
import { download, type Result } from './store.ts';
import { Advanced, Fold, Status } from './kit.tsx';

const Checks = ({ ks }: { ks: Check[] }) => (
  <ul class="checks">{ks.map((k) => (
    <li><Status s={k.status} /><div><b>{k.name}</b><p>{k.how}</p>{k.note && <p class="note">{k.note}</p>}</div><span class="n">{k.a}<small>{k.group === 'Arithmetic' ? 'against' : 'want'} {k.b}</small></span></li>
  ))}</ul>
);

export function MethodScreen({ c, r }: { c: Case; r: Result }) {
  const ks = r.checks;
  const arith = ks.filter((k) => k.group === 'Arithmetic'), judge = ks.filter((k) => k.group === 'Judgement');
  const bad = arith.filter((k) => k.status !== 'PASS'), care = judge.filter((k) => k.status !== 'PASS');
  const s = [...r.analysis.pool.scores].filter((x) => x.n).sort((a, b) => b.calibration - a.calibration)[0];
  const t = r.analysis.tail;
  const q = (id: string) => { const x = c.questions.find((y) => y.role === id); return x && r.analysis.pool.pooled[x.id]?.triple[1]; };
  const d1 = (q('q90') ?? 0) - c.tail.threshold, d2 = (q('q99') ?? 0) - c.tail.threshold;
  const xi = d1 > 0 && d2 > d1 ? Math.log10(d2 / d1 - 1) : null;
  return (
    <>
      <header class="lede">
        <h1>{!arith.length ? 'Nothing to check yet' : bad.length ? <>{bad.length} calculation{bad.length > 1 ? 's' : ''} <em>disagree</em></> : <>Two methods, <em>one answer</em></>}</h1>
        <p>{arith.length ? `${arith.length - bad.length} of ${arith.length} calculations agree when done a second way. ` : ''}{care.length ? `${care.length} question${care.length > 1 ? 's' : ''} about the judgement itself need${care.length > 1 ? '' : 's'} your attention.` : judge.length ? 'No warnings about the judgement itself.' : ''}</p>
        <button type="button" class="btn primary" onClick={() => download('AUDIT_TRAIL.md', auditMarkdown(c, r.analysis, ks), 'text/markdown')}>Download the audit trail</button>
      </header>
      <div class="split even">
        <section><h2>Is the arithmetic right?</h2><Checks ks={arith} /></section>
        <section><h2>Is the judgement sound?</h2><Checks ks={judge} /></section>
      </div>
      <Advanced label="How it works, and what changed"><div class="split method">
        <section>
          <h2>How it works</h2>
          <Fold label="1. Scoring a person" open>
            <p>Each answer is three numbers: 5%, 50% and 95%. They cut the scale into four bins. Over many questions with known answers, an honest forecaster’s truths land in those bins 5%, 45%, 45% and 5% of the time.</p>
            <p class="formula">C = P( χ²₃ &gt; 2N · Σ sᵢ ln(sᵢ / pᵢ) )</p>
            {s && <p>Worked example: {expertName(c, s.id)} has {s.n} answers in bins of {list(s.counts.map(String))}. The sum is {num(relativeInformation(s.counts), 4)}, so the test value is {num(2 * s.n * relativeInformation(s.counts), 4)} and calibration is {num(s.calibration, 3)}.</p>}
            <p>Information measures how much narrower the ranges are than a flat spread over everything the panel considered possible. Weight is calibration times information, and falls to zero below a cut-off chosen so that the pooled view itself scores best.</p>
          </Fold>
          <Fold label="2. From two loss sizes to a curve">
            <p>Nobody can sensibly estimate a tail index. People can say what the 1-in-10 and 1-in-100 loss look like. Take those two sizes less the threshold, d₁ and d₂. For a generalised Pareto curve they fix everything:</p>
            <p class="formula">ξ = log₁₀( d₂ / d₁ − 1 )   and   σ = ξ d₁ / ( 10^ξ − 1 )</p>
            {xi !== null && <p>Worked example: the pooled middle answers give d₁ = {money(d1)} and d₂ = {money(d2)}, so ξ = {num(xi, 3)} and σ = {money(xi === 0 ? d1 / Math.LN10 : (xi * d1) / (10 ** xi - 1))}.</p>}
          </Fold>
          <Fold label="3. Putting experience and panel together">
            <p>The pooled answers become the starting belief. The losses then update it. Loss counts are Poisson and loss sizes follow the generalised Pareto curve, with ξ between 0 and 1.5. The app adds up the result over a fine grid and repeats it with a random simulation as a check. Above 600 losses, the 200 largest stay exact and the rest are grouped into narrow bins to keep it quick.</p>
            {t?.data && t.panel && <p>Worked example: the uncertainty in the log cost is {num(t.data.varLog, 3)} on experience alone and {num(t.blend.varLog, 3)} once the panel is added. Experience therefore supplies {num(t.blend.varLog, 3)} ÷ {num(t.data.varLog, 3)} = {pct(t.dataShare)} of the precision, and judgement supplies the rest.</p>}
          </Fold>
          <Fold label="4. What it leaves out">
            <p>Loss development, trend, exposure change, aggregate limits, reinstatements, expenses, reinsurance cost and profit. Losses go in already developed and on-levelled. The panel’s answers to the two size questions are treated as independent, apart from their order. If your panel thinks of them as moving together, the blended range is a little too narrow.</p>
          </Fold>
          <Fold label="5. Where the ideas come from">
            <p>Scoring and pooling: R. M. Cooke, <i>Experts in Uncertainty</i>, Oxford, 1991. The scoring engine is tested against Anduryl, the open-source implementation from TU Delft. Eliciting extreme quantiles and not parameters: S. G. Coles and J. A. Tawn, <i>A Bayesian analysis of extreme rainfall data</i>, Applied Statistics 45(4), 1996.</p>
          </Fold>
        </section>
        <section>
          <h2>What changed, and why</h2>
          {c.log.length === 0 ? <p class="hint">Nothing has been changed in this case yet. Overrides, imports and sign-offs will be listed here.</p>
            : <ul class="log">{[...c.log].reverse().slice(0, 100).map((l) => <li><time dateTime={l.at}>{new Date(l.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time><div><p>{redact(c, l.what)}</p>{l.why && <small>{redact(c, l.why)}</small>}</div></li>)}</ul>}
          {c.log.length > 100 && <p class="hint">The latest 100 are shown. The audit trail holds all {c.log.length}.</p>}
        </section>
      </div></Advanced>
    </>
  );
}
