/** The How to use page: the guide's text, pictures and films, in the app. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Workflow } from 'lucide-react';
import { NODE_META } from '../looks';
import { setMeasureFonts } from '../text';
import { Btn } from '../ui';
import { guide, type Block, type PictureName, type Section } from './content';
import { type Chapter } from './example';
import { FilmView, SCREEN, type Ink } from './Film';
import { Anatomy, ArrowKinds, GroupKinds, Looks, Routes, ScreenMap, StepPicture, TwoApps, VariableChain } from './pictures';
import './guide.css';

export const PICTURES: Record<PictureName, (p: { s: Ink }) => ReactNode> = { map: ScreenMap, anatomy: Anatomy, looks: Looks, arrows: ArrowKinds, routes: Routes, groups: GroupKinds, variables: VariableChain, apps: TwoApps };

/** **Bold** and `code`. */
function Words({ children }: { children: string }) {
  return children.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((t, i) => (t.startsWith('**') ? <strong key={i}>{t.slice(2, -2)}</strong> : t.startsWith('`') ? <code key={i}>{t.slice(1, -1)}</code> : t));
}
const List = ({ items, numbered }: { items: string[]; numbered?: boolean }) => {
  const rows = items.map((t) => <li key={t}><span><Words>{t}</Words></span></li>);
  return numbered ? <ol>{rows}</ol> : <ul>{rows}</ul>;
};

function Walk({ chapters, onOpen }: { chapters: Chapter[]; onOpen: () => void }) {
  const [at, setAt] = useState(0);
  const c = chapters[at];
  const last = at === chapters.length - 1;
  return (
    <div className="fs-walk">
      <nav aria-label="Parts of the example">
        {chapters.map((x, i) => <button key={x.id} type="button" aria-current={i === at ? 'step' : undefined} data-done={i < at || undefined} onClick={() => setAt(i)}><b>{i + 1}</b><span>{x.title}</span></button>)}
      </nav>
      <div>
        <FilmView key={c.id} film={c.film} />
        <h3>{at + 1}. {c.title}</h3>
        <List items={c.steps} numbered />
        <div className="fs-walk-foot">
          <Btn kind="line" icon={ChevronLeft} text="Back" disabled={!at} onClick={() => setAt(at - 1)} />
          {last ? null : <Btn kind="fill" icon={ChevronRight} text={`Next: ${chapters[at + 1].title}`} onClick={() => setAt(at + 1)} />}
          <Btn kind={last ? 'fill' : 'line'} icon={Workflow} text="Open the finished flowchart" onClick={onOpen} />
        </div>
      </div>
    </div>
  );
}

function Piece({ b, onOpen }: { b: Block; onOpen: () => void }) {
  switch (b.is) {
    case 'text':
      return <p><Words>{b.text}</Words></p>;
    case 'title':
      return <h3>{b.text}</h3>;
    case 'list':
      return <List items={b.items} numbered={b.numbered} />;
    case 'table':
      return (
        <div className="fs-guide-wide" tabIndex={0} role="group" aria-label={b.head.join(', ')}>
          <table>
            <thead><tr>{b.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{b.rows.map((r) => <tr key={r[0]}>{r.map((t, i) => <td key={i}><Words>{t}</Words></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case 'picture': {
      const P = PICTURES[b.name];
      return <div className="fs-picture"><P s={SCREEN} /></div>;
    }
    case 'film':
      return <FilmView film={b.film} />;
    case 'types':
      return (
        <div className="fs-types">
          {b.rows.map((r) => (
            <article key={r.type}>
              <div><StepPicture type={r.type} s={SCREEN} /></div>
              <h3>{NODE_META[r.type].label}</h3>
              <p>{r.use}</p>
              <p><small>{r.tip}</small></p>
            </article>
          ))}
        </div>
      );
    case 'walk':
      return <Walk chapters={b.chapters} onOpen={onOpen} />;
  }
}

export interface GuideProps {
  sundial: boolean;
  onClose: () => void;
  /** Put the example among the person's flowcharts and open it. */
  onOpenExample: () => void;
}

export function Guide({ sundial, onClose, onOpenExample }: GuideProps) {
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState('start');
  // The pictures wrap their words with the app's own font, as the canvas does.
  useEffect(() => {
    const el = root.current!;
    const s = getComputedStyle(el);
    setMeasureFonts(s.fontFamily, s.getPropertyValue('--app-font-mono').trim() || 'ui-monospace, Menlo, Consolas, monospace');
    setReady(true);
    el.focus({ preventScroll: true });
  }, []);
  const sections = useMemo<Section[]>(() => (ready ? guide({ sundial }) : []), [ready, sundial]);
  useEffect(() => {
    const el = scroll.current;
    if (!ready || !el) return;
    const mark = () => {
      const top = el.getBoundingClientRect().top + 90;
      const all = [...el.querySelectorAll<HTMLElement>('section[id]')];
      const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
      const here = end ? all[all.length - 1] : all.filter((s) => s.getBoundingClientRect().top <= top).pop();
      if (here) setAt(here.id.replace('guide-', ''));
    };
    el.addEventListener('scroll', mark, { passive: true });
    return () => el.removeEventListener('scroll', mark);
  }, [ready]);
  const go = (id: string) => {
    document.getElementById(`guide-${id}`)?.scrollIntoView({ block: 'start' });
    setAt(id);
  };
  return (
    <div
      ref={root} className="fs fs-guide" role="dialog" aria-label="How to use flowcharts" tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header className="fs-top">
        <Btn icon={ArrowLeft} label="Close the guide" onClick={onClose} />
        <h1>How to use flowcharts</h1>
        <span className="fs-gap" />
        <Btn kind="line" icon={Workflow} text="Open the example" onClick={onOpenExample} />
      </header>
      <div className="fs-guide-body">
        <nav aria-label="In this guide">
          {sections.map((s) => <button key={s.id} type="button" aria-current={at === s.id || undefined} onClick={() => go(s.id)}>{s.title}</button>)}
        </nav>
        <div ref={scroll} className="fs-guide-text" tabIndex={-1}>
          {sections.map((s) => (
            <section key={s.id} id={`guide-${s.id}`} aria-labelledby={`guide-${s.id}-title`}>
              <h2 id={`guide-${s.id}-title`}>{s.title}</h2>
              <p className="fs-lead">{s.intro}</p>
              {s.blocks.map((b, i) => <Piece key={i} b={b} onOpen={onOpenExample} />)}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
