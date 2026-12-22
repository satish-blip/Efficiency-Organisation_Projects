import { useMemo, useState } from 'react';
import { CalendarDays, FileText, Folder, Plus, SlidersHorizontal, Target } from 'lucide-react';
import { SmartTaskInput } from '@/components/command/SmartTaskInput';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { PriorityBadge, ProjectDot } from './badges';
import { useWorkspace } from '@/hooks/useData';
import { deleteTasks, newTask, saveTask } from '@/db/repository';
import { parseQuickAdd, quickTaskFields, splitLines } from '@/lib/quickParse';
import { cn, pluralize, shortDate } from '@/lib/utils';
import { openQuickAdd, openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { useSettings } from '@/store/settings';
import type { Task } from '@/types/models';

/**
 * Always-visible "Add a task" line. Type and press Enter; the same shortcuts as quick add work
 * (@project, #tag, !high, ~2h, friday), and a pasted list adds one task per line.
 */
export function QuickCaptureBar({ defaults, className, placeholder }: { defaults?: Partial<Task>; className?: string; placeholder?: string }) {
  const { projects, projectById, goals } = useWorkspace();
  const [text, setText] = useState('');
  const [description, setDescription] = useState('');
  const [showDesc, setShowDesc] = useState(false);
  const teamHint = useSettings((s) => s.teamMode) ? ' · + person' : '';
  const lines = useMemo(() => splitLines(text).map((l) => ({ ...l, parsed: parseQuickAdd(l.text, projects) })).filter((l) => l.parsed.title), [text, projects]);
  const first = lines[0]?.parsed;
  const project = first?.projectId ? projectById.get(first.projectId) : defaults?.projectId ? projectById.get(defaults.projectId) : undefined;
  const goal = !project ? goals.find((g) => g.id === (first?.goalId ?? defaults?.goalId)) : undefined;

  const add = async () => {
    if (!lines.length) return;
    const created: Task[] = [];
    const base = Date.now();
    for (const [i, l] of lines.entries()) {
      const f = quickTaskFields(l.parsed, {}, defaults ?? {});
      const mergedDesc = [f.description, description.trim()].filter(Boolean).join('\n');
      created.push(await saveTask(newTask({ ...f, description: mergedDesc, order: base + i, ...(l.done ? { status: 'done' as const } : {}) })));
    }
    setText('');
    setDescription('');
    setShowDesc(false);
    toast(created.length === 1 ? 'Task added' : `${created.length} tasks added`, {
      description: created.length === 1 ? created[0].title : undefined,
      tone: 'success',
      action: created.length === 1 ? { label: 'Open', onClick: () => openTask(created[0].id) } : { label: 'Undo', onClick: () => void deleteTasks(created.map((t) => t.id)) },
    });
  };

  return (
    <div className={cn('rounded-xl border bg-card px-3 py-2 shadow-[var(--shadow-soft)] transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15', className)}>
      <div className="flex items-start gap-2">
        <Plus className="mt-[3px] size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <SmartTaskInput value={text} onChange={setText} onSubmit={() => void add()} placeholder={placeholder ?? 'Add a task, e.g. Call bank tomorrow !high'} className="text-sm" maxRows={6} ariaLabel="Add a task" />
        </div>
        <button
          type="button"
          onClick={() => setShowDesc((s) => !s)}
          className={cn('-my-1 mt-[1px] rounded p-1.5 hover:bg-accent hover:text-foreground cursor-pointer', showDesc || description ? 'text-primary' : 'text-muted-foreground')}
          aria-label="Add description"
          title="Add description"
        >
          <FileText className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => openQuickAdd({ ...defaults, ...(description.trim() ? { description: description.trim() } : {}) })}
          className="-my-1 -mr-1 mt-[1px] rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          aria-label="More ways to add tasks"
          title="Open quick add (N)"
        >
          <SlidersHorizontal className="size-3.5" />
        </button>
      </div>
      {(showDesc || text.trim() || description.trim()) && (
        <div className="mt-1.5 pl-6">
          <AutoTextarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add description (optional)…"
            minRows={1}
            maxHeight={140}
            className="border-0 bg-muted/35 px-2 py-1 text-xs shadow-none focus-visible:ring-1"
            aria-label="Task description"
          />
        </div>
      )}
      {text.trim() && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-6 text-[0.7rem] text-muted-foreground">
          {lines.length > 1 ? (
            <span>{pluralize(lines.length, 'task')} · Enter to add all</span>
          ) : (
            <>
              <span>Enter to add</span>
              {project && (
                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5">
                  <Folder className="size-3" /> <ProjectDot color={project.color} /> {project.name}
                </span>
              )}
              {goal && (
                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5">
                  <Target className="size-3" /> <ProjectDot color={goal.color} /> {goal.title}
                </span>
              )}
              {(first?.dueDate ?? defaults?.dueDate) && (
                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5">
                  <CalendarDays className="size-3" /> {shortDate(first?.dueDate ?? defaults?.dueDate)}
                </span>
              )}
              {first?.priority && <PriorityBadge priority={first.priority} compact />}
              <span className="ml-auto hidden sm:inline">Shift+Enter for another line · @ project/goal · # tag{teamHint}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
