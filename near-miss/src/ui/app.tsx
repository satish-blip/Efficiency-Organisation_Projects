import { type ComponentChildren, Component, render } from 'preact';
import { useState } from 'preact/hooks';
import { ImportError, MAX_BYTES, parseCase } from '../core/io.ts';
import { type Case, uid } from '../core/model.ts';
import { PRESETS } from '../core/presets.ts';
import { BookScreen } from './book.tsx';
import { ExhibitScreen } from './exhibit.tsx';
import { Drawer, FileButton } from './kit.tsx';
import { MethodScreen } from './method.tsx';
import { MissesScreen } from './misses.tsx';
import { RecordScreen } from './record.tsx';
import { StormScreen } from './storm.tsx';
import { activeCase, change, DESIGNS, dismiss, download, fresh, getState, go, readWorkspace, say, setDesign, setMinimal, setMode, slug, undoLast, useBreakers, useResult, useStore } from './store.ts';

const NAV = [['storm', 'Storm'], ['misses', 'Nearest misses'], ['record', 'Record'], ['exhibit', 'Exhibit'], ['book', 'Book'], ['method', 'Method']] as const;

class Guard extends Component<{ children: ComponentChildren; k: string }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidUpdate(p: { k: string }) { if (p.k !== this.props.k && this.state.bad) this.setState({ bad: false }); }
  render() {
    return this.state.bad ? <section class="empty"><h1>This page hit a problem</h1><p>Your work is safe in this browser. Save a backup from Settings, then reload.</p><button type="button" class="btn primary" onClick={() => location.reload()}>Reload</button></section> : this.props.children;
  }
}

function CaseScreen({ c, screen }: { c: Case; screen: string }) {
  const { minimal } = useStore();
  const { res, busy, failed } = useResult(c), blank = c.kind === 'book' && !c.locs.length;
  const { list } = useBreakers(c, res, busy || blank || !['misses', 'exhibit'].includes(screen));
  if (screen === 'book') return <BookScreen c={c} blank={blank} minimal={minimal} />;
  if (blank) return <section class="empty"><h1>This case has no locations yet</h1><p>Paste a schedule and the storms will have something to hit.</p><button type="button" class="btn primary" onClick={() => go('book')}>Add a schedule</button></section>;
  if (failed && !res) return <section class="empty"><h1>These inputs could not be run</h1><p>Undo your last change, or check the schedule on the Book page.</p></section>;
  if (!res) return <section class="waiting" role="status"><h1>Rewinding every hurricane since {c.from}</h1><p class="working">Each one gets hundreds of siblings. This takes a few seconds.</p></section>;
  return (
    <div class={busy ? 'stale' : ''} aria-busy={busy}>
      {screen === 'misses' ? <MissesScreen c={c} res={res} list={list} /> : screen === 'record' ? <RecordScreen c={c} res={res} /> : screen === 'exhibit' ? <ExhibitScreen c={c} res={res} list={list} /> : screen === 'method' ? <MethodScreen c={c} res={res} busy={busy} /> : <StormScreen c={c} res={res} />}
    </div>
  );
}

function App() {
  const s = useStore();
  const [panel, setPanel] = useState<'settings' | 'cases' | null>(null), [menu, setMenu] = useState(false);
  const screen = NAV.some(([k]) => k === s.screen) ? s.screen : 'storm', c = activeCase(s.ws);
  return (
    <>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')!.focus(); }}>Skip to content</a>
      <header class="top">
        <a class="brand" href="#/storm" aria-label="Near Miss, home"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M3 25C4 16 8 10 14 2" /><path class="near" d="M9 25C10 16 15 10 23 4" /></svg>Near Miss</a>
        <button type="button" class="btn quiet menu-btn" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>Menu</button>
        <nav id="nav" class={menu ? 'open' : ''} aria-label="Main">{NAV.map(([k, n]) => <a class={k === 'book' ? 'gap' : ''} href={`#/${k}`} aria-current={k === screen ? 'page' : undefined} onClick={() => setMenu(false)}>{n}</a>)}</nav>
        <div class="top-tools">
          <button type="button" class="btn quiet" aria-pressed={s.minimal} title="Alt+M" onClick={() => setMinimal(!s.minimal)}>Minimal{s.minimal && <span class="on">&nbsp;on</span>}</button>
          <button type="button" class="btn quiet" onClick={() => setPanel('settings')}>Settings</button>
        </div>
      </header>
      <div class="case-bar">
        <label class="sr" for="case-pick">Case</label>
        <select id="case-pick" value={s.ws.active} onChange={(e) => { const v = e.currentTarget.value; change((w) => { w.active = v; w.storm = ''; }); }}>{s.ws.cases.map((x) => <option value={x.id}>{x.name || 'Untitled'}</option>)}</select>
        <button type="button" class="link" onClick={() => setPanel('cases')}>Manage cases</button>
        {c.example && c.kind === 'book' && <span class="tag">Invented schedule, real storms. Wind only.</span>}
        {!(c.example && c.kind === 'book') && <span class="tag">Wind only. Not a technical price.</span>}
        <span class="saved" role="status">{s.saving === 'blocked' ? 'Not saved: this browser is blocking storage' : s.saving === 'saving' ? 'Saving…' : 'Saved'}</span>
      </div>
      <main id="main" tabIndex={-1} class={`screen-${screen}`}><Guard k={`${screen}${s.ws.active}`}><CaseScreen key={s.ws.active} c={c} screen={screen} /></Guard></main>
      <div class="undo" role="status" hidden={!s.undo && !s.notice}>
        {(s.undo || s.notice) && <><span>{s.undo?.label ?? s.notice}</span>{s.undo && <button type="button" class="btn" onClick={undoLast}>Undo</button>}<button type="button" class="btn quiet" onClick={dismiss}>Dismiss</button></>}
      </div>
      {panel === 'settings' && <Settings onClose={() => setPanel(null)} />}
      {panel === 'cases' && <Cases onClose={() => setPanel(null)} />}
    </>
  );
}

const readText = async (f: File): Promise<string> => {
  if (!/\.json$/i.test(f.name)) throw new ImportError('Choose a .json file saved by Near Miss.');
  if (f.size > MAX_BYTES * 2) throw new ImportError('This file is too large.');
  return f.text();
};

function Settings({ onClose }: { onClose: () => void }) {
  const s = useStore(), [err, setErr] = useState('');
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
          <button type="button" class="btn" onClick={() => download(`near-miss-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(getState().ws, null, 1), 'application/json')}>Save a backup</button>
          <FileButton label="Restore a backup" accept=".json" onFile={async ([f]) => { try { const w = readWorkspace(JSON.parse(await readText(f))); change((x) => { Object.assign(x, w); }, 'Backup restored.'); onClose(); } catch (e) { setErr(e instanceof ImportError ? e.message : 'This is not a Near Miss backup.'); } }} />
          <button type="button" class="btn quiet" onClick={() => { change((w) => { Object.assign(w, fresh()); }, 'Everything was reset to the examples.'); onClose(); }}>Reset everything</button>
        </div>
        {err && <p class="err" role="alert">{err}</p>}
      </fieldset>
    </Drawer>
  );
}

function Cases({ onClose }: { onClose: () => void }) {
  const { ws } = useStore(), c = activeCase(ws), [err, setErr] = useState('');
  const add = (x: Case, to: string) => { change((w) => { w.cases.push(x); w.active = x.id; w.storm = ''; }); go(to); onClose(); };
  const missing = PRESETS.filter((p) => !ws.cases.some((x) => x.id === p.id));
  const free = (n: string) => { let t = n, i = 2; while (ws.cases.some((x) => x.name === t)) t = `${n} ${i++}`; return t; };
  return (
    <Drawer title="Cases" onClose={onClose}>
      <p class="big">{c.name}</p>
      <div class="actions">
        <button type="button" class="btn" onClick={() => download(`${slug(c.name)}.json`, JSON.stringify(c, null, 1), 'application/json')}>Save as a file</button>
        <button type="button" class="btn" onClick={() => add({ ...structuredClone(c), id: uid(), name: free(`${c.name.slice(0, 70)} copy`), example: false, log: [] }, 'book')}>Copy</button>
        <button type="button" class="btn quiet" disabled={ws.cases.length < 2} onClick={() => { change((w) => { w.cases = w.cases.filter((x) => x.id !== c.id); w.active = w.cases[0].id; w.storm = ''; }, `“${c.name}” was removed.`); onClose(); }}>Remove</button>
      </div>
      <h3>Start another</h3>
      <div class="actions">
        <button type="button" class="btn primary" onClick={() => add({ ...structuredClone(PRESETS[0]), id: uid(), name: free('New case'), about: '', example: false, locs: [], attach: 25, limit: 25 }, 'book')}>New case from a schedule</button>
        <FileButton label="Open a case file" accept=".json" onFile={async ([f]) => { try { const x = parseCase(await readText(f)); x.name = free(x.name); add(x, 'storm'); say('Case opened.'); } catch (e) { setErr(e instanceof ImportError ? e.message : 'That file could not be read.'); } }} />
      </div>
      {missing.length > 0 && <><h3>Bring back an example</h3><div class="actions">{missing.map((p) => <button type="button" class="btn" onClick={() => add(structuredClone(p), 'storm')}>{p.name}</button>)}</div></>}
      {err && <p class="err" role="alert">{err}</p>}
    </Drawer>
  );
}

render(<App />, document.getElementById('app')!);
