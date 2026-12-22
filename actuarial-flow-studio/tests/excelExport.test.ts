import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { exportDiagramToXlsx } from '@/export/excelExporter';

describe('Native Excel (.xlsx) OOXML DrawingML & Logic Table export', () => {
  it('exports all 5 P&C templates with valid DrawingML shapes, connectors, and Logic Table', async () => {
    for (const tpl of ACTUARIAL_TEMPLATES) {
      const bytes = await exportDiagramToXlsx(tpl, { includeLogicTable: true, subflowMode: 'expanded' });
      expect(bytes.byteLength).toBeGreaterThan(4000);

      const zip = await JSZip.loadAsync(bytes);

      // 1. Drawing XML exists and contains shapes + connectors with arrows
      const drawingXml = await zip.file('xl/drawings/drawing1.xml')?.async('string');
      expect(drawingXml).toBeDefined();
      expect(drawingXml).toContain('<xdr:wsDr');
      expect(drawingXml).toContain('<xdr:sp ');
      expect(drawingXml).toContain('<xdr:cxnSp ');
      expect(drawingXml).toContain('<a:tailEnd type="triangle"');
      expect(drawingXml).toContain('<a:stCxn ');
      expect(drawingXml).toContain('<a:endCxn ');

      // 2. Verify node shapes (<xdr:sp>) NEVER have flipH/flipV
      const spBlocks = drawingXml!.match(/<xdr:sp\b[\s\S]*?<\/xdr:sp>/g) ?? [];
      expect(spBlocks.length).toBeGreaterThanOrEqual(tpl.nodes.length);
      for (const sp of spBlocks) {
        expect(sp).not.toContain('flipH=');
        expect(sp).not.toContain('flipV=');
      }

      // 3. Content_Types & sheet1 rels properly wire drawing1.xml
      const contentTypes = await zip.file('[Content_Types].xml')?.async('string');
      expect(contentTypes).toContain('/xl/drawings/drawing1.xml');

      const rels = await zip.file('xl/worksheets/_rels/sheet1.xml.rels')?.async('string');
      expect(rels).toContain('../drawings/drawing1.xml');

      // 4. <drawing r:id="rIdDrawing1"/> sits AFTER pageMargins/pageSetup and BEFORE </worksheet>
      const sheet1 = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
      expect(sheet1).toBeDefined();
      const drawingIdx = sheet1!.indexOf('<drawing r:id="rIdDrawing1"/>');
      const marginsIdx = sheet1!.indexOf('<pageMargins');
      const setupIdx = sheet1!.indexOf('<pageSetup');
      const closeIdx = sheet1!.lastIndexOf('</worksheet>');
      expect(drawingIdx).toBeGreaterThan(marginsIdx);
      if (setupIdx >= 0) expect(drawingIdx).toBeGreaterThan(setupIdx);
      expect(drawingIdx).toBeLessThan(closeIdx);

      // 5. Sheet 2 (Logic Table) exists
      expect(zip.file('xl/worksheets/sheet2.xml')).not.toBeNull();
    }
  });

  it('omits Sheet 2 when includeLogicTable is false', async () => {
    const bytes = await exportDiagramToXlsx(ACTUARIAL_TEMPLATES[0], {
      includeLogicTable: false,
      subflowMode: 'current',
    });
    const zip = await JSZip.loadAsync(bytes);
    expect(zip.file('xl/worksheets/sheet1.xml')).not.toBeNull();
    expect(zip.file('xl/worksheets/sheet2.xml')).toBeNull();
  });

  it('exports custom-blank nodes with user-defined shape, color, tag, dashed border, and custom attributes', async () => {
    const customDiagram = {
      ...structuredClone(ACTUARIAL_TEMPLATES[1]),
      nodes: [
        {
          id: 'custom-1',
          type: 'actuarial',
          position: { x: 40, y: 40 },
          style: { width: 240, height: 112 },
          data: {
            kind: 'custom-blank' as const,
            domain: 'pricing' as const,
            stepId: 'C-10',
            label: 'XGBoost Fraud Score',
            customTag: 'ML-MODEL',
            customShape: 'diamond' as const,
            borderStyle: 'dashed' as const,
            accentColor: '#7c3aed',
            customFields: [{ id: 'cf1', key: 'Algorithm', value: 'XGBoost' }],
          },
        },
      ],
      edges: [],
    };

    const bytes = await exportDiagramToXlsx(customDiagram, { includeLogicTable: true, subflowMode: 'expanded' });
    const zip = await JSZip.loadAsync(bytes);
    const drawingXml = await zip.file('xl/drawings/drawing1.xml')?.async('string');
    const sharedStrings = await zip.file('xl/sharedStrings.xml')?.async('string');
    const sheet2Xml = await zip.file('xl/worksheets/sheet2.xml')?.async('string');

    expect(drawingXml).toContain('prst="flowChartDecision"');
    expect(drawingXml).toContain('7C3AED');
    expect(drawingXml).toContain('ML-MODEL');
    expect(drawingXml).toContain('prstDash val="dash"');
    expect(drawingXml).toContain('Algorithm: XGBoost');
    expect(`${sharedStrings ?? ''}${sheet2Xml ?? ''}`).toContain('Custom (ML-MODEL)');
    expect(`${sharedStrings ?? ''}${sheet2Xml ?? ''}`).toContain('Algorithm: XGBoost');
  });
});
