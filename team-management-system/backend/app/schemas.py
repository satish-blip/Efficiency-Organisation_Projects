"""Pydantic request/response schemas."""
from __future__ import annotations

from datetime import date as DateT
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import (
    FeedbackType,
    FollowUpStatus,
    MeetingType,
    MilestoneStatus,
    Priority,
    ProjectStatus,
    RelationshipType,
    Role,
    TaskStatus,
)


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def _strip(v):
    return v.strip() if isinstance(v, str) else v


# --------------------------------------------------------------------------- auth & users
class LoginIn(BaseModel):
    username: str
    password: str


class UserOut(ORM):
    id: int
    username: str
    display_name: str | None
    role: Role
    employee_id: int | None
    is_active: bool
    last_login_at: datetime | None = None
    microsoft_linked: bool = False

    @model_validator(mode="before")
    @classmethod
    def _ms(cls, v):
        if hasattr(v, "microsoft_oid"):
            return {**{k: getattr(v, k) for k in ("id", "username", "display_name", "role", "employee_id",
                                                   "is_active", "last_login_at")},
                    "microsoft_linked": bool(v.microsoft_oid)}
        return v


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=160)
    display_name: str | None = None
    password: str | None = None
    role: Role = Role.employee
    employee_id: int | None = None


class UserUpdate(BaseModel):
    display_name: str | None = None
    password: str | None = None
    role: Role | None = None
    employee_id: int | None = None
    is_active: bool | None = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


# --------------------------------------------------------------------------- directory
class TeamIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = None
    parent_team_id: int | None = None
    _s = field_validator("name")(_strip)


class TeamOut(ORM):
    id: int
    name: str
    description: str | None
    parent_team_id: int | None
    member_count: int = 0


class EmployeeBase(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    job_title: str | None = Field(default=None, max_length=160)
    manager_id: int | None = None
    team_id: int | None = None
    skills: list[str] = []
    responsibilities: str | None = None
    notes: str | None = None
    _s = field_validator("name", "job_title")(_strip)

    @field_validator("skills")
    @classmethod
    def _skills(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for s in v:
            s = s.strip()
            if s and s.lower() not in {x.lower() for x in out}:
                out.append(s[:80])
        return out


class EmployeeCreate(EmployeeBase):
    pass


class EmployeeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    job_title: str | None = None
    manager_id: int | None = None
    team_id: int | None = None
    skills: list[str] | None = None
    responsibilities: str | None = None
    notes: str | None = None


class EmployeeBrief(ORM):
    id: int
    name: str
    job_title: str | None


class EmployeeOut(ORM):
    id: int
    name: str
    job_title: str | None
    manager_id: int | None
    manager_name: str | None = None
    team_id: int | None
    team_name: str | None = None
    skills: list[str]
    responsibilities: str | None
    notes: str | None
    direct_report_count: int = 0
    version: int
    updated_at: datetime | None = None


class ReportingLineIn(BaseModel):
    employee_id: int
    manager_id: int
    relationship_type: RelationshipType = RelationshipType.dotted
    note: str | None = None


class ReportingLineOut(ORM):
    id: int
    employee_id: int
    manager_id: int
    relationship_type: RelationshipType
    note: str | None


class ManagerChange(BaseModel):
    manager_id: int | None


# --------------------------------------------------------------------------- projects
class MemberIn(BaseModel):
    employee_id: int
    role: str | None = None
    allocation_pct: int = Field(default=0, ge=0, le=100)
    start_date: DateT | None = None
    end_date: DateT | None = None


class MemberOut(ORM):
    id: int
    project_id: int
    employee_id: int
    employee_name: str | None = None
    role: str | None
    allocation_pct: int
    start_date: DateT | None
    end_date: DateT | None


class MilestoneIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    due_date: DateT | None = None
    status: MilestoneStatus = MilestoneStatus.pending


class MilestoneOut(ORM):
    id: int
    project_id: int
    name: str
    due_date: DateT | None
    status: MilestoneStatus


class DeliverableIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    due_date: DateT | None = None
    milestone_id: int | None = None
    owner_id: int | None = None
    done: bool = False


class DeliverableOut(ORM):
    id: int
    project_id: int
    name: str
    due_date: DateT | None
    milestone_id: int | None
    owner_id: int | None
    done: bool


class ProjectBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    client: str | None = None
    description: str | None = None
    start_date: DateT | None = None
    end_date: DateT | None = None
    status: ProjectStatus = ProjectStatus.not_started
    priority: Priority = Priority.medium
    project_manager_id: int | None = None
    _s = field_validator("name", "client")(_strip)

    @model_validator(mode="after")
    def _dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date must be on or after start date")
        return self


class ProjectCreate(ProjectBase):
    members: list[MemberIn] = []


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    client: str | None = None
    description: str | None = None
    start_date: DateT | None = None
    end_date: DateT | None = None
    status: ProjectStatus | None = None
    priority: Priority | None = None
    project_manager_id: int | None = None


class ProjectOut(ORM):
    id: int
    name: str
    client: str | None
    description: str | None
    start_date: DateT | None
    end_date: DateT | None
    status: ProjectStatus
    priority: Priority
    project_manager_id: int | None
    project_manager_name: str | None = None
    member_count: int = 0
    open_tasks: int = 0
    progress: int = 0
    health: str = "green"
    health_reasons: list[str] = []
    version: int


class ProjectDetail(ProjectOut):
    members: list[MemberOut] = []
    milestones: list[MilestoneOut] = []
    deliverables: list[DeliverableOut] = []


# --------------------------------------------------------------------------- tasks
class TaskBase(BaseModel):
    name: str = Field(min_length=1, max_length=240)
    description: str | None = None
    assignee_id: int | None = None
    project_id: int | None = None
    priority: Priority = Priority.medium
    due_date: DateT | None = None
    progress: int = Field(default=0, ge=0, le=100)
    status: TaskStatus = TaskStatus.not_started
    _s = field_validator("name")(_strip)


class TaskCreate(TaskBase):
    pass


class TaskUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = None
    assignee_id: int | None = None
    project_id: int | None = None
    priority: Priority | None = None
    due_date: DateT | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
    status: TaskStatus | None = None


class TaskOut(ORM):
    id: int
    name: str
    description: str | None
    assignee_id: int | None
    assignee_name: str | None = None
    project_id: int | None
    project_name: str | None = None
    priority: Priority
    due_date: DateT | None
    progress: int
    status: TaskStatus
    completed_at: datetime | None
    is_overdue: bool = False
    version: int


# --------------------------------------------------------------------------- feedback
class FeedbackBase(BaseModel):
    date: DateT
    employee_id: int
    reviewer_id: int | None = None
    feedback_type: FeedbackType
    comments: str = Field(min_length=1)
    rating: int | None = Field(default=None, ge=1, le=5)
    follow_up_actions: str | None = None
    follow_up_status: FollowUpStatus = FollowUpStatus.none
    project_id: int | None = None
    meeting_id: int | None = None


class FeedbackCreate(FeedbackBase):
    pass


class FeedbackUpdate(BaseModel):
    date: DateT | None = None
    reviewer_id: int | None = None
    feedback_type: FeedbackType | None = None
    comments: str | None = None
    rating: int | None = Field(default=None, ge=1, le=5)
    follow_up_actions: str | None = None
    follow_up_status: FollowUpStatus | None = None
    project_id: int | None = None
    meeting_id: int | None = None


class FeedbackOut(ORM):
    id: int
    date: DateT
    employee_id: int
    employee_name: str | None = None
    reviewer_id: int | None
    reviewer_name: str | None = None
    feedback_type: FeedbackType
    comments: str
    rating: int | None
    follow_up_actions: str | None
    follow_up_status: FollowUpStatus
    project_id: int | None
    meeting_id: int | None
    version: int


# --------------------------------------------------------------------------- meetings
class ActionItemIn(BaseModel):
    id: int | None = None
    description: str = Field(min_length=1)
    owner_id: int | None = None
    due_date: DateT | None = None
    done: bool = False


class ActionItemOut(ORM):
    id: int
    description: str
    owner_id: int | None
    due_date: DateT | None
    done: bool


class MeetingBase(BaseModel):
    date: DateT
    meeting_type: MeetingType
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = None
    decisions: str | None = None
    project_id: int | None = None
    attendee_ids: list[int] = []
    action_items: list[ActionItemIn] = []


class MeetingCreate(MeetingBase):
    pass


class MeetingUpdate(BaseModel):
    date: DateT | None = None
    meeting_type: MeetingType | None = None
    title: str | None = None
    notes: str | None = None
    decisions: str | None = None
    project_id: int | None = None
    attendee_ids: list[int] | None = None
    action_items: list[ActionItemIn] | None = None


class MeetingOut(ORM):
    id: int
    date: DateT
    meeting_type: MeetingType
    title: str
    notes: str | None
    decisions: str | None
    project_id: int | None
    project_name: str | None = None
    attendee_ids: list[int] = []
    attendee_names: list[str] = []
    action_items: list[ActionItemOut] = []
    feedback_ids: list[int] = []
    version: int


# --------------------------------------------------------------------------- misc
class SavedSearchIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    query: str = Field(max_length=500)
    filters: dict | None = None


class SavedSearchOut(ORM):
    id: int
    name: str
    query: str
    filters: dict | None


class Page(BaseModel):
    items: list
    total: int
