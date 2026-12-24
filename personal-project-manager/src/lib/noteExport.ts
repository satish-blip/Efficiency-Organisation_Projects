/**
 * A note as a file for other people and apps: plain text, or a Word document that keeps the
 * pictures, headings, lists, tables and colours. Both are made here, without the network.
 * Pure functions, covered by tests/note-doc.test.mjs.
 */
import { HIGHLIGHT_COLORS, TEXT_COLORS } from './noteColors';
import { parseNote, type DocNode } from './noteDoc';
import { plainText } from './plainText';
import { zip } from './zip';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface NotePicture {
  bytes: Uint8Array;
  ext: 'png' | 'jpeg' | 'gif';
  width: number;
  height: number;
}

/** What a [[link]] says: "goal: Read more" is shown as "Read more". */
const linkLabel = (target: unknown) => String(target).replace(/^(?:goal|project|task|note|person|team)\s*:\s*/i, '');
const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The note's blocks, without a first heading that only repeats the title. */
function blocksOf(title: string, content: string): DocNode[] {
  const blocks = parseNote(content).doc.content ?? [];
  const first = blocks[0];
  return first?.type === 'heading' && first.attrs?.level === 1 && norm(inlineAsText(first)) === norm(title) && title.trim() ? blocks.slice(1) : blocks;
}

/** Every picture in the note, once each. */
export function picturesIn(content: string): string[] {
  const found = new Set<string>();
  const walk = (n: DocNode) => {
    if (n.type === 'noteImage') found.add(String(n.attrs?.src));
    n.content?.forEach(walk);
  };
  walk(parseNote(content).doc);
  return [...found];
}

/** "prompt-designing-2026-12-24": letters and digits only, which every system accepts. */
export function noteFileName(title: string, day: string): string {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  return `${slug || 'sundial-note'}-${day}`;
}

/* ---------------------------------------------------------------------------- Plain text */

function inlineAsText(n: DocNode): string {
  let out = '';
  (n.content ?? []).forEach((c, i, all) => {
    if (c.type === 'text') {
      out += c.text;
      const href = c.marks?.find((m) => m.type === 'link')?.attrs?.href;
      const next = all[i + 1]?.marks?.find((m) => m.type === 'link')?.attrs?.href;
      if (href && href !== next && !out.endsWith(String(href).replace(/^mailto:/, ''))) out += ` (${href})`;
    } else if (c.type === 'hardBreak') out += '\n';
    else if (c.type === 'wikiLink') out += linkLabel(c.attrs?.target);
    else if (c.type === 'noteImage') out += `[picture${c.attrs?.alt ? `: ${c.attrs.alt}` : ''}]`;
    else if (c.type === 'rawInline') out += plainText(String(c.attrs?.source ?? ''));
  });
  return out;
}

const indentRest = (text: string, by: string) => text.split('\n').map((l, i) => (i && l ? by + l : l)).join('\n');

function blockAsText(n: DocNode): string {
  switch (n.type) {
    case 'bulletList':
    case 'orderedList':
    case 'taskList': {
      const from = Number(n.attrs?.start ?? 1);
      return (n.content ?? [])
        .map((item, i) => {
          const mark = n.type === 'orderedList' ? `${from + i}. ` : item.type === 'taskItem' ? (item.attrs?.checked ? '[x] ' : '[ ] ') : '- ';
          return mark + indentRest((item.content ?? []).map(blockAsText).join('\n'), ' '.repeat(n.type === 'orderedList' ? mark.length : 2));
        })
        .join('\n');
    }
    case 'table':
      return (n.content ?? []).map((row) => (row.content ?? []).map((cell) => (cell.content ?? []).map(inlineAsText).join(' ').replace(/\s+/g, ' ')).join('\t')).join('\n');
    case 'blockquote':
      return (n.content ?? []).map(blockAsText).join('\n').replace(/^/gm, '  ');
    case 'horizontalRule':
      return '----------------------------------------';
    case 'rawBlock':
      return plainText(String(n.attrs?.source ?? ''));
    default:
      return inlineAsText(n);
  }
}

export function noteText(title: string, content: string): string {
  const blocks = blocksOf(title, content);
  const body = blocks.map((b, i) => {
    // A heading, table or list starts after an empty line; lines of text stay together, as on the page.
    const gap = i && (b.type !== 'paragraph' || blocks[i - 1].type !== 'paragraph') ? '\n' : '';
    return gap + blockAsText(b);
  });
  const name = title.trim();
  return `${name ? `${name}\n${'='.repeat(Math.min(72, name.length))}\n\n` : ''}${body.join('\n').trim()}\n`;
}

/* ------------------------------------------------------------------------- Word document */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
/** Word measures text in twentieths of a point and pictures in 914400ths of an inch. */
const STEP = 360;
const EMU_PER_PIXEL = 9525;
const PAGE_WIDTH = 9026;
const MAX_PICTURE = { width: 600, height: 860 };

const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .toWellFormed()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const hex = (list: readonly { id: string; swatch: string }[], id: unknown) => list.find((c) => c.id === id)?.swatch.slice(1).toUpperCase();

/** Where a paragraph sits: its style, its list number, and how far in it is. */
interface Place {
  style?: string;
  list?: { num: number; level: number };
  indent?: number;
  bold?: boolean;
}

class DocxWriter {
  private rels: string[] = [];
  private nums: string[] = [];
  private media = new Map<string, { rel: string; file: string; pic: NotePicture }>();
  private links = new Map<string, string>();
  private pictureNo = 0;
  private pictures: Map<string, NotePicture>;
  constructor(pictures: Map<string, NotePicture>) {
    this.pictures = pictures;
  }

  private rel(type: string, target: string, external = false): string {
    // rId1 and rId2 are the styles and the list numbering.
    const id = `rId${this.rels.length + 3}`;
    this.rels.push(`<Relationship Id="${id}" Type="${R}/${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ''}/>`);
    return id;
  }

  private text(text: string, props = ''): string {
    const parts = text.split(/(\n|\t)/).filter(Boolean).map((t) => (t === '\n' ? '<w:br/>' : t === '\t' ? '<w:tab/>' : `<w:t xml:space="preserve">${esc(t)}</w:t>`));
    return parts.length ? `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${parts.join('')}</w:r>` : '';
  }

  private props(n: DocNode, at: Place): string {
    const has = (t: string) => n.marks?.find((m) => m.type === t);
    const color = hex(TEXT_COLORS, has('textColor')?.attrs?.color);
    const fill = has('noteHighlight') ? hex(HIGHLIGHT_COLORS, has('noteHighlight')!.attrs?.hl ?? 'yellow') : has('code') ? 'F1F1F4' : undefined;
    const link = has('link');
    // Word wants these in this order.
    return [
      has('code') && '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>',
      (has('bold') || at.bold) && '<w:b/>',
      has('italic') && '<w:i/>',
      has('strike') && '<w:strike/>',
      (color || link) && `<w:color w:val="${color ?? '2563EB'}"/>`,
      (has('underline') || link) && '<w:u w:val="single"/>',
      fill && `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`,
    ].filter(Boolean).join('');
  }

  private picture(n: DocNode, room: number): string {
    const src = String(n.attrs?.src ?? '');
    const pic = this.pictures.get(src);
    const alt = String(n.attrs?.alt || 'Picture');
    if (!pic) return this.text(`[picture: ${alt}]`);
    let m = this.media.get(src);
    if (!m) {
      const file = `media/image${this.media.size + 1}.${pic.ext}`;
      this.media.set(src, (m = { rel: this.rel('image', file), file, pic }));
    }
    const scale = Math.min(1, room / pic.width, MAX_PICTURE.height / pic.height);
    const size = `cx="${Math.max(1, Math.round(pic.width * scale * EMU_PER_PIXEL))}" cy="${Math.max(1, Math.round(pic.height * scale * EMU_PER_PIXEL))}"`;
    const id = ++this.pictureNo;
    return (
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/><wp:docPr id="${id}" name="Picture ${id}" descr="${esc(alt)}"/>` +
      `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${m.rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
      '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    );
  }

  private runs(content: DocNode[] | undefined, at: Place, room: number): string {
    return (content ?? [])
      .map((n) => {
        const props = this.props(n, at);
        let run = '';
        if (n.type === 'text') run = this.text(n.text ?? '', props);
        else if (n.type === 'hardBreak') run = '<w:r><w:br/></w:r>';
        else if (n.type === 'wikiLink') run = this.text(linkLabel(n.attrs?.target), props);
        else if (n.type === 'noteImage') run = this.picture(n, room);
        else if (n.type === 'rawInline') run = this.text(plainText(String(n.attrs?.source ?? '')), props);
        const href = String(n.marks?.find((m) => m.type === 'link')?.attrs?.href ?? '');
        if (!run || !/^(?:https?:|mailto:)/i.test(href)) return run;
        let id = this.links.get(href);
        if (!id) this.links.set(href, (id = this.rel('hyperlink', href, true)));
        return `<w:hyperlink r:id="${id}">${run}</w:hyperlink>`;
      })
      .join('');
  }

  private para(runs: string, at: Place = {}): string {
    const props =
      (at.style ? `<w:pStyle w:val="${at.style}"/>` : '') +
      (at.list ? `<w:numPr><w:ilvl w:val="${at.list.level}"/><w:numId w:val="${at.list.num}"/></w:numPr>` : '') +
      (at.indent && !at.list ? `<w:ind w:left="${at.indent}"/>` : '');
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${runs}</w:p>`;
  }

  private room = (at: Place) => MAX_PICTURE.width - (at.indent ?? 0) / 15;

  private list(n: DocNode, at: Place, depth: number): string {
    const level = Math.min(depth, 8);
    const indent = STEP * (level + 1);
    // Each numbered list counts for itself, so each gets its own number in Word.
    let num = 1;
    if (n.type === 'orderedList') {
      num = this.nums.length + 2;
      this.nums.push(`<w:num w:numId="${num}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${Number(n.attrs?.start ?? 1)}"/></w:lvlOverride></w:num>`);
    }
    return (n.content ?? [])
      .map((item) => {
        const [first, ...rest] = item.content ?? [];
        const inside: Place = { style: at.style, indent };
        const box = item.type === 'taskItem' ? this.text(item.attrs?.checked ? '☒ ' : '☐ ') : '';
        const lead = first?.type === 'paragraph' ? this.runs(first.content, inside, this.room(inside)) : '';
        const line = this.para(box + lead, box ? inside : { ...inside, list: { num, level } });
        return line + (first && first.type !== 'paragraph' ? [first, ...rest] : rest).map((b) => this.block(b, inside, depth + 1)).join('');
      })
      .join('');
  }

  private table(n: DocNode): string {
    const rows = n.content ?? [];
    const cols = Math.max(1, ...rows.map((r) => r.content?.length ?? 0));
    const width = Math.floor(PAGE_WIDTH / cols);
    const cell = (c: DocNode | undefined) => {
      const at: Place = { bold: c?.type === 'tableHeader' };
      const body = (c?.content?.length ? c.content : [{ type: 'paragraph' }]).map((p) => this.para(this.runs(p.content, at, MAX_PICTURE.width / cols - 16))).join('');
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${at.bold ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/>' : ''}</w:tcPr>${body}</w:tc>`;
    };
    return (
      `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${width * cols}" w:type="dxa"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>` +
      rows.map((r) => `<w:tr>${Array.from({ length: cols }, (_, i) => cell(r.content?.[i])).join('')}</w:tr>`).join('') +
      // Word joins two tables that touch, and needs a paragraph after the last one.
      `</w:tbl>${this.para('')}`
    );
  }

  block(n: DocNode, at: Place = {}, depth = 0): string {
    switch (n.type) {
      case 'heading':
        return this.para(this.runs(n.content, at, this.room(at)), { ...at, style: `Heading${n.attrs?.level ?? 1}` });
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return this.list(n, at, depth);
      case 'blockquote':
        return (n.content ?? []).map((b) => this.block(b, { ...at, style: 'Quote' }, depth)).join('');
      case 'codeBlock':
        return this.para(this.text((n.content ?? []).map((t) => t.text ?? '').join('')), { ...at, style: 'Code' });
      case 'horizontalRule':
        return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A1A1AA"/></w:pBdr></w:pPr></w:p>';
      case 'table':
        return this.table(n);
      case 'rawBlock':
        return this.para(this.text(plainText(String(n.attrs?.source ?? ''))), at);
      default:
        return this.para(this.runs(n.content, at, this.room(at)), at);
    }
  }

  file(title: string, blocks: DocNode[]): Uint8Array<ArrayBuffer> {
    const body = (title.trim() ? this.para(this.text(title.trim()), { style: 'Title' }) : '') + blocks.map((b) => this.block(b)).join('');
    const media = [...this.media.values()];
    return zip([
      [
        '[Content_Types].xml',
        `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
          [...new Set(media.map((m) => m.pic.ext))].map((e) => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('') +
          ['document.main', 'styles', 'numbering'].map((p) => `<Override PartName="/word/${p.split('.')[0]}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${p}+xml"/>`).join('') +
          '</Types>',
      ],
      ['_rels/.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`],
      [
        'word/document.xml',
        `${XML}<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
          `<w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      ],
      ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/>${this.rels.join('')}</Relationships>`],
      ['word/styles.xml', STYLES],
      ['word/numbering.xml', `${XML}<w:numbering xmlns:w="${W}">${levels(1)}${levels(2)}<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>${this.nums.join('')}</w:numbering>`],
      ...media.map((m): [string, Uint8Array] => [`word/${m.file}`, m.pic.bytes]),
    ]);
  }
}

/** List kind 1 is bullets, 2 is numbers; nine levels deep, as Word allows. */
const levels = (kind: 1 | 2) =>
  `<w:abstractNum w:abstractNumId="${kind}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => {
    const mark = kind === 2 ? `<w:numFmt w:val="${['decimal', 'lowerLetter', 'lowerRoman'][i % 3]}"/><w:lvlText w:val="%${i + 1}."/>` : `<w:numFmt w:val="bullet"/><w:lvlText w:val="${i % 2 ? '◦' : '•'}"/>`;
    return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/>${mark}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${STEP * (i + 1)}" w:hanging="${STEP}"/></w:pPr></w:lvl>`;
  }).join('')}</w:abstractNum>`;

const style = (id: string, name: string, para: string, run: string) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${para}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;

const STYLES =
  `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>` +
  '<w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
  `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('')}</w:tblBorders></w:tblPr></w:style>` +
  style('Title', 'Title', '<w:spacing w:after="160"/>', '<w:b/><w:sz w:val="40"/><w:szCs w:val="40"/>') +
  [32, 28, 25, 23, 22, 22].map((size, i) => style(`Heading${i + 1}`, `heading ${i + 1}`, `<w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="${i}"/>`, `<w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`)).join('') +
  style('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="A1A1AA"/></w:pBdr><w:ind w:left="240"/>', '<w:i/><w:color w:val="52525B"/>') +
  style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F4F4F5"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/>') +
  '</w:styles>';

/** The note as a Word document. Pictures missing from the map are named in the text instead. */
export function noteDocx(title: string, content: string, pictures: Map<string, NotePicture>): Uint8Array<ArrayBuffer> {
  return new DocxWriter(pictures).file(title, blocksOf(title, content));
}
