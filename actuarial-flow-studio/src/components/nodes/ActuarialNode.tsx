import { memo } from 'react';
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import type { ActuarialNode as ActuarialNodeType } from '@/types/flow';
import { DOMAIN_PALETTES, NODE_CATALOG_MAP, formatNodeLogicSummary } from '@/domain/nodeCatalog';

export const ActuarialNode = memo(function ActuarialNode({ data, selected }: NodeProps<ActuarialNodeType>) {
  const palette = DOMAIN_PALETTES[data.domain] ?? DOMAIN_PALETTES.structure;
  const catalog = NODE_CATALOG_MAP[data.kind];
  const shape = data.customShape ?? catalog?.shape ?? 'rect';
  const accent = data.accentColor || palette.accent;
  const displayTag = data.customTag?.trim() || catalog?.shortTag || data.kind;
  const hasCustomFields = Boolean(data.customFields && data.customFields.length > 0);
  const summary = formatNodeLogicSummary(hasCustomFields ? { ...data, customFields: undefined } : data);

  const shapeRadius =
    shape === 'pill'
      ? 'rounded-full'
      : shape === 'diamond'
        ? 'rounded-xl ring-1 ring-inset'
        : 'rounded-xl';

  const isDoubleBorder = shape === 'double-border';
  const isDashed = data.borderStyle === 'dashed' || shape === 'callout';

  return (
    <div
      className={`relative h-full w-full select-none bg-card text-card-foreground shadow-sm transition-shadow ${shapeRadius} ${
        selected ? 'ring-2 ring-primary shadow-md' : 'hover:shadow-md'
      }`}
      style={{
        borderWidth: 2,
        borderStyle: isDashed ? 'dashed' : 'solid',
        borderColor: selected ? 'var(--primary)' : accent,
      }}
    >
      {data.kind === 'custom-blank' && (
        <NodeResizer
          isVisible={selected}
          minWidth={160}
          minHeight={72}
          lineStyle={{ borderColor: accent }}
          handleStyle={{ width: 8, height: 8, backgroundColor: accent }}
        />
      )}

      {/* Double-border accent bars for Factor Tables, Reinsurance Treaties & Custom Double-Border */}
      {isDoubleBorder && (
        <>
          <div
            className="pointer-events-none absolute inset-y-0 left-1.5 w-0.5 opacity-60"
            style={{ backgroundColor: accent }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-1.5 w-0.5 opacity-60"
            style={{ backgroundColor: accent }}
          />
        </>
      )}

      {/* Cylinder cap cue for Source Datasets & Custom Cylinder */}
      {shape === 'cylinder' && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5 rounded-t-[10px]"
          style={{ backgroundColor: accent }}
        />
      )}

      <Handle type="target" position={Position.Left} id="left" />
      <Handle type="target" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="source" position={Position.Bottom} id="bottom" />

      <div className={`flex h-full flex-col justify-center gap-1 ${isDoubleBorder ? 'px-4 py-2' : 'px-3 py-2'}`}>
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${palette.badgeBg} ${palette.badgeText}`}
          >
            {data.stepId}
          </span>
          <span className="truncate font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {displayTag}
          </span>
        </div>

        <div className="line-clamp-2 text-[12.5px] font-bold leading-snug text-foreground">{data.label}</div>

        {summary && (
          <div className="line-clamp-2 rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] leading-tight text-muted-foreground">
            {summary}
          </div>
        )}

        {/* Inline Custom Characteristics preview for Blank / Custom Nodes */}
        {hasCustomFields && (
          <div className="mt-0.5 overflow-hidden rounded border border-border/80 bg-background/80 text-[9.5px]">
            {data.customFields!.slice(0, 4).map((field) => (
              <div
                key={field.id}
                className="flex items-center justify-between gap-2 border-b border-border/50 px-1.5 py-0.5 last:border-b-0"
              >
                <span className="truncate text-muted-foreground">{field.key || 'Field'}</span>
                <span className="truncate font-mono font-semibold text-foreground">{field.value || '—'}</span>
              </div>
            ))}
          </div>
        )}

        {/* Inline Factor Table preview for Pricing Factor Tables */}
        {data.kind === 'factor-table' && data.factorRows && data.factorRows.length > 0 && (
          <div className="mt-0.5 overflow-hidden rounded border border-border/80 bg-background/80 text-[9.5px]">
            {data.factorRows.slice(0, 3).map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-2 border-b border-border/50 px-1.5 py-0.5 last:border-b-0"
              >
                <span className="truncate text-muted-foreground">{row.key}</span>
                <span className="font-mono font-semibold text-foreground">{row.factor}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
