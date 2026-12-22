import { useEffect, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  Keyboard,
  Layers,
  Sparkles,
  X,
} from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { DOMAIN_PALETTES } from '@/domain/nodeCatalog';
import type { ActuarialDomain } from '@/types/flow';
import { ScratchWalkthroughSvg } from '@/components/ScratchWalkthroughSvg';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  onOpenTemplates: () => void;
}

type HelpTab = 'scratch' | 'templates' | 'subflows' | 'excel' | 'shortcuts';

const TABS: Array<{ id: HelpTab; label: string; icon: typeof BookOpen }> = [
  { id: 'scratch', label: 'Start from Scratch', icon: FilePlus2 },
  { id: 'templates', label: 'Working with Templates', icon: Sparkles },
  { id: 'subflows', label: 'Subflows & Layout', icon: Layers },
  { id: 'excel', label: 'Excel (.xlsx) Export', icon: FileSpreadsheet },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
];

export function HelpModal({ open, onClose, onOpenTemplates }: HelpModalProps) {
  const [tab, setTab] = useState<HelpTab>('scratch');
  const [blankName, setBlankName] = useState('');
  const [blankDomain, setBlankDomain] = useState<ActuarialDomain>('pricing');
  const createBlankDiagram = useFlowStore((s) => s.createBlankDiagram);
  const loadTemplate = useFlowStore((s) => s.loadTemplate);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Actuarial Flow Studio Help & Quick-Start Guide"
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Help &amp; Quick-Start Guide</h2>
              <p className="text-xs text-muted-foreground">
                Build P&amp;C rating algorithms, reserving pipelines, and reinsurance towers — then share in Excel.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close help"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-border bg-muted/40 px-4 py-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 text-xs leading-relaxed text-foreground">
          {tab === 'scratch' && (
            <div className="space-y-4">
              <ScratchWalkthroughSvg />

              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5">
                <div className="mb-2 text-xs font-bold text-foreground">Start a Blank Slate Right Now</div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={blankName}
                    onChange={(e) => setBlankName(e.target.value)}
                    placeholder="e.g. Homeowners Rating Algorithm v1"
                    className="min-w-[200px] flex-1 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                  />
                  <select
                    value={blankDomain}
                    onChange={(e) => setBlankDomain(e.target.value as ActuarialDomain)}
                    className="rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value="pricing">Pricing &amp; Rating</option>
                    <option value="reserving">Reserving</option>
                    <option value="capital">Capital &amp; RI</option>
                    <option value="data">Data &amp; ETL</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      await createBlankDiagram(blankName || 'Untitled Actuarial Flow', blankDomain);
                      setBlankName('');
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Create Blank Flowchart
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  {
                    n: '1',
                    title: 'Set up Swimlanes (Optional)',
                    body: 'From the left Node Palette → Structure tab, drag Swimlane Containers to separate stages or teams (e.g. Source Data, Rating Engine, Finance/Sign-Off).',
                  },
                  {
                    n: '2',
                    title: 'Add Actuarial Blocks',
                    body: 'Filter the Node Palette by Pricing, Reserving, Capital/RI, or Data/ETL. Drag any block onto the canvas — or simply click it to drop it in the center.',
                  },
                  {
                    n: '3',
                    title: 'Connect & Label Branches',
                    body: 'Drag from any blue circle handle (●) on a node to another node. Click any connector to add branch labels (Yes, No, Ceded, Net, Refer), dashed lines, or emphasis colors.',
                  },
                  {
                    n: '4',
                    title: 'Enter Formulas, Grain, Tables & Treaty Terms',
                    body: 'Click any node to open the right Inspector. Every badge shown on a card — Data Grain, formulas, rounding rules, Factor Table rows, Reinsurance Attachment/Limit, or ASOP 56 notes — can be edited or cleared there.',
                  },
                  {
                    n: '5',
                    title: 'Group Complex Sub-Models',
                    body: 'Hold Shift and drag to select 2+ nodes, then click Group Subflow (or press Ctrl/Cmd+G). Collapse subflows for executive views and expand them for technical review.',
                  },
                  {
                    n: '6',
                    title: 'Auto-Layout & Export to Excel',
                    body: 'Click Layout LR (Left-to-Right) or TB (Top-to-Bottom) to tidy spacing automatically, then click Export Excel to share a native editable .xlsx workbook.',
                  },
                ].map((step) => (
                  <div key={step.n} className="rounded-xl border border-border bg-background p-3">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-bold text-primary-foreground">
                        {step.n}
                      </span>
                      <span className="font-bold text-foreground">{step.title}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-muted-foreground">{step.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3">
                <p className="max-w-lg text-[11.5px] text-muted-foreground">
                  Every template clones a fresh copy into your browser&apos;s local storage (IndexedDB). You can freely
                  edit, rename, duplicate, or delete your copy without altering the original P&amp;C templates.
                </p>
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-primary" />
                  Open Diagrams Manager
                </button>
              </div>

              <div className="space-y-2">
                {ACTUARIAL_TEMPLATES.map((tpl) => {
                  const pal = DOMAIN_PALETTES[tpl.domain];
                  return (
                    <div
                      key={tpl.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">{tpl.name}</span>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pal.badgeBg} ${pal.badgeText}`}>
                            {pal.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{tpl.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await loadTemplate(tpl.id);
                          onClose();
                        }}
                        className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        Load Template
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'subflows' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5">
                <h3 className="font-bold text-foreground">How to Group &amp; Ungroup Flows</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11.5px] text-muted-foreground">
                  <li>
                    <strong className="text-foreground">Group into a Subflow:</strong> Hold{' '}
                    <code className="rounded bg-muted px-1 font-mono">Shift</code> and drag a box around 2+ nodes (or{' '}
                    <code className="rounded bg-muted px-1 font-mono">Shift+Click</code> multiple nodes), then click{' '}
                    <strong className="text-foreground">Group Subflow</strong> in the bottom floating bar or press{' '}
                    <code className="rounded bg-muted px-1 font-mono">Ctrl/Cmd + G</code>.
                  </li>
                  <li>
                    <strong className="text-foreground">Ungroup a Subflow:</strong> Click the Subflow container, then
                    click <strong className="text-foreground">Ungroup Subflow</strong> in the right Inspector (or the
                    Ungroup icon on the subflow header, or press{' '}
                    <code className="rounded bg-muted px-1 font-mono">Ctrl/Cmd + Shift + G</code>).
                  </li>
                  <li>
                    <strong className="text-foreground">Move one node in or out:</strong> Drag any node onto an expanded
                    Subflow or Swimlane to attach it, or drag it outside to detach it.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Collapsible Subflows (For 100+ Node Algorithms)</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Click the <strong>▾ / ▸</strong> button on any Subflow header to collapse internal steps into a single
                  executive summary card. External arrows automatically re-route to the collapsed subflow boundary and
                  restore cleanly when expanded.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Drag-to-Reparent into Swimlanes &amp; Subflows</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Drag any node into a Swimlane or expanded Subflow and release — it automatically attaches to that
                  container. Drag it back out to detach. Select a Swimlane or Subflow to resize it from its corners.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Compound ELK Auto-Layout</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Use <strong>Layout LR</strong> (Left-to-Right) for rating engines and reinsurance cascades, or{' '}
                  <strong>Layout TB</strong> (Top-to-Bottom) for vertical decision trees. ELK automatically sizes
                  swimlanes and nested subflows around their child nodes.
                </p>
              </div>
            </div>
          )}

          {tab === 'excel' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Sheet 1: Flowchart (Native Editable Excel Shapes)</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Unlike static screenshots, every swimlane, subflow, actuarial node, and arrow connector is exported as
                  a native Microsoft Excel DrawingML shape. Colleagues can click any box to edit text, recolor, move
                  shapes, or copy-paste directly into PowerPoint or Word.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Sheet 2: Logic Table (Specification &amp; Factor Tables)</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Included by default (toggleable via the <strong>▾</strong> menu next to Export Excel). Lists every
                  Step ID, Swimlane/Subflow path, Domain, Node Type, Formula/Treaty Terms, Upstream Inputs, Downstream
                  Outputs, Governance/ASOP 56 notes, plus a dedicated <strong>Factor &amp; Relativity Tables</strong>{' '}
                  section at the bottom.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <h3 className="font-bold text-foreground">Expanded vs. Current View + SVG / PNG / JSON</h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Use <strong>Always Expanded</strong> for full IT/audit specifications, or{' '}
                  <strong>Match Current Canvas View</strong> to share a high-level collapsed executive summary. Export{' '}
                  <strong>JSON</strong> to version-control your diagrams in Git.
                </p>
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="overflow-hidden rounded-xl border border-border bg-background">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/60 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2">Shortcut / Action</th>
                    <th className="px-3.5 py-2">What it does</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[
                    ['Ctrl / Cmd + C', 'Copy selected node(s) (including subflow contents & internal edges)'],
                    ['Ctrl / Cmd + X', 'Cut selected node(s) to clipboard'],
                    ['Ctrl / Cmd + V', 'Paste copied node(s) with clean cascade offset'],
                    ['Ctrl / Cmd + D', 'Duplicate selected node(s) immediately'],
                    ['Ctrl / Cmd + Z', 'Undo last canvas edit'],
                    ['Ctrl / Cmd + Y  or  Ctrl / Cmd + Shift + Z', 'Redo'],
                    ['Ctrl / Cmd + A', 'Select all nodes on canvas'],
                    ['Arrow Keys  (Shift + Arrows)', 'Nudge selected node(s) by 12 px (36 px with Shift)'],
                    ['Delete / Backspace', 'Delete selected node(s) or connector'],
                    ['Escape', 'Close dialog or clear selection'],
                    ['Ctrl / Cmd + G  (Shift + G)', 'Group 2+ selected nodes into Subflow (Shift+G ungroups)'],
                    ['Ctrl / Cmd + Shift + L', 'Run ELK Left-to-Right Auto-Layout'],
                    ['F  or  Ctrl / Cmd + 0', 'Fit entire flowchart to screen'],
                    ['Ctrl / Cmd + E', 'Open Export modal (Excel .xlsx, SVG, PNG, JSON)'],
                    ['Shift + Drag', 'Box-select multiple nodes on the canvas'],
                    ['Alt + M', 'Toggle Minimalistic Mode (calm focus mode)'],
                    ['?', 'Open this Help & Quick-Start Guide'],
                  ].map(([k, desc]) => (
                    <tr key={k}>
                      <td className="px-3.5 py-2 font-mono font-semibold text-foreground">{k}</td>
                      <td className="px-3.5 py-2 text-muted-foreground">{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
