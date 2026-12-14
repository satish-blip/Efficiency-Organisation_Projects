/**
 * Realistic sample workspace, dated relative to today so it always looks current:
 * an AI/ML learning roadmap, an actuarial pricing software project, professional
 * certifications and a long-term career goal.
 */
import { addDays, addHours, startOfDay } from 'date-fns';
import { db } from './database';
import { newGoal, newNote, newProject, newTask } from './repository';
import type { Goal, Note, Project, ProjectCategory, ProjectStatus, Priority, Rating, Task, TaskStatus, TimeEntry } from '@/types/models';
import { toISODate, uid } from '@/lib/utils';

/** Deterministic PRNG so the sample data is the same on every install. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = [
  title: string,
  status: TaskStatus,
  start: number,
  due: number,
  est: number,
  actual: number,
  ratings: [Rating, Rating, Rating],
  tags: string[],
  extra?: Partial<Task> & { after?: number[] },
];

interface ProjectSpec {
  name: string;
  description: string;
  category: ProjectCategory;
  status: ProjectStatus;
  priority: Priority;
  start: number;
  end: number;
  color: string;
  tags: string[];
  budget?: number;
  notes: string;
  rows: Row[];
}

const OWNER = 'Me';

const SPECS: ProjectSpec[] = [
  {
    name: 'Postgraduate Diploma in AI',
    description: 'Part-time diploma covering ML foundations, NLP, computer vision and responsible AI. Assessed by coursework and a capstone.',
    category: 'AI/ML Learning',
    status: 'active',
    priority: 'high',
    start: -70,
    end: 110,
    color: '#5b5bd6',
    tags: ['ai', 'diploma'],
    budget: 6500,
    notes: 'Module tutor office hours are Thursday 18:00. Coursework weight 60%, capstone 40%.',
    rows: [
      ['Module 1: Python for data science assignment', 'done', -70, -56, 12, 14, [3, 3, 3], ['coursework']],
      ['Module 2: Statistical learning quiz', 'done', -55, -42, 6, 5, [3, 3, 3], ['coursework']],
      ['Module 3: Neural networks coursework', 'done', -41, -21, 18, 21, [4, 4, 3], ['coursework', 'deep-learning'], { after: [1] }],
      ['Module 4: NLP reading list', 'in_progress', -20, 3, 8, 4.5, [3, 3, 4], ['nlp'], { progress: 55, after: [2] }],
      ['Module 4: Transformer assignment', 'todo', 0, 14, 16, 0, [4, 4, 3], ['nlp', 'coursework'], { after: [3] }],
      ['Capstone proposal', 'todo', 10, 24, 10, 0, [5, 5, 2], ['capstone'], { after: [4] }],
      ['Capstone proposal approved', 'todo', 25, 25, 0, 0, [5, 4, 2], ['capstone'], { milestone: true, after: [5] }],
      ['Capstone build: claims triage model', 'todo', 26, 90, 60, 0, [5, 5, 1], ['capstone'], { after: [6] }],
      ['Responsible AI essay', 'review', -14, 1, 8, 7.5, [3, 3, 5], ['ethics'], { progress: 90 }],
    ],
  },
  {
    name: 'Deep Learning Specialisation',
    description: 'Five-course specialisation: neural networks, tuning, structuring ML projects, CNNs and sequence models.',
    category: 'AI/ML Learning',
    status: 'active',
    priority: 'medium',
    start: -50,
    end: 40,
    color: '#8e4ec6',
    tags: ['ai', 'deep-learning'],
    notes: 'Aim for one week per course module; keep notebooks in the learning repo.',
    rows: [
      ['Course 1: Neural networks and deep learning', 'done', -50, -36, 10, 11, [3, 3, 3], ['course']],
      ['Course 2: Hyperparameter tuning and regularisation', 'done', -35, -22, 10, 9, [3, 3, 3], ['course'], { after: [0] }],
      ['Course 3: Structuring ML projects', 'done', -21, -12, 5, 4, [3, 3, 3], ['course'], { after: [1] }],
      ['Course 4: Convolutional neural networks', 'in_progress', -11, 6, 14, 6, [3, 4, 4], ['course', 'cnn'], { progress: 45, after: [2], inSprint: true }],
      ['Course 5: Sequence models', 'todo', 7, 30, 14, 0, [3, 4, 2], ['course', 'rnn'], { after: [3] }],
      ['Specialisation certificate', 'todo', 31, 31, 0, 0, [3, 3, 1], ['certificate'], { milestone: true, after: [4] }],
      ['Weekly flashcard review', 'todo', 0, 0, 0.5, 0, [2, 3, 5], ['habit'], { recurrence: { frequency: 'weekly', interval: 1, until: null } }],
    ],
  },
  {
    name: 'RAG Systems',
    description: 'Hands-on retrieval-augmented generation: chunking, embeddings, vector search, evaluation and guardrails.',
    category: 'AI/ML Learning',
    status: 'planning',
    priority: 'high',
    start: -5,
    end: 55,
    color: '#0d74ce',
    tags: ['ai', 'llm', 'rag'],
    notes: 'Target use-case: question answering over internal pricing documentation.',
    rows: [
      ['Read RAG survey papers and take notes', 'in_progress', -5, 5, 6, 2, [3, 4, 3], ['research'], { progress: 35 }],
      ['Prototype ingestion and chunking pipeline', 'todo', 4, 15, 10, 0, [4, 4, 2], ['prototype'], { after: [0] }],
      ['Compare embedding models', 'todo', 12, 22, 6, 0, [3, 4, 2], ['embeddings'], { after: [1] }],
      ['Build retrieval evaluation set', 'todo', 15, 28, 8, 0, [4, 5, 2], ['evaluation'], { after: [1] }],
      ['Add citation and guardrail layer', 'todo', 28, 42, 10, 0, [4, 4, 1], ['safety'], { after: [2, 3] }],
      ['Demo to pricing team', 'todo', 45, 45, 2, 0, [4, 5, 1], ['demo'], { milestone: true, after: [4] }],
    ],
  },
  {
    name: 'LLM Engineering',
    description: 'Production LLM skills: prompt design, tool use, evaluation harnesses, cost and latency optimisation.',
    category: 'Software',
    status: 'not_started',
    priority: 'medium',
    start: 20,
    end: 120,
    color: '#12a594',
    tags: ['ai', 'llm'],
    notes: 'Starts after RAG demo. Pair with an internal hack-week project.',
    rows: [
      ['Design prompt and evaluation framework', 'todo', 20, 35, 10, 0, [4, 4, 1], ['evaluation']],
      ['Agent with tool calling for data lookups', 'todo', 36, 60, 20, 0, [4, 5, 1], ['agents'], { after: [0] }],
      ['Cost and latency benchmarking', 'todo', 60, 75, 8, 0, [3, 3, 1], ['performance'], { after: [1] }],
    ],
  },
  {
    name: 'Actuarial Pricing Software',
    description: 'Python pricing engine replacing spreadsheet rating for the motor book: GLM rating factors, ML uplift, rate change impact and an analyst UI.',
    category: 'Work',
    status: 'active',
    priority: 'critical',
    start: -60,
    end: 45,
    color: '#e5484d',
    tags: ['pricing', 'actuarial', 'python'],
    budget: 48000,
    notes: 'Sponsor: Head of Pricing. Go-live gated by model governance committee sign-off.',
    rows: [
      ['Gather rating requirements with pricing analysts', 'done', -60, -50, 12, 13, [5, 5, 3], ['requirements']],
      ['Data pipeline: policy and claims extracts', 'done', -49, -30, 30, 36, [5, 5, 3], ['data'], { after: [0] }],
      ['GLM frequency and severity models', 'done', -29, -12, 28, 31, [5, 5, 4], ['glm', 'modelling'], { after: [1] }],
      ['Architecture review', 'done', -11, -11, 2, 2, [4, 4, 4], ['governance'], { milestone: true, after: [2] }],
      ['Gradient boosting uplift model', 'in_progress', -10, 4, 24, 15, [5, 5, 4], ['ml', 'modelling'], { progress: 60, after: [3], inSprint: true }],
      ['Rate change impact calculator', 'in_progress', -6, 2, 16, 11, [5, 5, 5], ['pricing'], { progress: 70, after: [3], inSprint: true }],
      ['Analyst UI: rating factor editor', 'todo', 0, 12, 20, 0, [4, 4, 3], ['ui'], { after: [5], inSprint: true }],
      ['Unit and regression tests vs. legacy rates', 'review', -8, -1, 14, 16, [5, 5, 5], ['testing'], { progress: 85, after: [4] }],
      ['Model documentation for governance', 'todo', 3, 18, 12, 0, [5, 4, 3], ['governance', 'docs'], { after: [4] }],
      ['Governance committee sign-off', 'todo', 25, 25, 1, 0, [5, 5, 2], ['governance'], { milestone: true, after: [6, 7, 8] }],
      ['Parallel run against spreadsheet rates', 'todo', 26, 38, 18, 0, [5, 5, 1], ['testing'], { after: [9] }],
      ['Go-live', 'todo', 42, 42, 4, 0, [5, 5, 1], ['release'], { milestone: true, after: [10] }],
      ['Fix banding bug in vehicle group factor', 'todo', -3, -1, 3, 0, [5, 4, 5], ['bug'], { inSprint: true }],
    ],
  },
  {
    name: 'IFoA CS2 Exam: Risk Modelling',
    description: 'Actuarial Statistics CS2: time series, survival models, loss distributions, extreme value theory. Paper A and B.',
    category: 'Certification',
    status: 'active',
    priority: 'high',
    start: -40,
    end: 75,
    color: '#f76b15',
    tags: ['actuarial', 'exam', 'ifoa'],
    budget: 1100,
    notes: 'Exam sitting in ~11 weeks. Use the past-paper tracker spreadsheet; target 70% on timed papers.',
    rows: [
      ['Book exam sitting', 'done', -40, -38, 0.5, 0.5, [5, 5, 4], ['admin']],
      ['Chapters 1–6: stochastic processes', 'done', -37, -15, 30, 34, [4, 4, 3], ['study'], { after: [0] }],
      ['Chapters 7–12: survival models', 'in_progress', -14, 10, 30, 12, [4, 4, 4], ['study'], { progress: 40, after: [1], inSprint: true }],
      ['Chapters 13–18: time series', 'todo', 11, 32, 28, 0, [4, 4, 2], ['study'], { after: [2] }],
      ['Chapters 19–24: loss distributions and EVT', 'todo', 33, 52, 26, 0, [4, 4, 2], ['study'], { after: [3] }],
      ['Timed past paper 1', 'todo', 54, 55, 3.5, 0, [4, 5, 2], ['practice'], { after: [4] }],
      ['Timed past paper 2', 'todo', 60, 61, 3.5, 0, [4, 5, 2], ['practice'], { after: [5] }],
      ['R practicals for Paper B', 'todo', 20, 65, 16, 0, [4, 4, 2], ['r', 'practice'], { after: [2] }],
      ['Exam day', 'todo', 75, 75, 6, 0, [5, 5, 1], ['exam'], { milestone: true, after: [6, 7] }],
      ['Daily 30-minute revision block', 'todo', 0, 0, 0.5, 0, [3, 3, 5], ['habit'], { recurrence: { frequency: 'daily', interval: 1, until: null }, inSprint: true }],
    ],
  },
  {
    name: 'Azure AI Fundamentals (AI-900)',
    description: 'Entry-level cloud AI certification to support the diploma and work projects.',
    category: 'Certification',
    status: 'completed',
    priority: 'medium',
    start: -95,
    end: -60,
    color: '#3e63dd',
    tags: ['cloud', 'certification'],
    notes: 'Passed with 890/1000.',
    rows: [
      ['Learning path modules', 'done', -95, -75, 10, 9, [3, 3, 3], ['study']],
      ['Practice assessment', 'done', -74, -66, 2, 2, [3, 3, 3], ['practice'], { after: [0] }],
      ['Sit exam', 'done', -62, -62, 1, 1, [4, 4, 4], ['exam'], { milestone: true, after: [1] }],
    ],
  },
  {
    name: 'Leadership & Stakeholder Skills',
    description: 'Build the leadership track record needed to lead a pricing analytics team.',
    category: 'Professional Development',
    status: 'active',
    priority: 'medium',
    start: -45,
    end: 140,
    color: '#2b9a66',
    tags: ['leadership', 'career'],
    notes: 'Agreed with manager in mid-year review. Mentor: Chief Actuary.',
    rows: [
      ['Monthly mentoring session', 'done', -30, -30, 1, 1, [4, 4, 3], ['mentoring']],
      ['Lead pricing team knowledge-share on GLMs', 'done', -25, -18, 6, 7, [4, 4, 3], ['presentation']],
      ['Monthly mentoring session', 'todo', 1, 1, 1, 0, [4, 4, 4], ['mentoring'], { recurrence: { frequency: 'monthly', interval: 1, until: null } }],
      ['Read "The Making of a Manager"', 'in_progress', -10, 15, 8, 3, [3, 3, 2], ['reading'], { progress: 40 }],
      ['Shadow quarterly reserving committee', 'todo', 20, 20, 3, 0, [4, 4, 2], ['governance']],
      ['Draft 2-year development plan', 'review', -7, 0, 4, 4, [5, 4, 4], ['planning'], { progress: 90 }],
    ],
  },
  {
    name: 'Conference Talk: ML in Insurance Pricing',
    description: 'Submit and deliver a talk on combining GLMs with gradient boosting at an actuarial conference.',
    category: 'Research',
    status: 'planning',
    priority: 'medium',
    start: 0,
    end: 100,
    color: '#ad7f58',
    tags: ['research', 'speaking'],
    notes: 'Abstract deadline in 3 weeks. Reuse anonymised results from the pricing engine.',
    rows: [
      ['Literature scan: GLM + GBM hybrids', 'todo', 0, 10, 6, 0, [3, 4, 3], ['research']],
      ['Write and submit abstract', 'todo', 8, 20, 4, 0, [4, 5, 3], ['writing'], { after: [0] }],
      ['Build anonymised case study', 'todo', 25, 60, 14, 0, [4, 4, 1], ['analysis'], { after: [1] }],
      ['Slides and rehearsal', 'todo', 60, 90, 10, 0, [4, 4, 1], ['speaking'], { after: [2] }],
    ],
  },
  {
    name: 'Half Marathon Training',
    description: '12-week plan to run a sub-2-hour half marathon.',
    category: 'Personal',
    status: 'active',
    priority: 'low',
    start: -28,
    end: 56,
    color: '#d6409f',
    tags: ['health', 'running'],
    notes: 'Long run on Sundays, intervals Tuesday, easy run Thursday.',
    rows: [
      ['Weeks 1–4: base building', 'done', -28, -1, 12, 13, [3, 3, 3], ['training']],
      ['Weeks 5–8: tempo and intervals', 'in_progress', 0, 27, 14, 1.5, [3, 3, 3], ['training'], { progress: 10, after: [0] }],
      ['Weeks 9–12: peak and taper', 'todo', 28, 55, 14, 0, [3, 3, 2], ['training'], { after: [1] }],
      ['Race day', 'todo', 56, 56, 2.5, 0, [4, 3, 1], ['race'], { milestone: true, after: [2] }],
      ['Sunday long run', 'todo', 1, 1, 1.5, 0, [3, 3, 4], ['training'], { recurrence: { frequency: 'weekly', interval: 1, until: null } }],
    ],
  },
];

export async function seedSampleData(): Promise<void> {
  const rand = mulberry32(42);
  const today = startOfDay(new Date());
  const day = (n: number) => toISODate(addDays(today, n));
  const projects: Project[] = [];
  const tasks: Task[] = [];
  const entries: TimeEntry[] = [];

  for (const spec of SPECS) {
    const project = newProject({
      name: spec.name,
      description: spec.description,
      category: spec.category,
      status: spec.status,
      priority: spec.priority,
      owner: OWNER,
      startDate: day(spec.start),
      endDate: day(spec.end),
      budget: null,
      notes: spec.notes,
      tags: spec.tags,
      color: spec.color,
      createdAt: addDays(today, spec.start - 3).toISOString(),
    });
    projects.push(project);
    const local: Task[] = [];
    spec.rows.forEach((row, i) => {
      const [title, status, start, due, est, actual, [importance, impact, urgency], tags, extra = {}] = row;
      const { after = [], ...rest } = extra;
      const completedOffset = Math.min(-0.2, due + Math.round((rand() - 0.6) * 4));
      const task = newTask({
        title,
        description: '',
        status,
        projectId: project.id,
        importance,
        impact,
        urgency,
        startDate: day(start),
        dueDate: day(due),
        estimatedHours: est,
        actualHours: actual,
        tags,
        owner: OWNER,
        progress: status === 'done' ? 100 : status === 'review' ? 85 : status === 'in_progress' ? 40 : 0,
        order: i,
        dependencies: after.map((j) => local[j].id),
        // Future work was planned when the project was set up; nothing is created in the future.
        createdAt: addDays(today, Math.min(start - 4 - Math.floor(rand() * 4), Math.max(spec.start - 3, -30) + Math.floor(rand() * 10), -1)).toISOString(),
        completedAt: status === 'done' ? addHours(addDays(today, completedOffset), 9 + Math.floor(rand() * 8)).toISOString() : null,
        ...rest,
      });
      local.push(task);

      // Spread tracked time across the task's active window (up to today).
      let remaining = Math.round(actual * 60);
      const lastDay = Math.min(status === 'done' ? due : 0, 0);
      const span = Math.max(1, lastDay - start);
      while (remaining > 0) {
        const minutes = Math.min(remaining, 30 + Math.floor(rand() * 4) * 30);
        const offset = start + Math.floor(rand() * span);
        const begin = addHours(addDays(today, Math.min(offset, 0)), 8 + Math.floor(rand() * 10));
        entries.push({
          id: uid(),
          taskId: task.id,
          projectId: project.id,
          start: begin.toISOString(),
          end: new Date(begin.getTime() + minutes * 60000).toISOString(),
          minutes,
          source: rand() < 0.35 ? 'pomodoro' : 'timer',
          note: '',
        });
        remaining -= minutes;
      }
    });
    tasks.push(...local);
  }

  // A few unassigned personal tasks.
  tasks.push(
    newTask({ title: 'Renew professional body membership', projectId: null, dueDate: day(5), importance: 4, impact: 3, urgency: 3, estimatedHours: 0.5, tags: ['admin'], owner: OWNER }),
    newTask({ title: 'Update CV and LinkedIn with diploma progress', projectId: null, dueDate: day(12), importance: 3, impact: 4, urgency: 2, estimatedHours: 2, tags: ['career'], owner: OWNER }),
    newTask({ title: 'Book annual leave for exam study week', projectId: null, dueDate: day(-2), importance: 4, impact: 4, urgency: 5, estimatedHours: 0.25, tags: ['admin'], owner: OWNER, inSprint: true }),
  );

  const byName = (n: string) => projects.find((p) => p.name.startsWith(n))!.id;
  const goals: Goal[] = [
    newGoal({
      title: 'Become an AI + Actuarial Leader',
      description: 'Combine actuarial expertise with modern AI engineering to lead AI-driven pricing and risk work.',
      category: 'Career',
      targetDate: day(540),
      color: '#5b5bd6',
      projectIds: [byName('Postgraduate Diploma'), byName('Deep Learning'), byName('RAG'), byName('LLM'), byName('Actuarial Pricing')],
    }),
    newGoal({
      title: 'Qualify as a Fellow Actuary',
      description: 'Pass the remaining core and specialist exams.',
      category: 'Certification',
      targetDate: day(730),
      color: '#f76b15',
      projectIds: [byName('IFoA CS2'), byName('Azure AI')],
    }),
    newGoal({
      title: 'Lead a pricing analytics team by 2028',
      description: 'Build leadership, communication and industry profile.',
      category: 'Professional Development',
      targetDate: day(600),
      color: '#2b9a66',
      projectIds: [byName('Leadership'), byName('Conference Talk')],
    }),
    newGoal({
      title: 'Stay healthy and balanced',
      description: 'Protect energy for long-term goals.',
      category: 'Personal',
      targetDate: day(180),
      color: '#d6409f',
      projectIds: [byName('Half Marathon')],
    }),
  ];

  const pricing = byName('Actuarial Pricing');
  const notes: Note[] = [
    newNote({
      title: 'Pricing engine: design decisions',
      type: 'project',
      projectId: pricing,
      pinned: true,
      tags: ['architecture'],
      content: `# Pricing engine design decisions

## Context
Replace the spreadsheet rater for the **motor book** with a tested Python engine.

## Decisions
1. GLM (Tweedie) remains the base rate; GBM provides a capped uplift (±15%).
2. Rating factors live in versioned YAML, editable through the analyst UI.
3. Every rate change produces an *impact report* by segment.

## Checklist before governance
- [x] Data lineage documented
- [x] Architecture review passed
- [ ] Regression tests within 0.5% of legacy rates
- [ ] Model card and limitations section

\`\`\`python
def premium(base_rate, factors, uplift):
    rate = base_rate
    for f in factors:
        rate *= f
    return rate * min(max(uplift, 0.85), 1.15)
\`\`\`

Reference: [Tweedie distribution](https://en.wikipedia.org/wiki/Tweedie_distribution)
`,
    }),
    newNote({
      title: 'Transformers: key ideas',
      type: 'project',
      projectId: byName('Postgraduate Diploma'),
      tags: ['nlp', 'study'],
      content: `# Transformers: key ideas

- **Self-attention**: each token attends to every other token.
- **Multi-head**: several attention patterns in parallel.
- **Positional encoding** injects order information.

> Attention(Q, K, V) = softmax(QKᵀ / √dₖ) V

## To practise
- [x] Implement scaled dot-product attention in NumPy
- [ ] Fine-tune a small model on claims descriptions
`,
    }),
    newNote({
      title: 'CS2 formula sheet: survival models',
      type: 'project',
      projectId: byName('IFoA CS2'),
      tags: ['exam', 'formulas'],
      content: `# Survival models: formulas

| Quantity | Formula |
|---|---|
| Survival | S(t) = P(T > t) |
| Hazard | μ(t) = f(t) / S(t) |
| Kaplan–Meier | Ŝ(t) = Π (1 − dⱼ / nⱼ) |

- [ ] Memorise Greenwood's formula
- [ ] Practise Cox regression questions
`,
    }),
    newNote({
      title: 'Weekly reflection',
      type: 'personal',
      pinned: true,
      tags: ['reflection'],
      content: `# Weekly reflection

**Wins**
- Rate change calculator demo landed well with the pricing team.

**What slowed me down**
- Context switching between study and delivery on Tuesdays.

**Next week**
- [ ] Protect two 90-minute deep-work blocks
- [ ] Finish CNN course week 2
`,
    }),
    newNote({
      title: 'Career plan 2026–2028',
      type: 'personal',
      tags: ['career'],
      content: `# Career plan

1. **2026**: finish AI diploma, pass CS2, ship pricing engine.
2. **2027**: lead the ML pricing workstream; speak at a conference.
3. **2028**: lead a pricing analytics team.

Mentor feedback: *"Show influence beyond your own deliverables."*
`,
    }),
  ];

  await db.transaction('rw', [db.projects, db.tasks, db.goals, db.notes, db.timeEntries], async () => {
    await db.projects.bulkPut(projects);
    await db.tasks.bulkPut(spreadPriorities(tasks));
    await db.goals.bulkPut(goals);
    await db.notes.bulkPut(notes);
    await db.timeEntries.bulkPut(entries);
  });
}

/**
 * Sample priorities: a realistic spread (about 10% Critical, 25% High, 45% Medium, 20% Low) ranked
 * by how important, impactful and urgent each sample task is, so the sample shows what a priority
 * list that separates work looks like.
 */
function spreadPriorities(tasks: Task[]): Task[] {
  const ranked = [...tasks].sort((a, b) => b.importance * b.impact * b.urgency - a.importance * a.impact * a.urgency);
  const n = ranked.length;
  const band = new Map(ranked.map((t, i) => [t.id, i < n * 0.1 ? 'critical' : i < n * 0.35 ? 'high' : i < n * 0.8 ? 'medium' : 'low'] as const));
  return tasks.map((t) => (t.priorityOverride ? t : { ...t, priority: band.get(t.id) ?? 'medium', priorityOverride: true }));
}
