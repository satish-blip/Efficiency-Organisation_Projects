/**
 * An Excel workbook with the flowchart as real shapes and connectors that can be edited in Excel,
 * plus a sheet of steps and one of variables. Written directly as OOXML, so there is no library to load.
 */
import { ancestors, edgesAt } from '../graph';
import { CATEGORY_META, colorsOf, NODE_META, PRINT, STATUS_META, type Colors } from '../looks';
import { groupBox, nodeBox } from '../measure';
import { scene, sceneBounds } from '../scene';
import type { Box, FlowContent, FlowNode, ID, LineStyle } from '../types';
import { usage } from '../variables';
import { inFlowOrder, REGISTRY_COLUMNS, registryRows } from './text';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const EMU = 9525;
const COL = 24;
const ROW = 24;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const PRESET: Record<FlowNode['type'], string> = { process: 'roundRect', screen: 'roundRect', calculation: 'flowChartPredefinedProcess', decision: 'hexagon', data: 'flowChartMagneticDisk', output: 'flowChartTerminator', note: 'foldedCorner', subflow: 'flowChartPredefinedProcess' };
const DASHES: Record<LineStyle, string> = { solid: '', dashed: '<a:prstDash val="dash"/>', dotted: '<a:prstDash val="sysDot"/>' };
const hex = (c: string) => c.replace('#', '').toUpperCase();

function anchor(b: Box, inner: string): string {
  const mark = (x: number, y: number) =>
    `<xdr:col>${Math.floor(x / COL)}</xdr:col><xdr:colOff>${Math.round((x % COL) * EMU)}</xdr:colOff><xdr:row>${Math.floor(y / ROW)}</xdr:row><xdr:rowOff>${Math.round((y % ROW) * EMU)}</xdr:rowOff>`;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from>${mark(b.x, b.y)}</xdr:from><xdr:to>${mark(b.x + Math.max(b.w, 1), b.y + Math.max(b.h, 1))}</xdr:to>${inner}<xdr:clientData/></xdr:twoCellAnchor>`;
}

const xfrm = (b: Box, flip = '') => `<a:xfrm${flip}><a:off x="${Math.round(b.x * EMU)}" y="${Math.round(b.y * EMU)}"/><a:ext cx="${Math.round(b.w * EMU)}" cy="${Math.round(b.h * EMU)}"/></a:xfrm>`;

interface Line {
  text: string;
  size: number;
  bold?: boolean;
  color: string;
}

function shape(id: number, name: string, b: Box, preset: string, c: Pick<Colors, 'fill' | 'border'>, line: LineStyle, text: Line[], at: { align: 'l' | 'ctr'; v: 't' | 'ctr' }): string {
  const paras = text.filter((t) => t.text.trim()).flatMap((t) => t.text.split('\n').map((s) => `<a:p><a:pPr algn="${at.align}"/><a:r><a:rPr lang="en-US" sz="${t.size * 100}" b="${t.bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${hex(t.color)}"/></a:solidFill></a:rPr><a:t>${esc(s)}</a:t></a:r></a:p>`)).join('');
  return anchor(
    b,
    `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${esc(name)}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr>${xfrm(b)}<a:prstGeom prst="${preset}">${preset === 'roundRect' ? `<a:avLst><a:gd name="adj" fmla="val ${Math.min(50000, Math.round(800000 / Math.min(b.w, b.h)))}"/></a:avLst>` : '<a:avLst/>'}</a:prstGeom><a:solidFill><a:srgbClr val="${hex(c.fill)}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="${hex(c.border)}"/></a:solidFill>${DASHES[line]}</a:ln></xdr:spPr><xdr:txBody><a:bodyPr wrap="square" lIns="72000" tIns="36000" rIns="72000" bIns="36000" anchor="${at.v}"/><a:lstStyle/>${paras || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</xdr:txBody></xdr:sp>`,
  );
}

function drawing(flow: FlowContent): string {
  const s = scene(flow);
  const all = sceneBounds(s, flow) ?? { x: 0, y: 0, w: 0, h: 0 };
  const move = (b: Box): Box => ({ ...b, x: b.x - all.x + 24, y: b.y - all.y + 72 });
  const out: string[] = [];
  const shapeId = new Map<ID, number>();
  const boxes = new Map<ID, Box>();
  let next = 2;
  const put = (id: ID, b: Box) => {
    shapeId.set(id, next);
    boxes.set(id, move(b));
    return next++;
  };
  for (const g of [...s.frames, ...s.cards]) {
    const c = colorsOf(g.look, 'neutral', PRINT.light, 6);
    const id = put(g.id, groupBox(g));
    out.push(shape(id, g.title, boxes.get(g.id)!, 'roundRect', c, g.look.line ?? 'solid', [{ text: g.title, size: 11, bold: true, color: c.text }, { text: g.collapsed ? g.description : '', size: 9, color: c.muted }], { align: 'l', v: g.collapsed ? 'ctr' : 't' }));
  }
  for (const n of s.nodes) {
    const c = colorsOf(n.look, NODE_META[n.type].palette, PRINT.light);
    const id = put(n.id, nodeBox(flow, n));
    const who = n.assignees.map((p) => flow.people[p]?.name).filter(Boolean).join(', ');
    out.push(
      shape(id, n.title, boxes.get(n.id)!, PRESET[n.type], c, n.look.line ?? 'solid', [
        { text: n.title, size: 10, bold: true, color: c.text },
        { text: n.subtitle, size: 9, color: c.muted },
        { text: n.formula, size: 8, color: c.text },
        { text: n.items.map((i) => `• ${i.text}`).join('\n'), size: 8, color: c.text },
        { text: who, size: 8, color: c.accent },
      ], { align: n.type === 'decision' || n.type === 'output' ? 'ctr' : 'l', v: 'ctr' }),
    );
  }
  for (const e of s.edges) {
    const [a, b] = [boxes.get(e.from)!, boxes.get(e.to)!];
    // Excel ends connectors at the middle of a side: 0 top, 1 left, 2 bottom, 3 right.
    const side = (from: Box, to: Box) => {
      const dx = to.x + to.w / 2 - from.x - from.w / 2;
      const dy = to.y + to.h / 2 - from.y - from.h / 2;
      return Math.abs(dx) * from.h >= Math.abs(dy) * from.w ? (dx >= 0 ? 3 : 1) : dy >= 0 ? 2 : 0;
    };
    const at = (q: Box, i: number) => ({ x: i === 1 ? q.x : i === 3 ? q.x + q.w : q.x + q.w / 2, y: i === 0 ? q.y : i === 2 ? q.y + q.h : q.y + q.h / 2 });
    const [i, j] = [side(a, b), side(b, a)];
    const [p, q] = [at(a, i), at(b, j)];
    const box = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
    const upright = i === 0 || i === 2;
    const straight = e.edge.routing === 'straight' || box.w < 6 || box.h < 6 || upright;
    const colour = hex(e.edge.color ?? CATEGORY_META[e.edge.category].color);
    const flip = `${q.x < p.x ? ' flipH="1"' : ''}${q.y < p.y ? ' flipV="1"' : ''}`;
    const id = next++;
    out.push(
      anchor(
        box,
        `<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="${id}" name="Connector ${id}"/><xdr:cNvCxnSpPr><a:stCxn id="${shapeId.get(e.from)}" idx="${i}"/><a:endCxn id="${shapeId.get(e.to)}" idx="${j}"/></xdr:cNvCxnSpPr></xdr:nvCxnSpPr><xdr:spPr>${xfrm(box, flip)}<a:prstGeom prst="${straight ? 'straightConnector1' : e.edge.routing === 'orthogonal' ? 'bentConnector3' : 'curvedConnector3'}"><a:avLst/></a:prstGeom><a:ln w="${Math.round(e.edge.width * 12700)}"><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill>${DASHES[e.edge.line]}${e.edge.arrow === 'bidirectional' ? '<a:headEnd type="triangle"/>' : ''}${e.edge.arrow === 'none' ? '' : '<a:tailEnd type="triangle"/>'}</a:ln></xdr:spPr></xdr:cxnSp>`,
      ),
    );
    if (e.edge.label.trim()) {
      const w = Math.min(200, e.edge.label.length * 6 + 22);
      out.push(shape(next++, `Label ${id}`, { x: (p.x + q.x) / 2 - w / 2, y: (p.y + q.y) / 2 - 11, w, h: 22 }, 'roundRect', { fill: '#ffffff', border: '#dbe1ea' }, 'solid', [{ text: e.edge.label, size: 8, color: '#334155' }], { align: 'ctr', v: 'ctr' }));
    }
  }
  return `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${out.join('')}</xdr:wsDr>`;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
/** Always written as text, so nothing typed on the canvas can run as an Excel formula. */
const cellXml = (text: string, col: number, row: number, style: number) => (text ? `<c r="${colName(col)}${row}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(text.slice(0, 32_000))}</t></is></c>` : '');

function sheet(columns: string[], widths: number[], rows: string[][]): string {
  const last = `${colName(columns.length - 1)}${rows.length + 1}`;
  return `${HEAD}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${columns.map((c, i) => cellXml(c, i, 1, 1)).join('')}</row>${rows.map((r, y) => `<row r="${y + 2}">${r.map((t, x) => cellXml(t, x, y + 2, 2)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${last}"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

export function excel(flow: FlowContent): Uint8Array {
  const u = usage(flow);
  const title = (id: ID) => flow.nodes[id]?.title || 'Untitled';
  const steps = inFlowOrder(flow);
  const no = new Map(steps.map((n, i) => [n.id, String(i + 1)]));
  const keys = (ids: Iterable<ID> | undefined) => [...(ids ?? [])].map((id) => flow.variables[id].key).join(', ');
  const stepRows = steps.map((n) => {
    const near = edgesAt(flow, n.id);
    const link = (id: ID, label: string) => `${no.get(id)} ${title(id)}${label ? ` (${label})` : ''}`;
    return [
      no.get(n.id)!, ancestors(flow, n.groupId).reverse().map((g) => g.title).join(' › '), NODE_META[n.type].label, n.title, n.subtitle, n.formula, n.items.map((i) => i.text).join('\n'), n.status ? STATUS_META[n.status].label : '',
      n.assignees.map((p) => flow.people[p]?.name).filter(Boolean).join(', '), n.team, near.filter((e) => e.to === n.id).map((e) => link(e.from, e.label)).join('\n'), near.filter((e) => e.from === n.id).map((e) => link(e.to, e.label)).join('\n'),
      keys(u.reads.get(n.id)), keys(u.makes.get(n.id)), n.notes, n.aiInstructions,
    ];
  });
  const vars = registryRows(flow);
  const sheets = [
    { name: 'Flowchart', xml: `${HEAD}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultColWidth="2.7109375" defaultRowHeight="18" customHeight="1"/><cols><col min="1" max="1000" width="2.7109375" customWidth="1"/></cols><sheetData><row r="1" ht="18" customHeight="1">${cellXml(flow.meta.name, 1, 1, 3)}</row><row r="2" ht="18" customHeight="1">${cellXml(flow.meta.description, 1, 2, 0)}</row></sheetData><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="1"/><drawing r:id="rId1"/></worksheet>` },
    { name: 'Steps', xml: sheet(['No.', 'Group', 'Type', 'Step', 'Summary', 'Formula', 'Details', 'Status', 'People', 'Team', 'Comes after', 'Leads to', 'Uses', 'Produces', 'Notes', 'AI instructions'], [6, 20, 12, 28, 32, 36, 30, 12, 20, 14, 28, 28, 24, 24, 36, 40], stepRows) },
    ...(vars.length ? [{ name: 'Variables', xml: sheet(REGISTRY_COLUMNS, [20, 30, 16, 12, 14, 8, 44, 16, 28, 24, 30, 30, 36], vars) }] : []),
  ];
  const type = (part: string, t: string) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`;
  const rel = (id: number, kind: string, target: string) => `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${target}"/>`;
  const rels = (inner: string) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`;
  const font = (b: string, sz: number, c: string) => `<font>${b}<sz val="${sz}"/><color rgb="FF${c}"/><name val="Calibri"/></font>`;
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('/xl/workbook.xml', 'spreadsheetml.sheet.main')}${type('/xl/styles.xml', 'spreadsheetml.styles')}${sheets.map((_, i) => type(`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet')).join('')}${type('/xl/drawings/drawing1.xml', 'drawing')}</Types>`],
    ['_rels/.rels', rels(rel(1, 'officeDocument', 'xl/workbook.xml'))],
    ['xl/workbook.xml', `${HEAD}<workbook ${NS}><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', rels(sheets.map((_, i) => rel(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') + rel(sheets.length + 1, 'styles', 'styles.xml'))],
    ['xl/styles.xml', `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3">${font('', 10, '0F172A')}${font('<b/>', 10, 'FFFFFF')}${font('<b/>', 14, '0F172A')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF334155"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf fontId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fontId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, s.xml]),
    ['xl/worksheets/_rels/sheet1.xml.rels', rels(rel(1, 'drawing', '../drawings/drawing1.xml'))],
    ['xl/drawings/drawing1.xml', drawing(flow)],
  ]);
}

/* ------------------------------------------------------------------ a plain (uncompressed) zip */

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: [name: string, text: string][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  const header = (sig: number, name: Uint8Array, data: Uint8Array, crc: number, extra: number[]) => {
    const isCentral = extra.length > 0;
    const b = new Uint8Array((isCentral ? 46 : 30) + name.length);
    const v = new DataView(b.buffer);
    let o = 0;
    const u16 = (x: number) => (v.setUint16(o, x, true), (o += 2));
    const u32 = (x: number) => (v.setUint32(o, x, true), (o += 4));
    u32(sig);
    if (isCentral) u16(20);
    u16(20); u16(0x0800); u16(0); u16(0); u16(0x21);
    u32(crc); u32(data.length); u32(data.length); u16(name.length); u16(0);
    if (isCentral) {
      u16(0); u16(0); u16(0); u32(0); u32(extra[0]);
    }
    b.set(name, o);
    return b;
  };
  for (const [name, text] of files) {
    const [n, d] = [enc.encode(name), enc.encode(text)];
    const crc = crc32(d);
    central.push(header(0x02014b50, n, d, crc, [at]));
    const h = header(0x04034b50, n, d, crc, []);
    parts.push(h, d);
    at += h.length + d.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let o = 0;
  for (const p of [...parts, ...central, new Uint8Array(end.buffer)]) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
