import { useEffect, useMemo, useState } from 'preact/hooks';
import { layerName, money, num, pct, plural } from '../core/format.ts';
import { locsText, MAX_LOCS, parseLocs } from '../core/io.ts';
import { LEADS, NHC } from '../core/lead.ts';
import { type Case, PERIODS } from '../core/model.ts';
import { TEST } from '../core/words.ts';
import { Advanced, Field, Fold, Metric, NextStep, NumberField } from './kit.tsx';
import { changeCase, go, useDraft } from './store.ts';

const bn = (c: Case) => (c.kind === 'coast' ? 1000 : 1);
export function BookScreen({ c, blank, minimal }: { c: Case; blank: boolean; minimal: boolean }) {
  const total = useMemo(() => c.locs.reduce((a, l) => a + l.tiv, 0), [c.locs]), top = useMemo(() => [...c.locs].sort((a, b) => b.tiv - a.tiv).slice(0, 5), [c.locs]);
  const u = bn(c), unit = u === 1000 ? '$bn' : '$m';
  const layer = (k: 'attach' | 'limit', v: number) => changeCase({ [k]: v * u }, { log: [{ what: k === 'attach' ? 'Attachment' : 'Limit', from: money(c[k]), to: money(v * u) }], undo: `${k === 'attach' ? 'Attachment' : 'Limit'} changed to ${money(v * u)}.` });
  return (
    <>
      <header class="lede">
        <h1>{blank ? 'Paste a schedule to begin' : c.kind === 'coast' ? <>The whole coast, <em>{layerName(c.attach, c.limit)}</em></> : <>{plural(c.locs.length, 'location')} worth {money(total)}, <em>{layerName(c.attach, c.limit)}</em></>}</h1>
        {!minimal && <p>{blank ? 'One line for each location: name, latitude, longitude, value in $m and, if there is one, the wind deductible in percent. It stays in this browser.' : c.about || 'Everything on the other pages follows from what is set here.'}</p>}
      </header>
      {minimal && <NextStep text={blank ? 'Paste your schedule below, then press Use this schedule.' : 'Check the layer, then see what nearly hit it.'} action={blank ? undefined : 'Nearest misses'} onGo={() => go('misses')} />}
      <div class="split even">
        <section>
          <h2>The layer</h2>
          <div class="inline">
            <NumberField label={`Attaches at, ${unit}`} value={c.attach / u} suffix={undefined} check={(v) => (v < 0 ? 'Zero or more.' : v > 1e7 / u ? 'That is larger than this tool handles.' : null)} onCommit={(v) => layer('attach', v)} />
            <NumberField label={`Limit, ${unit}`} value={c.limit / u} check={(v) => (v <= 0 ? 'The limit must be above zero.' : v > 1e7 / u ? 'That is larger than this tool handles.' : null)} onCommit={(v) => layer('limit', v)} />
          </div>
          <p class="hint">Per storm, before any share, reinstatement or aggregate.</p>
          <fieldset class="rules"><legend>Rewind each storm by</legend>
            <div class="seg">{LEADS.map((l) => <button type="button" aria-pressed={c.lead === l} onClick={() => l !== c.lead && changeCase({ lead: l }, { log: [{ what: 'Rewind', from: `${c.lead} hours`, to: `${l} hours` }] })}>{l} hours</button>)}</div>
            <p class="hint after">At {c.lead} hours, forecasts of the centre are out by {num(NHC[c.lead].track * 1.15078, 2)} miles on average. {(() => { const r = TEST.rows.find((x) => x.lead === c.lead)!; return `This setting beat raw history in ${pct(r.wins, r.wins > 0.99 || r.wins === 1 ? 0 : 1)} of the split tests.`; })()}{c.lead === 120 && ' It is the weakest of the four. Use it to see how far the answer moves, not as the answer.'}</p>
          </fieldset>
          <fieldset class="rules"><legend>Use seasons from</legend>
            <div class="seg">{PERIODS.map((y) => <button type="button" aria-pressed={c.from === y} onClick={() => y !== c.from && changeCase({ from: y }, { log: [{ what: 'First season', from: String(c.from), to: String(y) }] })}>{y}</button>)}</div>
            <p class="hint after">{c.from === 1900 ? 'The longest record. Before aircraft reached storms in the 1940s, strength at landfall is less certain.' : c.from === 1950 ? 'The aircraft era. A good balance of length and quality.' : 'The satellite era. Best observed, but short for a layer this rare.'}</p>
          </fieldset>
          <Advanced label="Damage and case details"><Damage c={c} /><Details c={c} /></Advanced>
        </section>
        <section>
          <h2>The schedule</h2>
          {c.kind === 'coast' ? <p class="hint">This case uses the built-in property index: {(7964).toLocaleString('en-GB')} cells of residential value within about 200 miles of the sea. It is scaled so that wind-driven storms match published economic losses in 2018 dollars. To use your own schedule, start a new case.</p> : <Schedule c={c} blank={blank} />}
          {top.length > 0 && <Fold label="Largest five locations"><ul class="rows tight">{top.map((l) => <li><span>{l.name}</span><b class="n">{money(l.tiv)}</b></li>)}</ul></Fold>}
          {!blank && c.kind === 'book' && <dl class="metrics"><Metric label="Total value" value={money(total)} /><Metric label="Largest location" value={pct((top[0]?.tiv ?? 0) / total)} note="of the total" /></dl>}
        </section>
      </div>
    </>
  );
}

function Schedule({ c, blank }: { c: Case; blank: boolean }) {
  const now = useMemo(() => locsText(c.locs), [c.locs]);
  const [text, setText, clear] = useDraft(`sched:${c.id}`, now);
  const p = useMemo(() => parseLocs(text), [text]), dirty = text.trim() !== now.trim();
  // browsers take half a minute to insert thousands of lines one at a time, so a large paste is spliced in here instead
  const paste = (e: ClipboardEvent) => {
    const add = e.clipboardData?.getData('text') ?? '', t = e.currentTarget as HTMLTextAreaElement;
    if (add.length < 10_000) return;
    e.preventDefault(); setText(t.value.slice(0, t.selectionStart) + add + t.value.slice(t.selectionEnd));
  };
  const use = () => {
    changeCase({ locs: p.locs, example: false }, { log: [{ what: 'Schedule', from: plural(c.locs.length, 'location'), to: `${plural(p.locs.length, 'location')}, ${money(p.locs.reduce((a, l) => a + l.tiv, 0))}` }], undo: `Schedule replaced with ${plural(p.locs.length, 'location')}.` });
    clear();
    if (blank) go('misses');
  };
  return (
    <>
      <Field label="Name, latitude, longitude, value in $m, deductible in %" hint={`Paste straight from a spreadsheet. Up to ${MAX_LOCS.toLocaleString('en-GB')} lines.`}>
        {(a) => <textarea {...a} class="mono" rows={minRows(blank)} spellcheck={false} value={text} placeholder={'Harbour House, 27.95, -82.46, 45, 2\nBay Tower, 26.64, -81.87, 60, 3'} onInput={(e) => setText(e.currentTarget.value)} onPaste={paste} />}
      </Field>
      {dirty && <div class={`verdict${p.errors.length ? ' caution' : ''}`} role="status">
        <p><b>{plural(p.locs.length, 'location')} read</b>, worth {money(p.locs.reduce((a, l) => a + l.tiv, 0))}.{p.outside > 0 && ` ${plural(p.outside, 'location lies', 'locations lie')} outside the hurricane coast and will show no loss.`}</p>
        {p.errors.length > 0 && <ul>{p.errors.map((e) => <li>{e}</li>)}</ul>}
      </div>}
      <div class="actions after">
        <button type="button" class="btn primary" disabled={!dirty || !p.locs.length} onClick={use}>{p.errors.length && p.locs.length ? 'Use the lines that work' : 'Use this schedule'}</button>
        {dirty && <button type="button" class="btn quiet" onClick={() => { clear(); setText(now); clear(); }}>Discard changes</button>}
      </div>
    </>
  );
}
const minRows = (b: boolean) => (b ? 10 : 9);

function Damage({ c }: { c: Case }) {
  const [v, setV] = useState(c.damage), [why, setWhy, clear] = useDraft(`why:${c.id}`, ''), [err, setErr] = useState('');
  useEffect(() => setV(c.damage), [c.damage, c.id]);
  const save = () => {
    if (!why.trim()) { setErr('Say why. The reason goes into the audit trail.'); return; }
    changeCase({ damage: v }, { log: [{ what: 'Damage factor', from: num(c.damage), to: num(v), why: why.trim().slice(0, 400) }], undo: `Damage factor set to ${num(v)}.` });
    setErr(''); clear();
  };
  return (
    <fieldset class="rules"><legend>Damage factor</legend>
      <label class="slide"><span>Multiply every damage ratio by <b>{num(v)}</b></span><input type="range" min="0.25" max="2.5" step="0.05" value={v} onInput={(e) => setV(Number(e.currentTarget.value))} /></label>
      <p class="hint">The curve is one shape for all buildings. Below 1 for newer or stronger construction, above 1 for older or lighter.</p>
      {v !== c.damage && <><Field label="Why?" error={err}>{(a) => <input {...a} maxLength={400} value={why} onInput={(e) => setWhy(e.currentTarget.value)} />}</Field><div class="actions after"><button type="button" class="btn" onClick={save}>Apply {num(v)}</button><button type="button" class="btn quiet" onClick={() => { setV(c.damage); setErr(''); clear(); }}>Leave at {num(c.damage)}</button></div></>}
    </fieldset>
  );
}
function Details({ c }: { c: Case }) {
  return (
    <fieldset class="rules"><legend>Case details</legend>
      <Field label="Name">{(a) => <input {...a} maxLength={80} value={c.name} onInput={(e) => changeCase({ name: e.currentTarget.value })} />}</Field>
      <Field label="What is it?">{(a) => <input {...a} maxLength={300} value={c.about} onInput={(e) => changeCase({ about: e.currentTarget.value })} />}</Field>
    </fieldset>
  );
}
