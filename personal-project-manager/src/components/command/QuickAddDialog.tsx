import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, Clock, CornerDownLeft, Diamond, ExternalLink, FileText, Folder, Hash, HelpCircle, Link2, ListPlus, Repeat, Undo2, Zap } from 'lucide-react';
import { addDays, nextDay } from 'date-fns';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Kbd, NativeSelect } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { PriorityBadge, ProjectDot } from '@/components/common/badges';
import { SmartTaskInput } from './SmartTaskInput';
import { useWorkspace } from '@/hooks/useData';
import { useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { openTask, uiStore, useUI } from '@/store/ui';
import { chainTasks, deleteTasks, newTask, saveTask } from '@/db/repository';
import { parseQuickAdd, quickTaskFields, splitLines, type QuickParse, type QuickPicks } from '@/lib/quickParse';
import { suggestUrgency } from '@/lib/priority';
import { PRIORITY_META, TASK_STATUS_META } from '@/lib/constants';
import { cn, modKey, pluralize, shortDate, toISODate } from '@/lib/utils';
import { toast } from '@/store/toast';
import { AdvancedOptions, useMinimalisticMode } from '@/lib/minimalMode';
import { PRIORITIES, type Priority, type Task } from '@/types/models';

const ESTIMATES = [
  { value: '', label: 'Estimate' },
  { value: '0.25', label: '15 min' },
  { value: '0.5', label: '30 min' },
  { value: '1', label: '1 hour' },
  { value: '2', label: '2 hours' },
  { value: '3', label: '3 hours' },
  { value: '4', label: 'Half day' },
  { value: '8', label: 'Full day' },
];

/**
 * Fast task entry. Type one task, or paste or type several (one per line), with optional
 * @project #tag !priority ~estimate date tokens. Buttons set the project, date, priority and
 * estimate for everything added. The box stays open after each add so you can keep going.
 */
export function QuickAddDialog() {
  const open = useUI((s) => s.quickAddOpen);
  const defaults = useUI((s) => s.quickAddDefaults);
  const route = useRoute();
  const { projects, projectById } = useWorkspace();
  const [text, setText] = useState('');
  const [picks, setPicks] = useState<QuickPicks>({});
  const [added, setAdded] = useState<Task[]>([]);
  const [keepOpen, setKeepOpen] = usePersistentState('quickadd-keep-open', true);
  const [help, setHelp] = useState(false);
  const [chain, setChain] = usePersistentState('quickadd-chain', false);
  const [minimal] = useMinimalisticMode();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setAdded([]);
    // Smart default: on a project page, new tasks go to that project.
    const routeProject = route.name === 'projects' && route.param && projectById.has(route.param) ? route.param : undefined;
    setPicks({ projectId: defaults?.projectId ?? routeProject, dueDate: defaults?.dueDate, status: defaults?.status, inSprint: defaults?.inSprint });
    // Only when the box opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const lines = useMemo(() => splitLines(text).map((l) => ({ ...l, parsed: parseQuickAdd(l.text, projects) })).filter((l) => l.parsed.title), [text, projects]);
  const single = lines.length === 1 ? lines[0].parsed : null;
  const close = () => uiStore.set({ quickAddOpen: false });
  const set = (patch: QuickPicks) => {
    setPicks((p) => ({ ...p, ...patch }));
    // Back to typing straight away, so Enter adds rather than pressing the button again.
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const fieldsFor = (parsed: QuickParse, done = false): Partial<Task> => {
    const f = quickTaskFields(parsed, picks, defaults ?? {});
    return { ...f, urgency: suggestUrgency(f.dueDate ?? null), ...(done ? { status: 'done' as const } : {}) };
  };

  const create = async (closeAfter: boolean) => {
    if (!lines.length) return;
    const created: Task[] = [];
    const base = Date.now();
    for (const [i, l] of lines.entries()) created.push(await saveTask(newTask({ ...fieldsFor(l.parsed, l.done), order: base + i })));
    if (chain && created.length > 1) await chainTasks(created.map((t) => t.id));
    setText('');
    setAdded((a) => [...created.reverse(), ...a]);
    if (closeAfter || !keepOpen) {
      close();
      const first = created[created.length - 1];
      toast(created.length === 1 ? 'Task added' : `${created.length} tasks added`, {
        description: created.length === 1 ? first.title : created.map((t) => t.title).slice(0, 3).join(', ') + (created.length > 3 ? '…' : ''),
        tone: 'success',
        action: created.length === 1 ? { label: 'Open', onClick: () => openTask(first.id) } : undefined,
      });
    } else {
      inputRef.current?.focus();
    }
  };

  const today = new Date();
  const dates = [
    { label: 'Today', value: toISODate(today) },
    { label: 'Tomorrow', value: toISODate(addDays(today, 1)) },
    { label: 'Next week', value: toISODate(nextDay(today, 1)) },
  ];
  const activeProjects = projects.filter((p) => p.status !== 'completed' && p.status !== 'cancelled');
  const pickedProject = picks.projectId ? projectById.get(picks.projectId) : undefined;

  const chip = (active: boolean) =>
    cn('inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors cursor-pointer', active ? 'border-primary/50 bg-primary/10 font-medium text-primary' : 'hover:bg-accent');

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-2xl top-[12vh]" hideClose aria-describedby={undefined}>
        <DialogTitle className="sr-only">Add tasks</DialogTitle>
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <ListPlus className="size-4 text-primary" /> Add tasks
              {pickedProject && (
                <span className="ml-1 inline-flex min-w-0 items-center gap-1 text-xs font-normal text-muted-foreground">
                  to <ProjectDot color={pickedProject.color} /> <span className="max-w-48 truncate">{pickedProject.name}</span>
                </span>
              )}
            </p>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Keep open after adding
              <Switch checked={keepOpen} onCheckedChange={(c) => { setKeepOpen(c); requestAnimationFrame(() => inputRef.current?.focus()); }} aria-label="Keep open after adding" />
            </label>
          </div>

          <div className={cn('rounded-lg border bg-card px-3 py-2.5 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15')}>
            <SmartTaskInput
              inputRef={inputRef}
              autoFocus
              value={text}
              onChange={setText}
              onSubmit={(c) => void create(c)}
              placeholder={minimal ? 'What needs doing?' : 'What needs doing?  e.g. Call bank tomorrow #finance !high   (paste a list to add many)'}
              className="text-[0.95rem]"
            />
          </div>

          {/* Preview of what will be created. */}
          {single && <ParsedChips parsed={single} projectName={single.projectId ? projectById.get(single.projectId)?.name : undefined} projectColor={single.projectId ? projectById.get(single.projectId)?.color : undefined} />}
          {lines.length > 1 && (
            <div className="rounded-lg border bg-muted/30 p-2">
              <div className="mb-1 flex items-center justify-between gap-2 px-1">
                <p className="text-[0.7rem] font-medium text-muted-foreground">{pluralize(lines.length, 'task')} will be added</p>
                <label className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground" title="Each task depends on the one above it, so moving one moves the rest">
                  <Switch checked={chain} onCheckedChange={(c) => { setChain(c); requestAnimationFrame(() => inputRef.current?.focus()); }} aria-label="Do these in order" />
                  <Link2 className="size-3" /> Do these in order
                </label>
              </div>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto">
                {lines.map((l, i) => {
                  const f = fieldsFor(l.parsed, l.done);
                  const p = f.projectId ? projectById.get(f.projectId) : undefined;
                  return (
                    <li key={i} className="flex items-center gap-2 rounded px-1 py-0.5 text-[0.78rem]">
                      {l.done ? <Check className="size-3.5 shrink-0 text-emerald-600" /> : <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />}
                      <span className={cn('min-w-0 flex-1 truncate', l.done && 'text-muted-foreground line-through')}>{l.parsed.title}</span>
                      {p && <ProjectDot color={p.color} />}
                      {f.dueDate && <span className="shrink-0 text-[0.68rem] text-muted-foreground">{shortDate(f.dueDate)}</span>}
                      {l.parsed.priority && <PriorityBadge priority={l.parsed.priority} compact />}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* One-click settings for everything added; typed tokens on a line win. */}
          <div className="space-y-2 rounded-lg bg-muted/30 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Folder className="size-3.5 text-muted-foreground" />
              <NativeSelect
                className="h-7 w-48 text-xs"
                value={picks.projectId ?? ''}
                onChange={(v) => set({ projectId: v || null })}
                placeholder="No project"
                options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
                aria-label="Project for new tasks"
              />
              <span className="mx-1 h-4 w-px bg-border" />
              <CalendarDays className="size-3.5 text-muted-foreground" />
              {dates.map((d) => (
                <button type="button" key={d.label} className={chip(picks.dueDate === d.value)} onClick={() => set({ dueDate: picks.dueDate === d.value ? null : d.value })}>
                  {d.label}
                </button>
              ))}
              <Input type="date" className="h-7 w-[8.5rem] text-xs" value={picks.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} aria-label="Due date for new tasks" />
            </div>
            <AdvancedOptions label="Priority, estimate and sprint">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Priority</span>
                <button type="button" className={chip(!picks.priority)} onClick={() => set({ priority: undefined })}>
                  Auto
                </button>
                {PRIORITIES.map((p: Priority) => (
                  <button type="button" key={p} className={chip(picks.priority === p)} onClick={() => set({ priority: picks.priority === p ? undefined : p })}>
                    <span className="size-2 rounded-full" style={{ background: PRIORITY_META[p].color }} /> {PRIORITY_META[p].label}
                  </button>
                ))}
                <span className="mx-1 h-4 w-px bg-border" />
                <NativeSelect
                  className="h-7 w-28 text-xs"
                  value={picks.estimatedHours !== undefined ? String(picks.estimatedHours) : ''}
                  onChange={(v) => set({ estimatedHours: v ? Number(v) : undefined })}
                  options={ESTIMATES.filter((e) => e.value).map((e) => ({ value: e.value, label: e.label }))}
                  placeholder="Estimate"
                  aria-label="Estimate for new tasks"
                />
                <button type="button" className={chip(!!picks.inSprint)} onClick={() => set({ inSprint: !picks.inSprint })}>
                  <Zap className="size-3" /> Sprint
                </button>
                {picks.status && picks.status !== 'todo' && <span className="text-xs text-muted-foreground">Status: {TASK_STATUS_META[picks.status].label}</span>}
              </div>
            </AdvancedOptions>
          </div>

          {added.length > 0 && (
            <div className="rounded-lg border p-2">
              <p className="mb-1 px-1 text-[0.7rem] font-medium text-muted-foreground">Added just now ({added.length})</p>
              <ul className="max-h-32 space-y-0.5 overflow-y-auto">
                {added.map((t) => (
                  <li key={t.id} className="group flex items-center gap-2 rounded px-1 py-0.5 text-[0.78rem]">
                    <Check className="size-3.5 shrink-0 text-emerald-600" />
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    {t.projectId && <ProjectDot color={projectById.get(t.projectId)?.color} />}
                    {t.dueDate && <span className="text-[0.68rem] text-muted-foreground">{shortDate(t.dueDate)}</span>}
                    <button type="button" onClick={() => openTask(t.id)} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label={`Open ${t.title}`} title="Open">
                      <ExternalLink className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTasks([t.id]);
                        setAdded((a) => a.filter((x) => x.id !== t.id));
                      }}
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                      aria-label={`Undo ${t.title}`}
                      title="Undo"
                    >
                      <Undo2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {help && <SyntaxHelp />}
        </div>
        <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5 text-[0.7rem] text-muted-foreground">
          <button type="button" onClick={() => setHelp((h) => !h)} className="hidden items-center gap-1 hover:text-foreground sm:inline-flex cursor-pointer">
            <HelpCircle className="size-3.5" /> <b>@</b>project <b>#</b>tag <b>!</b>high <b>~</b>2h friday · Shift+Enter new line
          </button>
          <div className="ml-auto flex items-center gap-2">
            {lines.length <= 1 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const t = newTask(lines[0] ? fieldsFor(lines[0].parsed) : quickTaskFields({ ...parseQuickAdd('', projects) }, picks, defaults ?? {}));
                  close();
                  openTask(null, t);
                }}
              >
                More details
              </Button>
            )}
            <Button size="sm" disabled={!lines.length} onClick={() => void create(false)} title={`Enter to add · ${modKey}+Enter to add and close`}>
              {lines.length > 1 ? `Add ${lines.length} tasks` : 'Add task'} <Kbd className="ml-1 border-white/20 bg-white/15 text-white"><CornerDownLeft className="size-3" /></Kbd>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ParsedChips({ parsed, projectName, projectColor }: { parsed: QuickParse; projectName?: string; projectColor?: string }) {
  const pill = 'inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5';
  const any = projectName || parsed.dueDate || parsed.priority || parsed.estimatedHours !== null || parsed.inSprint || parsed.milestone || parsed.status || parsed.recurrence || parsed.tags.length || parsed.description;
  if (!any) return null;
  return (
    <div className="flex min-h-6 flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted-foreground">Understood:</span>
      {projectName && (
        <span className={pill}>
          <Folder className="size-3" /> <ProjectDot color={projectColor} /> {projectName}
        </span>
      )}
      {parsed.dueDate && (
        <span className={pill}>
          <CalendarDays className="size-3" /> {shortDate(parsed.dueDate)}
        </span>
      )}
      {parsed.priority && <PriorityBadge priority={parsed.priority} />}
      {parsed.estimatedHours !== null && (
        <span className={pill}>
          <Clock className="size-3" /> {parsed.estimatedHours}h
        </span>
      )}
      {parsed.recurrence && (
        <span className={pill}>
          <Repeat className="size-3" /> every {parsed.recurrence.interval > 1 ? `${parsed.recurrence.interval} ` : ''}
          {{ daily: 'day', weekly: 'week', monthly: 'month' }[parsed.recurrence.frequency]}
          {parsed.recurrence.interval > 1 ? 's' : ''}
        </span>
      )}
      {parsed.status && <span className={pill}>{TASK_STATUS_META[parsed.status].label}</span>}
      {parsed.inSprint && (
        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">
          <Zap className="size-3" /> Sprint
        </span>
      )}
      {parsed.milestone && (
        <span className={pill}>
          <Diamond className="size-3" /> Milestone
        </span>
      )}
      {parsed.tags.map((t) => (
        <span key={t} className={pill}>
          <Hash className="size-3" />
          {t}
        </span>
      ))}
      {parsed.description && (
        <span className={cn(pill, 'max-w-64')}>
          <FileText className="size-3 shrink-0" /> <span className="truncate">{parsed.description}</span>
        </span>
      )}
    </div>
  );
}

function SyntaxHelp() {
  const rows: [string, string][] = [
    ['@proj', 'Project (type @ to pick from a list)'],
    ['#tag', 'Tag (type # to pick)'],
    ['!high  !1…!4  !!!', 'Priority (critical, high, medium, low)'],
    ['~30m  ~2h  ~1h30m', 'Estimate'],
    ['today  tomorrow  fri  next week', 'Due date'],
    ['in 3 days  15 jan  15/1  eom', 'More due dates'],
    ['every monday  every 2 weeks', 'Repeat'],
    ['*sprint  *milestone  *doing', 'Sprint, milestone, status'],
    ['// some text', 'Description'],
    ['Paste a list', 'One task per line; - [x] lines are added as done'],
  ];
  return (
    <div className="grid gap-x-4 gap-y-1 rounded-lg border p-2.5 text-[0.72rem] sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <code className="shrink-0 rounded bg-muted px-1 font-mono text-[0.68rem]">{k}</code>
          <span className="text-muted-foreground">{v}</span>
        </div>
      ))}
    </div>
  );
}
