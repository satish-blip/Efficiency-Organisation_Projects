import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { ActuarialNode, FlowDiagram } from '@/types/flow';
import { DOMAIN_PALETTES, NODE_CATALOG_MAP, formatNodeLogicSummary, isContainerKind } from '@/domain/nodeCatalog';
import { getHierarchyBreadcrumb, projectVisibleGraph, sortNodesTopologically } from '@/lib/subflow';
import { buildDrawingXml } from '@/export/ooxmlDrawing';

export interface ExcelExportOptions {
  includeLogicTable: boolean;
  subflowMode: 'current' | 'expanded';
}

/**
 * Inserts `<drawing r:id="rIdDrawing1"/>` into `xl/worksheets/sheet1.xml` at the exact
 * ECMA-376 `<worksheet>` schema position: AFTER pageMargins/pageSetup/headerFooter/breaks
 * and BEFORE legacyDrawing/picture/extLst/</worksheet>.
 */
export function injectDrawingTagIntoSheetXml(sheetXml: string, rId: string): string {
  const tag = `<drawing r:id="${rId}"/>`;
  if (sheetXml.includes(tag)) return sheetXml;

  // First try inserting right before any post-drawing worksheet elements
  const postDrawingRegex = /<(legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/;
  const match = postDrawingRegex.exec(sheetXml);
  if (match && match.index >= 0) {
    return sheetXml.slice(0, match.index) + tag + sheetXml.slice(match.index);
  }

  // Otherwise insert right before </worksheet>
  const closeIdx = sheetXml.lastIndexOf('</worksheet>');
  if (closeIdx < 0) throw new Error('Invalid worksheet XML: missing </worksheet>');
  return sheetXml.slice(0, closeIdx) + tag + sheetXml.slice(closeIdx);
}

/**
 * Exports a FlowDiagram to a native, editable Excel (.xlsx) workbook as Uint8Array:
 *  - Sheet 1 ("Flowchart"): Native OOXML DrawingML shapes, swimlanes, subflows, routed arrow connectors.
 *  - Sheet 2 ("Logic Table", optional, default true): Styled actuarial specification & factor tables.
 */
export async function exportDiagramToXlsx(
  diagram: FlowDiagram,
  options: ExcelExportOptions = { includeLogicTable: true, subflowMode: 'expanded' },
): Promise<Uint8Array> {
  const forceExpanded = options.subflowMode === 'expanded';
  const projected = projectVisibleGraph(diagram.nodes, diagram.edges, forceExpanded);
  const drawing = buildDrawingXml(projected.nodes, projected.edges);

  const wb = new ExcelJS.Workbook();
  wb.creator = diagram.author || 'Actuarial Flow Studio';
  wb.created = new Date();
  wb.modified = new Date();

  // ---------------- Sheet 1: Flowchart ----------------
  const wsFlow = wb.addWorksheet('Flowchart', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      paperSize: 9, // A4
    },
  });

  // Uniform ~24px grid columns & rows for exact DrawingML anchoring
  for (let c = 1; c <= drawing.bounds.maxCol; c++) {
    wsFlow.getColumn(c).width = 3.0;
  }
  for (let r = 1; r <= drawing.bounds.maxRow; r++) {
    wsFlow.getRow(r).height = 18;
  }

  // Executive Title Banner (Rows 1-2)
  wsFlow.getRow(1).height = 24;
  wsFlow.getRow(2).height = 18;
  wsFlow.getCell('B1').value = diagram.name;
  wsFlow.getCell('B1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };

  const domainLabel = DOMAIN_PALETTES[diagram.domain]?.label ?? diagram.domain;
  wsFlow.getCell('B2').value = `${domainLabel}  ·  v${diagram.version || '1.0'}  ·  ${
    forceExpanded ? 'Expanded View' : 'Current View'
  }  ·  Exported ${new Date().toISOString().slice(0, 10)}`;
  wsFlow.getCell('B2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

  // ---------------- Sheet 2: Logic Table ----------------
  if (options.includeLogicTable) {
    const wsLogic = wb.addWorksheet('Logic Table', {
      views: [{ state: 'frozen', ySplit: 1 }],
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        paperSize: 9,
      },
    });

    wsLogic.columns = [
      { header: 'Step ID', key: 'stepId', width: 12 },
      { header: 'Swimlane / Subflow', key: 'hierarchy', width: 30 },
      { header: 'Domain', key: 'domain', width: 16 },
      { header: 'Node Type', key: 'nodeType', width: 22 },
      { header: 'Step Name', key: 'label', width: 28 },
      { header: 'Formula / Logic / Treaty Terms', key: 'logic', width: 42 },
      { header: 'Upstream Inputs', key: 'inputs', width: 26 },
      { header: 'Downstream Outputs', key: 'outputs', width: 28 },
      { header: 'Owner & Governance Notes', key: 'governance', width: 32 },
    ];

    const headerRow = wsLogic.getRow(1);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    });

    const canonicalNodes = sortNodesTopologically(diagram.nodes);
    const nodeMap = new Map(canonicalNodes.map((n) => [n.id, n]));
    const leafNodes = canonicalNodes.filter((n) => !isContainerKind(n.data.kind));

    const factorTableNodes: ActuarialNode[] = [];

    leafNodes.forEach((node, idx) => {
      const d = node.data;
      if (d.factorRows && d.factorRows.length > 0) factorTableNodes.push(node);

      const upstream = diagram.edges
        .filter((e) => e.target === node.id)
        .map((e) => {
          const src = nodeMap.get(e.source);
          return src ? `${src.data.stepId} (${src.data.label})` : e.source;
        })
        .join('; ');

      const downstream = diagram.edges
        .filter((e) => e.source === node.id)
        .map((e) => {
          const tgt = nodeMap.get(e.target);
          const lbl = e.data?.label ? ` [${e.data.label}]` : '';
          return tgt ? `${tgt.data.stepId} (${tgt.data.label})${lbl}` : e.target;
        })
        .join('; ');

      const govParts = [
        d.owner ? `Owner: ${d.owner}` : '',
        d.reviewer ? `Reviewer: ${d.reviewer}` : '',
        d.asopNotes || '',
        d.description || '',
      ].filter(Boolean);

      const row = wsLogic.addRow({
        stepId: d.stepId,
        hierarchy: getHierarchyBreadcrumb(node, nodeMap) || 'Top-Level',
        domain: DOMAIN_PALETTES[d.domain]?.label ?? d.domain,
        nodeType:
          d.kind === 'custom-blank' && d.customTag?.trim()
            ? `Custom (${d.customTag.trim()})`
            : NODE_CATALOG_MAP[d.kind]?.title ?? d.kind,
        label: d.label,
        logic: formatNodeLogicSummary(d) || '—',
        inputs: upstream || '—',
        outputs: downstream || '—',
        governance: govParts.join(' · ') || '—',
      });

      const isEven = idx % 2 === 1;
      row.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
      });
    });

    wsLogic.autoFilter = {
      from: 'A1',
      to: `I${Math.max(1, leafNodes.length + 1)}`,
    };

    // Append Factor & Relativity Tables section when present
    if (factorTableNodes.length > 0) {
      wsLogic.addRow([]);
      const secRow = wsLogic.addRow(['Factor & Relativity Tables']);
      secRow.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };

      const subHeader = wsLogic.addRow(['Step ID', 'Table Name', 'Factor Key', 'Relativity / Value', 'Notes']);
      subHeader.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
      });

      for (const fn of factorTableNodes) {
        for (const fr of fn.data.factorRows ?? []) {
          const r = wsLogic.addRow([fn.data.stepId, fn.data.label, fr.key, fr.factor, fr.note || '']);
          r.eachCell((cell) => {
            cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
            cell.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
          });
        }
      }
    }
  }

  // Stage 2: Inject native OOXML DrawingML into the generated .xlsx ZIP
  const baseBuffer = await wb.xlsx.writeBuffer();
  const zip = await JSZip.loadAsync(baseBuffer);

  // 1. Write xl/drawings/drawing1.xml
  zip.file('xl/drawings/drawing1.xml', drawing.xml);

  // 2. Register drawing part in [Content_Types].xml
  const contentTypesPath = '[Content_Types].xml';
  const contentTypesXml = await zip.file(contentTypesPath)?.async('string');
  if (!contentTypesXml) throw new Error('Missing [Content_Types].xml in workbook');
  const drawingOverride =
    '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
  if (!contentTypesXml.includes('/xl/drawings/drawing1.xml')) {
    const updatedCt = contentTypesXml.replace('</Types>', `${drawingOverride}</Types>`);
    zip.file(contentTypesPath, updatedCt);
  }

  // 3. Wire relationship in xl/worksheets/_rels/sheet1.xml.rels
  const relsPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const rId = 'rIdDrawing1';
  const relEntry = `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>`;
  const existingRels = await zip.file(relsPath)?.async('string');
  if (existingRels) {
    if (!existingRels.includes('../drawings/drawing1.xml')) {
      zip.file(relsPath, existingRels.replace('</Relationships>', `${relEntry}</Relationships>`));
    }
  } else {
    zip.file(
      relsPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relEntry}</Relationships>`,
    );
  }

  // 4. Insert <drawing r:id="rIdDrawing1"/> in xl/worksheets/sheet1.xml at exact ECMA-376 position
  const sheet1Path = 'xl/worksheets/sheet1.xml';
  const sheet1Xml = await zip.file(sheet1Path)?.async('string');
  if (!sheet1Xml) throw new Error('Missing xl/worksheets/sheet1.xml in workbook');
  zip.file(sheet1Path, injectDrawingTagIntoSheetXml(sheet1Xml, rId));

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export function triggerFileDownload(data: BlobPart, filename: string, mimeType: string): void {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
