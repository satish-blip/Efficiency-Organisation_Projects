import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { FAB } from '../core/fours.ts';
import { find, getState, openCard, set, start, still, useStore, type View } from './store.ts';
import { Stage } from './stage.tsx';
import { Arena } from './arena.tsx';
import { Both } from './both.tsx';
import { Cards } from './cards.tsx';
import { Eras } from './eras.tsx';
import { Board } from './board.tsx';
import { Method } from './method.tsx';
import { Drawer } from './drawer.tsx';

const NAV: [View, string][] = [['compare', 'Compare'], ['card', 'Cards'], ['eras', 'Eras'], ['board', 'All-time'], ['method', 'Method']];
function App() {
  const { view, minimal, mode } = useStore();
  useEffect(() => { document.title = view === 'home' ? 'Level Pitch' : `${NAV.find((n) => n[0] === (view === 'both' ? 'compare' : view))![1]} | Level Pitch`; }, [view]);
  const at = /^#\/(\w+)/.exec(location.hash)?.[1] ?? 'home', here = at === 'both' ? 'compare' : at; // the address decides which tab is lit
  return (
    <div class={`shell v-${view}`}>
      <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main')!; m.tabIndex = -1; m.focus(); }}>Skip to the content</a>
      <header class="hbar">
        <button type="button" class="brand" onClick={() => set({ view: 'home' }, 'push')}>Level Pitch</button>
        <nav aria-label="Sections">{NAV.map(([v, t]) => <button type="button" aria-current={v === here ? 'page' : undefined} onClick={() => (v === 'card' ? openCard(getState().card.length ? getState().card : FAB.map((n) => find(n).id), getState().card.length ? getState().show : 'bat') : set({ view: v }, 'push'))}>{t}</button>)}</nav>
        <div class="tog">
          <button type="button" aria-label={mode === 'dark' ? 'Switch to day match (light)' : 'Switch to floodlights (dark)'} onClick={() => set({ mode: mode === 'dark' ? 'light' : 'dark' })}>{mode === 'dark' ? 'Day' : 'Night'}</button>
          <button type="button" aria-pressed={minimal} title="Summary view: hides the deep-dive panels and all motion (Alt+M)" onClick={() => set({ minimal: !minimal })}>Summary</button>
        </div>
      </header>
      {view === 'home' ? <Stage /> : view === 'compare' ? <Arena /> : view === 'both' ? <Both /> : view === 'card' ? <Cards /> : view === 'eras' ? <Eras /> : view === 'board' ? <Board /> : <Method />}
      {view !== 'home' && <footer><p>Data: Cricsheet and public scorecards, men’s internationals to 21 December 2026. Runs entirely in your browser.</p><button type="button" class="link" onClick={() => scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' })}>Back to the top</button></footer>}
      <Drawer />
    </div>
  );
}
addEventListener('keydown', (e) => { if (e.altKey && e.code === 'KeyM' && !(e.target as Element).closest?.('input[type=text],textarea')) { e.preventDefault(); set({ minimal: !getState().minimal }); } });
const root = document.getElementById('app')!;
render(<p class="boot">Reading 11,857 scorecards</p>, root);
start().then(() => render(<App />, root)).catch((e: unknown) => { root.textContent = `Level Pitch could not start in this browser. ${String(e)}`; });
