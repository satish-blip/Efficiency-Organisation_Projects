import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  type EdgeProps,
} from '@xyflow/react';
import type { ActuarialEdge as ActuarialEdgeType } from '@/types/flow';

export const ActuarialEdge = memo(function ActuarialEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd,
}: EdgeProps<ActuarialEdgeType>) {
  const edgeStyle = data?.edgeStyle ?? 'smoothstep';
  const [edgePath, labelX, labelY] =
    edgeStyle === 'straight'
      ? getStraightPath({ sourceX, sourceY, targetX, targetY })
      : edgeStyle === 'bezier'
        ? getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
        : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10 });

  const emphasis = data?.emphasis ?? 'default';
  const strokeColor = selected
    ? 'var(--primary)'
    : emphasis === 'primary'
      ? '#1d4ed8'
      : emphasis === 'ceded'
        ? '#d97706'
        : emphasis === 'warning'
          ? '#dc2626'
          : '#64748b';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.6 : emphasis === 'primary' ? 2.2 : 1.8,
          strokeDasharray: data?.dashed ? '6 4' : undefined,
        }}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className={`nodrag nopan rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-xs ${
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground'
            }`}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
