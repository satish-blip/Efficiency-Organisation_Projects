import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EditorContent, getSchema, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { EditorState, NodeSelection, Selection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Slice, Fragment } from '@tiptap/pm/model';
import {
  Bold, Code, Columns3, Copy, ExternalLink, Hash, Highlighter, Image, Italic, Link2, List, ListChecks, ListOrdered, Maximize2, Minus, Network, Palette, Quote, Redo2,
  RemoveFormatting, Rows3, SquareCode, Strikethrough, Table, Trash2, Underline, Undo2, X,
} from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { Input, NativeSelect } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { openWebLink } from '@/lib/desktop';
import { SAFE_HREF, SAFE_IMG } from '@/lib/markdown';
import { HIGHLIGHT_COLORS, TEXT_COLORS } from '@/lib/noteColors';
import { copyPicture, lastCopiedPicture } from '@/lib/pictures';
import { looksLikeMarkdown, parseNote, serializeNote, type BlockSource, type DocNode } from '@/lib/noteDoc';
import { formatWikiLink, type NoteEntity, type NoteEntityKind } from '@/lib/noteLinks';
import { saveBlob } from '@/db/blobs';
import { toast } from '@/store/toast';
import { getSettings, useSettings } from '@/store/settings';
import { cn, readFileAsDataURL } from '@/lib/utils';
import { usePersistentState } from '@/hooks/usePersistentState';
import { emptyContext, noteExtensions } from './noteExtensions';
import { CurrentLine } from './CurrentLine';
import { LineNumbers } from './LineNumbers';

/**
 * The notes page: what you see is what you write, like Word or OneNote. No formatting codes are
 * ever shown. The text is stored as Markdown behind the scenes (lib/noteDoc.ts), so everything
 * that reads notes (search, checklists, asks, mind map, backups) works as before.
 */
type TextStyle = 'text' | '1' | '2' | '3' | '4' | '5' | '6';
const MAX_IMAGE = 2 * 1024 * 1024;

const schema = getSchema(noteExtensions(emptyContext()));

/** The page for a stored text. If anything about it can't be shown, it is kept whole in one block. */
function openText(text: string): { doc: DocNode; sources: (BlockSource | null)[] } {
  try {
    const parsed = parseNote(text);
    schema.nodeFromJSON(parsed.doc).check();
    return parsed;
  } catch (e) {
    console.warn('Note shown as stored text', e);
    return { doc: { type: 'doc', content: [{ type: 'rawBlock', attrs: { source: text } }] }, sources: [{ raw: text, index: 0, gap: '' }] };
  }
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The picture, when it is the only thing selected. */
function onlyPicture({ selection }: EditorState): string | null {
  if (selection.empty) return null;
  if (selection instanceof NodeSelection) return selection.node.type.name === 'noteImage' ? String(selection.node.attrs.src) : null;
  const found: string[] = [];
  let other = false;
  selection.content().content.descendants((n) => {
    if (n.type.name === 'noteImage') found.push(String(n.attrs.src));
    else if (n.isText ? n.text!.trim() : n.isLeaf) other = true;
  });
  return !other && found.length === 1 ? found[0] : null;
}
/** A first line "# Title" that only repeats the note's title (shown above the page) stays hidden. */
function repeatedTitle(text: string, title?: string): string {
  if (!title?.trim()) return '';
  const m = /^\s*#\s+(.+?)\s*#*\s*(\r?\n|$)/.exec(text);
  return m && norm(m[1]) === norm(title) ? /^\s*#[^\n]*(?:\n\s*(?=\n|\S)|$)/.exec(text)?.[0] ?? '' : '';
}

export interface NoteTextEditorProps {
  value: string;
  onChange: (v: string) => void;
  minHeight?: number;
  /** Stretch the page to fill all available vertical space. */
  fillHeight?: boolean;
  className?: string;
  /** The title already shown above the page. */
  title?: string;
  placeholder?: string;
  /** Offer line numbers down the left margin (on until switched off, remembered). */
  lineNumbers?: boolean;
  /** Esc in the text, when no menu is open. The editor uses the key itself, so the page can't hear it. */
  onEscape?: () => void;
  /** Team members: their @mentions are highlighted. */
  people?: { id: string; name: string }[];
  /** Goals, projects, tasks, notes and people that can be linked in the text. */
  entities?: NoteEntity[];
  /** Called when the person clicks a link to a goal, project, task or note. */
  onOpenLink?: (kind: NoteEntityKind, id: string) => void;
}

interface Suggest {
  from: number;
  to: number;
  query: string;
  trigger: '[[' | '@';
  left: number;
  top: number;
  above: boolean;
}

const isMacKeyboard = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

function openNoteLink(href: string): void {
  if (SAFE_HREF.test(href.trim())) openWebLink(href.trim());
}

export function NoteTextEditor({ value, onChange, minHeight = 260, fillHeight = false, className, title, placeholder = 'Start typing here…', lineNumbers = false, onEscape, people, entities, onOpenLink }: NoteTextEditorProps) {
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [active, setActive] = useState(0);
  const [numbersOn, setNumbersOn] = usePersistentState('note-line-numbers', true);
  const numbered = lineNumbers && numbersOn;
  const lineHighlight = useSettings((s) => s.lineHighlight);
  const box = useRef<HTMLDivElement>(null);
  const [ctx] = useState(emptyContext);
  Object.assign(ctx, { people: people ?? [], entities: entities ?? [], placeholder, openLink: onOpenLink, openImage: setLightboxSrc });

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  /** The text as stored now, the hidden title line, and the page it was opened as. */
  const stored = useRef({ value, hidden: repeatedTitle(value, title) });
  const opened = useRef<{ doc: PMNode | null; text: string }>({ doc: null, text: '' });
  const sources = useRef(new WeakMap<PMNode, BlockSource>());

  const remember = (doc: PMNode, from: (BlockSource | null)[], text: string) => {
    sources.current = new WeakMap();
    doc.forEach((node, _, i) => {
      if (from[i]) sources.current.set(node, from[i]);
    });
    opened.current = { doc, text };
  };

  const [initial] = useState(() => {
    const text = value.slice(stored.current.hidden.length);
    return { text, ...openText(text) };
  });

  const emit = (editor: Editor) => {
    const { doc } = editor.state;
    const text =
      opened.current.doc && doc.eq(opened.current.doc)
        ? opened.current.text
        : serializeNote({ type: 'doc', content: Array.from({ length: doc.childCount }, (_, i) => doc.child(i).toJSON() as DocNode) }, (i) => sources.current.get(doc.child(i)));
    const { hidden } = stored.current;
    const next = hidden && text && !hidden.endsWith('\n') ? `${hidden}\n\n${text}` : hidden + text;
    if (next === stored.current.value) return;
    stored.current.value = next;
    onChangeRef.current(next);
  };

  const locate = (editor: Editor) => {
    const { selection } = editor.state;
    const $at = selection.$from;
    if (!selection.empty || !ctx.entities.length || !$at.parent.isTextblock || $at.parent.type.spec.code || !editor.view.hasFocus()) return setSuggest(null);
    const before = $at.parent.textBetween(Math.max(0, $at.parentOffset - 60), $at.parentOffset, '\n', '\ufffc');
    const m = /(?:^|[\s(\ufffc])(\[\[|@)([^[\]\n@\ufffc]{0,40})$/.exec(before);
    const area = box.current?.getBoundingClientRect();
    if (!m || !area) return setSuggest(null);
    const at = editor.view.coordsAtPos($at.pos);
    const above = at.bottom + 240 > window.innerHeight && at.top > 260;
    setSuggest((old) => {
      if (old?.query !== m[2]) setActive(0);
      return {
        from: $at.pos - m[1].length - m[2].length,
        to: $at.pos,
        query: m[2],
        trigger: m[1] as '[[' | '@',
        left: Math.max(4, Math.min(at.left - area.left, area.width - 300)),
        top: above ? at.top - area.top - 4 : at.bottom - area.top + 4,
        above,
      };
    });
  };

  const addImage = useCallback(async (editor: Editor, file: File | undefined, at?: number) => {
    if (!file) return;
    if (file.size > MAX_IMAGE) {
      toast('Image is larger than 2 MB', { tone: 'error', description: 'Use a smaller image or link to it instead.' });
      return;
    }
    const src = await saveBlob(await readFileAsDataURL(file), file.type || 'image/png', file.size);
    if (editor.isDestroyed) return;
    editor.chain().focus().insertContentAt(at ?? editor.state.selection, { type: 'noteImage', attrs: { src, alt: file.name } }).run();
  }, []);

  const history = (editor: Editor, dir: 'undo' | 'redo', fromKeyboard = false) => {
    const done = editor.chain().focus()[dir]().run();
    if (done && fromKeyboard && getSettings().shortcutToasts) toast(dir === 'undo' ? 'Undone' : 'Redone', { duration: 1800 });
  };

  const editorRef = useRef<Editor | null>(null);
  const editor = useEditor({
    extensions: useMemo(() => noteExtensions(ctx), [ctx]),
    content: initial.doc,
    // Lists start as you type them ("- ", "1. ", "[ ] "), as in Word. Typed stars, underscores, # and > stay as typed.
    enableInputRules: ['bulletList', 'orderedList', 'taskItem', 'horizontalRule', 'wikiLink'],
    enablePasteRules: ['link'],
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: 'prose-orbit note-page', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note text', spellcheck: 'true' },
      handleKeyDown: (_view, e) => {
        const ed = editorRef.current;
        if (!ed || e.altKey) return false;
        const key = e.key.toLowerCase();
        const mod = e.metaKey || e.ctrlKey;
        if (e.key === 'Escape' && onEscapeRef.current && !e.isComposing) {
          onEscapeRef.current();
          return true;
        }
        // Handled here for ⌘ and for Ctrl on a Mac, and kept from the app-wide undo.
        const dir = mod && key === 'z' ? (e.shiftKey ? 'redo' : 'undo') : mod && !e.shiftKey && key === 'y' ? 'redo' : null;
        if (dir) {
          e.preventDefault();
          e.stopPropagation();
          history(ed, dir, true);
          return true;
        }
        if (isMacKeyboard && e.ctrlKey && !e.metaKey && key === 'c' && !ed.state.selection.empty) {
          e.preventDefault();
          document.execCommand('copy');
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, e) => {
        const a = (e.target as HTMLElement).closest('a[href]');
        if (!a || !(e.metaKey || e.ctrlKey)) return false;
        e.preventDefault();
        openNoteLink(a.getAttribute('href') ?? '');
        return true;
      },
      handleDOMEvents: {
        // A picture on its own is copied as a picture. As page content it would reach other apps as text or not at all.
        copy: (view, e) => {
          const src = onlyPicture(view.state);
          if (!src || !SAFE_IMG.test(src)) return false;
          e.preventDefault();
          void copyPicture(src);
          return true;
        },
        cut: (view, e) => {
          const src = onlyPicture(view.state);
          if (!src || !SAFE_IMG.test(src)) return false;
          e.preventDefault();
          void copyPicture(src).then((ok) => {
            if (ok && !view.isDestroyed && onlyPicture(view.state) === src) view.dispatch(view.state.tr.deleteSelection());
          });
          return true;
        },
      },
      handlePaste: (_view, e) => {
        // Word and Excel also put a picture of the text on the clipboard: the text wins.
        const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
        if (!file || e.clipboardData?.getData('text/plain').trim()) return false;
        e.preventDefault();
        // Copied from a note just now: the same picture, not a second copy of it.
        const own = lastCopiedPicture();
        if (own) editorRef.current!.chain().focus().insertContent({ type: 'noteImage', attrs: { src: own, alt: 'Picture' } }).run();
        else void addImage(editorRef.current!, file);
        return true;
      },
      handleDrop: (view, e) => {
        const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'));
        if (!file) return false;
        e.preventDefault();
        void addImage(editorRef.current!, file, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
        return true;
      },
      // Notes copied from another app as Markdown arrive formatted; other text arrives line by line.
      clipboardTextParser: (text, $context, plain, view) => {
        const lines = text.replace(/\r\n?/g, '\n');
        if (!plain && !$context.parent.type.spec.code && looksLikeMarkdown(lines)) {
          try {
            const node = view.state.schema.nodeFromJSON(parseNote(lines).doc);
            node.check();
            return Slice.maxOpen(node.content);
          } catch {
            /* falls through to plain lines */
          }
        }
        const { schema: s } = view.state;
        return Slice.maxOpen(Fragment.fromArray(lines.split('\n').map((l) => s.nodes.paragraph.create(null, l ? s.text(l) : null))));
      },
    },
    onCreate: ({ editor: ed }) => remember(ed.state.doc, initial.sources, initial.text),
    onUpdate: ({ editor: ed }) => {
      emit(ed);
      locate(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => locate(ed),
    onBlur: () => setSuggest(null),
  });
  editorRef.current = editor;

  // The text changed somewhere else (an ask ticked on someone's page, app-wide undo): show it.
  useEffect(() => {
    if (!editor || value === stored.current.value) return;
    const hidden = repeatedTitle(value, title);
    stored.current = { value, hidden };
    const text = value.slice(hidden.length);
    const next = openText(text);
    const doc = editor.schema.nodeFromJSON(next.doc);
    const at = Math.min(editor.state.selection.from, doc.content.size);
    editor.view.updateState(EditorState.create({ doc, plugins: editor.state.plugins, selection: Selection.near(doc.resolve(at)) }));
    remember(doc, next.sources, text);
  }, [value, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // A goal was renamed or a person added: redraw links and mentions without touching the text.
  useEffect(() => {
    ctx.redraw.forEach((draw) => draw());
  }, [entities, ctx]);
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('refreshMentions', true).setMeta('addToHistory', false));
  }, [people, editor]);

  const matches = useMemo(() => {
    if (!suggest || !entities?.length) return [];
    const team = entities.filter((e) => e.kind === 'person' || e.kind === 'team');
    return findEntities(suggest.trigger === '@' && team.length ? team : entities, suggest.query, 8);
  }, [suggest, entities]);

  const pick = (entity: NoteEntity, range?: { from: number; to: number }) => {
    if (!editor) return;
    const asMention = suggest?.trigger === '@' && range && (entity.kind === 'person' || entity.kind === 'team');
    const node = asMention ? { type: 'text', text: `@${entity.label} ` } : null;
    const target = formatWikiLink(entity).slice(2, -2);
    editor
      .chain()
      .focus()
      .insertContentAt(range ?? { from: editor.state.selection.from, to: editor.state.selection.to }, node ?? [{ type: 'wikiLink', attrs: { target } }, { type: 'text', text: ' ' }])
      .run();
    setSuggest(null);
  };

  // While suggestions are open they take the arrow keys, Enter and Esc (before a dialog closes on Esc).
  const open = !!suggest && matches.length > 0;
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (!suggest || !['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key) || e.metaKey || e.ctrlKey || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'ArrowDown') setActive((i) => (i + 1) % matches.length);
    else if (e.key === 'ArrowUp') setActive((i) => (i - 1 + matches.length) % matches.length);
    else if (e.key === 'Escape') setSuggest(null);
    else pick(matches[active] ?? matches[0], suggest);
  };
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [open]);

  // Esc closes the picture first, before anything behind it.
  useEffect(() => {
    if (!lightboxSrc) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setLightboxSrc(null);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [lightboxSrc]);

  if (!editor) return null;
  return (
    <div ref={box} data-note-editor className={cn('relative rounded-lg border bg-card', fillHeight && 'flex min-h-0 flex-1 flex-col', className)}>
      <NoteToolbar editor={editor} entities={entities} onImage={(f) => void addImage(editor, f)} onEntity={(e) => pick(e)} onHistory={(d) => history(editor, d)} numbers={lineNumbers ? { on: numbersOn, toggle: () => setNumbersOn((v) => !v) } : undefined} />
      <div
        className={cn('note-scroll cursor-text overflow-y-auto', fillHeight && 'min-h-0 flex-1')}
        style={fillHeight ? undefined : { minHeight }}
        onMouseDown={(e) => {
          // Clicking the empty paper below the text puts the cursor on a line there, as in Word.
          if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('note-page-wrap')) return;
          e.preventDefault();
          const last = editor.state.doc.lastChild;
          if (last && last.type.name !== 'paragraph') editor.chain().insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }).focus('end').run();
          else editor.commands.focus('end');
        }}
      >
        <div className={cn('note-page-wrap', numbered && 'note-numbered')}>
          {lineHighlight !== 'off' && <CurrentLine editor={editor} color={lineHighlight} />}
          {numbered && <LineNumbers editor={editor} />}
          <EditorContent editor={editor} className="note-page-wrap" />
        </div>
      </div>
      <ContextBar editor={editor} onOpenImage={setLightboxSrc} />
      {open && (
        <div
          role="listbox"
          aria-label="Link to"
          className="absolute z-40 max-h-56 w-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-[var(--shadow-float)]"
          style={{ left: suggest.left, top: suggest.top, transform: suggest.above ? 'translateY(-100%)' : undefined }}
        >
          <EntityList list={matches} active={active} onPick={(e) => pick(e, suggest)} />
        </div>
      )}
      {lightboxSrc && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs" onClick={() => setLightboxSrc(null)} role="dialog" aria-label="Image preview">
          <button type="button" autoFocus onClick={() => setLightboxSrc(null)} className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer" aria-label="Close image preview">
            <X className="size-5" />
          </button>
          <img src={lightboxSrc} alt="Full size preview" data-picture className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

function findEntities(pool: NoteEntity[], query: string, max: number): NoteEntity[] {
  const q = query.trim().toLowerCase();
  const out: NoteEntity[] = [];
  for (const e of pool) {
    if (q && !e.label.toLowerCase().includes(q) && !e.kind.includes(q)) continue;
    out.push(e);
    if (out.length >= max) break;
  }
  return out;
}

function EntityList({ list, active, onPick }: { list: NoteEntity[]; active: number; onPick: (e: NoteEntity) => void }) {
  return (
    <>
      {list.map((item, i) => (
        <button
          key={`${item.kind}:${item.id}`}
          type="button"
          role="option"
          aria-selected={i === active}
          // Mouse down, not click: the page must keep its cursor.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(item);
          }}
          className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs cursor-pointer', i === active ? 'bg-accent text-foreground' : 'hover:bg-accent/60')}
        >
          <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
          <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[0.62rem] capitalize text-muted-foreground">{item.kind}</span>
        </button>
      ))}
    </>
  );
}

function Tool({ icon, label, keys, on, disabled, onClick }: { icon: ReactNode; label: string; keys?: string; on?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <Tooltip content={keys ? `${label} (${keys})` : label}>
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        data-keys={keys?.replace('Ctrl/⌘', 'mod')}
        data-keys-when="note"
        aria-pressed={on}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={cn('shrink-0 rounded p-1.5 hover:bg-accent hover:text-foreground disabled:opacity-35 cursor-pointer [&_svg]:size-4', on ? 'bg-primary/15 text-primary' : 'text-muted-foreground')}
      >
        {icon}
      </button>
    </Tooltip>
  );
}

/** A toolbar button that opens a small panel; closing it goes back to the text, not the button. */
function ToolMenu({ icon, label, on, editor, className, children }: { icon: ReactNode; label: string; on?: boolean; editor: Editor; className?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={label}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label} className={cn('shrink-0 rounded p-1.5 hover:bg-accent hover:text-foreground cursor-pointer [&_svg]:size-4', on || open ? 'bg-primary/15 text-primary' : 'text-muted-foreground')}>
            {icon}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        className={cn('w-auto p-2', className)}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!editor.isDestroyed) editor.view.focus();
        }}
      >
        {open && children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

const Divider = () => <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />;

function NoteToolbar({ editor, entities, onImage, onEntity, onHistory, numbers }: { editor: Editor; entities?: NoteEntity[]; onImage: (f: File | undefined) => void; onEntity: (e: NoteEntity) => void; onHistory: (d: 'undo' | 'redo') => void; numbers?: { on: boolean; toggle: () => void } }) {
  const imageInput = useRef<HTMLInputElement>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: ((['1', '2', '3', '4', '5', '6'] as const).find((l) => e.isActive('heading', { level: Number(l) })) ?? 'text') as TextStyle,
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      color: e.getAttributes('textColor').color as string | undefined,
      hl: e.isActive('noteHighlight') ? (e.getAttributes('noteHighlight').hl as string) : undefined,
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      link: e.isActive('link'),
      table: e.isActive('table'),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const swatches = (list: readonly { id: string; label: string; swatch: string }[], what: string, current: string | undefined, mark: string, attr: string, close: () => void) => (
    <>
      <div className="flex max-w-44 flex-wrap gap-1.5">
        {list.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.label}
            aria-label={`${what} ${c.label}`}
            aria-pressed={current === c.id}
            onClick={() => {
              run().setMark(mark, { [attr]: c.id }).run();
              close();
            }}
            className={cn('size-6 border border-black/15 transition-transform hover:scale-110 cursor-pointer', mark === 'textColor' ? 'rounded-full' : 'rounded', current === c.id && 'ring-2 ring-primary ring-offset-1')}
            style={{ background: c.swatch }}
          />
        ))}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-1.5 h-7 w-full text-xs"
        onClick={() => {
          run().unsetMark(mark).run();
          close();
        }}
      >
        No {mark === 'textColor' ? 'colour' : 'highlight'}
      </Button>
    </>
  );

  return (
    <div role="toolbar" aria-label="Formatting" className="no-scrollbar relative flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-t-lg border-b bg-muted/40 px-1.5 py-1 sm:flex-wrap">
      <Tool icon={<Undo2 />} label="Undo" keys="Ctrl/⌘ Z" disabled={!s.undo} onClick={() => onHistory('undo')} />
      <Tool icon={<Redo2 />} label="Redo" keys="Ctrl/⌘ Y" disabled={!s.redo} onClick={() => onHistory('redo')} />
      <Divider />
      <NativeSelect
        aria-label="Text style"
        value={s.style}
        onChange={(v: TextStyle) => (v === 'text' ? run().setParagraph().run() : run().setHeading({ level: Number(v) as 1 }).run())}
        options={[
          { value: 'text', label: 'Normal text' },
          { value: '1', label: 'Heading 1' },
          { value: '2', label: 'Heading 2' },
          { value: '3', label: 'Heading 3' },
          ...(Number(s.style) > 3 ? [{ value: s.style, label: `Heading ${s.style}` }] : []),
        ]}
        className="h-7 w-32 shrink-0 text-xs"
      />
      <Tool icon={<Bold />} label="Bold" keys="Ctrl/⌘ B" on={s.bold} onClick={() => run().toggleBold().run()} />
      <Tool icon={<Italic />} label="Italic" keys="Ctrl/⌘ I" on={s.italic} onClick={() => run().toggleItalic().run()} />
      <Tool icon={<Underline />} label="Underline" keys="Ctrl/⌘ U" on={s.underline} onClick={() => run().toggleUnderline().run()} />
      <Tool icon={<Strikethrough />} label="Strikethrough" on={s.strike} onClick={() => run().toggleStrike().run()} />
      <ToolMenu editor={editor} icon={<Palette />} label="Text color" on={!!s.color}>
        {(close) => swatches(TEXT_COLORS, 'Text color', s.color, 'textColor', 'color', close)}
      </ToolMenu>
      <ToolMenu editor={editor} icon={<Highlighter />} label="Highlight text" on={!!s.hl}>
        {(close) => swatches(HIGHLIGHT_COLORS, 'Highlight', s.hl, 'noteHighlight', 'hl', close)}
      </ToolMenu>
      <Divider />
      <Tool icon={<List />} label="Bulleted list" on={s.bullet} onClick={() => run().toggleBulletList().run()} />
      <Tool icon={<ListOrdered />} label="Numbered list" on={s.ordered} onClick={() => run().toggleOrderedList().run()} />
      <Tool icon={<ListChecks />} label="Checklist" on={s.task} onClick={() => run().toggleTaskList().run()} />
      <Divider />
      <ToolMenu editor={editor} icon={<Link2 />} label="Web link" on={s.link} className="w-72">
        {(close) => <LinkForm editor={editor} close={close} />}
      </ToolMenu>
      {!!entities?.length && (
        <ToolMenu editor={editor} icon={<Network />} label="Link to a goal, project, task or note" className="w-72">
          {(close) => <EntityPicker entities={entities} onPick={(e) => { close(); onEntity(e); }} />}
        </ToolMenu>
      )}
      {/* A real button, so the picker opens from the keyboard too. */}
      <Tool icon={<Image />} label="Insert image" onClick={() => imageInput.current?.click()} />
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        onChange={(e) => {
          onImage(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Tool icon={<Table />} label="Insert table" disabled={s.table} onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
      <Tool icon={<Quote />} label="Quote" on={s.quote} onClick={() => run().toggleBlockquote().run()} />
      <Tool icon={<Minus />} label="Dividing line" onClick={() => run().setHorizontalRule().run()} />
      <Tool icon={<Code />} label="Code" on={s.code} onClick={() => run().toggleCode().run()} />
      <Tool icon={<SquareCode />} label="Code block" on={s.codeBlock} onClick={() => run().toggleCodeBlock().run()} />
      <Tool icon={<RemoveFormatting />} label="Clear formatting" onClick={() => run().unsetAllMarks().clearNodes().run()} />
      {numbers && (
        <>
          <Divider />
          <Tool icon={<Hash />} label="Line numbers" on={numbers.on} onClick={numbers.toggle} />
        </>
      )}
    </div>
  );
}

function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const current = editor.getAttributes('link').href as string | undefined;
  const [url, setUrl] = useState(current ?? '');
  const [text, setText] = useState('');
  const needsText = !current && editor.state.selection.empty;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const typed = url.trim();
        if (!typed) return;
        const href = /^[a-z][a-z0-9+.-]*:|^[#/]/i.test(typed) ? typed : /^[^\s@/]+@[^\s@/]+\.\w+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
        if (!SAFE_HREF.test(href)) return toast('That link can’t be used', { tone: 'error', description: 'Use a web address (https://…) or an email address.' });
        if (needsText) editor.chain().focus().insertContent([{ type: 'text', text: text.trim() || typed, marks: [{ type: 'link', attrs: { href } }] }]).unsetMark('link').insertContent(' ').run();
        else editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
        close();
      }}
    >
      <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste or type a web address" aria-label="Web address" />
      {needsText && <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Text to show (optional)" aria-label="Link text" />}
      <div className="flex justify-end gap-1.5">
        {current && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); close(); }}>
            Remove link
          </Button>
        )}
        <Button type="submit" size="sm" disabled={!url.trim()}>
          {current ? 'Save' : 'Add link'}
        </Button>
      </div>
    </form>
  );
}

function EntityPicker({ entities, onPick }: { entities: NoteEntity[]; onPick: (e: NoteEntity) => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const list = useMemo(() => findEntities(entities, q, 30), [entities, q]);
  return (
    <div>
      <Input
        autoFocus
        value={q}
        placeholder="Find a goal, project, task or note"
        aria-label="Find something to link to"
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((i) => Math.min(list.length - 1, i + 1));
          else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
          else if (e.key === 'Enter' && list[active]) onPick(list[active]);
          else return;
          e.preventDefault();
        }}
      />
      <div className="mt-1.5 max-h-56 overflow-y-auto" role="listbox" aria-label="Link to">
        <EntityList list={list} active={active} onPick={onPick} />
        {!list.length && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing matches.</p>}
      </div>
    </div>
  );
}

/** What can be done with the table, picture or web link the cursor is on. */
function ContextBar({ editor, onOpenImage }: { editor: Editor; onOpenImage: (src: string) => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ table: e.isActive('table'), image: e.isActive('noteImage'), href: e.isActive('link') ? (e.getAttributes('link').href as string) : null }),
  });
  if (!s.table && !s.image && !s.href) return null;
  const run = () => editor.chain().focus();
  const act = (label: string, icon: ReactNode, onClick: () => void, danger = false) => (
    <button
      key={label}
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn('inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 hover:bg-accent cursor-pointer [&_svg]:size-3.5', danger ? 'text-destructive' : 'text-foreground')}
    >
      {icon} {label}
    </button>
  );
  return (
    <div role="toolbar" aria-label="Options for the selection" className="no-scrollbar flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-b-lg border-t bg-muted/40 px-1.5 py-1 text-[0.72rem]">
      {s.image && (
        <>
          {act('View full size', <Maximize2 />, () => {
            const el = editor.view.nodeDOM(editor.state.selection.from);
            if (el instanceof HTMLImageElement && el.src) onOpenImage(el.src);
          })}
          {act('Copy picture', <Copy />, () => void copyPicture(String(editor.getAttributes('noteImage').src)))}
          {act('Remove picture', <Trash2 />, () => run().deleteSelection().run(), true)}
        </>
      )}
      {s.href && !s.image && (
        <>
          {act('Open link', <ExternalLink />, () => openNoteLink(s.href!))}
          <span className="max-w-60 shrink truncate text-muted-foreground">{s.href}</span>
          {act('Remove link', <X />, () => run().extendMarkRange('link').unsetLink().run())}
        </>
      )}
      {s.table && (
        <>
          {act('Add row', <Rows3 />, () => run().addRowAfter().run())}
          {act('Add column', <Columns3 />, () => run().addColumnAfter().run())}
          {act('Remove row', <Minus />, () => run().deleteRow().run())}
          {act('Remove column', <Minus />, () => run().deleteColumn().run())}
          {act('Remove table', <Trash2 />, () => run().deleteTable().run(), true)}
        </>
      )}
    </div>
  );
}
