import type { ActuarialEdge, ActuarialNode } from '@/types/flow';
import { sortNodesTopologically } from '@/lib/subflow';

export interface ClipboardPayload {
  nodes: ActuarialNode[];
  edges: ActuarialEdge[];
  pasteCount: number;
}

/**
 * Extracts a self-contained clipboard payload for the selected node IDs:
 * - Recursively includes descendants of any selected container (swimlane/subflow).
 * - Includes all edges whose source AND target are within the copied set.
 */
export function buildClipboardPayload(
  allNodes: ActuarialNode[],
  allEdges: ActuarialEdge[],
  selectedIds: string[],
): ClipboardPayload | null {
  const idSet = new Set(selectedIds);
  if (idSet.size === 0) return null;

  let added = true;
  while (added) {
    added = false;
    for (const n of allNodes) {
      if (n.parentId && idSet.has(n.parentId) && !idSet.has(n.id)) {
        idSet.add(n.id);
        added = true;
      }
    }
  }

  const copiedNodes = sortNodesTopologically(allNodes.filter((n) => idSet.has(n.id))).map((n) =>
    structuredClone(n),
  );
  const copiedEdges = allEdges
    .filter((e) => idSet.has(e.source) && idSet.has(e.target))
    .map((e) => structuredClone(e));

  return {
    nodes: copiedNodes,
    edges: copiedEdges,
    pasteCount: 0,
  };
}

/**
 * Materializes a clipboard payload into new nodes & edges with fresh IDs, remapped parentIds
 * and edge endpoints, and a cascade offset applied only to top-level copied nodes.
 */
export function materializeClipboardPaste(
  existingNodes: ActuarialNode[],
  payload: ClipboardPayload,
  offsetPx: number,
): { newNodes: ActuarialNode[]; newEdges: ActuarialEdge[] } {
  const existingIds = new Set(existingNodes.map((n) => n.id));
  const copiedIdSet = new Set(payload.nodes.map((n) => n.id));
  const idMap = new Map<string, string>();
  const stamp = Date.now().toString(36);

  payload.nodes.forEach((n, idx) => {
    idMap.set(n.id, `${n.data.kind}-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`);
  });

  const newNodes: ActuarialNode[] = payload.nodes.map((n) => {
    const newId = idMap.get(n.id)!;
    const parentInCopied = Boolean(n.parentId && copiedIdSet.has(n.parentId));
    const remappedParentId = parentInCopied
      ? idMap.get(n.parentId!)
      : n.parentId && existingIds.has(n.parentId)
        ? n.parentId
        : undefined;

    const dx = parentInCopied ? 0 : offsetPx;
    const dy = parentInCopied ? 0 : offsetPx;

    return {
      ...structuredClone(n),
      id: newId,
      parentId: remappedParentId,
      extent: remappedParentId ? ('parent' as const) : undefined,
      selected: true,
      position: {
        x: Math.round(n.position.x + dx),
        y: Math.round(n.position.y + dy),
      },
      data: {
        ...structuredClone(n.data),
        stepId: `${n.data.stepId}c`,
      },
    };
  });

  const newEdges: ActuarialEdge[] = payload.edges.map((e, idx) => ({
    ...structuredClone(e),
    id: `e-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    source: idMap.get(e.source) ?? e.source,
    target: idMap.get(e.target) ?? e.target,
    selected: false,
  }));

  return { newNodes: sortNodesTopologically(newNodes), newEdges };
}
