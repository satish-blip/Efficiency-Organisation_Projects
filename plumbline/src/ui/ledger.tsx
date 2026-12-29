import { useState } from 'preact/hooks';
import type { LedgerEntry, Scale, Triple } from '../core/model.ts';
import { uid } from '../core/model.ts';
import { ledgerStats } from '../core/ledger.ts';
import { day, num, pct, withUnit } from '../core/format.ts';
import { change, useDraft, useStore } from './store.ts';
import { Advanced, Drawer, Exhibit, Field, Metric, NextStep, parseNum, tripleError, TripleInputs } from './kit.tsx';
import { Reliability } from './charts.tsx';

const PAGE = 40;
const said = (e: LedgerEntry) => (e.kind === 'chance' ? `${num(e.chance)}% likely` : `${withUnit(e.range![0], e.unit)} to ${withUnit(e.range![2], e.unit)}`);
const held = (e: LedgerEntry) => (e.kind === 'range' ? e.outcome! > e.range![0] && e.outcome! <= e.range![2] : null);

export function LedgerScreen() {
  const { ws } = useStore();
  const [form, setForm] = useState<LedgerEntry | 'new' | null>(null);
  const [settle, setSettle] = useState<LedgerEntry | null>(null);
  const [show, setShow] = useState(PAGE);
  const today = new Date().toISOString().slice(0, 10);
  const open = ws.ledger.filter((e) => e.outcome === undefined).sort((a, b) => a.due.localeCompare(b.due));
  const done = ws.ledger.filter((e) => e.outcome !== undefined).sort((a, b) => b.due.localeCompare(a.due));
  const due = open.filter((e) => e.due.slice(0, 10) <= today);
  const s = ledgerStats(ws.ledger);
  const examples = ws.ledger.filter((e) => e.illustrative).length;
  const gap = s.chances.meanSaid - s.chances.happened;
  const remove = (e: LedgerEntry) => change((w) => { w.ledger = w.ledger.filter((x) => x.id !== e.id); }, 'Entry removed.');
  return (
    <>
      <header class="lede">
        <h1>{!s.settled ? 'Write down the call before you know the answer' : s.ranges.n >= 3 && s.ranges.inside / s.ranges.n < 0.8 ? <>{s.ranges.inside} of {s.ranges.n} ranges <em>held</em></> : <>{s.settled} calls <em>settled</em></>}</h1>
        <p>{s.ranges.n ? `Honest 90% ranges would have held about ${num(0.9 * s.ranges.n, 2)} times. ${s.ranges.high > s.ranges.low ? 'The misses ran high, so the surprises were bigger than expected. ' : s.ranges.low > s.ranges.high ? 'The misses ran low. ' : ''}` : ''}{s.chances.n >= 5 ? (Math.abs(gap) < 0.06 ? 'Your stated chances match what happened overall.' : `Things you called came true ${pct(s.chances.happened)} of the time, against the ${pct(s.chances.meanSaid)} you gave them.`) : 'Record a range or a chance, add a date, and come back when you know.'}</p>
        <div class="actions"><button type="button" class="btn primary" onClick={() => setForm('new')}>Record a call</button>{examples > 0 && <button type="button" class="btn quiet" onClick={() => change((w) => { w.ledger = w.ledger.filter((e) => !e.illustrative); }, `${examples} example entries cleared.`)}>Clear the {examples} invented examples</button>}</div>
      </header>
      <div class="only-min"><NextStep text={due.length ? `${due.length} call${due.length > 1 ? 's are' : ' is'} due. Enter what happened.` : 'Record one call you are about to make this week.'} /></div>
      <div class="split ledger">
        <section>
          <div class="sec-head"><h2>{due.length ? `Due now, ${due.length}` : 'Open'}</h2></div>
          {open.length === 0 && <p class="hint">Nothing is waiting for an answer.</p>}
          <ul class="rows ledger-list">{open.map((e) => (
            <li class={e.due.slice(0, 10) <= today ? 'due' : ''}><div><p>{e.claim}</p><small>{said(e)} · due {day(e.due)}{e.illustrative ? ' · example' : ''}</small></div>
              <span class="tools"><button type="button" class="btn" onClick={() => setSettle(e)}>What happened?</button><button type="button" class="link" onClick={() => setForm(e)} aria-label={`Edit: ${e.claim}`}>Edit</button></span></li>
          ))}</ul>
          {done.length > 0 && <><div class="sec-head"><h2>Settled</h2></div>
            <ul class="rows ledger-list">{done.slice(0, show).map((e) => (
              <li><div><p>{e.claim}</p><small>{said(e)} · {day(e.made)}{e.illustrative ? ' · example' : ''}</small></div>
                <span class="tools">{e.kind === 'range' ? <span class={held(e) ? 'out ok' : 'out miss'}>{withUnit(e.outcome!, e.unit)}<small>{held(e) ? 'held' : 'missed'}</small></span> : <span class="out">{e.outcome ? 'Yes' : 'No'}<small>said {num(e.chance)}%</small></span>}
                  <button type="button" class="link" onClick={() => remove(e)} aria-label={`Remove: ${e.claim}`}>Remove</button></span></li>
            ))}</ul>
            {done.length > show && <button type="button" class="btn" onClick={() => setShow(show + 200)}>Show more of {done.length.toLocaleString('en-GB')}</button>}</>}
        </section>
        <aside>
          {s.chances.n > 0 && <Advanced label="How your stated chances did">
            <Exhibit n={1} title="When you say 70%, does it happen 70% of the time?" guide={<><p>Each dot groups calls with similar stated chances. Height shows how often they came true. On the dashed line, your words mean what they say.</p><p>Dots below the line on the right mean you were too sure. The vertical lines show how little a small sample proves.</p></>}
              table={{ head: ['You said about', 'Came true', 'Calls', '90% range'], rows: s.bins.map((b) => [pct(b.said), pct(b.got), b.n, `${pct(b.lo)} to ${pct(b.hi)}`]) }}
              note={s.chances.n < 30 ? `${s.chances.n} calls is a small sample. Treat the shape as a hint.` : undefined}><Reliability pts={s.bins} /></Exhibit>
            <dl class="metrics"><Metric label="Brier score" value={num(s.chances.brier, 2)} note={`always saying ${pct(s.chances.happened)} would score ${num(s.chances.base, 2)}. Lower is better`} /></dl>
          </Advanced>}
        </aside>
      </div>
      {form && <EntryForm e={form === 'new' ? null : form} onClose={() => setForm(null)} onRemove={(e) => { remove(e); setForm(null); }} />}
      {settle && <Settle e={settle} onClose={() => setSettle(null)} />}
    </>
  );
}

function Settle({ e, onClose }: { e: LedgerEntry; onClose: () => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const put = (outcome: number) => { change((w) => { const x = w.ledger.find((y) => y.id === e.id); if (x) x.outcome = outcome; }, 'Outcome recorded.'); onClose(); };
  return (
    <Drawer title="What happened?" onClose={onClose}>
      <p class="big">{e.claim}</p><p>You said {said(e)}, on {day(e.made)}.</p>{e.why && <p class="hint">Your reason then: {e.why}</p>}
      {e.kind === 'chance' ? <div class="actions"><button type="button" class="btn primary" onClick={() => put(1)}>Yes, it did</button><button type="button" class="btn" onClick={() => put(0)}>No, it did not</button></div> : <>
        <Field label={`Outcome${e.unit ? `, ${e.unit}` : ''}`} error={err}>{(a) => <input {...a} inputMode="decimal" value={v} onInput={(x) => setV(x.currentTarget.value)} />}</Field>
        <button type="button" class="btn primary" onClick={() => { const n = parseNum(v); if (Number.isNaN(n)) setErr('Enter a number.'); else put(n); }}>Record it</button></>}
    </Drawer>
  );
}

function EntryForm({ e, onClose, onRemove }: { e: LedgerEntry | null; onClose: () => void; onRemove: (e: LedgerEntry) => void }) {
  const [d, set, clear] = useDraft(e ? `ledger-${e.id}` : 'ledger-new', {
    kind: (e?.kind ?? 'range') as string, claim: e?.claim ?? '', unit: e?.unit ?? '$m', scale: (e?.scale ?? 'log') as string, range: (e?.range?.map(String) ?? ['', '', '']) as string[],
    chance: e?.chance === undefined ? '' : String(e.chance), due: e?.due.slice(0, 10) ?? '', why: e?.why ?? '',
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const save = () => {
    const x: Record<string, string> = {};
    const t = tripleError(d.range, d.scale as Scale);
    const p = parseNum(d.chance);
    if (!d.claim.trim()) x.claim = 'Describe the call.';
    if (d.kind === 'range' && !t.triple) x.range = t.error || 'Fill in all three numbers.';
    if (d.kind === 'chance' && !(p >= 0 && p <= 100)) x.chance = 'Enter a chance between 0 and 100.';
    if (!d.due || Number.isNaN(Date.parse(d.due))) x.due = 'Choose the date you will know.';
    setErr(x);
    if (Object.keys(x).length) return;
    const base = { id: e?.id ?? uid('l'), claim: d.claim.trim(), made: e?.made ?? new Date().toISOString().slice(0, 10), due: d.due, why: d.why.trim() };
    const entry: LedgerEntry = d.kind === 'chance' ? { ...base, kind: 'chance', unit: '%', scale: 'linear', chance: p } : { ...base, kind: 'range', unit: d.unit.trim(), scale: d.scale as Scale, range: t.triple as Triple };
    change((w) => { const i = w.ledger.findIndex((y) => y.id === entry.id); if (i < 0) w.ledger.push(entry); else w.ledger[i] = entry; });
    clear(); onClose();
  };
  return (
    <Drawer title={e ? 'Edit this call' : 'Record a call'} onClose={onClose}>
      <div class="seg" role="group" aria-label="Kind of call"><button type="button" aria-pressed={d.kind === 'range'} onClick={() => set({ kind: 'range' })}>A quantity</button><button type="button" aria-pressed={d.kind === 'chance'} onClick={() => set({ kind: 'chance' })}>Yes or no</button></div>
      <Field label="What are you calling?" error={err.claim} hint={d.kind === 'range' ? 'For example: developed loss ratio of the 2025 year at 24 months' : 'For example: the account renews at our price'}>{(a) => <textarea {...a} rows={2} maxLength={600} value={d.claim} onInput={(x) => set({ claim: x.currentTarget.value })} />}</Field>
      {d.kind === 'range' ? <>
        <Field label="Unit">{(a) => <input {...a} maxLength={24} value={d.unit} onInput={(x) => set({ unit: x.currentTarget.value })} />}</Field>
        <TripleInputs label="Your range" unit={d.unit} value={d.range} error={err.range} onInput={(range) => set({ range })} />
        <Advanced><label class="check"><input type="checkbox" checked={d.scale === 'linear'} onChange={(x) => set({ scale: x.currentTarget.checked ? 'linear' : 'log' })} /> The value can be zero or negative</label></Advanced>
      </> : <Field label="How likely is it, in %?" error={err.chance}>{(a) => <input {...a} inputMode="decimal" value={d.chance} onInput={(x) => set({ chance: x.currentTarget.value })} />}</Field>}
      <Field label="When will you know?" error={err.due}>{(a) => <input {...a} type="date" value={d.due} onInput={(x) => set({ due: x.currentTarget.value })} />}</Field>
      <Field label="Why do you think so?" hint="You will see this again when it settles.">{(a) => <textarea {...a} rows={3} maxLength={2000} value={d.why} onInput={(x) => set({ why: x.currentTarget.value })} />}</Field>
      <div class="actions"><button type="button" class="btn primary" onClick={save}>{e ? 'Save' : 'Record it'}</button>{e && <button type="button" class="btn quiet" onClick={() => onRemove(e)}>Remove</button>}</div>
    </Drawer>
  );
}
