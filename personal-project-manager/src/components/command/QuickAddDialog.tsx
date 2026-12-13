import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Folder, Hash, Zap } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/input';
import { PriorityBadge, ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { openTask, uiStore, useUI } from '@/store/ui';
import { newTask, saveTask } from '@/db/repository';
import { parseQuickAdd } from '@/lib/quickParse';
import { suggestUrgency } from '@/lib/priority';
import { shortDate } from '@/lib/utils';
import { toast } from '@/store/toast';
import { useMinimalisticMode } from '@/lib/minimalMode';

export function QuickAddDialog() {
  const open = useUI((s) => s.quickAddOpen);
  const defaults = useUI((s) => s.quickAddDefaults);
  const { projects, projectById } = useWorkspace();
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText('');
  }, [open]);
  const parsed = useMemo(() => parseQuickAdd(text, projects), [text, projects]);
  const close = () => uiStore.set({ quickAddOpen: false });
  const [minimal] = useMinimalisticMode();

  const build = () => {
    const due = parsed.dueDate ?? defaults?.dueDate ?? null;
    return newTask({
      ...defaults,
      title: parsed.title,
      tags: [...(defaults?.tags ?? []), ...parsed.tags],
      projectId: parsed.projectId ?? defaults?.projectId ?? null,
      dueDate: due,
      urgency: suggestUrgency(due),
      estimatedHours: parsed.estimatedHours ?? defaults?.estimatedHours ?? 1,
      inSprint: parsed.inSprint || !!defaults?.inSprint,
      ...(parsed.priority ? { priority: parsed.priority, priorityOverride: true } : {}),
    });
  };

  const create = async () => {
    if (!parsed.title) return;
    const t = await saveTask(build());
    toast('Task added', { description: t.title, tone: 'success', action: { label: 'Open', onClick: () => openTask(t.id) } });
    setText('');
  };

  const project = parsed.projectId ? projectById.get(parsed.projectId) : defaults?.projectId ? projectById.get(defaults.projectId) : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-xl top-[18vh]" hideClose aria-describedby={undefined}>
        <DialogTitle className="sr-only">Quick add task</DialogTitle>
        <div className="p-4">
          {minimal && (
            <div className="mb-3">
              <p className="text-[0.95rem] font-semibold">New task</p>
              <p className="text-sm text-muted-foreground">Type what needs doing, then press Enter. Optional extras: @project #tag !high ~2h and a day such as friday.</p>
            </div>
          )}
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void create().then(() => !(e.metaKey || e.ctrlKey) && close());
              }
            }}
            placeholder="What needs doing?  e.g. Draft abstract @conference #writing !high ~2h friday"
            className={minimal ? 'w-full rounded-md border bg-card px-3 py-2.5 text-[0.95rem] outline-none placeholder:text-muted-foreground/60' : 'w-full bg-transparent text-[0.95rem] outline-none placeholder:text-muted-foreground/60'}
            aria-label="Task"
          />
          <div className="mt-3 flex min-h-6 flex-wrap items-center gap-1.5 text-xs">
            {project && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5">
                <Folder className="size-3" /> <ProjectDot color={project.color} /> {project.name}
              </span>
            )}
            {(parsed.dueDate ?? defaults?.dueDate) && (
              <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5">
                <CalendarDays className="size-3" /> {shortDate(parsed.dueDate ?? defaults?.dueDate)}
              </span>
            )}
            {parsed.priority && <PriorityBadge priority={parsed.priority} />}
            {parsed.estimatedHours !== null && (
              <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5">
                <Clock className="size-3" /> {parsed.estimatedHours}h
              </span>
            )}
            {parsed.inSprint && (
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">
                <Zap className="size-3" /> Sprint
              </span>
            )}
            {parsed.tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-0.5 rounded-md bg-muted px-1.5 py-0.5">
                <Hash className="size-3" />
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5 text-[0.7rem] text-muted-foreground">
          <span className="hidden sm:block">
            <b>@</b>project <b>#</b>tag <b>!</b>high <b>~</b>2h <b>*</b>sprint · today, fri, 2026-03-01
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const t = build();
                close();
                openTask(null, { ...t, title: parsed.title });
              }}
            >
              More options
            </Button>
            <Button size="sm" disabled={!parsed.title} onClick={() => void create().then(close)}>
              Add task <Kbd className="ml-1 border-white/20 bg-white/15 text-white">↵</Kbd>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
