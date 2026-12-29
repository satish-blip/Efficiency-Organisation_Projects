/**
 * Domain model for SS. Every entity is persisted in IndexedDB (see `db/database.ts`).
 * Dates without time are stored as ISO `yyyy-MM-dd` strings; timestamps as full ISO strings.
 */

import type { ExternalCalendar, ExternalEvent } from './external';
import type { StoredFlow } from './flows';
import type { FinanceRow } from './finance';
import type { KeyringRow, LoginRow } from './vault';
import type { ActiveRoutineConfig, CustomRoutine } from '@/lib/routines';
import type { Feedback, Meeting, Person, ProjectTeam, ReportingLine, TaskRaci, TeamUnit } from './team';
import type { Activity, Meal, MyFood } from './wellness';

export type ID = string;
export type ISODate = string;
export type ISODateTime = string;

export const PROJECT_STATUSES = [
  'not_started',
  'planning',
  'active',
  'blocked',
  'waiting',
  'on_hold',
  'completed',
  'cancelled',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_CATEGORIES = [
  'Work',
  'AI/ML Learning',
  'Certification',
  'Professional Development',
  'Software',
  'Research',
  'Career',
  'Personal',
] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const NOTE_TYPES = ['project', 'goal', 'task', 'person', 'personal'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

/** A 1–5 rating used by the smart prioritisation formula. */
export type Rating = 1 | 2 | 3 | 4 | 5;

export const PROJECT_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type ProjectFrequency = (typeof PROJECT_FREQUENCIES)[number];

/**
 * A repeating project. Only the newest project of a series carries this; when its next period
 * starts, SS creates the next project (named `baseName · period`) with the tasks copied and
 * their dates moved forward one period, then hands the schedule over to it.
 */
export interface ProjectRecurrence {
  frequency: ProjectFrequency;
  /** Name without the period label, e.g. "Monthly reporting". */
  baseName: string;
  /** Start date of the first period. Later periods are counted from here so dates never drift. */
  anchorDate: ISODate;
  /** Which period this project is: 0 for the first, 1 for the next, and so on. */
  occurrence: number;
  /** Create the next project this many days before its period starts. */
  leadDays: number;
  /** Stop repeating after this date (no period starts later than it). */
  until: ISODate | null;
}

export interface Project {
  id: ID;
  name: string;
  description: string;
  category: ProjectCategory;
  priority: Priority;
  status: ProjectStatus;
  owner: string;
  startDate: ISODate | null;
  endDate: ISODate | null;
  /** 'auto' derives progress from task completion; 'manual' uses `progress`. */
  progressMode: 'auto' | 'manual';
  progress: number;
  /** Optional numerator/denominator when progress was entered as a fraction (e.g. 20/100 pages). */
  progressCurrent?: number | null;
  progressTarget?: number | null;
  budget: number | null;
  notes: string;
  tags: string[];
  color: string;
  /** Optional parent project when nested as a sub-project in the Planner hierarchy. */
  parentProjectId?: ID | null;
  /** Set on the newest project of a repeating series (absent on older data). */
  recurrence?: ProjectRecurrence | null;
  /** Shared by every project of a repeating series. */
  seriesId?: ID | null;
  /** Projects this one starts after (finish-to-start). Moving one of them moves this one too. */
  dependsOn?: ID[];
  /** When to show a reminder notification, local "yyyy-MM-ddTHH:mm" (absent on older data). */
  reminderAt?: string | null;
  /** Team mode: set when this is a team project (accountability, Team OS fields). */
  team?: ProjectTeam | null;
  /** Actual timestamp when the project was marked completed. */
  completedAt?: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Attachment {
  id: ID;
  name: string;
  /** MIME type for files; 'link' for URL attachments. */
  type: string;
  size: number;
  /** data: URL for embedded files, http(s) URL for links. */
  url: string;
}

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
export interface Recurrence {
  frequency: RecurrenceFrequency;
  interval: number;
  until: ISODate | null;
}

export interface Task {
  id: ID;
  title: string;
  description: string;
  status: TaskStatus;
  projectId: ID | null;
  /** A task that belongs straight to a goal, with no project (a book for a reading goal). */
  goalId?: ID | null;
  /**
   * The dates came from the task's project (start and end) or goal (target date) and still follow
   * them when those move. Set when the task joins a project or goal without dates of its own;
   * cleared as soon as its dates are changed by hand.
   */
  datesFromParent?: boolean;
  /** Smart prioritisation inputs (Priority Score = importance × impact × urgency). */
  importance: Rating;
  impact: Rating;
  urgency: Rating;
  /** When true, `priority` was set by hand and is not recalculated from the score. */
  priorityOverride: boolean;
  priority: Priority;
  startDate: ISODate | null;
  dueDate: ISODate | null;
  dependencies: ID[];
  notes: string;
  tags: string[];
  estimatedHours: number;
  actualHours: number;
  attachments: Attachment[];
  progress: number;
  /** Optional numerator/denominator when progress was entered as a fraction (e.g. 20/100 pages). */
  progressCurrent?: number | null;
  progressTarget?: number | null;
  owner: string;
  milestone: boolean;
  /** Part of the current sprint (shown in Focus mode). */
  inSprint: boolean;
  recurrence: Recurrence | null;
  /** On the next repeat of a recurring task: the finished task it follows. */
  repeatOf?: ID | null;
  /** Time slot on My day, as local "yyyy-MM-ddTHH:mm" (absent on older data). */
  scheduledAt?: string | null;
  /** Length of that slot in minutes. Kept apart from the effort estimate, so planning a long task in a short block leaves its estimate alone. */
  scheduledMinutes?: number | null;
  /** When to show a reminder notification, local "yyyy-MM-ddTHH:mm" (absent on older data). */
  reminderAt?: string | null;
  /** Team mode: the person doing the task (Responsible). Empty means you. */
  assigneeId?: ID | null;
  /** Team mode: Accountable override, Consulted and Informed. */
  raci?: TaskRaci | null;
  /** Team OS status when it has no exact SS match (blocked, waiting). */
  teamosStatus?: string | null;
  /** Optional custom colour override (inherits from project/goal category when unset). */
  color?: string | null;
  /** Inline checklist subtasks that auto-sync task progress. */
  subtasks?: { id: ID; title: string; done: boolean }[];
  /** Sort order inside a Kanban column. */
  order: number;
  completedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Goal {
  id: ID;
  title: string;
  description: string;
  category: ProjectCategory;
  targetDate: ISODate | null;
  /** When the goal began (optional; shown on the Timeline). */
  startDate?: ISODate | null;
  /** A lifelong goal with no end date, such as reading: targetDate stays empty. */
  ongoing?: boolean;
  projectIds: ID[];
  color: string;
  /** Custom display order on the Goals page (optional; older goals sort by creation date). */
  order?: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Note {
  id: ID;
  title: string;
  /** Markdown source (supports GFM checklists, code blocks, images and links). */
  content: string;
  type: NoteType;
  projectId: ID | null;
  /** A note about a goal (primary link). */
  goalId?: ID | null;
  /** A note about a person on the team (primary link). */
  personId?: ID | null;
  taskId: ID | null;
  /** Many-to-many links: a note can connect to any combination of projects, goals, tasks, people, and teams. */
  projectIds?: ID[];
  goalIds?: ID[];
  taskIds?: ID[];
  personIds?: ID[];
  teamUnitIds?: ID[];
  tags: string[];
  pinned: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TimeEntry {
  id: ID;
  taskId: ID | null;
  projectId: ID | null;
  start: ISODateTime;
  end: ISODateTime;
  minutes: number;
  source: 'timer' | 'pomodoro' | 'manual';
  note: string;
}

export type TaskSortKey =
  | 'priority'
  | 'deadline'
  | 'risk'
  | 'progress'
  | 'project'
  | 'estimated'
  | 'actual'
  | 'created'
  | 'title';

export interface TaskFilter {
  search: string;
  statuses: TaskStatus[];
  priorities: Priority[];
  projectIds: ID[];
  goalIds?: ID[];
  categories: ProjectCategory[];
  tags: string[];
  owners: string[];
  dateFrom: ISODate | null;
  dateTo: ISODate | null;
  minProgress: number;
  maxProgress: number;
}

export interface TaskSort {
  key: TaskSortKey;
  direction: 'asc' | 'desc';
}

export interface SavedView {
  id: ID;
  name: string;
  filter: TaskFilter;
  sort: TaskSort;
  createdAt: ISODateTime;
}

/** Out-of-line binary/image blob stored in Dexie v3 `blobs` table. */
export interface StoredBlob {
  id: ID;
  mime: string;
  size: number;
  data: string;
  createdAt: ISODateTime;
}

/** Full export format used by JSON backup and restore. */
export interface BackupFile {
  app: 'orbit';
  schemaVersion: number;
  exportedAt: ISODateTime;
  projects: Project[];
  tasks: Task[];
  goals: Goal[];
  notes: Note[];
  timeEntries: TimeEntry[];
  savedViews: SavedView[];
  /** Out-of-line binary blobs (added in schemaVersion 3; absent in older backups). */
  blobs?: StoredBlob[];
  /** Team mode and Wellness tables (absent in older backups). */
  people?: Person[];
  teamUnits?: TeamUnit[];
  reportingLines?: ReportingLine[];
  feedback?: Feedback[];
  meetings?: Meeting[];
  meals?: Meal[];
  activities?: Activity[];
  foods?: MyFood[];
  /** Imported .ics calendars (added in schemaVersion 4; absent in older backups). */
  externalCalendars?: ExternalCalendar[];
  externalEvents?: ExternalEvent[];
  /** Flowcharts (added in schemaVersion 5; absent in older backups). */
  flows?: StoredFlow[];
  /** Vaults and saved logins, encrypted (added in schemaVersion 6; absent in older backups). */
  keyring?: KeyringRow[];
  logins?: LoginRow[];
  /** Finances, encrypted (added in schemaVersion 7; absent in older backups). */
  finance?: FinanceRow[];
  /** Personal content kept with the settings rather than in a table (absent before 2.4.0). */
  preferences?: BackupPreferences;
}

/** Things the person made or collected that live in settings, so a restore brings them back too. */
export interface BackupPreferences {
  customRoutines?: CustomRoutine[];
  wisdomFavorites?: string[];
  activeRoutine?: ActiveRoutineConfig | null;
  routineCheckins?: Record<string, string[]>;
}
