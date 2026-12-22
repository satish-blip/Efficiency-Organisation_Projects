import { useEffect, useMemo, useRef, useState } from 'react';
import { Bold, Code, Columns2, Eye, Heading2, Image, Italic, Link2, List, ListChecks, ListOrdered, Network, Pencil, Quote, Table } from 'lucide-react';
import { Segmented } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import { renderMarkdown, toggleTaskItem } from '@/lib/markdown';
import { cn, readFileAsDataURL } from '@/lib/utils';
import { isBlobRef, resolveBlobUrl, saveBlob } from '@/db/blobs';
import { toast } from '@/store/toast';
import { highlightMentions } from '@/lib/asks';
import { formatWikiLink, renderWikiLinksInHtml, type NoteEntity, type NoteEntityKind } from '@/lib/noteLinks';

type Mode = 'write' | 'preview' | 'split';

/**
 * Markdown editor with a formatting toolbar (rich-text style), live preview, clickable
 * checklists, code blocks, links and embedded images (stored as data URLs, max 2 MB).
 */
export function MarkdownEditor({
  value,
  onChange,
  minHeight = 260,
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
  const [ac, setAc] = useState<{ start: number; end: number; query: string; trigger: '[[' | '@' } | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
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
    const token = ac.trigger === '@' && (entity.kind === 'person' || entity.kind === 'team') ? `@${entity.label}` : formatWikiLink(entity);
    const next = value.slice(0, ac.start) + token + ' ' + value.slice(ac.end);
    const nextPos = ac.start + token.length + 1;
    onChange(next);
    setAc(null);
    requestAnimationFrame(() => {
      const ta = ref.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(nextPos, nextPos);
    });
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
    const { selectionStart: s, selectionEnd: e } = ta;
    const selected = value.slice(s, e) || placeholder;
    const next = value.slice(0, s) + before + selected + after + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + before.length, s + before.length + selected.length);
    });
  };

  const linePrefix = (prefix: string | ((i: number) => string)) => {
    const ta = ref.current;
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e } = ta;
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    const block = value.slice(lineStart, e) || '';
    const lines = block.split('\n').map((l, i) => (typeof prefix === 'function' ? prefix(i) : prefix) + l);
    const next = value.slice(0, lineStart) + lines.join('\n') + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => ta.focus());
  };

  const insert = (text: string) => {
    const ta = ref.current;
    const pos = ta?.selectionStart ?? value.length;
    onChange(value.slice(0, pos) + text + value.slice(pos));
    requestAnimationFrame(() => ta?.focus());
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
    { icon: Table, label: 'Table', run: () => insert('\n| Column | Column |\n|---|---|\n| Cell | Cell |\n') },
  ];

  const preview = (
    <div
      ref={previewRef}
      className="prose-orbit min-w-0 overflow-y-auto px-4 py-3"
      style={{ minHeight }}
      onClick={(e) => {
        const el = e.target as HTMLElement;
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
    <div className={cn('overflow-hidden rounded-lg border bg-card', className)}>
      <div className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-1.5 py-1">
        {/* Formatting only applies while writing, so the buttons are not shown in Preview. */}
        {mode !== 'preview' && tools.map((t) => (
          <Tooltip key={t.label} content={t.label}>
            <button type="button" onClick={t.run} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40 cursor-pointer" aria-label={t.label}>
              <t.icon className="size-3.5" />
            </button>
          </Tooltip>
        ))}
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
      <div className={cn('relative', mode === 'split' && 'grid md:grid-cols-2 md:divide-x')}>
        {mode !== 'preview' && (
          <div className="relative">
          <textarea
            ref={ref}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              detectAutocomplete(e.target.value, e.target.selectionStart);
            }}
            onClick={(e) => detectAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart)}
            onPaste={(e) => {
              const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
              if (file) {
                e.preventDefault();
                void addImage(file);
              }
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
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                wrap('**');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                wrap('*');
              }
            }}
            placeholder="Write in Markdown: **bold**, - [ ] checklist, [[link to goal/project/task/note]] or @mention…"
            className="block w-full resize-y bg-transparent px-4 py-3 font-mono text-[0.8rem] leading-relaxed outline-none placeholder:text-muted-foreground/60"
            style={{ minHeight }}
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
