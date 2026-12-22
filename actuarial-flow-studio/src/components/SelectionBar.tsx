import { AlignCenterHorizontal, AlignStartHorizontal, AlignStartVertical, Group, Trash2 } from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';

export function SelectionBar() {
  const selectedCount = useFlowStore((s) => s.nodes.filter((n) => n.selected).length);
  const groupSelectedIntoSubflow = useFlowStore((s) => s.groupSelectedIntoSubflow);
  const alignSelected = useFlowStore((s) => s.alignSelected);
  const deleteSelected = useFlowStore((s) => s.deleteSelected);

  if (selectedCount < 2) return null;

  return (
    <div className="pointer-events-auto absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 shadow-lg">
      <span className="mr-1 font-mono text-[11px] font-semibold text-muted-foreground">{selectedCount} selected</span>
      <button
        type="button"
        onClick={groupSelectedIntoSubflow}
        className="flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90"
        title="Group selected nodes into a collapsible Subflow (Ctrl/Cmd+G)"
      >
        <Group className="h-3.5 w-3.5" />
        Group Subflow
      </button>
      <button
        type="button"
        onClick={() => alignSelected('left')}
        className="rounded-md p-1.5 text-foreground hover:bg-muted"
        title="Align Left"
      >
        <AlignStartVertical className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => alignSelected('center')}
        className="rounded-md p-1.5 text-foreground hover:bg-muted"
        title="Align Center"
      >
        <AlignCenterHorizontal className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => alignSelected('top')}
        className="rounded-md p-1.5 text-foreground hover:bg-muted"
        title="Align Top"
      >
        <AlignStartHorizontal className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={deleteSelected}
        className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
        title="Delete selected"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
