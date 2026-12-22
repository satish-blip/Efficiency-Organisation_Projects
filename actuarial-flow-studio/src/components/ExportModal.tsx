import { useEffect, useState } from 'react';
import { FileCode2, FileImage, FileSpreadsheet, FileType2, X } from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';
import { exportDiagramToXlsx, triggerFileDownload } from '@/export/excelExporter';
import { exportDiagramToJson, exportDiagramToPng, exportDiagramToSvg } from '@/export/imageExporter';
import { toDownloadFilename } from '@/export/filename';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const diagramName = useFlowStore((s) => s.meta.name);
  const getCurrentDiagram = useFlowStore((s) => s.getCurrentDiagram);
  const setToast = useFlowStore((s) => s.setToast);
  const [fileName, setFileName] = useState(diagramName);
  const [includeLogicTable, setIncludeLogicTable] = useState(true);
  const [subflowMode, setSubflowMode] = useState<'expanded' | 'current'>('expanded');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setFileName(diagramName);
  }, [open, diagramName]);

  if (!open) return null;

  const effectiveName = fileName.trim() || diagramName;

  const handleExcel = async () => {
    setBusy(true);
    try {
      const diagram = getCurrentDiagram();
      const bytes = await exportDiagramToXlsx(diagram, { includeLogicTable, subflowMode });
      const outFile = toDownloadFilename(effectiveName, 'xlsx');
      triggerFileDownload(
        bytes as unknown as BlobPart,
        outFile,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      setToast(`Exported ${outFile} (Native Flowchart${includeLogicTable ? ' + Logic Table' : ''}).`);
      onClose();
    } catch (err) {
      setToast(`Excel export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-foreground">Export Actuarial Flowchart</h2>
            <p className="text-xs text-muted-foreground">100% client-side export — your data never leaves the browser.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Local File Name */}
        <div className="mb-3.5">
          <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
            Local File Name
          </label>
          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="Flowchart file name"
            className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold text-foreground outline-none focus:border-primary"
          />
          <p className="mt-1 font-mono text-[10.5px] text-muted-foreground">
            Saves as: <span className="text-foreground">{toDownloadFilename(effectiveName, 'xlsx')}</span>
          </p>
        </div>

        {/* Excel Native Export Card */}
        <div className="rounded-xl border-2 border-primary/40 bg-primary/5 p-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary p-2 text-primary-foreground">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-foreground">Native Editable Excel Workbook (.xlsx)</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Generates real Excel DrawingML shapes, swimlanes, and routed arrow connectors that colleagues can edit directly.
              </p>

              <div className="mt-3 space-y-2 text-xs">
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={includeLogicTable}
                    onChange={(e) => setIncludeLogicTable(e.target.checked)}
                  />
                  Include 2nd <code className="rounded bg-muted px-1 font-mono">Logic Table</code> sheet (formulas, treaty terms &amp; factor tables)
                </label>

                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-foreground">
                    <input
                      type="radio"
                      name="subflowMode"
                      checked={subflowMode === 'expanded'}
                      onChange={() => setSubflowMode('expanded')}
                    />
                    Always Expanded Subflows
                  </label>
                  <label className="flex items-center gap-1.5 text-foreground">
                    <input
                      type="radio"
                      name="subflowMode"
                      checked={subflowMode === 'current'}
                      onChange={() => setSubflowMode('current')}
                    />
                    Match Current Canvas View
                  </label>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExcel()}
                className="mt-3.5 w-full rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Generating .xlsx…' : 'Download Excel Workbook (.xlsx)'}
              </button>
            </div>
          </div>
        </div>

        {/* Secondary Formats */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              exportDiagramToSvg(getCurrentDiagram(), subflowMode === 'expanded', effectiveName);
              setToast(`Exported ${toDownloadFilename(effectiveName, 'svg')}.`);
              onClose();
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-background p-3 text-xs font-semibold text-foreground hover:border-primary/60 hover:bg-muted"
          >
            <FileType2 className="h-4 w-4 text-primary" />
            Vector SVG
          </button>
          <button
            type="button"
            onClick={async () => {
              await exportDiagramToPng(getCurrentDiagram(), subflowMode === 'expanded', 2, effectiveName);
              setToast(`Exported ${toDownloadFilename(effectiveName, 'png')}.`);
              onClose();
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-background p-3 text-xs font-semibold text-foreground hover:border-primary/60 hover:bg-muted"
          >
            <FileImage className="h-4 w-4 text-primary" />
            High-DPI PNG
          </button>
          <button
            type="button"
            onClick={() => {
              exportDiagramToJson(getCurrentDiagram(), effectiveName);
              setToast(`Exported ${toDownloadFilename(effectiveName, 'json')}.`);
              onClose();
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-background p-3 text-xs font-semibold text-foreground hover:border-primary/60 hover:bg-muted"
          >
            <FileCode2 className="h-4 w-4 text-primary" />
            Project JSON
          </button>
        </div>
      </div>
    </div>
  );
}
