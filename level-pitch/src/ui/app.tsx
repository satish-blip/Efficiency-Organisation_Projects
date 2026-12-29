import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { getState, set, start, useStore, type View } from './store.ts';
import { Stage } from './stage.tsx';
import { Arena } from './arena.tsx';
import { Eras } from './eras.tsx';
import { Board } from './board.tsx';
import { Method } from './method.tsx';
import { Drawer } from './drawer.tsx';

const NAV: [View, string][] = [['compare', 'Compare'], ['eras', 'Eras'], ['board', 'All-time'], ['method', 'Method']];
function App() {
  const { view, minimal, mode } = useStore();
  useEffect(() => { document.title = view === 'home' ? 'Level Pitch' : `${NAV.find((n) => n[0] === view)![1]} | Level Pitch`; }, [view]);
  return (
    <div class={`shell v-${view}`}>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main')!; m.tabIndex = -1; m.focus(); }}>Skip to the content</a>
      <header class="hbar">
        <button type="button" class="brand" onClick={() => set({ view: 'home' }, 'push')}>Level Pitch</button>
        <nav aria-label="Sections">{NAV.map(([v, t]) => <button type="button" aria-current={v === view ? 'page' : undefined} onClick={() => set({ view: v }, 'push')}>{t}</button>)}</nav>
        <div class="tog">
          <button type="button" aria-label={mode === 'dark' ? 'Switch to day match (light)' : 'Switch to floodlights (dark)'} onClick={() => set({ mode: mode === 'dark' ? 'light' : 'dark' })}>{mode === 'dark' ? 'Day' : 'Night'}</button>
          <button type="button" aria-pressed={minimal} aria-label="Minimalistic mode" title="Alt+M" onClick={() => set({ minimal: !minimal })}>Calm</button>
        </div>
      </header>
      {view === 'home' ? <Stage /> : view === 'compare' ? <Arena /> : view === 'eras' ? <Eras /> : view === 'board' ? <Board /> : <Method />}
      {view !== 'home' && <footer><p>Data: Cricsheet and public scorecards, men’s internationals to 21 December 2026. Runs entirely in your browser.</p></footer>}
      <Drawer />
    </div>
  );
}
addEventListener('keydown', (e) => { if (e.altKey && e.code === 'KeyM' && !(e.target as Element).closest?.('input[type=text],textarea')) { e.preventDefault(); set({ minimal: !getState().minimal }); } });
const root = document.getElementById('app')!;
render(<p class="boot">Reading 11,219 scorecards</p>, root);
start().then(() => render(<App />, root)).catch((e: unknown) => { root.textContent = `Level Pitch could not start in this browser. ${String(e)}`; });
