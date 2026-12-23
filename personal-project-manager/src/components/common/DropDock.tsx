import { useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Network, CalendarCheck2, CalendarClock, CalendarPlus, CheckCircle2, Copy, Crosshair, Merge, PauseCircle, PlayCircle, Sun } from 'lucide-react';
import { openMerge } from '@/components/forms/MergeDialog';
import { openCopyProject } from '@/components/forms/CopyProjectDialog';
import { copyTasks } from '@/db/repository';
import { openTask } from '@/store/ui';
import { toast } from '@/store/toast';
import { endDrag, useDragging, useDragOrigin, useDropTarget, type DragItem } from '@/lib/drag';
import { focusOn, planToday, setProjectStatus, setTaskDue, setTaskStatus } from '@/lib/dropActions';
import { cn } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { useTeam } from '@/hooks/useTeam';
import { Avatar } from '@/features/team/ui';
import { assignTask, moveUnder } from '@/features/team/assign';

function Slot({ icon, label, onDrop, tone, kind = 'task' }: { icon: ReactNode; label: string; onDrop: (item: DragItem) => void; tone?: 'done'; kind?: DragItem['kind'] }) {
  const drop = useDropTarget({ accept: [kind], onDrop });
  return (
    <div
      {...drop.props}
      data-drop-slot={label}
      className={cn(
        'flex min-w-[70px] flex-col items-center gap-0.5 rounded-xl border border-dashed px-2 py-1.5 text-[0.7rem] font-medium transition-all',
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
 * While a task or project is being dragged anywhere in the app, a dock opens right next to it:
 * just below the card it was picked up from (above it when the card sits near the bottom of the
 * screen), centred on the pointer, so the options are a short move away. It offers
 * the most common things to do with it: give it a date, plan it on Today, start a focus session on it, or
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
  const origin = useDragOrigin();
  const teamMode = useSettings((x) => x.teamMode);
  const team = useTeam();
  const show = dragging?.kind === 'task' || dragging?.kind === 'project' || dragging?.kind === 'person';
  // Team mode: the people you hand work to most (your direct reports, else the top of the chart).
  const handTo = teamMode && dragging?.kind === 'task' ? (team.people.filter((p) => team.meId && p.manager_id === team.meId).length ? team.people.filter((p) => p.manager_id === team.meId) : team.people.filter((p) => !p.manager_id)).slice(0, 5) : [];
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!show || !ref.current) return setPos(null);
    const { width, height } = ref.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 10;
    const o = origin ?? { x: vw / 2, top: vh - height - 24, bottom: vh - height - 24 };
    const left = Math.max(8, Math.min(vw - width - 8, o.x - width / 2));
    const below = o.bottom + gap + height <= vh - 8;
    const top = below ? o.bottom + gap : Math.max(8, o.top - gap - height);
    setPos({ left, top, below });
  }, [show, origin, dragging?.kind, handTo.length]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: pos ? 1 : 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.15 }}
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
          className="pointer-events-none fixed z-[70] max-w-[calc(100vw-1rem)] no-print"
          role="region"
          aria-label={dragging?.kind === 'project' ? 'Drop the project here' : dragging?.kind === 'person' ? 'Drop the person here' : 'Drop the task here'}
        >
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border bg-background/95 p-1.5 shadow-[var(--shadow-float)] backdrop-blur">
            <span className="hidden px-2 text-[0.7rem] text-muted-foreground sm:block">Drop to</span>
            {dragging?.kind === 'person' ? (
              <Slot kind="person" icon={<Network />} label="No manager" onDrop={(i) => void moveUnder(team, i.id, null)} />
            ) : dragging?.kind === 'project' ? (
              <>
                <Slot kind="project" icon={<PlayCircle />} label="Active" onDrop={(i) => void setProjectStatus(i.id, 'active')} />
                <Slot kind="project" icon={<PauseCircle />} label="On hold" onDrop={(i) => void setProjectStatus(i.id, 'on_hold')} />
                <Slot kind="project" icon={<CheckCircle2 />} label="Completed" tone="done" onDrop={(i) => void setProjectStatus(i.id, 'completed')} />
                <Slot kind="project" icon={<Copy />} label="Copy" onDrop={(i) => openCopyProject(i.id)} />
                <Slot kind="project" icon={<Merge />} label="Merge" onDrop={(i) => openMerge('project', i.id)} />
              </>
            ) : (
              <>
                <Slot icon={<Sun />} label="Today" onDrop={(i) => void setTaskDue(i.id, 'today')} />
                <Slot icon={<CalendarClock />} label="Tomorrow" onDrop={(i) => void setTaskDue(i.id, 'tomorrow')} />
                <Slot icon={<CalendarPlus />} label="Next week" onDrop={(i) => void setTaskDue(i.id, 'next-week')} />
                <Slot icon={<CalendarCheck2 />} label="Plan today" onDrop={(i) => void planToday(i.id)} />
                <Slot icon={<Crosshair />} label="Focus now" onDrop={(i) => focusOn(i.id)} />
                <Slot icon={<Copy />} label="Copy" onDrop={(i) => void copyTask(i.id)} />
                <Slot icon={<CheckCircle2 />} label="Done" tone="done" onDrop={(i) => void setTaskStatus(i.id, 'done')} />
                {handTo.length > 0 && (
                  <div role="group" aria-label="Assign to" className="flex basis-full flex-wrap items-center justify-center gap-1.5 border-t pt-1.5">
                    <span className="hidden px-2 text-[0.7rem] text-muted-foreground sm:block">Assign to</span>
                    {handTo.map((p) => (
                      <Slot key={p.id} icon={<Avatar name={p.name} size="sm" />} label={p.name.split(' ')[0]} onDrop={(i) => void assignTask(team, i.id, p.id)} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
