import type { Edge, Node } from '@xyflow/react';

export type ActuarialDomain = 'pricing' | 'reserving' | 'capital' | 'data' | 'structure';

export type ActuarialNodeKind =
  // Data & ETL
  | 'source-dataset'
  | 'lookup-join'
  | 'filter-segment'
  | 'reconciliation-gate'
  | 'aggregation'
  | 'output-table'
  // Pricing & Rating
  | 'base-rate'
  | 'factor-table'
  | 'formula-step'
  | 'cap-floor'
  | 'min-max-premium'
  | 'decision-rule'
  | 'load-tax'
  // Reserving
  | 'txn-rollup'
  | 'loss-triangle'
  | 'ldf-selection'
  | 'reserving-method'
  | 'large-loss-cat'
  | 'ibnr-blend'
  | 'ifrs17-discount'
  // Capital & Reinsurance
  | 'freq-sev-dist'
  | 'cat-model'
  | 'copula-dep'
  | 'reinsurance-treaty'
  | 'risk-aggregation'
  | 'capital-metric'
  // Hierarchy & Governance
  | 'custom-blank'
  | 'swimlane'
  | 'subflow'
  | 'control-gate'
  | 'assumption-note';

export type CustomShape =
  | 'rect'
  | 'pill'
  | 'diamond'
  | 'double-border'
  | 'cylinder'
  | 'hexagon'
  | 'document'
  | 'callout';

export interface CustomField {
  id: string;
  key: string;
  value: string;
}

export interface FactorRow {
  id: string;
  key: string;
  factor: string;
  note?: string;
}

export interface ActuarialNodeData extends Record<string, unknown> {
  kind: ActuarialNodeKind;
  domain: ActuarialDomain;
  stepId: string;
  label: string;
  subtitle?: string;
  description?: string;

  // Pricing & Rating fields
  variableName?: string;
  formula?: string;
  operator?: '×' | '+' | '-' | '/' | 'fn';
  roundingRule?: string;
  capValue?: string;
  floorValue?: string;
  effectiveDate?: string;
  factorRows?: FactorRow[];

  // Reserving fields
  triangleBasis?: 'Paid' | 'Incurred' | 'Case' | 'Count' | 'Earned Premium';
  originPeriod?: 'AY' | 'UY' | 'PY' | 'RY';
  methodName?: 'Chain-Ladder' | 'Bornhuetter-Ferguson' | 'Cape Cod' | 'Benktander' | 'Freq-Sev';
  aprioriLR?: string;
  cohortTag?: string;

  // Capital & Reinsurance fields
  treatyType?: 'Quota Share' | 'Surplus' | 'Per-Risk XoL' | 'Cat XoL' | 'Agg Stop-Loss' | 'Facultative';
  attachment?: string;
  limit?: string;
  cessionPct?: string;
  reinstatements?: string;
  distribution?: string;
  returnPeriod?: string;
  simulations?: string;

  // Data & ETL fields
  grain?: string;
  keyFields?: string;
  controlTotal?: string;

  // Governance / ASOP 56
  owner?: string;
  reviewer?: string;
  asopNotes?: string;

  // Custom Blank Node fields
  customTag?: string;
  customShape?: CustomShape;
  borderStyle?: 'solid' | 'dashed';
  customFields?: CustomField[];

  // Container fields (swimlane / subflow)
  orientation?: 'horizontal' | 'vertical';
  collapsed?: boolean;
  expandedSize?: { width: number; height: number };
  summaryMetric?: string;
  accentColor?: string;

  // Runtime projection metadata (not persisted as authoritative)
  _hiddenCount?: number;
}

export interface ActuarialEdgeData extends Record<string, unknown> {
  label?: string;
  edgeStyle?: 'smoothstep' | 'straight' | 'bezier';
  dashed?: boolean;
  emphasis?: 'default' | 'primary' | 'ceded' | 'warning';
  _rerouted?: boolean;
}

export type ActuarialNode = Node<ActuarialNodeData>;
export type ActuarialEdge = Edge<ActuarialEdgeData>;

export interface DiagramMeta {
  id: string;
  name: string;
  domain: ActuarialDomain;
  version: string;
  author: string;
  description: string;
  updatedAt: string;
  isTemplate?: boolean;
}

export interface FlowDiagram extends DiagramMeta {
  schemaVersion: 1;
  nodes: ActuarialNode[];
  edges: ActuarialEdge[];
}
