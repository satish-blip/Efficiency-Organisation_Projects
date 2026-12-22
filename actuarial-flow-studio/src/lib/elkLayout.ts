import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { ActuarialEdge, ActuarialNode } from '@/types/flow';
import { getNodeDimensions, sortNodesTopologically } from '@/lib/subflow';

const elk = new ELK();

export type LayoutDirection = 'RIGHT' | 'DOWN';

/**
 * Runs compound hierarchical ELK layered layout across swimlanes, subflows, and leaf nodes.
 * Preserves parent-child nesting and updates both container dimensions and relative positions.
 */
export async function applyElkLayout(
  nodes: ActuarialNode[],
  edges: ActuarialEdge[],
  direction: LayoutDirection = 'RIGHT',
): Promise<{ nodes: ActuarialNode[]; edges: ActuarialEdge[] }> {
  const sorted = sortNodesTopologically(nodes);
  const childrenByParent = new Map<string | undefined, ActuarialNode[]>();
  const nodeIds = new Set(sorted.map((n) => n.id));

  for (const node of sorted) {
    const p = node.parentId && nodeIds.has(node.parentId) ? node.parentId : undefined;
    const list = childrenByParent.get(p) ?? [];
    list.push(node);
    childrenByParent.set(p, list);
  }

  const buildElkNode = (node: ActuarialNode): ElkNode => {
    const kids = childrenByParent.get(node.id) ?? [];
    const dim = getNodeDimensions(node);
    const isCollapsedSubflow = node.data.kind === 'subflow' && node.data.collapsed;

    if (kids.length > 0 && !isCollapsedSubflow) {
      return {
        id: node.id,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': direction,
          'elk.padding': '[top=58,left=28,bottom=28,right=28]',
          'elk.spacing.nodeNode': '36',
          'elk.layered.spacing.nodeNodeBetweenLayers': '64',
        },
        children: kids.map(buildElkNode),
      };
    }

    return {
      id: node.id,
      width: Math.max(160, Math.round(dim.width)),
      height: Math.max(76, Math.round(dim.height)),
    };
  };

  const rootChildren = (childrenByParent.get(undefined) ?? []).map(buildElkNode);
  const elkEdges: ElkExtendedEdge[] = edges
    .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target)
    .map((e) => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
    }));

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': '42',
      'elk.layered.spacing.nodeNodeBetweenLayers': '72',
      'elk.spacing.componentComponent': '48',
    },
    children: rootChildren,
    edges: elkEdges,
  };

  const laidOut = await elk.layout(graph);

  const layoutMap = new Map<string, { x: number; y: number; width?: number; height?: number }>();
  const collect = (elkNode: ElkNode) => {
    if (elkNode.id !== 'root') {
      layoutMap.set(elkNode.id, {
        x: Math.round(elkNode.x ?? 0),
        y: Math.round(elkNode.y ?? 0),
        width: elkNode.width ? Math.round(elkNode.width) : undefined,
        height: elkNode.height ? Math.round(elkNode.height) : undefined,
      });
    }
    for (const child of elkNode.children ?? []) {
      collect(child);
    }
  };
  collect(laidOut);

  const updatedNodes = sorted.map((node) => {
    const pos = layoutMap.get(node.id);
    if (!pos) return node;
    const isContainer = node.data.kind === 'swimlane' || node.data.kind === 'subflow';
    const nextStyle = { ...node.style };
    if (isContainer && pos.width && pos.height && !(node.data.kind === 'subflow' && node.data.collapsed)) {
      nextStyle.width = Math.max(260, pos.width);
      nextStyle.height = Math.max(150, pos.height);
    }
    return {
      ...node,
      position: { x: pos.x, y: pos.y },
      style: nextStyle,
      data:
        node.data.kind === 'subflow' && !node.data.collapsed && nextStyle.width && nextStyle.height
          ? {
              ...node.data,
              expandedSize: { width: Number(nextStyle.width), height: Number(nextStyle.height) },
            }
          : node.data,
    };
  });

  return { nodes: sortNodesTopologically(updatedNodes), edges };
}
