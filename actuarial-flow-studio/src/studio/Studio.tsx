/** The editor for one flowchart: tools on top, canvas in the middle, details at the right. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlignVerticalJustifyStart, ArrowLeft, BookOpen, BoxSelect, Braces, Command, Download, Expand, FileCode2, FileImage, FileJson, FileSpreadsheet, FileText, Grid2x2, Hand, History, LayoutDashboard, ListTree,
  Map as MapIcon, Maximize, Minus, PanelRight, Play, Plus, Redo2, Rows3, Search, Table2, TriangleAlert, Undo2, UserRound, Workflow, X,
} from 'lucide-react';
import { personColor } from './Art';
import { Canvas, DRAG_TYPE, Minimap } from './Canvas';
import { Drawer, wire } from './Drawer';
import { closeFind, FindBar, openFind } from './FindBar';
import { png, svg } from './export/picture';
import { excel } from './export/excel';
import { markdown, mermaid, registryCsv } from './export/text';
import { fileName, fileText } from './file';
import { Comments, duplicate, groupSelected, Inspector, ungroupSelected } from './Inspector';
import { autoLayout, type LayoutKind } from './layout';
import { lint } from './lint';
import { CATEGORY_META, DASH, NODE_META, STATUS_META } from './looks';
import { addNode, copy, GRID, makeNode, moveBy, movable, paste, remove, reparent, snap, type Clip } from './ops';
import { StudioContext, useFlowState, useStudio, type Host, type Studio as Store } from './store';
import { CATEGORIES, NODE_TYPES, values, type NodeType } from './types';
import { Btn, Item, Menu, Toggle, keys } from './ui';
import { varsMadeBy, varsReadBy } from './variables';

/** Copied steps, kept while the app is open so they can be pasted into another flowchart. */
let clipboard: { clip: Clip; times: number; from: string } | null = null;

interface Action {
  id: string;
  name: string;
  about?: string;
  key?: string;
  run: () => void;
}

export function addAtCentre(studio: Store, type: NodeType): void {
  const c = studio.centre();
  const s = studio.get();
  let at = { x: snap(c.x - 112), y: snap(c.y - 32) };
  while (values(s.flow.nodes).some((n) => Math.abs(n.x - at.x) < 8 && Math.abs(n.y - at.y) < 8)) at = { x: at.x + GRID * 2, y: at.y + GRID * 2 };
  const n = makeNode(type, at);
  studio.update('Add step', (f) => reparent(addNode(f, n), [n.id]), { select: [n.id] });
}

export function tidy(studio: Store, kind: LayoutKind): void {
  studio.update('Tidy up', (f) => autoLayout(f, kind));
  studio.fit();
}

function commands(studio: Store, onGuide: () => void): Action[] {
  const s = studio.get();
  const name = s.flow.meta.name;
  const save = (ext: string, content: string | Blob, mime: string) => studio.host.save(fileName(name, ext), content, mime);
  const picture = async (dark: boolean) => {
    try {
      save('png', await png(studio.get().flow, { dark }), 'image/png');
    } catch (e) {
      studio.host.notify((e as Error).message || 'Could not make the picture', 'error');
    }
  };
  return [
    ...NODE_TYPES.map((t) => ({ id: `add:${t}`, name: `Add ${NODE_META[t].label.toLowerCase()}`, about: NODE_META[t].hint, run: () => addAtCentre(studio, t) })),
    { id: 'tidy:right', name: 'Tidy up, left to right', run: () => tidy(studio, 'right') },
    { id: 'tidy:down', name: 'Tidy up, top to bottom', run: () => tidy(studio, 'down') },
    { id: 'tidy:lanes', name: 'Tidy up, a lane per group', run: () => tidy(studio, 'lanes') },
    { id: 'wire', name: 'Auto-wire steps from shared variables', run: () => wire(studio) },
    { id: 'fit', name: 'Fit to screen', key: 'Shift+1', run: () => studio.fit() },
    { id: 'find', name: 'Find in this flowchart', key: 'Mod+F', run: () => openFind(studio) },
    { id: 'variables', name: 'Open variables', run: () => studio.set({ panel: 'variables' }) },
    { id: 'checks', name: 'Open checks', run: () => studio.set({ panel: 'checks' }) },
    { id: 'versions', name: 'Open versions', run: () => studio.set({ panel: 'versions' }) },
    { id: 'present', name: 'Present', run: () => present(studio) },
    { id: 'guide', name: 'How to use', about: 'Every part of the editor, with an example', run: onGuide },
    { id: 'x:json', name: 'Export flowchart file (JSON)', about: 'Opens in Flow Studio and in Sundial', run: () => save('flow.json', fileText(studio.get().flow), 'application/json') },
    { id: 'x:md', name: 'Export for an AI coding agent (Markdown)', about: 'Steps, variables, formulas and instructions', run: () => save('md', markdown(studio.get().flow), 'text/markdown') },
    { id: 'x:xlsx', name: 'Export to Excel', about: 'Shapes you can edit, and the lists', run: () => save('xlsx', new Blob([excel(studio.get().flow) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') },
    { id: 'x:png', name: 'Export picture (PNG)', run: () => void picture(document.documentElement.classList.contains('dark')) },
    { id: 'x:svg', name: 'Export drawing (SVG)', run: () => save('svg', svg(studio.get().flow, { dark: document.documentElement.classList.contains('dark') }).text, 'image/svg+xml') },
    { id: 'x:mmd', name: 'Export Mermaid diagram', run: () => save('mmd', mermaid(studio.get().flow), 'text/plain') },
    { id: 'x:csv', name: 'Export variables (CSV)', run: () => save('variables.csv', registryCsv(studio.get().flow), 'text/csv') },
  ];
}

const present = (studio: Store) => {
  studio.set({ present: true, panel: 'none', selection: new Set(), editing: null, sandbox: null, compare: null });
  requestAnimationFrame(() => studio.fit());
};
const endPresent = (studio: Store) => {
  studio.set({ present: false, selection: new Set(), trace: null });
  requestAnimationFrame(() => studio.fit());
};

/* ------------------------------------------------------------------ keys */

function useKeys(studio: Store, root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      const here = !t || t === document.body || !!root.current?.contains(t);
      // A window of the app around the editor is open, or something outside the editor has the keys.
      if (!here || e.isComposing || [...document.querySelectorAll('[role="dialog"]')].some((d) => !root.current?.contains(d))) return;
      const s = studio.get();
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const take = (run: () => void) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        run();
      };
      if (mod && !e.altKey && !e.shiftKey && k === 'k') return take(() => studio.set({ palette: !s.palette }));
      if (mod && !e.altKey && !e.shiftKey && k === 'f' && !s.palette) return take(() => openFind(studio));
      if (s.palette || typing) return;
      if (k === 'escape') {
        // An open menu closes first, on its own.
        if (root.current?.querySelector('.fs-pop')) return;
        if (studio.dragging) return take(studio.cancel);
        if (s.finding) return take(() => closeFind(studio));
        if (s.present) return take(() => (s.selection.size ? studio.select([]) : endPresent(studio)));
        if (s.selection.size || s.trace || s.person) return take(() => studio.set({ selection: new Set(), trace: null, person: null }));
        return;
      }
      if (e.shiftKey && !mod && e.code === 'Digit1') return take(() => studio.fit());
      if (e.shiftKey && !mod && e.code === 'Digit0') return take(() => studio.zoomTo(1));
      if (s.present) return;
      if (mod && !e.altKey) {
        if (k === 'z') return take(e.shiftKey ? studio.redo : studio.undo);
        if (k === 'y' && !e.shiftKey) return take(studio.redo);
        if (k === 'g') return take(() => (e.shiftKey ? ungroupSelected(studio) : groupSelected(studio)));
        if (k === 'd' && !e.shiftKey) return take(() => duplicate(studio));
        if (k === 'a' && !e.shiftKey) return take(() => studio.select([...Object.keys(s.flow.nodes), ...Object.keys(s.flow.groups)]));
        // Highlighted text in a panel is copied as text.
        if ((k === 'c' || k === 'x') && !e.shiftKey && !window.getSelection()?.toString()) {
          const clip = copy(s.flow, s.selection);
          if (!clip) return;
          return take(() => {
            clipboard = { clip, times: 0, from: s.flow.meta.id };
            if (k === 'x') studio.update('Cut', (f) => remove(f, s.selection), { select: [] });
          });
        }
        if (k === 'v' && !e.shiftKey && clipboard) {
          const c = clipboard;
          return take(() => {
            c.times++;
            let by = { x: 32 * c.times, y: 32 * c.times };
            if (c.from !== s.flow.meta.id) {
              const all = [...c.clip.nodes, ...c.clip.groups];
              const mid = studio.centre();
              by = { x: snap(mid.x - Math.min(...all.map((n) => n.x))) - 112 + 32 * c.times, y: snap(mid.y - Math.min(...all.map((n) => n.y))) - 64 + 32 * c.times };
            }
            const r = paste(s.flow, c.clip, by);
            studio.update('Paste', () => r.flow, { select: r.ids });
          });
        }
        return;
      }
      if (e.altKey || !(t === document.body || t?.closest('.fs-canvas'))) return;
      if ((k === 'delete' || k === 'backspace') && s.selection.size) return take(() => studio.update('Delete', (f) => remove(f, s.selection), { select: [] }));
      const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
      if (arrow && s.selection.size) {
        const by = e.shiftKey ? GRID * 4 : s.snap ? GRID : 1;
        return take(() => studio.update('Nudge', (f) => moveBy(f, movable(f, s.selection), arrow[0] * by, arrow[1] * by), { merge: 'nudge' }));
      }
      if (k === 'enter' && s.selection.size === 1) return take(() => studio.set({ editing: [...s.selection][0] }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [studio, root]);
}

/* ------------------------------------------------------------------ the editor */

export interface StudioProps {
  studio: Store;
  onBack: () => void;
  /** Show How to use, over the editor. */
  onGuide: () => void;
  /** Whether the last change is safely stored. */
  saved: ReactNode;
  /** The app's own buttons, at the end of the bar. */
  extra?: ReactNode;
}

export function StudioView({ studio, ...rest }: StudioProps) {
  return <StudioContext.Provider value={studio}><Shell {...rest} /></StudioContext.Provider>;
}

function Shell({ onBack, onGuide, saved, extra }: Omit<StudioProps, 'studio'>) {
  const studio = useStudio();
  const root = useRef<HTMLDivElement>(null);
  const isPresent = useFlowState((s) => s.present);
  const inspector = useFlowState((s) => s.inspector);
  const palette = useFlowState((s) => s.palette);
  const minimap = useFlowState((s) => s.minimap);
  const legend = useFlowState((s) => s.legend);
  const finding = useFlowState((s) => s.finding);
  const selected = useFlowState((s) => s.selection.size > 0);
  const name = useFlowState((s) => s.flow.meta.name);
  useKeys(studio, root);
  return (
    <div ref={root} className={`fs${isPresent ? ' fs-present' : ''}`} data-selected={selected || undefined}>
      {isPresent ? (
        <header className="fs-top fs-top-present">
          <h1>{name}</h1>
          <span className="fs-gap" />
          <Btn icon={Search} label="Find in this flowchart" keyHint="Mod+F" onClick={() => openFind(studio)} />
          <Btn kind="line" icon={X} text="Stop presenting" keyHint="Esc" onClick={() => endPresent(studio)} />
        </header>
      ) : <TopBar onBack={onBack} onGuide={onGuide} saved={saved} extra={extra} />}
      <div className="fs-mid">
        {!isPresent && <Rail />}
        <div className="fs-stage">
          <Canvas />
          <Hints />
          {finding && <FindBar />}
          {legend && <Legend />}
          <Hud minimap={minimap} />
          {isPresent && <Card />}
        </div>
        {!isPresent && inspector && <aside className="fs-side" aria-label="Details"><Inspector /></aside>}
      </div>
      {!isPresent && <Drawer />}
      {palette && <Palette onGuide={onGuide} />}
    </div>
  );
}

function TopBar({ onBack, onGuide, saved, extra }: Omit<StudioProps, 'studio'>) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const undoOf = useFlowState((s) => s.past[s.past.length - 1]?.label);
  const redoOf = useFlowState((s) => s.future[s.future.length - 1]?.label);
  const tool = useFlowState((s) => s.tool);
  const grid = useFlowState((s) => s.grid);
  const snapOn = useFlowState((s) => s.snap);
  const guides = useFlowState((s) => s.guides);
  const minimap = useFlowState((s) => s.minimap);
  const legend = useFlowState((s) => s.legend);
  const inspector = useFlowState((s) => s.inspector);
  const panel = useFlowState((s) => s.panel);
  const issues = useMemo(() => lint(flow).filter((i) => i.level !== 'info').length, [flow]);
  const run = (id: string) => commands(studio, onGuide).find((c) => c.id === id)!.run();
  const toggle = (p: typeof panel) => studio.set({ panel: panel === p ? 'none' : p, ...(p === 'versions' || panel === 'versions' ? { compare: null } : {}) });
  const exports: [string, typeof FileJson, string, string][] = [
    ['x:json', FileJson, 'Flowchart file (JSON)', 'Opens in Flow Studio and in Sundial'], ['x:md', FileText, 'For an AI coding agent (Markdown)', 'Steps, variables, formulas, instructions'],
    ['x:xlsx', FileSpreadsheet, 'Excel', 'Shapes you can edit, and the lists'], ['x:png', FileImage, 'Picture (PNG)', 'High resolution'], ['x:svg', FileImage, 'Drawing (SVG)', 'Sharp at any size'],
    ['x:mmd', FileCode2, 'Mermaid diagram', 'For documents and wikis'], ['x:csv', Table2, 'Variables (CSV)', 'The registry with its dependencies'],
  ];
  return (
    <header className="fs-top">
      <Btn icon={ArrowLeft} label="All flowcharts" onClick={onBack} />
      <input className="fs-name" aria-label="Name of the flowchart" value={flow.meta.name} size={Math.max(8, Math.min(34, flow.meta.name.length))} onChange={(e) => studio.update('Rename', (f) => ({ ...f, meta: { ...f.meta, name: e.target.value } }), { merge: 'name' })} onBlur={() => !studio.get().flow.meta.name.trim() && studio.update('Rename', (f) => ({ ...f, meta: { ...f.meta, name: 'Untitled flowchart' } }))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      <span className="fs-saved">{saved}</span>
      <i className="fs-sep" />
      <Btn icon={Undo2} label={undoOf ? `Undo: ${undoOf}` : 'Undo'} keyHint="Mod+Z" disabled={!undoOf} onClick={studio.undo} />
      <Btn icon={Redo2} label={redoOf ? `Redo: ${redoOf}` : 'Redo'} keyHint="Mod+Shift+Z" disabled={!redoOf} onClick={studio.redo} />
      <i className="fs-sep" />
      <Btn icon={Hand} label="Move: drag the canvas to look around" on={tool === 'move'} onClick={() => studio.set({ tool: 'move' })} />
      <Btn icon={BoxSelect} label="Select: drag a box around steps" on={tool === 'marquee'} onClick={() => studio.set({ tool: 'marquee' })} />
      <Menu trigger={(p) => <Btn icon={LayoutDashboard} text="Tidy up" {...p} />}>
        {(close) => (
          <>
            <Item icon={Workflow} onClick={() => { close(); run('tidy:right'); }}>Left to right</Item>
            <Item icon={AlignVerticalJustifyStart} onClick={() => { close(); run('tidy:down'); }}>Top to bottom</Item>
            <Item icon={Rows3} hint="Every top-level group becomes a lane" onClick={() => { close(); run('tidy:lanes'); }}>A lane per group</Item>
          </>
        )}
      </Menu>
      <Menu trigger={(p) => <Btn icon={Grid2x2} text="View" {...p} />}>
        {() => (
          <>
            {(['dots', 'lines', 'off'] as const).map((g) => <Item key={g} on={grid === g} onClick={() => studio.set({ grid: g })}>{g === 'dots' ? 'Dot grid' : g === 'lines' ? 'Line grid' : 'No grid'}</Item>)}
            <hr />
            <Item on={snapOn} hint="Hold Alt to move freely" onClick={() => studio.set({ snap: !snapOn })}>Snap to the grid</Item>
            <Item on={guides} onClick={() => studio.set({ guides: !guides })}>Line up with other steps</Item>
            <hr />
            <Item on={minimap} onClick={() => studio.set({ minimap: !minimap })}>Map</Item>
            <Item on={legend} hint="Show or hide kinds of arrows" onClick={() => studio.set({ legend: !legend })}>Legend and people</Item>
          </>
        )}
      </Menu>
      <span className="fs-gap" />
      <Btn icon={Braces} text="Variables" on={panel === 'variables'} onClick={() => toggle('variables')} />
      <Btn icon={TriangleAlert} text={issues ? `Checks ${issues}` : 'Checks'} className={issues ? 'fs-warn' : ''} on={panel === 'checks'} onClick={() => toggle('checks')} />
      <Btn icon={History} text="Versions" on={panel === 'versions'} onClick={() => toggle('versions')} />
      <i className="fs-sep" />
      <Btn icon={Search} text="Find" hint="Find in this flowchart" keyHint="Mod+F" onClick={() => openFind(studio)} />
      <Btn icon={Command} className="fs-wide" label="Commands: run anything" keyHint="Mod+K" onClick={() => studio.set({ palette: true })} />
      <Btn icon={BookOpen} label="How to use" onClick={onGuide} />
      <Btn icon={Play} text="Present" onClick={() => present(studio)} />
      <Menu align="right" wide trigger={(p) => <Btn kind="fill" icon={Download} text="Export" {...p} />}>
        {(close) => exports.map(([id, icon, label, hint]) => <Item key={id} icon={icon} hint={hint} onClick={() => { close(); run(id); }}>{label}</Item>)}
      </Menu>
      {extra && <span className="fs-extra">{extra}</span>}
      <Btn icon={PanelRight} className="fs-wide" label={inspector ? 'Hide details' : 'Show details'} on={inspector} onClick={() => studio.set({ inspector: !inspector })} />
    </header>
  );
}

function Rail() {
  const studio = useStudio();
  return (
    <nav className="fs-rail" aria-label="Add a step">
      {NODE_TYPES.map((t) => {
        const { icon: Icon, label, hint } = NODE_META[t];
        return (
          <button key={t} type="button" title={`${hint}. Click to add, or drag onto the canvas.`} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, t); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => addAtCentre(studio, t)}>
            <Icon size={17} aria-hidden /><span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function Hints() {
  const studio = useStudio();
  const empty = useFlowState((s) => !Object.keys(s.flow.nodes).length && !Object.keys(s.flow.groups).length);
  const trace = useFlowState((s) => s.trace);
  const flow = useFlowState((s) => s.flow);
  const person = useFlowState((s) => s.person);
  const editing = useFlowState((s) => s.editing);
  if (trace || person) {
    const what = trace ? (trace.kind === 'variable' ? flow.variables[trace.id]?.key : flow.nodes[trace.id]?.title) : flow.people[person!]?.name;
    if (!what) return null;
    return (
      <div className="fs-banner" role="status">
        {trace ? <>Tracing <strong>{what}</strong><span><i style={{ background: 'var(--fs-up)' }} />feeds it</span><span><i style={{ background: 'var(--fs-down)' }} />depends on it</span></> : <>Steps of <strong>{what}</strong></>}
        <Btn icon={X} label="Show everything" onClick={() => studio.set({ trace: null, person: null })} />
      </div>
    );
  }
  if (!empty || editing) return null;
  return (
    <div className="fs-start">
      <p>Double-click anywhere to add your first step</p>
      <small>or pick a kind at the left. Drag from a step's dot to add the next one.</small>
    </div>
  );
}

function Legend() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const hidden = useFlowState((s) => s.hidden);
  const person = useFlowState((s) => s.person);
  const count = (c: string) => values(flow.edges).filter((e) => e.category === c).length;
  const people = values(flow.people).map((p) => ({ ...p, n: values(flow.nodes).filter((x) => x.assignees.includes(p.id)).length })).filter((p) => p.n);
  return (
    <div className="fs-legend">
      <h3>Arrows</h3>
      {CATEGORIES.map((c) => (
        <Toggle key={c} on={!hidden.has(c)} onToggle={(on) => { const next = new Set(hidden); if (on) next.delete(c); else next.add(c); studio.set({ hidden: next }); }}>
          <svg width={26} height={8} aria-hidden><path d="M1 4H25" stroke={CATEGORY_META[c].color} strokeWidth={2} strokeDasharray={DASH[CATEGORY_META[c].line]} /></svg>
          {CATEGORY_META[c].label}<small>{count(c)}</small>
        </Toggle>
      ))}
      {people.length > 0 && (
        <>
          <h3>People</h3>
          {people.map((p) => (
            <button key={p.id} type="button" aria-pressed={person === p.id} onClick={() => studio.set({ person: person === p.id ? null : p.id, trace: null })}>
              <UserRound size={14} style={{ color: personColor(p.name) }} aria-hidden /><span>{p.name}</span><small>{p.n}</small>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

function Hud({ minimap }: { minimap: boolean }) {
  const studio = useStudio();
  const k = useFlowState((s) => s.view.k);
  return (
    <div className="fs-hud">
      {minimap && <Minimap />}
      <div className="fs-zoom">
        <Btn icon={MapIcon} label={minimap ? 'Hide the map' : 'Show the map'} on={minimap} onClick={() => studio.set({ minimap: !minimap })} />
        <Btn icon={Minus} label="Zoom out" onClick={() => studio.zoomTo(k / 1.25)} />
        <Btn text={`${Math.round(k * 100)}%`} hint="Back to 100%" keyHint="Shift+0" onClick={() => studio.zoomTo(1)} />
        <Btn icon={Plus} label="Zoom in" onClick={() => studio.zoomTo(k * 1.25)} />
        <Btn icon={Maximize} label="Fit to screen" keyHint="Shift+1" onClick={() => studio.fit()} />
      </div>
    </div>
  );
}

/** A step in Presentation Mode: read it, and comment. */
function Card() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const id = useFlowState((s) => (s.selection.size === 1 ? [...s.selection][0] : null));
  const n = id ? flow.nodes[id] : null;
  if (!n) return null;
  const chips = (label: string, list: string[]) => list.length > 0 && <p><small>{label}</small> <code>{list.join(', ')}</code></p>;
  const who = n.assignees.map((p) => flow.people[p]?.name).filter(Boolean).join(', ');
  return (
    <aside className="fs-card" aria-label={n.title}>
      <header><small>{[NODE_META[n.type].label, n.status && STATUS_META[n.status].label].filter(Boolean).join(' · ')}</small><Btn icon={X} label="Close" onClick={() => studio.select([])} /></header>
      <h2>{n.title}</h2>
      {n.subtitle && <p>{n.subtitle}</p>}
      {(who || n.team) && <p><small>With</small> {[who, n.team].filter(Boolean).join(' · ')}</p>}
      {n.formula && <pre>{n.formula}</pre>}
      {n.items.length > 0 && <ul>{n.items.map((i) => <li key={i.id}>{i.text}</li>)}</ul>}
      {chips('Uses', varsReadBy(flow, n).map((v) => v.key))}
      {chips('Makes', varsMadeBy(flow, n).map((v) => v.key))}
      {n.notes && <p className="fs-pre">{n.notes}</p>}
      <h3>Comments</h3>
      <Comments n={n} />
    </aside>
  );
}

/* ------------------------------------------------------------------ command palette */

function Palette({ onGuide }: { onGuide: () => void }) {
  const studio = useStudio();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const flow = useFlowState((s) => s.flow);
  const close = useCallback(() => {
    studio.set({ palette: false });
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.fs-canvas')?.focus({ preventScroll: true }));
  }, [studio]);
  const all = useMemo(() => {
    const go = (id: string) => () => { studio.select([id]); studio.fit([id]); };
    return [
      ...values(flow.nodes).map((n) => ({ id: n.id, name: n.title || 'Untitled', about: NODE_META[n.type].label, icon: NODE_META[n.type].icon, run: go(n.id) })),
      ...values(flow.groups).map((g) => ({ id: g.id, name: g.title, about: 'Group', icon: Expand, run: go(g.id) })),
      ...values(flow.variables).map((v) => ({ id: v.id, name: v.key, about: v.label ? `Variable · ${v.label}` : 'Variable', icon: Braces, run: () => studio.set({ panel: 'variables', trace: { kind: 'variable', id: v.id } }) })),
      ...commands(studio, onGuide).map((c) => ({ ...c, icon: ListTree })),
    ];
  }, [flow, studio, onGuide]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (words.length ? all.filter((x) => words.every((w) => `${x.name} ${x.about ?? ''}`.toLowerCase().includes(w))) : [...all.filter((x) => /^(add|tidy|x|wire|fit|find|variables|checks|versions|present|guide)/.test(x.id)), ...all]).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, 60);
  const pick = (i: number) => {
    const x = found[i];
    if (!x) return;
    close();
    x.run();
  };
  useEffect(() => {
    // Newer browsers answer with a promise, which must not become the effect's clean-up.
    void listRef.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <div className="fs-veil" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="fs-palette" role="dialog" aria-label="Find and run anything" aria-modal="true">
        <input
          autoFocus className="fs-input" role="combobox" aria-expanded aria-controls="fs-found" aria-activedescendant={found[at] ? `fs-f-${at}` : undefined} aria-label="Find a step, group, variable or command" placeholder="Find a step, group, variable or command" value={q}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(found.length - 1, i + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
            if (e.key === 'Enter') { e.preventDefault(); pick(at); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
          }}
        />
        <ul id="fs-found" role="listbox" ref={listRef}>
          {found.map((x, i) => (
            <li key={x.id} id={`fs-f-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(i)}>
              <x.icon size={15} aria-hidden /><span>{x.name}</span>{x.about && <small>{x.about}</small>}{'key' in x && x.key && <kbd>{keys(x.key as string)}</kbd>}
            </li>
          ))}
          {!found.length && <li className="fs-note">Nothing found</li>}
        </ul>
      </div>
    </div>
  );
}

export type { Host };
