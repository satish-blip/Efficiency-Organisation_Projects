/** The front stage: a row of match-ups you can drag, swipe or step through. Follows the carousel on satish-blip.github.io. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DEFAULTS, type Config } from '../core/config.ts';
import type { Fmt } from '../core/data.ts';
import { FAB } from '../core/fours.ts';
import { find, openBoth, openCard, pair, set, still, useStore, verdicts, type Kind } from './store.ts';
import { Art } from './charts.tsx';
import { Name } from './kit.tsx';
import { INFO, headline, num, shortNames, stat, digits } from './words.ts';
import { FMT_NAMES } from '../core/data.ts';
import type { Metric } from '../core/compare.ts';

interface Bout { cls: string; a: string; b: string; kind: Kind; fmt: Fmt; m: Metric; tab: string; line: string; art: 'burst' | 'skyline' | 'swing' | 'spiral' | 'wave' }
const BOUTS: Bout[] = [
  { cls: 'w-night', a: 'Sachin Tendulkar', b: 'Virat Kohli', kind: 'bat', fmt: 1, m: 'avg', tab: 'Tendulkar v Kohli', line: 'Around 1990, making about 230 batting first won three matches in four. Since 2023 it has won about half.', art: 'burst' },
  { cls: 'w-ember', a: 'Glenn McGrath', b: 'Jasprit Bumrah', kind: 'bowl', fmt: 0, m: 'avg', tab: 'McGrath v Bumrah', line: 'Raw figures favour Bumrah by a run and a half a wicket. Watch what the eras do to that.', art: 'swing' },
  { cls: 'w-rose', a: 'Donald Bradman', b: 'Steven Smith', kind: 'bat', fmt: 0, m: 'avg', tab: 'Bradman v Smith', line: 'The most famous number in sport, carried across eighty years.', art: 'skyline' },
  { cls: 'w-mint', a: 'Viv Richards', b: 'AB de Villiers', kind: 'bat', fmt: 1, m: 'sr', tab: 'Richards v de Villiers', line: 'A strike rate of 90 when par was in the sixties. What is that worth now?', art: 'wave' },
  { cls: 'w-violet', a: 'Shane Warne', b: 'Muthiah Muralidaran', kind: 'bowl', fmt: 0, m: 'avg', tab: 'Warne v Muralidaran', line: 'Same years, so levelling leaves the gap alone. Adjusting for who they bowled to trims it by half a run.', art: 'spiral' },
];
export function Stage() {
  const { minimal } = useStore(), [i, setI] = useState(0), [hold, setHold] = useState(false), track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; dx: number; moved: boolean } | null>(null), [dx, setDx] = useState(0);
  const names = useMemo(() => new Map(BOUTS.flatMap((b) => [b.a, b.b]).map((n) => [n, find(n)?.id ?? -1])), []);
  const go = (k: number) => setI((k + BOUTS.length) % BOUTS.length);
  useEffect(() => {
    if (hold || minimal || still()) return;
    const id = setTimeout(() => go(i + 1), 8000); return () => clearTimeout(id);
  }, [i, hold, minimal]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.target as Element).closest?.('input,select')) return; if (e.key === 'ArrowRight') { setHold(true); go(i + 1); } if (e.key === 'ArrowLeft') { setHold(true); go(i - 1); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [i]);
  const open = (b: Bout) => { const cfg: Config = { ...DEFAULTS, fmt: b.fmt }; set({ view: 'compare', kind: b.kind, cfg, a: names.get(b.a)!, b: names.get(b.b)!, metric: b.m }, 'push'); };
  const down = (e: PointerEvent) => { if (e.button) return; drag.current = { x: e.clientX, dx: 0, moved: false }; };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; d.dx = e.clientX - d.x; if (Math.abs(d.dx) > 6 && !d.moved) { d.moved = true; track.current!.setPointerCapture(e.pointerId); } if (d.moved) setDx(d.dx); };
  const up = () => { const d = drag.current; if (!d) return; if (d.moved) { setHold(true); if (d.dx < -60) go(i + 1); else if (d.dx > 60) go(i - 1); setTimeout(() => { drag.current = null; }, 0); } else drag.current = null; setDx(0); };
  return (
    <main class="stage" id="main" data-world={BOUTS[i].cls}>
      <h1 class="sr">Level Pitch: compare cricketers across eras</h1>
      <div class="track" ref={track} role="group" aria-roledescription="carousel" aria-label="Featured match-ups" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault(); } }}>
        {BOUTS.map((b, k) => {
          let o = k - i; if (o > BOUTS.length / 2) o -= BOUTS.length; if (o < -BOUTS.length / 2) o += BOUTS.length;
          if (minimal && o) return null;
          const cfg = { ...DEFAULTS, fmt: b.fmt }, ids = [names.get(b.a)!, names.get(b.b)!] as const, p = pair(cfg, b.kind, ...ids), v = verdicts(cfg, b.kind, ...ids), s = shortNames(...ids);
          if (!p || !v) return null;
          const f = (w: 'raw' | 'lev') => <><span class="na">{num(stat(p.a, b.m, w), digits(b.kind, b.m))}</span> <i>v</i> <span class="nb">{num(stat(p.b, b.m, w), digits(b.kind, b.m))}</span></>;
          return (
            <article class={`tile ${b.cls}${o ? '' : ' on'}`} inert={o !== 0} aria-hidden={o !== 0} style={{ '--o': o, '--ab': Math.min(2, Math.abs(o)), '--dx': `${dx}px` } as never} onClick={() => o === 0 && open(b)}>
              <div class="t-copy">
                <p class="t-k"><span>{`0${k + 1}`}</span>{FMT_NAMES[b.fmt]} {b.kind === 'bat' ? 'batting' : 'bowling'}</p>
                <h2><Name id={ids[0]} class="na">{s[0]}</Name> <i>v</i> <Name id={ids[1]} class="nb">{s[1]}</Name></h2>
                <p class="t-line">{b.line}</p>
                <dl class="t-res"><div><dt>{b.m === 'avg' ? 'Average' : 'Strike rate'} as played</dt><dd>{f('raw')}</dd></div><div class="lv"><dt>On level, {cfg.level}</dt><dd>{f('lev')}</dd></div></dl>
                <p class="t-say">{headline(b.kind, v, s)}</p>
                <button type="button" class="t-go" onClick={(e) => { e.stopPropagation(); open(b); }}>Open the comparison <span aria-hidden="true">→</span></button>
              </div>
              <div class="t-art"><Art kind={b.kind} cfg={cfg} a={ids[0]} b={ids[1]} style={b.art} /></div>
            </article>
          );
        })}
      </div>
      <nav class="dots" aria-label="Choose a match-up">
        <button type="button" class="arrow" aria-label="Previous match-up" onClick={() => { setHold(true); go(i - 1); }}>←</button>
        <div>{BOUTS.map((b, k) => <button type="button" class={b.cls} aria-current={k === i} onClick={() => { setHold(true); setI(k); }}><span class="d" /><span class="l">{b.tab}</span></button>)}</div>
        <button type="button" class="arrow" aria-label="Next match-up" onClick={() => { setHold(true); go(i + 1); }}>→</button>
        {!minimal && <button type="button" class="arrow" aria-pressed={hold} aria-label={hold ? 'Resume auto-move' : 'Pause auto-move'} onClick={() => setHold(!hold)}>{hold ? '▶' : 'Ⅱ'}</button>}
      </nav>
      <p class="own"><button type="button" class="solid" onClick={openBoth}><span class="lg">Choose your own two players</span><span class="sm">Pick two players</span></button><button type="button" class="ghost" onClick={() => openCard(FAB.map((n) => find(n).id), 'bat')}><span class="lg">Make a shareable card</span><span class="sm">Make a card</span></button></p>
      <p class="limit"><span class="lg">{INFO.limit}</span><span class="sm">This shows how far players stood above their contemporaries, not who would win.</span> </p>
    </main>
  );
}
