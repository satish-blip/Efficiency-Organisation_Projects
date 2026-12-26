/** The panel at the bottom: the variable registry, the checks, and saved versions. */
import { useMemo, useState } from 'react';
import { CircleAlert, CircleCheck, FlaskConical, GitCompare, Info, Link2, Plus, RotateCcw, Route, Trash2, TriangleAlert, X } from 'lucide-react';
import { CHANGE_META, type Change } from './diff';
import { useDiff } from './Canvas';
import { FUNCTION_NAMES } from './formula';
import { lint, type Issue } from './lint';
import { VAR_TYPE_META } from './looks';
import { addVariable, patchVariable, removeVariable, renameKey } from './ops';
import { useFlowState, useStudio, type Studio } from './store';
import { uid, values, VAR_TYPES, type Flow, type FlowContent, type ID, type Variable } from './types';
import { Btn, Checked, Pick, Seg, Text } from './ui';
import { autoWire, evaluateAll, formatValue, impact, lineage, runSandbox, usage } from './variables';

export function Drawer() {
  const panel = useFlowState((s) => s.panel);
  return panel === 'variables' ? <Variables /> : panel === 'checks' ? <Checks /> : panel === 'versions' ? <Versions /> : null;
}

function Bar({ title, children }: { title: string; children?: React.ReactNode }) {
  const studio = useStudio();
  return (
    <header className="fs-bar">
      <h2>{title}</h2>
      {children}
      <span className="fs-gap" />
      <Btn icon={X} label="Close" onClick={() => studio.set({ panel: 'none', ...(title === 'Versions' ? { compare: null } : {}) })} />
    </header>
  );
}

export function wire(studio: Studio): void {
  const r = autoWire(studio.get().flow);
  studio.update('Auto-wire', () => r.flow);
  const bits = [r.added && `${r.added} added`, r.removed && `${r.removed} removed`].filter(Boolean);
  studio.host.notify(bits.length ? `Arrows from shared variables: ${bits.join(', ')}` : r.kept ? 'The arrows already match the variables' : 'No step uses a variable that another step makes');
}

type VarView = 'table' | 'matrix' | 'tree';

function Variables() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const sandbox = useFlowState((s) => s.sandbox);
  const trace = useFlowState((s) => s.trace);
  const [view, setView] = useState<VarView>('table');
  const [q, setQ] = useState('');
  const text = q.trim().toLowerCase();
  const list = values(flow.variables).filter((v) => !text || `${v.key} ${v.label} ${v.category}`.toLowerCase().includes(text));
  return (
    <section className="fs-drawer" aria-label="Variables">
      <Bar title="Variables">
        <Btn kind="line" icon={Plus} text="Add" onClick={() => studio.update('Add variable', (f) => addVariable(f).flow)} />
        <Seg<VarView> label="View" value={view} options={[['table', 'Table'], ['matrix', 'Dependencies'], ['tree', 'Tree']]} onPick={setView} />
        <Btn kind="line" icon={Link2} text="Auto-wire" hint="Draw a dashed arrow from the step that makes a variable to each step that uses it" onClick={() => wire(studio)} />
        <Btn kind="line" icon={FlaskConical} text="What if" on={!!sandbox} hint="Try other values without changing the flowchart" onClick={() => studio.set({ sandbox: sandbox ? null : {} })} />
        {trace && <Btn kind="line" icon={X} text="Stop tracing" onClick={() => studio.set({ trace: null })} />}
        <input className="fs-input fs-search" type="search" aria-label="Find a variable" placeholder="Find" value={q} onChange={(e) => setQ(e.target.value)} />
      </Bar>
      {!values(flow.variables).length ? (
        <div className="fs-empty">
          <p>Variables are the numbers and assumptions your steps share, such as <code>base_lr</code>. Name one in a step's formula and it counts as used there.</p>
          <Btn kind="fill" icon={Plus} text="Add the first variable" onClick={() => studio.update('Add variable', (f) => addVariable(f).flow)} />
        </div>
      ) : (
        <div className="fs-scroll">{view === 'table' ? <Table list={list} flow={flow} /> : view === 'matrix' ? <Matrix list={list} flow={flow} /> : <Tree flow={flow} list={list} />}</div>
      )}
    </section>
  );
}

const NameOf = ({ flow, id }: { flow: FlowContent; id: ID }) => {
  const studio = useStudio();
  return (
    <button type="button" className="fs-link" onClick={() => { studio.select([id]); studio.fit([id]); }}>{flow.nodes[id]?.title || 'Untitled'}</button>
  );
};

function Table({ list, flow }: { list: Variable[]; flow: Flow }) {
  const studio = useStudio();
  const over = useFlowState((s) => s.sandbox);
  const trace = useFlowState((s) => s.trace);
  const u = usage(flow);
  const sand = useMemo(() => (over ? runSandbox(flow, over) : null), [flow, over]);
  const plain = useMemo(() => evaluateAll(flow), [flow]);
  const lit = useMemo(() => (trace ? lineage(flow, trace).variables : null), [flow, trace]);
  const steps = values(flow.nodes).filter((n) => n.type !== 'note').sort((a, b) => a.title.localeCompare(b.title));
  const set = (id: ID, k: keyof Variable) => (v: string) => studio.update('Edit variable', (f) => patchVariable(f, id, { [k]: v }), { merge: `${id}:${k}` });
  const cats = [...new Set(values(flow.variables).map((v) => v.category).filter(Boolean))];
  return (
    <>
      <datalist id="fs-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <table className="fs-table">
        <thead><tr><th>Key</th><th>Label</th><th>Group</th><th>Type</th><th>Value</th><th>Unit</th><th>Formula</th>{over && <th>What if</th>}<th>Result</th><th>Made by</th><th>Used by</th><th><span className="fs-sr">Actions</span></th></tr></thead>
        <tbody>
          {list.map((v) => {
            const now = (sand?.now ?? plain).get(v.id)!;
            const was = plain.get(v.id)!;
            const moved = sand?.changed.has(v.id);
            const tracing = trace?.kind === 'variable' && trace.id === v.id;
            const n = u.readers.get(v.id)?.size ?? 0;
            const e = u.exprs.get(v.id);
            const noNumber = v.type === 'text' || v.type === 'table';
            return (
              <tr key={v.id} className={`${lit && !lit.has(v.id) ? 'fs-dim' : ''}${moved ? ' fs-moved' : ''}`}>
                <td className="fs-w-key"><Checked mono label="Key" value={v.key} commit={(k) => {
                  const r = renameKey(studio.get().flow, v.id, k);
                  if (typeof r === 'string') return r;
                  studio.update('Rename variable', () => r);
                }} /></td>
                <td className="fs-w-label"><Text label="Label" value={v.label} onText={set(v.id, 'label')} /></td>
                <td className="fs-w-cat"><Text label="Group" list="fs-cats" value={v.category} onText={set(v.id, 'category')} /></td>
                <td className="fs-w-type"><Pick label="Type" value={v.type} options={VAR_TYPES.map((t) => [t, VAR_TYPE_META[t]] as const)} onPick={(t) => studio.update('Edit variable', (f) => patchVariable(f, v.id, { type: t }))} /></td>
                <td className="fs-w-val"><Text label="Value" value={v.value} onText={set(v.id, 'value')} placeholder={v.formula ? 'From formula' : ''} /></td>
                <td className="fs-w-unit"><Text label="Unit" value={v.unit} onText={set(v.id, 'unit')} /></td>
                <td className="fs-w-form"><Text label="Formula" mono value={v.formula} onText={set(v.id, 'formula')} placeholder="= a / b" />{e && 'error' in e && <span className="fs-error">{e.error}</span>}</td>
                {over && (
                  <td className="fs-w-val">
                    {!noNumber && <input className="fs-input" aria-label={`Try another value for ${v.key}`} value={over[v.id] ?? ''} placeholder={was.ok ? formatValue(v, was.n) : ''} onChange={(ev) => {
                      const { [v.id]: _old, ...rest } = over;
                      studio.set({ sandbox: ev.target.value.trim() ? { ...rest, [v.id]: ev.target.value } : rest });
                    }} />}
                  </td>
                )}
                <td className="fs-result">
                  {now.ok ? <strong>{formatValue(v, now.n)}</strong> : <small title={now.why}>{noNumber ? '' : v.formula || v.value ? now.why : ''}</small>}
                  {moved && was.ok && <small>was {formatValue(v, was.n)}</small>}
                </td>
                <td className="fs-w-src"><Pick label="Made by" value={v.sourceId ?? ''} options={[['', 'Nobody'], ...steps.map((s) => [s.id, s.title || 'Untitled'] as const)]} onPick={(id) => studio.update('Edit variable', (f) => patchVariable(f, v.id, { sourceId: id || null }))} /></td>
                <td>{n ? <button type="button" className="fs-link" title={[...u.readers.get(v.id)!].map((id) => flow.nodes[id].title).join('\n')} onClick={() => studio.select(u.readers.get(v.id)!)}>{n === 1 ? '1 step' : `${n} steps`}</button> : <small>No step</small>}</td>
                <td className="fs-actions">
                  <Btn icon={Route} label={`Trace ${v.key}`} on={tracing} onClick={() => studio.set({ trace: tracing ? null : { kind: 'variable', id: v.id } })} />
                  <Btn icon={Trash2} label={`Delete ${v.key}`} onClick={() => studio.update('Delete variable', (f) => removeVariable(f, v.id))} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="fs-note">Formulas can use {FUNCTION_NAMES.join(', ')}. In a % variable, 5 and 5% are the same.</p>
    </>
  );
}

function Matrix({ list, flow }: { list: Variable[]; flow: Flow }) {
  const studio = useStudio();
  const u = usage(flow);
  return (
    <table className="fs-table fs-read">
      <thead><tr><th>Variable</th><th>Depends on</th><th>Produced by</th><th>Used by</th><th>Downstream impact</th></tr></thead>
      <tbody>
        {list.map((v) => {
          const far = impact(flow, v.id);
          return (
            <tr key={v.id}>
              <td><button type="button" className="fs-link fs-mono" onClick={() => studio.set({ trace: { kind: 'variable', id: v.id } })}>{v.key}</button></td>
              <td className="fs-mono">{[...(u.inputs.get(v.id) ?? [])].map((id) => flow.variables[id].key).join(', ') || '–'}</td>
              <td>{v.sourceId && flow.nodes[v.sourceId] ? <NameOf flow={flow} id={v.sourceId} /> : '–'}</td>
              <td>{[...(u.readers.get(v.id) ?? [])].map((id) => <NameOf key={id} flow={flow} id={id} />)}{!u.readers.get(v.id)?.size && '–'}</td>
              <td>{far.variables.length > 0 && <span className="fs-mono">{far.variables.map((id) => flow.variables[id].key).join(', ')}</span>}{far.nodes.length > 0 && <small>{far.nodes.length === 1 ? '1 step' : `${far.nodes.length} steps`}: {far.nodes.map((id) => flow.nodes[id].title).join(', ')}</small>}{!far.nodes.length && !far.variables.length && '–'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** From the assumptions down: each variable with what depends on it underneath. */
function Tree({ flow, list }: { flow: Flow; list: Variable[] }) {
  const studio = useStudio();
  const u = usage(flow);
  const shown = new Set(list.map((v) => v.id));
  const roots = list.filter((v) => ![...(u.inputs.get(v.id) ?? [])].some((id) => shown.has(id)));
  // Variables that only depend on each other have no root of their own.
  const reached = new Set<ID>();
  const reach = (id: ID) => {
    if (reached.has(id)) return;
    reached.add(id);
    for (const d of u.dependents.get(id) ?? []) reach(d);
  };
  roots.forEach((r) => reach(r.id));
  const top = [...roots, ...list.filter((v) => !reached.has(v.id))];
  const branch = (id: ID, path: ID[]): React.ReactNode => {
    const v = flow.variables[id];
    const kids = [...(u.dependents.get(id) ?? [])].filter((k) => !path.includes(k));
    return (
      <li key={id}>
        <button type="button" className="fs-link fs-mono" onClick={() => studio.set({ trace: { kind: 'variable', id } })}>{v.key}</button>
        <small>{[v.label, v.sourceId && flow.nodes[v.sourceId] && `made by ${flow.nodes[v.sourceId].title}`].filter(Boolean).join(' · ')}</small>
        {kids.length > 0 && path.length < 12 && <ul>{kids.map((k) => branch(k, [...path, id]))}</ul>}
      </li>
    );
  };
  return <ul className="fs-tree">{top.map((v) => branch(v.id, []))}</ul>;
}

/* ------------------------------------------------------------------ checks */

const ICON = { error: CircleAlert, warning: TriangleAlert, info: Info };

function Checks() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const issues = lint(flow);
  const open = (i: Issue) => {
    if (i.nodes.length) {
      studio.select(i.nodes);
      studio.fit(i.nodes);
    }
    if (i.variable) studio.set({ panel: 'variables', trace: { kind: 'variable', id: i.variable } });
  };
  return (
    <section className="fs-drawer" aria-label="Checks">
      <Bar title="Checks" />
      <div className="fs-scroll">
        {!issues.length && <p className="fs-allgood"><CircleCheck size={18} aria-hidden /> No loops, broken variables or loose steps.</p>}
        <ul className="fs-issues">
          {issues.map((i) => {
            const Icon = ICON[i.level];
            return <li key={i.id}><button type="button" onClick={() => open(i)}><Icon size={16} className={`fs-${i.level}`} aria-label={i.level} /><span>{i.text}</span></button></li>;
          })}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ versions */

function Versions() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const compare = useFlowState((s) => s.compare);
  const changes = useDiff();
  const [name, setName] = useState('');
  const next = `v${flow.snapshots.length + 1}`;
  const save = () => {
    const { snapshots, app: _a, schemaVersion: _v, ...content } = studio.get().flow;
    const s = { id: uid('s'), name: name.trim() || next, at: new Date().toISOString(), content };
    studio.update('Save version', (f) => ({ ...f, snapshots: [...snapshots, s] }));
    setName('');
  };
  const back = (id: ID) => {
    const s = flow.snapshots.find((x) => x.id === id)!;
    studio.update('Go back to version', (f) => ({ ...f, ...s.content, meta: { ...s.content.meta, id: f.meta.id, createdAt: f.meta.createdAt } }), { select: [] });
    studio.set({ compare: null, trace: null });
    studio.fit();
    studio.host.notify(`Back to ${s.name}`, 'default', { label: 'Undo', run: studio.undo });
  };
  const named = (kind: string, id: ID) => {
    const pick = (c: FlowContent | undefined) => c && (kind === 'nodes' ? c.nodes[id]?.title : kind === 'groups' ? c.groups[id]?.title : kind === 'variables' ? c.variables[id]?.key : c.edges[id] && `${c.nodes[c.edges[id].from]?.title ?? '?'} → ${c.nodes[c.edges[id].to]?.title ?? '?'}`);
    return pick(flow) || pick(changes?.before) || 'Untitled';
  };
  const WORD = { nodes: 'Step', groups: 'Group', edges: 'Arrow', variables: 'Variable' } as const;
  return (
    <section className="fs-drawer" aria-label="Versions">
      <Bar title="Versions">
        <input className="fs-input fs-search" aria-label="Name of this version" placeholder={next} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <Btn kind="line" icon={Plus} text="Save this version" onClick={save} />
      </Bar>
      <div className="fs-scroll fs-versions">
        {!flow.snapshots.length && <p className="fs-note">Save a version before a big change. You can then see what is different, or go back.</p>}
        <ul>
          {[...flow.snapshots].reverse().map((s) => (
            <li key={s.id} data-on={compare === s.id || undefined}>
              <span><strong>{s.name}</strong><small>{new Date(s.at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span>
              <Btn kind="line" icon={GitCompare} text={compare === s.id ? 'Stop comparing' : 'Compare with now'} on={compare === s.id} onClick={() => studio.set({ compare: compare === s.id ? null : s.id })} />
              <Btn icon={RotateCcw} label={`Go back to ${s.name}`} onClick={() => back(s.id)} />
              <Btn icon={Trash2} label={`Delete ${s.name}`} onClick={() => studio.update('Delete version', (f) => ({ ...f, snapshots: f.snapshots.filter((x) => x.id !== s.id) }))} />
            </li>
          ))}
        </ul>
        {changes && (
          <div className="fs-changes" aria-live="polite">
            <p>{(['added', 'modified', 'removed'] as Change[]).map((c) => {
              const n = (['nodes', 'groups', 'edges', 'variables'] as const).reduce((t, k) => t + [...changes.d[k].values()].filter((x) => x === c).length, 0);
              return <span key={c}><i style={{ background: CHANGE_META[c].color }} />{n} {CHANGE_META[c].label.toLowerCase()}</span>;
            })}</p>
            {!changes.d.total && <p className="fs-note">Nothing has changed since. Moving a step does not count.</p>}
            <ul>
              {(['nodes', 'groups', 'edges', 'variables'] as const).flatMap((k) => [...changes.d[k]].map(([id, c]) => (
                <li key={k + id}>
                  <i style={{ background: CHANGE_META[c].color }} />
                  <button type="button" className="fs-link" disabled={c === 'removed' || k === 'variables'} onClick={() => { studio.select([id]); if (k !== 'edges') studio.fit([id]); }}>{named(k, id)}</button>
                  <small>{WORD[k]} {CHANGE_META[c].label.toLowerCase()}</small>
                </li>
              )))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
