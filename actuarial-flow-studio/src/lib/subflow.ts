import type { ActuarialEdge, ActuarialNode } from '@/types/flow';
import { NODE_CATALOG_MAP } from '@/domain/nodeCatalog';

export const COLLAPSED_SUBFLOW_SIZE = { width: 256, height: 108 };

/**
 * React Flow v12 requires parent container nodes to appear before their children.
 * This topologically sorts nodes while preserving relative order among siblings.
 */
export function sortNodesTopologically(nodes: ActuarialNode[]): ActuarialNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depthCache = new Map<string, number>();

  const getDepth = (id: string, visiting = new Set<string>()): number => {
    if (depthCache.has(id)) return depthCache.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const node = byId.get(id);
    if (!node?.parentId || !byId.has(node.parentId)) {
      depthCache.set(id, 0);
      return 0;
    }
    const d = 1 + getDepth(node.parentId, visiting);
    depthCache.set(id, d);
    return d;
  };

  return nodes
    .map((node, index) => ({ node, index, depth: getDepth(node.id) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)
    .map((entry) => entry.node);
}

/**
 * Returns the canvas-absolute position of any node by summing its ancestor positions.
 */
export function getAbsolutePosition(
  node: ActuarialNode,
  nodeMap: Map<string, ActuarialNode>,
): { x: number; y: number } {
  let x = node.position.x;
  let y = node.position.y;
  let curr = node.parentId ? nodeMap.get(node.parentId) : undefined;
  const seen = new Set<string>([node.id]);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    x += curr.position.x;
    y += curr.position.y;
    curr = curr.parentId ? nodeMap.get(curr.parentId) : undefined;
  }
  return { x, y };
}

/**
 * Returns the rendered width & height of a node (respecting explicit style, measured, or catalog defaults).
 */
export function getNodeDimensions(node: ActuarialNode): { width: number; height: number } {
  const styleW = typeof node.style?.width === 'number' ? node.style.width : undefined;
  const styleH = typeof node.style?.height === 'number' ? node.style.height : undefined;
  const def = NODE_CATALOG_MAP[node.data.kind]?.defaultSize ?? { width: 224, height: 92 };
  return {
    width: styleW ?? node.width ?? node.measured?.width ?? def.width,
    height: styleH ?? node.height ?? node.measured?.height ?? def.height,
  };
}

/**
 * Returns hierarchical breadcrumb path, e.g. "Peril & Base Rating › BI & Collision Sub-Model".
 */
export function getHierarchyBreadcrumb(node: ActuarialNode, nodeMap: Map<string, ActuarialNode>): string {
  const parts: string[] = [];
  let curr = node.parentId ? nodeMap.get(node.parentId) : undefined;
  const seen = new Set<string>([node.id]);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    parts.unshift(curr.data.label);
    curr = curr.parentId ? nodeMap.get(curr.parentId) : undefined;
  }
  return parts.join(' › ');
}

/**
 * Projects the canonical full graph into the visible graph for React Flow or Excel export.
 * - When `forceExpanded` is true, all collapsed subflows are projected as expanded.
 * - Otherwise, descendants of collapsed subflows are hidden, and cross-boundary edges
 *   are cleanly re-routed to the outermost collapsed subflow node (deduplicated).
 */
export function projectVisibleGraph(
  nodes: ActuarialNode[],
  edges: ActuarialEdge[],
  forceExpanded = false,
): { nodes: ActuarialNode[]; edges: ActuarialEdge[] } {
  const sorted = sortNodesTopologically(nodes);
  const byId = new Map(sorted.map((n) => [n.id, n]));

  // Map each node id to its outermost collapsed ancestor subflow id (if any)
  const collapsedAncestorOf = new Map<string, string>();
  const hiddenCountBySubflow = new Map<string, number>();

  if (!forceExpanded) {
    for (const node of sorted) {
      let outermostCollapsed: string | undefined;
      let curr = node.parentId ? byId.get(node.parentId) : undefined;
      const seen = new Set<string>([node.id]);
      while (curr && !seen.has(curr.id)) {
        seen.add(curr.id);
        if (curr.data.kind === 'subflow' && curr.data.collapsed) {
          outermostCollapsed = curr.id;
        }
        curr = curr.parentId ? byId.get(curr.parentId) : undefined;
      }
      if (outermostCollapsed) {
        collapsedAncestorOf.set(node.id, outermostCollapsed);
        hiddenCountBySubflow.set(outermostCollapsed, (hiddenCountBySubflow.get(outermostCollapsed) ?? 0) + 1);
      }
    }
  }

  const visibleNodes: ActuarialNode[] = [];
  for (const node of sorted) {
    if (collapsedAncestorOf.has(node.id)) continue;

    if (node.data.kind === 'subflow' && node.data.collapsed && !forceExpanded) {
      const hiddenCount = hiddenCountBySubflow.get(node.id) ?? 0;
      visibleNodes.push({
        ...node,
        style: {
          ...node.style,
          width: COLLAPSED_SUBFLOW_SIZE.width,
          height: COLLAPSED_SUBFLOW_SIZE.height,
        },
        data: {
          ...node.data,
          _hiddenCount: hiddenCount,
        },
      });
    } else if (node.data.kind === 'subflow' && node.data.collapsed && forceExpanded) {
      const expanded = node.data.expandedSize ?? NODE_CATALOG_MAP.subflow.defaultSize;
      visibleNodes.push({
        ...node,
        style: {
          ...node.style,
          width: expanded.width,
          height: expanded.height,
        },
        data: {
          ...node.data,
          collapsed: false,
          _hiddenCount: 0,
        },
      });
    } else {
      visibleNodes.push(node);
    }
  }

  const visibleEdges: ActuarialEdge[] = [];
  const reroutedMap = new Map<string, ActuarialEdge>();

  for (const edge of edges) {
    const mappedSource = collapsedAncestorOf.get(edge.source) ?? edge.source;
    const mappedTarget = collapsedAncestorOf.get(edge.target) ?? edge.target;

    // Strictly internal to a collapsed subflow -> hide
    if (mappedSource === mappedTarget) continue;

    const wasRerouted = mappedSource !== edge.source || mappedTarget !== edge.target;
    if (!wasRerouted) {
      visibleEdges.push(edge);
      continue;
    }

    const dedupeKey = `${mappedSource}-->${mappedTarget}`;
    const existing = reroutedMap.get(dedupeKey);
    if (existing) {
      const existingLabel = existing.data?.label?.trim();
      const newLabel = edge.data?.label?.trim();
      if (newLabel && existingLabel && !existingLabel.split(' / ').includes(newLabel)) {
        existing.data = { ...existing.data, label: `${existingLabel} / ${newLabel}` };
      } else if (newLabel && !existingLabel) {
        existing.data = { ...existing.data, label: newLabel };
      }
      continue;
    }

    const projectedEdge: ActuarialEdge = {
      ...edge,
      id: `rerouted-${mappedSource}-${mappedTarget}-${edge.id}`,
      source: mappedSource,
      target: mappedTarget,
      data: {
        ...edge.data,
        _rerouted: true,
      },
    };
    reroutedMap.set(dedupeKey, projectedEdge);
    visibleEdges.push(projectedEdge);
  }

  return { nodes: visibleNodes, edges: visibleEdges };
}

/**
 * Groups selected nodes into a new collapsible Subflow container while preserving
 * their absolute positions on the canvas.
 */
export function groupNodesIntoSubflow(
  nodes: ActuarialNode[],
  selectedIds: string[],
  label = 'New Subflow Module',
): { nodes: ActuarialNode[]; subflowId: string } | null {
  const idSet = new Set(selectedIds);
  const targets = nodes.filter((n) => idSet.has(n.id) && n.data.kind !== 'swimlane');
  if (targets.length < 2) return null;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  // Share common parent if all selected nodes share the same parentId
  const commonParentId = targets.every((n) => n.parentId === targets[0].parentId) ? targets[0].parentId : undefined;
  const parentAbs = commonParentId && nodeMap.has(commonParentId)
    ? getAbsolutePosition(nodeMap.get(commonParentId)!, nodeMap)
    : { x: 0, y: 0 };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const absCoords = new Map<string, { x: number; y: number }>();
  for (const n of targets) {
    const abs = getAbsolutePosition(n, nodeMap);
    const dim = getNodeDimensions(n);
    absCoords.set(n.id, abs);
    minX = Math.min(minX, abs.x);
    minY = Math.min(minY, abs.y);
    maxX = Math.max(maxX, abs.x + dim.width);
    maxY = Math.max(maxY, abs.y + dim.height);
  }

  const padTop = 56;
  const padSide = 28;
  const padBottom = 28;
  const subAbsX = minX - padSide;
  const subAbsY = minY - padTop;
  const subW = Math.max(300, maxX - minX + padSide * 2);
  const subH = Math.max(180, maxY - minY + padTop + padBottom);

  const subflowId = `subflow-${Date.now().toString(36)}`;
  const subflowNode: ActuarialNode = {
    id: subflowId,
    type: 'subflow',
    parentId: commonParentId,
    extent: commonParentId ? 'parent' : undefined,
    position: {
      x: Math.round(subAbsX - parentAbs.x),
      y: Math.round(subAbsY - parentAbs.y),
    },
    style: { width: Math.round(subW), height: Math.round(subH) },
    data: {
      kind: 'subflow',
      domain: 'structure',
      stepId: `MOD-${Math.floor(10 + Math.random() * 89)}`,
      label,
      collapsed: false,
      expandedSize: { width: Math.round(subW), height: Math.round(subH) },
    },
  };

  const updated = nodes.map((n) => {
    if (!absCoords.has(n.id)) return n;
    const abs = absCoords.get(n.id)!;
    return {
      ...n,
      parentId: subflowId,
      extent: 'parent' as const,
      position: {
        x: Math.round(abs.x - subAbsX),
        y: Math.round(abs.y - subAbsY),
      },
    };
  });

  return {
    nodes: sortNodesTopologically([...updated, subflowNode]),
    subflowId,
  };
}

/**
 * Ungroups a subflow container, promoting its direct children to the subflow's parent
 * while preserving their exact absolute canvas coordinates.
 */
export function ungroupSubflow(nodes: ActuarialNode[], subflowId: string): ActuarialNode[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const subflow = nodeMap.get(subflowId);
  if (!subflow || subflow.data.kind !== 'subflow') return nodes;

  const grandParentId = subflow.parentId;
  const grandParentAbs = grandParentId && nodeMap.has(grandParentId)
    ? getAbsolutePosition(nodeMap.get(grandParentId)!, nodeMap)
    : { x: 0, y: 0 };

  const next = nodes
    .filter((n) => n.id !== subflowId)
    .map((n) => {
      if (n.parentId !== subflowId) return n;
      const abs = getAbsolutePosition(n, nodeMap);
      return {
        ...n,
        parentId: grandParentId,
        extent: grandParentId ? ('parent' as const) : undefined,
        position: {
          x: Math.round(abs.x - grandParentAbs.x),
          y: Math.round(abs.y - grandParentAbs.y),
        },
      };
    });

  return sortNodesTopologically(next);
}
