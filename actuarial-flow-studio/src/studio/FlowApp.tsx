/**
 * The whole flowchart section: the list of flowcharts, and the editor for the open one. The app around
 * it says where flowcharts are kept (`repo`) and who the people are (`host`).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Copy, FileUp, MoreHorizontal, Plus, Trash2, Workflow } from 'lucide-react';
import { fileName, fileText, parseFlow } from './file';
import { exampleFlow } from './guide/example';
import { Guide } from './guide/Guide';
import { NODE_META, PALETTES } from './looks';
import { duplicateFlow, matchPeople } from './ops';
import { groupBox, nodeBox } from './measure';
import { scene, sceneBounds } from './scene';
import { Studio, type Host } from './store';
import { StudioView } from './Studio';
import { TEMPLATES } from './templates';
import type { Flow, ID } from './types';
import { Btn, Item, Menu } from './ui';
import './studio.css';

export interface FlowRepo {
  save: (flow: Flow) => Promise<void>;
  /** Answers true when the app asked first and told the person itself; otherwise the list offers Undo. */
  remove: (flow: Flow) => Promise<boolean | void>;
}

export interface FlowAppProps {
  /** Every flowchart, newest first; null while they load. */
  flows: Flow[] | null;
  repo: FlowRepo;
  host: Host;
  /** The open flowchart, or GUIDE. The app keeps it, so it can be part of the address. */
  openId: ID | null;
  onOpen: (id: ID | null) => void;
  /** Shown beside the title of the list, and in the editor's bar. */
  extra?: ReactNode;
}

/** In place of a flowchart's id, this opens the How to use page. */
export const GUIDE = 'guide';

export function FlowApp({ flows, repo, host, openId, onOpen, extra }: FlowAppProps) {
  const open = openId ? flows?.find((f) => f.meta.id === openId) : null;
  // The address names a flowchart that is not here (deleted, or from another computer).
  useEffect(() => {
    if (openId && openId !== GUIDE && flows && !open) onOpen(null);
  }, [openId, flows, open, onOpen]);
  if (!flows) return <div className="fs fs-home" aria-busy="true" />;
  const example = async () => {
    const f = exampleFlow();
    f.meta.author = host.me;
    f.meta.name = freeName(flows, f.meta.name);
    try {
      await repo.save(f);
      onOpen(f.meta.id);
    } catch (e) {
      host.notify((e as Error).message || 'Could not save the flowchart', 'error');
    }
  };
  const guide = (onClose: () => void) => <Guide sundial={!!host.teamLabel} onClose={onClose} onOpenExample={() => void example()} />;
  if (openId === GUIDE) return guide(() => onOpen(null));
  if (open) return <Editor key={open.meta.id} stored={open} repo={repo} host={host} onBack={() => onOpen(null)} extra={extra} guide={guide} />;
  return <Home flows={flows} repo={repo} host={host} onOpen={onOpen} extra={extra} />;
}

function freeName(flows: Flow[], name: string): string {
  const names = new Set(flows.map((f) => f.meta.name));
  if (!names.has(name)) return name;
  let i = 2;
  while (names.has(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

type Saved = 'saved' | 'saving' | 'failed';

function Editor({ stored, repo, host, onBack, extra, guide }: { stored: Flow; repo: FlowRepo; host: Host; onBack: () => void; extra?: ReactNode; guide: (onClose: () => void) => ReactNode }) {
  const [reading, setReading] = useState(false);
  const [state, setState] = useState<Saved>('saved');
  const [studio, setStudio] = useState(() => new Studio(stored, host));
  const pending = useRef<Flow | null>(null);
  const timer = useRef(0);
  /** The versions this editor wrote, to tell its own saves from a change made elsewhere. */
  const mine = useRef(new Set([stored.meta.updatedAt]));

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const f = pending.current;
    if (!f) return;
    pending.current = null;
    mine.current.add(f.meta.updatedAt);
    try {
      await repo.save(f);
      if (!pending.current) setState('saved');
    } catch {
      // Keep it, so the next change or a second try saves it.
      pending.current ??= f;
      setState('failed');
    }
  }, [repo]);

  useEffect(() => {
    studio.onFlow = (f) => {
      pending.current = f;
      setState('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 400);
    };
  }, [studio, flush]);
  useEffect(() => studio.setTeam(host), [studio, host]);
  // Leaving the page or the app must not lose the last keystrokes.
  useEffect(() => {
    const now = () => void flush();
    const hidden = () => document.visibilityState === 'hidden' && now();
    window.addEventListener('pagehide', now);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', now);
      document.removeEventListener('visibilitychange', hidden);
      now();
    };
  }, [flush]);
  // Changed outside this editor (a restored backup, another tab): show that, unless there is work not saved yet.
  useEffect(() => {
    if (mine.current.has(stored.meta.updatedAt) || pending.current) return;
    mine.current.add(stored.meta.updatedAt);
    setStudio(new Studio(stored, host));
  }, [stored, host]);

  const text = state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : <button type="button" className="fs-link fs-error" onClick={() => void flush()}>Not saved. Try again</button>;
  // The guide lies over the editor, so the flowchart, its undo history and the view are as they were.
  return (
    <div className="fs-host">
      <StudioView key={studioKey(studio)} studio={studio} onBack={() => void flush().then(onBack)} onGuide={() => setReading(true)} saved={<span role="status">{text}</span>} extra={extra} />
      {reading && <div className="fs-over">{guide(() => setReading(false))}</div>}
    </div>
  );
}

const studioKeys = new WeakMap<Studio, number>();
let nextKey = 0;
function studioKey(s: Studio): number {
  if (!studioKeys.has(s)) studioKeys.set(s, nextKey++);
  return studioKeys.get(s)!;
}

/* ------------------------------------------------------------------ the list */

function Home({ flows, repo, host, onOpen, extra }: { flows: Flow[]; repo: FlowRepo; host: Host; onOpen: (id: ID) => void; extra?: ReactNode }) {
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [q, setQ] = useState('');
  const failed = (e: unknown) => host.notify((e as Error).message || 'Could not save the flowchart', 'error');
  const put = async (f: Flow, open = true) => {
    await repo.save(f);
    if (open) onOpen(f.meta.id);
  };
  const free = (name: string) => freeName(flows, name);
  const start = (id: string) => {
    const f = TEMPLATES.find((t) => t.id === id)!.make();
    f.meta.author = host.me;
    f.meta.name = free(f.meta.name);
    put(f).catch(failed);
  };
  const take = async (list: FileList | File[]) => {
    const files = [...list];
    for (const x of files) {
      try {
        const parsed = parseFlow(await x.text());
        const { flow, unmatched } = matchPeople(parsed, host.team);
        const have = flows.find((f) => f.meta.id === flow.meta.id);
        // Never over an existing one: the same flowchart brought in again becomes a copy beside it.
        const next = have ? duplicateFlow(flow, free(`${flow.meta.name} (imported)`)) : flow;
        await put(next, files.length === 1);
        const about = [have && 'You already had this flowchart, so this is a second copy.', host.team.length > 0 && unmatched.length > 0 && `Not in your ${host.teamLabel}: ${unmatched.slice(0, 3).join(', ')}${unmatched.length > 3 ? ` and ${unmatched.length - 3} more` : ''}. They stay on their steps.`].filter(Boolean).join(' ');
        host.notify(`Imported “${next.meta.name}”.${about ? ` ${about}` : ''}`);
      } catch (e) {
        host.notify(`${x.name}: ${(e as Error).message}`, 'error');
      }
    }
  };
  const drop = (f: Flow) => {
    repo.remove(f).then((told) => told || host.notify(`Deleted “${f.meta.name}”`, 'default', { label: 'Undo', run: () => void repo.save(f).catch(failed) }), failed);
  };
  const shown = flows.filter((f) => f.meta.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div
      className="fs fs-home" data-over={over || undefined}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}
    >
      <header className="fs-home-top">
        <h1>Flowcharts</h1>
        <span className="fs-gap" />
        {flows.length > 6 && <input className="fs-input fs-search" type="search" aria-label="Find a flowchart" placeholder="Find" value={q} onChange={(e) => setQ(e.target.value)} />}
        <input ref={file} type="file" accept=".json,application/json" multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; void take(l); }} />
        <Btn kind="line" icon={BookOpen} text="How to use" onClick={() => onOpen(GUIDE)} />
        <Btn kind="line" icon={FileUp} text="Import" hint="Open a flowchart file made here, in Flow Studio, in Sundial or in Actuarial Flow Studio" onClick={() => file.current?.click()} />
        <Btn kind="fill" icon={Plus} text="New" onClick={() => start('blank')} />
        {extra}
      </header>
      {flows.length > 0 && (
        <div className="fs-cards">
          {shown.map((f) => (
            <article key={f.meta.id}>
              <button type="button" className="fs-open" onClick={() => onOpen(f.meta.id)}>
                <Preview flow={f} />
                <strong>{f.meta.name}</strong>
                <small>{Object.keys(f.nodes).length === 1 ? '1 step' : `${Object.keys(f.nodes).length} steps`} · {new Date(f.meta.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</small>
              </button>
              <Menu align="right" trigger={(p) => <Btn icon={MoreHorizontal} label={`More for ${f.meta.name}`} {...p} />}>
                {(close) => (
                  <>
                    <Item icon={Copy} onClick={() => { close(); put(duplicateFlow(f, free(`${f.meta.name} copy`)), false).catch(failed); }}>Duplicate</Item>
                    <Item icon={FileUp} hint="Opens in Flow Studio and in Sundial" onClick={() => { close(); host.save(fileName(f.meta.name, 'flow.json'), fileText(f), 'application/json'); }}>Export file</Item>
                    <Item icon={Trash2} danger onClick={() => { close(); drop(f); }}>Delete</Item>
                  </>
                )}
              </Menu>
            </article>
          ))}
          {!shown.length && <p className="fs-note">No flowchart has that name.</p>}
        </div>
      )}
      <h2>{flows.length ? 'Start another' : 'Start your first flowchart'}</h2>
      <div className="fs-starters">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" onClick={() => start(t.id)}>
            {t.id === 'blank' ? <Plus size={18} aria-hidden /> : <Workflow size={18} aria-hidden />}
            <span><strong>{t.name}</strong><small>{t.about}</small></span>
          </button>
        ))}
      </div>
      <p className="fs-note" data-guide>You can also drop a flowchart file anywhere on this page. Files from Actuarial Flow Studio open too.</p>
    </div>
  );
}

function Preview({ flow }: { flow: Flow }) {
  const s = scene(flow);
  const b = sceneBounds(s, flow);
  if (!b) return <span className="fs-preview" />;
  return (
    <span className="fs-preview">
      <svg viewBox={`${b.x - 20} ${b.y - 20} ${b.w + 40} ${b.h + 40}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
        {s.frames.map((g) => { const q = groupBox(g); return <rect key={g.id} x={q.x} y={q.y} width={q.w} height={q.h} rx={12} style={{ fill: 'var(--muted)', stroke: 'var(--border)', strokeWidth: 3 }} />; })}
        {s.edges.map((e) => <path key={e.edge.id} d={e.d} style={{ fill: 'none', stroke: 'var(--muted-foreground)', strokeWidth: 3, opacity: 0.5 }} />)}
        {s.nodes.map((n) => { const q = nodeBox(flow, n); return <rect key={n.id} x={q.x} y={q.y} width={q.w} height={q.h} rx={10} style={{ fill: 'var(--card)', stroke: n.look.accent ?? PALETTES[n.look.palette ?? NODE_META[n.type].palette].accent, strokeWidth: 4 }} />; })}
        {s.cards.map((g) => { const q = groupBox(g); return <rect key={g.id} x={q.x} y={q.y} width={q.w} height={q.h} rx={10} style={{ fill: 'var(--muted)', stroke: 'var(--muted-foreground)', strokeWidth: 4 }} />; })}
      </svg>
    </span>
  );
}
