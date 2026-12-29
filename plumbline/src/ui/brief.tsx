import { useState } from 'preact/hooks';
import type { Case } from '../core/model.ts';
import { auditMarkdown, briefMarkdown, chosen, expertName, findings, headline } from '../core/brief.ts';
import { caseWorkbook } from '../core/excel.ts';
import { layerName, money, pct, day } from '../core/format.ts';
import { changeCase, download, go, say, slug, useDraft, type Result } from './store.ts';
import { Advanced, Exhibit, Field, Metric, NextStep, parseNum } from './kit.tsx';
import { RangeRows, ShareCurve, type RangeRow } from './charts.tsx';

export const viewRows = (r: Result): RangeRow[] => {
  const t = r.analysis.tail!;
  const row = (key: string, label: string, x: typeof t.blend | null, tone: RangeRow['tone']): RangeRow[] =>
    x ? [{ key, label, lo: x.lo, mid: x.cost, hi: x.hi, value: money(x.cost), tone }] : [];
  return [...row('data', 'Experience only', t.data, 'data'), ...row('panel', 'Panel only', t.panel, 'judge'), ...row('blend', t.panel ? 'Both together' : 'Fitted', t.blend, 'ink')];
};
export const ViewsGuide = () => <><p>Each dot is the expected loss to the layer in a year. The line is the range that holds it with 90% confidence.</p><p>A range on experience alone is usually very wide out here. If the two views barely overlap, find out why before you average them.</p></>;
export const viewsTable = (c: Case, r: Result) => ({ head: ['View', 'Expected annual loss', '90% range', 'Rate on line', 'Chance of a loss in a year'], rows: ([['Experience only', r.analysis.tail!.data], ['Panel only', r.analysis.tail!.panel], ['Both together', r.analysis.tail!.blend]] as const).filter(([, x]) => x).map(([n, x]) => [n, money(x!.cost), `${money(x!.lo)} to ${money(x!.hi)}`, pct(x!.cost / c.tail.limit, 1), pct(x!.attachChance, 1)]) });
export const ShareGuide = () => <><p>The curve splits the certainty behind the price in two. Below it is what your loss experience supplies. Above it is what the panel supplies.</p><p>It falls to the right because losses get scarcer as layers get higher. A flat curve near the bottom means the price is almost entirely judgement, so the panel’s record matters more than the fit.</p></>;

export function BriefScreen({ c, r }: { c: Case; r: Result }) {
  const a = r.analysis;
  const t = a.tail;
  const h = headline(c, a);
  if (!t) return (
    <section class="empty"><h1>{h.lead}</h1><p>{h.sub}</p>
      <div class="actions"><button type="button" class="btn primary" onClick={() => go('panel', c.experts.length ? 'answers' : 'questions')}>Set up the panel</button><button type="button" class="btn" onClick={() => go('tail')}>Add loss experience</button></div></section>
  );
  const v = chosen(c, a)!;
  const signed = c.decision.value !== null;
  const spread = a.without.length ? [Math.min(...a.without.map((x) => x.cost)), Math.max(...a.without.map((x) => x.cost))] : null;
  return (
    <article class="brief">
      <div class="hero">
        <header>
          <p class="eyebrow only-print">{c.title}</p>
          <h1><em>{money(v)}</em> a year for {layerName(c.tail.attach, c.tail.limit)}</h1>
          <p class="sub">{h.sub}</p>
          <dl class="metrics">
            <Metric label="Rate on line" value={pct(v / c.tail.limit, 1)} note="loss cost only" />
            <Metric label={signed ? '90% range, model' : '90% range'} value={`${money(t.blend.lo)} to ${money(t.blend.hi)}`} />
            {spread && <Metric label={signed ? 'Model, if any one panellist left' : 'If any one panellist left'} value={`${money(spread[0])} to ${money(spread[1])}`} />}
          </dl>
          <div class="only-min"><NextStep text={signed ? 'This case is signed off. Save the brief for your file.' : 'Read the findings, then sign off a figure.'} action={signed ? 'Print or save as PDF' : 'Sign off'} onGo={() => (signed ? window.print() : document.getElementById('signoff')?.scrollIntoView())} /></div>
        </header>
        {t.panel && (
          <Exhibit n={1} title="Who is really setting this price?" guide={<ShareGuide />}
            table={{ head: ['Attachment', 'From experience', 'From judgement', 'Expected annual loss'], rows: t.curve.filter((_, i) => i % 3 === 0).map((p) => [money(p.x), pct(p.share), pct(1 - p.share!), money(p.blend)]) }}>
            <ShareCurve curve={t.curve} attach={c.tail.attach} limit={c.tail.limit} />
          </Exhibit>
        )}
      </div>
      <div class="split findings">
        <section>
          <h2>What to know before you sign</h2>
          <ol>{findings(c, a).map((f) => <li><h3>{f.title}</h3><p>{f.body}</p></li>)}</ol>
        </section>
        <div>
          <Advanced label="Compare the three views">
            <Exhibit n={2} title="Three views of the same layer" guide={<ViewsGuide />} table={viewsTable(c, r)} note="Expected annual loss to the layer, before expenses and profit. Losses are taken as developed and on-levelled.">
              <RangeRows rows={viewRows(r)} fmt={money} mark={signed ? v : undefined} markLabel="Your signed-off figure" />
            </Exhibit>
          </Advanced>
          <SignOff c={c} r={r} />
        </div>
      </div>
      <footer class="exports">
        <h2>Take it with you</h2>
        <div class="actions">
          <button type="button" class="btn" onClick={() => window.print()}>Print or save as PDF</button>
          <button type="button" class="btn" onClick={() => { download(`${slug(c.title)}.xlsx`, caseWorkbook(c, a).bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); say('Saved the workbook. Every total in it is a live formula.'); }}>Workbook with live formulas</button>
          <button type="button" class="btn" onClick={() => download(`${slug(c.title)}-brief.md`, briefMarkdown(c, a), 'text/markdown')}>Brief as Markdown</button>
          <button type="button" class="btn" onClick={() => download('AUDIT_TRAIL.md', auditMarkdown(c, a, r.checks), 'text/markdown')}>Audit trail</button>
        </div>
      </footer>
    </article>
  );
}

function SignOff({ c, r }: { c: Case; r: Result }) {
  const best = r.analysis.tail!.blend.cost;
  const d = c.decision;
  const [open, setOpen] = useState(false);
  const [v, set, clear] = useDraft(`sign-${c.id}`, { value: '', reason: '', by: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const n = v.value.trim() ? parseNum(v.value) : Number(best.toPrecision(3));
  const gap = n / best - 1;
  const save = () => {
    const e: Record<string, string> = {};
    if (!(n >= 0)) e.value = 'Enter the figure in $m, such as 2.8.';
    if (!v.reason.trim()) e.reason = 'Say why. A line is enough.';
    setErr(e);
    if (Object.keys(e).length) return;
    changeCase((x) => { x.decision = { value: n, reason: v.reason.trim(), by: v.by.trim(), at: new Date().toISOString() }; }, { log: [`Signed off at ${money(n)} (blended figure ${money(best)})`, v.reason.trim()] });
    clear(); setOpen(false);
  };
  if (d.value !== null && !open) return (
    <section class="signoff" id="signoff">
      <p class="eyebrow">Signed off{d.at && ` ${day(d.at)}`}{d.by && ` by ${d.by}`}</p>
      <p class="figure"><mark>{money(d.value)}</mark> <span>{Math.abs(d.value / best - 1) < 0.005 ? 'in line with the blended figure' : `${pct(Math.abs(d.value / best - 1))} ${d.value > best ? 'above' : 'below'} the blended ${money(best)}`}</span></p>
      <p>{c.hideNames ? c.experts.reduce((t, e) => t.replaceAll(e.name, expertName(c, e.id)), d.reason) : d.reason}</p>
      <div class="actions no-print"><button type="button" class="link" onClick={() => { set({ value: String(d.value), reason: d.reason, by: d.by }); setOpen(true); }}>Change it</button><button type="button" class="link" onClick={() => changeCase((x) => { x.decision = { value: null, reason: '', by: '', at: '' }; }, { log: ['Sign-off withdrawn', ''], undo: 'Sign-off withdrawn.' })}>Withdraw</button></div>
    </section>
  );
  return (
    <section class="signoff no-print" id="signoff">
      <h2>Your call</h2>
      <p class="hint">The model suggests {money(best)}. Put down the figure you will stand behind, and why.</p>
      <div class="inline">
        <Field label="Figure, $m a year" error={err.value}>{(a) => <input {...a} inputMode="decimal" placeholder={String(Number(best.toPrecision(3)))} value={v.value} onInput={(e) => set({ value: e.currentTarget.value })} />}</Field>
        <Field label="Signed by">{(a) => <input {...a} maxLength={80} value={v.by} onInput={(e) => set({ by: e.currentTarget.value })} />}</Field>
      </div>
      <Field label="Reason" error={err.reason}>{(a) => <textarea {...a} rows={2} maxLength={2000} value={v.reason} onInput={(e) => set({ reason: e.currentTarget.value })} />}</Field>
      <div class="actions"><button type="button" class="btn primary" onClick={save}>Sign off</button>{n >= 0 && Math.abs(gap) >= 0.005 && <span class="hint">{pct(Math.abs(gap))} {gap > 0 ? 'above' : 'below'} the blended figure</span>}</div>
    </section>
  );
}
