"""SQLAlchemy ORM models.

Design notes
------------
* Every business table carries ``created_at``/``updated_at`` and, where users can delete
  rows, ``deleted_at``/``deleted_by_id`` (soft delete -> Recycle Bin).
* ``version`` is incremented on every change; full snapshots go to ``entity_versions``.
* Enumerations are stored as short strings guarded by CHECK constraints so they are easy to
  extend with a migration (no native PG enum types to alter).
* The directory deliberately stores no HR data: no employee number, salary, contact details,
  employment type or dates. ``id`` is an internal record key only.
"""
from __future__ import annotations

import enum
from datetime import date as DateT
from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

NAMING = {"ix": "ix_%(column_0_label)s", "uq": "uq_%(table_name)s_%(column_0_name)s",
          "ck": "ck_%(table_name)s_%(constraint_name)s", "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
          "pk": "pk_%(table_name)s"}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)
    type_annotation_map = {dict: JSONB().with_variant(JSON(), "sqlite")}


def _enum(e: type[enum.Enum], name: str) -> Enum:
    return Enum(e, name=name, native_enum=False, create_constraint=True, length=32,
                values_callable=lambda x: [m.value for m in x], validate_strings=True)


# --------------------------------------------------------------------------- enums
class Role(str, enum.Enum):
    admin = "admin"
    manager = "manager"
    employee = "employee"


class ProjectStatus(str, enum.Enum):
    not_started = "not_started"
    in_progress = "in_progress"
    on_hold = "on_hold"
    completed = "completed"


class TaskStatus(str, enum.Enum):
    not_started = "not_started"
    in_progress = "in_progress"
    blocked = "blocked"
    waiting = "waiting"
    completed = "completed"


class Priority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    critical = "critical"


class FeedbackType(str, enum.Enum):
    manager = "manager"
    project = "project"
    peer = "peer"
    development = "development"
    coaching = "coaching"


class MeetingType(str, enum.Enum):
    one_on_one = "one_on_one"
    project_review = "project_review"
    team_meeting = "team_meeting"
    coaching = "coaching"


class RelationshipType(str, enum.Enum):
    dotted = "dotted"  # dotted-line / matrix manager
    functional = "functional"
    project = "project"


class MilestoneStatus(str, enum.Enum):
    pending = "pending"
    done = "done"
    missed = "missed"


class FollowUpStatus(str, enum.Enum):
    none = "none"
    open = "open"
    in_progress = "in_progress"
    done = "done"


# --------------------------------------------------------------------------- mixins
class Timestamped:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")


class SoftDelete:
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    deleted_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL", use_alter=True))


# --------------------------------------------------------------------------- directory
class Team(Base, Timestamped, SoftDelete):
    __tablename__ = "teams"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
    parent_team_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"))

    __table_args__ = (
        Index("uq_teams_name_active", func.lower(text("name")), unique=True,
              postgresql_where=text("deleted_at IS NULL")),
    )


class Employee(Base, Timestamped, SoftDelete):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    job_title: Mapped[str | None] = mapped_column(String(160))
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), index=True)
    team_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"), index=True)
    skills: Mapped[list[str]] = mapped_column(ARRAY(String(80)), default=list, server_default="{}")
    responsibilities: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)

    manager: Mapped[Employee | None] = relationship(remote_side="Employee.id", foreign_keys=[manager_id])
    team: Mapped[Team | None] = relationship(foreign_keys=[team_id])

    __table_args__ = (
        CheckConstraint("manager_id IS NULL OR manager_id <> id", name="ck_employee_not_own_manager"),
        Index("ix_employees_name_lower", func.lower(text("name"))),
        Index("ix_employees_fts", text(
            "to_tsvector('english', coalesce(name,'') || ' ' || coalesce(job_title,'') || ' ' || "
            "coalesce(responsibilities,'') || ' ' || coalesce(notes,''))"), postgresql_using="gin"),
    )


class ReportingLine(Base, Timestamped):
    """Secondary (matrix / dotted-line) reporting relationships. The primary line is Employee.manager_id."""
    __tablename__ = "reporting_lines"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    manager_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    relationship_type: Mapped[RelationshipType] = mapped_column(_enum(RelationshipType, "relationship_type"),
                                                                default=RelationshipType.dotted)
    note: Mapped[str | None] = mapped_column(String(255))
    __table_args__ = (
        UniqueConstraint("employee_id", "manager_id", "relationship_type", name="uq_reporting_line"),
        CheckConstraint("employee_id <> manager_id", name="ck_reporting_line_not_self"),
    )


# --------------------------------------------------------------------------- projects
class Project(Base, Timestamped, SoftDelete):
    __tablename__ = "projects"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    client: Mapped[str | None] = mapped_column(String(200), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    start_date: Mapped[DateT | None] = mapped_column(Date)
    end_date: Mapped[DateT | None] = mapped_column(Date)
    status: Mapped[ProjectStatus] = mapped_column(_enum(ProjectStatus, "project_status"),
                                                  default=ProjectStatus.not_started, index=True)
    priority: Mapped[Priority] = mapped_column(_enum(Priority, "priority"), default=Priority.medium)
    project_manager_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), index=True)

    members: Mapped[list[ProjectMember]] = relationship(back_populates="project", cascade="all, delete-orphan")
    milestones: Mapped[list[Milestone]] = relationship(back_populates="project", cascade="all, delete-orphan",
                                                       order_by="Milestone.due_date")
    deliverables: Mapped[list[Deliverable]] = relationship(back_populates="project", cascade="all, delete-orphan",
                                                           order_by="Deliverable.due_date")

    __table_args__ = (
        CheckConstraint("end_date IS NULL OR start_date IS NULL OR end_date >= start_date", name="ck_project_dates"),
        Index("ix_projects_name_lower", func.lower(text("name"))),
        Index("ix_projects_fts", text(
            "to_tsvector('english', coalesce(name,'') || ' ' || coalesce(client,'') || ' ' || coalesce(description,''))"),
            postgresql_using="gin"),
    )


class ProjectMember(Base, Timestamped):
    __tablename__ = "project_members"
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    role: Mapped[str | None] = mapped_column(String(120))
    allocation_pct: Mapped[int] = mapped_column(SmallInteger, default=0)
    start_date: Mapped[DateT | None] = mapped_column(Date)
    end_date: Mapped[DateT | None] = mapped_column(Date)

    project: Mapped[Project] = relationship(back_populates="members")
    employee: Mapped[Employee] = relationship()
    __table_args__ = (
        UniqueConstraint("project_id", "employee_id", name="uq_project_member"),
        CheckConstraint("allocation_pct BETWEEN 0 AND 100", name="ck_allocation_range"),
    )


class Milestone(Base, Timestamped):
    __tablename__ = "milestones"
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    due_date: Mapped[DateT | None] = mapped_column(Date, index=True)
    status: Mapped[MilestoneStatus] = mapped_column(_enum(MilestoneStatus, "milestone_status"),
                                                    default=MilestoneStatus.pending)
    project: Mapped[Project] = relationship(back_populates="milestones")


class Deliverable(Base, Timestamped):
    __tablename__ = "deliverables"
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    milestone_id: Mapped[int | None] = mapped_column(ForeignKey("milestones.id", ondelete="SET NULL"))
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(200))
    due_date: Mapped[DateT | None] = mapped_column(Date)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    project: Mapped[Project] = relationship(back_populates="deliverables")


# --------------------------------------------------------------------------- work
class Task(Base, Timestamped, SoftDelete):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(240))
    description: Mapped[str | None] = mapped_column(Text)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"))
    priority: Mapped[Priority] = mapped_column(_enum(Priority, "priority"), default=Priority.medium)
    due_date: Mapped[DateT | None] = mapped_column(Date)
    progress: Mapped[int] = mapped_column(SmallInteger, default=0)
    status: Mapped[TaskStatus] = mapped_column(_enum(TaskStatus, "task_status"), default=TaskStatus.not_started)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    assignee: Mapped[Employee | None] = relationship(foreign_keys=[assignee_id])
    project: Mapped[Project | None] = relationship(foreign_keys=[project_id])

    __table_args__ = (
        CheckConstraint("progress BETWEEN 0 AND 100", name="ck_task_progress"),
        Index("ix_tasks_assignee_status", "assignee_id", "status"),
        Index("ix_tasks_project_status", "project_id", "status"),
        Index("ix_tasks_open_due", "due_date", postgresql_where=text("status <> 'completed' AND deleted_at IS NULL")),
        Index("ix_tasks_fts", text("to_tsvector('english', coalesce(name,'') || ' ' || coalesce(description,''))"),
              postgresql_using="gin"),
    )


# --------------------------------------------------------------------------- feedback & meetings
class Meeting(Base, Timestamped, SoftDelete):
    __tablename__ = "meetings"
    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[DateT] = mapped_column(Date, index=True)
    meeting_type: Mapped[MeetingType] = mapped_column(_enum(MeetingType, "meeting_type"))
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    decisions: Mapped[str | None] = mapped_column(Text)
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), index=True)

    attendees: Mapped[list[MeetingAttendee]] = relationship(cascade="all, delete-orphan")
    action_items: Mapped[list[ActionItem]] = relationship(cascade="all, delete-orphan", order_by="ActionItem.id")
    __table_args__ = (
        Index("ix_meetings_fts", text(
            "to_tsvector('english', coalesce(title,'') || ' ' || coalesce(notes,'') || ' ' || coalesce(decisions,''))"),
            postgresql_using="gin"),
    )


class MeetingAttendee(Base):
    __tablename__ = "meeting_attendees"
    meeting_id: Mapped[int] = mapped_column(ForeignKey("meetings.id", ondelete="CASCADE"), primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), primary_key=True, index=True)


class ActionItem(Base, Timestamped):
    __tablename__ = "action_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    meeting_id: Mapped[int] = mapped_column(ForeignKey("meetings.id", ondelete="CASCADE"), index=True)
    description: Mapped[str] = mapped_column(Text)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), index=True)
    due_date: Mapped[DateT | None] = mapped_column(Date)
    done: Mapped[bool] = mapped_column(Boolean, default=False)


class Feedback(Base, Timestamped, SoftDelete):
    __tablename__ = "feedback"
    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[DateT] = mapped_column(Date)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"))
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), index=True)
    feedback_type: Mapped[FeedbackType] = mapped_column(_enum(FeedbackType, "feedback_type"))
    comments: Mapped[str] = mapped_column(Text)
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    follow_up_actions: Mapped[str | None] = mapped_column(Text)
    follow_up_status: Mapped[FollowUpStatus] = mapped_column(_enum(FollowUpStatus, "follow_up_status"),
                                                             default=FollowUpStatus.none)
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), index=True)
    meeting_id: Mapped[int | None] = mapped_column(ForeignKey("meetings.id", ondelete="SET NULL"), index=True)

    __table_args__ = (
        CheckConstraint("rating IS NULL OR rating BETWEEN 1 AND 5", name="ck_feedback_rating"),
        Index("ix_feedback_employee_date", "employee_id", "date"),
        Index("ix_feedback_fts", text("to_tsvector('english', coalesce(comments,'') || ' ' || coalesce(follow_up_actions,''))"),
              postgresql_using="gin"),
    )


# --------------------------------------------------------------------------- system
class User(Base, Timestamped):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(160), unique=True)
    display_name: Mapped[str | None] = mapped_column(String(160))
    password_hash: Mapped[str | None] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(_enum(Role, "role"), default=Role.employee)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), unique=True)
    microsoft_oid: Mapped[str | None] = mapped_column(String(64), unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    username: Mapped[str | None] = mapped_column(String(160))
    action: Mapped[str] = mapped_column(String(40))  # create|update|delete|restore|revert|login|import|backup|...
    entity_type: Mapped[str | None] = mapped_column(String(40))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    summary: Mapped[str | None] = mapped_column(String(500))
    changes: Mapped[dict | None] = mapped_column()
    ip_address: Mapped[str | None] = mapped_column(String(64))
    __table_args__ = (Index("ix_audit_entity", "entity_type", "entity_id"),)


class EntityVersion(Base):
    __tablename__ = "entity_versions"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[int] = mapped_column(Integer)
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(20))
    snapshot: Mapped[dict] = mapped_column()
    changed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (Index("ix_versions_entity", "entity_type", "entity_id", "version"),)


class SavedSearch(Base, Timestamped):
    __tablename__ = "saved_searches"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    query: Mapped[str] = mapped_column(String(500))
    filters: Mapped[dict | None] = mapped_column()


class Backup(Base):
    __tablename__ = "backups"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # daily|weekly|monthly|manual|pre-import|pre-restore
    filename: Mapped[str] = mapped_column(String(255))
    storage: Mapped[str] = mapped_column(String(20))
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0)
    sha256: Mapped[str | None] = mapped_column(String(64))
    record_counts: Mapped[dict | None] = mapped_column()
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(255))


# Registry used by generic services (audit, versions, recycle bin, export).
SOFT_DELETE_MODELS: dict[str, type[Base]] = {
    "employee": Employee,
    "team": Team,
    "project": Project,
    "task": Task,
    "feedback": Feedback,
    "meeting": Meeting,
}
