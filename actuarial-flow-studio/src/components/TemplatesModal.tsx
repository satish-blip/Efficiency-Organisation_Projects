import { useRef, useState } from 'react';
import { Copy, FilePlus2, Trash2, Upload, X } from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { DOMAIN_PALETTES } from '@/domain/nodeCatalog';
import type { ActuarialDomain } from '@/types/flow';

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
}

export function TemplatesModal({ open, onClose }: TemplatesModalProps) {
  const diagrams = useFlowStore((s) => s.diagrams);
  const currentId = useFlowStore((s) => s.meta.id);
  const switchDiagram = useFlowStore((s) => s.switchDiagram);
  const loadTemplate = useFlowStore((s) => s.loadTemplate);
  const createBlankDiagram = useFlowStore((s) => s.createBlankDiagram);
  const duplicateCurrentDiagram = useFlowStore((s) => s.duplicateCurrentDiagram);
  const deleteDiagram = useFlowStore((s) => s.deleteDiagram);
  const importDiagramJson = useFlowStore((s) => s.importDiagramJson);

  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState<ActuarialDomain>('pricing');
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-foreground">Diagrams &amp; P&amp;C Actuarial Templates</h2>
            <p className="text-xs text-muted-foreground">Stored locally in your browser (IndexedDB).</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
          {/* Saved Diagrams */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your Saved Diagrams</h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={async () => {
                    await duplicateCurrentDiagram();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <Copy className="h-3 w-3" /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <Upload className="h-3 w-3" /> Import JSON
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const ok = await importDiagramJson(text);
                    if (ok) onClose();
                  }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              {diagrams.map((d) => {
                const pal = DOMAIN_PALETTES[d.domain] ?? DOMAIN_PALETTES.pricing;
                return (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                      d.id === currentId ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        await switchDiagram(d.id);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-bold text-foreground">{d.name}</div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pal.badgeBg} ${pal.badgeText}`}>
                          {pal.label}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">v{d.version}</span>
                      </div>
                    </button>
                    {diagrams.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void deleteDiagram(d.id)}
                        className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Delete diagram"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* New Blank */}
            <div className="rounded-xl border border-border bg-background p-3">
              <div className="mb-2 text-xs font-bold text-foreground">New Blank Flowchart</div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Homeowners Rating v2"
                  className="flex-1 rounded-md border border-input bg-card px-2 py-1 text-xs"
                />
                <select
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value as ActuarialDomain)}
                  className="rounded-md border border-input bg-card px-2 py-1 text-xs"
                >
                  <option value="pricing">Pricing</option>
                  <option value="reserving">Reserving</option>
                  <option value="capital">Capital/RI</option>
                  <option value="data">Data/ETL</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await createBlankDiagram(newName, newDomain);
                    setNewName('');
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                >
                  <FilePlus2 className="h-3.5 w-3.5" /> Create
                </button>
              </div>
            </div>
          </div>

          {/* Curated P&C Templates */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              5 Curated P&amp;C Actuarial Templates
            </h3>
            {ACTUARIAL_TEMPLATES.map((tpl) => {
              const pal = DOMAIN_PALETTES[tpl.domain];
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={async () => {
                    await loadTemplate(tpl.id);
                    onClose();
                  }}
                  className="block w-full rounded-xl border border-border bg-background p-3 text-left transition-all hover:border-primary/60 hover:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{tpl.name}</span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${pal.badgeBg} ${pal.badgeText}`}>
                      {pal.label}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{tpl.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
