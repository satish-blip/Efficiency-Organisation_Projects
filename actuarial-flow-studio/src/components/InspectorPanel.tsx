import { Plus, Trash2, Ungroup } from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';
import { DOMAIN_PALETTES, NODE_CATALOG_MAP } from '@/domain/nodeCatalog';
import type { ActuarialDomain, CustomField, CustomShape, FactorRow } from '@/types/flow';

const CUSTOM_COLOR_SWATCHES = ['#2563eb', '#059669', '#d97706', '#0891b2', '#7c3aed', '#e11d48', '#475569'];

export function InspectorPanel() {
  const nodes = useFlowStore((s) => s.nodes);
  const edges = useFlowStore((s) => s.edges);
  const meta = useFlowStore((s) => s.meta);
  const selectedNodeId = useFlowStore((s) => s.selectedNodeId);
  const selectedEdgeId = useFlowStore((s) => s.selectedEdgeId);
  const updateNodeData = useFlowStore((s) => s.updateNodeData);
  const updateEdgeData = useFlowStore((s) => s.updateEdgeData);
  const updateDiagramMeta = useFlowStore((s) => s.updateDiagramMeta);
  const deleteSelected = useFlowStore((s) => s.deleteSelected);
  const ungroupSubflowById = useFlowStore((s) => s.ungroupSubflowById);
  const toggleSubflowCollapse = useFlowStore((s) => s.toggleSubflowCollapse);

  const selectedNode = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) : undefined;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) : undefined;

  const inputCls =
    'w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary';
  const labelCls = 'mb-1 block text-[11px] font-semibold text-muted-foreground';

  // ---------------- Edge Inspector ----------------
  if (selectedEdge) {
    const ed = selectedEdge.data ?? {};
    return (
      <aside className="flex w-76 shrink-0 flex-col border-l border-border bg-sidebar">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Connector</span>
          <button
            type="button"
            onClick={deleteSelected}
            className="rounded-md p-1 text-destructive hover:bg-destructive/10"
            title="Delete connector"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <div>
            <label className={labelCls}>Branch Label</label>
            <input
              type="text"
              value={ed.label ?? ''}
              onChange={(e) => updateEdgeData(selectedEdge.id, { label: e.target.value })}
              placeholder="e.g. Yes, No, Ceded, Net, Refer"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Routing Style</label>
            <select
              value={ed.edgeStyle ?? 'smoothstep'}
              onChange={(e) =>
                updateEdgeData(selectedEdge.id, {
                  edgeStyle: e.target.value as 'smoothstep' | 'straight' | 'bezier',
                })
              }
              className={inputCls}
            >
              <option value="smoothstep">Orthogonal (Step)</option>
              <option value="straight">Straight</option>
              <option value="bezier">Curved (Bezier)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Emphasis</label>
            <select
              value={ed.emphasis ?? 'default'}
              onChange={(e) =>
                updateEdgeData(selectedEdge.id, {
                  emphasis: e.target.value as 'default' | 'primary' | 'ceded' | 'warning',
                })
              }
              className={inputCls}
            >
              <option value="default">Standard (Slate)</option>
              <option value="primary">Primary Flow (Blue)</option>
              <option value="ceded">Ceded / Reinsurance (Amber)</option>
              <option value="warning">Referral / Exception (Red)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={Boolean(ed.dashed)}
              onChange={(e) => updateEdgeData(selectedEdge.id, { dashed: e.target.checked })}
            />
            Dashed line (optional / feedback path)
          </label>
        </div>
      </aside>
    );
  }

  // ---------------- Node Inspector ----------------
  if (selectedNode) {
    const d = selectedNode.data;
    const cat = NODE_CATALOG_MAP[d.kind];
    const pal = DOMAIN_PALETTES[d.domain];

    const addFactorRow = () => {
      const rows: FactorRow[] = [
        ...(d.factorRows ?? []),
        { id: `f-${Date.now().toString(36)}`, key: 'New Tier', factor: '1.00', note: '' },
      ];
      updateNodeData(selectedNode.id, { factorRows: rows });
    };

    const updateFactorRow = (rowId: string, patch: Partial<FactorRow>) => {
      const rows = (d.factorRows ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r));
      updateNodeData(selectedNode.id, { factorRows: rows });
    };

    const removeFactorRow = (rowId: string) => {
      updateNodeData(selectedNode.id, { factorRows: (d.factorRows ?? []).filter((r) => r.id !== rowId) });
    };

    const addCustomField = () => {
      const fields: CustomField[] = [
        ...(d.customFields ?? []),
        { id: `cf-${Date.now().toString(36)}`, key: '', value: '' },
      ];
      updateNodeData(selectedNode.id, { customFields: fields });
    };

    const updateCustomField = (fieldId: string, patch: Partial<CustomField>) => {
      const fields = (d.customFields ?? []).map((f) => (f.id === fieldId ? { ...f, ...patch } : f));
      updateNodeData(selectedNode.id, { customFields: fields });
    };

    const removeCustomField = (fieldId: string) => {
      updateNodeData(selectedNode.id, { customFields: (d.customFields ?? []).filter((f) => f.id !== fieldId) });
    };

    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-sidebar">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${pal.badgeBg} ${pal.badgeText}`}>
              {cat?.shortTag ?? d.kind}
            </span>
            <span className="text-xs font-bold text-foreground">Node Properties</span>
          </div>
          <div className="flex items-center gap-1">
            {d.kind === 'subflow' && (
              <button
                type="button"
                onClick={() => ungroupSubflowById(selectedNode.id)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Ungroup subflow"
              >
                <Ungroup className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={deleteSelected}
              className="rounded-md p-1 text-destructive hover:bg-destructive/10"
              title="Delete node"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelCls}>Step ID</label>
              <input
                type="text"
                value={d.stepId}
                onChange={(e) => updateNodeData(selectedNode.id, { stepId: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Domain</label>
              <select
                value={d.domain}
                onChange={(e) => updateNodeData(selectedNode.id, { domain: e.target.value as ActuarialDomain })}
                className={inputCls}
              >
                <option value="pricing">Pricing &amp; Rating</option>
                <option value="reserving">Reserving</option>
                <option value="capital">Capital &amp; RI</option>
                <option value="data">Data &amp; ETL</option>
                <option value="structure">Structure &amp; Gov</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Label</label>
            <input
              type="text"
              value={d.label}
              onChange={(e) => updateNodeData(selectedNode.id, { label: e.target.value })}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Subtitle / Short Note (Optional)</label>
            <input
              type="text"
              value={d.subtitle ?? ''}
              onChange={(e) => updateNodeData(selectedNode.id, { subtitle: e.target.value })}
              placeholder="Optional tagline shown on card if no formula/grain"
              className={inputCls}
            />
          </div>

          {/* Subflow Controls */}
          {d.kind === 'subflow' && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleSubflowCollapse(selectedNode.id)}
                  className="rounded-md bg-primary px-2 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  {d.collapsed ? 'Expand' : 'Collapse'}
                </button>
                <button
                  type="button"
                  onClick={() => ungroupSubflowById(selectedNode.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Ungroup className="h-3.5 w-3.5" />
                  Ungroup Subflow
                </button>
              </div>
              <div>
                <label className={labelCls}>Collapsed Summary Label</label>
                <input
                  type="text"
                  value={d.summaryMetric ?? ''}
                  onChange={(e) => updateNodeData(selectedNode.id, { summaryMetric: e.target.value })}
                  placeholder="Summary shown when collapsed"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* Data & ETL Specs (Grain, Key Fields, Control Total) */}
          {(d.domain === 'data' || d.grain !== undefined || d.keyFields !== undefined || d.controlTotal !== undefined) &&
            d.kind !== 'swimlane' &&
            d.kind !== 'subflow' && (
              <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Data &amp; ETL Specs
                </div>
                <div>
                  <label className={labelCls}>Data Grain (Row Level)</label>
                  <input
                    type="text"
                    value={d.grain ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { grain: e.target.value })}
                    placeholder="e.g. Policy / Risk, Vehicle / Driver, Claim (clear to hide)"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Key Fields</label>
                  <input
                    type="text"
                    value={d.keyFields ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { keyFields: e.target.value })}
                    placeholder="e.g. policy_id, eff_date, state"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Control Total / Tie-Out</label>
                  <input
                    type="text"
                    value={d.controlTotal ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { controlTotal: e.target.value })}
                    placeholder="e.g. Tie-out <= 0.01% vs GL"
                    className={inputCls}
                  />
                </div>
              </div>
            )}

          {/* Custom Blank Node Designer */}
          {d.kind === 'custom-blank' && (
            <div className="space-y-2.5 rounded-lg border border-primary/40 bg-card p-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Custom Characteristics &amp; Style
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Custom Type Tag</label>
                  <input
                    type="text"
                    value={d.customTag ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { customTag: e.target.value })}
                    placeholder="e.g. ML-SCORE, API"
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Border Style</label>
                  <select
                    value={d.borderStyle ?? 'solid'}
                    onChange={(e) =>
                      updateNodeData(selectedNode.id, { borderStyle: e.target.value as 'solid' | 'dashed' })
                    }
                    className={inputCls}
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelCls}>Shape (Canvas &amp; Excel)</label>
                <select
                  value={d.customShape ?? 'rect'}
                  onChange={(e) => updateNodeData(selectedNode.id, { customShape: e.target.value as CustomShape })}
                  className={inputCls}
                >
                  <option value="rect">Rectangle (Process)</option>
                  <option value="pill">Pill (Start / End / Metric)</option>
                  <option value="diamond">Decision Diamond</option>
                  <option value="double-border">Double-Border (Table / Sub-Model)</option>
                  <option value="cylinder">Cylinder (Source / Database)</option>
                  <option value="hexagon">Hexagon (Gate / Prep)</option>
                  <option value="document">Document (Report / Output)</option>
                  <option value="callout">Callout Note</option>
                </select>
              </div>

              <div>
                <label className={labelCls}>Accent Color</label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {CUSTOM_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateNodeData(selectedNode.id, { accentColor: hex })}
                      className={`h-5 w-5 rounded-full border-2 ${
                        (d.accentColor ?? '#475569').toLowerCase() === hex ? 'border-foreground scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                      aria-label={`Set color ${hex}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={d.accentColor ?? '#475569'}
                    onChange={(e) => updateNodeData(selectedNode.id, { accentColor: e.target.value })}
                    className="h-6 w-7 cursor-pointer rounded border border-input bg-transparent p-0"
                    title="Pick custom color"
                    aria-label="Pick custom color"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-muted-foreground">Custom Attributes</span>
                  <button
                    type="button"
                    onClick={addCustomField}
                    className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                  >
                    <Plus className="h-3 w-3" /> Add Field
                  </button>
                </div>
                {(d.customFields ?? []).length === 0 ? (
                  <p className="text-[10.5px] text-muted-foreground">
                    Add any key/value characteristics (e.g. Model, Threshold, SLA, Ref).
                  </p>
                ) : (
                  (d.customFields ?? []).map((field) => (
                    <div key={field.id} className="grid grid-cols-12 items-center gap-1">
                      <input
                        type="text"
                        value={field.key}
                        onChange={(e) => updateCustomField(field.id, { key: e.target.value })}
                        placeholder="Characteristic"
                        className="col-span-5 rounded border border-input bg-background px-1.5 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={field.value}
                        onChange={(e) => updateCustomField(field.id, { value: e.target.value })}
                        placeholder="Value"
                        className="col-span-5 rounded border border-input bg-background px-1.5 py-1 font-mono text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomField(field.id)}
                        className="col-span-2 flex justify-center rounded p-1 text-muted-foreground hover:text-destructive"
                        title="Remove field"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Pricing / Formula fields */}
          {(d.kind === 'custom-blank' || d.domain === 'pricing' || d.formula !== undefined || d.kind === 'decision-rule' || d.kind === 'large-loss-cat' || d.kind === 'ldf-selection' || d.kind === 'ibnr-blend' || d.kind === 'risk-aggregation') && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Formula &amp; Rating</div>
              <div>
                <label className={labelCls}>Formula / Rule Expression</label>
                <textarea
                  rows={2}
                  value={d.formula ?? ''}
                  onChange={(e) => updateNodeData(selectedNode.id, { formula: e.target.value })}
                  placeholder="e.g. base_rate × rel_age × rel_terr"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Variable Name</label>
                  <input
                    type="text"
                    value={d.variableName ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { variableName: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Rounding Rule</label>
                  <input
                    type="text"
                    value={d.roundingRule ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { roundingRule: e.target.value })}
                    placeholder="Nearest $0.01"
                    className={inputCls}
                  />
                </div>
              </div>
              {(d.kind === 'cap-floor' || d.kind === 'min-max-premium') && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Floor / Min</label>
                    <input
                      type="text"
                      value={d.floorValue ?? ''}
                      onChange={(e) => updateNodeData(selectedNode.id, { floorValue: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Cap / Max</label>
                    <input
                      type="text"
                      value={d.capValue ?? ''}
                      onChange={(e) => updateNodeData(selectedNode.id, { capValue: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Factor Table Editor */}
          {d.kind === 'factor-table' && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Factor Table Rows
                </span>
                <button
                  type="button"
                  onClick={addFactorRow}
                  className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
              <div className="space-y-1.5">
                {(d.factorRows ?? []).map((row) => (
                  <div key={row.id} className="grid grid-cols-12 items-center gap-1">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) => updateFactorRow(row.id, { key: e.target.value })}
                      placeholder="Key"
                      className="col-span-6 rounded border border-input bg-background px-1.5 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      value={row.factor}
                      onChange={(e) => updateFactorRow(row.id, { factor: e.target.value })}
                      placeholder="1.00"
                      className="col-span-4 rounded border border-input bg-background px-1.5 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => removeFactorRow(row.id)}
                      className="col-span-2 flex justify-center rounded p-1 text-muted-foreground hover:text-destructive"
                      title="Remove row"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reinsurance Treaty Fields */}
          {d.kind === 'reinsurance-treaty' && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Reinsurance Treaty Terms
              </div>
              <div>
                <label className={labelCls}>Treaty Type</label>
                <select
                  value={d.treatyType ?? 'Cat XoL'}
                  onChange={(e) =>
                    updateNodeData(selectedNode.id, {
                      treatyType: e.target.value as typeof d.treatyType,
                    })
                  }
                  className={inputCls}
                >
                  <option value="Quota Share">Quota Share</option>
                  <option value="Surplus">Surplus</option>
                  <option value="Per-Risk XoL">Per-Risk XoL</option>
                  <option value="Cat XoL">Cat XoL</option>
                  <option value="Agg Stop-Loss">Agg Stop-Loss</option>
                  <option value="Facultative">Facultative</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Attachment</label>
                  <input
                    type="text"
                    value={d.attachment ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { attachment: e.target.value })}
                    placeholder="$10M"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Limit</label>
                  <input
                    type="text"
                    value={d.limit ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { limit: e.target.value })}
                    placeholder="$20M"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Cession %</label>
                  <input
                    type="text"
                    value={d.cessionPct ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { cessionPct: e.target.value })}
                    placeholder="25%"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Reinstatements</label>
                  <input
                    type="text"
                    value={d.reinstatements ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { reinstatements: e.target.value })}
                    placeholder="1 @ 100%"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Reserving Fields */}
          {d.domain === 'reserving' && d.kind !== 'subflow' && d.kind !== 'swimlane' && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Reserving Specs</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Basis</label>
                  <input
                    type="text"
                    value={d.triangleBasis ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { triangleBasis: e.target.value as typeof d.triangleBasis })}
                    placeholder="Paid / Incurred"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Origin Period</label>
                  <input
                    type="text"
                    value={d.originPeriod ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { originPeriod: e.target.value as typeof d.originPeriod })}
                    placeholder="AY / UY"
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Method</label>
                  <input
                    type="text"
                    value={d.methodName ?? ''}
                    onChange={(e) =>
                      updateNodeData(selectedNode.id, { methodName: e.target.value as typeof d.methodName })
                    }
                    placeholder="Chain-Ladder / BF"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>A-Priori / ELR</label>
                  <input
                    type="text"
                    value={d.aprioriLR ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { aprioriLR: e.target.value })}
                    placeholder="e.g. 62.5%"
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>IFRS 17 Cohort / Notes</label>
                <input
                  type="text"
                  value={d.cohortTag ?? ''}
                  onChange={(e) => updateNodeData(selectedNode.id, { cohortTag: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* Capital & Simulation Specs */}
          {d.domain === 'capital' &&
            d.kind !== 'reinsurance-treaty' &&
            d.kind !== 'swimlane' &&
            d.kind !== 'subflow' && (
              <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Capital &amp; Simulation Specs
                </div>
                <div>
                  <label className={labelCls}>Distribution / Model</label>
                  <input
                    type="text"
                    value={d.distribution ?? ''}
                    onChange={(e) => updateNodeData(selectedNode.id, { distribution: e.target.value })}
                    placeholder="e.g. NegBin / LogNormal, t-Copula"
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls}>Return Period / Metric</label>
                    <input
                      type="text"
                      value={d.returnPeriod ?? ''}
                      onChange={(e) => updateNodeData(selectedNode.id, { returnPeriod: e.target.value })}
                      placeholder="1-in-200 VaR"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Simulations</label>
                    <input
                      type="text"
                      value={d.simulations ?? ''}
                      onChange={(e) => updateNodeData(selectedNode.id, { simulations: e.target.value })}
                      placeholder="50,000"
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>
            )}

          {/* Governance / ASOP 56 */}
          <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Governance &amp; ASOP 56
            </div>
            <div>
              <label className={labelCls}>Owner</label>
              <input
                type="text"
                value={d.owner ?? ''}
                onChange={(e) => updateNodeData(selectedNode.id, { owner: e.target.value })}
                placeholder="e.g. Pricing Actuary / Chief Actuary"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Audit / Rationale Notes</label>
              <textarea
                rows={2}
                value={d.asopNotes ?? ''}
                onChange={(e) => updateNodeData(selectedNode.id, { asopNotes: e.target.value })}
                placeholder="Assumptions, validation notes, regulatory filing ref..."
                className={inputCls}
              />
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // ---------------- Diagram Metadata Inspector ----------------
  return (
    <aside className="flex w-76 shrink-0 flex-col border-l border-border bg-sidebar">
      <div className="border-b border-border px-3 py-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Diagram Details</span>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <div>
          <label className={labelCls}>Diagram Name</label>
          <input
            type="text"
            value={meta.name}
            onChange={(e) => updateDiagramMeta({ name: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Primary Domain</label>
            <select
              value={meta.domain}
              onChange={(e) => updateDiagramMeta({ domain: e.target.value as ActuarialDomain })}
              className={inputCls}
            >
              <option value="pricing">Pricing &amp; Rating</option>
              <option value="reserving">Reserving</option>
              <option value="capital">Capital &amp; RI</option>
              <option value="data">Data &amp; ETL</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Version</label>
            <input
              type="text"
              value={meta.version}
              onChange={(e) => updateDiagramMeta({ version: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Author / Team</label>
          <input
            type="text"
            value={meta.author}
            onChange={(e) => updateDiagramMeta({ author: e.target.value })}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Description</label>
          <textarea
            rows={3}
            value={meta.description}
            onChange={(e) => updateDiagramMeta({ description: e.target.value })}
            className={inputCls}
          />
        </div>

        <div className="rounded-lg border border-border bg-card p-2.5 text-xs">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Stats</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded bg-muted p-1.5">
              <div className="font-mono text-sm font-bold text-foreground">{nodes.length}</div>
              <div className="text-[10px] text-muted-foreground">Nodes</div>
            </div>
            <div className="rounded bg-muted p-1.5">
              <div className="font-mono text-sm font-bold text-foreground">{edges.length}</div>
              <div className="text-[10px] text-muted-foreground">Edges</div>
            </div>
            <div className="rounded bg-muted p-1.5">
              <div className="font-mono text-sm font-bold text-foreground">
                {nodes.filter((n) => n.data.kind === 'subflow').length}
              </div>
              <div className="text-[10px] text-muted-foreground">Subflows</div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
