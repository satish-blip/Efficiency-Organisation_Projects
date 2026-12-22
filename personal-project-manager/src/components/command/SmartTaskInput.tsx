import { useCallback, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { Folder, Hash } from 'lucide-react';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { personSlug } from '@/lib/team';
import { projectSlug } from '@/lib/quickParse';
import { cn } from '@/lib/utils';

interface Suggestion {
  key: string;
  insert: string;
  label: string;
  color?: string;
  kind: '@' | '#' | '+';
}

/**
 * Text box for typing tasks in the quick-add syntax. Typing `@` or `#` offers matching projects or
 * tags (Tab, or arrow keys then Enter, to pick; a plain Enter submits what was typed). Enter submits, Ctrl/⌘+Enter submits and closes,
 * Shift+Enter starts a new line (one task per line), and a pasted list keeps its lines.
 */
export function SmartTaskInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  autoFocus,
  className,
  inputRef,
  maxRows = 8,
  ariaLabel = 'Task',
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (close: boolean) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  maxRows?: number;
  ariaLabel?: string;
}) {
  const { projects, goals, tags } = useWorkspace();
  const teamOn = useSettings((s) => s.teamMode);
  const team = useTeam();
  const [caret, setCaret] = useState(0);
  // -1 until the arrow keys pick a suggestion: Enter only takes a suggestion that was picked.
  const [active, setActive] = useState(-1);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const token = useMemo(() => {
    const m = /(^|\s)([@#+])([\p{L}\p{N}_/-]*)$/u.exec(value.slice(0, caret));
    return m ? { kind: m[2] as '@' | '#' | '+', query: m[3].toLowerCase(), start: caret - m[3].length - 1 } : null;
  }, [value, caret]);

  const suggestions: Suggestion[] = useMemo(() => {
    if (!token || dismissed === `${token.start}`) return [];
    if (token.kind === '+') {
      if (!teamOn) return [];
      return team.people
        .map((p) => ({ p, slug: personSlug(p.name) }))
        .filter(({ p, slug }) => !token.query || slug.includes(token.query) || p.name.toLowerCase().includes(token.query))
        .slice(0, 6)
        .map(({ p, slug }) => ({ key: p.id, insert: `+${slug}`, label: p.name, color: '#0ea5e9', kind: '+' as const }));
    }
    if (token.kind === '@') {
      const open = projects.filter((p) => p.status !== 'completed' && p.status !== 'cancelled');
      return open
        .map((p) => ({ p, slug: projectSlug(p.name) }))
        .filter(({ slug }) => !token.query || slug.includes(token.query))
        .sort((a, b) => Number(b.slug.startsWith(token.query)) - Number(a.slug.startsWith(token.query)) || b.p.updatedAt.localeCompare(a.p.updatedAt))
        .slice(0, 6)
        .map(({ p, slug }) => ({ key: p.id, insert: `@${slug}`, label: p.name, color: p.color, kind: '@' as const }))
        .concat(
          goals
            .map((g) => ({ g, slug: projectSlug(g.title) }))
            .filter(({ slug }) => !token.query || slug.includes(token.query))
            .slice(0, 3)
            .map(({ g, slug }) => ({ key: g.id, insert: `@${slug}`, label: `Goal: ${g.title}`, color: g.color, kind: '@' as const })),
        );
    }
    return tags
      .filter((t) => !token.query || t.includes(token.query))
      .slice(0, 6)
      .map((t) => ({ key: t, insert: `#${t}`, label: t, kind: '#' as const }));
  }, [token, dismissed, projects, goals, tags, teamOn, team.people]);

  const accept = (s: Suggestion, el: HTMLTextAreaElement | null) => {
    if (!token) return;
    const before = value.slice(0, token.start);
    const after = value.slice(caret).replace(/^[\p{L}\p{N}_/-]*/u, '');
    const next = `${before}${s.insert} ${after.replace(/^\s+/, '')}`;
    const pos = before.length + s.insert.length + 1;
    onChange(next);
    setCaret(pos);
    setActive(-1);
    requestAnimationFrame(() => el?.setSelectionRange(pos, pos));
  };

  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof inputRef === 'function') inputRef(node);
      else if (inputRef && 'current' in inputRef) (inputRef as { current: HTMLTextAreaElement | null }).current = node;
    },
    [inputRef],
  );
  const maxPx = Math.max(1, maxRows) * 26;
  const resize = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? 'auto' : 'hidden';
  }, [maxPx]);
  useLayoutEffect(() => {
    resize();
  }, [value, resize]);

  return (
    <div className="relative">
      <textarea
        ref={setRef}
        autoFocus={autoFocus}
        rows={1}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        className={cn('block w-full resize-none bg-transparent leading-snug outline-none placeholder:text-muted-foreground/60', className)}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setActive(-1);
          setDismissed(null);
          resize();
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={(e) => {
          if (suggestions.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => (i < 0 ? (e.key === 'ArrowDown' ? 0 : suggestions.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length));
              return;
            }
            if ((e.key === 'Tab' || (e.key === 'Enter' && active >= 0)) && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              accept(suggestions[Math.min(Math.max(active, 0), suggestions.length - 1)], e.currentTarget);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              if (token) setDismissed(`${token.start}`);
              return;
            }
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSubmit(e.metaKey || e.ctrlKey);
          }
        }}
      />
      {suggestions.length > 0 && (
        <div role="listbox" className="absolute left-0 top-full z-50 mt-1 w-72 max-w-full overflow-hidden rounded-lg border bg-popover p-1 shadow-[var(--shadow-float)]">
          <p className="px-2 py-1 text-[0.65rem] text-muted-foreground">{token?.kind === '@' ? 'Project or goal' : 'Tag'} · Tab to pick</p>
          {suggestions.map((s, i) => (
            <button
              type="button"
              key={s.key}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                accept(s, e.currentTarget.closest('.relative')?.querySelector('textarea') ?? null);
              }}
              className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] cursor-pointer', i === active ? 'bg-accent' : 'hover:bg-accent/60')}
            >
              {s.kind === '@' ? (
                <>
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" /> <ProjectDot color={s.color} /> <span className="truncate">{s.label}</span>
                </>
              ) : (
                <>
                  <Hash className="size-3.5 shrink-0 text-muted-foreground" /> <span className="truncate">{s.label}</span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
