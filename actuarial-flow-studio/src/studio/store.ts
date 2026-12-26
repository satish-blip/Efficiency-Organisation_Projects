/**
 * The state of one open flowchart, with undo and redo. The flow itself is never changed in place, so
 * a step in the history is just the flow as it was.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Category, Flow, ID, Pt } from './types';
import { NO_FIND, type Find } from './find';
import { makeRoom, matchPeople } from './ops';
import type { Trace } from './variables';

export interface TeamMember {
  id: ID;
  name: string;
  role: string;
}

/** What the app around the editor provides. The standalone app and Sundial each pass their own. */
export interface Host {
  /** Save a file for the person. */
  save: (name: string, content: string | Blob, mime: string) => void;
  /** People to pick from first (Sundial's Team). */
  team: readonly TeamMember[];
  /** Said beside the people who are in `team`. */
  teamLabel: string;
  /** Who is writing, for comments. */
  me: string;
  /** Given when the app has no name of its own for them: comments then ask for one. */
  setMe?: (name: string) => void;
  notify: (text: string, tone?: 'default' | 'error', action?: { label: string; run: () => void }) => void;
}

export type Panel = 'none' | 'variables' | 'checks' | 'versions';

export interface View {
  x: number;
  y: number;
  k: number;
}

export interface State {
  flow: Flow;
  past: { flow: Flow; label: string }[];
  future: { flow: Flow; label: string }[];
  selection: ReadonlySet<ID>;
  view: View;
  tool: 'move' | 'marquee';
  grid: 'dots' | 'lines' | 'off';
  snap: boolean;
  guides: boolean;
  minimap: boolean;
  legend: boolean;
  inspector: boolean;
  panel: Panel;
  present: boolean;
  trace: Trace | null;
  sandbox: Record<ID, string> | null;
  hidden: ReadonlySet<Category>;
  /** Only this person's steps stand out. */
  person: ID | null;
  compare: ID | null;
  /** Being renamed on the canvas. */
  editing: ID | null;
  palette: boolean;
  /** The find bar is open. What was looked for stays when it closes. */
  finding: boolean;
  find: Find;
}

const HISTORY = 200;
const PREFS = 'flow-studio:view';
type Prefs = Pick<State, 'grid' | 'snap' | 'guides' | 'minimap' | 'legend' | 'inspector'>;
const PREF_KEYS = ['grid', 'snap', 'guides', 'minimap', 'legend', 'inspector'] as const;

function readPrefs(): Prefs {
  const d: Prefs = { grid: 'dots', snap: true, guides: true, minimap: true, legend: false, inspector: true };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<Prefs>;
    for (const k of PREF_KEYS) if (typeof p[k] === typeof d[k]) (d as Record<string, unknown>)[k] = p[k];
    if (!['dots', 'lines', 'off'].includes(d.grid)) d.grid = 'dots';
  } catch {
    /* defaults */
  }
  return d;
}

const NOTHING: ReadonlySet<ID> = new Set();

export class Studio {
  private state: State;
  private listeners = new Set<() => void>();
  private last: { key: string; at: number } | null = null;
  private held: { flow: Flow; label: string } | null = null;
  /** Called with every new version of the flow that should be saved. */
  onFlow: (flow: Flow) => void = () => undefined;
  /** Filled in by the canvas. */
  fit: (ids?: Iterable<ID>) => void = () => undefined;
  zoomTo: (k: number) => void = () => undefined;
  centre: () => Pt = () => ({ x: 0, y: 0 });

  constructor(
    flow: Flow,
    public host: Host,
  ) {
    this.state = {
      flow: matchPeople(flow, host.team).flow, past: [], future: [], selection: NOTHING, view: { x: 0, y: 0, k: 1 }, tool: 'move', ...readPrefs(), panel: 'none', present: false,
      trace: null, sandbox: null, hidden: new Set(), person: null, compare: null, editing: null, palette: false, finding: false, find: NO_FIND,
    };
  }

  get = (): State => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private emit(next: State) {
    const flow = this.state.flow !== next.flow;
    this.state = next;
    if (flow && !this.held) this.onFlow(next.flow);
    for (const fn of [...this.listeners]) fn();
  }

  set = (patch: Partial<Omit<State, 'flow' | 'past' | 'future'>>) => {
    this.emit({ ...this.state, ...patch });
    if (PREF_KEYS.some((k) => k in patch)) {
      try {
        localStorage.setItem(PREFS, JSON.stringify(Object.fromEntries(PREF_KEYS.map((k) => [k, this.state[k]]))));
      } catch {
        /* only a preference */
      }
    }
  };

  /**
   * Change the flow as one step to undo. Changes in a row with the same `merge` key (typing in one
   * field, nudging with the arrow keys) count as one.
   */
  update = (label: string, change: (f: Flow) => Flow, opts: { merge?: string; select?: Iterable<ID> } = {}) => {
    const s = this.state;
    if (this.held) return this.preview(change);
    const flow = makeRoom(s.flow, change(s.flow));
    const selection = opts.select ? new Set(opts.select) : s.selection;
    if (flow === s.flow) {
      if (opts.select) this.emit({ ...s, selection });
      return;
    }
    const now = Date.now();
    const same = !!opts.merge && this.last?.key === opts.merge && now - this.last.at < 1500 && s.past.length > 0 && !s.future.length;
    this.last = opts.merge ? { key: opts.merge, at: now } : null;
    this.emit({ ...s, flow: this.stamp(flow), past: same ? s.past : [...s.past.slice(1 - HISTORY), { flow: s.flow, label }], future: [], selection: this.alive(flow, selection) });
  };

  private stamp = (flow: Flow): Flow => ({ ...flow, meta: { ...flow.meta, updatedAt: new Date().toISOString() } });
  private alive(flow: Flow, ids: ReadonlySet<ID>): ReadonlySet<ID> {
    const ok = [...ids].filter((id) => flow.nodes[id] || flow.groups[id] || flow.edges[id]);
    return ok.length === ids.size ? ids : new Set(ok);
  }

  /** A drag: many small changes on screen, one step to undo when it is dropped. */
  hold = (label: string) => {
    this.held ??= { flow: this.state.flow, label };
  };
  /** Replace what the drag has done so far, always starting from the flow as it was when it began. */
  preview = (change: (f: Flow) => Flow) => {
    if (this.held) this.emit({ ...this.state, flow: change(this.held.flow) });
  };
  drop = (finish: (f: Flow) => Flow = (f) => f) => {
    const h = this.held;
    if (!h) return;
    const flow = makeRoom(h.flow, finish(this.state.flow));
    this.held = null;
    this.last = null;
    if (flow === h.flow) return this.emit({ ...this.state, flow });
    this.emit({ ...this.state, flow: this.stamp(flow), past: [...this.state.past.slice(1 - HISTORY), h], future: [] });
  };
  cancel = () => {
    const h = this.held;
    if (!h) return;
    this.emit({ ...this.state, flow: h.flow });
    this.held = null;
  };
  get dragging() {
    return !!this.held;
  }

  undo = () => this.step('past', 'future');
  redo = () => this.step('future', 'past');
  private step(from: 'past' | 'future', to: 'past' | 'future') {
    if (this.held) return;
    const s = this.state;
    const back = s[from][s[from].length - 1];
    if (!back) return;
    this.last = null;
    this.emit({
      ...s, flow: this.stamp(back.flow), [from]: s[from].slice(0, -1), [to]: [...s[to], { flow: s.flow, label: back.label }], selection: this.alive(back.flow, s.selection), editing: null,
      compare: s.compare && back.flow.snapshots.some((x) => x.id === s.compare) ? s.compare : null,
    });
  }

  select = (ids: Iterable<ID>) => this.set({ selection: new Set(ids) });

  /** The people behind this app changed (someone was renamed in Team). Not something to undo. */
  setTeam = (host: Host) => {
    const before = this.host.team;
    this.host = host;
    if (before === host.team) return;
    const { flow } = matchPeople(this.state.flow, host.team);
    if (flow !== this.state.flow) this.emit({ ...this.state, flow });
    else for (const fn of [...this.listeners]) fn();
  };
}

export const StudioContext = createContext<Studio | null>(null);
export function useStudio(): Studio {
  const s = useContext(StudioContext);
  if (!s) throw new Error('No flowchart is open');
  return s;
}
export function useFlowState<T>(pick: (s: State) => T): T {
  const s = useStudio();
  return useSyncExternalStore(s.subscribe, () => pick(s.get()));
}
