import { useMemo } from 'preact/hooks';
import type { Breaker } from '../core/breaker.ts';
import { change, title, where } from '../core/describe.ts';
import { sheets } from '../core/excel.ts';
import { layerName, money, num, pct } from '../core/format.ts';
import type { Case } from '../core/model.ts';
import { sibling, STORMS, track } from '../core/storms.ts';
import { auditMd, exhibit, exhibitMd, LABEL, MISS, VERDICT } from '../core/words.ts';
import { workbook } from '../core/xlsx.ts';
import { DataTable, NextStep } from './kit.tsx';
import { StormMap } from './map.tsx';
import { download, getChecks, type Result, say, slug, useStore } from './store.ts';

export function ExhibitScreen({ c, res, list }: { c: Case; res: Result; list: Breaker[] | null }) {
  const { minimal } = useStore(), { r, x } = res, ready = list !== null, br = list ?? [];
  const e = useMemo(() => exhibit(c, r, br), [c, r, list]);
  const file = slug(c.name), k = br[0] ? track(STORMS[br[0].storm]) : null;
  const excel = () => download(`${file}.xlsx`, workbook(sheets(c, x, r)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const audit = async () => { say('Running the checks for the audit trail.'); download('AUDIT_TRAIL.md', auditMd(c, r, br, await getChecks(c, x), new Date().toISOString().slice(0, 16).replace('T', ' ')), 'text/markdown'); };
  return (
    <>
      {minimal && <NextStep text="Print this page, or save it as a PDF, for the underwriting file." action="Print this page" onGo={() => window.print()} />}
      <article class="sheet" data-wait={ready ? undefined : ''}>
        <header><p class="eyebrow">{c.name}. {layerName(c.attach, c.limit)}.{c.example ? ' Invented example.' : ''}</p><h1>{e.head}</h1><p class="big">{ready ? e.lead : 'Finding the closest call…'}</p></header>
        <div class="split even">
          <ol class="points">{e.points.map((p) => <li>{p}</li>)}</ol>
          {k && <figure class="exhibit"><StormMap c={c} k={k} q={br[0].sib} lead={c.lead} still label={`Map of ${title(k.s)}: ${change(k, br[0].sib)}, ${where(sibling(k, br[0].sib, c.lead))}.`} /><p class="ex-note">{title(k.s)}, as recorded (thin) and as the nearest version that pays (heavy).</p></figure>}
        </div>
        {br.length > 0 && <section><h2>The nearest misses</h2><DataTable caption="The nearest misses" head={['Storm', 'What it took', 'Loss before the layer', 'Siblings that reach it']} rows={br.slice(0, 5).map((b) => { const t = track(STORMS[b.storm]); return [title(t.s), change(t, b.sib), money(b.gross), pct(r.rows.find((q) => q.storm === b.storm)?.attach ?? 0)]; })} /></section>}
        <footer class="small"><p><b>Does rewinding mean anything?</b> {VERDICT}</p><p><b>What this is not.</b> {LABEL} Surge and flood are left out. Set against published losses it was not fitted to, the damage model is typically out by a factor of {num(MISS, 2)} either way, so read the two burns against each other. Siblings are storms within {c.lead}-hour forecast error of the one recorded.</p></footer>
      </article>
      <section class="exports"><h2>Take it with you</h2><div class="actions">
        <button type="button" class="btn primary" disabled={!ready} onClick={() => window.print()}>Print or save as PDF</button>
        <button type="button" class="btn" onClick={excel}>Workbook with live formulas</button>
        <button type="button" class="btn" disabled={!ready} onClick={() => download(`${file}.md`, exhibitMd(c, r, br), 'text/markdown')}>Exhibit as Markdown</button>
        <button type="button" class="btn" disabled={!ready} onClick={() => void audit()}>Audit trail</button>
      </div></section>
    </>
  );
}
