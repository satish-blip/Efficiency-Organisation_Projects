import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { D, counts, getState, openCard, size, useStore, type Kind } from './store.ts';
import { brief, int } from './words.ts';
import { LISTED, listed } from '../core/board.ts';
import { FMT_NAMES, type Fmt } from '../core/data.ts';

export type Kids = { children?: ComponentChildren };
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null), [w, setW] = useState(0);
  useLayoutEffect(() => {
    const e = ref.current!; let id = 0; setW(e.clientWidth);
    // Redraw on the next frame: resizing a chart inside the observer's own callback is what makes browsers report a loop.
    const o = new ResizeObserver(() => { cancelAnimationFrame(id); id = requestAnimationFrame(() => setW(e.clientWidth)); }); o.observe(e);
    return () => { cancelAnimationFrame(id); o.disconnect(); };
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
/** Other spellings people type. */
const ALSO: Record<string, string> = { 'Muttiah Muralidaran': ' muralitharan murlidharan', 'Muthiah Muralidaran': ' muralitharan murlidharan', 'Muttiah Muralitharan': ' muralidaran murlidharan' };
let everyone = false;
let index: { id: number; key: string; n: number; in: boolean }[] | null = null;
function search(q: string, kind: Kind, fmt: Fmt) {
  index ??= D.players.filter((p) => p.name !== 'Name not recorded').map((p) => ({ id: p.id, key: fold(p.name) + (ALSO[p.name] ?? ''), n: size(p.id), in: listed(D, p.id) }));
  const w = fold(q).split(/\s+/).filter(Boolean);
  return index.filter((p) => (everyone || p.in) && w.every((x) => p.key.includes(x))).map((p) => ({ ...p, c: counts(p.id, kind) }))
    .sort((a, b) => Number(b.c[fmt] > 0) - Number(a.c[fmt] > 0) || Number(b.key.split(' ').some((t) => t.startsWith(w[0] ?? ''))) - Number(a.key.split(' ').some((t) => t.startsWith(w[0] ?? ''))) || b.n - a.n).slice(0, 8);
}
/** A player’s name, anywhere on the site, opens their card. */
export const Name = ({ id, class: cls = '', children }: { id: number; class?: string; children?: ComponentChildren }) => <button type="button" class={`name ${cls}`} title={`Open ${D.players[id].name}’s card`} onClick={(e) => { e.stopPropagation(); openCard([id]); }}>{children ?? <><span class="lg">{D.players[id].name}</span><span class="sm">{brief(id, 16)}</span></>}</button>;
/** “Change” opens a search over every player: a panel under the cards on a wide screen, a sheet on a phone. */
export function Picker({ side, id, onPick, add }: { side: 'a' | 'b'; id: number; onPick: (id: number) => void; add?: boolean }) {
  const { kind, cfg } = getState(), p = D.players[id], which = add ? 'next' : side === 'a' ? 'first' : 'second';
  const [q, setQ] = useState<string | null>(null), [at, setAt] = useState(0), [all, setAll] = useState(everyone), list = useId(), box = useRef<HTMLDialogElement>(null), open = q !== null;
  const hits = q === null ? [] : search(q, kind, cfg.fmt);
  const pick = (i: number) => { onPick(i); box.current?.close(); };
  useLayoutEffect(() => {
    const d = box.current; if (!open || !d || d.open) return;
    if (innerWidth > 640) {
      const face = d.closest('.face,.squad')!.getBoundingClientRect(), own = d.closest('.half,.squad')!.getBoundingClientRect(), half = { left: own.left, width: Math.min(own.width, 640) }, top = Math.max(12, Math.min(face.bottom + 10, innerHeight - 380));
      d.style.cssText = `left:${half.left}px;top:${top}px;width:${half.width}px;max-height:${innerHeight - top - 12}px`;
    } else d.style.cssText = '';
    d.showModal(); d.querySelector('input')!.focus();
  }, [open]);
  useEffect(() => { document.getElementById(`${list}-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return (
    <div class={`picker ${side}`}>
      {add ? <button type="button" class="ghost add" aria-haspopup="dialog" onClick={() => { setAt(0); setQ(''); }}><span aria-hidden="true">+</span> Add a player</button> : <div class="who">
        <Name id={id} class="nm" /><button type="button" class="chg" aria-haspopup="dialog" aria-label={`Change the ${which} player, now ${p.name}`} onClick={() => { setAt(0); setQ(''); }}><span class="lg">Change </span><svg width="10" height="7" viewBox="0 0 10 7" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg></button>
      </div>}
      {open && (
        <dialog class="sheet" ref={box} aria-label={`Choose the ${which} player`} onClose={() => setQ(null)} onClick={(e) => { if (e.target === box.current) box.current!.close(); }}>
          <div class="sh-in">
            <div class="sh-top">
              <input type="text" role="combobox" aria-expanded="true" aria-controls={list} aria-autocomplete="list" aria-activedescendant={hits.length ? `${list}-${at}` : undefined}
                aria-label={`Search for the ${which} player`} placeholder="Type a name" spellcheck={false} autocomplete="off" enterkeyhint="go" value={q}
                onInput={(e) => { setQ((e.target as HTMLInputElement).value); setAt(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { setAt((at + 1) % (hits.length || 1)); e.preventDefault(); }
                  else if (e.key === 'ArrowUp') { setAt((at + hits.length - 1) % (hits.length || 1)); e.preventDefault(); }
                  else if (e.key === 'Enter' && hits[at]) { e.preventDefault(); pick(hits[at].id); }
                }} />
              <button type="button" class="ghost" onClick={() => box.current!.close()}>Close</button>
            </div>
            <ul class="hits" id={list} role="listbox" aria-label="Players">
              {hits.map((h, i) => (
                <li id={`${list}-${i}`} role="option" aria-selected={i === at} onClick={() => pick(h.id)}>
                  <b>{D.players[h.id].name}</b><span>{D.teams[D.players[h.id].team]}{D.players[h.id].born ? `, b. ${D.players[h.id].born}` : ''}</span>
                  <em>{h.c.map((n, f) => (n ? `${FMT_NAMES[f]} ${n}` : '')).filter(Boolean).join(' · ') || `no ${kind === 'bat' ? 'batting' : 'bowling'}`}</em>
                </li>
              ))}
            </ul>
            {!hits.length && <p class="none" role="status">{all ? 'No player matches that spelling.' : 'Nobody on the list matches. Try showing everyone.'}</p>}
            <p class="who-in"><span>{all ? `All ${int(index?.length ?? 0)} players.` : `${int(index?.filter((p) => p.in).length ?? 0)} players with ${LISTED[0]} Test, ${LISTED[1]} ODI or ${LISTED[2]} T20I innings.`}</span><button type="button" class="ghost" aria-pressed={all} onClick={() => { everyone = !all; setAll(everyone); setAt(0); }}>{all ? 'Show the shorter list' : 'Show everyone'}</button></p>
          </div>
        </dialog>
      )}
    </div>
  );
}
export function save(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
