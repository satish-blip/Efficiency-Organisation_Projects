import { memo } from 'react';
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import { ChevronDown, ChevronRight, Layers, Ungroup } from 'lucide-react';
import type { ActuarialNode as ActuarialNodeType } from '@/types/flow';
import { DOMAIN_PALETTES } from '@/domain/nodeCatalog';
import { useFlowStore } from '@/store/useFlowStore';

export const SubflowNode = memo(function SubflowNode({ id, data, selected }: NodeProps<ActuarialNodeType>) {
  const palette = DOMAIN_PALETTES[data.domain] ?? DOMAIN_PALETTES.structure;
  const toggleSubflowCollapse = useFlowStore((s) => s.toggleSubflowCollapse);
  const ungroupSubflowById = useFlowStore((s) => s.ungroupSubflowById);
  const isCollapsed = Boolean(data.collapsed);

  return (
    <div
      className={`relative h-full w-full rounded-xl border-2 transition-all ${
        selected ? 'ring-2 ring-primary/50 shadow-md' : 'shadow-sm'
      }`}
      style={{
        borderColor: palette.accent,
        borderStyle: isCollapsed ? 'solid' : 'dashed',
        backgroundColor: isCollapsed
          ? `color-mix(in srgb, ${palette.accent} 12%, var(--card))`
          : `color-mix(in srgb, ${palette.accent} 4%, var(--card))`,
      }}
    >
      {!isCollapsed && (
        <NodeResizer
          isVisible={selected}
          minWidth={280}
          minHeight={160}
          lineStyle={{ borderColor: palette.accent }}
          handleStyle={{ width: 9, height: 9, backgroundColor: palette.accent }}
        />
      )}

      {/* Handles are active so collapsed subflows cleanly receive/emit re-routed edges */}
      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="source" position={Position.Bottom} id="bottom" />

      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 ${
          isCollapsed ? '' : 'border-b'
        }`}
        style={{
          borderColor: `color-mix(in srgb, ${palette.accent} 25%, transparent)`,
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleSubflowCollapse(id);
            }}
            className="nodrag inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-muted"
            title={isCollapsed ? 'Expand subflow' : 'Collapse subflow'}
            aria-label={isCollapsed ? 'Expand subflow' : 'Collapse subflow'}
          >
            {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: palette.accent }} />
          <span className="truncate text-xs font-bold text-foreground">{data.label}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {selected && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                ungroupSubflowById(id);
              }}
              className="nodrag inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-muted"
              title="Ungroup subflow (Ctrl/Cmd+Shift+G)"
              aria-label="Ungroup subflow"
            >
              <Ungroup className="h-3.5 w-3.5" />
            </button>
          )}
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${palette.badgeBg} ${palette.badgeText}`}
          >
            {isCollapsed && data._hiddenCount ? `${data._hiddenCount} steps` : data.stepId}
          </span>
        </div>
      </div>

      {isCollapsed && (
        <div className="px-3 pb-2.5">
          <div className="line-clamp-2 rounded bg-card/90 px-2 py-1 font-mono text-[10px] text-muted-foreground">
            {data.summaryMetric || 'Click › to expand internal actuarial steps'}
          </div>
        </div>
      )}
    </div>
  );
});
