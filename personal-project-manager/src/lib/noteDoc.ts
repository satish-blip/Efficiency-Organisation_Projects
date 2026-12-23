/**
 * Notes are edited like a Word page but stored as plain Markdown text, so backups, sync, search,
 * checklists, [[links]] and @asks keep reading the same thing they always have.
 *
 *   parseNote(text)      text -> the document the editor shows
 *   serializeNote(doc)   the document -> text
 *
 * Two rules keep people's writing safe:
 *  - A block nobody touched is written back exactly as it was stored (`sources`).
 *  - Every changed line is read back before it is accepted. If typed characters would be mistaken
 *    for formatting (a line starting "1. ", a "*"), they are escaped until they read back the same.
 *
 * Pure functions, no DOM: covered by tests/note-doc.test.mjs.
 */
import { Marked, type Token, type Tokens } from 'marked';

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: DocMark[];
}

/** Where a block came from: its stored text, and what stood between it and the block before. */
export interface BlockSource {
  raw: string;
  index: number;
  gap: string;
}
export interface ParsedNote {
  doc: DocNode;
  /** One entry per block of `doc.content`; null when the block has no text of its own to reuse. */
  sources: (BlockSource | null)[];
}

const md = new Marked({ gfm: true, breaks: false });
md.use({
  extensions: [
    {
      name: 'wikiLink',
      level: 'inline',
      start: (src: string) => src.indexOf('[['),
      tokenizer(src: string) {
        const m = /^\[\[([^\[\]\r\n]{1,140})\]\](?!\()/.exec(src);
        return m ? { type: 'wikiLink', raw: m[0], text: m[1] } : undefined;
      },
    },
  ],
});

const EMPTY_TASK = /^\[([ xX])\]\s*$/;
/** Keeps two lists apart when they are stored next to each other. */
const LIST_BREAK = '<!-- -->';

const para = (content: DocNode[] = []): DocNode => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' });
const isEmptyPara = (n: DocNode) => n.type === 'paragraph' && !(n.content ?? []).some((c) => c.type !== 'hardBreak' && (c.type !== 'text' || (c.text ?? '').trim() !== '' || /\u00a0/.test(c.text ?? '')));
const newlines = (s: string) => s.split('\n').length - 1;
const tail = (s: string) => /\s*$/.exec(s)![0];

/* ------------------------------------------------------------------------- text -> document */

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', deg: '°', plusmn: '±', times: '×', divide: '÷', euro: '€', pound: '£',
  yen: '¥', cent: '¢', sect: '§', para: '¶', laquo: '«', raquo: '»', larr: '←', rarr: '→', uarr: '↑', darr: '↓', ne: '≠', le: '≤', ge: '≥',
  frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ', infin: '∞', check: '✓',
};
const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,30}));/gi;
function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(ENTITY, (m, dec?: string, hex?: string, name?: string) => {
    if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : m;
    const code = dec ? parseInt(dec, 10) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : m;
  });
}

/** Inline HTML that has a button in the editor. Anything else is kept as it is, in one piece. */
function htmlMark(tag: string): DocMark | null {
  const name = /^<([a-z][a-z0-9]*)/i.exec(tag)?.[1].toLowerCase();
  const attr = (a: string) => new RegExp(`\\s${a}=["']([a-z]+)["']`, 'i').exec(tag)?.[1];
  switch (name) {
    case 'span': {
      const color = attr('data-color');
      return color ? { type: 'textColor', attrs: { color } } : null;
    }
    case 'mark':
      return { type: 'noteHighlight', attrs: { hl: attr('data-hl') ?? 'yellow' } };
    case 'u':
    case 'ins':
      return { type: 'underline' };
    case 'b':
    case 'strong':
      return { type: 'bold' };
    case 'i':
    case 'em':
      return { type: 'italic' };
    case 'code':
      return { type: 'code' };
    case 's':
    case 'del':
    case 'strike':
      return { type: 'strike' };
    default:
      return null;
  }
}

const addMark = (marks: DocMark[], m: DocMark): DocMark[] => (marks.some((x) => x.type === m.type) ? marks.map((x) => (x.type === m.type ? m : x)) : [...marks, m]);
const withMarks = (n: DocNode, marks: DocMark[]): DocNode => (marks.length ? { ...n, marks } : n);

function textNodes(raw: string, marks: DocMark[]): DocNode[] {
  const out: DocNode[] = [];
  raw.split('\n').forEach((line, i) => {
    if (i) out.push({ type: 'hardBreak', attrs: { raw: '\n' } });
    const text = decode(line);
    if (text) out.push(withMarks({ type: 'text', text }, marks));
  });
  return out;
}

function inline(tokens: Token[] | undefined, marks: DocMark[] = []): DocNode[] {
  const out: DocNode[] = [];
  const list = tokens ?? [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i] as Tokens.Generic;
    switch (t.type) {
      case 'text':
        if (t.tokens?.length) out.push(...inline(t.tokens, marks));
        else out.push(...textNodes(t.text, marks));
        break;
      case 'escape':
        out.push(withMarks({ type: 'text', text: t.text }, marks));
        break;
      case 'strong':
        out.push(...inline(t.tokens, addMark(marks, { type: 'bold' })));
        break;
      case 'em':
        out.push(...inline(t.tokens, addMark(marks, { type: 'italic' })));
        break;
      case 'del':
        out.push(...inline(t.tokens, addMark(marks, { type: 'strike' })));
        break;
      case 'codespan':
        if (t.text) out.push(withMarks({ type: 'text', text: t.text.replace(/\n/g, ' ') }, addMark(marks, { type: 'code' })));
        break;
      case 'br':
        out.push({ type: 'hardBreak', attrs: { raw: t.raw } });
        break;
      case 'link': {
        const link: DocMark = { type: 'link', attrs: { href: decode(t.href), title: t.title ? decode(t.title) : null } };
        const inner = inline(t.tokens, addMark(marks, link));
        out.push(...(inner.length ? inner : [{ type: 'rawInline', attrs: { source: t.raw } }]));
        break;
      }
      case 'image':
        out.push(withMarks({ type: 'noteImage', attrs: { src: t.href, alt: decode(t.text ?? ''), title: t.title ? decode(t.title) : null } }, marks));
        break;
      case 'wikiLink':
        out.push(withMarks({ type: 'wikiLink', attrs: { target: t.text } }, marks));
        break;
      case 'checkbox':
        break;
      case 'html': {
        const tag = t.raw as string;
        if (/^<br\b/i.test(tag)) {
          out.push({ type: 'hardBreak', attrs: { raw: '<br>' } });
          break;
        }
        const name = /^<([a-z][a-z0-9-]*)/i.exec(tag)?.[1].toLowerCase();
        const mark = htmlMark(tag);
        // Find the matching closing tag among the tokens beside this one.
        let depth = 1;
        let end = i + 1;
        for (; name && end < list.length; end++) {
          const r = list[end].type === 'html' ? list[end].raw.toLowerCase() : '';
          if (r.startsWith(`</${name}`)) depth--;
          else if (new RegExp(`^<${name}\\b`).test(r)) depth++;
          if (!depth) break;
        }
        const closed = !!name && end < list.length;
        if (mark) {
          out.push(...inline(list.slice(i + 1, end), addMark(marks, mark)));
          i = closed ? end : list.length;
        } else if (closed && !tag.endsWith('/>')) {
          out.push({ type: 'rawInline', attrs: { source: list.slice(i, end + 1).map((x) => x.raw).join('') } });
          i = end;
        } else if (!/^<\/(?:span|mark|u|ins|b|strong|i|em|code|s|del|strike)\s*>/i.test(tag)) {
          out.push({ type: 'rawInline', attrs: { source: tag } });
        }
        break;
      }
      default:
        out.push(...textNodes(t.raw ?? '', marks));
    }
  }
  return merge(out);
}

const marksKey = (n: DocNode) => (n.marks?.length ? n.marks.map((m) => JSON.stringify([m.type, m.attrs ?? null])).sort().join() : '');

/** Join neighbouring text with the same formatting: "R", "&", "D" is one run. */
function merge(nodes: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === 'text' && last?.type === 'text' && marksKey(last) === marksKey(n)) out[out.length - 1] = { ...last, text: `${last.text}${n.text}` };
    else out.push(n);
  }
  return out;
}

function listBlocks(t: Tokens.List): DocNode[] {
  const out: DocNode[] = [];
  const start = t.ordered ? Number(t.start) || (t.start === 0 ? 0 : 1) : null;
  t.items.forEach((item, i) => {
    const tokens = [...item.tokens];
    let checked: boolean | null = item.task ? !!item.checked : null;
    // A box with nothing after it yet: Markdown itself does not count it as a checklist line.
    const first = tokens[0] as Tokens.Generic | undefined;
    const bare = first && (first.type === 'text' || first.type === 'paragraph') ? EMPTY_TASK.exec(first.text) : null;
    if (bare) {
      checked = bare[1] !== ' ';
      tokens[0] = { type: 'paragraph', raw: '', text: '', tokens: [] } as Tokens.Paragraph;
    }
    const content = blocks(tokens).nodes;
    if (content[0]?.type !== 'paragraph') content.unshift(para());
    const task = checked !== null;
    const type = task ? 'taskList' : t.ordered ? 'orderedList' : 'bulletList';
    const node: DocNode = task ? { type: 'taskItem', attrs: { checked }, content } : { type: 'listItem', content };
    const last = out[out.length - 1];
    if (last?.type === type) last.content!.push(node);
    else out.push({ type, attrs: { ...(t.ordered ? { start: start! + i } : task ? { start: null } : {}), loose: t.loose }, content: [node] });
  });
  return out;
}

function tableBlock(t: Tokens.Table): DocNode {
  const row = (cells: Tokens.TableCell[], type: string): DocNode => ({
    type: 'tableRow',
    content: cells.map((c, i) => ({ type, attrs: { align: t.align[i] ?? null }, content: [para(inline(c.tokens))] })),
  });
  return { type: 'table', content: [row(t.header, 'tableHeader'), ...t.rows.map((r) => row(r, 'tableCell'))] };
}

function blocks(tokens: Token[]): { nodes: DocNode[]; sources: (BlockSource | null)[]; trailing: number } {
  const nodes: DocNode[] = [];
  const sources: (BlockSource | null)[] = [];
  let gap = '';
  let index = 0;
  const push = (made: DocNode[], raw: string) => {
    const k = newlines(gap);
    // Every blank line beyond the one that separates blocks is an empty paragraph someone left.
    const blanks = nodes.length ? Math.max(0, k - 2) : k;
    for (let i = 0; i < blanks; i++) {
      nodes.push(para());
      sources.push(null);
    }
    for (const n of made) {
      nodes.push(n);
      sources.push(made.length === 1 ? { raw, index, gap } : null);
    }
    index += made.length;
  };
  for (const token of tokens) {
    const t = token as Tokens.Generic;
    if (t.type === 'space') {
      gap += t.raw;
      continue;
    }
    // The checkbox of a list line sits beside its text; the line itself knows whether it is ticked.
    if (t.type === 'checkbox') continue;
    const end = tail(t.raw);
    const raw = t.raw.slice(0, t.raw.length - end.length);
    if (t.type === 'html' && raw.trim() === LIST_BREAK) {
      gap = end;
      continue;
    }
    let made: DocNode[];
    switch (t.type) {
      case 'heading':
        made = [{ type: 'heading', attrs: { level: t.depth }, ...(t.tokens?.length ? { content: inline(t.tokens) } : {}) }];
        break;
      case 'paragraph':
      case 'text':
        made = [para(inline(t.tokens ?? [{ type: 'text', raw: t.raw, text: t.text } as Token]))];
        break;
      case 'list':
        made = listBlocks(t as Tokens.List);
        break;
      case 'blockquote': {
        const inner = blocks(t.tokens ?? []).nodes;
        made = [{ type: 'blockquote', content: inner.length ? inner : [para()] }];
        break;
      }
      case 'code':
        made = [{ type: 'codeBlock', attrs: { language: t.lang || null }, ...(t.text ? { content: [{ type: 'text', text: t.text }] } : {}) }];
        break;
      case 'hr':
        made = [{ type: 'horizontalRule' }];
        break;
      case 'table':
        made = [tableBlock(t as Tokens.Table)];
        break;
      default:
        made = /^<br\s*\/?>$/i.test(raw.trim()) ? [para()] : [{ type: 'rawBlock', attrs: { source: raw } }];
    }
    push(made, raw);
    gap = end;
  }
  return { nodes, sources, trailing: newlines(gap) };
}

export function parseNote(source: string): ParsedNote {
  const { nodes, sources, trailing } = blocks(md.lexer(source));
  const blanks = nodes.length ? Math.max(0, trailing - 1) : trailing;
  for (let i = 0; i < blanks; i++) {
    nodes.push(para());
    sources.push(null);
  }
  if (!nodes.length) return { doc: { type: 'doc', content: [para()] }, sources: [null] };
  return { doc: { type: 'doc', content: nodes }, sources };
}

/* ------------------------------------------------------------------------- document -> text */

type Mode = 'plain' | 'escaped' | 'html';
/** `line`: headings and table cells must stay on one line of text. `item`: the text of a list line. */
type Place = 'block' | 'line' | 'item';

function escapeText(s: string): string {
  return s
    .replace(/[\\`*_~<>[\]]/g, '\\$&')
    .replace(/&(?=#|[a-z])/gi, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/\b(https?|ftp)(?=:\/\/)/gi, '$1\\')
    .replace(/\bwww(?=\.)/gi, 'www\\')
    .replace(/([a-z0-9])@(?=[a-z0-9])/gi, '$1\\@');
}
/** Characters that only mean something at the start of a line. */
const escapeLineStart = (s: string) => s.replace(/^(\s*)([#+=|:-])/gm, '$1\\$2').replace(/^(\s*\d+)([.)])/gm, '$1\\$2');

const autoHref = (href: string, text: string) => href === text || href === `mailto:${text}` || href === `http://${text}`;

function linkTarget(href: string): string {
  return /[\s()<>]/.test(href) ? `<${href.replace(/[<>\n]/g, encodeURIComponent)}>` : href;
}
const linkTitle = (title: unknown) => (title ? ` "${String(title).replace(/["\\]/g, '\\$&').replace(/\n/g, ' ')}"` : '');

function codeSpan(text: string): string {
  let fence = '`';
  while (text.includes(fence)) fence += '`';
  const pad = /^`|`$|^ .*\S.* $/.test(text) ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

function leaf(n: DocNode, mode: Mode, place: Place): string {
  switch (n.type) {
    case 'text': {
      const text = n.text ?? '';
      if (n.marks?.some((m) => m.type === 'code')) {
        // Inside HTML code tags nothing is escaped with "\\", so special characters go in by number.
        return mode === 'html' ? `<code>${text.replace(/[^\w ,.;-]/g, (c) => (c.charCodeAt(0) < 128 ? `&#${c.charCodeAt(0)};` : c))}</code>` : codeSpan(text);
      }
      return mode === 'plain' ? text : escapeText(text);
    }
    case 'hardBreak':
      return mode === 'html' || place === 'line' ? '<br>' : String(n.attrs?.raw ?? '\n');
    case 'wikiLink':
      return `[[${n.attrs?.target}]]`;
    case 'noteImage':
      return `![${escapeText(String(n.attrs?.alt ?? ''))}](${linkTarget(String(n.attrs?.src ?? ''))}${linkTitle(n.attrs?.title)})`;
    case 'rawInline':
      return String(n.attrs?.source ?? '');
    default:
      return '';
  }
}

const HTML_TAG: Record<string, string> = { bold: 'strong', italic: 'em', strike: 'del' };
const DELIMITER: Record<string, string> = { bold: '**', italic: '*', strike: '~~' };

function wrap(m: DocMark, inner: string, nodes: DocNode[], mode: Mode): string {
  if (m.type === 'link') {
    const href = String(m.attrs?.href ?? '');
    const text = nodes.map((n) => n.text ?? '\n').join('');
    if (!m.attrs?.title && autoHref(href, text) && nodes.every((n) => n.type === 'text')) return mode === 'plain' ? text : `<${text}>`;
    return `[${inner}](${linkTarget(href)}${linkTitle(m.attrs?.title)})`;
  }
  if (m.type === 'textColor') return `<span data-color="${m.attrs?.color}">${inner}</span>`;
  if (m.type === 'noteHighlight') return `<mark data-hl="${m.attrs?.hl}">${inner}</mark>`;
  if (m.type === 'underline') return `<u>${inner}</u>`;
  // Spaces at the edges go outside: "** bold**" would not read as bold.
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
  if (!core) return inner;
  if (mode === 'html') return `${before}<${HTML_TAG[m.type]}>${core}</${HTML_TAG[m.type]}>${after}`;
  return `${before}${DELIMITER[m.type]}${core}${DELIMITER[m.type]}${after}`;
}

const KNOWN_MARKS = new Set(['link', 'textColor', 'noteHighlight', 'underline', 'bold', 'italic', 'strike']);
const sameMark = (a: DocMark, b: DocMark) => a.type === b.type && JSON.stringify(a.attrs ?? null) === JSON.stringify(b.attrs ?? null);

function runs(nodes: DocNode[], mode: Mode, place: Place, used: DocMark[] = []): string {
  let out = '';
  for (let i = 0; i < nodes.length; ) {
    const open = (nodes[i].marks ?? []).filter((m) => KNOWN_MARKS.has(m.type) && !used.some((u) => u.type === m.type));
    if (!open.length || nodes[i].type === 'hardBreak') {
      out += leaf(nodes[i], mode, place);
      i++;
      continue;
    }
    // The formatting that reaches furthest goes outermost. Links always do, so they stay whole.
    let best = open[0];
    let reach = 0;
    for (const m of open) {
      let j = i;
      while (j < nodes.length && nodes[j].marks?.some((x) => sameMark(x, m))) j++;
      if (j > reach || (j === reach && m.type === 'link')) {
        best = m;
        reach = j;
      }
    }
    const part = nodes.slice(i, reach);
    out += wrap(best, runs(part, mode, place, [...used, best]), part, mode);
    i = reach;
  }
  return out;
}

/** What a reader sees, for comparing two versions of the same line: characters and their formatting. */
function visible(nodes: DocNode[]): string {
  const cells: string[] = [];
  for (const n of nodes) {
    const marks = (n.marks ?? []).filter((m) => m.type !== 'link' || !autoHref(String(m.attrs?.href), n.text ?? ''));
    const key = marks.length ? marks.map((m) => `${m.type}${m.type === 'link' ? JSON.stringify([m.attrs?.href, m.attrs?.title ?? null]) : (m.attrs?.color ?? m.attrs?.hl ?? '')}`).sort().join() : '';
    if (n.type === 'hardBreak') cells.push('\n');
    else if (n.type === 'text' || n.type === 'wikiLink') for (const ch of n.type === 'text' ? (n.text ?? '') : `[[${n.attrs?.target}]]`) cells.push(/[ \t]/.test(ch) && !key.includes('code') ? ' ' : `${ch}${key}`);
    else cells.push(`${n.type}${JSON.stringify(n.type === 'noteImage' ? [n.attrs?.src, n.attrs?.alt ?? '', n.attrs?.title ?? null] : n.attrs)}${key}`);
  }
  // Spaces at the ends of lines do not show.
  const lines = [[]] as string[][];
  for (const c of cells) {
    if (c === '\n') lines.push([]);
    else lines[lines.length - 1].push(c);
  }
  const text = lines.map((l) => {
    while (l.length && l[0] === ' ') l.shift();
    while (l.length && l[l.length - 1] === ' ') l.pop();
    return l.join('\u0001');
  });
  while (text.length && !text[0]) text.shift();
  while (text.length && !text[text.length - 1]) text.pop();
  return text.join('\n');
}

/** Does this text read back as one plain paragraph with exactly this content? */
function readsBack(text: string, nodes: DocNode[], place: Place): boolean {
  if (place === 'item' && /^\[[ xX]\](\s|$)/.test(text)) return false;
  if (place === 'line' && /[\n]/.test(text)) return false;
  // A heading may start with characters that mean something at the start of a paragraph.
  const parsed = place === 'line' ? blocks(md.lexer(`# ${text}`)).nodes : blocks(md.lexer(text)).nodes;
  return parsed.length === 1 && parsed[0].type === (place === 'line' ? 'heading' : 'paragraph') && visible(parsed[0].content ?? []) === visible(nodes);
}

const lineCache = new Map<string, string>();

/** One run of text and formatting, in the simplest form that reads back the same. */
export function inlineText(content: DocNode[] | undefined, place: Place = 'block'): string {
  // Consecutive pieces of the same text are one piece to the reader.
  const nodes = merge(content ?? []);
  if (!nodes.length) return '';
  const key = place + JSON.stringify(nodes);
  const hit = lineCache.get(key);
  if (hit !== undefined) return hit;
  const trim = (s: string) => s.replace(/^[ \t\n]+|[ \t\n]+$/g, '');
  let text = '';
  for (const mode of ['plain', 'escaped', 'html'] as const) {
    text = trim(runs(nodes, mode, place)).replace(/^\u00a0/, '&nbsp;');
    if (mode !== 'plain' && place !== 'line') text = escapeLineStart(text);
    if (place === 'line' && mode !== 'plain') text = text.replace(/(\s)(#+)$/, '$1\\$2');
    if (readsBack(text, nodes, place)) break;
  }
  if (key.length < 20_000) {
    if (lineCache.size > 4000) lineCache.clear();
    lineCache.set(key, text);
  }
  return text;
}

const indent = (text: string, by: string) => text.split('\n').map((l, i) => (i && l ? by + l : l)).join('\n');

function listText(n: DocNode): string {
  const items = n.content ?? [];
  const from = typeof n.attrs?.start === 'number' ? n.attrs.start : n.type === 'orderedList' ? 1 : null;
  return items
    .map((item, i) => {
      const marker = from === null ? '- ' : `${from + i}. `;
      const box = item.type === 'taskItem' ? `[${item.attrs?.checked ? 'x' : ' '}] ` : '';
      const kids = item.content ?? [];
      const first = inlineText(kids[0]?.type === 'paragraph' ? kids[0].content : undefined, 'item');
      let rest = kids[0]?.type === 'paragraph' ? kids.slice(1) : kids;
      while (rest.length && isEmptyPara(rest[rest.length - 1])) rest = rest.slice(0, -1);
      if (!rest.length) return `${marker}${box}${first}`;
      const body = joinBlocks(rest.map((b) => ({ node: b })));
      if (!first && !box) {
        while (rest.length && isEmptyPara(rest[0])) rest = rest.slice(1);
        return `${marker}${indent(joinBlocks(rest.map((b) => ({ node: b }))), ' '.repeat(marker.length))}`;
      }
      // A list right under its line, unless it starts empty: "a" over "-" would read as a heading.
      // Nor can numbering that starts past 1 follow a line of text directly.
      const tight = /List$/.test(rest[0].type) && [undefined, null, 1].includes(rest[0].attrs?.start as number | null | undefined) && !isEmptyPara(rest[0].content?.[0]?.content?.[0] ?? para());
      return `${marker}${box}${first}${tight ? '\n' : '\n\n'}${' '.repeat(marker.length)}${indent(body, ' '.repeat(marker.length))}`;
    })
    .join(n.attrs?.loose ? '\n\n' : '\n');
}

function tableText(n: DocNode): string {
  // Merged cells (from a pasted Word table) become one filled cell and empty ones beside or below it.
  const rows: string[][] = (n.content ?? []).map(() => []);
  (n.content ?? []).forEach((r, y) => {
    let x = 0;
    for (const c of r.content ?? []) {
      while (rows[y][x] !== undefined) x++;
      const text = (c.content ?? []).map((p) => inlineText(p.content, 'line')).join('<br>').replace(/(?<!\\)\|/g, '\\|');
      const across = Number(c.attrs?.colspan ?? 1);
      const down = Number(c.attrs?.rowspan ?? 1);
      for (let dy = 0; dy < down && y + dy < rows.length; dy++) for (let dx = 0; dx < across; dx++) rows[y + dy][x + dx] = dx || dy ? '' : text;
      x += across;
    }
  });
  const width = Math.max(1, ...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
  const heads = n.content?.[0]?.content ?? [];
  const rule = Array.from({ length: width }, (_, i) => ({ left: ':--', center: ':-:', right: '--:' })[String(heads[i]?.attrs?.align)] ?? '---');
  return [line(rows[0] ?? []), `| ${rule.join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

function blockText(n: DocNode): string {
  switch (n.type) {
    case 'paragraph':
      return inlineText(n.content);
    case 'heading':
      return `${'#'.repeat(Number(n.attrs?.level ?? 1))} ${inlineText(n.content, 'line')}`.trimEnd();
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return listText(n);
    case 'blockquote': {
      const inner = joinBlocks((n.content ?? []).map((b) => ({ node: b })));
      return inner.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
    }
    case 'codeBlock': {
      const text = (n.content ?? []).map((c) => c.text ?? '').join('');
      let fence = '```';
      while (text.includes(fence)) fence += '`';
      return `${fence}${n.attrs?.language ?? ''}\n${text}${text ? '\n' : ''}${fence}`;
    }
    case 'horizontalRule':
      return '___';
    case 'table':
      return tableText(n);
    case 'rawBlock':
      return String(n.attrs?.source ?? '');
    default:
      return (n.content ?? []).map(blockText).join('\n\n');
  }
}

interface Piece {
  node: DocNode;
  source?: BlockSource | null;
}

function joinBlocks(pieces: Piece[]): string {
  let out = '';
  let blanks = 0;
  let last: Piece | null = null;
  for (const p of pieces) {
    if (isEmptyPara(p.node)) {
      blanks++;
      continue;
    }
    const text = p.source ? p.source.raw : blockText(p.node);
    if (!last) out = '\n'.repeat(blanks) + text;
    else {
      const lists = /List$/.test(last.node.type) && /List$/.test(p.node.type);
      const numbered = (n: DocNode) => n.type === 'orderedList' || typeof n.attrs?.start === 'number';
      const wouldJoin = lists && numbered(last.node) === numbered(p.node);
      const asStored = p.source && last.source && p.source.index === last.source.index + 1 && Math.max(0, newlines(p.source.gap) - 2) === blanks;
      if (asStored) out += p.source!.gap || '\n\n';
      else if (wouldJoin && !blanks && last.node.type !== p.node.type) out += '\n';
      else if (wouldJoin) out += `\n\n${LIST_BREAK}\n${'\n'.repeat(blanks + 1)}`;
      else out += `\n\n${'\n'.repeat(blanks)}`;
      out += text;
    }
    blanks = 0;
    last = p;
  }
  return blanks && last ? `${out}\n${'\n'.repeat(blanks)}` : out;
}

/**
 * The note's text. `sourceOf(i)` gives the stored text of block i when it has not been changed since
 * it was loaded, so opening a note and fixing one word never rewrites the rest of it.
 */
export function serializeNote(doc: DocNode, sourceOf?: (i: number) => BlockSource | null | undefined): string {
  return joinBlocks((doc.content ?? []).map((node, i) => ({ node, source: sourceOf?.(i) })));
}

/** Does pasted plain text look like it was written with Markdown formatting? */
export function looksLikeMarkdown(text: string): boolean {
  return /^(?:#{1,6} \S|\s*[-*+] \S|\s*\d+\. \S|> \S|```|\|.+\|\s*$)|\*\*\S.*\*\*|\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\(\S+\)/m.test(text);
}
