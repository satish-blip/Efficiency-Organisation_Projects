import type { ActuarialDomain, ActuarialNodeData, ActuarialNodeKind } from '@/types/flow';

export type VisualShape =
  | 'rect'
  | 'diamond'
  | 'pill'
  | 'cylinder'
  | 'parallelogram'
  | 'document'
  | 'double-border'
  | 'hexagon'
  | 'callout'
  | 'swimlane'
  | 'subflow';

export type OoxmlPreset =
  | 'flowChartProcess'
  | 'flowChartDecision'
  | 'flowChartTerminator'
  | 'flowChartInputOutput'
  | 'flowChartPredefinedProcess'
  | 'flowChartDocument'
  | 'flowChartPreparation'
  | 'flowChartAlternateProcess'
  | 'roundRect'
  | 'rect';

export const SHAPE_TO_OOXML_PRESET: Record<VisualShape, OoxmlPreset> = {
  rect: 'flowChartProcess',
  diamond: 'flowChartDecision',
  pill: 'flowChartTerminator',
  cylinder: 'flowChartInputOutput',
  parallelogram: 'flowChartInputOutput',
  document: 'flowChartDocument',
  'double-border': 'flowChartPredefinedProcess',
  hexagon: 'flowChartPreparation',
  callout: 'roundRect',
  swimlane: 'rect',
  subflow: 'roundRect',
};

/**
 * Converts a CSS `#rrggbb` accent color into clean 6-char uppercase Excel DrawingML RGB hex values
 * (border = accent, fill = 88% white + 12% accent pastel tint, title = dark slate).
 */
export function hexToExcelColors(hex: string): { border: string; fill: string; title: string; accent: string } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const clean = m ? m[1].toUpperCase() : '475569';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const tint = (c: number) => Math.round(255 * 0.88 + c * 0.12).toString(16).padStart(2, '0').toUpperCase();
  return {
    border: clean,
    accent: clean,
    fill: `${tint(r)}${tint(g)}${tint(b)}`,
    title: '0F172A',
  };
}

export interface DomainPalette {
  label: string;
  badgeBg: string;
  badgeText: string;
  accent: string;
  // Excel OOXML RGB hex (6 chars, no #)
  excelFill: string;
  excelBorder: string;
  excelTitle: string;
  excelAccent: string;
}

export const DOMAIN_PALETTES: Record<ActuarialDomain, DomainPalette> = {
  pricing: {
    label: 'Pricing & Rating',
    badgeBg: 'bg-blue-100 dark:bg-blue-950/70',
    badgeText: 'text-blue-700 dark:text-blue-300',
    accent: '#2563eb',
    excelFill: 'EFF6FF',
    excelBorder: '2563EB',
    excelTitle: '1E3A8A',
    excelAccent: '1D4ED8',
  },
  reserving: {
    label: 'Reserving',
    badgeBg: 'bg-emerald-100 dark:bg-emerald-950/70',
    badgeText: 'text-emerald-700 dark:text-emerald-300',
    accent: '#059669',
    excelFill: 'ECFDF5',
    excelBorder: '059669',
    excelTitle: '064E3B',
    excelAccent: '047857',
  },
  capital: {
    label: 'Capital & RI',
    badgeBg: 'bg-amber-100 dark:bg-amber-950/70',
    badgeText: 'text-amber-800 dark:text-amber-300',
    accent: '#d97706',
    excelFill: 'FFFBEB',
    excelBorder: 'D97706',
    excelTitle: '78350F',
    excelAccent: 'B45309',
  },
  data: {
    label: 'Data & ETL',
    badgeBg: 'bg-cyan-100 dark:bg-cyan-950/70',
    badgeText: 'text-cyan-800 dark:text-cyan-300',
    accent: '#0891b2',
    excelFill: 'ECFEFF',
    excelBorder: '0891B2',
    excelTitle: '164E63',
    excelAccent: '0E7490',
  },
  structure: {
    label: 'Structure & Gov',
    badgeBg: 'bg-slate-200 dark:bg-slate-800',
    badgeText: 'text-slate-700 dark:text-slate-300',
    accent: '#475569',
    excelFill: 'F8FAFC',
    excelBorder: '64748B',
    excelTitle: '0F172A',
    excelAccent: '475569',
  },
};

export interface NodeCatalogEntry {
  kind: ActuarialNodeKind;
  title: string;
  shortTag: string;
  domain: ActuarialDomain;
  description: string;
  shape: VisualShape;
  ooxmlPreset: OoxmlPreset;
  defaultSize: { width: number; height: number };
  stepPrefix: string;
  defaultData?: Partial<ActuarialNodeData>;
}

export const NODE_CATALOG: NodeCatalogEntry[] = [
  // Custom Blank Node (user defines every characteristic)
  {
    kind: 'custom-blank',
    title: 'Blank / Custom Node',
    shortTag: 'CUSTOM',
    domain: 'structure',
    description: 'Define your own shape, color, badge tag, formula & custom characteristics.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 236, height: 108 },
    stepPrefix: 'C',
    defaultData: {
      customTag: 'CUSTOM',
      customShape: 'rect',
      borderStyle: 'solid',
      accentColor: '#475569',
      customFields: [],
    },
  },

  // Data & ETL
  {
    kind: 'source-dataset',
    title: 'Source Dataset',
    shortTag: 'SOURCE',
    domain: 'data',
    description: 'Policy, claims, exposure, or external bureau extract.',
    shape: 'cylinder',
    ooxmlPreset: 'flowChartInputOutput',
    defaultSize: { width: 220, height: 92 },
    stepPrefix: 'D',
    defaultData: { grain: 'Policy / Risk', keyFields: 'policy_id, eff_date' },
  },
  {
    kind: 'lookup-join',
    title: 'Lookup / Join',
    shortTag: 'JOIN',
    domain: 'data',
    description: 'Enrich risk records via territory, credit, or geocoding lookup.',
    shape: 'parallelogram',
    ooxmlPreset: 'flowChartInputOutput',
    defaultSize: { width: 220, height: 88 },
    stepPrefix: 'D',
  },
  {
    kind: 'filter-segment',
    title: 'Filter / Segment',
    shortTag: 'FILTER',
    domain: 'data',
    description: 'Split or filter portfolio by LOB, state, peril, or eligibility.',
    shape: 'diamond',
    ooxmlPreset: 'flowChartDecision',
    defaultSize: { width: 220, height: 102 },
    stepPrefix: 'D',
  },
  {
    kind: 'reconciliation-gate',
    title: 'Reconciliation Gate',
    shortTag: 'RECON',
    domain: 'data',
    description: 'Data quality & GL control total tie-out checkpoint.',
    shape: 'hexagon',
    ooxmlPreset: 'flowChartPreparation',
    defaultSize: { width: 230, height: 96 },
    stepPrefix: 'DQ',
    defaultData: { controlTotal: 'Tie-out <= 0.01% vs GL' },
  },
  {
    kind: 'aggregation',
    title: 'Aggregation / Roll-up',
    shortTag: 'AGG',
    domain: 'data',
    description: 'Group exposures, premiums, or losses by actuarial dimensions.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 220, height: 88 },
    stepPrefix: 'D',
  },
  {
    kind: 'output-table',
    title: 'Output Dataset',
    shortTag: 'OUTPUT',
    domain: 'data',
    description: 'Final curated table, quote response, or regulatory extract.',
    shape: 'document',
    ooxmlPreset: 'flowChartDocument',
    defaultSize: { width: 220, height: 92 },
    stepPrefix: 'OUT',
  },

  // Pricing & Rating
  {
    kind: 'base-rate',
    title: 'Base Rate',
    shortTag: 'BASE',
    domain: 'pricing',
    description: 'Starting pure premium or base rate by coverage & state.',
    shape: 'pill',
    ooxmlPreset: 'flowChartTerminator',
    defaultSize: { width: 220, height: 88 },
    stepPrefix: 'R',
    defaultData: { variableName: 'base_rate', formula: 'BaseRate(State, Cov)' },
  },
  {
    kind: 'factor-table',
    title: 'Factor / Relativity Table',
    shortTag: 'TABLE',
    domain: 'pricing',
    description: '1D/2D rating factor lookup table with inline relativity rows.',
    shape: 'double-border',
    ooxmlPreset: 'flowChartPredefinedProcess',
    defaultSize: { width: 248, height: 132 },
    stepPrefix: 'RT',
    defaultData: {
      variableName: 'rel_factor',
      factorRows: [
        { id: 'f1', key: 'Tier A', factor: '0.92', note: 'Preferred' },
        { id: 'f2', key: 'Tier B', factor: '1.00', note: 'Base' },
        { id: 'f3', key: 'Tier C', factor: '1.18', note: 'Non-standard' },
      ],
    },
  },
  {
    kind: 'formula-step',
    title: 'Formula / Calc Step',
    shortTag: 'CALC',
    domain: 'pricing',
    description: 'Multiplicative or additive actuarial rating formula step.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 236, height: 96 },
    stepPrefix: 'R',
    defaultData: { operator: '×', formula: 'Base × Rel_1 × Rel_2', roundingRule: 'Nearest $0.01' },
  },
  {
    kind: 'cap-floor',
    title: 'Cap / Floor / Collar',
    shortTag: 'COLLAR',
    domain: 'pricing',
    description: 'Renewal rate change collar or factor cap/floor guardrail.',
    shape: 'rect',
    ooxmlPreset: 'flowChartAlternateProcess',
    defaultSize: { width: 232, height: 94 },
    stepPrefix: 'R',
    defaultData: { capValue: '+15%', floorValue: '-10%', formula: 'clamp(Prem, Prior*0.90, Prior*1.15)' },
  },
  {
    kind: 'min-max-premium',
    title: 'Min / Max Premium',
    shortTag: 'MIN/MAX',
    domain: 'pricing',
    description: 'Policy or coverage minimum/maximum premium floor.',
    shape: 'rect',
    ooxmlPreset: 'flowChartAlternateProcess',
    defaultSize: { width: 224, height: 90 },
    stepPrefix: 'R',
    defaultData: { floorValue: '$350', formula: 'MAX(Prem, $350)' },
  },
  {
    kind: 'decision-rule',
    title: 'Decision / UW Referral',
    shortTag: 'RULE',
    domain: 'pricing',
    description: 'Conditional rating branch or underwriting referral trigger.',
    shape: 'diamond',
    ooxmlPreset: 'flowChartDecision',
    defaultSize: { width: 236, height: 108 },
    stepPrefix: 'UW',
    defaultData: { formula: 'TIV > $25M OR Score >= 8' },
  },
  {
    kind: 'load-tax',
    title: 'Expense / Tax Load',
    shortTag: 'LOAD',
    domain: 'pricing',
    description: 'Commission, fixed/variable expense, profit, or state tax load.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 230, height: 92 },
    stepPrefix: 'R',
    defaultData: { operator: '/', formula: 'TechPrem / (1 - Exp - Comm - Profit)', roundingRule: 'Nearest $1' },
  },

  // Reserving
  {
    kind: 'txn-rollup',
    title: 'Transaction Roll-up',
    shortTag: 'TXN',
    domain: 'reserving',
    description: 'Aggregate claim payments & case reserves by origin/dev lag.',
    shape: 'parallelogram',
    ooxmlPreset: 'flowChartInputOutput',
    defaultSize: { width: 224, height: 90 },
    stepPrefix: 'RES',
    defaultData: { originPeriod: 'AY', triangleBasis: 'Incurred' },
  },
  {
    kind: 'loss-triangle',
    title: 'Loss Triangle',
    shortTag: 'TRIANGLE',
    domain: 'reserving',
    description: 'Paid, Incurred, Case, or Claim Count development triangle.',
    shape: 'double-border',
    ooxmlPreset: 'flowChartPredefinedProcess',
    defaultSize: { width: 232, height: 96 },
    stepPrefix: 'RES',
    defaultData: { triangleBasis: 'Incurred', originPeriod: 'AY' },
  },
  {
    kind: 'ldf-selection',
    title: 'LDF & Tail Selection',
    shortTag: 'LDF',
    domain: 'reserving',
    description: 'Age-to-age development factors & tail factor judgment.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 228, height: 92 },
    stepPrefix: 'RES',
    defaultData: { formula: 'Vol-Wtd 5yr LDF; Tail = 1.025' },
  },
  {
    kind: 'reserving-method',
    title: 'Reserving Method',
    shortTag: 'METHOD',
    domain: 'reserving',
    description: 'Chain-Ladder, Bornhuetter-Ferguson, or Cape Cod projection.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 232, height: 94 },
    stepPrefix: 'RES',
    defaultData: { methodName: 'Bornhuetter-Ferguson', aprioriLR: '62.5%' },
  },
  {
    kind: 'large-loss-cat',
    title: 'Large Loss / Cat Split',
    shortTag: 'SPLIT',
    domain: 'reserving',
    description: 'Separate attritional vs. large/catastrophe losses at threshold.',
    shape: 'diamond',
    ooxmlPreset: 'flowChartDecision',
    defaultSize: { width: 232, height: 104 },
    stepPrefix: 'RES',
    defaultData: { formula: 'Incurred > $1.0M or CatCode != NULL' },
  },
  {
    kind: 'ibnr-blend',
    title: 'IBNR / Ultimate Blend',
    shortTag: 'IBNR',
    domain: 'reserving',
    description: 'Credibility-weighted ultimate selection across methods.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 228, height: 92 },
    stepPrefix: 'RES',
    defaultData: { formula: 'w*CL + (1-w)*BF; IBNR = Ult - Inc' },
  },
  {
    kind: 'ifrs17-discount',
    title: 'IFRS 17 Discount & RA',
    shortTag: 'IFRS17',
    domain: 'reserving',
    description: 'Cash-flow discounting, Risk Adjustment & LIC posting.',
    shape: 'document',
    ooxmlPreset: 'flowChartDocument',
    defaultSize: { width: 236, height: 96 },
    stepPrefix: 'RES',
    defaultData: { cohortTag: 'LIC · 75th %ile RA' },
  },

  // Capital & Reinsurance
  {
    kind: 'freq-sev-dist',
    title: 'Freq / Sev Distribution',
    shortTag: 'DIST',
    domain: 'capital',
    description: 'Stochastic claim frequency & severity parameterization.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 232, height: 94 },
    stepPrefix: 'CAP',
    defaultData: { distribution: 'NegBin / LogNormal-Pareto', simulations: '50,000' },
  },
  {
    kind: 'cat-model',
    title: 'Cat Model (ELT / YLT)',
    shortTag: 'CAT',
    domain: 'capital',
    description: 'Event/Year Loss Table output from RMS/AIR catastrophe model.',
    shape: 'parallelogram',
    ooxmlPreset: 'flowChartInputOutput',
    defaultSize: { width: 228, height: 90 },
    stepPrefix: 'CAP',
    defaultData: { distribution: 'YLT · 50k sims' },
  },
  {
    kind: 'copula-dep',
    title: 'Copula / Dependency',
    shortTag: 'COPULA',
    domain: 'capital',
    description: 'Rank correlation / Student-t copula across risk modules.',
    shape: 'hexagon',
    ooxmlPreset: 'flowChartPreparation',
    defaultSize: { width: 232, height: 94 },
    stepPrefix: 'CAP',
    defaultData: { distribution: 'Student-t Copula (df=6)', simulations: '50,000' },
  },
  {
    kind: 'reinsurance-treaty',
    title: 'Reinsurance Treaty',
    shortTag: 'TREATY',
    domain: 'capital',
    description: 'Quota Share, Per-Risk XoL, Cat XoL, or Aggregate Stop-Loss layer.',
    shape: 'double-border',
    ooxmlPreset: 'flowChartPredefinedProcess',
    defaultSize: { width: 248, height: 104 },
    stepPrefix: 'RI',
    defaultData: {
      treatyType: 'Cat XoL',
      attachment: '$10M',
      limit: '$20M',
      reinstatements: '1 @ 100%',
    },
  },
  {
    kind: 'risk-aggregation',
    title: 'Risk Aggregation',
    shortTag: 'AGG-RISK',
    domain: 'capital',
    description: 'Aggregate correlated risk distributions & diversification credit.',
    shape: 'rect',
    ooxmlPreset: 'flowChartProcess',
    defaultSize: { width: 228, height: 92 },
    stepPrefix: 'CAP',
  },
  {
    kind: 'capital-metric',
    title: 'Capital Metric (SCR/VaR)',
    shortTag: 'SCR',
    domain: 'capital',
    description: '1-in-200 VaR / TVaR capital requirement & LoB allocation.',
    shape: 'pill',
    ooxmlPreset: 'flowChartTerminator',
    defaultSize: { width: 236, height: 92 },
    stepPrefix: 'CAP',
    defaultData: { returnPeriod: '1-in-200 (99.5% VaR)', simulations: '50,000' },
  },

  // Structure & Governance
  {
    kind: 'swimlane',
    title: 'Swimlane Container',
    shortTag: 'LANE',
    domain: 'structure',
    description: 'Horizontal or vertical band grouping steps by team or stage.',
    shape: 'swimlane',
    ooxmlPreset: 'rect',
    defaultSize: { width: 640, height: 280 },
    stepPrefix: 'L',
    defaultData: { orientation: 'horizontal' },
  },
  {
    kind: 'subflow',
    title: 'Collapsible Subflow',
    shortTag: 'SUBFLOW',
    domain: 'structure',
    description: 'Expandable/collapsible module for complex rating or RI subgraphs.',
    shape: 'subflow',
    ooxmlPreset: 'roundRect',
    defaultSize: { width: 420, height: 260 },
    stepPrefix: 'MOD',
    defaultData: { collapsed: false, expandedSize: { width: 420, height: 260 } },
  },
  {
    kind: 'control-gate',
    title: 'Control / Sign-Off Gate',
    shortTag: 'SIGN-OFF',
    domain: 'structure',
    description: 'ASOP 56 / PRA SS1/23 governance & actuarial sign-off gate.',
    shape: 'hexagon',
    ooxmlPreset: 'flowChartPreparation',
    defaultSize: { width: 228, height: 92 },
    stepPrefix: 'GOV',
    defaultData: { owner: 'Chief Actuary' },
  },
  {
    kind: 'assumption-note',
    title: 'Assumption Callout',
    shortTag: 'NOTE',
    domain: 'structure',
    description: 'Document key actuarial judgment, materiality, or caveat.',
    shape: 'callout',
    ooxmlPreset: 'roundRect',
    defaultSize: { width: 224, height: 88 },
    stepPrefix: 'N',
  },
];

export const NODE_CATALOG_MAP: Record<ActuarialNodeKind, NodeCatalogEntry> = Object.fromEntries(
  NODE_CATALOG.map((entry) => [entry.kind, entry]),
) as Record<ActuarialNodeKind, NodeCatalogEntry>;

export function isContainerKind(kind: ActuarialNodeKind): boolean {
  return kind === 'swimlane' || kind === 'subflow';
}

/**
 * Produces a concise, domain-aware logic summary string for display on canvas nodes,
 * inside native Excel DrawingML shapes, and in the Excel Logic Table sheet.
 */
export function formatNodeLogicSummary(data: ActuarialNodeData): string {
  const parts: string[] = [];

  if (data.kind === 'reinsurance-treaty') {
    const terms: string[] = [];
    if (data.treatyType) terms.push(data.treatyType);
    if (data.cessionPct) terms.push(`${data.cessionPct} ceded`);
    if (data.limit && data.attachment) terms.push(`${data.limit} xs ${data.attachment}`);
    else if (data.limit) terms.push(`Limit ${data.limit}`);
    if (data.reinstatements) terms.push(`Reinst: ${data.reinstatements}`);
    if (terms.length) parts.push(terms.join(' · '));
  }

  if (data.formula) parts.push(data.formula);

  if (data.kind === 'factor-table' && data.factorRows?.length) {
    const preview = data.factorRows
      .slice(0, 3)
      .map((r) => `${r.key}=${r.factor}`)
      .join(', ');
    parts.push(`Lookup (${data.factorRows.length} rows): ${preview}${data.factorRows.length > 3 ? '…' : ''}`);
  }

  if (data.capValue || data.floorValue) {
    const bounds = [data.floorValue ? `Floor ${data.floorValue}` : '', data.capValue ? `Cap ${data.capValue}` : '']
      .filter(Boolean)
      .join(' / ');
    if (bounds && !parts.some((p) => p.includes(bounds))) parts.push(bounds);
  }

  if (data.roundingRule) parts.push(`Round: ${data.roundingRule}`);

  if (data.methodName) {
    parts.push(`${data.methodName}${data.aprioriLR ? ` (ELR ${data.aprioriLR})` : ''}`);
  } else if (data.triangleBasis) {
    parts.push(`${data.triangleBasis}${data.originPeriod ? ` · ${data.originPeriod}` : ''}`);
  }
  if (data.cohortTag) parts.push(data.cohortTag);

  if (data.distribution) parts.push(data.distribution);
  if (data.returnPeriod) parts.push(data.returnPeriod);
  if (data.simulations && !parts.some((p) => p.includes(data.simulations!))) {
    parts.push(`${data.simulations} sims`);
  }

  if (data.controlTotal) parts.push(data.controlTotal);
  else if (data.grain) parts.push(`Grain: ${data.grain}`);

  if (data.customFields?.length) {
    const cfSummary = data.customFields
      .filter((f) => f.key.trim() || f.value.trim())
      .map((f) => (f.key.trim() && f.value.trim() ? `${f.key.trim()}: ${f.value.trim()}` : f.key.trim() || f.value.trim()))
      .join(' · ');
    if (cfSummary) parts.push(cfSummary);
  }

  if (!parts.length && data.subtitle) parts.push(data.subtitle);
  return parts.join(' | ');
}
