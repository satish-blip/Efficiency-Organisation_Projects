/** The panel at the right: whatever is selected, and everything that can be changed about it. */
import { useMemo, useState } from 'react';
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowDownUp, Check, Copy, Group, Maximize, Plus, Route, Trash2, Ungroup, X } from 'lucide-react';
import { initials, personColor } from './Art';
import { nodesInside, portsOf } from './graph';
import { lint } from './lint';
import { CATEGORY_META, colorsOf, GROUP_META, NODE_META, PALETTES, PRINT, STATUS_META } from './looks';
import { addComment, addPort, addVariable, align, assign, copy, distribute, fitGroup, group, patchEdges, patchGroup, patchNodes, patchVariable, paste, remove, samePerson, setCategory, setLook, topmost, ungroup, type Align } from './ops';
import { useFlowState, useStudio, type TeamMember } from './store';
import { ARROWS, CATEGORIES, GROUP_KINDS, LINE_STYLES, NODE_TYPES, PALETTE_KEYS, ROUTINGS, SIDES, STATUSES, uid, values, type FlowEdge, type FlowGroup, type FlowNode, type ID, type Look, type PaletteKey, type Status } from './types';
import { Btn, Field, Hex, Pick, Seg, Text } from './ui';
import { usage } from './variables';

export function Inspector() {
  const flow = useFlowState((s) => s.flow);
  const sel = useFlowState((s) => s.selection);
  const ids = [...sel];
  const one = ids.length === 1 ? ids[0] : null;
  if (one && flow.nodes[one]) return <NodePanel key={one} n={flow.nodes[one]} />;
  if (one && flow.groups[one]) return <GroupPanel key={one} g={flow.groups[one]} />;
  if (ids.length && ids.every((id) => flow.edges[id])) return <EdgePanel key={ids.join()} edges={ids.map((id) => flow.edges[id])} />;
  if (ids.length) return <ManyPanel ids={ids.filter((id) => !flow.edges[id])} />;
  return <FlowPanel />;
}

function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return <header className="fs-head"><h2>{title}</h2><div>{children}</div></header>;
}
function Section({ title, children, open = true, count }: { title: string; children: React.ReactNode; open?: boolean; count?: number }) {
  return <details className="fs-section" open={open}><summary>{title}{count ? <small>{count}</small> : null}</summary><div>{children}</div></details>;
}

function FlowPanel() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const issues = lint(flow);
  const bad = issues.filter((i) => i.level !== 'info').length;
  const meta = (k: 'description' | 'author') => (v: string) => studio.update('Edit details', (f) => ({ ...f, meta: { ...f.meta, [k]: v } }), { merge: k });
  const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
  return (
    <>
      <Head title="This flowchart" />
      <div className="fs-body">
        <Field label="Description">{(id) => <Text id={id} lines={3} value={flow.meta.description} onText={meta('description')} placeholder="What is it for?" />}</Field>
        <Field label="Author">{(id) => <Text id={id} value={flow.meta.author} onText={meta('author')} />}</Field>
        <p className="fs-note">{[n(values(flow.nodes).length, 'step'), n(values(flow.edges).length, 'arrow'), n(values(flow.groups).length, 'group'), n(values(flow.variables).length, 'variable')].join(' · ')}</p>
        <Btn kind="line" onClick={() => studio.set({ panel: 'checks' })} text={bad ? n(bad, 'thing') + ' to look at' : 'Checks: nothing to fix'} />
        <ul className="fs-tips" data-guide>
          <li>Double-click the canvas to add a step, or a step to rename it.</li>
          <li>Drag from a dot on a step to connect it.</li>
          <li>Hold Shift and drag to select several.</li>
        </ul>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ colours */

function Colours({ ids, look, fallback, radius = true }: { ids: ID[]; look: Look; fallback: PaletteKey; radius?: boolean }) {
  const studio = useStudio();
  const set = (patch: Partial<Look> | null, merge?: string) => studio.update('Colour', (f) => setLook(f, ids, patch), { merge });
  const auto = colorsOf({ palette: look.palette }, fallback, PRINT.light);
  const custom = look.fill || look.accent || look.border || look.text;
  return (
    <>
      <div className="fs-swatches" role="group" aria-label="Palette">
        {PALETTE_KEYS.map((k) => (
          <button key={k} type="button" title={PALETTES[k].label} aria-label={PALETTES[k].label} aria-pressed={!custom && (look.palette ?? fallback) === k} style={{ background: PALETTES[k].accent }} onClick={() => set({ palette: k })}>
            {!custom && (look.palette ?? fallback) === k && <Check size={13} color="#fff" aria-hidden />}
          </button>
        ))}
      </div>
      <details className="fs-custom" open={!!custom}>
        <summary>Custom colours</summary>
        <Hex label="Fill" value={look.fill} shown={auto.fill} onPick={(fill) => set({ fill }, `fill:${ids}`)} />
        <Hex label="Header" value={look.accent} shown={auto.accent} onPick={(accent) => set({ accent }, `accent:${ids}`)} />
        <Hex label="Border" value={look.border} shown={auto.border} onPick={(border) => set({ border }, `border:${ids}`)} />
        <Hex label="Text" value={look.text} shown={auto.text} onPick={(text) => set({ text }, `text:${ids}`)} />
      </details>
      <Seg label="Border" value={look.line ?? 'solid'} options={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} onPick={(line) => set({ line })} />
      {radius && <Seg label="Corners" value={look.radius ?? 'soft'} options={[['square', 'Square'], ['soft', 'Soft'], ['round', 'Round']]} onPick={(r) => set({ radius: r })} />}
      {Object.keys(look).length > 0 && <Btn text="Back to the standard look" onClick={() => set(null)} />}
    </>
  );
}

/* ------------------------------------------------------------------ people */

function Face({ name }: { name: string }) {
  return <span className="fs-face" style={{ background: personColor(name) }} aria-hidden>{initials(name)}</span>;
}

/** Pick from the team first, then people already on this flowchart, or type a new name. */
export function People({ ids }: { ids: ID[] }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const { team, teamLabel } = studio.host;
  const nodes = ids.map((id) => flow.nodes[id]).filter(Boolean);
  const on = [...new Set(nodes.flatMap((n) => n.assignees))].map((id) => flow.people[id]).filter(Boolean);
  const all = useMemo(() => {
    const known = new Set(team.map((t) => t.id));
    return [...team.map((p) => ({ ...p, from: teamLabel })), ...values(flow.people).filter((p) => !known.has(p.id)).map((p) => ({ ...p, from: 'This flowchart' }))];
  }, [team, teamLabel, flow.people]);
  const text = q.trim().toLowerCase();
  const onAll = (id: ID) => nodes.every((n) => n.assignees.includes(id));
  const found = all.filter((p) => !onAll(p.id) && (!text || `${p.name} ${p.role}`.toLowerCase().includes(text))).slice(0, 40);
  const isNew = !!text && !all.some((p) => samePerson(p.name, q));
  const options: (TeamMember & { from: string })[] = [...found, ...(isNew ? [{ id: '', name: q.trim(), role: '', from: 'Add a new name' }] : [])];
  const put = (p: TeamMember | undefined) => {
    if (!p) return;
    studio.update('Assign', (f) => assign(f, ids, { ...p, id: p.id || uid('u') }, true));
    setQ('');
    setAt(0);
  };
  return (
    <div className="fs-people">
      {on.length > 0 && (
        <ul>
          {on.map((p) => (
            <li key={p.id}>
              <Face name={p.name} />
              <span>{p.name}{p.role && <small>{p.role}</small>}{!onAll(p.id) && <small>on some of these</small>}</span>
              <Btn icon={X} label={`Take ${p.name} off`} onClick={() => studio.update('Unassign', (f) => assign(f, ids, p, false))} />
            </li>
          ))}
        </ul>
      )}
      <div className="fs-combo" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
        <input
          className="fs-input" role="combobox" aria-expanded={open} aria-label="Assign a person" placeholder={on.length ? 'Add another person' : 'Assign a person'} value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setAt((i) => (options.length ? (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (open) put(options[at]);
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
        {open && options.length > 0 && (
          <ul role="listbox" className="fs-options">
            {options.map((p, i) => (
              <li key={p.id || 'new'} role="option" aria-selected={i === at}>
                <button type="button" tabIndex={-1} data-at={i === at || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => put(p)}>
                  {p.id ? <Face name={p.name} /> : <Plus size={16} aria-hidden />}
                  <span>{p.name}<small>{[p.role, p.from].filter(Boolean).join(' · ')}</small></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ one step */

function NodePanel({ n }: { n: FlowNode }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const set = <K extends keyof FlowNode>(k: K, v: FlowNode[K], merge = true) => studio.update('Edit step', (f) => patchNodes(f, [n.id], { [k]: v } as Partial<FlowNode>), merge ? { merge: `${n.id}:${k}` } : {});
  const ports = portsOf(flow, n.id);
  const trace = useFlowState((s) => s.trace);
  const tracing = trace?.kind === 'node' && trace.id === n.id;
  return (
    <>
      <Head title={NODE_META[n.type].label}>
        <Btn icon={Route} label="Trace what leads here and what follows" on={tracing} onClick={() => studio.set({ trace: tracing ? null : { kind: 'node', id: n.id } })} />
        <Btn icon={Copy} label="Duplicate" keyHint="Mod+D" onClick={() => duplicate(studio)} />
        <Btn icon={Trash2} label="Delete" kind="danger" onClick={() => studio.update('Delete', (f) => remove(f, [n.id]), { select: [] })} />
      </Head>
      <div className="fs-body">
        <Field label="Name">{(id) => <Text id={id} lines={1} value={n.title} onText={(v) => set('title', v.replace(/\n/g, ' '))} />}</Field>
        <Field label="Summary">{(id) => <Text id={id} lines={2} value={n.subtitle} onText={(v) => set('subtitle', v)} placeholder="Shown on the step" />}</Field>
        <div className="fs-two">
          <Field label="Type">{(id) => <Pick id={id} value={n.type} options={NODE_TYPES.map((t) => [t, NODE_META[t].label] as const)} onPick={(v) => set('type', v, false)} />}</Field>
          <Field label="Status">{(id) => <Pick<Status | ''> id={id} value={n.status ?? ''} options={[['', 'None'], ...STATUSES.map((s) => [s, STATUS_META[s].label] as const)]} onPick={(v) => set('status', v || null, false)} />}</Field>
        </div>
        <Section title="People" count={n.assignees.length}>
          <People ids={[n.id]} />
          <Field label="Team">{(id) => <Text id={id} value={n.team} onText={(v) => set('team', v)} placeholder="Such as Pricing" />}</Field>
        </Section>
        <Section title="Formula and variables">
          <Field label="Formula">{(id) => <Text id={id} mono lines={1} value={n.formula} onText={(v) => set('formula', v)} placeholder="ultimate = incurred * ldf" />}</Field>
          <Binding n={n} />
        </Section>
        <Section title="List" open={n.items.length > 0} count={n.items.length}><Items n={n} /></Section>
        <Section title="Colours and border"><Colours ids={[n.id]} look={n.look} fallback={NODE_META[n.type].palette} radius={n.type !== 'decision'} /></Section>
        <Section title="Ports" open={ports.some((p) => p.name)} count={ports.length}>
          {(['in', 'out'] as const).map((dir) => (
            <div key={dir} className="fs-ports">
              <h3>{dir === 'in' ? 'Inputs' : 'Outputs'}</h3>
              {ports.filter((p) => p.dir === dir).map((p) => (
                <div key={p.id} className="fs-port-row">
                  <Text label="Port name" value={p.name} placeholder="No name" onText={(name) => studio.update('Rename port', (f) => ({ ...f, ports: { ...f.ports, [p.id]: { ...p, name } } }), { merge: p.id })} />
                  <Pick label="Side" value={p.side} options={SIDES.map((s) => [s, s[0].toUpperCase() + s.slice(1)] as const)} onPick={(side) => studio.update('Move port', (f) => ({ ...f, ports: { ...f.ports, [p.id]: { ...p, side } } }))} />
                  <Btn icon={X} label="Remove port and its arrows" onClick={() => studio.update('Remove port', (f) => remove(f, [p.id]))} />
                </div>
              ))}
              <Btn icon={Plus} text={dir === 'in' ? 'Add input' : 'Add output'} onClick={() => studio.update('Add port', (f) => addPort(f, n.id, dir).flow)} />
            </div>
          ))}
        </Section>
        <Section title="Notes" open={!!n.notes}><Text label="Notes" lines={3} value={n.notes} onText={(v) => set('notes', v)} placeholder="Not shown on the canvas. A variable's key here counts as used." /></Section>
        <Section title="Instructions for an AI agent" open={!!n.aiInstructions}><Text label="Instructions for an AI agent" lines={3} value={n.aiInstructions} onText={(v) => set('aiInstructions', v)} placeholder="How this step should be built. Goes into the AI agent export." /></Section>
        <Section title="Comments" open={n.comments.length > 0} count={n.comments.filter((c) => !c.resolved).length}><Comments n={n} /></Section>
      </div>
    </>
  );
}

function Items({ n }: { n: FlowNode }) {
  const studio = useStudio();
  const [text, setText] = useState('');
  const put = (items: FlowNode['items'], merge?: string) => studio.update('Edit list', (f) => patchNodes(f, [n.id], { items }), { merge });
  const add = (t: string) => {
    // Pasting several lines adds several.
    const list = t.split('\n').map((x) => x.trim()).filter(Boolean);
    if (list.length) put([...n.items, ...list.map((x) => ({ id: uid('i'), text: x }))]);
    setText('');
  };
  return (
    <div className="fs-items">
      {n.items.map((i, at) => (
        <div key={i.id}>
          <Text label="Item" value={i.text} onText={(v) => put(n.items.map((x) => (x.id === i.id ? { ...x, text: v } : x)), i.id)} />
          <Btn icon={ArrowDownUp} label="Move up" disabled={!at} onClick={() => put(n.items.map((x, k) => (k === at - 1 ? i : k === at ? n.items[at - 1] : x)))} />
          <Btn icon={X} label="Remove" onClick={() => put(n.items.filter((x) => x.id !== i.id))} />
        </div>
      ))}
      <input
        className="fs-input" aria-label="Add to the list" placeholder="Add a line, then Enter" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => add(text)}
        onKeyDown={(e) => e.key === 'Enter' && add(text)}
        onPaste={(e) => {
          const t = e.clipboardData.getData('text');
          if (!t.includes('\n')) return;
          e.preventDefault();
          add(text + t);
        }}
      />
    </div>
  );
}

function Binding({ n }: { n: FlowNode }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const u = usage(flow);
  const reads = [...(u.reads.get(n.id) ?? [])];
  const makes = [...(u.makes.get(n.id) ?? [])];
  const vars = values(flow.variables).sort((a, b) => a.key.localeCompare(b.key));
  const row = (title: string, ids: ID[], off: (id: ID) => (() => void) | null, add: (id: ID) => void, others: typeof vars) => (
    <div className="fs-bind">
      <h3>{title}</h3>
      <div className="fs-chips">
        {ids.map((id) => {
          const drop = off(id);
          return (
            <span key={id} className="fs-chip">
              <button type="button" title="Trace this variable" onClick={() => studio.set({ trace: { kind: 'variable', id }, panel: 'variables' })}>{flow.variables[id].key}</button>
              {drop ? <button type="button" aria-label={`Remove ${flow.variables[id].key}`} onClick={drop}><X size={11} aria-hidden /></button> : <small title="Found in the formula or notes">auto</small>}
            </span>
          );
        })}
        <select className="fs-add-var" aria-label={`Add to ${title.toLowerCase()}`} value="" onChange={(e) => add(e.target.value)}>
          <option value="" disabled>Add…</option>
          {others.map((v) => <option key={v.id} value={v.id}>{v.key}</option>)}
          <option value="new">New variable</option>
        </select>
      </div>
    </div>
  );
  return (
    <>
      {row('Uses', reads, (id) => (n.consumes.includes(id) ? () => studio.update('Unbind variable', (f) => patchNodes(f, [n.id], { consumes: n.consumes.filter((x) => x !== id) })) : null),
        (id) => studio.update('Use variable', (f) => {
          const r = id === 'new' ? addVariable(f) : { flow: f, id };
          return patchNodes(r.flow, [n.id], { consumes: [...n.consumes, r.id] });
        }), vars.filter((v) => !reads.includes(v.id) && !makes.includes(v.id)))}
      {row('Makes', makes, (id) => () => studio.update('Unbind variable', (f) => patchVariable(f, id, { sourceId: null })),
        (id) => studio.update('Make variable', (f) => (id === 'new' ? addVariable(f, { sourceId: n.id }).flow : patchVariable(f, id, { sourceId: n.id }))), vars.filter((v) => !makes.includes(v.id)))}
    </>
  );
}

export function Comments({ n }: { n: FlowNode }) {
  const studio = useStudio();
  const [text, setText] = useState('');
  const [name, setName] = useState(studio.host.me);
  const me = studio.host.setMe ? name.trim() : studio.host.me;
  const send = () => {
    if (!text.trim()) return;
    studio.update('Comment', (f) => addComment(f, n.id, me, text.trim()));
    setText('');
  };
  const put = (comments: FlowNode['comments']) => studio.update('Comment', (f) => patchNodes(f, [n.id], { comments }));
  return (
    <div className="fs-comments">
      {n.comments.map((c) => (
        <article key={c.id} data-done={c.resolved || undefined}>
          <header>
            <strong>{c.author || 'Someone'}</strong>
            <time dateTime={c.at}>{new Date(c.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
            <Btn icon={Check} label={c.resolved ? 'Open again' : 'Mark as settled'} on={c.resolved} onClick={() => put(n.comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))} />
            <Btn icon={X} label="Delete comment" onClick={() => put(n.comments.filter((x) => x.id !== c.id))} />
          </header>
          <p>{c.text}</p>
        </article>
      ))}
      <textarea className="fs-input" rows={2} aria-label="New comment" placeholder="Write a comment" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
      {studio.host.setMe && <input className="fs-input" aria-label="Your name" placeholder="Your name" autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); studio.host.setMe!(e.target.value); }} />}
      <Btn kind="line" text="Comment" disabled={!text.trim()} onClick={send} />
    </div>
  );
}

/* ------------------------------------------------------------------ groups, arrows, several */

function GroupPanel({ g }: { g: FlowGroup }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const set = (patch: Partial<FlowGroup>, merge?: string) => studio.update('Edit group', (f) => patchGroup(f, g.id, patch), { merge });
  const inside = nodesInside(flow, g.id);
  return (
    <>
      <Head title={GROUP_META[g.kind]}>
        <Btn icon={Ungroup} label="Ungroup" keyHint="Mod+Shift+G" onClick={() => ungroupSelected(studio)} />
        <Btn icon={Copy} label="Duplicate" keyHint="Mod+D" onClick={() => duplicate(studio)} />
        <Btn icon={Trash2} label="Delete the group and what is in it" kind="danger" onClick={() => studio.update('Delete', (f) => remove(f, [g.id]), { select: [] })} />
      </Head>
      <div className="fs-body">
        <Field label="Name">{(id) => <Text id={id} value={g.title} onText={(title) => set({ title }, `${g.id}:title`)} />}</Field>
        <Field label="Description">{(id) => <Text id={id} lines={2} value={g.description} onText={(description) => set({ description }, `${g.id}:desc`)} />}</Field>
        <Seg label="Kind" value={g.kind} options={GROUP_KINDS.map((k) => [k, GROUP_META[k]] as const)} onPick={(kind) => set({ kind })} />
        <div className="fs-row">
          <Btn kind="line" text={g.collapsed ? 'Open' : 'Fold into a card'} onClick={() => set({ collapsed: !g.collapsed })} />
          {!g.collapsed && <Btn kind="line" icon={Maximize} text="Fit to steps" onClick={() => studio.update('Fit group', (f) => fitGroup(f, g.id))} />}
        </div>
        <Section title="Colours and border"><Colours ids={[g.id]} look={g.look} fallback="neutral" /></Section>
        {inside.length > 0 && <Section title={`People on ${inside.length === 1 ? 'the step' : `all ${inside.length} steps`} in it`} open={false}><People ids={inside} /></Section>}
      </div>
    </>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function EdgePanel({ edges }: { edges: FlowEdge[] }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const ids = edges.map((e) => e.id);
  const e = edges[0];
  const set = (patch: Partial<FlowEdge>, merge?: string) => studio.update('Edit arrow', (f) => patchEdges(f, ids, patch), { merge });
  const end = (nodeId: ID, port: ID) => `${flow.nodes[nodeId]?.title || 'Untitled'}${flow.ports[port]?.name ? ` (${flow.ports[port].name})` : ''}`;
  return (
    <>
      <Head title={edges.length === 1 ? 'Arrow' : `${edges.length} arrows`}>
        <Btn icon={ArrowDownUp} label="Turn around" onClick={() => studio.update('Turn arrow', (f) => ids.reduce((x, id) => reverse(x, id), f))} />
        <Btn icon={Trash2} label="Delete" kind="danger" onClick={() => studio.update('Delete', (f) => remove(f, ids), { select: [] })} />
      </Head>
      <div className="fs-body">
        {edges.length === 1 && <p className="fs-note">{end(e.from, e.fromPort)} → {end(e.to, e.toPort)}{e.auto && '. Made by Auto-wire.'}</p>}
        {edges.length === 1 && <Field label="Label">{(id) => <Text id={id} value={e.label} onText={(label) => set({ label }, `${e.id}:label`)} />}</Field>}
        <Field label="Kind">{(id) => <Pick id={id} value={e.category} options={CATEGORIES.map((c) => [c, CATEGORY_META[c].label] as const)} onPick={(c) => studio.update('Edit arrow', (f) => setCategory(f, ids, c))} />}</Field>
        <Seg label="Route" value={e.routing} options={ROUTINGS.map((r) => [r, r === 'bezier' ? 'Curved' : r === 'orthogonal' ? 'Elbow' : 'Straight'] as const)} onPick={(routing) => set({ routing })} />
        <Seg label="Line" value={e.line} options={LINE_STYLES.map((l) => [l, cap(l)] as const)} onPick={(line) => set({ line })} />
        <Seg label="Heads" value={e.arrow} options={ARROWS.map((a) => [a, a === 'one-way' ? 'One way' : a === 'bidirectional' ? 'Both ways' : 'None'] as const)} onPick={(arrow) => set({ arrow })} />
        <Field label={`Thickness: ${e.width}`}>{(id) => <input id={id} type="range" min={1} max={6} step={0.5} value={e.width} onChange={(x) => set({ width: Number(x.target.value) }, `${ids}:width`)} />}</Field>
        <Hex label="Colour" value={e.color} shown={CATEGORY_META[e.category].color} onPick={(color) => set({ color }, `${ids}:color`)} />
        <label className="fs-toggle"><input type="checkbox" checked={e.animated} onChange={(x) => set({ animated: x.target.checked })} /><span>Show movement along the arrow</span></label>
      </div>
    </>
  );
}

function reverse(f: import('./types').Flow, id: ID) {
  const e = f.edges[id];
  let g = f;
  const port = (nodeId: ID, dir: 'in' | 'out') => {
    const own = portsOf(g, nodeId).find((p) => p.dir === dir);
    if (own) return own.id;
    const r = addPort(g, nodeId, dir);
    g = r.flow;
    return r.id;
  };
  const fromPort = port(e.to, 'out');
  const toPort = port(e.from, 'in');
  return patchEdges(g, [id], { from: e.to, to: e.from, fromPort, toPort, via: undefined, auto: undefined });
}

export const ALIGNS: [Align, string, typeof AlignStartVertical][] = [
  ['left', 'Align left', AlignStartVertical], ['center', 'Align centres', AlignCenterVertical], ['right', 'Align right', AlignEndVertical],
  ['top', 'Align top', AlignStartHorizontal], ['middle', 'Align middles', AlignCenterHorizontal], ['bottom', 'Align bottom', AlignEndHorizontal],
];

function ManyPanel({ ids }: { ids: ID[] }) {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const nodes = ids.filter((id) => flow.nodes[id]);
  const top = topmost(flow, ids);
  const first = flow.nodes[ids[0]] ?? flow.groups[ids[0]];
  const statuses = new Set(nodes.map((id) => flow.nodes[id].status));
  return (
    <>
      <Head title={`${ids.length} selected`}>
        <Btn icon={Group} label="Group" keyHint="Mod+G" onClick={() => groupSelected(studio)} />
        <Btn icon={Copy} label="Duplicate" keyHint="Mod+D" onClick={() => duplicate(studio)} />
        <Btn icon={Trash2} label="Delete" kind="danger" onClick={() => studio.update('Delete', (f) => remove(f, studio.get().selection), { select: [] })} />
      </Head>
      <div className="fs-body">
        <div className="fs-aligns" role="group" aria-label="Align and space">
          {ALIGNS.map(([k, label, icon]) => <Btn key={k} icon={icon} label={label} disabled={top.length < 2} onClick={() => studio.update('Align', (f) => align(f, ids, k))} />)}
          <Btn icon={AlignHorizontalSpaceBetween} label="Space out across" disabled={top.length < 3} onClick={() => studio.update('Space out', (f) => distribute(f, ids, 'h'))} />
          <Btn icon={AlignVerticalSpaceBetween} label="Space out down" disabled={top.length < 3} onClick={() => studio.update('Space out', (f) => distribute(f, ids, 'v'))} />
        </div>
        <Section title="Colours and border"><Colours ids={ids} look={first?.look ?? {}} fallback={flow.nodes[ids[0]] ? NODE_META[flow.nodes[ids[0]].type].palette : 'neutral'} /></Section>
        {nodes.length > 0 && (
          <>
            <Section title={`People on ${nodes.length === 1 ? 'the step' : `these ${nodes.length} steps`}`}><People ids={nodes} /></Section>
            <Field label="Status">{(id) => <Pick<Status | '' | 'mixed'> id={id} value={statuses.size === 1 ? [...statuses][0] ?? '' : 'mixed'} options={[...(statuses.size > 1 ? [['mixed', 'Mixed'] as const] : []), ['', 'None'], ...STATUSES.map((s) => [s, STATUS_META[s].label] as const)]} onPick={(v) => v !== 'mixed' && studio.update('Status', (f) => patchNodes(f, nodes, { status: v || null }))} />}</Field>
          </>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ shared by buttons and keys */

type S = ReturnType<typeof useStudio>;
export function duplicate(studio: S): void {
  const s = studio.get();
  const c = copy(s.flow, s.selection);
  if (!c) return;
  const r = paste(s.flow, c, { x: 32, y: 32 });
  studio.update('Duplicate', () => r.flow, { select: r.ids });
}
export function groupSelected(studio: S): void {
  const s = studio.get();
  const r = group(s.flow, s.selection);
  if (r) studio.update('Group', () => r.flow, { select: [r.id] });
}
export function ungroupSelected(studio: S): void {
  const s = studio.get();
  let flow = s.flow;
  const ids: ID[] = [];
  for (const id of s.selection) {
    if (!flow.groups[id]) continue;
    const r = ungroup(flow, id);
    flow = r.flow;
    ids.push(...r.ids);
  }
  if (flow !== s.flow) studio.update('Ungroup', () => flow, { select: ids });
}

