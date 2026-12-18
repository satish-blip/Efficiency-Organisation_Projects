import { Check } from 'lucide-react';
import { draggableProps } from '@/lib/drag';
import { DueLabel, PriorityBadge, ProjectDot } from '@/components/common/badges';
import { updateTask } from '@/db/repository';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';
import type { Task } from '@/types/models';

export function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** One open task. Two lines on phones (title, then project and due date) so nothing runs off the edge. */
export function UpNextRow({ task: t, projectName, projectColor }: { task: Task; projectName?: string; projectColor?: string }) {
  return (
    <div {...draggableProps({ kind: 'task', id: t.id, label: t.title })} className="group flex w-full cursor-grab items-start gap-3 px-5 py-2.5 transition-colors hover:bg-accent/50 active:cursor-grabbing">
      <button
        onClick={async () => {
          await updateTask(t.id, { status: 'done' });
          toast('Marked done', { description: t.title, tone: 'success', action: { label: 'Undo', onClick: () => void updateTask(t.id, { status: t.status, progress: t.progress }) } });
        }}
        className="relative mt-0.5 flex size-4 shrink-0 items-center before:absolute before:-inset-1.5 before:content-[''] max-sm:before:-inset-3 justify-center rounded-full border-2 border-muted-foreground/40 text-transparent transition-colors hover:border-emerald-600 hover:text-emerald-600 cursor-pointer"
        aria-label={`Mark ${t.title} done`}
        title="Mark done"
      >
        <Check className="size-2.5" strokeWidth={4} />
      </button>
      <button onClick={() => openTask(t.id)} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left cursor-pointer sm:flex-row sm:items-center sm:gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[0.84rem] font-medium leading-snug sm:truncate">{t.title}</span>
          {projectName && (
            <span className="flex min-w-0 items-center gap-1.5 text-[0.7rem] text-muted-foreground">
              <ProjectDot color={projectColor} /> <span className="truncate">{projectName}</span>
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <PriorityBadge priority={t.priority} />
          <DueLabel task={t} className="whitespace-nowrap text-xs sm:w-28 sm:justify-end sm:text-right" />
        </span>
      </button>
    </div>
  );
}
