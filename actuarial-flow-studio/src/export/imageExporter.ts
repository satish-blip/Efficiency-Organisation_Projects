import type { FlowDiagram } from '@/types/flow';
import { DOMAIN_PALETTES, NODE_CATALOG_MAP, formatNodeLogicSummary, hexToExcelColors } from '@/domain/nodeCatalog';
import { getAbsolutePosition, getNodeDimensions, projectVisibleGraph } from '@/lib/subflow';
import { escapeXml } from '@/export/ooxmlDrawing';
import { triggerFileDownload } from '@/export/excelExporter';
import { toDownloadFilename } from '@/export/filename';

/**
 * Generates a self-contained, crisp vector SVG directly from the actuarial graph model.
 */
export function buildDiagramSvg(diagram: FlowDiagram, forceExpanded = false): string {
  const projected = projectVisibleGraph(diagram.nodes, diagram.edges, forceExpanded);
  const nodeMap = new Map(projected.nodes.map((n) => [n.id, n]));

  const boxes = projected.nodes.map((node) => {
    const abs = getAbsolutePosition(node, nodeMap);
    const dim = getNodeDimensions(node);
    return { node, x: abs.x, y: abs.y, w: dim.width, h: dim.height };
  });

  const minX = boxes.length ? Math.min(...boxes.map((b) => b.x)) : 0;
  const minY = boxes.length ? Math.min(...boxes.map((b) => b.y)) : 0;
  const maxX = boxes.length ? Math.max(...boxes.map((b) => b.x + b.w)) : 800;
  const maxY = boxes.length ? Math.max(...boxes.map((b) => b.y + b.h)) : 500;

  const pad = 40;
  const headerH = 56;
  const width = Math.max(640, Math.round(maxX - minX + pad * 2));
  const height = Math.max(360, Math.round(maxY - minY + pad * 2 + headerH));

  const boxById = new Map<string, { x: number; y: number; w: number; h: number }>();
  const zOrder = (k: string) => (k === 'swimlane' ? 0 : k === 'subflow' ? 1 : 2);
  const ordered = [...boxes].sort((a, b) => zOrder(a.node.data.kind) - zOrder(b.node.data.kind));

  const shapesSvg: string[] = [];
  for (const b of ordered) {
    const x = Math.round(b.x - minX + pad);
    const y = Math.round(b.y - minY + pad + headerH);
    boxById.set(b.node.id, { x, y, w: b.w, h: b.h });
    const d = b.node.data;
    const pal = DOMAIN_PALETTES[d.domain] ?? DOMAIN_PALETTES.structure;
    const cat = NODE_CATALOG_MAP[d.kind];

    if (d.kind === 'swimlane') {
      shapesSvg.push(
        `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="10" fill="#${pal.excelFill}" fill-opacity="0.6" stroke="#${pal.excelBorder}" stroke-width="1.5"/>` +
          `<text x="${x + 14}" y="${y + 24}" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="700" fill="#${pal.excelTitle}">${escapeXml(`${d.stepId} · ${d.label}`)}</text>`,
      );
      continue;
    }

    if (d.kind === 'subflow') {
      const dash = d.collapsed ? '' : ' stroke-dasharray="6 4"';
      shapesSvg.push(
        `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="12" fill="${d.collapsed ? `#${pal.excelFill}` : '#ffffff'}" fill-opacity="0.9" stroke="#${pal.excelBorder}" stroke-width="2"${dash}/>` +
          `<text x="${x + 14}" y="${y + 24}" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="700" fill="#${pal.excelTitle}">${escapeXml(`${d.stepId} · ${d.label}`)}</text>`,
      );
      continue;
    }

    const summary = formatNodeLogicSummary(d);
    const shortSummary = summary.length > 44 ? `${summary.slice(0, 41)}…` : summary;
    const shape = d.customShape ?? cat?.shape ?? 'rect';
    const rx = shape === 'pill' ? Math.round(b.h / 2) : 10;
    const customColors = d.accentColor ? hexToExcelColors(d.accentColor) : null;
    const fillHex = customColors?.fill ?? pal.excelFill;
    const borderHex = customColors?.border ?? pal.excelBorder;
    const accentHex = customColors?.accent ?? pal.excelAccent;
    const titleHex = customColors?.title ?? pal.excelTitle;
    const tagText = d.customTag?.trim() || cat?.shortTag || '';
    const dashAttr = d.borderStyle === 'dashed' || shape === 'callout' ? ' stroke-dasharray="6 4"' : '';

    shapesSvg.push(
      `<g>` +
        `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="${rx}" fill="#${fillHex}" stroke="#${borderHex}" stroke-width="2"${dashAttr}/>` +
        `<text x="${x + b.w / 2}" y="${y + 22}" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="10" font-weight="700" fill="#${accentHex}">${escapeXml(`${d.stepId} · ${tagText}`)}</text>` +
        `<text x="${x + b.w / 2}" y="${y + 44}" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="700" fill="#${titleHex}">${escapeXml(d.label)}</text>` +
        (shortSummary
          ? `<text x="${x + b.w / 2}" y="${y + 66}" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="10" fill="#334155">${escapeXml(shortSummary)}</text>`
          : '') +
        `</g>`,
    );
  }

  const edgesSvg: string[] = [];
  for (const e of projected.edges) {
    const s = boxById.get(e.source);
    const t = boxById.get(e.target);
    if (!s || !t) continue;
    const sx = s.x + s.w;
    const sy = s.y + s.h / 2;
    const tx = t.x;
    const ty = t.y + t.h / 2;
    const midX = Math.round((sx + tx) / 2);
    const dash = e.data?.dashed ? ' stroke-dasharray="5 4"' : '';
    edgesSvg.push(
      `<path d="M ${sx} ${sy} L ${midX} ${sy} L ${midX} ${ty} L ${tx} ${ty}" fill="none" stroke="#475569" stroke-width="2"${dash} marker-end="url(#afs-arrow)"/>`,
    );
    if (e.data?.label) {
      const lx = Math.round((sx + tx) / 2);
      const ly = Math.round((sy + ty) / 2) - 6;
      edgesSvg.push(
        `<text x="${lx}" y="${ly}" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="10" font-weight="700" fill="#1e293b">${escapeXml(e.data.label)}</text>`,
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <marker id="afs-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
    </marker>
  </defs>
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${pad}" y="32" font-family="Inter,system-ui,sans-serif" font-size="18" font-weight="800" fill="#0f172a">${escapeXml(diagram.name)}</text>
  <text x="${pad}" y="50" font-family="Inter,system-ui,sans-serif" font-size="11" fill="#64748b">${escapeXml(`${DOMAIN_PALETTES[diagram.domain]?.label ?? diagram.domain} · v${diagram.version}`)}</text>
  ${shapesSvg.join('\n  ')}
  ${edgesSvg.join('\n  ')}
</svg>`;
}

export function exportDiagramToSvg(diagram: FlowDiagram, forceExpanded = false, customName?: string): void {
  const svg = buildDiagramSvg(diagram, forceExpanded);
  triggerFileDownload(svg, toDownloadFilename(customName || diagram.name, 'svg'), 'image/svg+xml;charset=utf-8');
}

export async function exportDiagramToPng(
  diagram: FlowDiagram,
  forceExpanded = false,
  scale = 2,
  customName?: string,
): Promise<void> {
  const svg = buildDiagramSvg(diagram, forceExpanded);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          reject(new Error('PNG conversion failed'));
          return;
        }
        triggerFileDownload(pngBlob, toDownloadFilename(customName || diagram.name, 'png'), 'image/png');
        resolve();
      }, 'image/png');
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function exportDiagramToJson(diagram: FlowDiagram, customName?: string): void {
  triggerFileDownload(
    JSON.stringify(diagram, null, 2),
    toDownloadFilename(customName || diagram.name, 'json'),
    'application/json;charset=utf-8',
  );
}
