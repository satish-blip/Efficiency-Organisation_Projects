import { useEffect, useState } from 'preact/hooks';
import type { Case, Question, RuleKind, Triple } from '../core/model.ts';
import { answerOf, seedsOf, targetsOf, uid } from '../core/model.ts';
import { readRoom, RULE_NAMES } from '../core/analyse.ts';
import { expertName, expertRole } from '../core/brief.ts';
import { answersTemplate, importAnswersCsv, importSheet, ImportError, MAX_BYTES, type AnswerImport } from '../core/io.ts';
import { sheetHtml } from '../core/sheet-html.ts';
import { list, num, pct, withUnit } from '../core/format.ts';
import { SHEET_CSS, SHEET_HASHES, SHEET_JS } from 'sheet-code';
import { change, changeCase, activeCase, download, go, say, slug, useDraft, type Result } from './store.ts';
import { Advanced, Drawer, Exhibit, Field, FileButton, Fold, NextStep, parseNum, tripleError, TripleInputs } from './kit.tsx';
import { PlumbStrip, RangeRows, StripScale } from './charts.tsx';

const STEPS = [['scores', 'Track records'], ['pool', 'Pooled view'], ['room', 'The room'], ['questions', 'Questions'], ['answers', 'Answers']] as const;

export function PanelScreen({ c, r, sub }: { c: Case; r: Result; sub: string }) {
  const at = STEPS.some(([k]) => k === sub) ? sub : c.experts.length ? 'scores' : 'questions';
  return (
    <>
      <nav class="steps" aria-label="Panel">
        {STEPS.map(([k, n]) => <a href={`#/panel/${k}`} aria-current={k === at ? 'step' : undefined}>{n}</a>)}
      </nav>
      {at === 'scores' && <Scores c={c} r={r} />}
      {at === 'pool' && <Pool c={c} r={r} />}
      {at === 'room' && <Room c={c} />}
      {at === 'questions' && <Questions c={c} />}
      {at === 'answers' && <AnswersStep c={c} />}
    </>
  );
}

const Empty = ({ title, text, action, onGo }: { title: string; text: string; action: string; onGo: () => void }) => (
  <section class="empty"><h1>{title}</h1><p>{text}</p><button type="button" class="btn primary" onClick={onGo}>{action}</button></section>
);

function Scores({ c, r }: { c: Case; r: Result }) {
  const scores = r.analysis.pool.scores.filter((s) => s.n > 0);
  if (!scores.length) return <Empty title="No track records yet" text="Records come from seed questions: things your panel can estimate and you can check. Ten or more gives a usable score." action="Add seed questions" onGo={() => go('panel', 'questions')} />;
  const w = r.analysis.pool.weights;
  const by = [...scores].sort((a, b) => b.calibration - a.calibration);
  const honest = by.filter((s) => s.calibration >= 0.05);
  const lead = scores.find((s) => s.id === c.lead);
  const inside = (s: (typeof scores)[number]) => s.counts[1] + s.counts[2];
  return (
    <>
      <header class="lede">
        <h1>{honest.length === scores.length ? 'Everyone’s ranges hold up' : honest.length ? <>{honest.length} of {scores.length} give ranges that <em>hold up</em></> : 'Nobody’s ranges hold up yet'}</h1>
        <p>{lead && inside(lead) / lead.n < 0.7
          ? `${expertName(c, lead.id)} leads this panel, and ${inside(lead)} of ${lead.n} known answers fell inside their ranges. With honest ranges it would be about ${Math.round(0.9 * lead.n)}.`
          : `With honest ranges, about nine in ten known answers fall inside. This panel answered ${Math.max(...scores.map((s) => s.n))} questions with known answers.`}</p>
      </header>
      <NextStepIf minimal text="Look for people whose dots pile up at one end. Then see how the weights follow." action="See the pooled view" onGo={() => go('panel', 'pool')} />
      <Exhibit n={1} title="Where the truth fell inside each person’s ranges"
        guide={<><p>Each dot is one question with a known answer. Its position shows where the truth fell in that person’s stated range.</p><p>Dots in the shaded zone were caught. Solid red dots at the ends were surprises, and there should be about one in ten. Dots piled on the right mean the person reads low.</p></>}
        table={{ head: ['Panellist', 'Below 5%', '5–50%', '50–95%', 'Above 95%', 'Calibration', 'Information', 'Weight'], rows: by.map((s) => [expertName(c, s.id), ...s.counts, num(s.calibration), num(s.information), pct(w[s.id], 1)]) }}
        note="Calibration is the chance that a perfectly honest forecaster would do this badly or worse. Information rewards narrow ranges. Weight needs both.">
        <div class="strips">
          <div class="strip-row head"><span>Panellist</span><StripScale /><span>Calibration</span><span>Information</span><span>Weight</span></div>
          {by.map((s) => (
            <div class={w[s.id] > 0.005 ? 'strip-row' : 'strip-row dim'}>
              <span class="who">{expertName(c, s.id)}<small>{expertRole(c, s.id)}{s.id === c.lead ? ' · lead' : ''}</small></span>
              <PlumbStrip hits={s.hits} label={expertName(c, s.id)} />
              <span class="n" data-label="Calibration">{num(s.calibration, 2)}</span><span class="n" data-label="Information">{s.information.toFixed(2)}</span><span class="n strong" data-label="Weight">{pct(w[s.id])}</span>
            </div>
          ))}
        </div>
      </Exhibit>
    </>
  );
}

function NextStepIf(p: { minimal: true; text: string; action?: string; onGo?: () => void }) {
  return <div class="only-min"><NextStep text={p.text} action={p.action} onGo={p.onGo} /></div>;
}

const RULE_TEXT: Record<RuleKind, string> = {
  equal: 'Every view counts the same. Simple, and hard to argue with.',
  performance: 'Weight follows calibration and information on the seed questions.',
  item: 'As above, and people also earn weight on the questions where they commit to narrow ranges.',
  own: 'You set the weights. The reason goes in the audit trail.',
};

function Pool({ c, r }: { c: Case; r: Result }) {
  const targets = targetsOf(c).filter((q) => r.analysis.pool.pooled[q.id]);
  const [pick, setPick] = useState('q99');
  const [draft, setDraft, clear] = useDraft(`rule-${c.id}`, { reason: c.rule.reason, w: {} as Record<string, string> });
  const [err, setErr] = useState('');
  if (!targets.length) return <Empty title="Nothing to pool yet" text="Ask your panel the target questions, and their combined view will appear here." action="Collect answers" onGo={() => go('panel', 'answers')} />;
  const q = targets.find((t) => t.id === pick) ?? targets[targets.length - 1];
  const p = r.analysis.pool;
  const t = p.pooled[q.id].triple;
  const h = r.analysis.honesty;
  const setRule = (k: RuleKind) => k !== c.rule.kind && changeCase((x) => {
    x.rule.kind = k;
    if (k === 'own' && !Object.values(x.rule.own).some((v) => v > 0)) x.rule.own = Object.fromEntries(x.experts.map((e) => [e.id, 1]));
  }, { log: [`Pooling rule: ${RULE_NAMES[c.rule.kind]} → ${RULE_NAMES[k]}`, k === 'own' ? 'Reason to follow' : ''] });
  const saveOwn = () => {
    const own = Object.fromEntries(c.experts.map((e) => [e.id, parseNum(draft.w[e.id] ?? String(c.rule.own[e.id] ?? 0))]));
    if (Object.values(own).some((v) => !(v >= 0)) || !Object.values(own).some((v) => v > 0)) return setErr('Use numbers of zero or more, with at least one above zero.');
    if (!draft.reason.trim()) return setErr('Add a reason. It is the first thing a reviewer will ask for.');
    setErr('');
    changeCase((x) => { x.rule.own = own; x.rule.reason = draft.reason.trim(); }, { log: [`Own weights set: ${c.experts.map((e) => `${expertName(c, e.id)} ${num(own[e.id])}`).join(', ')}`, draft.reason.trim()] });
    clear();
  };
  return (
    <>
      <header class="lede">
        <h1>The panel says <em>{withUnit(t[1], q.unit)}</em>, give or take</h1>
        <p>{q.text} Pooled, the answer lies between {withUnit(t[0], q.unit)} and {withUnit(t[2], q.unit)} with 90% confidence.</p>
      </header>
      <div class="split">
        <div>
          <div class="seg" role="group" aria-label="Question">
            {targets.map((x) => <button type="button" aria-pressed={x === q} onClick={() => setPick(x.id)}>{ROLE[x.role ?? 'other'] === 'Other' ? x.text.slice(0, 24) : ROLE[x.role!]}</button>)}
          </div>
          <Exhibit n={2} title="Each view, and what they make together"
            guide={<><p>Each line runs from a person’s 5% number to their 95% number, with a dot at the middle. Faded rows carry no weight.</p><p>The pooled range is often wider than any one view. That is disagreement being counted, not lost.</p></>}
            table={{ head: ['Panellist', '5%', '50%', '95%', 'Average weight'], rows: [...c.experts.filter((e) => answerOf(c, e.id, q.id)).map((e) => [expertName(c, e.id), ...answerOf(c, e.id, q.id)!.map((v) => withUnit(v, q.unit)), pct(p.weights[e.id], 1)]), ['Pooled', ...t.map((v) => withUnit(v, q.unit)), '']] }}>
            <RangeRows scale={q.scale} fmt={(v) => withUnit(v, q.unit)} rows={[
              ...c.experts.filter((e) => answerOf(c, e.id, q.id)).map((e) => { const a = answerOf(c, e.id, q.id)!; return { key: e.id, label: expertName(c, e.id), sub: `${pct(p.weights[e.id])} weight`, lo: a[0], mid: a[1], hi: a[2], value: withUnit(a[1], q.unit), tone: 'judge' as const, dim: p.weights[e.id] < 0.005 }; }),
              { key: 'pool', label: 'Pooled', lo: t[0], mid: t[1], hi: t[2], value: withUnit(t[1], q.unit), tone: 'ink' as const }]} />
          </Exhibit>
        </div>
        <aside>
          <Advanced label="Change how views are combined">
            <fieldset class="rules">
              <legend>How to combine them</legend>
              {(Object.keys(RULE_NAMES) as RuleKind[]).map((k) => (
                <label class="choice"><input type="radio" name="rule" checked={c.rule.kind === k} disabled={(k === 'performance' || k === 'item') && !seedsOf(c).length} onChange={() => setRule(k)} /><span><b>{RULE_NAMES[k]}</b><small>{RULE_TEXT[k]}</small></span></label>
              ))}
            </fieldset>
            {c.rule.kind === 'own' && (
              <div class="own">
                {c.experts.map((e) => <Field label={expertName(c, e.id)}>{(a) => <input {...a} inputMode="decimal" value={draft.w[e.id] ?? String(c.rule.own[e.id] ?? 0)} onInput={(x) => setDraft({ w: { ...draft.w, [e.id]: x.currentTarget.value } })} />}</Field>)}
                <Field label="Why these weights?" error={err}>{(a) => <textarea {...a} rows={3} maxLength={600} value={draft.reason} onInput={(x) => setDraft({ reason: x.currentTarget.value })} />}</Field>
                <button type="button" class="btn" onClick={saveOwn}>Save weights</button>
              </div>
            )}
            {h && c.rule.kind !== 'equal' && (
              <div class={h.ratio <= 1 ? 'verdict' : 'verdict caution'}>
                <b>{h.ratio <= 1 ? 'Weighting earns its place' : 'Weighting has not earned its place'}</b>
                <p>We hid each seed question in turn and forecast it from the rest. This rule’s error was {pct(h.ratio)} of the plain average’s.</p>
              </div>
            )}
          </Advanced>
        </aside>
      </div>
    </>
  );
}
const ROLE = { freq: 'How often', q90: '1-in-10 loss', q99: '1-in-100 loss', other: 'Other' };

function Room({ c }: { c: Case }) {
  const reading = readRoom(c);
  if (!reading.length) return <Empty title="One round so far" text="Ask the target questions twice: once alone, once after the discussion. This page then shows who moved, and toward whom." action="Collect a second round" onGo={() => go('panel', 'answers')} />;
  const followed = reading.reduce((s, x) => s + x.followed, 0), moved = reading.reduce((s, x) => s + x.moved, 0);
  const share = moved ? followed / moved : 0;
  const narrowed = reading.filter((x) => x.spreadAfter < x.spreadBefore).length;
  return (
    <>
      <header class="lede">
        <h1>{!c.lead ? 'How the room moved' : share > 0.6 ? <>The room moved <em>toward its lead</em></> : 'The room kept its own mind'}</h1>
        <p>{c.lead ? `After the discussion, ${followed} of ${moved} answers had shifted toward ${expertName(c, c.lead)}’s first view. ` : ''}Opinions drew closer on {narrowed} of {reading.length} questions. Agreement after a conversation is not evidence. {c.lead && share > 0.6 ? 'Next time, let the lead speak last.' : ''}</p>
      </header>
      <div class="cols">
        {reading.map((x, i) => (
          <Exhibit n={i + 3} title={ROLE[x.q.role ?? 'other']}
            guide={<><p>The hollow dot is a person’s first answer, and the solid dot is their answer after the discussion. The dashed line is the lead’s first view.</p><p>If most dots slide toward the dashed line, ask whether they heard an argument or a rank.</p></>}
            table={{ head: ['Panellist', 'Alone', 'After discussion', 'Share of the gap to the lead closed'], rows: x.moves.map((m) => [expertName(c, m.expert), withUnit(m.before, x.q.unit), withUnit(m.after, x.q.unit), m.towardLead === null ? '–' : pct(Math.max(0, m.towardLead))]) }}>
            <RangeRows scale={x.q.scale} fmt={(v) => withUnit(v, x.q.unit)} mark={c.lead ? c.answers[c.lead]?.[x.q.id]?.r1?.[1] : undefined} markLabel={c.lead ? `${expertName(c, c.lead)}’s first view` : undefined}
              rows={x.moves.map((m) => ({ key: m.expert, label: expertName(c, m.expert), lo: Math.min(m.before, m.after), hi: Math.max(m.before, m.after), mid: m.after, before: m.before, value: withUnit(m.after, x.q.unit), range: `was ${withUnit(m.before, x.q.unit)}`, tone: 'judge' as const }))} />
          </Exhibit>
        ))}
      </div>
    </>
  );
}

function Questions({ c }: { c: Case }) {
  const [edit, setEdit] = useState<Question | null>(null);
  const seeds = c.questions.filter((q) => q.kind === 'seed');
  const row = (q: Question) => (
    <li>
      <div><p>{q.text}</p><small>{q.kind === 'seed' ? <>Known answer: <b>{q.truth === undefined ? 'not entered' : withUnit(q.truth, q.unit)}</b>. {q.source}</> : ROLE[q.role ?? 'other'] === 'Other' ? 'Not used in the price' : `Feeds the price: ${ROLE[q.role!].toLowerCase()}`}</small></div>
      <button type="button" class="link" aria-label={`Edit: ${q.text}`} onClick={() => setEdit(q)}>Edit</button>
    </li>
  );
  return (
    <>
      <header class="lede">
        <h1>{seeds.length ? <><em>{seeds.length}</em> questions to test the panel, {targetsOf(c).length} to price with</> : 'Start with questions you can check'}</h1>
        <p>Good seed questions sit close to the real problem, have an answer you already hold, and cannot be recalled from memory.</p>
      </header>
      <div class="split even">
        <section><div class="sec-head"><h2>Target questions</h2></div><ul class="rows">{targetsOf(c).map(row)}</ul>
          <Fold label="Two useful sources of seed questions"><p>Past pricing assumptions whose outcomes you now know, such as a 2021 trend pick or an ultimate from 24 months. And claims facts from your own book that nobody has memorised.</p></Fold></section>
        <section><div class="sec-head"><h2>Seed questions</h2><button type="button" class="btn" onClick={() => setEdit({ id: uid('q'), kind: 'seed', text: '', unit: '$m', scale: 'log' })}>Add a question</button></div>{seeds.length ? <ul class="rows">{seeds.map(row)}</ul> : <p class="hint">None yet. Ten gives a usable score, and more is better.</p>}</section>
      </div>
      {edit && <QuestionForm key={edit.id} q={edit} c={c} onClose={() => setEdit(null)} />}
    </>
  );
}

function QuestionForm({ q, c, onClose }: { q: Question; c: Case; onClose: () => void }) {
  const isNew = !c.questions.some((x) => x.id === q.id);
  const [d, set, clear] = useDraft(isNew ? `new-q-${c.id}` : `q-${c.id}-${q.id}`, { text: q.text, unit: q.unit, scale: q.scale as string, truth: q.truth === undefined ? '' : String(q.truth), source: q.source ?? '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const save = () => {
    const truth = parseNum(d.truth);
    const e: Record<string, string> = {};
    if (!d.text.trim()) e.text = 'Write the question.';
    if (q.kind === 'seed' && Number.isNaN(truth)) e.truth = 'Enter the known answer as a number.';
    else if (q.kind === 'seed' && d.scale === 'log' && truth <= 0) e.truth = 'On a ratio scale the answer must be above zero.';
    const clash = c.experts.some((x) => Object.values(c.answers[x.id]?.[q.id] ?? {}).some((t: Triple) => t[0] <= 0));
    if (d.scale === 'log' && clash) e.scale = 'Someone has already given an answer at or below zero.';
    setErr(e);
    if (Object.keys(e).length) return;
    const next: Question = { ...q, text: d.text.trim(), unit: d.unit.trim(), scale: d.scale as Question['scale'], ...(q.kind === 'seed' ? { truth, source: d.source.trim() } : {}) };
    changeCase((x) => { const i = x.questions.findIndex((y) => y.id === q.id); if (i < 0) x.questions.unshift(next); else x.questions[i] = next; },
      { log: [isNew ? `Seed question added: ${next.text}` : `Question changed: ${next.text}`, ''] });
    clear(); onClose();
  };
  return (
    <Drawer title={isNew ? 'Add a seed question' : 'Edit question'} onClose={onClose}>
      <Field label="Question" error={err.text}>{(a) => <textarea {...a} rows={3} maxLength={600} value={d.text} onInput={(e) => set({ text: e.currentTarget.value })} />}</Field>
      <Field label="Unit" hint="For example $m, %, years or claims">{(a) => <input {...a} maxLength={24} value={d.unit} disabled={q.role === 'q90' || q.role === 'q99'} onInput={(e) => set({ unit: e.currentTarget.value })} />}</Field>
      <Field label="How people think about it" error={err.scale}>{(a) => <select {...a} value={d.scale} disabled={q.kind === 'target' && q.role !== 'other'} onChange={(e) => set({ scale: e.currentTarget.value })}><option value="log">In ratios: “half as much, twice as much”</option><option value="linear">In steps: “five more, five fewer”</option></select>}</Field>
      {q.kind === 'seed' && <>
        <Field label="Known answer" error={err.truth}>{(a) => <input {...a} inputMode="decimal" value={d.truth} onInput={(e) => set({ truth: e.currentTarget.value })} />}</Field>
        <Field label="Where the answer comes from">{(a) => <input {...a} maxLength={600} value={d.source} onInput={(e) => set({ source: e.currentTarget.value })} />}</Field>
      </>}
      <div class="actions">
        <button type="button" class="btn primary" onClick={save}>{isNew ? 'Add question' : 'Save question'}</button>
        {!isNew && q.kind === 'seed' && <button type="button" class="btn quiet" onClick={() => { changeCase((x) => { x.questions = x.questions.filter((y) => y.id !== q.id); for (const a of Object.values(x.answers)) delete a[q.id]; }, { log: [`Seed question removed: ${q.text}`, ''], undo: 'Question removed.' }); clear(); onClose(); }}>Remove</button>}
      </div>
    </Drawer>
  );
}

function AnswersStep({ c }: { c: Case }) {
  const [who, setWho] = useState(c.experts[0]?.id ?? '');
  const [round, setRound] = useState<1 | 2>(1);
  const [adding, setAdding] = useState(false);
  const [report, setReport] = useState<AnswerImport | null>(null);
  const e = c.experts.find((x) => x.id === who) ?? c.experts[0];
  useEffect(() => { if (e && e.id !== who) setWho(e.id); }, [e?.id]);

  const files = async (fs: File[]) => {
    let cur = activeCase();
    const all: AnswerImport = { case: cur, accepted: 0, rejected: [], added: [] };
    for (const f of fs) {
      try {
        if (f.size > MAX_BYTES) throw new ImportError('The file is larger than 5 MB.');
        if (!/\.(json|csv)$/i.test(f.name)) throw new ImportError('Use a .json answer file or a .csv table.');
        const text = await f.text();
        const r = /\.csv$/i.test(f.name) ? importAnswersCsv(cur, text) : importSheet(cur, JSON.parse(text));
        cur = r.case; all.accepted += r.accepted; all.rejected.push(...r.rejected); all.added.push(...r.added);
      } catch (x) { all.rejected.push(`${f.name}: ${x instanceof ImportError ? x.message : 'The file could not be read.'}`); }
    }
    if (all.accepted) change((w) => { w.cases = w.cases.map((k) => (k.id === cur.id ? { ...cur, log: [...cur.log, { at: new Date().toISOString(), what: `Imported ${all.accepted} answers from ${fs.length} file${fs.length > 1 ? 's' : ''}`, why: '' }] } : k)); }, `${all.accepted} answers imported.`);
    setReport(all);
  };
  const sheet = () => { download(`panel-questions-round-${round}.html`, sheetHtml(c, round, { js: SHEET_JS, css: SHEET_CSS, jsHash: SHEET_HASHES.js, cssHash: SHEET_HASHES.css }), 'text/html'); say('Saved the answer sheet. Send that one file to each panellist.'); };
  const done = (id: string) => c.questions.filter((q) => answerOf(c, id, q.id)).length;
  return (
    <>
      <header class="lede">
        <h1>{c.experts.length ? <>Collect answers <em>before</em> the discussion</> : 'Who is on the panel?'}</h1>
        <p>Send everyone the answer sheet. It is one small file that opens in any browser and shows no known answers. Then load the files they send back.</p>
        <div class="actions">
          <button type="button" class="btn primary" onClick={sheet} disabled={!c.questions.length}>Make the answer sheet</button>
          <FileButton label="Load replies" accept=".json,.csv" onFile={files} />
          <span class="seg" role="group" aria-label="Round"><button type="button" aria-pressed={round === 1} onClick={() => setRound(1)}>Round one, alone</button><button type="button" aria-pressed={round === 2} onClick={() => setRound(2)}>Round two, after talking</button></span>
        </div>
        <button type="button" class="link" onClick={() => download(`${slug(c.title)}-answers.csv`, answersTemplate(c), 'text/csv')}>Download the answers as a CSV table instead</button>
      </header>
      {report && (
        <section class={report.rejected.length ? 'verdict caution' : 'verdict'} role="status">
          <b>{report.accepted} answers loaded{report.added.length ? `, and ${list(report.added)} joined the panel` : ''}</b>
          {report.rejected.length > 0 && <><p>{report.rejected.length} could not be used:</p><ul>{report.rejected.slice(0, 8).map((x) => <li>{x}</li>)}</ul>{report.rejected.length > 8 && <p>And {report.rejected.length - 8} more.</p>}</>}
          <button type="button" class="link" onClick={() => setReport(null)}>Dismiss</button>
        </section>
      )}
      <div class="split people">
        <section>
          <div class="sec-head"><h2>Panel</h2><button type="button" class="btn" onClick={() => setAdding(true)}>Add a person</button></div>
          <ul class="picker">{c.experts.map((x) => <li><button type="button" aria-pressed={x.id === e?.id} onClick={() => setWho(x.id)}><b>{expertName(c, x.id)}</b><small>{expertRole(c, x.id)}{x.id === c.lead ? ' · lead' : ''}</small><span>{done(x.id)} of {c.questions.length}</span></button></li>)}</ul>
          {c.experts.length > 0 && <label class="check"><input type="checkbox" checked={c.hideNames} onChange={(x) => { const v = x.currentTarget.checked; changeCase((k) => { k.hideNames = v; }); }} /> Hide names on screen and in the brief, audit trail and workbook</label>}
        </section>
        {e && <section><AnswerForm key={`${c.id}-${e.id}-${round}`} c={c} id={e.id} round={round} onRemoved={() => setWho('')} /></section>}
      </div>
      {adding && <PersonForm c={c} onClose={(id) => { setAdding(false); if (id) setWho(id); }} />}
    </>
  );
}

function PersonForm({ c, onClose }: { c: Case; onClose: (id?: string) => void }) {
  const [d, set, clear] = useDraft(`person-${c.id}`, { name: '', role: '' });
  const [err, setErr] = useState('');
  const save = () => {
    const name = d.name.trim();
    if (!name) return setErr('Enter a name.');
    if (c.experts.some((e) => e.name.toLowerCase() === name.toLowerCase())) return setErr('Someone with that name is already on the panel.');
    const id = uid('e');
    changeCase((x) => { x.experts.push({ id, name, role: d.role.trim() }); });
    clear(); onClose(id);
  };
  return (
    <Drawer title="Add a person" onClose={() => onClose()}>
      <Field label="Name" error={err}>{(a) => <input {...a} maxLength={80} value={d.name} onInput={(e) => set({ name: e.currentTarget.value })} />}</Field>
      <Field label="Role">{(a) => <input {...a} maxLength={80} value={d.role} onInput={(e) => set({ role: e.currentTarget.value })} />}</Field>
      <button type="button" class="btn primary" onClick={save}>Add to panel</button>
    </Drawer>
  );
}

function AnswerForm({ c, id, round, onRemoved }: { c: Case; id: string; round: 1 | 2; onRemoved: () => void }) {
  const qs = c.questions.filter((q) => round === 1 || q.kind === 'target').sort((a, b) => Number(a.kind === 'seed') - Number(b.kind === 'seed'));
  const slot = round === 2 ? 'r2' : 'r1';
  const from = (q: Question) => (c.answers[id]?.[q.id]?.[slot] ?? []).map(String);
  const [v, setV] = useState<Record<string, string[]>>(() => Object.fromEntries(qs.map((q) => [q.id, from(q).length ? from(q) : ['', '', '']])));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const commit = (q: Question) => {
    const r = tripleError(v[q.id], q.scale);
    setErrs((o) => ({ ...o, [q.id]: r.error }));
    if (r.error || JSON.stringify(r.triple ?? []) === JSON.stringify(c.answers[id]?.[q.id]?.[slot] ?? [])) return;
    changeCase((x) => { const a = ((x.answers[id] ??= {})[q.id] ??= {}); if (r.triple) a[slot] = r.triple; else delete a[slot]; }, { log: [`${expertName(c, id)}, round ${round}: ${r.triple ? r.triple.map((n) => withUnit(n, q.unit)).join(', ') : 'answer cleared'} for “${q.text.slice(0, 80)}”`, 'Typed in directly'] });
  };
  return (
    <>
      <div class="sec-head"><h2>{expertName(c, id)}</h2>
        <span class="tools">
          <button type="button" class="link" onClick={() => changeCase((x) => { x.lead = x.lead === id ? null : id; })}>{c.lead === id ? 'No longer lead' : 'Mark as lead'}</button>
          <button type="button" class="link" onClick={() => { changeCase((x) => { x.experts = x.experts.filter((y) => y.id !== id); delete x.answers[id]; delete x.rule.own[id]; if (x.lead === id) x.lead = null; }, { log: ['A panellist was removed', ''], undo: `${expertName(c, id)} removed.` }); onRemoved(); }}>Remove</button>
        </span></div>
      <p class="hint">Three numbers for each. Saved as you leave each row.</p>
      <ul class="rows answers">
        {qs.map((q) => (
          <li onFocusOut={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) commit(q); }}>
            <p>{q.text}</p>
            <TripleInputs compact label={q.text} unit={q.unit} value={v[q.id]} error={errs[q.id]} onInput={(n) => setV((o) => ({ ...o, [q.id]: n }))} onEnter={() => commit(q)} />
          </li>
        ))}
      </ul>
    </>
  );
}
