/**
 * What the notes editor can hold: ordinary writing (headings, lists, checklists, tables, pictures,
 * colours) plus Sundial's own pieces, links to goals or tasks and @mentions. Node and mark names
 * match lib/noteDoc.ts, which turns the page into stored text and back.
 */
import { Extension, InputRule, Mark, Node, mergeAttributes, type AnyExtension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import Code from '@tiptap/extension-code';
import HardBreak from '@tiptap/extension-hard-break';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { highlightMentions, mentionRegex } from '@/lib/asks';
import { isBlobRef, resolveBlobUrl } from '@/db/blobs';
import { renderMarkdown, SAFE_HREF, SAFE_HIGHLIGHT, SAFE_IMG, SAFE_TEXT_COLOR } from '@/lib/markdown';
import { renderWikiLinksInHtml, resolveWikiTarget, type NoteEntity, type NoteEntityKind } from '@/lib/noteLinks';

/** Live values the page's own pieces read; the editor component keeps them up to date. */
export interface NoteEditorContext {
  entities: NoteEntity[];
  people: { id: string; name: string }[];
  placeholder: string;
  openLink?: (kind: NoteEntityKind, id: string) => void;
  openImage?: (src: string) => void;
  /** Redraw functions of the [[links]] on the page, called when a goal or task is renamed. */
  redraw: Set<() => void>;
}

export const emptyContext = (): NoteEditorContext => ({ entities: [], people: [], placeholder: '', redraw: new Set() });

const TextColor = Mark.create({
  name: 'textColor',
  addAttributes: () => ({ color: { default: 'red', parseHTML: (el) => el.getAttribute('data-color'), renderHTML: (a) => ({ 'data-color': a.color }) } }),
  parseHTML: () => [{ tag: 'span[data-color]', getAttrs: (el) => (SAFE_TEXT_COLOR.test(el.getAttribute('data-color') ?? '') ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

const NoteHighlight = Mark.create({
  name: 'noteHighlight',
  addAttributes: () => ({
    hl: {
      default: 'yellow',
      parseHTML: (el) => (SAFE_HIGHLIGHT.test(el.getAttribute('data-hl') ?? '') ? el.getAttribute('data-hl') : 'yellow'),
      renderHTML: (a) => ({ 'data-hl': a.hl }),
    },
  }),
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', HTMLAttributes, 0],
});

/** Details of how a line was stored that the reader does not see, kept so it is stored the same way. */
const StoredDetails = Extension.create({
  name: 'storedDetails',
  addGlobalAttributes: () => [
    { types: ['bulletList', 'orderedList', 'taskList'], attributes: { loose: { default: false, rendered: false } } },
    { types: ['taskList'], attributes: { start: { default: null, rendered: false } } },
    { types: ['hardBreak'], attributes: { raw: { default: '\n', rendered: false } } },
  ],
});

const NoteImage = Node.create({
  name: 'noteImage',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: '' }, alt: { default: '' }, title: { default: null } }),
  // Pictures on someone's hard disk (Word pastes "file://" links) cannot be read, so they are left out.
  parseHTML: () => [
    {
      tag: 'img[src]',
      getAttrs: (el) => {
        const src = el.getAttribute('data-src') ?? el.getAttribute('src') ?? '';
        return SAFE_IMG.test(src) || /^https?:/i.test(src) ? { src, alt: el.getAttribute('alt') ?? '', title: el.getAttribute('title') } : false;
      },
    },
  ],
  // The real address travels in data-src: a copied picture must not be fetched from anywhere.
  renderHTML: ({ HTMLAttributes: { src, ...rest } }) => ['img', mergeAttributes(rest, { 'data-src': src, src: SAFE_IMG.test(src) && !isBlobRef(src) ? src : '' })],
  addNodeView() {
    const ctx = this.options as { ctx: NoteEditorContext };
    return ({ node }) => {
      const src = String(node.attrs.src);
      if (!SAFE_IMG.test(src)) {
        // Remote pictures would tell their server who read the note and when: show a link instead.
        const a = document.createElement('a');
        a.className = 'note-remote-image';
        a.textContent = `🖼 ${node.attrs.alt || 'image'} (not loaded)`;
        if (/^https?:/i.test(src)) a.href = src;
        a.title = 'Images from other sites are not loaded automatically, for privacy';
        a.addEventListener('click', (e) => e.preventDefault());
        return { dom: a };
      }
      const img = document.createElement('img');
      img.alt = node.attrs.alt || 'Picture';
      img.draggable = true;
      img.dataset.ref = src;
      if (isBlobRef(src)) void resolveBlobUrl(src).then((url) => (url ? (img.src = url) : (img.alt = `${img.alt} (picture not found on this device)`)));
      else img.src = src;
      img.addEventListener('dblclick', () => img.src && ctx.ctx.openImage?.(img.src));
      return { dom: img };
    };
  },
  addOptions: () => ({ ctx: emptyContext() }),
});

const WikiLink = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addOptions: () => ({ ctx: emptyContext() }),
  addAttributes: () => ({ target: { default: '', parseHTML: (el) => el.getAttribute('data-wiki'), renderHTML: (a) => ({ 'data-wiki': a.target }) } }),
  parseHTML: () => [{ tag: 'span[data-wiki]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', HTMLAttributes, `[[${node.attrs.target}]]`],
  renderText: ({ node }) => `[[${node.attrs.target}]]`,
  addNodeView() {
    const { ctx } = this.options as { ctx: NoteEditorContext };
    return ({ node }) => {
      const dom = document.createElement('span');
      const draw = () => {
        const found = resolveWikiTarget(node.attrs.target, ctx.entities);
        dom.textContent = '';
        dom.className = `orbit-wikilink${found ? '' : ' orbit-wikilink-missing'}`;
        dom.title = found ? `Open ${found.kind}: ${found.label}` : 'Not linked yet';
        if (found) {
          dom.dataset.orbitKind = found.kind;
          dom.setAttribute('role', 'link');
          const dot = document.createElement('span');
          dot.className = 'orbit-wikilink-dot';
          dot.style.background = found.color;
          dom.append(dot);
        }
        dom.append(found?.label ?? node.attrs.target);
      };
      draw();
      ctx.redraw.add(draw);
      dom.addEventListener('click', () => {
        const found = resolveWikiTarget(node.attrs.target, ctx.entities);
        if (found) ctx.openLink?.(found.kind, found.id);
      });
      return { dom, destroy: () => ctx.redraw.delete(draw) };
    };
  },
  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^\[\]\r\n]{1,140})\]\]$/,
        handler: ({ range, match, chain }) => {
          chain().insertContentAt(range, { type: this.name, attrs: { target: match[1] } }).run();
        },
      }),
    ];
  },
});

/** Something stored in the note that has no button here (a <details> block, a <kbd> key): shown, movable, deletable, and kept word for word. */
const rawNode = (name: 'rawBlock' | 'rawInline') =>
  Node.create({
    name,
    group: name === 'rawBlock' ? 'block' : 'inline',
    inline: name === 'rawInline',
    atom: true,
    selectable: true,
    addOptions: () => ({ ctx: emptyContext() }),
    addAttributes: () => ({ source: { default: '', parseHTML: (el) => el.getAttribute('data-raw'), renderHTML: (a) => ({ 'data-raw': a.source }) } }),
    parseHTML: () => [{ tag: name === 'rawBlock' ? 'div[data-raw]' : 'span[data-raw]' }],
    renderHTML: ({ HTMLAttributes }) => [name === 'rawBlock' ? 'div' : 'span', HTMLAttributes],
    renderText: ({ node }) => node.attrs.source,
    addNodeView() {
      const { ctx } = this.options as { ctx: NoteEditorContext };
      return ({ node }) => {
        const dom = document.createElement(name === 'rawBlock' ? 'div' : 'span');
        dom.className = 'note-raw';
        const source = String(node.attrs.source);
        const html = highlightMentions(renderWikiLinksInHtml(renderMarkdown(source), ctx.entities), ctx.people);
        const tpl = document.createElement('template');
        tpl.innerHTML = name === 'rawInline' ? html.trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1') : html;
        if (tpl.content.textContent?.trim() || tpl.content.querySelector('img, input, hr')) dom.append(tpl.content);
        else {
          // A comment or a web address definition: nothing to show, but worth seeing that it is there.
          const code = document.createElement('code');
          code.textContent = source;
          dom.append(code);
        }
        return { dom };
      };
    },
  });

/** Highlights @mentions of people on the team while typing. */
const Mentions = Extension.create({
  name: 'mentions',
  addOptions: () => ({ ctx: emptyContext() }),
  addProseMirrorPlugins() {
    const { ctx } = this.options as { ctx: NoteEditorContext };
    const key = new PluginKey<DecorationSet>('mentions');
    const build = (doc: import('@tiptap/pm/model').Node) => {
      const re = mentionRegex(ctx.people);
      if (!re) return DecorationSet.empty;
      const found: Decoration[] = [];
      doc.descendants((node, pos, parent) => {
        if (!node.isText || !node.text?.includes('@') || parent?.type.spec.code || node.marks.some((m) => m.type.spec.code)) return;
        for (const m of node.text.matchAll(re)) {
          const from = pos + m.index + m[0].lastIndexOf(`@${m[1]}`);
          found.push(Decoration.inline(from, from + m[1].length + 1, { class: 'orbit-mention' }));
        }
      });
      return DecorationSet.create(doc, found);
    };
    return [
      new Plugin({
        key,
        state: { init: (_, s) => build(s.doc), apply: (tr, old) => (tr.docChanged || tr.getMeta('refreshMentions') ? build(tr.doc) : old) },
        props: { decorations: (s) => key.getState(s) },
      }),
    ];
  },
});

const isWebAddress = (url: string) => /^(?:https?:\/\/|www\.|mailto:)/i.test(url);

export function noteExtensions(ctx: NoteEditorContext): AnyExtension[] {
  return [
    StarterKit.configure({
      code: false,
      hardBreak: false,
      trailingNode: false,
      link: {
        openOnClick: false,
        defaultProtocol: 'https',
        // "report.pdf" is a file name, not a web address.
        shouldAutoLink: isWebAddress,
        isAllowedUri: (url) => SAFE_HREF.test(url.trim()) || !/^[a-z][a-z0-9+.-]*:/i.test(url.trim()),
        HTMLAttributes: { target: '_blank', rel: 'noreferrer noopener', title: null },
      },
    }),
    // Bold or coloured code is allowed: older notes have it.
    Code.extend({ excludes: '' }),
    // Ctrl+Enter saves a task, so only Shift+Enter makes a new line in the same paragraph.
    HardBreak.extend({
      addKeyboardShortcuts() {
        return { 'Shift-Enter': () => this.editor.commands.setHardBreak() };
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => node.firstChild?.textContent || 'New checklist line' } }),
    TableKit.configure({ table: { resizable: false }, tableCell: false, tableHeader: false }),
    // A cell is stored as one line of text, so it holds paragraphs, not lists.
    TableCell.extend({ content: 'paragraph+' }),
    TableHeader.extend({ content: 'paragraph+' }),
    StoredDetails,
    TextColor,
    NoteHighlight,
    NoteImage.configure({ ctx }),
    WikiLink.configure({ ctx }),
    rawNode('rawBlock').configure({ ctx }),
    rawNode('rawInline').configure({ ctx }),
    Mentions.configure({ ctx }),
    Placeholder.configure({ placeholder: () => ctx.placeholder }),
  ];
}
