/** The find bar on the canvas (Ctrl/⌘ F): type, step through what matches, or narrow it down. */
import { useEffect, useMemo, useRef } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react';
import { filtered, findIn, isFinding, type Find, type Match } from './find';
import { NODE_META, STATUS_META } from './looks';
import { useFlowState, useStudio, type Studio } from './store';
import { NODE_TYPES, STATUSES, values, type NodeType, type Status } from './types';
import { Btn, Field, Menu, Pick, Toggle } from './ui';

export function openFind(studio: Studio): void {
  studio.set({ finding: true, trace: null, person: null });
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.fs-find input')?.select());
}
export function closeFind(studio: Studio): void {
  studio.set({ finding: false });
  requestAnimationFrame(() => document.querySelector<HTMLElement>('.fs-canvas')?.focus({ preventScroll: true }));
}

function goTo(studio: Studio, m: Match): void {
  const s = studio.get();
  studio.select([m.within?.id ?? m.id]);
  const e = s.flow.edges[m.id];
  studio.fit(m.within ? [m.within.id] : e ? [e.from, e.to] : [m.id]);
}

export function FindBar() {
  const studio = useStudio();
  const flow = useFlowState((s) => s.flow);
  const find = useFlowState((s) => s.find);
  const selection = useFlowState((s) => s.selection);
  const last = useRef(-1);
  const found = useMemo(() => findIn(flow, find), [flow, find]);
  const here = found.findIndex((m) => selection.size === 1 && selection.has(m.within?.id ?? m.id));
  // Several matches can sit in one folded group: stay on the one we stepped to.
  const at = found[last.current] && here >= 0 && selection.has(found[last.current].within?.id ?? found[last.current].id) ? last.current : here;
  const people = values(flow.people).filter((p) => values(flow.nodes).some((n) => n.assignees.includes(p.id)));

  const show = (i: number) => {
    last.current = i;
    goTo(studio, found[i]);
  };
  const step = (by: number) => {
    if (found.length) show(at < 0 ? (by > 0 ? 0 : found.length - 1) : (at + by + found.length) % found.length);
  };
  const change = (patch: Partial<Find>) => {
    const next = { ...find, ...patch };
    studio.set({ find: next });
    last.current = -1;
    const first = findIn(flow, next)[0];
    if (first) {
      last.current = 0;
      goTo(studio, first);
    } else studio.select([]);
  };
  useEffect(() => {
    last.current = -1;
  }, [flow]);

  const now = found[at];
  return (
    <div className="fs-find" role="search" aria-label="Find in this flowchart">
      <div>
        <input
          autoFocus className="fs-input" type="text" aria-label="Find in this flowchart" placeholder="Find in this flowchart" value={find.text} onChange={(e) => change({ text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              step(e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              closeFind(studio);
            }
          }}
        />
        <span className="fs-find-count" role="status">{!isFinding(find) ? '' : !found.length ? 'Nothing found' : at < 0 ? `${found.length} found` : `${at + 1} of ${found.length}`}</span>
        <Btn icon={ChevronUp} label="Previous" keyHint="Shift+Enter" disabled={!found.length} onClick={() => step(-1)} />
        <Btn icon={ChevronDown} label="Next" keyHint="Enter" disabled={!found.length} onClick={() => step(1)} />
        <Menu align="right" trigger={(p) => <Btn icon={SlidersHorizontal} label="Search options" on={find.names || filtered(find)} {...p} />}>
          {() => (
            <div className="fs-find-options">
              <Toggle on={find.names} onToggle={(names) => change({ names })}>Names only</Toggle>
              <Field label="Type">{(id) => <Pick<NodeType | ''> id={id} value={find.type} options={[['', 'Any'], ...NODE_TYPES.map((t) => [t, NODE_META[t].label] as const)]} onPick={(type) => change({ type })} />}</Field>
              <Field label="Status">{(id) => <Pick<Status | ''> id={id} value={find.status} options={[['', 'Any'], ...STATUSES.map((s) => [s, STATUS_META[s].label] as const)]} onPick={(status) => change({ status })} />}</Field>
              {people.length > 0 && <Field label="Person">{(id) => <Pick id={id} value={find.person} options={[['', 'Anyone'], ...people.map((p) => [p.id, p.name] as const)]} onPick={(person) => change({ person })} />}</Field>}
              {(find.names || filtered(find)) && <Btn text="Clear these options" onClick={() => change({ names: false, type: '', status: '', person: '' })} />}
            </div>
          )}
        </Menu>
        <Btn icon={X} label="Close find" keyHint="Esc" onClick={() => closeFind(studio)} />
      </div>
      {now && (now.part !== 'Name' || now.within) && <p>{now.name}<small>{[now.part !== 'Name' && `in ${now.part}`, now.within && `inside the folded group ${now.within.title || 'Untitled'}`].filter(Boolean).join(', ')}</small></p>}
    </div>
  );
}
