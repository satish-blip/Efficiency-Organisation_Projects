import { create } from 'zustand';
import { temporal } from 'zundo';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import type {
  ActuarialDomain,
  ActuarialEdge,
  ActuarialEdgeData,
  ActuarialNode,
  ActuarialNodeData,
  ActuarialNodeKind,
  DiagramMeta,
  FlowDiagram,
} from '@/types/flow';
import { NODE_CATALOG_MAP } from '@/domain/nodeCatalog';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import {
  getAbsolutePosition,
  getNodeDimensions,
  groupNodesIntoSubflow,
  sortNodesTopologically,
  ungroupSubflow,
} from '@/lib/subflow';
import { applyElkLayout, type LayoutDirection } from '@/lib/elkLayout';
import { deleteDiagramFromDb, loadAllDiagrams, saveDiagramToDb } from '@/lib/db';
import { buildClipboardPayload, materializeClipboardPaste, type ClipboardPayload } from '@/lib/clipboard';

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave(get: () => FlowStoreState) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const s = get();
    const updatedAt = new Date().toISOString();
    const diagram: FlowDiagram = {
      ...s.meta,
      schemaVersion: 1,
      updatedAt,
      nodes: s.nodes,
      edges: s.edges,
    };
    void saveDiagramToDb(diagram);
  }, 400);
}

export interface FlowStoreState {
  initialized: boolean;
  diagrams: DiagramMeta[];
  meta: DiagramMeta;
  nodes: ActuarialNode[];
  edges: ActuarialEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  snapToGrid: boolean;
  toast: string | null;
  clipboard: ClipboardPayload | null;

  init: () => Promise<void>;
  setToast: (msg: string | null) => void;
  setSnapToGrid: (v: boolean) => void;
  setSelection: (nodeId: string | null, edgeId: string | null) => void;

  onNodesChange: (changes: NodeChange<ActuarialNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<ActuarialEdge>[]) => void;
  onConnect: (connection: Connection) => void;

  addNode: (kind: ActuarialNodeKind, position: { x: number; y: number }, parentId?: string) => void;
  updateNodeData: (id: string, patch: Partial<ActuarialNodeData>) => void;
  updateEdgeData: (id: string, patch: Partial<ActuarialEdgeData>) => void;
  updateDiagramMeta: (patch: Partial<DiagramMeta>) => void;
  deleteSelected: () => void;
  copySelected: () => void;
  cutSelected: () => void;
  pasteClipboard: () => void;
  duplicateSelected: () => void;
  selectAllNodes: () => void;
  clearSelection: () => void;
  nudgeSelected: (dx: number, dy: number) => void;

  toggleSubflowCollapse: (id: string) => void;
  setAllSubflowsCollapsed: (collapsed: boolean) => void;
  groupSelectedIntoSubflow: () => void;
  ungroupSubflowById: (id: string) => void;
  alignSelected: (mode: 'left' | 'center' | 'top') => void;
  reparentNodeOnDrop: (nodeId: string) => void;

  runAutoLayout: (direction: LayoutDirection) => Promise<void>;

  switchDiagram: (id: string) => Promise<void>;
  createBlankDiagram: (name: string, domain: ActuarialDomain) => Promise<void>;
  loadTemplate: (templateId: string) => Promise<void>;
  duplicateCurrentDiagram: () => Promise<void>;
  deleteDiagram: (id: string) => Promise<void>;
  importDiagramJson: (jsonText: string) => Promise<boolean>;
  getCurrentDiagram: () => FlowDiagram;
}

const DEFAULT_TEMPLATE = structuredClone(ACTUARIAL_TEMPLATES[0]);

export const useFlowStore = create<FlowStoreState>()(
  temporal(
    (set, get) => ({
      initialized: false,
      diagrams: ACTUARIAL_TEMPLATES.map(({ nodes: _n, edges: _e, schemaVersion: _s, ...meta }) => meta),
      meta: {
        id: DEFAULT_TEMPLATE.id,
        name: DEFAULT_TEMPLATE.name,
        domain: DEFAULT_TEMPLATE.domain,
        version: DEFAULT_TEMPLATE.version,
        author: DEFAULT_TEMPLATE.author,
        description: DEFAULT_TEMPLATE.description,
        updatedAt: DEFAULT_TEMPLATE.updatedAt,
        isTemplate: DEFAULT_TEMPLATE.isTemplate,
      },
      nodes: DEFAULT_TEMPLATE.nodes,
      edges: DEFAULT_TEMPLATE.edges,
      selectedNodeId: null,
      selectedEdgeId: null,
      snapToGrid: true,
      toast: null,
      clipboard: null,

      init: async () => {
        if (get().initialized) return;
        const all = await loadAllDiagrams();
        const first = all[0] ?? structuredClone(ACTUARIAL_TEMPLATES[0]);
        set({
          initialized: true,
          diagrams: all.map(({ nodes: _n, edges: _e, schemaVersion: _s, ...m }) => m),
          meta: {
            id: first.id,
            name: first.name,
            domain: first.domain,
            version: first.version,
            author: first.author,
            description: first.description,
            updatedAt: first.updatedAt,
            isTemplate: first.isTemplate,
          },
          nodes: sortNodesTopologically(first.nodes),
          edges: first.edges,
        });
      },

      setToast: (toast) => set({ toast }),
      setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
      setSelection: (selectedNodeId, selectedEdgeId) => set({ selectedNodeId, selectedEdgeId }),

      onNodesChange: (changes) => {
        const nextNodes = applyNodeChanges(changes, get().nodes);
        set({ nodes: sortNodesTopologically(nextNodes) });
        scheduleSave(get);
      },

      onEdgesChange: (changes) => {
        set({ edges: applyEdgeChanges(changes, get().edges) });
        scheduleSave(get);
      },

      onConnect: (connection) => {
        const newEdge: ActuarialEdge = {
          ...connection,
          id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          source: connection.source,
          target: connection.target,
          type: 'actuarial',
          data: { edgeStyle: 'smoothstep', dashed: false, emphasis: 'default' },
        };
        set({ edges: addEdge(newEdge, get().edges) });
        scheduleSave(get);
      },

      addNode: (kind, position, parentId) => {
        const entry = NODE_CATALOG_MAP[kind];
        const count = get().nodes.filter((n) => n.data.kind === kind).length + 1;
        const id = `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
        const nodeType = kind === 'swimlane' ? 'swimlane' : kind === 'subflow' ? 'subflow' : 'actuarial';
        const newNode: ActuarialNode = {
          id,
          type: nodeType,
          parentId,
          extent: parentId ? 'parent' : undefined,
          position: { x: Math.round(position.x), y: Math.round(position.y) },
          style: { width: entry.defaultSize.width, height: entry.defaultSize.height },
          data: {
            kind,
            domain: entry.domain,
            stepId: `${entry.stepPrefix}-${count * 10}`,
            label: entry.title,
            ...(entry.defaultData ? structuredClone(entry.defaultData) : {}),
          },
        };
        set({
          nodes: sortNodesTopologically([...get().nodes, newNode]),
          selectedNodeId: id,
          selectedEdgeId: null,
        });
        scheduleSave(get);
      },

      updateNodeData: (id, patch) => {
        set({
          nodes: get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
        });
        scheduleSave(get);
      },

      updateEdgeData: (id, patch) => {
        set({
          edges: get().edges.map((e) => (e.id === id ? { ...e, data: { ...e.data, ...patch } } : e)),
        });
        scheduleSave(get);
      },

      updateDiagramMeta: (patch) => {
        const nextMeta = { ...get().meta, ...patch, updatedAt: new Date().toISOString() };
        set({
          meta: nextMeta,
          diagrams: get().diagrams.map((d) => (d.id === nextMeta.id ? nextMeta : d)),
        });
        scheduleSave(get);
      },

      deleteSelected: () => {
        const { nodes, edges, selectedNodeId, selectedEdgeId } = get();
        const selectedIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
        if (selectedNodeId) selectedIds.add(selectedNodeId);

        // Also remove descendants of deleted containers
        let added = true;
        while (added) {
          added = false;
          for (const n of nodes) {
            if (n.parentId && selectedIds.has(n.parentId) && !selectedIds.has(n.id)) {
              selectedIds.add(n.id);
              added = true;
            }
          }
        }

        const selectedEdgeIds = new Set(edges.filter((e) => e.selected).map((e) => e.id));
        if (selectedEdgeId) selectedEdgeIds.add(selectedEdgeId);

        set({
          nodes: nodes.filter((n) => !selectedIds.has(n.id)),
          edges: edges.filter(
            (e) => !selectedEdgeIds.has(e.id) && !selectedIds.has(e.source) && !selectedIds.has(e.target),
          ),
          selectedNodeId: null,
          selectedEdgeId: null,
        });
        scheduleSave(get);
      },

      copySelected: () => {
        const { nodes, edges, selectedNodeId } = get();
        const selIds = nodes.filter((n) => n.selected).map((n) => n.id);
        if (selIds.length === 0 && selectedNodeId) selIds.push(selectedNodeId);
        const payload = buildClipboardPayload(nodes, edges, selIds);
        if (!payload) return;
        set({ clipboard: payload, toast: `Copied ${payload.nodes.length} node${payload.nodes.length > 1 ? 's' : ''}.` });
      },

      cutSelected: () => {
        const { nodes, selectedNodeId } = get();
        const hasSel = nodes.some((n) => n.selected) || Boolean(selectedNodeId);
        if (!hasSel) return;
        get().copySelected();
        get().deleteSelected();
        set({ toast: 'Cut selection to clipboard.' });
      },

      pasteClipboard: () => {
        const { clipboard, nodes, edges } = get();
        if (!clipboard || clipboard.nodes.length === 0) return;
        const nextCount = clipboard.pasteCount + 1;
        const { newNodes, newEdges } = materializeClipboardPaste(nodes, clipboard, nextCount * 36);
        const deselected = nodes.map((n) => (n.selected ? { ...n, selected: false } : n));
        set({
          clipboard: { ...clipboard, pasteCount: nextCount },
          nodes: sortNodesTopologically([...deselected, ...newNodes]),
          edges: [...edges, ...newEdges],
          selectedNodeId: newNodes.length === 1 ? newNodes[0].id : null,
          selectedEdgeId: null,
          toast: `Pasted ${newNodes.length} node${newNodes.length > 1 ? 's' : ''}.`,
        });
        scheduleSave(get);
      },

      duplicateSelected: () => {
        const { nodes, edges, selectedNodeId } = get();
        const selIds = nodes.filter((n) => n.selected).map((n) => n.id);
        if (selIds.length === 0 && selectedNodeId) selIds.push(selectedNodeId);
        const payload = buildClipboardPayload(nodes, edges, selIds);
        if (!payload) return;
        const { newNodes, newEdges } = materializeClipboardPaste(nodes, payload, 36);
        const deselected = nodes.map((n) => (n.selected ? { ...n, selected: false } : n));
        set({
          nodes: sortNodesTopologically([...deselected, ...newNodes]),
          edges: [...edges, ...newEdges],
          selectedNodeId: newNodes.length === 1 ? newNodes[0].id : null,
          selectedEdgeId: null,
          toast: `Duplicated ${newNodes.length} node${newNodes.length > 1 ? 's' : ''}.`,
        });
        scheduleSave(get);
      },

      selectAllNodes: () => {
        set({
          nodes: get().nodes.map((n) => ({ ...n, selected: true })),
          selectedNodeId: null,
          selectedEdgeId: null,
        });
      },

      clearSelection: () => {
        set({
          nodes: get().nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
          edges: get().edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
          selectedNodeId: null,
          selectedEdgeId: null,
        });
      },

      nudgeSelected: (dx, dy) => {
        const { nodes, selectedNodeId } = get();
        const selectedSet = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
        if (selectedSet.size === 0 && selectedNodeId) selectedSet.add(selectedNodeId);
        if (selectedSet.size === 0) return;

        const nodeMap = new Map(nodes.map((n) => [n.id, n]));
        const hasSelectedAncestor = (id: string): boolean => {
          let curr = nodeMap.get(id)?.parentId;
          while (curr) {
            if (selectedSet.has(curr)) return true;
            curr = nodeMap.get(curr)?.parentId;
          }
          return false;
        };

        set({
          nodes: nodes.map((n) => {
            if (!selectedSet.has(n.id) || hasSelectedAncestor(n.id)) return n;
            return {
              ...n,
              position: { x: Math.round(n.position.x + dx), y: Math.round(n.position.y + dy) },
            };
          }),
        });
        scheduleSave(get);
      },

      toggleSubflowCollapse: (id) => {
        set({
          nodes: get().nodes.map((n) => {
            if (n.id !== id || n.data.kind !== 'subflow') return n;
            const willCollapse = !n.data.collapsed;
            const currentSize = getNodeDimensions(n);
            return {
              ...n,
              style: willCollapse
                ? n.style
                : {
                    ...n.style,
                    width: n.data.expandedSize?.width ?? currentSize.width,
                    height: n.data.expandedSize?.height ?? currentSize.height,
                  },
              data: {
                ...n.data,
                collapsed: willCollapse,
                expandedSize: willCollapse ? currentSize : n.data.expandedSize ?? currentSize,
              },
            };
          }),
        });
        scheduleSave(get);
      },

      setAllSubflowsCollapsed: (collapsed) => {
        set({
          nodes: get().nodes.map((n) => {
            if (n.data.kind !== 'subflow') return n;
            const currentSize = getNodeDimensions(n);
            return {
              ...n,
              style: collapsed
                ? n.style
                : {
                    ...n.style,
                    width: n.data.expandedSize?.width ?? currentSize.width,
                    height: n.data.expandedSize?.height ?? currentSize.height,
                  },
              data: {
                ...n.data,
                collapsed,
                expandedSize: collapsed ? (n.data.collapsed ? n.data.expandedSize : currentSize) : n.data.expandedSize,
              },
            };
          }),
        });
        scheduleSave(get);
      },

      groupSelectedIntoSubflow: () => {
        const selectedIds = get().nodes.filter((n) => n.selected).map((n) => n.id);
        const result = groupNodesIntoSubflow(get().nodes, selectedIds, 'Subflow Module');
        if (!result) {
          set({ toast: 'Select at least 2 nodes to group into a subflow.' });
          return;
        }
        set({
          nodes: result.nodes.map((n) => ({ ...n, selected: n.id === result.subflowId })),
          selectedNodeId: result.subflowId,
          toast: 'Grouped selection into collapsible subflow.',
        });
        scheduleSave(get);
      },

      ungroupSubflowById: (id) => {
        set({
          nodes: ungroupSubflow(get().nodes, id),
          selectedNodeId: null,
          toast: 'Ungrouped subflow.',
        });
        scheduleSave(get);
      },

      alignSelected: (mode) => {
        const selected = get().nodes.filter((n) => n.selected);
        if (selected.length < 2) return;
        const selectedIds = new Set(selected.map((n) => n.id));
        const minX = Math.min(...selected.map((n) => n.position.x));
        const minY = Math.min(...selected.map((n) => n.position.y));
        const avgCenterX =
          selected.reduce((sum, n) => sum + n.position.x + getNodeDimensions(n).width / 2, 0) / selected.length;

        set({
          nodes: get().nodes.map((n) => {
            if (!selectedIds.has(n.id)) return n;
            const dim = getNodeDimensions(n);
            if (mode === 'left') return { ...n, position: { ...n.position, x: Math.round(minX) } };
            if (mode === 'center')
              return { ...n, position: { ...n.position, x: Math.round(avgCenterX - dim.width / 2) } };
            return { ...n, position: { ...n.position, y: Math.round(minY) } };
          }),
        });
        scheduleSave(get);
      },

      reparentNodeOnDrop: (nodeId) => {
        const nodes = get().nodes;
        const nodeMap = new Map(nodes.map((n) => [n.id, n]));
        const dragged = nodeMap.get(nodeId);
        if (!dragged || dragged.data.kind === 'swimlane') return;

        const abs = getAbsolutePosition(dragged, nodeMap);
        const dim = getNodeDimensions(dragged);
        const cx = abs.x + dim.width / 2;
        const cy = abs.y + dim.height / 2;

        // Find deepest container (subflow preferred over swimlane) containing node center
        const containers = nodes
          .filter(
            (c) =>
              c.id !== nodeId &&
              (c.data.kind === 'subflow' || c.data.kind === 'swimlane') &&
              !(c.data.kind === 'subflow' && c.data.collapsed) &&
              !(dragged.data.kind === 'subflow' && c.parentId === dragged.id),
          )
          .sort((a, b) => (a.data.kind === 'subflow' ? -1 : 1) - (b.data.kind === 'subflow' ? -1 : 1));

        let targetContainer: ActuarialNode | undefined;
        for (const c of containers) {
          const cAbs = getAbsolutePosition(c, nodeMap);
          const cDim = getNodeDimensions(c);
          if (cx >= cAbs.x && cx <= cAbs.x + cDim.width && cy >= cAbs.y && cy <= cAbs.y + cDim.height) {
            targetContainer = c;
            break;
          }
        }

        const newParentId = targetContainer?.id;
        if (newParentId === dragged.parentId) return;

        const targetAbs = targetContainer ? getAbsolutePosition(targetContainer, nodeMap) : { x: 0, y: 0 };
        const updated = nodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                parentId: newParentId,
                extent: newParentId ? ('parent' as const) : undefined,
                position: {
                  x: Math.max(12, Math.round(abs.x - targetAbs.x)),
                  y: Math.max(44, Math.round(abs.y - targetAbs.y)),
                },
              }
            : n,
        );
        set({ nodes: sortNodesTopologically(updated) });
        scheduleSave(get);
      },

      runAutoLayout: async (direction) => {
        const { nodes, edges } = get();
        const laidOut = await applyElkLayout(nodes, edges, direction);
        set({
          nodes: laidOut.nodes,
          edges: laidOut.edges,
          toast: `Applied ${direction === 'RIGHT' ? 'Left-to-Right' : 'Top-to-Bottom'} ELK layout.`,
        });
        scheduleSave(get);
      },

      switchDiagram: async (id) => {
        const all = await loadAllDiagrams();
        const found = all.find((d) => d.id === id);
        if (!found) return;
        set({
          meta: {
            id: found.id,
            name: found.name,
            domain: found.domain,
            version: found.version,
            author: found.author,
            description: found.description,
            updatedAt: found.updatedAt,
            isTemplate: found.isTemplate,
          },
          nodes: sortNodesTopologically(found.nodes),
          edges: found.edges,
          selectedNodeId: null,
          selectedEdgeId: null,
        });
      },

      createBlankDiagram: async (name, domain) => {
        const now = new Date().toISOString();
        const id = `diag-${Date.now().toString(36)}`;
        const blank: FlowDiagram = {
          schemaVersion: 1,
          id,
          name: name.trim() || 'Untitled Actuarial Flow',
          domain,
          version: '1.0',
          author: 'Actuary',
          description: '',
          updatedAt: now,
          nodes: [],
          edges: [],
        };
        await saveDiagramToDb(blank);
        const { nodes: _n, edges: _e, schemaVersion: _s, ...meta } = blank;
        set({
          diagrams: [meta, ...get().diagrams],
          meta,
          nodes: [],
          edges: [],
          selectedNodeId: null,
          selectedEdgeId: null,
          toast: `Created "${meta.name}".`,
        });
      },

      loadTemplate: async (templateId) => {
        const tpl = ACTUARIAL_TEMPLATES.find((t) => t.id === templateId);
        if (!tpl) return;
        const copy: FlowDiagram = {
          ...structuredClone(tpl),
          id: `diag-${Date.now().toString(36)}`,
          name: `${tpl.name}`,
          updatedAt: new Date().toISOString(),
          isTemplate: false,
        };
        await saveDiagramToDb(copy);
        const { nodes: _n, edges: _e, schemaVersion: _s, ...meta } = copy;
        set({
          diagrams: [meta, ...get().diagrams],
          meta,
          nodes: sortNodesTopologically(copy.nodes),
          edges: copy.edges,
          selectedNodeId: null,
          selectedEdgeId: null,
          toast: `Loaded template "${tpl.name}".`,
        });
      },

      duplicateCurrentDiagram: async () => {
        const curr = get().getCurrentDiagram();
        const copy: FlowDiagram = {
          ...structuredClone(curr),
          id: `diag-${Date.now().toString(36)}`,
          name: `${curr.name} (Copy)`,
          updatedAt: new Date().toISOString(),
          isTemplate: false,
        };
        await saveDiagramToDb(copy);
        const { nodes: _n, edges: _e, schemaVersion: _s, ...meta } = copy;
        set({
          diagrams: [meta, ...get().diagrams],
          meta,
          nodes: copy.nodes,
          edges: copy.edges,
          toast: `Duplicated as "${meta.name}".`,
        });
      },

      deleteDiagram: async (id) => {
        await deleteDiagramFromDb(id);
        const remaining = get().diagrams.filter((d) => d.id !== id);
        if (remaining.length === 0) {
          await get().loadTemplate(ACTUARIAL_TEMPLATES[0].id);
          return;
        }
        set({ diagrams: remaining });
        if (get().meta.id === id) {
          await get().switchDiagram(remaining[0].id);
        }
      },

      importDiagramJson: async (jsonText) => {
        try {
          const parsed = JSON.parse(jsonText) as Partial<FlowDiagram>;
          if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return false;
          const imported: FlowDiagram = {
            schemaVersion: 1,
            id: `diag-${Date.now().toString(36)}`,
            name: parsed.name || 'Imported Flowchart',
            domain: parsed.domain || 'pricing',
            version: parsed.version || '1.0',
            author: parsed.author || 'Actuary',
            description: parsed.description || '',
            updatedAt: new Date().toISOString(),
            nodes: sortNodesTopologically(parsed.nodes),
            edges: parsed.edges,
          };
          await saveDiagramToDb(imported);
          const { nodes: _n, edges: _e, schemaVersion: _s, ...meta } = imported;
          set({
            diagrams: [meta, ...get().diagrams],
            meta,
            nodes: imported.nodes,
            edges: imported.edges,
            selectedNodeId: null,
            selectedEdgeId: null,
            toast: `Imported "${meta.name}".`,
          });
          return true;
        } catch {
          return false;
        }
      },

      getCurrentDiagram: () => {
        const s = get();
        return {
          ...s.meta,
          schemaVersion: 1,
          nodes: s.nodes,
          edges: s.edges,
        };
      },
    }),
    {
      limit: 50,
      partialize: (state) => ({ nodes: state.nodes, edges: state.edges }),
    },
  ),
);
