/** Find in a flowchart: every step, group and arrow whose words match, in the order the flow runs. */
import { inFlowOrder } from './export/text';
import { hiddenBy, nodesInside, portsOf } from './graph';
import { STATUS_META } from './looks';
import type { FlowContent, FlowGroup, FlowNode, ID, NodeType, Status } from './types';
import { values } from './types';
import { varsMadeBy, varsReadBy } from './variables';

export interface Find {
  text: string;
  /** Names only, or everything written on and behind a step. */
  names: boolean;
  type: NodeType | '';
  status: Status | '';
  person: ID | '';
}
export const NO_FIND: Find = { text: '', names: false, type: '', status: '', person: '' };
export const filtered = (f: Find): boolean => !!(f.type || f.status || f.person);
export const isFinding = (f: Find): boolean => !!f.text.trim() || filtered(f);

export interface Match {
  id: ID;
  name: string;
  /** The part it was found in. */
  part: string;
  /** Folded away in this group. */
  within: FlowGroup | null;
}

/** é is found by e, and capitals do not matter. */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function partsOf(flow: FlowContent, n: FlowNode): [part: string, text: string][] {
  return [
    ['Summary', n.subtitle],
    ['Formula', n.formula],
    ['List', n.items.map((i) => i.text).join('\n')],
    ['Variables', [...varsReadBy(flow, n), ...varsMadeBy(flow, n)].map((v) => `${v.key}\n${v.label}`).join('\n')],
    ['People', n.assignees.map((id) => flow.people[id]?.name ?? '').join('\n')],
    ['Team', n.team],
    ['Status', n.status ? STATUS_META[n.status].label : ''],
    ['Ports', portsOf(flow, n.id).map((p) => p.name).join('\n')],
    ['Notes', n.notes],
    ['Instructions for an AI agent', n.aiInstructions],
    ['Comments', n.comments.map((c) => `${c.author}\n${c.text}`).join('\n')],
  ];
}

export function findIn(flow: FlowContent, find: Find): Match[] {
  if (!isFinding(find)) return [];
  const q = plain(find.text.trim());
  const has = (s: string) => plain(s).includes(q);
  const out: Match[] = [];
  for (const n of inFlowOrder(flow)) {
    if ((find.type && n.type !== find.type) || (find.status && n.status !== find.status) || (find.person && !n.assignees.includes(find.person))) continue;
    const part = has(n.title) ? 'Name' : find.names ? undefined : partsOf(flow, n).find(([, text]) => text && has(text))?.[0];
    if (part) out.push({ id: n.id, name: n.title || 'Untitled', part, within: hiddenBy(flow, n.groupId) });
  }
  // Only steps have a kind, a status and people.
  if (filtered(find)) return out;
  for (const g of values(flow.groups)) {
    const part = has(g.title) ? 'Name' : !find.names && g.description && has(g.description) ? 'Description' : null;
    if (part) out.push({ id: g.id, name: `${g.title || 'Untitled'} (group of ${nodesInside(flow, g.id).length})`, part, within: hiddenBy(flow, g.parentId) });
  }
  if (!find.names) {
    for (const e of values(flow.edges)) {
      if (e.label && has(e.label)) out.push({ id: e.id, name: e.label.replace(/\s+/g, ' '), part: 'Arrow label', within: hiddenBy(flow, flow.nodes[e.from]?.groupId ?? null) });
    }
  }
  return out;
}
