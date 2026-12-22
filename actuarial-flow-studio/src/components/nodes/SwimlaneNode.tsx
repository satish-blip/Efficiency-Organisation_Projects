import { memo } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { ActuarialNode as ActuarialNodeType } from '@/types/flow';
import { DOMAIN_PALETTES } from '@/domain/nodeCatalog';

export const SwimlaneNode = memo(function SwimlaneNode({ data, selected }: NodeProps<ActuarialNodeType>) {
  const palette = DOMAIN_PALETTES[data.domain] ?? DOMAIN_PALETTES.structure;

  return (
    <div
      className={`h-full w-full rounded-xl border-2 transition-colors ${
        selected ? 'ring-2 ring-primary/40' : ''
      }`}
      style={{
        borderColor: palette.accent,
        backgroundColor: `color-mix(in srgb, ${palette.accent} 6%, var(--card))`,
      }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={260}
        minHeight={150}
        lineStyle={{ borderColor: palette.accent }}
        handleStyle={{ width: 9, height: 9, backgroundColor: palette.accent }}
      />
      <div
        className="flex items-center justify-between rounded-t-[10px] border-b px-3 py-1.5"
        style={{
          borderColor: `color-mix(in srgb, ${palette.accent} 30%, transparent)`,
          backgroundColor: `color-mix(in srgb, ${palette.accent} 14%, var(--card))`,
        }}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {data.stepId}
          </span>
          <span className="text-xs font-bold text-foreground">{data.label}</span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Swimlane</span>
      </div>
    </div>
  );
});
