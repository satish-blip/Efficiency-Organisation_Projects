/**
 * Project templates. Each task is scheduled relative to the project start date; `after` lists
 * indexes of earlier tasks it depends on.
 */
import { addDays } from 'date-fns';
import type { Project, ProjectCategory, Rating, Task } from '@/types/models';
import { newProject, newTask } from '@/db/repository';
import { toISODate } from './utils';

export interface TemplateTask {
  title: string;
  start: number;
  days: number;
  hours: number;
  importance?: Rating;
  impact?: Rating;
  milestone?: boolean;
  after?: number[];
  tags?: string[];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  icon: 'brain' | 'award' | 'code' | 'flask' | 'briefcase' | 'target';
  category: ProjectCategory;
  description: string;
  tags: string[];
  tasks: TemplateTask[];
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'ai-learning',
    name: 'AI Learning Project',
    icon: 'brain',
    category: 'AI/ML Learning',
    description: 'Structured path from fundamentals to a portfolio project, with spaced review.',
    tags: ['ai', 'learning'],
    tasks: [
      { title: 'Define learning outcomes and success criteria', start: 0, days: 2, hours: 2, importance: 4 },
      { title: 'Curate course, book and paper list', start: 1, days: 3, hours: 3, after: [0] },
      { title: 'Module 1: core concepts and maths refresher', start: 3, days: 10, hours: 12, after: [1] },
      { title: 'Module 2: hands-on notebooks', start: 12, days: 12, hours: 15, after: [2] },
      { title: 'Mid-point self-assessment', start: 24, days: 1, hours: 2, milestone: true, after: [3] },
      { title: 'Build a portfolio project', start: 25, days: 18, hours: 25, importance: 5, impact: 5, after: [4] },
      { title: 'Write up and publish learnings', start: 43, days: 4, hours: 5, after: [5] },
      { title: 'Course complete', start: 47, days: 1, hours: 0, milestone: true, after: [6] },
    ],
  },
  {
    id: 'certification',
    name: 'Certification Study Plan',
    icon: 'award',
    category: 'Certification',
    description: 'Syllabus coverage, practice papers and revision leading to exam day.',
    tags: ['certification', 'exam'],
    tasks: [
      { title: 'Book exam and download syllabus', start: 0, days: 1, hours: 1, importance: 5 },
      { title: 'Build study timetable', start: 1, days: 2, hours: 2, after: [0] },
      { title: 'Study syllabus part A', start: 3, days: 21, hours: 30, after: [1] },
      { title: 'Study syllabus part B', start: 24, days: 21, hours: 30, after: [2] },
      { title: 'Practice paper 1 (timed)', start: 45, days: 2, hours: 4, after: [3] },
      { title: 'Review weak areas', start: 47, days: 7, hours: 10, after: [4] },
      { title: 'Practice paper 2 (timed)', start: 54, days: 2, hours: 4, after: [5] },
      { title: 'Final revision week', start: 56, days: 6, hours: 15, importance: 5, impact: 5, after: [6] },
      { title: 'Exam day', start: 62, days: 1, hours: 4, milestone: true, after: [7] },
    ],
  },
  {
    id: 'software',
    name: 'Software Development Project',
    icon: 'code',
    category: 'Software',
    description: 'Discovery to release with design, build, test and launch phases.',
    tags: ['software', 'delivery'],
    tasks: [
      { title: 'Requirements and user stories', start: 0, days: 5, hours: 8, importance: 5 },
      { title: 'Architecture and technical design', start: 5, days: 5, hours: 10, after: [0] },
      { title: 'Design sign-off', start: 10, days: 1, hours: 1, milestone: true, after: [1] },
      { title: 'Set up repository, CI and environments', start: 10, days: 3, hours: 6, after: [2] },
      { title: 'Build core features', start: 13, days: 20, hours: 60, importance: 5, impact: 5, after: [3] },
      { title: 'Write automated tests', start: 20, days: 15, hours: 20, after: [3] },
      { title: 'User acceptance testing', start: 35, days: 5, hours: 10, after: [4, 5] },
      { title: 'Documentation and runbook', start: 35, days: 5, hours: 6, after: [4] },
      { title: 'Production release', start: 41, days: 1, hours: 4, milestone: true, after: [6, 7] },
    ],
  },
  {
    id: 'research',
    name: 'Research Project',
    icon: 'flask',
    category: 'Research',
    description: 'Question, literature review, method, experiments and write-up.',
    tags: ['research'],
    tasks: [
      { title: 'Frame research question and hypotheses', start: 0, days: 3, hours: 4, importance: 5 },
      { title: 'Literature review', start: 3, days: 14, hours: 20, after: [0] },
      { title: 'Design methodology and data plan', start: 17, days: 5, hours: 8, after: [1] },
      { title: 'Collect and clean data', start: 22, days: 10, hours: 16, after: [2] },
      { title: 'Run experiments and analysis', start: 32, days: 14, hours: 24, importance: 5, impact: 5, after: [3] },
      { title: 'Draft paper', start: 46, days: 10, hours: 18, after: [4] },
      { title: 'Peer review and revisions', start: 56, days: 7, hours: 8, after: [5] },
      { title: 'Submit / publish', start: 63, days: 1, hours: 2, milestone: true, after: [6] },
    ],
  },
  {
    id: 'business',
    name: 'Business Initiative',
    icon: 'briefcase',
    category: 'Work',
    description: 'Business case, stakeholder alignment, pilot and rollout.',
    tags: ['business', 'initiative'],
    tasks: [
      { title: 'Problem statement and business case', start: 0, days: 5, hours: 8, importance: 5, impact: 5 },
      { title: 'Stakeholder mapping and interviews', start: 3, days: 7, hours: 10 },
      { title: 'Sponsor approval', start: 10, days: 1, hours: 1, milestone: true, after: [0, 1] },
      { title: 'Pilot plan and KPIs', start: 11, days: 4, hours: 6, after: [2] },
      { title: 'Run pilot', start: 15, days: 21, hours: 30, after: [3] },
      { title: 'Evaluate results and recommendations', start: 36, days: 5, hours: 8, after: [4] },
      { title: 'Rollout decision', start: 41, days: 1, hours: 1, milestone: true, after: [5] },
    ],
  },
  {
    id: 'personal-goal',
    name: 'Personal Goal',
    icon: 'target',
    category: 'Personal',
    description: 'Turn a personal ambition into weekly habits and checkpoints.',
    tags: ['personal'],
    tasks: [
      { title: 'Define the goal and why it matters', start: 0, days: 1, hours: 1, importance: 4 },
      { title: 'Break into monthly milestones', start: 1, days: 2, hours: 1, after: [0] },
      { title: 'Weekly habit: first month', start: 3, days: 28, hours: 8, after: [1] },
      { title: '30-day check-in', start: 31, days: 1, hours: 1, milestone: true, after: [2] },
      { title: 'Weekly habit: second month', start: 32, days: 28, hours: 8, after: [3] },
      { title: 'Goal achieved', start: 60, days: 1, hours: 0, milestone: true, after: [4] },
    ],
  },
];

/** Instantiate a template: returns the project and its scheduled, linked tasks. */
export function instantiateTemplate(tpl: ProjectTemplate, overrides: Partial<Project>, startDate: Date): { project: Project; tasks: Task[] } {
  const end = Math.max(...tpl.tasks.map((t) => t.start + t.days));
  const project = newProject({
    name: tpl.name,
    description: tpl.description,
    category: tpl.category,
    tags: tpl.tags,
    status: 'planning',
    startDate: toISODate(startDate),
    endDate: toISODate(addDays(startDate, end)),
    ...overrides,
  });
  const tasks: Task[] = [];
  tpl.tasks.forEach((tt, i) => {
    tasks.push(
      newTask({
        title: tt.title,
        projectId: project.id,
        startDate: toISODate(addDays(startDate, tt.start)),
        dueDate: toISODate(addDays(startDate, tt.start + Math.max(0, tt.days - 1))),
        estimatedHours: tt.hours,
        importance: tt.importance ?? 3,
        impact: tt.impact ?? 3,
        urgency: 2,
        milestone: !!tt.milestone,
        dependencies: (tt.after ?? []).map((j) => tasks[j].id),
        tags: tt.tags ?? [],
        order: i,
      }),
    );
  });
  return { project, tasks };
}
