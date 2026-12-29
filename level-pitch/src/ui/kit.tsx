import type { ComponentChildren, RefObject } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { D, counts, getState, size, useStore, type Kind } from './store.ts';
import { FMT_NAMES, type Fmt } from '../core/data.ts';

export type Kids = { children?: ComponentChildren };
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null), [w, setW] = useState(0);
  useLayoutEffect(() => {
    const e = ref.current!; setW(e.clientWidth);
    const o = new ResizeObserver(() => setW(e.clientWidth)); o.observe(e);
    return () => o.disconnect();
  }, []);
  return [ref, w];
}
export function Info({ title, children }: Kids & { title: string }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null), pop = useRef<HTMLSpanElement>(null), id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const r = pop.current!.getBoundingClientRect(), over = Math.max(0, r.right - innerWidth + 12), under = Math.min(0, r.left - over - 12);
    pop.current!.style.translate = `${-over - under}px 0`;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); e.stopPropagation(); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <span class="info" ref={box}>
      <button type="button" class="info-btn" aria-expanded={open} aria-controls={id} aria-label={`About ${title}`} onClick={() => setOpen(!open)}><span aria-hidden="true">i</span></button>
      {open && <span class="info-pop" id={id} role="note" ref={pop}><b>{title}</b>{children}</span>}
    </span>
  );
}
export function Seg<T extends string | number | boolean>({ label, value, options, onPick, small }: { label: string; value: T; options: readonly (readonly [T, string, boolean?])[]; onPick: (v: T) => void; small?: boolean }) {
  return (
    <div class={`seg${small ? ' small' : ''}`} role="group" aria-label={label}>
      {options.map(([v, t, off]) => <button type="button" aria-pressed={v === value} disabled={off} onClick={() => onPick(v)}>{t}</button>)}
    </div>
  );
}
export function Panel({ title, k, guide, tools, children, cls = '' }: Kids & { title: string; k: string; guide: ComponentChildren; tools?: ComponentChildren; cls?: string }) {
  return (
    <section class={`panel ${cls}`}>
      <header><p class="k">{k}</p><h2>{title}</h2>{tools && <div class="tools">{tools}</div>}<Info title="How to read this">{guide}</Info></header>
      {children}
    </section>
  );
}
export function Advanced({ label = 'Advanced options', children }: Kids & { label?: string }) {
  const { minimal } = useStore(), ref = useRef<HTMLDetailsElement>(null);
  if (!minimal) return <>{children}</>;
  return (
    <details class="advanced" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape' && ref.current?.open) { ref.current.open = false; ref.current.querySelector('summary')?.focus(); } }}>
      <summary>{label}</summary><div>{children}</div>
    </details>
  );
}
export const Next = ({ children }: Kids) => (useStore().minimal ? <aside class="next" aria-label="Your next step"><b>Your next step</b><span>{children}</span></aside> : null);

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let index: { id: number; key: string; n: number }[] | null = null;
function search(q: string, kind: Kind, fmt: Fmt) {
  index ??= D.players.filter((p) => p.name !== 'Name not recorded').map((p) => ({ id: p.id, key: fold(p.name), n: size(p.id) }));
  const w = fold(q).split(/\s+/).filter(Boolean);
  return index.filter((p) => w.every((x) => p.key.includes(x))).map((p) => ({ ...p, c: counts(p.id, kind) }))
    .sort((a, b) => Number(b.c[fmt] > 0) - Number(a.c[fmt] > 0) || Number(b.key.split(' ').some((t) => t.startsWith(w[0] ?? ''))) - Number(a.key.split(' ').some((t) => t.startsWith(w[0] ?? ''))) || b.n - a.n).slice(0, 8);
}
/** Type to search 8,150 players. Works with arrows, Enter and Escape. */
export function Picker({ side, id, onPick }: { side: 'a' | 'b'; id: number; onPick: (id: number) => void }) {
  const { kind, cfg } = getState(), p = D.players[id];
  const [q, setQ] = useState<string | null>(null), [at, setAt] = useState(0), list = useId(), input = useRef<HTMLInputElement>(null);
  const hits = q === null ? [] : search(q, kind, cfg.fmt);
  const pick = (i: number) => { onPick(i); setQ(null); input.current?.blur(); };
  return (
    <div class={`picker ${side}`}>
      <input ref={input} type="text" role="combobox" aria-expanded={q !== null} aria-controls={list} aria-autocomplete="list" aria-activedescendant={hits.length ? `${list}-${at}` : undefined}
        aria-label={side === 'a' ? 'First player' : 'Second player'} spellcheck={false} autocomplete="off" value={q ?? p.name} placeholder="Type a name"
        onFocus={(e) => { setQ(''); setAt(0); (e.target as HTMLInputElement).select(); }} onBlur={() => setTimeout(() => setQ(null), 160)}
        onInput={(e) => { setQ((e.target as HTMLInputElement).value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { setAt((at + 1) % (hits.length || 1)); e.preventDefault(); }
          else if (e.key === 'ArrowUp') { setAt((at + hits.length - 1) % (hits.length || 1)); e.preventDefault(); }
          else if (e.key === 'Enter' && hits[at]) pick(hits[at].id);
          else if (e.key === 'Escape') { setQ(null); input.current?.blur(); }
        }} />
      <span class="pen" aria-hidden="true">change</span>
      {q !== null && (
        <ul class="hits" id={list} role="listbox">
          {hits.map((h, i) => (
            <li id={`${list}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); pick(h.id); }}>
              <b>{D.players[h.id].name}</b><span>{D.teams[D.players[h.id].team]}{D.players[h.id].born ? `, b. ${D.players[h.id].born}` : ''}</span>
              <em>{h.c.map((n, f) => (n ? `${FMT_NAMES[f]} ${n}` : '')).filter(Boolean).join(' · ') || `no ${kind === 'bat' ? 'batting' : 'bowling'}`}</em>
            </li>
          ))}
          {!hits.length && <li class="none">No player matches that spelling.</li>}
        </ul>
      )}
    </div>
  );
}
export function save(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
