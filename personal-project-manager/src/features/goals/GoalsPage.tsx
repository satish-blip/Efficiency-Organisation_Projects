import { projectsInGoals } from '@/lib/filters';
import { RenameInput } from '@/components/common/RenameInput';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AddTile } from '@/components/common/AddHere';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, FileOutput, FileText, Flag, GripVertical, Layers, Merge, Pencil, Plus, Search, Target, Workflow, X } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectStatusBadge } from '@/components/common/badges';
import { MultiSelect } from '@/components/common/MultiSelect';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { Progress, Ring } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { openGoal, openTask } from '@/store/ui';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import { goalProgress } from '@/lib/metrics';
import { GoalQuickEdit } from './GoalQuickEdit';
import { DeleteButton } from '@/components/common/DeleteButton';
import { askDeleteGoal } from '@/lib/deleteActions';
import { cn, daysUntil, formatDate, formatHours, pluralize, shortDate, sum } from '@/lib/utils';
import { draggableProps, useDragging, useDropTarget } from '@/lib/drag';
import { moveToPlaceOf } from '@/lib/combine';
import { openHandover } from '@/components/forms/HandoverDialog';
import { openMerge } from '@/components/forms/MergeDialog';
import { linkProjectToGoal, setTaskField, setTaskStatus, unlinkProjectFromGoal } from '@/lib/dropActions';
import { newNote, reorderGoals, updateGoal, saveNote, updateTask } from '@/db/repository';
import { isGoalNote } from '@/lib/noteLinks';
import { setActiveSelection } from '@/store/clipboard';
import { ProjectDot } from '@/components/common/badges';
import { PROJECT_CATEGORIES, type Goal, type Project, type ProjectCategory, type Task } from '@/types/models';

/** One of the two places on a goal card where another goal can be dropped. */
function GoalZone({ goal, icon, label, onDrop }: { goal: Goal; icon: ReactNode; label: string; onDrop: (id: string) => void }) {
  const drop = useDropTarget({ accept: ['goal'], canDrop: (item) => item.id !== goal.id, onDrop: (item) => onDrop(item.id) });
  return (
    <div
      {...drop.props}
      data-goal-zone={label}
      className={cn(
        'min-w-0 flex-1 rounded-lg border-2 border-dashed p-3 text-center text-xs font-semibold transition-colors [&_*]:pointer-events-none [&_svg]:size-5',
        drop.over ? 'border-primary bg-primary text-primary-foreground' : 'border-primary/40 bg-card text-foreground',
      )}
    >
      {/* Stays in sight while a tall card is scrolled past the top. */}
      <div className="sticky top-6 flex flex-col items-center gap-1.5 pt-4">
        {icon}
        <span className="line-clamp-2 max-w-full">{label}</span>
      </div>
    </div>
  );
}

/**
 * A goal takes projects and tasks dropped on it. While another goal is being dragged, the card
 * shows two clear choices instead: take this place in the order, or merge into this goal.
 */
function GoalDrop({ goal, allGoalIds, children }: { goal: Goal; allGoalIds: string[]; children: ReactNode }) {
  const drop = useDropTarget({
    accept: ['project', 'task'],
    canDrop: (item) =>
      item.kind === 'task' ||
      (item.kind === 'project' && item.from !== goal.id && (!goal.projectIds.includes(item.id) || !!item.from)),
    onDrop: (item) => {
      if (item.kind === 'task') {
        void setTaskField(item.id, { goalId: goal.id, projectId: null }, `Added to ${goal.title}`);
      } else {
        void linkProjectToGoal(item.id, goal.id, item.from ?? null);
      }
    },
  });
  const dragging = useDragging();
  const choosing = dragging?.kind === 'goal' && dragging.id !== goal.id;
  return (
    <div {...drop.props} data-drop-goal={goal.title} className={cn('relative rounded-xl transition-all', drop.active && 'outline-1 outline-dashed outline-primary/40', drop.over && 'scale-[1.01] outline-2 outline-solid outline-primary')}>
      {children}
      {choosing && (
        <div className="absolute inset-0 z-20 flex gap-2 rounded-xl bg-background/85 p-2">
          <GoalZone goal={goal} icon={<ArrowUpDown />} label="Move to this place" onDrop={(id) => void reorderGoals(moveToPlaceOf(allGoalIds, id, goal.id))} />
          <GoalZone goal={goal} icon={<Merge />} label={`Merge into ${goal.title}`} onDrop={(id) => openMerge('goal', id, goal.id)} />
        </div>
      )}
    </div>
  );
}

/** Inline editable heading for quick goal renaming. */
function InlineGoalTitle({ goal }: { goal: Goal }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <RenameInput
        value={goal.title}
        label="Rename goal"
        className="w-full bg-background/80 px-1.5 py-0.5 text-lg font-semibold leading-tight tracking-tight"
        onDone={(title) => {
          setEditing(false);
          if (title) void updateGoal(goal.id, { title });
        }}
      />
    );
  }
  return (
    <h2
      onDoubleClick={() => setEditing(true)}
      title="Double-click to rename goal"
      className="group/title inline-flex max-w-full items-center gap-1.5 text-lg font-semibold leading-tight tracking-tight cursor-text"
    >
      <span className="truncate">{goal.title}</span>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/title:opacity-100 focus:opacity-100 cursor-pointer"
        aria-label={`Rename ${goal.title}`}
        title="Rename goal"
      >
        <Pencil className="size-3" />
      </button>
    </h2>
  );
}

/** Projects not in any goal, ready to drag onto one. Dropping a goal's project here unlinks it. */
function UnlinkedStrip({ projects }: { projects: Project[] }) {
  const drop = useDropTarget({ accept: ['project'], canDrop: (item) => !!item.from, onDrop: (item) => void unlinkProjectFromGoal(item.id, item.from!) });
  return (
    <Card {...drop.props} className={cn('mb-3 p-3 transition-colors', drop.over && 'bg-primary/5 outline-2 outline-dashed outline-primary')}>
      <p className="mb-2 text-[0.72rem] text-muted-foreground">
        {projects.length ? 'Drag a project onto a goal to link it. Drag one out of a goal and drop it here to unlink it.' : 'Every active project is part of a goal. Drag one out of a goal and drop it here to unlink it.'}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {projects.map((p) => (
          <span key={p.id} {...draggableProps({ kind: 'project', id: p.id, label: p.name })} className="inline-flex max-w-full cursor-grab items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[0.75rem] font-medium shadow-[var(--shadow-soft)] hover:border-primary/40 active:cursor-grabbing" title={`Drag ${p.name} onto a goal`}>
            <ProjectDot color={p.color} /> <span className="truncate">{p.name}</span>
          </span>
        ))}
      </div>
    </Card>
  );
}

export function GoalsPage({ highlight }: { highlight: string | null }) {
  const { goals, projects, tasks, notes, progress } = useWorkspace();
  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState<ProjectCategory[]>([]);
  const [kind, setKind] = useState<'all' | 'dated' | 'ongoing'>('all');

  useEffect(() => {
    if (highlight) document.getElementById(`goal-${highlight}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlight]);

  const inSomeGoal = useMemo(() => projectsInGoals(new Set(goals.map((g) => g.id)), goals, projects), [goals, projects]);
  const allGoalIds = useMemo(() => goals.map((g) => g.id), [goals]);
  const visibleGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((g) => {
      if (q && !`${g.title} ${g.description} ${g.category}`.toLowerCase().includes(q)) return false;
      if (categories.length && !categories.includes(g.category)) return false;
      if (kind === 'ongoing' && !g.ongoing) return false;
      if (kind === 'dated' && g.ongoing) return false;
      return true;
    });
  }, [goals, search, categories, kind]);

  const moveGoal = (id: string, delta: -1 | 1) => {
    const idx = allGoalIds.indexOf(id);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= allGoalIds.length) return;
    const next = [...allGoalIds];
    const [item] = next.splice(idx, 1);
    next.splice(nextIdx, 0, item);
    void reorderGoals(next);
  };

  const overall = goals.length ? Math.round(sum(goals.map((g) => goalProgress(g, projects, progress, tasks))) / goals.length) : 0;
  const hasFilter = !!(search.trim() || categories.length || kind !== 'all');

  return (
    <div>
      <PageHeader
        icon={<Target />}
        title="Goals"
        description={`${pluralize(goals.length, 'long-term goal')} · overall ${overall}% complete`}
        guide="Drag a goal onto another to move or merge it"
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('planner')} title="See goals, projects and tasks on one canvas (G B)">
              <Workflow /> Open Planner
            </Button>
            <Button onClick={() => openGoal(null)}>
              <Plus /> New goal
            </Button>
          </>
        }
      />
      {goals.length === 0 ? (
        <Card>
          <EmptyState icon={<Target />} title="No goals yet" description="Goals group projects into a long-term outcome and track overall completion automatically." action={<Button onClick={() => openGoal(null)}><Plus /> New goal</Button>} />
        </Card>
      ) : (
        <>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter goals…" className="h-7 w-44 pl-7 text-xs" aria-label="Filter goals" />
          </div>
          <MultiSelect label="Category" icon={<Layers />} options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))} selected={categories} onChange={setCategories} />
          <Segmented
            size="sm"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'All' },
              { value: 'dated', label: 'Dated' },
              { value: 'ongoing', label: 'Ongoing' },
            ]}
          />
          {hasFilter && (
            <Button variant="ghost" size="sm" className="h-7" onClick={() => { setSearch(''); setCategories([]); setKind('all'); }}>
              <X /> Clear
            </Button>
          )}
        </div>
        <UnlinkedStrip projects={projects.filter((p) => !['completed', 'cancelled'].includes(p.status) && !inSomeGoal.has(p.id))} />
        <div className="grid gap-3 xl:grid-cols-2">
          {visibleGoals.map((g, i) => {
            const globalIdx = allGoalIds.indexOf(g.id);
            const v = goalProgress(g, projects, progress, tasks);
            const linked = projects.filter((p) => g.projectIds.includes(p.id));
            const direct = tasks.filter((t) => t.goalId === g.id && !t.projectId);
            // Sub-projects of a linked project count too, as they do in the percentage.
            const inside = projectsInGoals(new Set([g.id]), goals, projects);
            const goalTasks = [...tasks.filter((t) => t.projectId && inside.has(t.projectId)), ...direct];
            const open = goalTasks.filter((t) => t.status !== 'done');
            const milestones = goalTasks.filter((t) => t.milestone);
            const d = daysUntil(g.targetDate);
            return (
              <motion.div key={g.id} id={`goal-${g.id}`} className="min-w-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.2) }}>
                <GoalDrop goal={g} allGoalIds={allGoalIds}>
                <Card className={cn('@container overflow-hidden transition-shadow', highlight === g.id && 'ring-2 ring-primary/50')}>
                  <div className="flex items-start gap-3 p-4 @max-2xl:flex-wrap" style={{ background: `linear-gradient(135deg, ${g.color}14, transparent 60%)` }}>
                    <Ring value={v} size={76} stroke={7} color={g.color}>
                      <span className="text-base">{v}%</span>
                    </Ring>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.68rem] font-medium uppercase tracking-wider text-muted-foreground">{g.category}</p>
                      <InlineGoalTitle goal={g} />
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{g.description}</p>
                      <div className="mt-2.5 flex flex-wrap gap-3 text-[0.7rem] text-muted-foreground">
                        {g.ongoing && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="size-3" /> Ongoing{g.startDate ? ` since ${formatDate(g.startDate)}` : ''}
                          </span>
                        )}
                        {!g.ongoing && g.targetDate && (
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
                    <div className="flex shrink-0 items-center gap-0.5 @max-2xl:-my-2 @max-2xl:basis-full @max-2xl:justify-end">
                      <span
                        {...draggableProps({ kind: 'goal', id: g.id, label: g.title })}
                        className="cursor-grab rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
                        role="img"
                        aria-label={`Drag ${g.title} onto another goal to move or merge it`}
                        title="Drag onto another goal to move or merge"
                      >
                        <GripVertical className="size-3.5" />
                      </span>
                      <Button variant="ghost" size="icon-sm" disabled={globalIdx <= 0} onClick={() => moveGoal(g.id, -1)} aria-label={`Move ${g.title} earlier`} title="Move earlier">
                        <ArrowUp />
                      </Button>
                      <Button variant="ghost" size="icon-sm" disabled={globalIdx >= allGoalIds.length - 1} onClick={() => moveGoal(g.id, 1)} aria-label={`Move ${g.title} later`} title="Move later">
                        <ArrowDown />
                      </Button>
                      {goals.length > 1 && (
                        <Button variant="ghost" size="icon-sm" onClick={() => openMerge('goal', g.id)} aria-label={`Merge ${g.title} into another goal`} title="Merge into another goal">
                          <Merge />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" onClick={() => openHandover({ kind: 'goal', ids: [g.id] })} aria-label={`Hand over ${g.title}`} title="Hand over: Excel or text file with everything in this goal">
                        <FileOutput />
                      </Button>
                      <DeleteButton label={`Delete ${g.title}`} onClick={() => void askDeleteGoal(g.id)} />
                      <GoalQuickEdit goal={g} linked={linked} progress={progress} />
                    </div>
                  </div>
                  <div className="divide-y border-t">
                    {linked.length === 0 && direct.length === 0 && <p className="px-4 py-4 text-xs text-muted-foreground">Add tasks below, or drag projects here, to track its progress.</p>}
                    {linked.map((p) => (
                      <button key={p.id} {...draggableProps({ kind: 'project', id: p.id, label: p.name, from: g.id })} onClick={() => navigate('projects', p.id)} className="grid w-full grid-cols-[1fr_auto_140px] items-center gap-3 px-4 py-2.5 text-left hover:bg-accent/40 cursor-pointer">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: p.color }} />
                          <span className="truncate text-[0.82rem] font-medium">{p.name}</span>
                        </span>
                        <ProjectStatusBadge status={p.status} />
                        <span className="flex items-center gap-2">
                          <Progress value={progress.get(p.id) ?? 0} color={p.color} size="sm" label={`${p.name} progress`} />
                          <span className="w-8 text-right text-[0.7rem] tabular-nums text-muted-foreground">{progress.get(p.id) ?? 0}%</span>
                        </span>
                      </button>
                    ))}
                    <GoalTasks goal={g} tasks={direct} />
                    {(() => {
                      // Every button here opens Notes showing only this goal's notes.
                      const gNotes = notes.filter((n) => isGoalNote(n, g));
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => navigate('notes', null, { goal: g.id })}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.7rem] font-medium text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                            aria-label={`All notes for ${g.title}`}
                            title="Open Notes with only this goal's notes"
                          >
                            <FileText className="size-3.5" /> {pluralize(gNotes.length, 'note')}
                          </button>
                          {gNotes.slice(0, 4).map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => navigate('notes', n.id, { goal: g.id })}
                              title={n.title || 'Untitled note'}
                              className="inline-flex max-w-44 items-center gap-1 rounded-full border bg-muted/30 px-2 py-0.5 text-[0.7rem] hover:bg-accent cursor-pointer"
                            >
                              <span className="truncate">{n.title || 'Untitled note'}</span>
                            </button>
                          ))}
                          {gNotes.length > 4 && (
                            <button type="button" onClick={() => navigate('notes', null, { goal: g.id })} className="text-[0.7rem] font-medium text-primary hover:underline cursor-pointer">
                              +{gNotes.length - 4} more
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const n = newNote({ type: 'goal', goalId: g.id, goalIds: [g.id], title: `${g.title} note` });
                              await saveNote(n);
                              navigate('notes', n.id, { goal: g.id });
                            }}
                            className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-primary hover:underline cursor-pointer"
                          >
                            <Plus className="size-3" /> Add note
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </Card>
                </GoalDrop>
              </motion.div>
            );
          })}
          <AddTile label="New goal" onClick={() => openGoal(null)} className="min-h-40" />
        </div>
        </>
      )}
    </div>
  );
}

/** Tasks that belong straight to a goal (books for a reading goal), and a box to add more. */
function GoalTasks({ goal, tasks }: { goal: Goal; tasks: Task[] }) {
  const [all, setAll] = useState(false);
  const open = tasks.filter((t) => t.status !== 'done').sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.order - b.order);
  const done = tasks.length - open.length;
  const shown = all ? open : open.slice(0, 5);
  return (
    <div className="space-y-1 px-4 py-3">
      {tasks.length > 0 && (
        <p className="text-[0.7rem] font-medium text-muted-foreground">
          Tasks · {done} of {tasks.length} done
        </p>
      )}
      {shown.map((t) => (
        <GoalTaskRow key={t.id} task={t} />
      ))}
      {open.length > 5 && (
        <button className="text-[0.72rem] text-primary hover:underline cursor-pointer" onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show ${open.length - 5} more`}
        </button>
      )}
      <QuickCaptureBar defaults={{ goalId: goal.id, projectId: null }} placeholder={`Add to ${goal.title} (paste a list for many)`} className="mt-1.5 shadow-none" />
    </div>
  );
}

function GoalTaskRow({ task: t }: { task: Task }) {
  const [editing, setEditing] = useState(false);
  return (
    <div
      {...draggableProps({ kind: 'task', id: t.id, label: t.title })}
      onMouseEnter={() => setActiveSelection({ kind: 'tasks', ids: [t.id], label: t.title })}
      className="group/gt flex items-center gap-2 rounded-md py-0.5 text-[0.82rem] hover:bg-accent/40"
    >
      <input type="checkbox" className="size-4 cursor-pointer accent-[var(--primary)]" checked={false} onChange={() => void setTaskStatus(t.id, 'done')} aria-label={`Done: ${t.title}`} />
      {t.color && <span className="size-2 shrink-0 rounded-full" style={{ background: t.color }} />}
      {editing ? (
        <RenameInput
          value={t.title}
          label="Rename task"
          className="flex-1 px-1 text-[0.82rem]"
          onDone={(title) => {
            setEditing(false);
            if (title) void updateTask(t.id, { title });
          }}
        />
      ) : (
        <button className="min-w-0 flex-1 truncate text-left cursor-pointer" onClick={() => openTask(t.id)} onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}>
          {t.title}
        </button>
      )}
      {!editing && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setEditing(true); }}
          className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/gt:opacity-100 cursor-pointer"
          aria-label={`Rename ${t.title}`}
          title="Rename task"
        >
          <Pencil className="size-3" />
        </button>
      )}
      {t.progress > 0 && (
        <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium tabular-nums text-primary">
          {t.progressCurrent != null && t.progressTarget ? `${t.progressCurrent}/${t.progressTarget} · ${t.progress}%` : `${t.progress}%`}
        </span>
      )}
      {t.dueDate && <span className="text-[0.7rem] text-muted-foreground">{shortDate(t.dueDate)}</span>}
    </div>
  );
}
