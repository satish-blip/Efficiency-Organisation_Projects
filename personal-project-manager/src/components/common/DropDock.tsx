import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarCheck2, CalendarClock, CalendarPlus, CheckCircle2, Copy, Crosshair, PauseCircle, PlayCircle, Sun } from 'lucide-react';
import { openCopyProject } from '@/components/forms/CopyProjectDialog';
import { copyTasks } from '@/db/repository';
import { openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { endDrag, useDragging, useDropTarget, type DragItem } from '@/lib/drag';
import { addToSprint, planToday, setProjectStatus, setTaskDue, setTaskStatus } from '@/lib/dropActions';
import { cn } from '@/lib/utils';

function Slot({ icon, label, onDrop, tone, kind = 'task' }: { icon: ReactNode; label: string; onDrop: (item: DragItem) => void; tone?: 'done'; kind?: DragItem['kind'] }) {
  const drop = useDropTarget({ accept: [kind], onDrop });
  return (
    <div
      {...drop.props}
      data-drop-slot={label}
      className={cn(
        'flex min-w-[84px] flex-col items-center gap-1 rounded-xl border border-dashed px-3 py-2 text-[0.72rem] font-medium transition-all',
        drop.over
          ? tone === 'done'
            ? 'scale-105 border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            : 'scale-105 border-primary bg-primary/10 text-primary'
          : 'border-border bg-card/80 text-muted-foreground',
      )}
    >
      <span className="[&_svg]:size-4">{icon}</span>
      {label}
    </div>
  );
}

async function copyTask(id: string) {
  const [copy] = await copyTasks([id]);
  if (copy) toast('Task copied', { tone: 'success', description: copy.title, action: { label: 'Open', onClick: () => openTask(copy.id) } });
}

/**
 * While a task is being dragged anywhere in the app, a dock drops in at the top of the screen (over the search bar, away from the lists and grids being dragged over) with
 * the most common things to do with it: give it a date, plan it on My day, add it to Focus, or
 * finish it. Every drop can be undone from the message that follows.
 */
export function DropDock() {
  const dragging = useDragging();
  useEffect(() => {
    // A drag that ends anywhere (or is cancelled with Esc) clears the shared state.
    const clear = () => setTimeout(endDrag, 0);
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, []);
  const show = dragging?.kind === 'task' || dragging?.kind === 'project';
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: -30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -30, opacity: 0 }}
          transition={{ type: 'spring', bounce: 0.2, duration: 0.3 }}
          className="pointer-events-none fixed inset-x-0 top-2 z-[70] flex justify-center px-3 no-print"
          role="region"
          aria-label={dragging?.kind === 'project' ? 'Drop the project here' : 'Drop the task here'}
        >
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border bg-background/95 p-2 shadow-[var(--shadow-float)] backdrop-blur">
            <span className="hidden px-2 text-[0.7rem] text-muted-foreground sm:block">Drop to</span>
            {dragging?.kind === 'project' ? (
              <>
                <Slot kind="project" icon={<PlayCircle />} label="Active" onDrop={(i) => void setProjectStatus(i.id, 'active')} />
                <Slot kind="project" icon={<PauseCircle />} label="On hold" onDrop={(i) => void setProjectStatus(i.id, 'on_hold')} />
                <Slot kind="project" icon={<CheckCircle2 />} label="Completed" tone="done" onDrop={(i) => void setProjectStatus(i.id, 'completed')} />
                <Slot kind="project" icon={<Copy />} label="Copy" onDrop={(i) => openCopyProject(i.id)} />
              </>
            ) : (
              <>
                <Slot icon={<Sun />} label="Today" onDrop={(i) => void setTaskDue(i.id, 'today')} />
                <Slot icon={<CalendarClock />} label="Tomorrow" onDrop={(i) => void setTaskDue(i.id, 'tomorrow')} />
                <Slot icon={<CalendarPlus />} label="Next week" onDrop={(i) => void setTaskDue(i.id, 'next-week')} />
                <Slot icon={<CalendarCheck2 />} label="My day" onDrop={(i) => void planToday(i.id)} />
                <Slot icon={<Crosshair />} label="Focus" onDrop={(i) => void addToSprint(i.id)} />
                <Slot icon={<Copy />} label="Copy" onDrop={(i) => void copyTask(i.id)} />
                <Slot icon={<CheckCircle2 />} label="Done" tone="done" onDrop={(i) => void setTaskStatus(i.id, 'done')} />
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
