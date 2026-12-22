import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import type { ActuarialDomain, ActuarialNodeKind } from '@/types/flow';
import { DOMAIN_PALETTES, NODE_CATALOG } from '@/domain/nodeCatalog';

interface NodePaletteProps {
  onAddNodeClick: (kind: ActuarialNodeKind) => void;
}

const DOMAIN_TABS: Array<{ id: ActuarialDomain | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'reserving', label: 'Reserving' },
  { id: 'capital', label: 'Capital/RI' },
  { id: 'data', label: 'Data/ETL' },
  { id: 'structure', label: 'Structure' },
];

export function NodePalette({ onAddNodeClick }: NodePaletteProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [domain, setDomain] = useState<ActuarialDomain | 'all'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return NODE_CATALOG.filter((item) => {
      if (domain !== 'all' && item.domain !== domain) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.shortTag.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [domain, query]);

  if (collapsed) {
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-r border-border bg-sidebar py-2">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Expand node palette"
          aria-label="Expand node palette"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-sidebar">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Node Palette</span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Collapse palette"
          aria-label="Collapse palette"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-2 border-b border-border p-2.5">
        <button
          type="button"
          onClick={() => onAddNodeClick('custom-blank')}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/70 bg-primary/5 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10"
          title="Add a blank custom node where you define all characteristics"
        >
          <Plus className="h-3.5 w-3.5" />
          Blank Node
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actuarial blocks…"
            className="w-full rounded-lg border border-input bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {DOMAIN_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDomain(tab.id)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                domain === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {filtered.map((item) => {
          const pal = DOMAIN_PALETTES[item.domain];
          return (
            <div
              key={item.kind}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/afs-node-kind', item.kind);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={() => onAddNodeClick(item.kind)}
              className="group flex cursor-grab items-start justify-between gap-2 rounded-lg border border-border bg-card p-2 text-left transition-all hover:border-primary/60 hover:shadow-xs active:cursor-grabbing"
              title={`${item.description} (Drag onto canvas or click to add)`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: pal.accent }}
                  />
                  <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-muted-foreground">
                  {item.description}
                </p>
              </div>
              <Plus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
          );
        })}
      </div>
    </aside>
  );
}
