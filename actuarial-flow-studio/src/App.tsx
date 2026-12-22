import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type OnSelectionChangeParams,
} from '@xyflow/react';
import { useFlowStore } from '@/store/useFlowStore';
import { projectVisibleGraph } from '@/lib/subflow';
import type { ActuarialNodeKind } from '@/types/flow';
import { ActuarialNode } from '@/components/nodes/ActuarialNode';
import { SwimlaneNode } from '@/components/nodes/SwimlaneNode';
import { SubflowNode } from '@/components/nodes/SubflowNode';
import { ActuarialEdge } from '@/components/edges/ActuarialEdge';
import { TopBar } from '@/components/TopBar';
import { NodePalette } from '@/components/NodePalette';
import { InspectorPanel } from '@/components/InspectorPanel';
import { SelectionBar } from '@/components/SelectionBar';
import { ExportModal } from '@/components/ExportModal';
import { TemplatesModal } from '@/components/TemplatesModal';
import { HelpModal } from '@/components/HelpModal';
import { exportDiagramToXlsx, triggerFileDownload } from '@/export/excelExporter';
import { toDownloadFilename } from '@/export/filename';

const NODE_TYPES = {
  actuarial: ActuarialNode,
  swimlane: SwimlaneNode,
  subflow: SubflowNode,
};

const EDGE_TYPES = {
  actuarial: ActuarialEdge,
};

const DEFAULT_EDGE_OPTIONS = {
  type: 'actuarial',
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
};

function StudioCanvas() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const init = useFlowStore((s) => s.init);
  const metaName = useFlowStore((s) => s.meta.name);
  const nodes = useFlowStore((s) => s.nodes);
  const edges = useFlowStore((s) => s.edges);
  const snapToGrid = useFlowStore((s) => s.snapToGrid);
  const toast = useFlowStore((s) => s.toast);
  const setToast = useFlowStore((s) => s.setToast);
  const onNodesChange = useFlowStore((s) => s.onNodesChange);
  const onEdgesChange = useFlowStore((s) => s.onEdgesChange);
  const onConnect = useFlowStore((s) => s.onConnect);
  const addNode = useFlowStore((s) => s.addNode);
  const setSelection = useFlowStore((s) => s.setSelection);
  const reparentNodeOnDrop = useFlowStore((s) => s.reparentNodeOnDrop);
  const groupSelectedIntoSubflow = useFlowStore((s) => s.groupSelectedIntoSubflow);
  const ungroupSubflowById = useFlowStore((s) => s.ungroupSubflowById);
  const deleteSelected = useFlowStore((s) => s.deleteSelected);
  const copySelected = useFlowStore((s) => s.copySelected);
  const cutSelected = useFlowStore((s) => s.cutSelected);
  const pasteClipboard = useFlowStore((s) => s.pasteClipboard);
  const duplicateSelected = useFlowStore((s) => s.duplicateSelected);
  const selectAllNodes = useFlowStore((s) => s.selectAllNodes);
  const clearSelection = useFlowStore((s) => s.clearSelection);
  const nudgeSelected = useFlowStore((s) => s.nudgeSelected);
  const runAutoLayout = useFlowStore((s) => s.runAutoLayout);
  const selectedNodeId = useFlowStore((s) => s.selectedNodeId);
  const getCurrentDiagram = useFlowStore((s) => s.getCurrentDiagram);

  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    document.title = `${metaName} · Actuarial Flow Studio`;
  }, [metaName]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast, setToast]);

  // Global keyboard shortcuts (Windows Ctrl + macOS Cmd)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (helpOpen) setHelpOpen(false);
        else if (exportOpen) setExportOpen(false);
        else if (templatesOpen) setTemplatesOpen(false);
        else clearSelection();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) useFlowStore.temporal.getState().redo();
        else useFlowStore.temporal.getState().undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        useFlowStore.temporal.getState().redo();
      } else if (mod && key === 'c') {
        e.preventDefault();
        copySelected();
      } else if (mod && key === 'x') {
        e.preventDefault();
        cutSelected();
      } else if (mod && key === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (mod && key === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if (mod && key === 'a') {
        e.preventDefault();
        selectAllNodes();
      } else if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey && selectedNodeId) {
          ungroupSubflowById(selectedNodeId);
        } else {
          groupSelectedIntoSubflow();
        }
      } else if (mod && e.shiftKey && key === 'l') {
        e.preventDefault();
        void runAutoLayout('RIGHT');
      } else if (mod && key === 'e') {
        e.preventDefault();
        setExportOpen(true);
      } else if ((mod && key === '0') || (!mod && !e.altKey && key === 'f')) {
        e.preventDefault();
        void fitView({ padding: 0.14, duration: 200 });
      } else if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      } else if (!mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const hasSel = useFlowStore.getState().nodes.some((n) => n.selected) || Boolean(selectedNodeId);
        if (!hasSel) return;
        e.preventDefault();
        const step = e.shiftKey ? 36 : 12;
        if (e.key === 'ArrowUp') nudgeSelected(0, -step);
        else if (e.key === 'ArrowDown') nudgeSelected(0, step);
        else if (e.key === 'ArrowLeft') nudgeSelected(-step, 0);
        else if (e.key === 'ArrowRight') nudgeSelected(step, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    helpOpen,
    exportOpen,
    templatesOpen,
    selectedNodeId,
    clearSelection,
    copySelected,
    cutSelected,
    pasteClipboard,
    duplicateSelected,
    selectAllNodes,
    groupSelectedIntoSubflow,
    ungroupSubflowById,
    runAutoLayout,
    fitView,
    deleteSelected,
    nudgeSelected,
  ]);

  const projected = useMemo(() => projectVisibleGraph(nodes, edges, false), [nodes, edges]);

  const handleSelectionChange = useCallback(
    ({ nodes: selNodes, edges: selEdges }: OnSelectionChangeParams) => {
      if (selNodes.length === 1) setSelection(selNodes[0].id, null);
      else if (selEdges.length === 1) setSelection(null, selEdges[0].id);
      else setSelection(null, null);
    },
    [setSelection],
  );

  const handleAddNodeClick = useCallback(
    (kind: ActuarialNodeKind) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      const pos = rect
        ? screenToFlowPosition({ x: rect.left + rect.width / 2 - 110, y: rect.top + rect.height / 2 - 48 })
        : { x: 160, y: 160 };
      addNode(kind, pos);
    },
    [addNode, screenToFlowPosition],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData('application/afs-node-kind') as ActuarialNodeKind;
      if (!kind) return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(kind, pos);
    },
    [addNode, screenToFlowPosition],
  );

  const handleQuickExcelExport = useCallback(async () => {
    try {
      const diagram = getCurrentDiagram();
      const bytes = await exportDiagramToXlsx(diagram, { includeLogicTable: true, subflowMode: 'expanded' });
      const outFile = toDownloadFilename(diagram.name, 'xlsx');
      triggerFileDownload(
        bytes as unknown as BlobPart,
        outFile,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      setToast(`Exported ${outFile} (Native Flowchart + Logic Table).`);
    } catch (err) {
      setToast(`Excel export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [getCurrentDiagram, setToast]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onQuickExcelExport={() => void handleQuickExcelExport()}
      />

      <div className="flex min-h-0 flex-1">
        <NodePalette onAddNodeClick={handleAddNodeClick} />

        <main
          ref={wrapperRef}
          className="relative min-w-0 flex-1"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={handleDrop}
        >
          <ReactFlow
            nodes={projected.nodes}
            edges={projected.edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onSelectionChange={handleSelectionChange}
            onNodeDragStart={() => useFlowStore.temporal.getState().pause()}
            onNodeDragStop={(_e, node) => {
              useFlowStore.temporal.getState().resume();
              reparentNodeOnDrop(node.id);
            }}
            snapToGrid={snapToGrid}
            snapGrid={[12, 12]}
            fitView
            fitViewOptions={{ padding: 0.14 }}
            minZoom={0.2}
            maxZoom={2}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
            <Controls />
            <MiniMap pannable zoomable nodeStrokeWidth={2} />
          </ReactFlow>

          <SelectionBar />

          {toast && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute right-4 top-4 z-30 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground shadow-lg"
            >
              {toast}
            </div>
          )}
        </main>

        <InspectorPanel />
      </div>

      <TemplatesModal open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenTemplates={() => {
          setHelpOpen(false);
          setTemplatesOpen(true);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <StudioCanvas />
    </ReactFlowProvider>
  );
}
