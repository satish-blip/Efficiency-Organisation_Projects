import { createContext, useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, BookOpen, Calendar, Check, CheckSquare, ChevronDown, Copy, Crosshair, FileText, FolderKanban, GanttChartSquare, GripVertical, Home, Keyboard, KeyRound, LifeBuoy, LineChart, MessageSquare, MousePointerClick, Newspaper, NotebookPen, PartyPopper, Settings, Sun, Target, Waypoints, Workflow, MoonStar, Repeat } from 'lucide-react';
import { navigate, type RouteName } from '@/hooks/useRoute';
import { openGoal, openProject, openQuickAdd } from '@/store/ui';
import { cn } from '@/lib/utils';
import { updateSettings, useSettings } from '@/store/settings';
import { usePersistentState } from '@/hooks/usePersistentState';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/tabs';
import { FeedbackForm } from './FeedbackForm';

/**
 * Help!: a plain-language guide to Sundial, drawn with the app's own colours so it fits every
 * design theme and dark mode. The pictures are made from HTML and SVG (no images to load), and
 * each "Try it" button opens the real thing.
 *
 * Colour language used all through this page:
 *   Goal = amber · Project = the theme's primary colour · Task = emerald · Note = sky.
 */

type Flavour = 'personal' | 'work';

/** The worked example used all through the page, in a personal and a professional version. */
interface Examples {
  goal: string;
  projA: string;
  projATasks: [string, string][];
  note: string;
  projB: string;
  projBTasks: [string, string][];
  loose: [string, string];
  stepTask: string;
  stepTag: string;
  tokens: [string, string, string, string, string, string, string];
  repeatQ: string;
}

const EXAMPLES: Record<Flavour, Examples> = {
  personal: {
    goal: 'Get fit by June',
    projA: 'Run a 10k',
    projATasks: [['Buy running shoes', 'Mon'], ['Run 3 km, three times', 'Wed'], ['Sign up for the race', 'Fri']],
    note: 'training plan from the coach',
    projB: 'Eat better',
    projBTasks: [['Plan meals for the week', 'Sun'], ['Cook at home 4 nights', 'this week']],
    loose: ['Call the bank', 'tomorrow'],
    stepTask: 'Buy shoes',
    stepTag: '@run',
    tokens: ['Pay the rent', '@home', '#bills', '!high', 'friday', '~15m', 'every month'],
    repeatQ: 'Can a task repeat, like paying a bill every month?',
  },
  work: {
    goal: 'Close Q4 reserving on time',
    projA: 'Q4 IBNR review',
    projATasks: [['Pull the claims data', 'Mon'], ['Run the chain-ladder model', 'Wed'], ['Write the findings memo', 'Fri']],
    note: 'assumptions agreed with Finance',
    projB: 'Automate MI reporting',
    projBTasks: [['Map the data sources', 'Tue'], ['Build the Python pipeline', 'next week']],
    loose: ['Reply to the auditor', 'tomorrow'],
    stepTask: 'Pull data',
    stepTag: '@q4',
    tokens: ['Send the reserving pack', '@q4-ibnr', '#finance', '!high', 'friday', '~2h', 'every month'],
    repeatQ: 'Can a task repeat, like the month-end report?',
  },
};

const ExamplesContext = createContext<Examples>(EXAMPLES.personal);
const useEx = () => useContext(ExamplesContext);

const SECTIONS = [
  { id: 'big-picture', label: 'The big picture' },
  { id: 'planner-canvas', label: 'Planner Canvas' },
  { id: 'flowcharts', label: 'Flowcharts' },
  { id: 'notes-studio', label: 'Notes & Mind Map' },
  { id: 'passwords', label: 'Passwords' },
  { id: 'immersion', label: 'Full screen & Shortcuts' },
  { id: 'progress', label: 'How progress adds up' },
  { id: 'start', label: 'Start in 5 steps' },
  { id: 'task-life', label: 'Life of a task' },
  { id: 'quick-add', label: 'Quick add' },
  { id: 'day', label: 'A good day' },
  { id: 'drag', label: 'Drag and drop' },
  { id: 'pages', label: 'Where things are' },
  { id: 'team', label: 'Team mode' },
  { id: 'wellness', label: 'Wellness' },
  { id: 'finances', label: 'Finances' },
  { id: 'faq', label: 'Questions' },
  { id: 'feedback', label: 'Share feedback' },
] as const;

const scrollTo = (id: string) => document.getElementById(`help-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export default function HelpPage() {
  const [flavour, setFlavour] = usePersistentState<Flavour>('help-examples', 'personal');
  const ex = EXAMPLES[flavour] ?? EXAMPLES.personal;
  return (
    <ExamplesContext.Provider value={ex}>
    <div className="w-full pb-16">
      <Hero flavour={flavour} onFlavour={setFlavour} />
      <nav aria-label="Help topics" className="sticky top-0 z-10 -mx-1 mb-8 flex flex-wrap gap-1.5 bg-background/90 px-1 py-2 backdrop-blur no-print">
        {SECTIONS.map((s, i) => (
          <button
            key={s.id}
            onClick={() => scrollTo(s.id)}
            className="shrink-0 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground cursor-pointer"
          >
            <span className="mr-1 text-primary/70 tabular-nums">{i + 1}</span>
            {s.label}
          </button>
        ))}
      </nav>

      <div className="space-y-14">
        <BigPicture />
        <PlannerCanvasGuide />
        <FlowchartsGuide />
        <NotesStudioGuide />
        <PasswordsGuide />
        <ImmersionAndShortcutsGuide />
        <ProgressFlow />
        <FiveSteps />
        <TaskLife />
        <QuickAddGuide />
        <GoodDay />
        <DragGuide />
        <PageMap />
        <TeamModeGuide />
        <WellnessGuide />
        <FinancesGuide />
        <Faq />
        <Section id="feedback" title="Share feedback" intro="Tell us what would make Sundial better, or what went wrong. Write it here, then send it on GitHub. You need a free GitHub account.">
          <FeedbackForm />
        </Section>
      </div>
    </div>
    </ExamplesContext.Provider>
  );
}

/* ───────────────────────── building blocks ───────────────────────── */

function Section({ id, title, intro, children }: { id: (typeof SECTIONS)[number]['id']; title: string; intro: string; children: ReactNode }) {
  return (
    <section id={`help-${id}`} className="scroll-mt-16">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[0.8rem] font-semibold text-primary-foreground tabular-nums">{SECTIONS.findIndex((s) => s.id === id) + 1}</span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{intro}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl border bg-card p-4 shadow-[var(--shadow-soft)] sm:p-6', className)}>{children}</div>;
}

function TryIt({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-primary/20 cursor-pointer"
    >
      {children}
      <ArrowRight className="size-3" />
    </button>
  );
}

const KIND = {
  goal: { label: 'Goal', icon: Target, ring: 'border-amber-500/40', bg: 'bg-amber-500/10', text: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
  project: { label: 'Project', icon: FolderKanban, ring: 'border-primary/40', bg: 'bg-primary/10', text: 'text-primary', dot: 'bg-primary' },
  task: { label: 'Task', icon: CheckSquare, ring: 'border-emerald-500/40', bg: 'bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
  note: { label: 'Note', icon: NotebookPen, ring: 'border-sky-500/40', bg: 'bg-sky-500/10', text: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
} as const;
type Kind = keyof typeof KIND;

function KindTag({ kind, className }: { kind: Kind; className?: string }) {
  const k = KIND[kind];
  const Icon = k.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide', k.bg, k.text, className)}>
      <Icon className="size-3" />
      {k.label}
    </span>
  );
}

function Bar({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'emerald' | 'amber' }) {
  const fill = tone === 'emerald' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-primary';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn('h-full rounded-full', fill)} style={{ width: `${value}%` }} />
    </div>
  );
}

function Ring({ value, size = 72, className }: { value: number; size?: number; className?: string }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={className} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6" className="stroke-muted" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${(value / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="stroke-amber-500"
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-foreground text-[15px] font-semibold">
        {value}%
      </text>
    </svg>
  );
}

function MiniTask({ title, done, chip }: { title: string; done?: boolean; chip?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-[0.8rem]">
      <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-[5px] border', done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-muted-foreground/40')}>
        {done && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className={cn('min-w-0 flex-1 truncate', done && 'text-muted-foreground line-through')}>{title}</span>
      {chip && <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[0.66rem] text-muted-foreground">{chip}</span>}
    </div>
  );
}

/* ───────────────────────── hero ───────────────────────── */

function Hero({ flavour, onFlavour }: { flavour: Flavour; onFlavour: (f: Flavour) => void }) {
  return (
    <div className="relative mb-6 overflow-hidden rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-primary/10 blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-20 right-24 size-48 rounded-full bg-amber-500/10 blur-2xl" />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-xl">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            <LifeBuoy className="size-3.5" /> Help!
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">How Sundial works, in plain words</h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-[0.95rem]">
            Sundial keeps your plans in three layers. <b className="text-amber-600 dark:text-amber-400">Goals</b> say why. <b className="text-primary">Projects</b> say what.{' '}
            <b className="text-emerald-600 dark:text-emerald-400">Tasks</b> are the next small step. Everything else in the app is a different way to look at those three.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 no-print">
            <span className="text-xs text-muted-foreground">Show examples from</span>
            <Segmented<Flavour>
              value={flavour}
              onChange={onFlavour}
              options={[
                { value: 'personal', label: 'Personal' },
                { value: 'work', label: 'Professional' },
              ]}
            />
            <Button variant="outline" size="sm" onClick={() => scrollTo('feedback')}>
              <MessageSquare /> Share feedback
            </Button>
          </div>
        </div>
        <OrbitMark />
      </div>
    </div>
  );
}

/** Three rings: goal outside, project in the middle, task at the centre. */
function OrbitMark() {
  return (
    <svg viewBox="0 0 160 160" className="mx-auto h-36 w-36 shrink-0 sm:mx-0" aria-hidden>
      <circle cx="80" cy="80" r="72" fill="none" strokeWidth="2" strokeDasharray="4 6" className="stroke-amber-500/60" />
      <circle cx="80" cy="80" r="48" fill="none" strokeWidth="2" strokeDasharray="4 6" className="stroke-primary/60" />
      <circle cx="80" cy="80" r="22" className="fill-emerald-500/15 stroke-emerald-500" strokeWidth="2" />
      <circle cx="152" cy="80" r="7" className="fill-amber-500" />
      <circle cx="46" cy="46" r="6" className="fill-primary" />
      <path d="M71 80l6 6 12-12" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="stroke-emerald-500" />
    </svg>
  );
}

/* ───────────────────────── 1. big picture ───────────────────────── */

function BigPicture() {
  const ex = useEx();
  return (
    <Section id="big-picture" title="The big picture" intro="A goal holds projects. A project holds tasks. Notes can stick to any project or task. Here is one example.">
      <div className="grid gap-4 lg:grid-cols-[1fr_15rem]">
        <Panel>
          {/* Goal */}
          <div className={cn('rounded-2xl border-2 border-dashed p-3 sm:p-4', KIND.goal.ring, 'bg-amber-500/[0.04]')}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <KindTag kind="goal" />
              <span className="font-semibold">{ex.goal}</span>
              <span className="text-xs text-muted-foreground">the reason behind the work</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {/* Project A */}
              <div className={cn('rounded-xl border-2 bg-card p-3', KIND.project.ring)}>
                <div className="mb-2 flex items-center gap-2">
                  <KindTag kind="project" />
                  <span className="text-sm font-semibold">{ex.projA}</span>
                </div>
                <div className="space-y-1.5">
                  {ex.projATasks.map(([t, c], i) => (
                    <MiniTask key={t} title={t} chip={c} done={i < 2} />
                  ))}
                </div>
                <div className={cn('mt-2.5 flex items-start gap-2 rounded-lg border p-2 text-[0.75rem]', KIND.note.ring, KIND.note.bg)}>
                  <FileText className={cn('mt-px size-3.5 shrink-0', KIND.note.text)} />
                  <span>
                    <b className={KIND.note.text}>Note:</b> {ex.note}
                  </span>
                </div>
              </div>
              {/* Project B */}
              <div className={cn('rounded-xl border-2 bg-card p-3', KIND.project.ring)}>
                <div className="mb-2 flex items-center gap-2">
                  <KindTag kind="project" />
                  <span className="text-sm font-semibold">{ex.projB}</span>
                </div>
                <div className="space-y-1.5">
                  {ex.projBTasks.map(([t, c], i) => (
                    <MiniTask key={t} title={t} chip={c} done={i < 1} />
                  ))}
                </div>
              </div>
            </div>
          </div>
          {/* Loose task */}
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-3">
            <KindTag kind="task" />
            <div className="min-w-[12rem] flex-1">
              <MiniTask title={ex.loose[0]} chip={ex.loose[1]} />
            </div>
            <span className="text-xs text-muted-foreground">A task does not need a project. It still shows in Tasks and Today.</span>
          </div>
        </Panel>

        {/* Zoom ladder */}
        <Panel className="flex flex-col">
          <h3 className="mb-3 text-sm font-semibold">Zoom in from months to minutes</h3>
          <ol className="flex flex-1 flex-col gap-1">
            {[
              { kind: 'goal' as Kind, span: 'months', q: 'Why am I doing this?' },
              { kind: 'project' as Kind, span: 'weeks', q: 'What will I finish?' },
              { kind: 'task' as Kind, span: 'hours or days', q: 'What is the next step?' },
            ].map((row, i) => (
              <li key={row.kind}>
                <div className={cn('rounded-xl border p-2.5', KIND[row.kind].ring, KIND[row.kind].bg)} style={{ marginLeft: i * 10 }}>
                  <div className="flex items-center justify-between">
                    <KindTag kind={row.kind} className="bg-transparent px-0" />
                    <span className="text-[0.7rem] text-muted-foreground">{row.span}</span>
                  </div>
                  <p className="mt-0.5 text-[0.8rem]">{row.q}</p>
                </div>
                {i < 2 && <ArrowDown className="mx-auto my-0.5 size-3.5 text-muted-foreground/60" />}
              </li>
            ))}
            <li>
              <ArrowDown className="mx-auto my-0.5 size-3.5 text-muted-foreground/60" />
              <div className="ml-[30px] rounded-xl border border-orange-500/40 bg-orange-500/10 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[0.68rem] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400">
                    <Sun className="size-3" /> Today
                  </span>
                  <span className="text-[0.7rem] text-muted-foreground">now</span>
                </div>
                <p className="mt-0.5 text-[0.8rem]">The few tasks you pick for today.</p>
              </div>
            </li>
          </ol>
        </Panel>
      </div>
    </Section>
  );
}

/* ───────────────────────── 2. progress ───────────────────────── */

function ProgressFlow() {
  const ex = useEx();
  return (
    <Section id="progress" title="How progress adds up" intro="You only ever tick off tasks. Sundial works out the rest for you, all the way up to the goal.">
      <Panel>
        <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
          <div className="space-y-1.5">
            <p className="mb-1 text-xs font-medium text-muted-foreground">You tick tasks</p>
            {ex.projATasks.map(([t], i) => (
              <MiniTask key={t} title={t} done={i < 2} />
            ))}
            <p className="pt-1 text-xs text-muted-foreground">2 of 3 done</p>
          </div>
          <Flow />
          <div className={cn('rounded-xl border-2 p-3', KIND.project.ring)}>
            <KindTag kind="project" />
            <p className="mt-1.5 text-sm font-semibold">{ex.projA}</p>
            <div className="mt-2 flex items-center gap-2">
              <Bar value={67} />
              <span className="text-xs font-semibold tabular-nums">67%</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{ex.projB} is at 50%.</p>
          </div>
          <Flow />
          <div className={cn('flex items-center gap-3 rounded-xl border-2 p-3', KIND.goal.ring)}>
            <Ring value={58} />
            <div>
              <KindTag kind="goal" />
              <p className="mt-1.5 text-sm font-semibold">{ex.goal}</p>
              <p className="text-xs text-muted-foreground">the average of its projects</p>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-2 text-[0.8rem] sm:grid-cols-3">
          <Fact icon={<Check className="size-3.5" />}>Mark a task done and its progress jumps to 100%.</Fact>
          <Fact icon={<FolderKanban className="size-3.5" />}>Mark a project completed and it shows 100%, even with tasks left.</Fact>
          <Fact icon={<Target className="size-3.5" />}>Link projects to a goal in the goal's editor. Cancelled projects do not count.</Fact>
        </div>
      </Panel>
    </Section>
  );
}

function Flow() {
  return (
    <div className="flex justify-center text-muted-foreground/50" aria-hidden>
      <ArrowRight className="hidden size-6 md:block" />
      <ArrowDown className="size-6 md:hidden" />
    </div>
  );
}

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-2.5">
      <span className="mt-px text-primary">{icon}</span>
      <span>{children}</span>
    </div>
  );
}

/* ───────────────────────── 3. five steps ───────────────────────── */

function FiveSteps() {
  const ex = useEx();
  const steps: { title: string; text: string; art: ReactNode; action?: ReactNode }[] = [
    {
      title: 'Write down a goal',
      text: 'Go to Goals and press New goal. Give it a name and, if you like, a date.',
      art: (
        <div className={cn('flex items-center gap-2 rounded-lg border p-2', KIND.goal.ring, KIND.goal.bg)}>
          <Target className={cn('size-4', KIND.goal.text)} />
          <span className="text-[0.78rem] font-medium">{ex.goal}</span>
        </div>
      ),
      action: <TryIt onClick={() => openGoal(null)}>New goal</TryIt>,
    },
    {
      title: 'Make a project for it',
      text: 'Go to Projects and press New project. Pick the goal it belongs to. You can start from a template.',
      art: (
        <div className={cn('rounded-lg border p-2', KIND.project.ring)}>
          <div className="flex items-center gap-2 text-[0.78rem] font-medium">
            <FolderKanban className="size-4 text-primary" /> {ex.projA}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[0.68rem] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-amber-500" /> {ex.goal}
          </div>
        </div>
      ),
      action: <TryIt onClick={() => openProject(null)}>New project</TryIt>,
    },
    {
      title: 'Add tasks',
      text: 'Type into the Add a task bar on Home, or press N anywhere. One line per task is enough.',
      art: (
        <div className="flex items-center gap-1.5 rounded-lg border bg-background px-2 py-1.5 text-[0.75rem]">
          <span className="text-muted-foreground">+</span>
          <span className="truncate">{ex.stepTask}</span>
          <span className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1 text-primary">{ex.stepTag}</span>
          <span className="rounded bg-orange-500/10 px-1 text-orange-600 dark:text-orange-400">mon</span>
        </div>
      ),
      action: <TryIt onClick={() => openQuickAdd()}>Add a task</TryIt>,
    },
    {
      title: 'Plan today',
      text: 'Open Today and pick a few tasks for the day. Drag them in, or press Plan today on a task.',
      art: (
        <div className="rounded-lg border border-orange-500/40 bg-orange-500/5 p-2">
          <div className="mb-1 flex items-center gap-1 text-[0.68rem] font-semibold uppercase text-orange-600 dark:text-orange-400">
            <Sun className="size-3" /> Today
          </div>
          <div className="h-1.5 w-3/4 rounded-full bg-muted-foreground/20" />
          <div className="mt-1 h-1.5 w-1/2 rounded-full bg-muted-foreground/20" />
        </div>
      ),
      action: <TryIt onClick={() => navigate('today')}>Open Today</TryIt>,
    },
    {
      title: 'Tick it off and look back',
      text: 'Tick a task when it is done (enjoy the confetti). Once a week, open Review to see what you finished.',
      art: (
        <div className="flex items-center gap-2 rounded-lg border p-2">
          <span className="flex size-4 items-center justify-center rounded-[5px] bg-emerald-500 text-white">
            <Check className="size-3" strokeWidth={3} />
          </span>
          <span className="text-[0.78rem] text-muted-foreground line-through">{ex.stepTask}</span>
          <PartyPopper className="ml-auto size-4 text-amber-500" />
        </div>
      ),
      action: <TryIt onClick={() => navigate('review')}>Open Review</TryIt>,
    },
  ];
  return (
    <Section id="start" title="Start in 5 steps" intro="New to Sundial? Do these once, in order. After that, steps 3 to 5 are your everyday loop.">
      <ol className="relative grid gap-3 md:grid-cols-5">
        <div aria-hidden className="absolute left-[1.2rem] top-4 bottom-4 w-px bg-border md:left-6 md:right-6 md:top-[1.2rem] md:bottom-auto md:h-px md:w-auto" />
        {steps.map((s, i) => (
          <li key={s.title} className="relative flex gap-3 md:flex-col">
            <span className="z-[1] flex size-10 shrink-0 items-center justify-center rounded-full border-4 border-background bg-primary text-sm font-semibold text-primary-foreground tabular-nums">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border bg-card p-3 shadow-[var(--shadow-soft)]">
              {s.art}
              <h3 className="text-sm font-semibold">{s.title}</h3>
              <p className="flex-1 text-[0.78rem] text-muted-foreground">{s.text}</p>
              {s.action && <div>{s.action}</div>}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ───────────────────────── 4. life of a task ───────────────────────── */

function TaskLife() {
  const stages = [
    { label: 'To do', pct: 0, tone: 'bg-zinc-400', text: 'Not started yet.' },
    { label: 'In progress', pct: 50, tone: 'bg-sky-500', text: 'You have started. Set the % yourself if you like.' },
    { label: 'Review', pct: 90, tone: 'bg-violet-500', text: 'Nearly there, waiting on a check.' },
    { label: 'Done', pct: 100, tone: 'bg-emerald-500', text: 'Finished. Confetti!' },
  ];
  return (
    <Section id="task-life" title="Life of a task" intro="Every task moves through four stages. The status and the % always agree, so changing one updates the other.">
      <Panel>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((s, i) => (
            <div key={s.label} className="relative rounded-xl border p-3">
              <div className="flex items-center gap-2">
                <span className={cn('size-2.5 rounded-full', s.tone)} />
                <span className="text-sm font-semibold">{s.label}</span>
                <span className="ml-auto text-xs font-semibold tabular-nums text-muted-foreground">{s.pct}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn('h-full rounded-full', s.tone)} style={{ width: `${Math.max(s.pct, 3)}%` }} />
              </div>
              <p className="mt-2 text-[0.78rem] text-muted-foreground">{s.text}</p>
              {i < stages.length - 1 && <ArrowRight className="absolute -right-3 top-1/2 hidden size-4 -translate-y-1/2 rounded-full bg-card text-muted-foreground lg:block" />}
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-2 text-[0.8rem] sm:grid-cols-2">
          <Fact icon={<MousePointerClick className="size-3.5" />}>Click a task to open it. The main fields are at the top. Press More details for dates, time, notes and files.</Fact>
          <Fact icon={<ArrowRight className="size-3.5" />}>Set the % to 100 and the task becomes Done. Move it back from Done and the % drops below 100.</Fact>
        </div>
      </Panel>
    </Section>
  );
}

/* ───────────────────────── 5. quick add ───────────────────────── */

const TOKENS: { cls: string; label: string; meaning: string }[] = [
  { cls: 'bg-muted text-foreground', label: 'Words', meaning: 'the task name' },
  { cls: 'bg-primary/15 text-primary', label: '@project', meaning: 'puts it in a project (start of the name is enough)' },
  { cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', label: '#tag', meaning: 'adds a tag' },
  { cls: 'bg-red-500/15 text-red-700 dark:text-red-300', label: '!priority', meaning: '!critical, !high, !medium or !low' },
  { cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300', label: 'a date', meaning: 'today, tomorrow, fri, next week, 15 jan…' },
  { cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', label: '~time', meaning: 'how long it should take' },
  { cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300', label: 'repeat', meaning: 'every day, every week, every monday…' },
];

function QuickAddGuide() {
  const ex = useEx();
  return (
    <Section id="quick-add" title="Quick add: one line does it all" intro="Type a task the way you would say it. Little extras at the end fill in the details for you. All of them are optional.">
      <Panel>
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-primary/30 bg-background p-3 font-mono text-[0.82rem]">
          <span className="text-muted-foreground">+</span>
          {TOKENS.map((t, i) => (
            <span key={t.label} className={cn('rounded-md px-1.5 py-0.5', t.cls)}>
              {ex.tokens[i]}
            </span>
          ))}
        </div>
        <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {TOKENS.map((t) => (
            <div key={t.label} className="flex items-baseline gap-2 text-[0.8rem]">
              <span className={cn('w-24 shrink-0 rounded-md px-1.5 py-0.5 text-center font-mono text-[0.72rem]', t.cls)}>{t.label}</span>
              <span className="text-muted-foreground">{t.meaning}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.8rem] text-muted-foreground">
          <Kbd>Enter</Kbd> adds it and closes. <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> adds it and stays open for the next one. Paste a list to add many at once.
          <span className="ml-auto">
            <TryIt onClick={() => openQuickAdd()}>Try quick add</TryIt>
          </span>
        </div>
      </Panel>
    </Section>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-b-2 bg-muted px-1.5 py-px font-mono text-[0.7rem] text-foreground">{children}</kbd>;
}

/* ───────────────────────── 6. a good day ───────────────────────── */

function GoodDay() {
  const moments: { time: string; icon: ReactNode; title: string; text: string; go: RouteName; tone: string }[] = [
    { time: 'Morning', icon: <Newspaper className="size-4" />, title: 'Read the briefing', text: 'What is due, what is late and a suggested plan.', go: 'briefing', tone: 'text-amber-500 bg-amber-500/10' },
    { time: 'Morning', icon: <Sun className="size-4" />, title: 'Plan today', text: 'Pick 3 to 5 tasks. Fewer is better.', go: 'today', tone: 'text-orange-500 bg-orange-500/10' },
    { time: 'Daytime', icon: <Crosshair className="size-4" />, title: 'Focus mode', text: 'One task, one timer, nothing else on screen.', go: 'focus', tone: 'text-primary bg-primary/10' },
    { time: 'Evening', icon: <MoonStar className="size-4" />, title: 'Evening shutdown', text: 'See what got done, move the rest to tomorrow, write two lines.', go: 'shutdown', tone: 'text-emerald-500 bg-emerald-500/10' },
    { time: 'Weekly', icon: <LineChart className="size-4" />, title: 'Review', text: 'See what you finished and what slipped.', go: 'review', tone: 'text-violet-500 bg-violet-500/10' },
  ];
  return (
    <Section id="day" title="A good day in Sundial" intro="A simple rhythm that works well. Use as much or as little of it as you like.">
      <Panel>
        <ol className="relative grid gap-4 md:grid-cols-5">
          <div aria-hidden className="absolute left-5 top-5 bottom-5 w-0.5 rounded bg-gradient-to-b from-amber-500/40 via-primary/40 to-violet-500/40 md:left-8 md:right-8 md:top-5 md:bottom-auto md:h-0.5 md:w-auto md:bg-gradient-to-r" />
          {moments.map((m) => (
            <li key={m.title} className="relative flex gap-3 md:flex-col md:items-center md:text-center">
              <button
                onClick={() => navigate(m.go)}
                className={cn('z-[1] flex size-10 shrink-0 items-center justify-center rounded-full ring-4 ring-card transition hover:scale-105 cursor-pointer', m.tone)}
                aria-label={`Open ${m.title}`}
              >
                {m.icon}
              </button>
              <div>
                <p className="text-[0.66rem] font-semibold uppercase tracking-wider text-muted-foreground">{m.time}</p>
                <p className="text-sm font-semibold">{m.title}</p>
                <p className="text-[0.78rem] text-muted-foreground">{m.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>
    </Section>
  );
}

/* ───────────────────────── 7. drag and drop ───────────────────────── */

function DragGuide() {
  const ex = useEx();
  const slots = [
    { icon: <Check className="size-3.5" />, label: 'Done', tone: 'text-emerald-600 dark:text-emerald-400' },
    { icon: <Sun className="size-3.5" />, label: 'Plan today', tone: 'text-orange-600 dark:text-orange-400' },
    { icon: <Crosshair className="size-3.5" />, label: 'Focus now', tone: 'text-primary' },
    { icon: <Copy className="size-3.5" />, label: 'Copy', tone: 'text-sky-600 dark:text-sky-400' },
  ];
  return (
    <Section id="drag" title="Drag and drop" intro="Grab any task or project card and a small menu appears right beside it. Drop the card on what you want to happen.">
      <Panel>
        <div className="grid items-center gap-6 md:grid-cols-[1fr_1fr]">
          <div className="relative mx-auto w-full max-w-sm py-2">
            <div className="rotate-[-2deg] rounded-xl border-2 border-primary/50 bg-card p-3 shadow-lg">
              <div className="flex items-center gap-2 text-sm font-medium">
                <GripVertical className="size-4 text-muted-foreground" /> {ex.projATasks[2][0]}
              </div>
              <div className="mt-1 pl-6 text-xs text-muted-foreground">{ex.projA} · {ex.projATasks[2][1]}</div>
            </div>
            <svg aria-hidden viewBox="0 0 40 40" className="absolute left-[55%] top-[3.2rem] size-6 fill-foreground drop-shadow">
              <path d="M8 4l24 14-10 3 6 12-4 2-6-12-8 7z" />
            </svg>
            <div className="mt-5 flex flex-wrap justify-center gap-1.5 rounded-2xl border bg-popover p-1.5 shadow-xl">
              {slots.map((s, i) => (
                <span key={s.label} className={cn('inline-flex items-center gap-1 rounded-xl border border-dashed px-2 py-1.5 text-[0.72rem] font-medium', s.tone, i === 0 && 'border-solid border-emerald-500 bg-emerald-500/10')}>
                  {s.icon}
                  {s.label}
                </span>
              ))}
            </div>
          </div>
          <ul className="space-y-2.5 text-[0.82rem]">
            <li className="flex gap-2">
              <Dot className="bg-emerald-500" />
              <span>
                <b>Drop on Done</b> and the task is finished: status Done, progress 100%.
              </span>
            </li>
            <li className="flex gap-2">
              <Dot className="bg-orange-500" />
              <span>
                <b>Drop on Plan today</b> to add it to Today.
              </span>
            </li>
            <li className="flex gap-2">
              <Dot className="bg-primary" />
              <span>
                <b>Drop on a column, a day or a project</b> to move it there. Boards, Calendar and Timeline all work this way.
              </span>
            </li>
            <li className="flex gap-2">
              <Dot className="bg-sky-500" />
              <span>
                <b>Drop on Copy</b> to make a copy. A project copies with all its tasks.
              </span>
            </li>
            <li className="flex gap-2">
              <Dot className="bg-zinc-400" />
              <span>Made a mistake? Press <b>Undo</b> on the message at the bottom of the screen, or Ctrl+Z (⌘Z on a Mac).</span>
            </li>
          </ul>
        </div>
      </Panel>
    </Section>
  );
}

function Dot({ className }: { className: string }) {
  return <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', className)} />;
}

/* ───────────────────────── 8. page map ───────────────────────── */

const PAGES: { name: RouteName; label: string; icon: ReactNode; q: string; key: string }[] = [
  { name: 'dashboard', label: 'Home', icon: <Home />, q: 'Where do things stand?', key: 'G D' },
  { name: 'today', label: 'Today', icon: <Sun />, q: 'What do I do now?', key: 'G Y' },
  { name: 'tasks', label: 'Tasks', icon: <CheckSquare />, q: 'Show me all my tasks, or everything I have completed.', key: 'G T' },
  { name: 'projects', label: 'Projects', icon: <FolderKanban />, q: 'How is each project going?', key: 'G P' },
  { name: 'goals', label: 'Goals', icon: <Target />, q: 'Am I moving towards what matters?', key: 'G O' },
  { name: 'notes', label: 'Notes', icon: <NotebookPen />, q: 'Where did I write that down?', key: 'G N' },
  { name: 'passwords', label: 'Passwords', icon: <KeyRound />, q: 'What is my login for that?', key: 'G V' },
  { name: 'calendar', label: 'Calendar', icon: <Calendar />, q: 'What is due, and which meetings do I have?', key: 'G C' },
  { name: 'routines', label: 'Routines', icon: <Repeat />, q: 'What shape should my day have?', key: 'G U' },
  { name: 'shutdown', label: 'Shutdown', icon: <MoonStar />, q: 'How do I close the day calmly?', key: 'G E' },
  { name: 'planner', label: 'Planner', icon: <Workflow />, q: 'How does it all fit together?', key: 'G B' },
  { name: 'flowcharts', label: 'Flowcharts', icon: <Waypoints />, q: 'How does this process work, and who does each step?', key: 'G X' },
  { name: 'timeline', label: 'Timeline', icon: <GanttChartSquare />, q: 'How do my projects line up over weeks?', key: 'G L' },
  { name: 'review', label: 'Review', icon: <LineChart />, q: 'What did I get done, and what slipped?', key: 'G R' },
  { name: 'settings', label: 'Settings', icon: <Settings />, q: 'Theme, backups, reminders and more.', key: 'G S' },
];

function PageMap() {
  const routinesOn = useSettings((s) => s.routines);
  const passwordsOn = useSettings((s) => s.passwords);
  return (
    <Section id="pages" title="Where things are" intro="Each page answers one question. Click a card to go there. The keys show the shortcut: press G, then the letter.">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {PAGES.filter((p) => (p.name !== 'routines' || routinesOn) && (p.name !== 'passwords' || passwordsOn)).map((p) => (
          <button
            key={p.name}
            onClick={() => navigate(p.name)}
            className="group flex flex-col gap-2 rounded-xl border bg-card p-3 text-left shadow-[var(--shadow-soft)] transition hover:-translate-y-0.5 hover:border-primary/40 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-4">{p.icon}</span>
              <span className="text-sm font-semibold">{p.label}</span>
              <span className="ml-auto font-mono text-[0.65rem] text-muted-foreground">{p.key}</span>
            </div>
            <p className="text-[0.78rem] text-muted-foreground">{p.q}</p>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-muted/60 p-3 text-[0.8rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Keyboard className="size-4" /> Handy keys:
        </span>
        <span>
          <Kbd>N</Kbd> new task
        </span>
        <span>
          <Kbd>Ctrl</Kbd>+<Kbd>K</Kbd> search everything
        </span>
        <span>
          <Kbd>F</Kbd> focus mode
        </span>
        <span>
          <Kbd>Alt</Kbd>+<Kbd>M</Kbd> calm mode
        </span>
        <span>
          <Kbd>?</Kbd> all shortcuts
        </span>
      </div>
    </Section>
  );
}

/* ───────────────────────── 9. FAQ ───────────────────────── */

const faqFor = (ex: Examples): { q: string; a: ReactNode }[] => [
  {
    q: 'Where is my data kept?',
    a: 'Only in this browser, on this device. Nothing is sent anywhere, so clearing the browser\'s site data deletes it. To keep it safe, go to Settings → Data & backups → Backup folder and pick a folder (a OneDrive or Google Drive folder keeps it in the cloud too). Sundial then saves a copy there after every change. In Safari, Firefox and on phones, download a JSON backup instead: Sundial reminds you once a week.',
  },
  {
    q: 'Where are my backups and restore points?',
    a: 'All in one place: Settings → Data & backups. The list there shows every restore point, from this browser and from your backup folder, for the planner, Team mode, Wellness and Team OS on this device. With a backup folder set, restore points are saved there too, so they survive a cleared browser.',
  },
  {
    q: 'Can I use Sundial on two computers?',
    a: 'Yes, without an account. In Settings → Data & backups → Sync between devices, pick a folder in iCloud Drive, Google Drive or OneDrive, and pick the same folder on the other computer. Each time you open Sundial it looks for newer changes, shows you what they are, and merges them when you press Smart Merge. The version changed last wins, a restore point is saved first, and you can undo. Add a passphrase if you want the files encrypted. It works in Chrome, Edge and the Mac and Windows apps.',
  },
  {
    q: 'Can I see my work meetings in Sundial?',
    a: 'Yes. Export a calendar file (.ics) from Outlook, Google Calendar or Apple Calendar and drop it on Calendar or Today. Meetings show as read-only and never become tasks. The same button, Import / export, saves your time blocks and deadlines as a file for your other calendar. Import a new file to refresh it.',
  },
  {
    q: 'Can I make my own daily routine?',
    a: 'Yes. On Routines, press Duplicate & edit on any routine, or New routine to start empty. Move a time and the block next to it follows, so the day always adds up to 24 hours. Sundial asks for at least 7 hours of sleep before it saves. Press Use this routine to see it on Today and Calendar.',
  },
  {
    q: 'Can I hide routines?',
    a: 'Yes. Switch off Use routines in Settings → Routines. The page and everything it adds to Today, Calendar and Evening shutdown go away. Your own routines and check-ins are kept, so you can switch it back on any time.',
  },
  {
    q: 'How do I delete something, and can I get it back?',
    a: 'Press the bin on any goal, project or note, or on a card in the Planner. Tasks have a Delete button inside. Sundial asks first and tells you what happens to the things around it: deleting a goal keeps its projects, and deleting a project keeps its tasks and notes. To bring it back, press Ctrl+Z (⌘Z on a Mac) straight after, or Undo in the message. Everything returns as it was, links included. This works until you close Sundial; after that, use a restore point in Settings → Data & backups.',
  },
  {
    q: 'How do I merge two goals or two projects?',
    a: 'Drag one onto the other. On Goals, a card then offers two places: Move to this place, or Merge into it. On Projects, dropping one card on another merges them. Sundial shows the result first: all the tasks together, from the earlier start date to the later end date. Each task keeps its own dates. You can also press the Merge button, and Undo puts both back.',
  },
  {
    q: 'How do I hand work over to someone else?',
    a: 'Press Hand over on a goal, a project or a task (or tick several tasks in the table). Excel file holds everything beneath it: tasks, subtasks, notes and attached files. Send it any way you like. The other person opens Settings → Data & backups → Import file, or Import handover on Projects, sees what will be added, and presses Import. Nothing they already have is changed, and it works offline. Text file is only for reading or an email. Daily reviews and notes about people are left out unless you tick them.',
  },
  {
    q: 'How do I send a one-page update?',
    a: 'On Review, press Executive Brief. It puts project health, milestones and risks on one page. Copy it into a message, or print it or save it as a PDF. Personal projects are left out unless you include them.',
  },
  {
    q: 'Can a task belong to a goal without a project?',
    a: 'Yes. On Goals, type into the box under a goal (paste a list to add many, such as books for a reading goal), drag a task onto the goal, or type @ and the goal\'s name in quick add. The goal\'s progress counts them.',
  },
  {
    q: 'Why did my new task get dates?',
    a: 'A task added to a project or goal with no dates of its own starts with the project\'s start and end (or the goal\'s dates). It moves when they move. Change its dates and it keeps yours from then on. A goal set to Ongoing (no end date, like reading) leaves its tasks undated.',
  },
  {
    q: 'How do I clear the sample data and start with my own?',
    a: 'On Home, the banner at the top has a Start fresh button. It clears the examples and walks you through your name, a goal and your first projects.',
  },
  {
    q: 'What is the difference between a project and a goal?',
    a: `A project ends when its tasks are done, like "${ex.projA}". A goal is the bigger reason, like "${ex.goal}", and it can hold several projects.`,
  },
  {
    q: ex.repeatQ,
    a: 'Yes. Open the task, press More details, and set Repeats. Or type "every month" in quick add. When you finish it, the next one appears.',
  },
  {
    q: 'Why did I not get a reminder?',
    a: 'Reminders show only while Sundial is open in a tab, or installed as an app (it can sit minimised). Turn them on in Settings → Notifications.',
  },
  {
    q: 'Where did critical path and repeating projects go?',
    a: 'They are still there, tucked away to keep things calm. Turn on Settings → Advanced planning to show them, along with all design themes.',
  },
  {
    q: 'The screen feels busy. Can I make it calmer?',
    a: 'Press Alt+M, or turn on Minimalistic mode in Settings. It hides extras and shows only what you need right now.',
  },
  {
    q: 'Can I change how Sundial looks?',
    a: 'Yes. In Settings → Appearance, pick a Layout (Classic, Bento, Orbits or Dock) and a Design theme for the colours. Any layout works with any theme, and every layout groups the pages into the same sections (Plan, Work, Personal, Look back). A new workspace starts with the Bento layout and the Classic theme. Tap the star to keep your favourites at the top.',
  },
];

function Faq() {
  const FAQ = faqFor(useEx());
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Section id="faq" title="Questions people ask" intro="Short answers to the things that come up most.">
      <div className="divide-y rounded-2xl border bg-card shadow-[var(--shadow-soft)]">
        {FAQ.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={f.q}>
              <button
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-accent/50 cursor-pointer"
              >
                <span className="flex-1">{f.q}</span>
                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
              </button>
              {isOpen && <p className="px-4 pb-4 text-[0.85rem] text-muted-foreground">{f.a}</p>}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/* ───────────────────────── team mode and wellness ───────────────────────── */

const RACI_HELP = [
  { r: 'R', word: 'Responsible', text: 'Does the work. The task’s assignee. Blank means you.', tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  { r: 'A', word: 'Accountable', text: 'Signs it off. One person, set on the project and inherited by its tasks.', tone: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  { r: 'C', word: 'Consulted', text: 'Gives input before it is done.', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  { r: 'I', word: 'Informed', text: 'Told when it is done or late.', tone: 'bg-muted text-muted-foreground' },
];

function MiniCard({ name, title, open, late, you }: { name: string; title: string; open: number; late?: number; you?: boolean }) {
  return (
    <div className={cn('rounded-xl border bg-card px-3 py-2 text-left shadow-[var(--shadow-soft)]', you && 'border-primary/50')}>
      <div className="text-[0.8rem] font-semibold">
        {name} {you && <span className="ml-1 rounded bg-primary/10 px-1 text-[0.62rem] text-primary">You</span>}
      </div>
      <div className="text-[0.68rem] text-muted-foreground">{title}</div>
      <div className="mt-1 flex items-center gap-1.5">
        <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
          <span className={cn('block h-full rounded-full', late ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${Math.min(100, (open / 12) * 100)}%` }} />
        </span>
        <span className="text-[0.62rem] text-muted-foreground">
          {open} open{late ? <span className="text-red-600 dark:text-red-400"> · {late} late</span> : null}
        </span>
      </div>
    </div>
  );
}

function TeamModeGuide() {
  const on = useSettings((s) => s.teamMode);
  const steps = [
    { title: 'Switch it on', text: 'Settings → Team mode. Personal pages stay exactly the same.' },
    { title: 'Bring your team in', text: 'Team → Pull from Team OS, import a backup or Employees CSV, or add people yourself.' },
    { title: 'Tick “This is me”', text: 'On your own card, so My team and unassigned team tasks know who you are.' },
    { title: 'Assign with +name', text: 'Type “Draft paper +asha fri” in quick add, or pick an Assignee on the task.' },
    { title: 'Read the reports', text: 'Team → Reports for load, on-time % and feedback, per person or per team.' },
  ];
  return (
    <Section id="team" title="Team mode (for managers)" intro="One place for your team: the org chart from Team OS, who does what, who signs it off, feedback and people reports. Only you use it; your team does not log in.">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">The org chart, with work on it</p>
          <div className="space-y-2">
            <MiniCard name="Priya" title="Head of Analytics" open={3} />
            <div className="ml-5 space-y-2 border-l border-dashed pl-4">
              <MiniCard name="Satish" title="Reserving Manager" open={6} you />
              <div className="ml-5 space-y-2 border-l border-dashed pl-4">
                <MiniCard name="Asha" title="Senior Analyst" open={9} late={2} />
                <MiniCard name="Tom" title="Analyst" open={4} />
              </div>
            </div>
          </div>
          <p className="mt-3 text-[0.75rem] text-muted-foreground">Drag a card onto another person to change who they report to. A manager’s card adds up their whole team. Team → Flowchart draws the same team as boxes and lines you can zoom, fold and turn sideways.</p>
        </Panel>
        <Panel>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Who does what (RACI)</p>
          <ul className="space-y-2.5">
            {RACI_HELP.map((x) => (
              <li key={x.r} className="flex items-start gap-2.5 text-[0.82rem]">
                <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-md font-semibold', x.tone)}>{x.r}</span>
                <span>
                  <b>{x.word}.</b> <span className="text-muted-foreground">{x.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.75rem] text-muted-foreground">Open a team project → Accountability to see everyone’s role on every task. Click a cell to change it.</p>
        </Panel>
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s.title} className="rounded-xl border bg-card p-3 text-[0.78rem]">
            <span className="mb-1 flex size-6 items-center justify-center rounded-full bg-primary/10 text-[0.72rem] font-semibold text-primary">{i + 1}</span>
            <b>{s.title}</b>
            <p className="mt-0.5 text-muted-foreground">{s.text}</p>
          </li>
        ))}
      </ol>
      <Panel className="mt-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Needs input from someone</p>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <div className="rounded-lg border bg-card p-3 text-[0.78rem]">
            <p className="font-semibold">Report 1 <span className="font-normal text-muted-foreground">· project note</span></p>
            <p className="mt-1 font-mono text-[0.72rem]">
              - [ ] <span className="orbit-mention">@Asha</span> confirm the March claims figures
            </p>
          </div>
          <span className="text-center text-muted-foreground" aria-hidden>→</span>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3 text-[0.78rem]">
            <p className="font-semibold">To ask Asha</p>
            <p className="mt-1">☐ confirm the March claims figures</p>
            <p className="text-[0.68rem] text-muted-foreground">Report 1 · Q4 Reserving Review</p>
          </div>
        </div>
        <p className="mt-3 text-[0.75rem] text-muted-foreground">
          In any project, task, goal or person note, press <b>Needs input</b> (or type @ and their name on a line). It shows on their Team page, in your notes about them, on their flowchart box and on the project. Tick it when they answer, here or there.
        </p>
      </Panel>
      <div className="mt-3 flex flex-wrap gap-2">
        {on ? <TryIt onClick={() => navigate('team')}>Open Team</TryIt> : <TryIt onClick={() => updateSettings({ teamMode: true })}>Switch on Team mode</TryIt>}
        <span className="self-center text-[0.75rem] text-muted-foreground">Team data goes back out as a Team OS backup or straight into Team OS on this device. Personal projects never do.</span>
      </div>
    </Section>
  );
}

function WellnessGuide() {
  const on = useSettings((s) => s.wellness);
  const rows = [
    { food: 'Roti / chapati', amt: '2 pieces · 80 g', kcal: 211, p: 7.2 },
    { food: 'Dal (toor / arhar)', amt: '1 bowl · 150 g', kcal: 174, p: 9 },
    { food: 'Rice, cooked', amt: '1 cup · 160 g', kcal: 208, p: 4.3 },
    { food: 'Green salad', amt: '1 bowl · 150 g', kcal: 33, p: 1.5 },
  ];
  return (
    <Section id="wellness" title="Wellness: meals and moving" intro="Type what you ate the way you would say it. Sundial works out approximate calories and macros offline, from a built-in table that leads with North Indian food.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <div className="mb-3 rounded-lg border bg-background px-3 py-2 font-mono text-[0.8rem]">2 rotis, dal, 1 cup rice, salad</div>
          <ul className="divide-y text-[0.8rem]">
            {rows.map((r) => (
              <li key={r.food} className="flex items-center gap-2 py-1.5">
                <span className="size-2 rounded-full bg-emerald-500" />
                <b className="flex-1">{r.food}</b>
                <span className="text-muted-foreground">{r.amt}</span>
                <span className="w-24 text-right tabular-nums">{r.kcal} kcal</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[0.8rem] font-medium">About 626 kcal · 22 g protein</p>
          <p className="mt-1 text-[0.72rem] text-muted-foreground">Green dot: clear amount. Amber: one serving assumed. Red: not known yet; pick the closest food once and Sundial remembers it.</p>
        </Panel>
        <Panel>
          <div className="mb-3 rounded-lg border bg-background px-3 py-2 font-mono text-[0.8rem]">brisk walk 40 · gym 45 strength · 8000 steps</div>
          <div className="mb-1 flex justify-between text-[0.8rem]">
            <span>Active this week</span>
            <span className="tabular-nums text-muted-foreground">110 / 150 min</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-[73%] rounded-full bg-primary" />
          </div>
          <ul className="mt-3 space-y-1.5 text-[0.78rem] text-muted-foreground">
            <li>Vigorous minutes (running, HIIT) count double, as in WHO guidance.</li>
            <li>Strength days are counted apart: aim for 2 a week.</li>
            <li>Save a usual meal (“Usual breakfast”) to log it in one tap.</li>
            <li>Estimates only, not medical or diet advice. Private to you, never in team reports.</li>
          </ul>
        </Panel>
      </div>
      <div className="mt-3">{on ? <TryIt onClick={() => navigate('wellness')}>Open Wellness</TryIt> : <TryIt onClick={() => updateSettings({ wellness: true })}>Switch on Wellness</TryIt>}</div>
    </Section>
  );
}

function FinancesGuide() {
  const on = useSettings((s) => s.finances);
  const steps = [
    { title: 'Import a statement', text: 'Drop the Excel or CSV file from your bank or card on the page. Sundial finds the columns, checks the lines against the balance, and leaves out payments you already have when two statements cover the same days, and tells you how many. PDF statements cannot be read: most banks offer Excel or CSV next to them.' },
    { title: 'Sort the few it does not know', text: 'Most payments are sorted for you. The rest wait as a short list of payees, biggest first. One press sorts every payment from that payee, now and in later statements. A payee with several kinds of payment, such as a loan and bills through one app, is split by kind of bill or by amount. Press a payee’s name to see its payments and correct them.' },
    { title: 'See where it goes', text: 'Reports shows each category month by month, how it moves, and a summary for the year, simple or as a balance sheet. Press a bar to see the payments behind it.' },
    { title: 'Add what you own and owe', text: 'Accounts, funds, gold, retirement money, loans. Three answers are enough: what it is, its name and the amount. Net worth and your savings, in their categories, follow from it.' },
    { title: 'Look ahead', text: 'Plan shows how your money is split, how long your cushion lasts, whether each savings goal is on track, and where your savings may be in the years ahead, in today’s money.' },
  ];
  return (
    <Section id="finances" title="Finances: your money in one place" intro="An optional page for statements, savings and plans. It is for you alone: encrypted on this device, and never part of Team mode.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <ol className="space-y-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3 text-[0.8rem]">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                <span><b className="block">{s.title}</b><span className="text-muted-foreground">{s.text}</span></span>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel>
          <ul className="space-y-2.5 text-[0.8rem] text-muted-foreground">
            <li><b className="text-foreground">A lock of its own.</b> You choose a master password for Finances and get a recovery key, which stays on screen until you say you have saved it. Lose both and nobody can open it, not even Sundial.</li>
            <li><b className="text-foreground">Locks itself</b> after some minutes without a key or a click, and with the lock button. Amounts can also be covered with the eye button.</li>
            <li><b className="text-foreground">Backups and the Sync Folder</b> hold only the encrypted records. After a restore, the same master password opens them.</li>
            <li><b className="text-foreground">Excel export is not encrypted.</b> Keep that file somewhere safe.</li>
            <li><b className="text-foreground">Sums, not advice.</b> The years ahead are an estimate from the growth you set. Taxes are left out.</li>
          </ul>
        </Panel>
      </div>
      <div className="mt-3">{on ? <TryIt onClick={() => navigate('finances')}>Open Finances</TryIt> : <TryIt onClick={() => updateSettings({ finances: true })}>Switch on Finances</TryIt>}</div>
    </Section>
  );
}

/* ----------------------------------------------------- New v2.2 Animated Guides */

function PlannerCanvasGuide() {
  return (
    <Section
      id="planner-canvas"
      title="Planner Canvas: design your hierarchy on whitespace"
      intro="Press Planner in the top bar (G B) for an infinite dot-grid whiteboard where you map Goals → Projects → Sub-projects → Tasks visually, drag to arrange or reparent, and edit every characteristic in a live side inspector."
    >
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className="overflow-hidden rounded-2xl border bg-card p-5 shadow-[var(--shadow-soft)]">
          <svg viewBox="0 0 640 250" className="w-full h-auto" role="img" aria-label="Animated Planner Canvas hierarchy diagram">
            <defs>
              <pattern id="help-dot-grid" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="currentColor" opacity="0.14" />
              </pattern>
            </defs>
            <rect width="640" height="250" rx="14" fill="url(#help-dot-grid)" />
            {/* Animated Bézier hierarchy connectors */}
            <path d="M 164 125 C 205 125, 205 70, 248 70" fill="none" stroke="#6366f1" strokeWidth="2.5" className="sundial-anim-dash" />
            <path d="M 164 125 C 205 125, 205 178, 248 178" fill="none" stroke="#0ea5e9" strokeWidth="2.5" className="sundial-anim-dash" />
            <path d="M 412 70 C 446 70, 446 56, 476 56" fill="none" stroke="#10b981" strokeWidth="2" className="sundial-anim-dash" />
            <path d="M 412 178 C 446 178, 446 168, 476 168" fill="none" stroke="#f59e0b" strokeWidth="2" className="sundial-anim-dash" />

            {/* Goal Node */}
            <g className="sundial-anim-float">
              <rect x="20" y="88" width="144" height="74" rx="12" fill="var(--card)" stroke="#6366f1" strokeWidth="2" />
              <rect x="20" y="88" width="144" height="6" rx="3" fill="#6366f1" />
              <text x="34" y="112" fontSize="9" fontWeight="700" fill="#6366f1">GOAL</text>
              <text x="34" y="130" fontSize="12" fontWeight="600" fill="currentColor">Launch v2.0</text>
              <text x="34" y="148" fontSize="9" fill="currentColor" opacity="0.6">+ Project · 68%</text>
            </g>

            {/* Project Node */}
            <g>
              <rect x="248" y="34" width="164" height="72" rx="12" fill="var(--card)" stroke="#0ea5e9" strokeWidth="1.8" />
              <rect x="248" y="34" width="164" height="5" rx="2.5" fill="#0ea5e9" />
              <text x="262" y="56" fontSize="9" fontWeight="700" fill="#0ea5e9">PROJECT</text>
              <text x="262" y="74" fontSize="11.5" fontWeight="600" fill="currentColor">Core Platform</text>
              <text x="262" y="92" fontSize="9" fill="currentColor" opacity="0.6">+ Sub · + Task</text>
            </g>

            {/* Sub-project Node */}
            <g>
              <rect x="248" y="142" width="164" height="72" rx="12" fill="var(--card)" stroke="#8b5cf6" strokeWidth="1.8" strokeDasharray="4 2" />
              <rect x="248" y="142" width="164" height="5" rx="2.5" fill="#8b5cf6" />
              <text x="262" y="164" fontSize="9" fontWeight="700" fill="#8b5cf6">SUB-PROJECT</text>
              <text x="262" y="182" fontSize="11.5" fontWeight="600" fill="currentColor">Mobile &amp; Sync</text>
              <text x="262" y="200" fontSize="9" fill="currentColor" opacity="0.6">Drop onto Project to nest</text>
            </g>

            {/* Task Nodes */}
            <g className="sundial-anim-pulse">
              <rect x="476" y="28" width="144" height="56" rx="10" fill="var(--card)" stroke="#10b981" strokeWidth="1.5" />
              <circle cx="492" cy="56" r="6" fill="#10b981" />
              <text x="506" y="52" fontSize="10.5" fontWeight="600" fill="currentColor">Ship API</text>
              <text x="506" y="67" fontSize="9" fill="currentColor" opacity="0.6">High · 3h · Due Fri</text>
            </g>
            <g>
              <rect x="476" y="140" width="144" height="56" rx="10" fill="var(--card)" stroke="#f59e0b" strokeWidth="1.5" />
              <circle cx="492" cy="168" r="6" fill="none" stroke="#f59e0b" strokeWidth="2" />
              <text x="506" y="164" fontSize="10.5" fontWeight="600" fill="currentColor">Test offline</text>
              <text x="506" y="179" fontSize="9" fill="currentColor" opacity="0.6">Subtasks 2/4</text>
            </g>
          </svg>
        </div>

        <div className="space-y-2.5 rounded-2xl border bg-card p-5 text-[0.82rem] shadow-[var(--shadow-soft)]">
          <h3 className="font-semibold">What you can do on the Planner Canvas</h3>
          <ul className="space-y-2 text-muted-foreground">
            <li><strong className="text-foreground">Double-click anywhere</strong> on empty space to drop a new Goal, Project, or Task right where you clicked.</li>
            <li><strong className="text-foreground">Drag &amp; drop to reparent:</strong> drop a Goal onto another Goal to merge them, a Project onto a Goal to link it, onto another Project to make it a <em>Sub-project</em>, or drop a Task onto any Project/Sub-project.</li>
            <li><strong className="text-foreground">Live Characteristics Inspector:</strong> click any card to edit its full multi-line title, description, dates, priority, subtasks, progress fraction (<code className="rounded bg-muted px-1">20/100</code>), colour, or assignee.</li>
            <li><strong className="text-foreground">Auto-arrange &amp; Full Screen:</strong> snap everything back into a tidy tree anytime, or expand to full-screen immersion.</li>
          </ul>
        </div>
      </div>
    </Section>
  );
}

function NotesStudioGuide() {
  return (
    <Section
      id="notes-studio"
      title="Notes: write as you would in Word"
      intro="Click and type. The buttons above the page make headings, lists, checklists, tables and colours, and what you see is what you get. Notes link to your goals, projects, tasks and people, and the Mind Map shows how it all connects."
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-2.5 rounded-2xl border bg-card p-5 text-[0.82rem] shadow-[var(--shadow-soft)]">
          <h3 className="font-semibold">What the page can do</h3>
          <ul className="space-y-2 text-muted-foreground">
            <li><strong className="text-foreground">Headings, lists and tables:</strong> pick Heading in the style box, or press a list, checklist or table button. Tick a checklist box right on the page. Press Tab to move a line in.</li>
            <li><strong className="text-foreground">Full screen:</strong> press the arrows at the top right of a note and it fills the whole window. Press Esc to go back. You can also just fold away the list on the left.</li>
            <li><strong className="text-foreground">Line numbers:</strong> each line on the page has a number, handy when you talk about a note with someone. The # button hides or shows them.</li>
            <li><strong className="text-foreground">Your line, and a short list:</strong> the line you are on has a light band behind it, and the list on the left shows only names. Settings → Notes changes the colour, or adds the date, first lines and project to the list.</li>
            <li><strong className="text-foreground">Text colours &amp; highlights:</strong> pick from 9 text colours and 7 soft highlights right in the toolbar (light &amp; dark mode aware).</li>
            <li><strong className="text-foreground">Pictures:</strong> paste or drop a screenshot onto the page. Double-click it to see it full size. Right-click it to copy or save it.</li>
            <li><strong className="text-foreground">Export:</strong> the down arrow at the top right saves the note as a Word document, pictures included, or as plain text.</li>
            <li><strong className="text-foreground">Links to your work:</strong> press the link button, or type <code className="rounded bg-muted px-1">[[</code>, to connect a goal, project, task, person or note. Type <code className="rounded bg-muted px-1">@</code> and a name to ask someone something. <em>Promote tasks</em> turns unticked checklist lines into tasks.</li>
          </ul>
        </div>

        <div className="overflow-hidden rounded-2xl border bg-card p-5 shadow-[var(--shadow-soft)]">
          <svg viewBox="0 0 600 220" className="w-full h-auto" role="img" aria-label="Animated Notes Studio and Mind Map diagram">
            {/* Note Card */}
            <rect x="16" y="18" width="270" height="184" rx="14" fill="var(--card)" stroke="var(--border)" strokeWidth="1.5" />
            <rect x="28" y="32" width="120" height="10" rx="5" fill="currentColor" opacity="0.75" />
            <rect x="28" y="54" width="84" height="14" rx="4" fill="#fde047" opacity="0.55" />
            <text x="34" y="64" fontSize="9" fontWeight="600" fill="currentColor">Key highlight</text>
            <text x="120" y="64" fontSize="9" fontWeight="600" fill="#2563eb">Colored note</text>
            {/* Inline image preview box */}
            <rect x="28" y="78" width="246" height="62" rx="8" fill="var(--muted)" stroke="var(--border)" />
            <circle cx="52" cy="98" r="7" fill="#f59e0b" className="sundial-anim-pulse" />
            <path d="M 36 132 L 74 102 L 106 124 L 136 106 L 178 132 Z" fill="#10b981" opacity="0.45" />
            <text x="188" y="114" fontSize="9" fill="currentColor" opacity="0.65">Inline image</text>
            {/* Wiki link pill */}
            <rect x="28" y="152" width="112" height="20" rx="6" fill="#6366f1" opacity="0.16" stroke="#6366f1" strokeOpacity="0.4" />
            <text x="38" y="165" fontSize="9" fontWeight="600" fill="#6366f1">● Launch</text>
            <rect x="148" y="152" width="90" height="20" rx="6" fill="#f59e0b" opacity="0.18" />
            <text x="158" y="165" fontSize="9" fontWeight="600" fill="#b45309">@Priya ask</text>

            {/* Animated connection rays to Mind Map */}
            <path d="M 286 90 C 335 90, 345 64, 395 64" fill="none" stroke="#6366f1" strokeWidth="2.2" className="sundial-anim-dash" />
            <path d="M 286 135 C 335 135, 345 156, 395 156" fill="none" stroke="#10b981" strokeWidth="2.2" className="sundial-anim-dash" />

            {/* Mind Map Islands */}
            <g className="sundial-anim-float">
              <ellipse cx="486" cy="64" rx="92" ry="38" fill="#6366f1" opacity="0.09" stroke="#6366f1" strokeDasharray="4 3" />
              <text x="444" y="60" fontSize="10" fontWeight="700" fill="#6366f1">Goal Island</text>
              <text x="434" y="75" fontSize="8.5" fill="currentColor" opacity="0.65">Projects · Tasks · Notes</text>
            </g>
            <g>
              <ellipse cx="486" cy="156" rx="92" ry="38" fill="#10b981" opacity="0.09" stroke="#10b981" strokeDasharray="4 3" />
              <text x="438" y="152" fontSize="10" fontWeight="700" fill="#059669">Team &amp; People</text>
              <text x="436" y="167" fontSize="8.5" fill="currentColor" opacity="0.65">1:1 Notes · @Asks</text>
            </g>
          </svg>
        </div>
      </div>
    </Section>
  );
}

const FLOW_STEPS: [title: string, text: string][] = [
  ['Start one', 'Open Flowcharts (G X). Pick an example or a blank canvas, or press Import for a file from Flow Studio.'],
  ['Add steps', 'Double-click the canvas and type a name. Drag from the dot on a step to add the next one, already joined.'],
  ['Put people on it', 'Click a step and type a name under People. Your Team comes first. Select several steps to do them together.'],
  ['Tidy up', 'Tidy up lines everything out for you: left to right, top to bottom, or one lane per group.'],
];

function FlowchartsGuide() {
  return (
    <Section id="flowcharts" title="Flowcharts: how the work flows, and who does it" intro="Draw a process, a rater or an app as steps and arrows. Everything saves as you go.">
      <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {FLOW_STEPS.map(([title, text], i) => (
          <li key={title} className="rounded-xl border bg-card p-3.5 shadow-[var(--shadow-soft)]">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs text-primary tabular-nums">{i + 1}</span>
              {title}
            </p>
            <p className="mt-1.5 text-[0.8rem] text-muted-foreground">{text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[0.8rem] text-muted-foreground">
        Variables holds the numbers your steps share, and What if shows what moves when one changes. Versions keeps a copy to compare with or go back to. Export gives a file that opens in Flow Studio too, or a picture, Excel, Mermaid or notes for an AI coding agent. Ctrl/⌘ F finds anything in a long flowchart.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => navigate('flowcharts')}>
          <Waypoints /> Open Flowcharts
        </Button>
        <Button variant="outline" onClick={() => navigate('flowcharts', 'guide')}>
          <BookOpen /> How to use, with an example
        </Button>
      </div>
    </Section>
  );
}

const PASSWORD_STEPS: [string, string][] = [
  ['Choose one master password', 'It is the only one you need to remember. Suggest gives you five easy words. Sundial never stores it.'],
  ['Keep the recovery key safe', 'It stays on screen until you say you have saved it. Print it and put it away from your computer, not in Notes: it is the only way back in if you forget the master password.'],
  ['Add your logins', 'Type them, or bring them all from your browser or another password manager as a CSV file. Delete that file afterwards.'],
  ['Copy and go', 'One click copies a password, and it leaves the clipboard after 30 seconds. Fix the ones marked Weak or Used twice.'],
];

function PasswordsGuide() {
  return (
    <Section id="passwords" title="Passwords: one to remember, the rest kept for you" intro="Save logins and make new passwords. Everything is encrypted on your device, and locks itself when you are away.">
      <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {PASSWORD_STEPS.map(([title, text], i) => (
          <li key={title} className="rounded-xl border bg-card p-3.5 shadow-[var(--shadow-soft)]">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs text-primary tabular-nums">{i + 1}</span>
              {title}
            </p>
            <p className="mt-1.5 text-[0.8rem] text-muted-foreground">{text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[0.8rem] text-muted-foreground">
        The generator makes passwords you can remember, like Maple-Drift7-Copper-Lantern, with the capital, number and symbol sites ask for. If a site allows only 16 characters, set its limit there. Backups and synced copies hold your logins only in encrypted form, and restoring an old backup never removes one.
      </p>
      <Button variant="outline" className="mt-3" onClick={() => navigate('passwords')}>
        <KeyRound /> Open Passwords
      </Button>
    </Section>
  );
}

function ImmersionAndShortcutsGuide() {
  const shortcuts: [string, string][] = [
    ['⌘ / Ctrl', 'Press it alone, anywhere: everything in sight shows its letters. Type them to use it'],
    ['Alt + F', 'Toggle Full-Screen Immersion on any screen (Esc to exit)'],
    ['Alt + M', 'Toggle Minimalistic Mode'],
    ['⌘ / Ctrl + K', 'Command palette & instant search'],
    ['N', 'Quick add task (with auto-expanding title & description)'],
    ['G B', 'Jump straight to Planner Canvas'],
    ['⌘ / Ctrl + Z / Y', 'Undo / Redo, deletes included'],
    ['⌘ / Ctrl + C / V', 'Copy & paste tasks or projects'],
    ['⌘ / Ctrl + S', 'Save an instant backup snapshot'],
  ];
  return (
    <Section
      id="immersion"
      title="Full-Screen Immersion, Auto-Expanding Inputs & Shortcuts"
      intro="Click the Full Screen icon in the top bar (or press Alt+F) on any page — Planning, Notes, or Team — to hide every distraction and immerse completely in that workspace."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-soft)]">
          <h3 className="mb-3 text-sm font-semibold">Keyboard shortcuts</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {shortcuts.map(([k, desc]) => (
              <div key={k} className="flex items-start gap-2 rounded-lg border bg-muted/25 px-2.5 py-2 text-xs">
                <code className="shrink-0 rounded bg-background px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold">{k}</code>
                <span className="text-muted-foreground">{desc}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col justify-center rounded-2xl border bg-card p-5 shadow-[var(--shadow-soft)]">
          <svg viewBox="0 0 460 150" className="w-full h-auto" role="img" aria-label="Animated Full Screen Immersion switcher">
            <rect x="10" y="12" width="440" height="126" rx="14" fill="var(--muted)" opacity="0.45" stroke="var(--border)" />
            <rect x="26" y="26" width="408" height="98" rx="10" fill="var(--card)" stroke="#6366f1" strokeWidth="1.8" />
            {/* Floating pillar switcher pill */}
            <g className="sundial-anim-float">
              <rect x="240" y="34" width="184" height="24" rx="12" fill="var(--card)" stroke="var(--border)" />
              <rect x="246" y="38" width="42" height="16" rx="8" fill="#6366f1" opacity="0.18" />
              <text x="255" y="49" fontSize="8.5" fontWeight="700" fill="#6366f1">Plan</text>
              <text x="298" y="49" fontSize="8.5" fontWeight="600" fill="currentColor" opacity="0.7">Notes</text>
              <text x="336" y="49" fontSize="8.5" fontWeight="600" fill="currentColor" opacity="0.7">Team</text>
              <text x="380" y="49" fontSize="8.5" fontWeight="600" fill="#dc2626">Exit</text>
            </g>
            <text x="42" y="64" fontSize="13" fontWeight="700" fill="currentColor">100% Distraction-Free Workspace</text>
            <text x="42" y="84" fontSize="10" fill="currentColor" opacity="0.65">Switch seamlessly between Plan, Notes, and Team while staying full screen.</text>
            <rect x="42" y="98" width="140" height="12" rx="6" fill="#6366f1" opacity="0.2" />
            <rect x="190" y="98" width="90" height="12" rx="6" fill="#10b981" opacity="0.2" />
          </svg>
        </div>
      </div>
    </Section>
  );
}
