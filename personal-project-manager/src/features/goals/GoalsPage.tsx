import { useEffect, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Flag, Pencil, Plus, Target } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectStatusBadge } from '@/components/common/badges';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress, Ring } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { openGoal } from '@/store/ui';
import { goalProgress } from '@/lib/metrics';
import { GoalQuickEdit } from './GoalQuickEdit';
import { cn, daysUntil, formatDate, formatHours, pluralize, sum } from '@/lib/utils';
import { draggableProps, useDropTarget } from '@/lib/drag';
import { linkProjectToGoal, unlinkProjectFromGoal } from '@/lib/dropActions';
import { ProjectDot } from '@/components/common/badges';
import type { Goal, Project } from '@/types/models';

/** A goal takes projects dropped on it: from the strip below, the sidebar, or another goal. */
function GoalDrop({ goal, children }: { goal: Goal; children: ReactNode }) {
  const drop = useDropTarget({
    accept: ['project'],
    canDrop: (item) => item.from !== goal.id && (!goal.projectIds.includes(item.id) || !!item.from),
    onDrop: (item) => void linkProjectToGoal(item.id, goal.id, item.from ?? null),
  });
  return (
    <div {...drop.props} data-drop-goal={goal.title} className={cn('rounded-xl transition-all', drop.active && 'outline-1 outline-dashed outline-primary/40', drop.over && 'scale-[1.01] outline-2 outline-solid outline-primary')}>
      {children}
    </div>
  );
}

/** Projects not in any goal, ready to drag onto one. Dropping a goal's project here unlinks it. */
function UnlinkedStrip({ projects }: { projects: Project[] }) {
  const drop = useDropTarget({ accept: ['project'], canDrop: (item) => !!item.from, onDrop: (item) => void unlinkProjectFromGoal(item.id, item.from!) });
  return (
    <Card {...drop.props} className={cn('mb-4 p-3 transition-colors', drop.over && 'bg-primary/5 outline-2 outline-dashed outline-primary')}>
      <p className="mb-2 text-[0.72rem] text-muted-foreground">
        {projects.length ? 'Drag a project onto a goal to link it. Drag one out of a goal and drop it here to unlink it.' : 'Every active project is part of a goal. Drag one out of a goal and drop it here to unlink it.'}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {projects.map((p) => (
          <span key={p.id} {...draggableProps({ kind: 'project', id: p.id, label: p.name })} className="inline-flex cursor-grab items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[0.75rem] font-medium shadow-[var(--shadow-soft)] hover:border-primary/40 active:cursor-grabbing" aria-label={`Drag ${p.name}`}>
            <ProjectDot color={p.color} /> {p.name}
          </span>
        ))}
      </div>
    </Card>
  );
}

export function GoalsPage({ highlight }: { highlight: string | null }) {
  const { goals, projects, tasks, progress } = useWorkspace();

  useEffect(() => {
    if (highlight) document.getElementById(`goal-${highlight}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlight]);

  const overall = goals.length ? Math.round(sum(goals.map((g) => goalProgress(g, projects, progress))) / goals.length) : 0;

  return (
    <div>
      <PageHeader
        icon={<Target />}
        title="Goals"
        description={`${pluralize(goals.length, 'long-term goal')} · overall ${overall}% complete`}
        actions={
          <Button onClick={() => openGoal(null)}>
            <Plus /> New goal
          </Button>
        }
      />
      {goals.length === 0 ? (
        <Card>
          <EmptyState icon={<Target />} title="No goals yet" description="Goals group projects into a long-term outcome and track overall completion automatically." action={<Button onClick={() => openGoal(null)}><Plus /> New goal</Button>} />
        </Card>
      ) : (
        <>
        <UnlinkedStrip projects={projects.filter((p) => !['completed', 'cancelled'].includes(p.status) && !goals.some((g) => g.projectIds.includes(p.id)))} />
        <div className="grid gap-4 xl:grid-cols-2">
          {goals.map((g, i) => {
            const v = goalProgress(g, projects, progress);
            const linked = projects.filter((p) => g.projectIds.includes(p.id));
            const goalTasks = tasks.filter((t) => t.projectId && g.projectIds.includes(t.projectId));
            const open = goalTasks.filter((t) => t.status !== 'done');
            const milestones = goalTasks.filter((t) => t.milestone);
            const d = daysUntil(g.targetDate);
            return (
              <motion.div key={g.id} id={`goal-${g.id}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <GoalDrop goal={g}>
                <Card className={cn('overflow-hidden transition-shadow', highlight === g.id && 'ring-2 ring-primary/50')}>
                  <div className="flex items-start gap-4 p-5" style={{ background: `linear-gradient(135deg, ${g.color}14, transparent 60%)` }}>
                    <Ring value={v} size={76} stroke={7} color={g.color}>
                      <span className="text-base">{v}%</span>
                    </Ring>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.68rem] font-medium uppercase tracking-wider text-muted-foreground">{g.category}</p>
                      <h2 className="text-lg font-semibold leading-tight tracking-tight">{g.title}</h2>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{g.description}</p>
                      <div className="mt-2.5 flex flex-wrap gap-3 text-[0.7rem] text-muted-foreground">
                        {g.targetDate && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="size-3" /> {formatDate(g.targetDate)} {d !== null && (d >= 0 ? `· ${d}d left` : `· ${Math.abs(d)}d past`)}
                          </span>
                        )}
                        <span>{pluralize(open.length, 'open task')}</span>
                        <span>{formatHours(sum(open.map((t) => t.estimatedHours)))} remaining</span>
                        <span className="inline-flex items-center gap-1">
                          <Flag className="size-3" /> {milestones.filter((m) => m.status === 'done').length}/{milestones.length} milestones
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      <GoalQuickEdit goal={g} linked={linked} progress={progress} />
                      <Button variant="ghost" size="icon-sm" onClick={() => openGoal(g.id)} aria-label="Edit goal" title="Edit goal">
                        <Pencil />
                      </Button>
                    </div>
                  </div>
                  <div className="divide-y border-t">
                    {linked.length === 0 && <p className="px-5 py-4 text-xs text-muted-foreground">Drag projects here, or link them in the goal's settings, to track its progress.</p>}
                    {linked.map((p) => (
                      <button key={p.id} {...draggableProps({ kind: 'project', id: p.id, label: p.name, from: g.id })} onClick={() => navigate('projects', p.id)} className="grid w-full grid-cols-[1fr_auto_140px] items-center gap-3 px-5 py-2.5 text-left hover:bg-accent/40 cursor-pointer">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: p.color }} />
                          <span className="truncate text-[0.82rem] font-medium">{p.name}</span>
                        </span>
                        <ProjectStatusBadge status={p.status} />
                        <span className="flex items-center gap-2">
                          <Progress value={progress.get(p.id) ?? 0} color={p.color} size="sm" />
                          <span className="w-8 text-right text-[0.7rem] tabular-nums text-muted-foreground">{progress.get(p.id) ?? 0}%</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </Card>
                </GoalDrop>
              </motion.div>
            );
          })}
        </div>
        </>
      )}
    </div>
  );
}
