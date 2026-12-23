/**
 * Team mode data. Field names follow Team OS (team-management-system/web) on purpose, so a team
 * moves between the two apps without conversion: SS can import a Team OS backup, change it and
 * export it back. Team OS is not an HR system and neither is this: no IDs, pay or contact details.
 */
import type { ID, ISODate } from './models';

export interface TeamUnit {
  id: ID;
  name: string;
  description?: string;
  parent_team_id?: ID | null;
}

export interface Person {
  id: ID;
  name: string;
  job_title: string;
  manager_id: ID | null;
  team_id: ID | null;
  skills: string[];
  responsibilities: string;
  notes: string;
  /** Weekly available capacity in hours for workload/utilization reports (default 40). */
  weeklyCapacityHours?: number;
}

export const RELATIONSHIPS = { dotted: 'Dotted line', functional: 'Functional', project: 'Project' } as const;
export type Relationship = keyof typeof RELATIONSHIPS;

/** A second (matrix) manager. The main line is Person.manager_id. */
export interface ReportingLine {
  id: ID;
  employee_id: ID;
  manager_id: ID;
  relationship_type: Relationship;
}

export const FEEDBACK_TYPES = { manager: 'Manager', project: 'Project', peer: 'Peer', development: 'Development', coaching: 'Coaching' } as const;
export type FeedbackType = keyof typeof FEEDBACK_TYPES;
export const FOLLOW_UP = { none: 'None', open: 'Open', in_progress: 'In progress', done: 'Done' } as const;
export type FollowUpStatus = keyof typeof FOLLOW_UP;

export interface Feedback {
  id: ID;
  date: ISODate;
  employee_id: ID;
  reviewer_id: ID | null;
  feedback_type: FeedbackType;
  comments: string;
  rating: number | null;
  follow_up_actions: string;
  follow_up_status: FollowUpStatus;
  project_id: ID | null;
  /** Optional goal link. */
  goal_id?: ID | null;
  /** Sundial task made from the follow-up action. */
  taskId?: ID | null;
  /** That task was deleted on purpose, so it is not made again. */
  taskDeleted?: boolean;
}

export const MEETING_TYPES = { one_on_one: '1:1', project_review: 'Project review', team_meeting: 'Team meeting', coaching: 'Coaching' } as const;
export type MeetingType = keyof typeof MEETING_TYPES;

export interface ActionItem {
  description: string;
  owner_id: ID | null;
  due_date: ISODate | null;
  done: boolean;
  /** Sundial task made from this action item. */
  taskId?: ID | null;
  /** That task was deleted on purpose, so it is not made again. */
  taskDeleted?: boolean;
}

export interface Meeting {
  id: ID;
  date: ISODate;
  meeting_type: MeetingType;
  title: string;
  project_id: ID | null;
  /** Optional goal link. */
  goal_id?: ID | null;
  attendee_ids: ID[];
  notes: string;
  decisions: string;
  action_items: ActionItem[];
}

/** Accountability for a task beyond its assignee (who is Responsible). */
export interface TaskRaci {
  /** Overrides the project's Accountable person for this task. */
  accountableId?: ID | null;
  consulted?: ID[];
  informed?: ID[];
}

/** Present on a project only when it is a team project. */
export interface ProjectTeam {
  accountableId: ID | null;
  consulted: ID[];
  informed: ID[];
  /** Team units (departments/squads) assigned to this project. */
  unitIds?: ID[];
  /** Team OS fields kept so the project goes back to Team OS unchanged. */
  client?: string;
  members?: { employee_id: ID; role?: string; allocation_pct?: number }[];
  milestones?: { name: string; due_date: ISODate | null; status: string }[];
  /** Team OS status when it has no exact SS match. */
  teamosStatus?: string;
}
