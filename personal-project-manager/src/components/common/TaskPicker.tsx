import { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { homeKey, type TaskHome } from '@/lib/taskHome';
import { isOverdue } from '@/lib/metrics';
import { PRIORITY_RANK } from '@/lib/priority';
import { cn, toISODate } from '@/lib/utils';
import type { Task } from '@/types/models';

/**
 * Pick an open task by typing, instead of scrolling a long flat list. Opens with "Today" (overdue,
 * due today, planned today or in progress) on top, then every other open task grouped by project.
 * Arrow keys move, Enter picks, Escape closes.
 */
export function TaskPicker({
  value,
  onChange,
  placeholder = 'No task',
  emptyLabel,
  className,
  autoOpen = false,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  /** Label of the "no task" choice at the top of the list. */
  emptyLabel?: string;
  className?: string;
  autoOpen?: boolean;
}) {
  const { tasks, homeOf, taskById } = useWorkspace();
  const [open, setOpen] = useState(autoOpen);
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = value ? taskById.get(value) : undefined;

  const groups = useMemo(() => {
    const today = toISODate(new Date());
    const query = q.trim().toLowerCase();
    const open = tasks
      .filter((t) => t.status !== 'done')
      .filter((t) => !query || `${t.title} ${homeOf(t)?.label ?? ''}`.toLowerCase().includes(query))
      .sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
    const isToday = (t: Task) => isOverdue(t) || t.dueDate === today || !!t.scheduledAt?.startsWith(today) || t.status === 'in_progress';
    const out: { label: string; color?: string; tasks: Task[] }[] = [];
    const todays = open.filter(isToday);
    if (todays.length) out.push({ label: 'Today', tasks: todays });
    const rest = open.filter((t) => !isToday(t));
    // Projects by name, then goals (for tasks that sit straight in one), then the rest.
    const byHome = new Map<string, { home: TaskHome | undefined; tasks: Task[] }>();
    for (const t of rest) {
      const home = homeOf(t);
      const key = homeKey(home);
      const group = byHome.get(key);
      if (group) group.tasks.push(t);
      else byHome.set(key, { home, tasks: [t] });
    }
    const rank = (h: TaskHome | undefined) => (!h ? 2 : h.kind === 'goal' ? 1 : 0);
    const homes = [...byHome.values()].sort((a, b) => rank(a.home) - rank(b.home) || (a.home?.label ?? '').localeCompare(b.home?.label ?? ''));
    for (const g of homes) out.push({ label: g.home?.label ?? 'No project or goal', color: g.home?.color, tasks: g.tasks });
    return out;
  }, [tasks, homeOf, q]);

  const flat = useMemo(() => [null as Task | null, ...groups.flatMap((g) => g.tasks)], [groups]);

  const pick = (t: Task | null) => {
    onChange(t ? t.id : null);
    setOpen(false);
    setQ('');
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = Math.max(0, Math.min(flat.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)));
      setCursor(n);
      listRef.current?.querySelector(`[data-i="${n}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(flat[cursor] ?? null);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setCursor(0);
        }}
        className={cn('flex h-8 w-full items-center gap-2 rounded-md border border-input bg-card px-2.5 text-left text-[0.82rem] cursor-pointer hover:border-primary/40', className)}
        aria-haspopup="listbox"
      >
        {selected && homeOf(selected) && <ProjectDot color={homeOf(selected)!.color} />}
        <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>{selected?.title ?? placeholder}</span>
        {selected ? (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Clear task"
          >
            <X className="size-3.5" />
          </span>
        ) : (
          <ChevronDown className="size-3.5 text-muted-foreground" />
        )}
      </button>
    );
  }

  let i = 0;
  return (
    <div className={cn('rounded-md border border-input bg-card', className)} onKeyDown={onKey}>
      <div className="flex items-center gap-2 border-b px-2.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(e.target.value ? 1 : 0);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.closest('[data-task-picker]')?.contains(e.relatedTarget as Node)) setTimeout(() => setOpen(false), 120);
          }}
          placeholder="Type to find a task…"
          className="h-8 w-full bg-transparent text-[0.82rem] outline-none placeholder:text-muted-foreground/70"
          aria-label="Find a task"
          role="combobox"
          aria-expanded
          aria-controls="task-picker-list"
        />
      </div>
      <div ref={listRef} id="task-picker-list" role="listbox" data-task-picker className="max-h-60 overflow-y-auto p-1">
        <Option index={i++} cursor={cursor} active={!value} onPick={() => pick(null)} label={emptyLabel ?? placeholder} muted />
        {groups.map((g) => (
          <div key={g.label}>
            <p className="flex items-center gap-1.5 px-2 pb-0.5 pt-2 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
              {g.color && <ProjectDot color={g.color} />} <span className="truncate">{g.label}</span>
            </p>
            {g.tasks.map((t) => (
              <Option key={t.id} index={i++} cursor={cursor} active={t.id === value} onPick={() => pick(t)} label={t.title} />
            ))}
          </div>
        ))}
        {flat.length === 1 && <p className="px-2 py-3 text-center text-xs text-muted-foreground">No open task matches “{q}”.</p>}
      </div>
    </div>
  );
}

function Option({ index, cursor, active, onPick, label, muted }: { index: number; cursor: number; active: boolean; onPick: () => void; label: string; muted?: boolean }) {
  return (
    <button
      type="button"
      data-i={index}
      role="option"
      aria-selected={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      className={cn('flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[0.8rem] cursor-pointer', index === cursor ? 'bg-accent' : 'hover:bg-accent/60', muted && 'text-muted-foreground')}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {active && <Check className="size-3.5 shrink-0 text-primary" />}
    </button>
  );
}
