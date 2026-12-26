/**
 * The flowchart file. One normalised JSON graph, shared by the standalone Flow Studio app and by
 * Sundial's Flowcharts page: whatever one saves, the other opens.
 *
 * Positions are absolute canvas pixels, also for steps inside groups. Moving a group moves what is in it.
 */
export type ID = string;
export type ById<T> = Record<ID, T>;

export const NODE_TYPES = ['process', 'screen', 'calculation', 'decision', 'data', 'output', 'note', 'subflow'] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const STATUSES = ['draft', 'in_progress', 'review', 'approved', 'blocked', 'deprecated'] as const;
export type Status = (typeof STATUSES)[number];

export const PALETTE_KEYS = ['neutral', 'blue', 'teal', 'maroon', 'emerald', 'amber', 'violet', 'red'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

export const RADII = ['square', 'soft', 'round'] as const;
export type Radius = (typeof RADII)[number];

/** A palette gives every colour; a custom hex replaces just that one. */
export interface Look {
  palette?: PaletteKey;
  fill?: string;
  accent?: string;
  border?: string;
  text?: string;
  line?: LineStyle;
  radius?: Radius;
}

export interface SubItem {
  id: ID;
  text: string;
}

export interface Comment {
  id: ID;
  author: string;
  text: string;
  at: string;
  resolved: boolean;
}

export interface FlowNode {
  id: ID;
  type: NodeType;
  title: string;
  subtitle: string;
  notes: string;
  formula: string;
  status: Status | null;
  team: string;
  /** Ids in `people`. */
  assignees: ID[];
  items: SubItem[];
  aiInstructions: string;
  x: number;
  y: number;
  w: number;
  /** The least height; a step always grows to fit its text. */
  h: number;
  groupId: ID | null;
  look: Look;
  /** Variables declared as inputs. Those named in the formula or notes are found on top of these. */
  consumes: ID[];
  comments: Comment[];
}

export const GROUP_KINDS = ['group', 'frame', 'swimlane'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

export interface FlowGroup {
  id: ID;
  kind: GroupKind;
  title: string;
  description: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parentId: ID | null;
  collapsed: boolean;
  look: Look;
}

export const SIDES = ['left', 'right', 'top', 'bottom'] as const;
export type Side = (typeof SIDES)[number];
export type Dir = 'in' | 'out';

export interface Port {
  id: ID;
  nodeId: ID;
  dir: Dir;
  side: Side;
  name: string;
}

export const CATEGORIES = ['data', 'calculation', 'control', 'navigation', 'api', 'reference'] as const;
export type Category = (typeof CATEGORIES)[number];
export const ROUTINGS = ['bezier', 'orthogonal', 'straight'] as const;
export type Routing = (typeof ROUTINGS)[number];
export const ARROWS = ['one-way', 'bidirectional', 'none'] as const;
export type Arrow = (typeof ARROWS)[number];

export interface Pt {
  x: number;
  y: number;
}

export interface FlowEdge {
  id: ID;
  from: ID;
  fromPort: ID;
  to: ID;
  toPort: ID;
  label: string;
  category: Category;
  routing: Routing;
  color?: string;
  width: number;
  line: LineStyle;
  arrow: Arrow;
  animated: boolean;
  /** Made by Auto-wire from shared variables, and kept in step by it. */
  auto?: boolean;
  /** Points a tidy-up routed the arrow through, so it passes between steps. Dropped once an end moves. */
  via?: Pt[];
}

export const VAR_TYPES = ['number', 'percent', 'currency', 'table', 'boolean', 'text', 'formula'] as const;
export type VarType = (typeof VAR_TYPES)[number];

export interface Variable {
  id: ID;
  key: string;
  label: string;
  category: string;
  type: VarType;
  value: string;
  unit: string;
  formula: string;
  /** The step that produces it. */
  sourceId: ID | null;
}

export interface Person {
  id: ID;
  name: string;
  role: string;
}

export interface FlowMeta {
  id: ID;
  name: string;
  description: string;
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface FlowContent {
  meta: FlowMeta;
  groups: ById<FlowGroup>;
  nodes: ById<FlowNode>;
  ports: ById<Port>;
  edges: ById<FlowEdge>;
  variables: ById<Variable>;
  people: ById<Person>;
}

export interface Snapshot {
  id: ID;
  name: string;
  at: string;
  content: FlowContent;
}

export const FLOW_APP = 'flow-studio';
export const FLOW_VERSION = 2;

export interface Flow extends FlowContent {
  app: typeof FLOW_APP;
  schemaVersion: typeof FLOW_VERSION;
  snapshots: Snapshot[];
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

let counter = 0;
/** Random enough to merge files from two computers; the prefix says what it names. */
export function uid(prefix: string): ID {
  const r = new Uint32Array(2);
  crypto.getRandomValues(r);
  return `${prefix}_${r[0].toString(36)}${r[1].toString(36).slice(0, 4)}${(counter++ % 1296).toString(36)}`;
}

export const values = <T>(o: ById<T>): T[] => Object.values(o);
