import { render, Component, type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { activeCase, change, changeCase, DESIGNS, dismiss, download, getState, go, say, setDesign, setMinimal, setMode, slug, undoLast, useResult, useStore } from './store.ts';
import { blankCase, casualty, defaultWorkspace, gulf } from '../core/presets.ts';
import { ImportError, MAX_BYTES, readCase, readWorkspace } from '../core/io.ts';
import { uid } from '../core/model.ts';
import { Drawer, Field, FileButton } from './kit.tsx';
import { BriefScreen } from './brief.tsx';
import { PanelScreen } from './panel.tsx';
import { TailScreen } from './tail.tsx';
import { PractiseScreen } from './practise.tsx';
import { LedgerScreen } from './ledger.tsx';
import { MethodScreen } from './method.tsx';

const NAV = [['brief', 'Brief'], ['panel', 'Panel'], ['tail', 'Tail'], ['method', 'Method'], ['practise', 'Practise'], ['ledger', 'Ledger']] as const;
const ON_CASE = ['brief', 'panel', 'tail', 'method'];

class Guard extends Component<{ children: ComponentChildren; k: string }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidUpdate(p: { k: string }) { if (p.k !== this.props.k && this.state.bad) this.setState({ bad: false }); }
  render() {
    return this.state.bad ? <section class="empty"><h1>This page hit a problem</h1><p>Your work is safe in this browser. Save a backup from Settings, then reload.</p><button type="button" class="btn primary" onClick={() => location.reload()}>Reload</button></section> : this.props.children;
  }
}

function CaseScreen({ screen, sub }: { screen: string; sub: string }) {
  const { ws } = useStore();
  const c = activeCase(ws);
  const { result, busy, failed } = useResult(c);
  if (failed && !result) return <section class="empty"><h1>These inputs could not be priced</h1><p>Undo your last change, or check the layer and the losses on the Tail page.</p></section>;
  if (!result) return <p class="working" role="status">Working through the numbers…</p>;
  return (
    <div class={busy ? 'stale' : ''} aria-busy={busy}>
      {screen === 'panel' ? <PanelScreen c={c} r={result} sub={sub} /> : screen === 'tail' ? <TailScreen c={c} r={result} /> : screen === 'method' ? <MethodScreen c={c} r={result} /> : <BriefScreen c={c} r={result} />}
    </div>
  );
}

function App() {
  const s = useStore();
  const [panel, setPanel] = useState<'settings' | 'cases' | null>(null);
  const [menu, setMenu] = useState(false);
  const screen = NAV.some(([k]) => k === s.screen) ? s.screen : 'brief';
  const c = activeCase(s.ws);
  return (
    <>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')!.focus(); }}>Skip to content</a>
      <header class="top">
        <a class="brand" href="#/brief" aria-label="Plumbline, home"><svg width="14" height="26" viewBox="0 0 14 26" aria-hidden="true"><path d="M7 0v15" /><path class="bob" d="M7 13l4.5 5L7 26l-4.5-8z" /></svg>Plumbline</a>
        <button type="button" class="btn quiet menu-btn" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>Menu</button>
        <nav id="nav" class={menu ? 'open' : ''} aria-label="Main">{NAV.map(([k, n]) => <a class={k === 'practise' ? 'gap' : ''} href={`#/${k}`} aria-current={k === screen ? 'page' : undefined} onClick={() => setMenu(false)}>{n}</a>)}</nav>
        <div class="top-tools">
          <button type="button" class="btn quiet" aria-pressed={s.minimal} title="Alt+M" onClick={() => setMinimal(!s.minimal)}>Minimal{s.minimal && <span class="on">&nbsp;on</span>}</button>
          <button type="button" class="btn quiet" onClick={() => setPanel('settings')}>Settings</button>
        </div>
      </header>
      {ON_CASE.includes(screen) && (
        <div class="case-bar">
          <label class="sr" for="case-pick">Case</label>
          <select id="case-pick" value={s.ws.active} onChange={(e) => { const v = e.currentTarget.value; change((w) => { w.active = v; }); }}>{s.ws.cases.map((x) => <option value={x.id}>{x.title}</option>)}</select>
          <button type="button" class="link" onClick={() => setPanel('cases')}>Manage cases</button>
          {c.illustrative && <span class="tag">Worked example. The account, people and answers are invented.</span>}
          <span class="saved" role="status">{s.saving === 'blocked' ? 'Not saved: this browser is blocking storage' : s.saving === 'saving' ? 'Saving…' : 'Saved'}</span>
        </div>
      )}
      <main id="main" tabIndex={-1} class={`screen-${screen}`}>
        <Guard k={`${screen}${s.sub}${s.ws.active}`}>{screen === 'practise' ? <PractiseScreen /> : screen === 'ledger' ? <LedgerScreen /> : <CaseScreen key={s.ws.active} screen={screen} sub={s.sub} />}</Guard>
      </main>
      <div class="undo" role="status" hidden={!s.undo && !s.notice}>
        {(s.undo || s.notice) && <><span>{s.undo?.label ?? s.notice}</span>{s.undo && <button type="button" class="btn" onClick={undoLast}>Undo</button>}<button type="button" class="btn quiet" onClick={dismiss}>Dismiss</button></>}
      </div>
      {panel === 'settings' && <Settings onClose={() => setPanel(null)} />}
      {panel === 'cases' && <Cases onClose={() => setPanel(null)} />}
    </>
  );
}

const readJson = async (f: File): Promise<unknown> => {
  if (!/\.json$/i.test(f.name)) throw new ImportError('Choose a .json file saved by Plumbline.');
  if (f.size > MAX_BYTES) throw new ImportError('The file is larger than 5 MB.');
  try { return JSON.parse(await f.text()); } catch { throw new ImportError('The file is damaged or is not JSON.'); }
};

function Settings({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [err, setErr] = useState('');
  return (
    <Drawer title="Settings" onClose={onClose}>
      <fieldset class="rules"><legend>Design</legend>
        {DESIGNS.map(([k, n]) => <label class="choice"><input type="radio" name="design" checked={s.design === k} onChange={() => setDesign(k)} /><span class="swatch" data-design={k} data-mode={document.documentElement.dataset.mode}><i /><i /><i /><i /></span><span><b>{n}</b></span></label>)}
        {s.minimal && <p class="hint">Minimalistic Mode uses its own calm palette. Your choice returns when you turn it off.</p>}
      </fieldset>
      <fieldset class="rules"><legend>Light or dark</legend><div class="seg">{[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']].map(([k, n]) => <button type="button" aria-pressed={s.mode === k} onClick={() => setMode(k)}>{n}</button>)}</div></fieldset>
      <fieldset class="rules"><legend>Focus</legend><label class="check"><input type="checkbox" checked={s.minimal} onChange={(e) => setMinimal(e.currentTarget.checked)} /> Minimalistic Mode <kbd>Alt+M</kbd></label></fieldset>
      <fieldset class="rules"><legend>Your data</legend>
        <p class="hint">Everything is stored in this browser and nowhere else. Save a backup before you clear your browsing data or change computer.</p>
        <div class="actions">
          <button type="button" class="btn" onClick={() => download(`plumbline-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(getState().ws, null, 1), 'application/json')}>Save a backup</button>
          <FileButton label="Restore a backup" accept=".json" onFile={async ([f]) => { try { const w = readWorkspace(await readJson(f)); change((x) => { Object.assign(x, w); }, 'Backup restored.'); onClose(); } catch (e) { setErr(e instanceof ImportError ? e.message : 'That file could not be read.'); } }} />
          <button type="button" class="btn quiet" onClick={() => { change((w) => { Object.assign(w, defaultWorkspace()); }, 'Everything was reset to the worked examples.'); onClose(); }}>Reset everything</button>
        </div>
        {err && <p class="err" role="alert">{err}</p>}
      </fieldset>
    </Drawer>
  );
}

function Cases({ onClose }: { onClose: () => void }) {
  const { ws } = useStore();
  const c = activeCase(ws);
  const [err, setErr] = useState('');
  const add = (x: ReturnType<typeof blankCase>, to: string, sub = '') => { change((w) => { w.cases.push(x); w.active = x.id; }); go(to, sub); onClose(); };
  const missing = [gulf, casualty].filter((p) => !ws.cases.some((x) => x.id === p.id));
  return (
    <Drawer title="Cases" onClose={onClose}>
      <Field label="Title of this case">{(a) => <input {...a} maxLength={160} value={c.title} onInput={(e) => { const v = e.currentTarget.value; changeCase((x) => { x.title = v; }); }} />}</Field>
      <Field label="What is it about?">{(a) => <textarea {...a} rows={3} maxLength={600} value={c.synopsis} onInput={(e) => { const v = e.currentTarget.value; changeCase((x) => { x.synopsis = v; }); }} />}</Field>
      <div class="actions">
        <button type="button" class="btn" onClick={() => download(`${slug(c.title)}.json`, JSON.stringify(c, null, 1), 'application/json')}>Save as a file</button>
        <button type="button" class="btn quiet" disabled={ws.cases.length < 2} onClick={() => { change((w) => { w.cases = w.cases.filter((x) => x.id !== c.id); w.active = w.cases[0].id; }, `“${c.title}” was removed.`); onClose(); }}>Remove this case</button>
      </div>
      <h3>Start another</h3>
      <div class="actions">
        <button type="button" class="btn primary" onClick={() => add(blankCase(uid('c')), 'panel', 'questions')}>New blank case</button>
        <button type="button" class="btn" onClick={() => add({ ...structuredClone(c), id: uid('c'), title: `${c.title} (copy)`.slice(0, 160), log: [], decision: { value: null, reason: '', by: '', at: '' } }, 'brief')}>Copy this case</button>
        <FileButton label="Open a case file" accept=".json" onFile={async ([f]) => { try { const x = readCase(await readJson(f)); if (ws.cases.some((y) => y.id === x.id)) x.id = uid('c'); add(x, 'brief'); say('Case opened.'); } catch (e) { setErr(e instanceof ImportError ? e.message : 'That file could not be read.'); } }} />
        {missing.map((p) => <button type="button" class="btn" onClick={() => add(structuredClone(p), 'brief')}>Bring back “{p.title.split(',')[0]}”</button>)}
      </div>
      {err && <p class="err" role="alert">{err}</p>}
    </Drawer>
  );
}

render(<App />, document.getElementById('app')!);
