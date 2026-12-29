import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BANK, type BankItem } from '../core/bank.ts';
import type { Question, Triple } from '../core/model.ts';
import { bounds, landing, binOf, calibration, wideningFactor, panelOf } from '../core/cooke.ts';
import { num, pct, withUnit } from '../core/format.ts';
import { change, say, useDraft, useStore } from './store.ts';
import { Advanced, Exhibit, Metric, tripleError, TripleInputs } from './kit.tsx';
import { Landing, PlumbStrip, StripScale } from './charts.tsx';

const asQ = (b: BankItem): Question => ({ id: b.id, kind: 'seed', text: b.text, unit: b.unit, scale: b.scale, truth: b.truth });
const TOPICS = ['Everything', 'Tail intuition', 'Catastrophe record', 'Casualty record'] as const;

export function PractiseScreen() {
  const { ws } = useStore();
  const [topic, setTopic] = useState<string>('Everything');
  const [last, setLast] = useState<{ b: BankItem; t: Triple } | null>(null);
  const [v, set, clear] = useDraft('practice', { q: '', a: ['', '', ''] });
  const [err, setErr] = useState('');
  const head = useRef<HTMLHeadingElement>(null);
  const pool = BANK.filter((b) => topic === 'Everything' || b.topic === topic);
  const next = pool.find((b) => !ws.practice[b.id]);
  const done = useMemo(() => BANK.filter((b) => ws.practice[b.id]).map((b) => ({ b, q: asQ(b), t: ws.practice[b.id].t })), [ws.practice]);
  const vals = next && v.q === next.id ? v.a : ['', '', ''];
  const inside = done.filter(({ b, t }) => [1, 2].includes(binOf(t, b.truth))).length;
  const counts = [0, 0, 0, 0];
  done.forEach(({ b, t }) => counts[binOf(t, b.truth)]++);
  const widen = wideningFactor(done);
  const hits = done.map(({ q, t }) => ({ q: q.id, at: landing(q, t, q.truth!, bounds(panelOf(['me'], [q], { me: { [q.id]: { r1: t } } }), q)!), bin: binOf(t, q.truth!) }));
  useEffect(() => { if (last) head.current?.focus(); }, [last]);

  const submit = () => {
    if (!next) return;
    const r = tripleError(vals, next.scale);
    if (r.empty) return setErr('Fill in all three numbers.');
    if (r.error) return setErr(r.error);
    setErr('');
    change((w) => { w.practice[next.id] = { t: r.triple!, at: new Date().toISOString() }; });
    setLast({ b: next, t: r.triple! });
    clear();
  };
  const bin = last ? binOf(last.t, last.b.truth) : 0;
  const example = widen && widen > 1 ? [20 / 2 ** widen, 20 * 2 ** widen] : null;
  return (
    <div class="practise">
      <section class="ask">
        {last ? (
          <div class="reveal">
            <p class="eyebrow">{last.b.text}</p>
            <h1 tabIndex={-1} ref={head}>{bin === 1 || bin === 2 ? <>Caught. The answer is <em>{withUnit(last.b.truth, last.b.unit)}</em></> : <>Outside your range. The answer is <em>{withUnit(last.b.truth, last.b.unit)}</em></>}</h1>
            <Landing t={last.t} truth={last.b.truth} scale={last.b.scale} fmt={(x) => withUnit(x, last.b.unit)} />
            <p class="you">You said {withUnit(last.t[0], last.b.unit)} to {withUnit(last.t[2], last.b.unit)}, with {withUnit(last.t[1], last.b.unit)} in the middle.</p>
            <p class="because">{last.b.because} {last.b.url && <a href={last.b.url} target="_blank" rel="noopener noreferrer">Source</a>}</p>
            {next ? <button type="button" class="btn primary" onClick={() => setLast(null)}>Next question</button> : <p>That was the last one here.</p>}
          </div>
        ) : next ? (
          <>
            <p class="eyebrow">{next.topic} · {done.length + 1} of {BANK.length}</p>
            <h1>{next.text}</h1>
            <TripleInputs label={next.text} unit={next.unit} value={vals} error={err} onInput={(a) => { set({ q: next.id, a }); setErr(''); }} onEnter={submit} />
            <p class="hint">Do not look it up. Make the range wide enough that you would be surprised to find the answer outside it. That should happen one time in ten.</p>
            <div class="actions"><button type="button" class="btn primary" onClick={submit}>See the answer</button></div>
          </>
        ) : (
          <><h1>You have answered everything here</h1><p>Come back in a few months. Ranges drift.</p></>
        )}
      </section>
      <aside class="record">
        <h2>{done.length < 5 ? 'Your record starts here' : inside / done.length >= 0.82 ? 'Your ranges are holding' : 'Your ranges are too narrow'}</h2>
        {done.length === 0 ? <p>Answer five questions and this will show how honest your ranges are. Most people start by catching five or six in ten, not nine.</p> : (
          <>
            <dl class="metrics">
              <Metric label="Caught" value={`${inside} of ${done.length}`} note={`honest ranges would catch ${num(0.9 * done.length, 2)}`} />
              {done.length >= 10 && <Metric label="Calibration" value={num(calibration(counts), 2)} note="1 is perfect, below 0.05 is poor" />}
            </dl>
            <Exhibit n={1} title="Where the truth fell inside your ranges" guide={<><p>Each dot is a question you answered. The shaded zone is your stated range, with your middle number on the line.</p><p>Red dots at the ends are misses. A pile on the right means you tend to guess low. On the left, high.</p></>}
              table={{ head: ['Question', 'Your range', 'Answer'], rows: done.map(({ b, t }) => [b.text, `${withUnit(t[0], b.unit)} to ${withUnit(t[2], b.unit)}`, withUnit(b.truth, b.unit)]) }}>
              <PlumbStrip hits={hits} label="Your record" /><StripScale />
            </Exhibit>
            {widen !== null && (widen > 1.15
              ? <p class="advice"><mark>Widen your ranges about {num(widen, 2)} times.</mark> {example && widen < 5 ? `If you would say 10 to 40 around a middle of 20, say ${num(example[0], 2)} to ${num(example[1], 2)}.` : 'Start by doubling the distance from your middle number to each end.'}</p>
              : <p class="advice">Your ranges are about as wide as they need to be{widen < 0.7 ? `. You could afford to narrow them to about ${pct(widen)} of their width` : ''}.</p>)}
          </>
        )}
        <Advanced>
          <div class="practice-tools">
            <label>Topic <select value={topic} onChange={(e) => { setTopic(e.currentTarget.value); setLast(null); }}>{TOPICS.map((t) => <option>{t}</option>)}</select></label>
            {done.length > 0 && <button type="button" class="link" onClick={() => { change((w) => { w.practice = {}; }, 'Your practice record was cleared.'); setLast(null); }}>Start again</button>}
          </div>
        </Advanced>
        {done.length >= 5 && <button type="button" class="link" onClick={() => { const s = `I caught ${inside} of ${done.length} with my 90% ranges.`; navigator.clipboard?.writeText(s).then(() => say('Copied.'), () => say(s)); }}>Copy my result</button>}
      </aside>
    </div>
  );
}
