/** Draws the guide's films: with the editor's own drawing code, on screen and in the pictures of the written guide. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { CardArt, EdgeArt, EdgeLabel, FrameArt, NodeArt, outline, PortDots } from '../Art';
import { nodesInside, portsOf } from '../graph';
import { LIVE, type Surface } from '../looks';
import { boxOf, CARD, nodeLayout, portPoint, union } from '../measure';
import { scene, sceneBounds } from '../scene';
import { clip, wrap } from '../text';
import type { Box, Pt } from '../types';
import { Btn } from '../ui';
import type { Film, Frame, Panel } from './example';

export const FILM = { w: 860, h: 430 };
const SIDE = 252;

/** The drawing's surface colours, and the colour of whatever is chosen. */
export interface Ink extends Surface {
  primary: string;
}
export const SCREEN: Ink = { ...LIVE, primary: 'var(--primary)' };

/** Where the canvas has to be so that `b` fills the picture. */
function camera(b: Box, w: number, h: number): { x: number; y: number; k: number } {
  const k = Math.min((w - 56) / b.w, (h - 48) / b.h, 1.35);
  return { k, x: w / 2 - (b.x + b.w / 2) * k, y: h / 2 - (b.y + b.h / 2) * k };
}

function SidePanel({ p, s }: { p: Panel; s: Ink }) {
  const wide = SIDE - 32;
  let y = 44;
  return (
    <g transform={`translate(${FILM.w - SIDE} 0)`}>
      <rect x={0.5} width={SIDE} height={FILM.h} style={{ fill: s.card, stroke: s.border }} />
      <text x={16} y={27} style={{ fill: s.text, fontSize: 14, fontWeight: 600, fontFamily: s.font }}>{p.title}</text>
      {p.rows.map((r, i) => {
        const lines = wrap(r.value, wide - 18, { size: 12.5 }, 3);
        const at = y;
        const top = r.label ? 17 : 0;
        const h = lines.length * 17 + 11;
        y += top + h + 10;
        return (
          <g key={i} transform={`translate(16 ${at})`}>
            {r.label && <text y={11} style={{ fill: s.muted, fontSize: 11.5, fontFamily: s.font }}>{clip(r.label, wide, { size: 11.5 })}</text>}
            <rect y={top} width={wide} height={h} rx={6} style={{ fill: s.background, stroke: r.on ? s.primary : s.border, strokeWidth: r.on ? 2 : 1 }} />
            {lines.map((t, k) => <text key={k} x={9} y={top + 18 + k * 17} style={{ fill: s.text, fontSize: 12.5, fontFamily: s.font }}>{t}</text>)}
          </g>
        );
      })}
    </g>
  );
}

const place = (p: Pt, moving: boolean) => (moving ? { style: { transform: `translate(${p.x}px, ${p.y}px)` } } : { transform: `translate(${p.x} ${p.y})` });

/** One frame. `moving` lets steps, the camera and the pointer glide to where they are in the next one. */
export function Shot({ f, s = SCREEN, side, moving = false }: { f: Frame; s?: Ink; side: boolean; moving?: boolean }) {
  const { flow } = f;
  const sc = scene(flow);
  // While steps are still being put down, the space for all of them is kept.
  const focus = f.near ? union(f.near.map((id) => boxOf(flow, id)).filter((b): b is Box => !!b)) : null;
  const b = f.room ?? focus ?? sceneBounds(sc, flow) ?? { x: 0, y: 0, w: 400, h: 200 };
  const w = side ? FILM.w - SIDE : FILM.w;
  const cam = camera(b, w, FILM.h);
  const on = new Set(f.selected);
  const dim = (id: string) => (f.lit && !f.lit.has(id) ? 0.16 : undefined);
  const ring = (id: string) => (on.has(id) ? s.primary : f.marks?.get(id));
  const move = moving ? 'fs-glide' : undefined;
  return (
    <>
      <g className={move} {...(moving ? { style: { transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` } } : { transform: `translate(${cam.x} ${cam.y}) scale(${cam.k})` })}>
        {sc.frames.map((g) => (
          <g key={g.id} className={move} {...place(g, moving)}>
            {ring(g.id) && <rect x={-4} y={-4} width={g.w + 8} height={g.h + 8} rx={12} style={{ fill: 'none', stroke: ring(g.id), strokeWidth: 3 }} />}
            <FrameArt g={g} s={s} />
          </g>
        ))}
        {sc.edges.map((e) => (
          <g key={`${e.edge.id}${e.d}`} className={moving ? 'fs-appear' : undefined} opacity={dim(e.edge.id)}>
            {on.has(e.edge.id) && <path d={e.d} style={{ fill: 'none', stroke: s.primary, strokeWidth: 9, opacity: 0.25 }} />}
            <EdgeArt e={e} s={s} moving={moving} />
          </g>
        ))}
        {f.pull && <path d={`M${f.pull[0].x} ${f.pull[0].y}C${(f.pull[0].x + f.pull[1].x) / 2} ${f.pull[0].y} ${(f.pull[0].x + f.pull[1].x) / 2} ${f.pull[1].y} ${f.pull[1].x} ${f.pull[1].y}`} pathLength={1} className={moving ? 'fs-draw' : undefined} style={{ fill: 'none', stroke: s.primary, strokeWidth: 2.5 }} />}
        {sc.cards.map((g) => (
          <g key={g.id} className={move} {...place(g, moving)}>
            {ring(g.id) && <rect x={-4} y={-4} width={CARD.w + 8} height={CARD.h + 8} rx={12} style={{ fill: 'none', stroke: ring(g.id), strokeWidth: 3 }} />}
            <CardArt g={g} count={nodesInside(flow, g.id).length} s={s} />
          </g>
        ))}
        {sc.nodes.map((n) => {
          const ports = portsOf(flow, n.id);
          const l = nodeLayout(flow, n);
          return (
            <g key={n.id} className={move} opacity={dim(n.id)} {...place(n, moving)}>
              <g className={moving ? 'fs-appear' : undefined}>
                <NodeArt n={n} l={l} ports={ports} people={flow.people} s={s} live={f.live?.get(n.id)} />
                {ring(n.id) && <path d={outline(n.type, n.w, l.h, 8)} style={{ fill: 'none', stroke: ring(n.id), strokeWidth: 3 }} />}
                <PortDots n={n} ports={ports} at={ports.map((p) => portPoint(flow, p))} s={s} />
              </g>
            </g>
          );
        })}
        {sc.edges.map((e) => <g key={`${e.edge.id}${e.d}`} className={moving ? 'fs-appear' : undefined} opacity={dim(e.edge.id)}><EdgeLabel e={e} s={s} /></g>)}
        {f.box && <rect x={f.box.x} y={f.box.y} width={f.box.w} height={f.box.h} className={moving ? 'fs-appear' : undefined} style={{ fill: s.primary, fillOpacity: 0.09, stroke: s.primary, strokeWidth: 2 }} />}
        {f.at && (
          <g className={move} {...place(f.at, moving)}>
            <g transform={`scale(${1 / cam.k})`}>
              {f.down && <circle r={15} style={{ fill: s.primary, opacity: 0.28 }} />}
              <path d="M0 0L0 19L4.6 14.8L8 22L11.4 20.4L8.2 13.6L14.4 13.2Z" style={{ fill: s.text, stroke: s.card, strokeWidth: 1.6, strokeLinejoin: 'round' }} />
            </g>
          </g>
        )}
      </g>
      {side && f.panel && <SidePanel p={f.panel} s={s} />}
    </>
  );
}

const hasSide = (film: Film) => film.frames.some((f) => f.panel);

/** The film as one drawing that plays on its own, for the written guide. The words are part of the picture. */
export function MovingPicture({ film, s, scope }: { film: Film; s: Ink; scope: string }) {
  const side = hasSide(film);
  const total = film.frames.reduce((t, f) => t + (f.ms ?? 2400), 0);
  let from = 0;
  const pct = (ms: number) => `${((ms / total) * 100).toFixed(3)}%`;
  const last = film.frames.length - 1;
  const css = film.frames.map((f, i) => {
    const a = from;
    from += f.ms ?? 2400;
    const off = 'visibility:hidden';
    const on = 'visibility:visible';
    const keys = i === 0 ? `0%{${on}}${pct(from)},100%{${off}}` : i === last ? `0%{${off}}${pct(a)},100%{${on}}` : `0%{${off}}${pct(a)}{${on}}${pct(from)},100%{${off}}`;
    return `@keyframes ${scope}${i}{${keys}}.${scope}${i}{visibility:hidden;animation:${scope}${i} ${(total / 1000).toFixed(2)}s step-end infinite}`;
  }).join('');
  // Without movement, the last frame is the one to see.
  const calm = `@media (prefers-reduced-motion:reduce){${film.frames.map((_, i) => `.${scope}${i}{animation:none;visibility:${i === last ? 'visible' : 'hidden'}}`).join('')}}`;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={FILM.w} height={FILM.h + 40} viewBox={`0 0 ${FILM.w} ${FILM.h + 40}`}>
      <title>{film.name}</title>
      {film.frames.length > 1 && <style>{css + calm}</style>}
      <rect width={FILM.w} height={FILM.h + 40} rx={10} style={{ fill: s.background }} />
      {film.frames.map((f, i) => (
        <g key={i} className={film.frames.length > 1 ? `${scope}${i}` : undefined}>
          <Shot f={f} s={s} side={side} />
          <rect y={FILM.h} width={FILM.w} height={40} style={{ fill: s.card }} />
          <text x={FILM.w / 2} y={FILM.h + 25} textAnchor="middle" style={{ fill: s.text, fontSize: 14.5, fontWeight: 500, fontFamily: s.font }}>{clip(f.say, FILM.w - 80, { size: 14.5, weight: 500 })}</text>
          <text x={FILM.w - 14} y={FILM.h + 25} textAnchor="end" style={{ fill: s.muted, fontSize: 11.5, fontFamily: s.font }}>{`${i + 1}/${film.frames.length}`}</text>
        </g>
      ))}
      <rect x={0.5} y={0.5} width={FILM.w - 1} height={FILM.h + 39} rx={10} style={{ fill: 'none', stroke: s.border }} />
    </svg>
  );
}

/** Nothing plays by itself where the person asked for less movement. */
export const calmNow = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-minimalistic-mode') === 'true';

export function FilmView({ film, onEnd, start = true, loop = false }: { film: Film; onEnd?: () => void; start?: boolean; loop?: boolean }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(() => start && !calmNow());
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const side = useMemo(() => hasSide(film), [film]);
  const last = film.frames.length - 1;
  const f = film.frames[Math.min(at, last)];
  // Plays only while it is on screen.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.4 });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!playing || !seen) return;
    const t = setTimeout(() => {
      if (at < last) setAt(at + 1);
      else if (loop) setAt(0);
      else {
        setPlaying(false);
        onEnd?.();
      }
    }, f.ms ?? 2400);
    return () => clearTimeout(t);
  }, [playing, seen, at, last, loop, f, onEnd]);
  const go = (i: number) => {
    setPlaying(false);
    setAt(i);
  };
  const ended = at === last && !playing;
  return (
    <figure ref={box} className="fs-film">
      <svg viewBox={`0 0 ${FILM.w} ${FILM.h}`} role="img" aria-label={`${film.name}. ${f.say}`}><Shot f={f} side={side} moving /></svg>
      <figcaption>
        <Btn icon={ended ? RotateCcw : playing ? Pause : Play} label={ended ? 'Play again' : playing ? 'Pause' : 'Play'} onClick={() => { if (ended) setAt(0); setPlaying(!playing); }} />
        <p aria-live={playing ? 'off' : 'polite'}>{f.say}</p>
        <Btn icon={ChevronLeft} label="Back one picture" disabled={!at} onClick={() => go(at - 1)} />
        <span>{at + 1}/{last + 1}</span>
        <Btn icon={ChevronRight} label="On one picture" disabled={at === last} onClick={() => go(at + 1)} />
      </figcaption>
    </figure>
  );
}
