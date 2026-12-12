export type Role = "admin" | "manager" | "employee";
export type ProjectStatus = "not_started" | "in_progress" | "on_hold" | "completed";
export type TaskStatus = "not_started" | "in_progress" | "blocked" | "waiting" | "completed";
export type Priority = "low" | "medium" | "high" | "critical";
export type FeedbackType = "manager" | "project" | "peer" | "development" | "coaching";
export type MeetingType = "one_on_one" | "project_review" | "team_meeting" | "coaching";
export type FollowUpStatus = "none" | "open" | "in_progress" | "done";
export type Health = "green" | "amber" | "red";

export interface User { id: number; username: string; display_name: string | null; role: Role; employee_id: number | null; is_active: boolean; last_login_at?: string | null; microsoft_linked?: boolean }
export interface Me { user: User; employee: { id: number; name: string; job_title: string | null } | null; microsoft_enabled: boolean }
export interface Team { id: number; name: string; description: string | null; parent_team_id: number | null; member_count: number }
export interface Employee {
  id: number; name: string; job_title: string | null; manager_id: number | null; manager_name: string | null;
  team_id: number | null; team_name: string | null; skills: string[]; responsibilities: string | null; notes: string | null;
  direct_report_count: number; version: number;
}
export interface Brief { id: number; name: string; job_title?: string | null }
export interface Task {
  id: number; name: string; description: string | null; assignee_id: number | null; assignee_name: string | null;
  project_id: number | null; project_name: string | null; priority: Priority; due_date: string | null; progress: number;
  status: TaskStatus; completed_at: string | null; is_overdue: boolean; version: number;
}
export interface Project {
  id: number; name: string; client: string | null; description: string | null; start_date: string | null; end_date: string | null;
  status: ProjectStatus; priority: Priority; project_manager_id: number | null; project_manager_name: string | null;
  member_count: number; open_tasks: number; progress: number; health: Health; health_reasons: string[]; version: number;
  overdue_tasks?: number; blocked_tasks?: number; schedule_gap?: number;
}
export interface Member { id: number; project_id: number; employee_id: number; employee_name: string | null; role: string | null; allocation_pct: number; start_date: string | null; end_date: string | null }
export interface Milestone { id: number; project_id: number; name: string; due_date: string | null; status: "pending" | "done" | "missed" }
export interface Deliverable { id: number; project_id: number; name: string; due_date: string | null; milestone_id: number | null; owner_id: number | null; done: boolean }
export interface ProjectDetail extends Project { members: Member[]; milestones: Milestone[]; deliverables: Deliverable[] }
export interface Feedback {
  id: number; date: string; employee_id: number; employee_name: string | null; reviewer_id: number | null; reviewer_name: string | null;
  feedback_type: FeedbackType; comments: string; rating: number | null; follow_up_actions: string | null; follow_up_status: FollowUpStatus;
  project_id: number | null; meeting_id: number | null; version: number;
}
export interface ActionItem { id?: number; description: string; owner_id: number | null; due_date: string | null; done: boolean }
export interface Meeting {
  id: number; date: string; meeting_type: MeetingType; title: string; notes: string | null; decisions: string | null;
  project_id: number | null; project_name: string | null; attendee_ids: number[]; attendee_names: string[];
  action_items: ActionItem[]; feedback_ids: number[]; version: number;
}
export interface Workload {
  employee_id: number; name: string; job_title: string | null; team: string | null; manager_id: number | null;
  allocation_pct: number; available_pct: number; active_projects: number; open_tasks: number; overdue_tasks: number;
  blocked_tasks: number; due_this_week: number; task_points: number; status: "overloaded" | "balanced" | "available";
}
export interface GraphNode {
  id: number; name: string; job_title: string | null; manager_id: number | null; team_id: number | null; team: string | null;
  direct_reports: number; workload_status: Workload["status"] | null; allocation_pct: number | null; open_tasks: number | null;
}
export interface GraphEdge { source: number; target: number; type: "primary" | "dotted" | "functional" | "project"; id?: number }
