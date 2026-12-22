import { useEffect, useMemo, useRef, useState } from 'react';
import { Bold, Code, Columns2, Eye, Heading2, Highlighter, Image, Italic, Link2, List, ListChecks, ListOrdered, Network, Palette, Pencil, Quote, Redo2, Table, Undo2, X } from 'lucide-react';
import { Segmented } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import { renderMarkdown, toggleTaskItem } from '@/lib/markdown';
import { cn, readFileAsDataURL } from '@/lib/utils';
import { isBlobRef, resolveBlobUrl, saveBlob } from '@/db/blobs';
import { toast } from '@/store/toast';
import { getSettings } from '@/store/settings';
import { highlightMentions } from '@/lib/asks';
import { formatWikiLink, renderWikiLinksInHtml, type NoteEntity, type NoteEntityKind } from '@/lib/noteLinks';

type Mode = 'write' | 'preview' | 'split';

/**
 * Markdown editor with a formatting toolbar (rich-text style), live preview, clickable
 * checklists, code blocks, links and embedded images (stored as data URLs, max 2 MB).
 */
const TEXT_COLORS = [
  { id: 'red', label: 'Red', swatch: '#dc2626' },
  { id: 'orange', label: 'Orange', swatch: '#ea580c' },
  { id: 'amber', label: 'Amber', swatch: '#d97706' },
  { id: 'green', label: 'Green', swatch: '#16a34a' },
  { id: 'teal', label: 'Teal', swatch: '#0d9488' },
  { id: 'blue', label: 'Blue', swatch: '#2563eb' },
  { id: 'violet', label: 'Violet', swatch: '#7c3aed' },
  { id: 'pink', label: 'Pink', swatch: '#db2777' },
  { id: 'gray', label: 'Gray', swatch: '#6b7280' },
] as const;

const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Yellow', swatch: '#fde047' },
  { id: 'green', label: 'Green', swatch: '#86efac' },
  { id: 'blue', label: 'Blue', swatch: '#93c5fd' },
  { id: 'pink', label: 'Pink', swatch: '#f9a8d4' },
  { id: 'purple', label: 'Purple', swatch: '#c4b5fd' },
  { id: 'orange', label: 'Orange', swatch: '#fdba74' },
  { id: 'red', label: 'Red', swatch: '#fca5a5' },
] as const;

export function MarkdownEditor({
  value,
  onChange,
  minHeight = 260,
  fillHeight = false,
  defaultMode = 'write',
  className,
  title,
  people,
  entities,
  onOpenLink,
}: {
  value: string;
  onChange: (v: string) => void;
  minHeight?: number;
  /** Stretch editor & preview panes to fill all available vertical space to the bottom. */
  fillHeight?: boolean;
  defaultMode?: Mode;
  className?: string;
  /** The page already shows this title: a first-line "# heading" repeating it is left out of the preview. */
  title?: string;
  /** Team members: their @mentions are highlighted in the preview. */
  people?: { id: string; name: string }[];
  /** Goals, projects, tasks, and notes available for inline `[[` / `@` linking. */
  entities?: NoteEntity[];
  /** Called when the user clicks a rendered `[[...]]` pill in Preview. */
  onOpenLink?: (kind: NoteEntityKind, id: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [colorMenu, setColorMenu] = useState<'text' | 'hl' | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [ac, setAc] = useState<{ start: number; end: number; query: string; trigger: '[[' | '@' } | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  type EditorSnap = { value: string; start: number; end: number; at: number };
  const undoStackRef = useRef<EditorSnap[]>([]);
  const redoStackRef = useRef<EditorSnap[]>([]);
  const [, setHistoryTick] = useState(0);

  const restoreCursor = (start: number, end: number, scrollTop: number) => {
    requestAnimationFrame(() => {
      const ta = ref.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(start, end);
      ta.scrollTop = scrollTop;
    });
  };

  const pushUndo = (prevValue: string, force = false) => {
    const ta = ref.current;
    const start = ta?.selectionStart ?? prevValue.length;
    const end = ta?.selectionEnd ?? prevValue.length;
    const now = Date.now();
    const stack = undoStackRef.current;
    const top = stack[stack.length - 1];
    if (!force && top && now - top.at < 450 && Math.abs(prevValue.length - top.value.length) < 12) {
      return;
    }
    if (top && top.value === prevValue) return;
    stack.push({ value: prevValue, start, end, at: now });
    if (stack.length > 200) stack.shift();
    redoStackRef.current = [];
    setHistoryTick((n) => n + 1);
  };

  const performUndo = () => {
    const snap = undoStackRef.current.pop();
    if (!snap) return;
    const ta = ref.current;
    const scrollTop = ta?.scrollTop ?? 0;
    redoStackRef.current.push({
      value,
      start: ta?.selectionStart ?? value.length,
      end: ta?.selectionEnd ?? value.length,
      at: Date.now(),
    });
    onChange(snap.value);
    setHistoryTick((n) => n + 1);
    restoreCursor(snap.start, snap.end, scrollTop);
    if (getSettings().shortcutToasts) toast('Undone', { duration: 1800 });
  };

  const performRedo = () => {
    const snap = redoStackRef.current.pop();
    if (!snap) return;
    const ta = ref.current;
    const scrollTop = ta?.scrollTop ?? 0;
    undoStackRef.current.push({
      value,
      start: ta?.selectionStart ?? value.length,
      end: ta?.selectionEnd ?? value.length,
      at: Date.now(),
    });
    onChange(snap.value);
    setHistoryTick((n) => n + 1);
    restoreCursor(snap.start, snap.end, scrollTop);
    if (getSettings().shortcutToasts) toast('Redone', { duration: 1800 });
  };
  const html = useMemo(() => {
    if (mode === 'write') return '';
    let out = renderMarkdown(withoutRepeatedTitle(value, title) || '*Nothing to preview yet.*');
    if (entities?.length) out = renderWikiLinksInHtml(out, entities);
    return people?.length ? highlightMentions(out, people) : out;
  }, [value, mode, title, people, entities]);

  const acMatches = useMemo(() => {
    if (!ac || !entities?.length) return [];
    const q = ac.query.trim().toLowerCase();
    const pool =
      ac.trigger === '@' && entities.some((e) => e.kind === 'person' || e.kind === 'team')
        ? entities.filter((e) => e.kind === 'person' || e.kind === 'team')
        : entities;
    const list = q
      ? pool.filter((e) => e.label.toLowerCase().includes(q) || e.kind.includes(q))
      : pool;
    return list.slice(0, 8);
  }, [ac, entities]);

  const detectAutocomplete = (text: string, cursor: number) => {
    if (!entities?.length) {
      setAc(null);
      return;
    }
    const before = text.slice(0, cursor);
    const m = /(?:^|[\s(])(\[\[|@)([^\[\]\n@]{0,40})$/.exec(before);
    if (!m) {
      setAc(null);
      return;
    }
    const triggerStart = before.length - m[1].length - m[2].length;
    setAc({ start: triggerStart, end: cursor, query: m[2], trigger: m[1] === '@' ? '@' : '[[' });
    setAcIndex(0);
  };

  const applyAutocomplete = (entity: NoteEntity) => {
    if (!ac || !entities) return;
    const scrollTop = ref.current?.scrollTop ?? 0;
    pushUndo(value, true);
    const token = ac.trigger === '@' && (entity.kind === 'person' || entity.kind === 'team') ? `@${entity.label}` : formatWikiLink(entity);
    const next = value.slice(0, ac.start) + token + ' ' + value.slice(ac.end);
    const nextPos = ac.start + token.length + 1;
    onChange(next);
    setAc(null);
    restoreCursor(nextPos, nextPos, scrollTop);
  };

  // Lazily resolve out-of-line orbit-blob:// image references in the rendered preview.
  useEffect(() => {
    const el = previewRef.current;
    if (!el || !html.includes('orbit-blob://')) return;
    let cancelled = false;
    const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('img[src^="orbit-blob://"]'));
    for (const img of imgs) {
      const src = img.getAttribute('src');
      if (!src || !isBlobRef(src)) continue;
      void resolveBlobUrl(src).then((dataUrl) => {
        if (!cancelled && dataUrl) img.src = dataUrl;
      });
    }
    return () => {
      cancelled = true;
    };
  }, [html]);

  const wrap = (before: string, after = before, placeholder = 'text') => {
    const ta = ref.current;
    if (!ta) return;
    const scrollTop = ta.scrollTop;
    pushUndo(value, true);
    const { selectionStart: s, selectionEnd: e } = ta;
    const selected = value.slice(s, e) || placeholder;
    const next = value.slice(0, s) + before + selected + after + value.slice(e);
    onChange(next);
    restoreCursor(s + before.length, s + before.length + selected.length, scrollTop);
  };

  const linePrefix = (prefix: string | ((i: number) => string)) => {
    const ta = ref.current;
    if (!ta) return;
    const scrollTop = ta.scrollTop;
    pushUndo(value, true);
    const { selectionStart: s, selectionEnd: e } = ta;
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    const block = value.slice(lineStart, e) || '';
    const prefixed = block.split('\n').map((l, i) => (typeof prefix === 'function' ? prefix(i) : prefix) + l).join('\n');
    const next = value.slice(0, lineStart) + prefixed + value.slice(e);
    onChange(next);
    const pos = lineStart + prefixed.length;
    restoreCursor(pos, pos, scrollTop);
  };

  const insert = (text: string, selectOffset?: number, selectLen = 0) => {
    const ta = ref.current;
    const scrollTop = ta?.scrollTop ?? 0;
    pushUndo(value, true);
    const s = ta?.selectionStart ?? value.length;
    const e = ta?.selectionEnd ?? s;
    onChange(value.slice(0, s) + text + value.slice(e));
    const selStart = s + (selectOffset ?? text.length);
    restoreCursor(selStart, selStart + selectLen, scrollTop);
  };

  const addImage = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast('Image is larger than 2 MB', { tone: 'error', description: 'Use a smaller image or link to it instead.' });
      return;
    }
    const dataUrl = await readFileAsDataURL(file);
    const blobRef = await saveBlob(dataUrl, file.type || 'image/png', file.size);
    insert(`\n![${file.name}](${blobRef})\n`);
  };

  const tools = [
    { icon: Bold, label: 'Bold', run: () => wrap('**') },
    { icon: Italic, label: 'Italic', run: () => wrap('*') },
    { icon: Heading2, label: 'Heading', run: () => linePrefix('## ') },
    { icon: List, label: 'Bulleted list', run: () => linePrefix('- ') },
    { icon: ListOrdered, label: 'Numbered list', run: () => linePrefix((i) => `${i + 1}. `) },
    { icon: ListChecks, label: 'Checklist', run: () => linePrefix('- [ ] ') },
    { icon: Quote, label: 'Quote', run: () => linePrefix('> ') },
    { icon: Code, label: 'Code block', run: () => wrap('\n```\n', '\n```\n', 'code') },
    { icon: Link2, label: 'Link', run: () => wrap('[', '](https://)', 'link text') },
    ...(entities?.length
      ? [
          {
            icon: Network,
            label: 'Connect to goal, project, task or note ([[)',
            run: () => {
              const ta = ref.current;
              const pos = ta?.selectionStart ?? value.length;
              const next = value.slice(0, pos) + '[[' + value.slice(pos);
              onChange(next);
              const nextPos = pos + 2;
              requestAnimationFrame(() => {
                if (!ta) return;
                ta.focus();
                ta.setSelectionRange(nextPos, nextPos);
                detectAutocomplete(next, nextPos);
              });
            },
          },
        ]
      : []),
    { icon: Table, label: 'Table', run: () => insert('\n| Column | Column |\n|---|---|\n| Cell | Cell |\n', 3, 6) },
  ];

  const preview = (
    <div
      ref={previewRef}
      className={cn('prose-orbit min-w-0 overflow-y-auto px-4 py-3', fillHeight && 'min-h-0 flex-1 h-full')}
      style={fillHeight ? undefined : { minHeight }}
      onClick={(e) => {
        const el = e.target as HTMLElement;
        if (el instanceof HTMLImageElement && el.src) {
          e.preventDefault();
          setLightboxSrc(el.src);
          return;
        }
        if (el instanceof HTMLInputElement && el.dataset.taskIndex) {
          e.preventDefault();
          onChange(toggleTaskItem(value, Number(el.dataset.taskIndex)));
          return;
        }
        const link = el.closest<HTMLAnchorElement>('a[data-orbit-kind][data-orbit-id]');
        if (link && onOpenLink) {
          e.preventDefault();
          onOpenLink(link.dataset.orbitKind as NoteEntityKind, link.dataset.orbitId!);
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );

  return (
    <div className={cn('overflow-hidden rounded-lg border bg-card', fillHeight && 'flex flex-1 min-h-0 flex-col', className)}>
      <div className="relative flex shrink-0 flex-wrap items-center gap-0.5 border-b bg-muted/40 px-1.5 py-1">
        {/* Formatting only applies while writing, so the buttons are not shown in Preview. */}
        {mode !== 'preview' && (
          <>
            <Tooltip content="Undo (Ctrl/⌘Z)">
              <button type="button" disabled={undoStackRef.current.length === 0} onClick={performUndo} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-35 cursor-pointer" aria-label="Undo">
                <Undo2 className="size-3.5" />
              </button>
            </Tooltip>
            <Tooltip content="Redo (Ctrl/⌘Y)">
              <button type="button" disabled={redoStackRef.current.length === 0} onClick={performRedo} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-35 cursor-pointer" aria-label="Redo">
                <Redo2 className="size-3.5" />
              </button>
            </Tooltip>
            <span className="mx-0.5 h-4 w-px bg-border" />
          </>
        )}
        {mode !== 'preview' && tools.map((t) => (
          <Tooltip key={t.label} content={t.label}>
            <button type="button" onClick={t.run} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40 cursor-pointer" aria-label={t.label}>
              <t.icon className="size-3.5" />
            </button>
          </Tooltip>
        ))}
        {mode !== 'preview' && (
          <div className="relative">
            <Tooltip content="Text color">
              <button
                type="button"
                onClick={() => setColorMenu((m) => (m === 'text' ? null : 'text'))}
                className={cn('rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer', colorMenu === 'text' && 'bg-accent text-foreground')}
                aria-label="Text color"
                aria-expanded={colorMenu === 'text'}
              >
                <Palette className="size-3.5" />
              </button>
            </Tooltip>
            {colorMenu === 'text' && (
              <div className="absolute left-0 top-full z-40 mt-1 w-48 rounded-lg border bg-popover p-2 shadow-lg">
                <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">Text color</p>
                <div className="flex flex-wrap gap-1.5">
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      aria-label={`Text color ${c.label}`}
                      onClick={() => {
                        wrap(`<span data-color="${c.id}">`, '</span>', 'colored text');
                        setColorMenu(null);
                      }}
                      className="size-5 rounded-full border border-black/15 transition-transform hover:scale-110 cursor-pointer"
                      style={{ background: c.swatch }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {mode !== 'preview' && (
          <div className="relative">
            <Tooltip content="Highlight text">
              <button
                type="button"
                onClick={() => setColorMenu((m) => (m === 'hl' ? null : 'hl'))}
                className={cn('rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer', colorMenu === 'hl' && 'bg-accent text-foreground')}
                aria-label="Highlight text"
                aria-expanded={colorMenu === 'hl'}
              >
                <Highlighter className="size-3.5" />
              </button>
            </Tooltip>
            {colorMenu === 'hl' && (
              <div className="absolute left-0 top-full z-40 mt-1 w-44 rounded-lg border bg-popover p-2 shadow-lg">
                <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">Highlight</p>
                <div className="flex flex-wrap gap-1.5">
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      aria-label={`Highlight ${c.label}`}
                      onClick={() => {
                        wrap(`<mark data-hl="${c.id}">`, '</mark>', 'highlighted text');
                        setColorMenu(null);
                      }}
                      className="size-5 rounded border border-black/15 transition-transform hover:scale-110 cursor-pointer"
                      style={{ background: c.swatch }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {mode !== 'preview' && (
        <Tooltip content="Insert image">
          {/* A real button, so the picker opens from the keyboard too (a hidden file input inside a label can't be focused). */}
          <button type="button" onClick={() => imageInput.current?.click()} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Insert image">
            <Image className="size-3.5" />
          </button>
        </Tooltip>
        )}
        <input ref={imageInput} type="file" accept="image/*" className="hidden" tabIndex={-1} onChange={(e) => void addImage(e.target.files?.[0])} />
        <div className="ml-auto">
          <Segmented
            size="sm"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'write', label: 'Write', icon: <Pencil /> },
              { value: 'split', label: 'Split', icon: <Columns2 /> },
              { value: 'preview', label: 'Preview', icon: <Eye /> },
            ]}
          />
        </div>
      </div>
      <div className={cn('relative', fillHeight && 'flex min-h-0 flex-1 flex-col', mode === 'split' && (fillHeight ? 'grid min-h-0 flex-1 md:grid-cols-2 md:divide-x' : 'grid md:grid-cols-2 md:divide-x'))}>
        {mode !== 'preview' && (
          <div className={cn('relative', fillHeight && 'flex min-h-0 flex-1 flex-col')}>
          <textarea
            ref={ref}
            value={value}
            onChange={(e) => {
              pushUndo(value, false);
              onChange(e.target.value);
              detectAutocomplete(e.target.value, e.target.selectionStart);
            }}
            onClick={(e) => {
              setColorMenu(null);
              detectAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart);
            }}
            onPaste={(e) => {
              const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
              if (file) {
                e.preventDefault();
                void addImage(file);
                return;
              }
              pushUndo(value, true);
            }}
            onDrop={(e) => {
              // Drop an image from the computer to insert it where the cursor is.
              const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
              if (file) {
                e.preventDefault();
                void addImage(file);
              }
            }}
            onKeyDown={(e) => {
              if (ac && acMatches.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAcIndex((i) => (i + 1) % acMatches.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setAcIndex((i) => (i - 1 + acMatches.length) % acMatches.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  applyAutocomplete(acMatches[acIndex] ?? acMatches[0]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setAc(null);
                  return;
                }
              }
              const lower = e.key.toLowerCase();
              const mod = e.metaKey || e.ctrlKey;
              if (mod && !e.altKey && lower === 'z') {
                e.preventDefault();
                e.stopPropagation();
                if (e.shiftKey) performRedo();
                else performUndo();
                return;
              }
              if (mod && !e.altKey && !e.shiftKey && lower === 'y') {
                e.preventDefault();
                e.stopPropagation();
                performRedo();
                return;
              }
              if (e.ctrlKey && !e.metaKey && !e.altKey && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)) {
                const ta = e.currentTarget;
                if (lower === 'c' && ta.selectionStart !== ta.selectionEnd) {
                  e.preventDefault();
                  void navigator.clipboard?.writeText(value.slice(ta.selectionStart, ta.selectionEnd));
                  return;
                }
                if (lower === 'v') {
                  e.preventDefault();
                  void navigator.clipboard?.readText().then((txt) => {
                    if (txt) insert(txt);
                  });
                  return;
                }
              }
              if (mod && lower === 'b') {
                e.preventDefault();
                wrap('**');
              } else if (mod && lower === 'i') {
                e.preventDefault();
                wrap('*');
              }
            }}
            placeholder="Write in Markdown: **bold**, - [ ] checklist, [[link to goal/project/task/note]] or @mention…"
            className={cn(
              'block w-full bg-transparent px-4 py-3 font-mono text-[0.82rem] leading-relaxed outline-none placeholder:text-muted-foreground/60',
              fillHeight ? 'h-full min-h-0 flex-1 resize-none overflow-y-auto' : 'resize-y',
            )}
            style={fillHeight ? undefined : { minHeight }}
            spellCheck
          />
          {ac && acMatches.length > 0 && (
            <div className="absolute left-3 right-3 bottom-3 z-30 max-h-56 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
              <p className="px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
                Connect line to… (Enter to insert)
              </p>
              {acMatches.map((item, idx) => (
                <button
                  key={`${item.kind}:${item.id}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyAutocomplete(item);
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs cursor-pointer',
                    idx === acIndex ? 'bg-accent text-foreground' : 'hover:bg-accent/60',
                  )}
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
                  <span className="flex-1 truncate font-medium">{item.label}</span>
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[0.62rem] capitalize text-muted-foreground">
                    {item.kind}
                  </span>
                </button>
              ))}
            </div>
          )}
          </div>
        )}
        {mode !== 'write' && preview}
      </div>
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-6 backdrop-blur-xs"
          onClick={() => setLightboxSrc(null)}
          role="dialog"
          aria-label="Image preview"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
            aria-label="Close image preview"
          >
            <X className="size-5" />
          </button>
          <img src={lightboxSrc} alt="Full size preview" className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Drop a leading "# Title" line when it only repeats the note's title (shown above the editor). */
export function withoutRepeatedTitle(md: string, title?: string): string {
  if (!title?.trim()) return md;
  const m = /^\s*#\s+(.+?)\s*#*\s*(\r?\n|$)/.exec(md);
  return m && norm(m[1]) === norm(title) ? md.slice(m[0].length) : md;
}
