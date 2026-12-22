import type { ActuarialEdge, ActuarialNode } from '@/types/flow';
import {
  DOMAIN_PALETTES,
  NODE_CATALOG_MAP,
  SHAPE_TO_OOXML_PRESET,
  formatNodeLogicSummary,
  hexToExcelColors,
} from '@/domain/nodeCatalog';
import { getAbsolutePosition, getNodeDimensions } from '@/lib/subflow';

export const EMU_PER_PX = 9525;
export const EXCEL_CELL_PX = 24;
export const CANVAS_OFFSET_X = 24;
export const CANVAS_OFFSET_Y = 84; // Leave Rows 1-3 for executive title banner

export interface DrawingBounds {
  maxCol: number;
  maxRow: number;
  shapeCount: number;
  connectorCount: number;
}

export interface DrawingResult {
  xml: string;
  bounds: DrawingBounds;
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pxToAnchor(px: number): { index: number; offsetEmu: number } {
  const safe = Math.max(0, px);
  const index = Math.floor(safe / EXCEL_CELL_PX);
  const remPx = safe - index * EXCEL_CELL_PX;
  return { index, offsetEmu: Math.round(remPx * EMU_PER_PX) };
}

function twoCellAnchorXml(x: number, y: number, w: number, h: number, innerXml: string): string {
  const fromCol = pxToAnchor(x);
  const fromRow = pxToAnchor(y);
  const toCol = pxToAnchor(x + Math.max(2, w));
  const toRow = pxToAnchor(y + Math.max(2, h));

  return `  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from>
      <xdr:col>${fromCol.index}</xdr:col>
      <xdr:colOff>${fromCol.offsetEmu}</xdr:colOff>
      <xdr:row>${fromRow.index}</xdr:row>
      <xdr:rowOff>${fromRow.offsetEmu}</xdr:rowOff>
    </xdr:from>
    <xdr:to>
      <xdr:col>${toCol.index}</xdr:col>
      <xdr:colOff>${toCol.offsetEmu}</xdr:colOff>
      <xdr:row>${toRow.index}</xdr:row>
      <xdr:rowOff>${toRow.offsetEmu}</xdr:rowOff>
    </xdr:to>
${innerXml}
    <xdr:clientData/>
  </xdr:twoCellAnchor>`;
}

interface TextRunLine {
  text: string;
  sizePt: number;
  bold?: boolean;
  color: string;
  font?: string;
}

function buildTextBody(lines: TextRunLine[], align: 'l' | 'ctr' = 'ctr', anchor: 't' | 'ctr' = 'ctr'): string {
  const paragraphs = lines
    .filter((l) => l.text.trim().length > 0)
    .map((line) => {
      const sz = Math.round(line.sizePt * 100);
      const font = line.font ? `<a:latin typeface="${escapeXml(line.font)}"/>` : `<a:latin typeface="Calibri"/>`;
      return `        <a:p>
          <a:pPr algn="${align}"/>
          <a:r>
            <a:rPr lang="en-US" sz="${sz}" b="${line.bold ? '1' : '0'}">
              <a:solidFill><a:srgbClr val="${line.color}"/></a:solidFill>
              ${font}
            </a:rPr>
            <a:t>${escapeXml(line.text)}</a:t>
          </a:r>
        </a:p>`;
    })
    .join('\n');

  return `      <xdr:txBody>
        <a:bodyPr wrap="square" lIns="76200" tIns="57150" rIns="76200" bIns="57150" anchor="${anchor}"/>
        <a:lstStyle/>
${paragraphs || '        <a:p><a:endParaRPr lang="en-US"/></a:p>'}
      </xdr:txBody>`;
}

interface Box {
  id: string;
  shapeId: number;
  x: number;
  y: number;
  w: number;
  h: number;
  node: ActuarialNode;
}

type Side = 'top' | 'left' | 'bottom' | 'right';

// ECMA-376 standard 4-site connection indices for rect / roundRect / flowChart* presets:
// 0 = top (hc, t), 1 = left (l, vc), 2 = bottom (hc, b), 3 = right (r, vc)
const SIDE_TO_IDX: Record<Side, number> = {
  top: 0,
  left: 1,
  bottom: 2,
  right: 3,
};

function getSidePoint(box: Box, side: Side): { x: number; y: number } {
  if (side === 'top') return { x: box.x + box.w / 2, y: box.y };
  if (side === 'bottom') return { x: box.x + box.w / 2, y: box.y + box.h };
  if (side === 'left') return { x: box.x, y: box.y + box.h / 2 };
  return { x: box.x + box.w, y: box.y + box.h / 2 };
}

function chooseSides(src: Box, tgt: Box): { srcSide: Side; tgtSide: Side } {
  const srcCx = src.x + src.w / 2;
  const srcCy = src.y + src.h / 2;
  const tgtCx = tgt.x + tgt.w / 2;
  const tgtCy = tgt.y + tgt.h / 2;
  const dx = tgtCx - srcCx;
  const dy = tgtCy - srcCy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { srcSide: 'right', tgtSide: 'left' } : { srcSide: 'left', tgtSide: 'right' };
  }
  return dy >= 0 ? { srcSide: 'bottom', tgtSide: 'top' } : { srcSide: 'top', tgtSide: 'bottom' };
}

/**
 * Generates ISO/IEC 29500 SpreadsheetDrawing XML (`xl/drawings/drawing1.xml`)
 * containing native editable Excel shapes, swimlanes, subflows, routed arrow connectors,
 * and edge-label callouts.
 */
export function buildDrawingXml(visibleNodes: ActuarialNode[], visibleEdges: ActuarialEdge[]): DrawingResult {
  const nodeMap = new Map(visibleNodes.map((n) => [n.id, n]));

  // Resolve absolute bounding boxes
  const rawBoxes = visibleNodes.map((node) => {
    const abs = getAbsolutePosition(node, nodeMap);
    const dim = getNodeDimensions(node);
    return { node, x: abs.x, y: abs.y, w: dim.width, h: dim.height };
  });

  const minX = rawBoxes.length ? Math.min(...rawBoxes.map((b) => b.x)) : 0;
  const minY = rawBoxes.length ? Math.min(...rawBoxes.map((b) => b.y)) : 0;

  // Z-order: 1. Swimlanes -> 2. Subflows -> 3. Actuarial leaf nodes
  const zOrder = (kind: ActuarialNode['data']['kind']): number => {
    if (kind === 'swimlane') return 0;
    if (kind === 'subflow') return 1;
    return 2;
  };
  const ordered = [...rawBoxes].sort((a, b) => zOrder(a.node.data.kind) - zOrder(b.node.data.kind));

  let nextId = 2; // Excel reserves id=1 for root spTree
  const boxByNodeId = new Map<string, Box>();
  const anchors: string[] = [];
  let maxPxX = CANVAS_OFFSET_X + 600;
  let maxPxY = CANVAS_OFFSET_Y + 400;
  let shapeCount = 0;
  let connectorCount = 0;

  for (const item of ordered) {
    const x = Math.round(item.x - minX + CANVAS_OFFSET_X);
    const y = Math.round(item.y - minY + CANVAS_OFFSET_Y);
    const w = Math.round(item.w);
    const h = Math.round(item.h);
    const shapeId = nextId++;

    const box: Box = { id: item.node.id, shapeId, x, y, w, h, node: item.node };
    boxByNodeId.set(item.node.id, box);
    maxPxX = Math.max(maxPxX, x + w + 48);
    maxPxY = Math.max(maxPxY, y + h + 48);

    const data = item.node.data;
    const basePalette = DOMAIN_PALETTES[data.domain] ?? DOMAIN_PALETTES.structure;
    const customColors = data.accentColor ? hexToExcelColors(data.accentColor) : null;
    const excelFill = customColors?.fill ?? basePalette.excelFill;
    const excelBorder = customColors?.border ?? basePalette.excelBorder;
    const excelTitle = customColors?.title ?? basePalette.excelTitle;
    const excelAccent = customColors?.accent ?? basePalette.excelAccent;
    const catalog = NODE_CATALOG_MAP[data.kind];
    const preset = (data.customShape ? SHAPE_TO_OOXML_PRESET[data.customShape] : undefined) ?? catalog?.ooxmlPreset ?? 'flowChartProcess';
    const displayTag = data.customTag?.trim() || catalog?.shortTag || data.kind.toUpperCase();

    const offX = Math.round(x * EMU_PER_PX);
    const offY = Math.round(y * EMU_PER_PX);
    const extCx = Math.round(w * EMU_PER_PX);
    const extCy = Math.round(h * EMU_PER_PX);

    if (data.kind === 'swimlane') {
      const spXml = `    <xdr:sp macro="" textlink="">
      <xdr:nvSpPr>
        <xdr:cNvPr id="${shapeId}" name="${escapeXml(`Swimlane ${data.stepId}`)}" />
        <xdr:cNvSpPr/>
      </xdr:nvSpPr>
      <xdr:spPr>
        <a:xfrm>
          <a:off x="${offX}" y="${offY}"/>
          <a:ext cx="${extCx}" cy="${extCy}"/>
        </a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${excelFill}"><a:alpha val="60000"/></a:srgbClr></a:solidFill>
        <a:ln w="12700">
          <a:solidFill><a:srgbClr val="${excelBorder}"/></a:solidFill>
        </a:ln>
      </xdr:spPr>
${buildTextBody([{ text: `${data.stepId} · ${data.label}`, sizePt: 10, bold: true, color: excelTitle }], 'l', 't')}
    </xdr:sp>`;
      anchors.push(twoCellAnchorXml(x, y, w, h, spXml));
      shapeCount++;
      continue;
    }

    if (data.kind === 'subflow') {
      const isCollapsed = Boolean(data.collapsed);
      const lines: TextRunLine[] = [
        { text: `${data.stepId} · SUBFLOW${isCollapsed && data._hiddenCount ? ` (${data._hiddenCount} steps)` : ''}`, sizePt: 8, bold: true, color: excelAccent },
        { text: data.label, sizePt: 10, bold: true, color: excelTitle },
      ];
      if (isCollapsed && data.summaryMetric) {
        lines.push({ text: data.summaryMetric, sizePt: 8.5, color: '334155', font: 'Consolas' });
      }
      const spXml = `    <xdr:sp macro="" textlink="">
      <xdr:nvSpPr>
        <xdr:cNvPr id="${shapeId}" name="${escapeXml(`Subflow ${data.stepId}`)}" />
        <xdr:cNvSpPr/>
      </xdr:nvSpPr>
      <xdr:spPr>
        <a:xfrm>
          <a:off x="${offX}" y="${offY}"/>
          <a:ext cx="${extCx}" cy="${extCy}"/>
        </a:xfrm>
        <a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${isCollapsed ? excelFill : 'FFFFFF'}"><a:alpha val="${isCollapsed ? '100000' : '82000'}"/></a:srgbClr></a:solidFill>
        <a:ln w="19050">
          <a:solidFill><a:srgbClr val="${excelBorder}"/></a:solidFill>
          ${isCollapsed ? '' : '<a:prstDash val="dash"/>'}
        </a:ln>
      </xdr:spPr>
${buildTextBody(lines, isCollapsed ? 'ctr' : 'l', isCollapsed ? 'ctr' : 't')}
    </xdr:sp>`;
      anchors.push(twoCellAnchorXml(x, y, w, h, spXml));
      shapeCount++;
      continue;
    }

    // Standard actuarial node shape — NEVER flipped or rotated
    const summary = formatNodeLogicSummary(data);
    const trimmedSummary = summary.length > 78 ? `${summary.slice(0, 75)}…` : summary;
    const lines: TextRunLine[] = [
      { text: `${data.stepId} · ${displayTag}`, sizePt: 7.5, bold: true, color: excelAccent },
      { text: data.label, sizePt: 9.5, bold: true, color: excelTitle },
    ];
    if (trimmedSummary) {
      lines.push({ text: trimmedSummary, sizePt: 8, color: '334155', font: 'Consolas' });
    }

    const dashXml =
      data.borderStyle === 'dashed' || data.kind === 'assumption-note' || data.customShape === 'callout'
        ? '<a:prstDash val="dash"/>'
        : '';
    const spXml = `    <xdr:sp macro="" textlink="">
      <xdr:nvSpPr>
        <xdr:cNvPr id="${shapeId}" name="${escapeXml(`${data.stepId} ${data.label}`)}" />
        <xdr:cNvSpPr/>
      </xdr:nvSpPr>
      <xdr:spPr>
        <a:xfrm>
          <a:off x="${offX}" y="${offY}"/>
          <a:ext cx="${extCx}" cy="${extCy}"/>
        </a:xfrm>
        <a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${excelFill}"/></a:solidFill>
        <a:ln w="19050">
          <a:solidFill><a:srgbClr val="${excelBorder}"/></a:solidFill>
          ${dashXml}
        </a:ln>
      </xdr:spPr>
${buildTextBody(lines, 'ctr', 'ctr')}
    </xdr:sp>`;
    anchors.push(twoCellAnchorXml(x, y, w, h, spXml));
    shapeCount++;
  }

  // Emit native routed connectors (<xdr:cxnSp>) + midpoint label pills
  for (const edge of visibleEdges) {
    const src = boxByNodeId.get(edge.source);
    const tgt = boxByNodeId.get(edge.target);
    if (!src || !tgt) continue;

    const { srcSide, tgtSide } = chooseSides(src, tgt);
    const p1 = getSidePoint(src, srcSide);
    const p2 = getSidePoint(tgt, tgtSide);

    const minCX = Math.min(p1.x, p2.x);
    const minCY = Math.min(p1.y, p2.y);
    const dx = Math.abs(p2.x - p1.x);
    const dy = Math.abs(p2.y - p1.y);
    const flipH = p2.x < p1.x;
    const flipV = p2.y < p1.y;
    const isStraight = dx <= 8 || dy <= 8;
    const cxnPreset = isStraight ? 'straightConnector1' : 'bentConnector3';

    const emphasis = edge.data?.emphasis ?? 'default';
    const strokeHex =
      emphasis === 'primary'
        ? '1D4ED8'
        : emphasis === 'ceded'
          ? 'D97706'
          : emphasis === 'warning'
            ? 'DC2626'
            : '475569';

    const cxnId = nextId++;
    const xfrmAttrs = `${flipH ? ' flipH="1"' : ''}${flipV ? ' flipV="1"' : ''}`;
    const boxW = Math.max(2, dx);
    const boxH = Math.max(2, dy);

    const cxnXml = `    <xdr:cxnSp macro="">
      <xdr:nvCxnSpPr>
        <xdr:cNvPr id="${cxnId}" name="${escapeXml(`Connector ${cxnId}`)}" />
        <xdr:cNvCxnSpPr>
          <a:stCxn id="${src.shapeId}" idx="${SIDE_TO_IDX[srcSide]}"/>
          <a:endCxn id="${tgt.shapeId}" idx="${SIDE_TO_IDX[tgtSide]}"/>
        </xdr:cNvCxnSpPr>
      </xdr:nvCxnSpPr>
      <xdr:spPr>
        <a:xfrm${xfrmAttrs}>
          <a:off x="${Math.round(minCX * EMU_PER_PX)}" y="${Math.round(minCY * EMU_PER_PX)}"/>
          <a:ext cx="${Math.round(boxW * EMU_PER_PX)}" cy="${Math.round(boxH * EMU_PER_PX)}"/>
        </a:xfrm>
        <a:prstGeom prst="${cxnPreset}"><a:avLst/></a:prstGeom>
        <a:ln w="19050">
          <a:solidFill><a:srgbClr val="${strokeHex}"/></a:solidFill>
          ${edge.data?.dashed ? '<a:prstDash val="dash"/>' : ''}
          <a:tailEnd type="triangle" w="med" len="med"/>
        </a:ln>
      </xdr:spPr>
    </xdr:cxnSp>`;

    anchors.push(twoCellAnchorXml(minCX, minCY, boxW, boxH, cxnXml));
    connectorCount++;

    // Optional midpoint label pill
    const labelText = edge.data?.label?.trim();
    if (labelText) {
      const labelId = nextId++;
      const labelW = Math.min(148, Math.max(54, labelText.length * 7 + 16));
      const labelH = 22;
      const lx = Math.max(4, Math.round((p1.x + p2.x) / 2 - labelW / 2));
      const ly = Math.max(4, Math.round((p1.y + p2.y) / 2 - labelH / 2));

      const labelXml = `    <xdr:sp macro="" textlink="">
      <xdr:nvSpPr>
        <xdr:cNvPr id="${labelId}" name="${escapeXml(`Label ${labelText}`)}" />
        <xdr:cNvSpPr/>
      </xdr:nvSpPr>
      <xdr:spPr>
        <a:xfrm>
          <a:off x="${Math.round(lx * EMU_PER_PX)}" y="${Math.round(ly * EMU_PER_PX)}"/>
          <a:ext cx="${Math.round(labelW * EMU_PER_PX)}" cy="${Math.round(labelH * EMU_PER_PX)}"/>
        </a:xfrm>
        <a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
        <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
      </xdr:spPr>
${buildTextBody([{ text: labelText, sizePt: 8, bold: true, color: strokeHex }], 'ctr', 'ctr')}
    </xdr:sp>`;
      anchors.push(twoCellAnchorXml(lx, ly, labelW, labelH, labelXml));
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
${anchors.join('\n')}
</xdr:wsDr>`;

  return {
    xml,
    bounds: {
      maxCol: Math.max(24, Math.ceil(maxPxX / EXCEL_CELL_PX) + 2),
      maxRow: Math.max(24, Math.ceil(maxPxY / EXCEL_CELL_PX) + 2),
      shapeCount,
      connectorCount,
    },
  };
}
