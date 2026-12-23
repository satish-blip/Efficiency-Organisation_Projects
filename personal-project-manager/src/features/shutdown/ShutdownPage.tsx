import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { ArrowLeft, ArrowRight, CalendarClock, CalendarDays, Check, Inbox, MoonStar, Sunrise } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { PriorityBadge, ProjectDot } from '@/components/common/badges';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/input';
import { db } from '@/db/database';
import { newNote, saveNote, updateTask } from '@/db/repository';
import { useWorkspace } from '@/hooks/useData';
import { useExternalDay } from '@/hooks/useExternalCalendars';
import { navigate } from '@/hooks/useRoute';
import { buildBriefing } from '@/lib/briefing';
import { clock } from '@/lib/dayPlan';
import { fmtMin, getRoutineById, resolveRoutineDay } from '@/lib/routines';
import { activeProjectIds, completedOn, DAILY_REVIEW_TAG, nextDay, readReflection, reviewNoteFor, rollChanges, unfinishedOn, writeReflection, type Reflection, type RollTo } from '@/lib/shutdown';
import { cn, nowISO, parseDate, pluralize, relativeDue, toISODate } from '@/lib/utils';
import { activeRoutineOf, toggleRoutineCheckin, useSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';
import type { Task } from '@/types/models';
import { RoutineCategoryPill } from '@/features/routines/RoutinesPage';

const STEPS = ['Today', 'Unfinished', 'Reflect', 'Tomorrow'] as const;

/**
 * Evening shutdown (G E): the companion to the morning briefing. Four small steps, one at a time:
 * see what got done, move what did not, write two lines, and look at tomorrow.
 */
export function ShutdownPage() {
  // Fixed when the page opens, so finishing after midnight still closes the day that was started.
  const [day] = useState(() => toISODate(new Date()));
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);

  const go = (n: number) => {
    setStep(n);
    // Screen readers and keyboards continue from the new step's heading.
    requestAnimationFrame(() => heading.current?.focus());
  };

  const finish = () => {
    toast('The day is closed', { description: 'Rest well.', tone: 'success' });
    navigate('dashboard');
  };

  return (
    <div className="w-full min-w-0 pb-28 lg:pb-6">
      <PageHeader icon={<MoonStar />} title="Evening shutdown" description={`${format(parseDate(day)!, 'EEEE d MMMM')} · about five minutes to close the day`} />
      <Card className="overflow-hidden">
        <ol className="flex border-b" aria-label="Steps">
          {STEPS.map((label, i) => (
            <li key={label} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => go(i)}
                aria-current={i === step ? 'step' : undefined}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-center gap-1.5 border-b-2 border-transparent px-1 py-2.5 text-xs transition-colors',
                  i === step ? 'border-primary font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full text-[0.65rem] tabular-nums', i < step ? 'bg-primary/15 text-primary' : 'bg-muted')}>
                  {i < step ? <Check className="size-3" /> : i + 1}
                </span>
                <span className={cn('truncate', i !== step && 'sr-only sm:not-sr-only')}>{label}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="min-h-72 p-4 sm:p-6">
          {step === 0 && <DoneStep day={day} headingRef={heading} />}
          {step === 1 && <UnfinishedStep day={day} headingRef={heading} />}
          {step === 2 && <ReflectStep day={day} headingRef={heading} />}
          {step === 3 && <TomorrowStep day={day} headingRef={heading} />}
        </div>
        <div className="flex items-center justify-between gap-2 border-t bg-muted/20 px-4 py-3 sm:px-6">
          <Button variant="ghost" onClick={() => (step ? go(step - 1) : navigate('today'))}>
            <ArrowLeft /> {step ? 'Back' : 'Back to Today'}
          </Button>
          <Button onClick={() => (last ? finish() : go(step + 1))}>{last ? <><MoonStar /> Close the day</> : <>Next <ArrowRight /></>}</Button>
        </div>
      </Card>
    </div>
  );
}

type StepProps = { day: string; headingRef: React.Ref<HTMLHeadingElement> };

function StepHead({ title, text, headingRef, action }: { title: string; text: string; headingRef: StepProps['headingRef']; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold tracking-tight outline-none">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
      </div>
      {action}
    </div>
  );
}

const rowCls = 'flex w-full min-w-0 items-center gap-2.5 px-3 py-2 text-left text-[0.82rem]';
const quiet = 'rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground';

/** Step 1: tasks finished today, and the routine blocks ticked off (tick a forgotten one here). */
function DoneStep({ day, headingRef }: StepProps) {
  const { tasks, projectById } = useWorkspace();
  const done = useMemo(() => completedOn(tasks, day), [tasks, day]);
  const activeRoutine = useSettings(activeRoutineOf);
  const customRoutines = useSettings((s) => s.customRoutines);
  const checkins = useSettings((s) => s.routineCheckins);
  const routine = getRoutineById(activeRoutine?.routineId, customRoutines);
  const blocks = useMemo(
    () => (routine && activeRoutine ? resolveRoutineDay(routine, parseDate(day)!, activeRoutine).blocks.filter((b) => b.enabled && b.category !== 'sleep' && !(routine.noReflectScoring && b.category === 'reflect')) : []),
    [routine, activeRoutine, day],
  );
  const checked = new Set(checkins[day] ?? []);
  const count = blocks.filter((b) => checked.has(b.id)).length;
  return (
    <>
      <StepHead
        headingRef={headingRef}
        title={done.length ? `You finished ${pluralize(done.length, 'task')}` : 'What got done today'}
        text={blocks.length ? `${count} of ${pluralize(blocks.length, 'routine block')} ticked off.` : 'A look back before you put the day down.'}
      />
      <div className={cn('grid gap-4 [&>*]:min-w-0', blocks.length > 0 && 'lg:grid-cols-2')}>
        {done.length ? (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
            {done.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => openTask(t.id)} className={cn(rowCls, 'cursor-pointer hover:bg-accent/50')}>
                  <Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <ProjectName project={t.projectId ? projectById.get(t.projectId) : undefined} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={quiet}>No tasks were completed today. Some days are for thinking, meetings or rest.</p>
        )}
        {blocks.length > 0 && (
          <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
            {blocks.map((b) => (
              <li key={b.id}>
                <label className={cn(rowCls, 'cursor-pointer hover:bg-accent/50')}>
                  <input type="checkbox" checked={checked.has(b.id)} onChange={() => toggleRoutineCheckin(day, b.id)} className="size-3.5 shrink-0 accent-[var(--primary)]" />
                  <span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">{fmtMin(b.startMin)}</span>
                  <RoutineCategoryPill category={b.category} compact />
                  <span className="min-w-0 flex-1 truncate">{b.activity}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function ProjectName({ project }: { project?: { name: string; color: string } }) {
  if (!project) return null;
  return (
    <span className="hidden max-w-[40%] shrink-0 items-center gap-1.5 text-[0.7rem] text-muted-foreground sm:inline-flex">
      <ProjectDot color={project.color} /> <span className="truncate">{project.name}</span>
    </span>
  );
}

/** Step 2: everything still on the schedule goes to tomorrow, or back to the tray. */
function UnfinishedStep({ day, headingRef }: StepProps) {
  const { tasks, projectById } = useWorkspace();
  const open = useMemo(() => unfinishedOn(tasks, day), [tasks, day]);
  const [busy, setBusy] = useState(false);

  const roll = async (list: Task[], to: RollTo) => {
    if (busy) return;
    setBusy(true);
    try {
      for (const t of list) await updateTask(t.id, rollChanges(t, day, to));
    } finally {
      setBusy(false);
    }
    const what = list.length === 1 ? list[0].title : pluralize(list.length, 'task');
    toast(to === 'tomorrow' ? `Moved to tomorrow: ${what}` : `Back in the tray: ${what}`, {
      duration: 8000,
      action: {
        label: 'Undo',
        onClick: () => void (async () => {
          for (const t of list) await updateTask(t.id, { scheduledAt: t.scheduledAt ?? null, dueDate: t.dueDate });
        })(),
      },
    });
  };

  return (
    <>
      <StepHead
        headingRef={headingRef}
        title={open.length ? `${pluralize(open.length, 'planned task')} did not get done` : 'Nothing left on the schedule'}
        text={open.length ? 'Tomorrow keeps the same time. The tray holds a task until you plan it again.' : 'Everything you planned is done or already moved.'}
        action={
          open.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void roll(open, 'tomorrow')}>
                <ArrowRight /> Roll all to tomorrow
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void roll(open, 'tray')}>
                <Inbox /> Unschedule all
              </Button>
            </div>
          )
        }
      />
      {open.length > 0 && (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
          {open.map((t) => (
            <li key={t.id} className="flex items-center gap-1 pr-2">
              <button type="button" onClick={() => openTask(t.id)} className={cn(rowCls, 'flex-1 cursor-pointer hover:bg-accent/50')}>
                <span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">{t.scheduledAt!.slice(11, 16)}</span>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <ProjectName project={t.projectId ? projectById.get(t.projectId) : undefined} />
              </button>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => void roll([t], 'tomorrow')} aria-label={`Move ${t.title} to tomorrow`} title="Tomorrow, same time">
                <ArrowRight />
              </Button>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => void roll([t], 'tray')} aria-label={`Unschedule ${t.title}`} title="Back to the tray">
                <Inbox />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Step 3: two lines, saved as they are typed to one note per day. */
function ReflectStep({ day, headingRef }: StepProps) {
  const { notes, tasks, timeEntries, projectById } = useWorkspace();
  const title = `Daily review · ${format(parseDate(day)!, 'd MMM yyyy')}`;
  const linked = useMemo(() => activeProjectIds(tasks, timeEntries, day).filter((id) => projectById.has(id)), [tasks, timeEntries, day, projectById]);
  const [text, setText] = useState<Reflection>(() => readReflection(reviewNoteFor(notes, title)?.content ?? ''));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  /** What is typed but not saved yet; also written when the step or the page is left. */
  const pending = useRef<Reflection | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const context = useRef({ title, linked });
  context.current = { title, linked };

  const flush = useRef(() => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    const { title: noteTitle, linked: projectIds } = context.current;
    // One write after another, so two quick saves never create two notes.
    queue.current = queue.current.then(async () => {
      const existing = reviewNoteFor(await db.notes.toArray(), noteTitle);
      const content = writeReflection(next);
      const links = [...new Set([...(existing?.projectIds ?? []), ...projectIds])];
      if (!existing) {
        if (next.well.trim() || next.tomorrow.trim()) await saveNote(newNote({ title: noteTitle, content, type: 'personal', tags: [DAILY_REVIEW_TAG], projectIds: links }));
      } else {
        // Written directly: autosave would otherwise push every other change out of the undo list.
        await db.notes.put({ ...existing, content, projectIds: links, updatedAt: nowISO() });
      }
      setStatus('saved');
    });
  });

  useEffect(() => {
    const save = flush.current;
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  const change = (patch: Partial<Reflection>) => {
    const next = { ...text, ...patch };
    setText(next);
    pending.current = next;
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush.current, 600);
  };

  const names = linked.map((id) => projectById.get(id)!.name);
  return (
    <>
      <StepHead headingRef={headingRef} title="Two lines about today" text="Saved to Notes as you type, tagged #daily-review." />
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Field label="What went well">
          <AutoTextarea minRows={2} value={text.well} placeholder="One thing you are glad about" onChange={(e) => change({ well: e.target.value })} />
        </Field>
        <Field label="For tomorrow">
          <AutoTextarea minRows={2} value={text.tomorrow} placeholder="One thing to remember or do differently" onChange={(e) => change({ tomorrow: e.target.value })} />
        </Field>
      </div>
      <p className="mt-3 text-[0.7rem] text-muted-foreground" role="status">
        {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved to Notes. ' : ''}
        {status !== 'saving' && names.length > 0 && `Linked to ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`}
      </p>
    </>
  );
}

/** Step 4: how tomorrow starts. */
function TomorrowStep({ day, headingRef }: StepProps) {
  const { tasks, projects, progress, projectById } = useWorkspace();
  const dailyHours = useSettings((s) => s.dailyHours);
  const routinesOn = useSettings((s) => s.routines);
  const activeRoutine = useSettings(activeRoutineOf);
  const customRoutines = useSettings((s) => s.customRoutines);
  const tomorrow = nextDay(day);
  const date = parseDate(tomorrow)!;
  const routine = getRoutineById(activeRoutine?.routineId, customRoutines);
  const anchor = routine && activeRoutine ? resolveRoutineDay(routine, date, activeRoutine).blocks.find((b) => b.enabled && b.category !== 'sleep') : undefined;
  const meeting = useExternalDay(tomorrow).find((e) => !e.allDay);
  const top = useMemo(() => {
    const b = buildBriefing(tasks, projects, progress, dailyHours, parseDate(tomorrow)!);
    return [...b.plan, ...b.later].slice(0, 3).map((i) => i.task);
  }, [tasks, projects, progress, dailyHours, tomorrow]);

  return (
    <>
      <StepHead headingRef={headingRef} title={`${format(date, 'EEEE')} is ready`} text="A look at how it starts, so you can let go of it tonight." />
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground">Top priorities</h3>
          {top.length ? (
            <ol className="divide-y rounded-lg border">
              {top.map((t, i) => (
                <li key={t.id}>
                  <button type="button" onClick={() => openTask(t.id)} className={cn(rowCls, 'cursor-pointer hover:bg-accent/50')}>
                    <span className="w-4 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{t.title}</span>
                      <span className="block truncate text-[0.7rem] text-muted-foreground">
                        {[
                          t.scheduledAt?.startsWith(tomorrow) ? `Planned ${t.scheduledAt.slice(11, 16)}` : null,
                          t.dueDate ? relativeDue(t.dueDate) : null,
                          t.projectId ? projectById.get(t.projectId)?.name : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <PriorityBadge priority={t.priority} compact />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className={quiet}>Nothing pressing tomorrow.</p>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground">How it starts</h3>
          <ul className="divide-y rounded-lg border">
            {anchor ? (
              <li className={rowCls}>
                <Sunrise className="size-4 shrink-0 text-muted-foreground" />
                <span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">{fmtMin(anchor.startMin)}</span>
                <span className="min-w-0 flex-1 truncate">{anchor.activity}</span>
                <RoutineCategoryPill category={anchor.category} compact />
              </li>
            ) : routinesOn ? (
              <li className={rowCls}>
                <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 text-xs text-muted-foreground">No active routine.</span>
                <Button variant="outline" size="sm" onClick={() => navigate('routines')}>
                  Choose one
                </Button>
              </li>
            ) : (
              !meeting && <li className={cn(rowCls, 'text-xs text-muted-foreground')}>Nothing fixed. Start when you are ready.</li>
            )}
            {meeting && (
              <li className={rowCls}>
                <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                <span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">{clock(meeting.from)}</span>
                <span className="min-w-0 flex-1 truncate">{meeting.title}</span>
                <span className="max-w-[35%] shrink-0 truncate text-[0.7rem] text-muted-foreground">{meeting.calendar.name}</span>
              </li>
            )}
          </ul>
        </div>
      </div>
    </>
  );
}
