"""Module 8 - Smart Excel/CSV import & export framework.

Every importable entity is described once by an :class:`EntitySpec` (sheet name, columns, natural key).
The same spec drives:

* **export** - XLSX (styled, filterable, one sheet per entity) and CSV;
* **auto-mapping** - spreadsheet headers are matched to fields by exact name, alias or fuzzy match;
* **validation / preview** - each row is parsed, references (manager, project...) are resolved by name,
  duplicates are detected inside the file and against the database, and the row is classified as
  ``create`` / ``update`` / ``unchanged`` / ``error``;
* **commit** - valid rows are applied in one transaction with full audit/version history.

Spreadsheets exported by the system round-trip losslessly (re-import produces only ``unchanged`` rows).
"""
from __future__ import annotations

import csv
import difflib
import enum
import io
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    ActionItem,
    Employee,
    Feedback,
    FeedbackType,
    FollowUpStatus,
    Meeting,
    MeetingAttendee,
    MeetingType,
    Milestone,
    MilestoneStatus,
    Priority,
    Project,
    ProjectMember,
    ProjectStatus,
    RelationshipType,
    ReportingLine,
    Task,
    TaskStatus,
    Team,
)
from app.services import audit
from app.services.hierarchy import reporting_chain, would_create_cycle

# --------------------------------------------------------------------------- column model


@dataclass
class Col:
    field: str
    header: str
    kind: str = "str"  # str|text|int|pct|rating|date|enum|list|bool|employee|team|project|employees|actions
    required: bool = False
    aliases: tuple[str, ...] = ()
    enum: type[enum.Enum] | None = None
    export_only: bool = False


@dataclass
class EntitySpec:
    name: str
    sheet: str
    model: type | None
    columns: list[Col]
    key: tuple[str, ...]  # natural key fields used to match existing records
    description: str = ""
    exporter: Callable[[Session, bool], list[dict]] | None = field(default=None, repr=False)

    def col(self, f: str) -> Col | None:
        return next((c for c in self.columns if c.field == f), None)


ENUM_LABELS: dict[type[enum.Enum], dict[str, str]] = {
    ProjectStatus: {"not_started": "Not Started", "in_progress": "In Progress", "on_hold": "On Hold",
                    "completed": "Completed"},
    TaskStatus: {"not_started": "Not Started", "in_progress": "In Progress", "blocked": "Blocked",
                 "waiting": "Waiting", "completed": "Completed"},
    Priority: {"low": "Low", "medium": "Medium", "high": "High", "critical": "Critical"},
    FeedbackType: {"manager": "Manager Feedback", "project": "Project Feedback", "peer": "Peer Feedback",
                   "development": "Development Notes", "coaching": "Coaching Notes"},
    FollowUpStatus: {"none": "None", "open": "Open", "in_progress": "In Progress", "done": "Done"},
    MeetingType: {"one_on_one": "1-on-1", "project_review": "Project Review", "team_meeting": "Team Meeting",
                  "coaching": "Coaching Session"},
    MilestoneStatus: {"pending": "Pending", "done": "Done", "missed": "Missed"},
    RelationshipType: {"dotted": "Dotted Line", "functional": "Functional", "project": "Project"},
}
ENUM_ALIASES = {"1:1": "one_on_one", "one to one": "one_on_one", "1 on 1": "one_on_one", "todo": "not_started",
                "to do": "not_started", "done": "completed", "complete": "completed", "on-hold": "on_hold",
                "matrix": "dotted", "dotted": "dotted", "wip": "in_progress"}


def enum_label(v: Any) -> str:
    if v is None:
        return ""
    return ENUM_LABELS.get(type(v), {}).get(v.value, v.value) if isinstance(v, enum.Enum) else str(v)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def parse_enum(cls: type[enum.Enum], raw: str) -> enum.Enum:
    r = str(raw).strip().lower()
    if r in ENUM_ALIASES and ENUM_ALIASES[r] in cls._value2member_map_:
        return cls(ENUM_ALIASES[r])
    n = _norm(r)
    for value, label in ENUM_LABELS.get(cls, {}).items():
        if n in (_norm(value), _norm(label)):
            return cls(value)
    for m in cls:  # "Manager" -> manager, "Coaching" -> coaching
        if n.startswith(_norm(m.value)) or _norm(m.value).startswith(n):
            return m
    raise ValueError(f"'{raw}' is not one of: {', '.join(ENUM_LABELS.get(cls, {}).values() or [m.value for m in cls])}")


def parse_date(raw: Any) -> date | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    if isinstance(raw, (int, float)) and 20000 < raw < 80000:  # Excel serial date
        return date(1899, 12, 30) + timedelta(days=int(raw))
    s = str(raw).strip()
    if re.fullmatch(r"\d+(\.0+)?", s) and 20000 < float(s) < 80000:
        return date(1899, 12, 30) + timedelta(days=int(float(s)))
    s = s.split("T")[0].split(" ")[0]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d/%m/%y", "%Y/%m/%d", "%d-%b-%Y", "%d %b %Y",
                "%b %d %Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"'{raw}' is not a recognised date (use YYYY-MM-DD or DD/MM/YYYY)")


def split_list(raw: Any) -> list[str]:
    if raw is None or raw == "":
        return []
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    return [x.strip() for x in re.split(r"[;,\n]", str(raw)) if x.strip()]


# --------------------------------------------------------------------------- exporters
def _emp_names(db: Session) -> dict[int, str]:
    return dict(db.execute(select(Employee.id, Employee.name)).all())


def _alive(model, include_deleted: bool):
    return True if include_deleted else model.deleted_at.is_(None)


def export_employees(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    en = _emp_names(db)
    teams = dict(db.execute(select(Team.id, Team.name)).all())
    return [{"id": e.id, "name": e.name, "job_title": e.job_title, "manager_id": en.get(e.manager_id),
             "team_id": teams.get(e.team_id), "skills": "; ".join(e.skills or []),
             "responsibilities": e.responsibilities, "notes": e.notes}
            for e in db.scalars(select(Employee).where(_alive(Employee, include_deleted)).order_by(Employee.name))]


def export_hierarchy(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    emps = list(db.scalars(select(Employee).where(Employee.deleted_at.is_(None)).order_by(Employee.name)))
    en = {e.id: e.name for e in emps}
    rows = []
    for e in emps:
        chain = reporting_chain(db, e.id)
        rows.append({"employee": e.name, "manager": en.get(e.manager_id), "relationship_type": "Primary",
                     "level": len(chain) + 1, "chain": " > ".join([m.name for m in reversed(chain)] + [e.name])})
    for rl in db.scalars(select(ReportingLine)):
        if rl.employee_id in en and rl.manager_id in en:
            rows.append({"employee": en[rl.employee_id], "manager": en[rl.manager_id],
                         "relationship_type": enum_label(rl.relationship_type), "level": None, "chain": rl.note})
    return rows


def export_projects(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    en = _emp_names(db)
    return [{"id": p.id, "name": p.name, "client": p.client, "description": p.description, "start_date": p.start_date,
             "end_date": p.end_date, "status": enum_label(p.status), "priority": enum_label(p.priority),
             "project_manager_id": en.get(p.project_manager_id)}
            for p in db.scalars(select(Project).where(_alive(Project, include_deleted)).order_by(Project.name))]


def export_members(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    rows = db.execute(select(ProjectMember, Project.name, Employee.name)
                      .join(Project, Project.id == ProjectMember.project_id)
                      .join(Employee, Employee.id == ProjectMember.employee_id)
                      .where(Project.deleted_at.is_(None)).order_by(Project.name, Employee.name)).all()
    return [{"project_id": pn, "employee_id": en, "role": m.role, "allocation_pct": m.allocation_pct,
             "start_date": m.start_date, "end_date": m.end_date} for m, pn, en in rows]


def export_milestones(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    rows = db.execute(select(Milestone, Project.name).join(Project, Project.id == Milestone.project_id)
                      .where(Project.deleted_at.is_(None)).order_by(Project.name, Milestone.due_date)).all()
    return [{"project_id": pn, "name": m.name, "due_date": m.due_date, "status": enum_label(m.status)} for m, pn in rows]


def export_tasks(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    en = _emp_names(db)
    pn = dict(db.execute(select(Project.id, Project.name)).all())
    return [{"id": t.id, "name": t.name, "description": t.description, "assignee_id": en.get(t.assignee_id),
             "project_id": pn.get(t.project_id), "priority": enum_label(t.priority), "due_date": t.due_date,
             "progress": t.progress, "status": enum_label(t.status)}
            for t in db.scalars(select(Task).where(_alive(Task, include_deleted)).order_by(Task.due_date, Task.id))
            if scope is None or t.assignee_id in scope]


def export_feedback(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    en = _emp_names(db)
    pn = dict(db.execute(select(Project.id, Project.name)).all())
    return [{"id": f.id, "date": f.date, "employee_id": en.get(f.employee_id), "reviewer_id": en.get(f.reviewer_id),
             "feedback_type": enum_label(f.feedback_type), "comments": f.comments, "rating": f.rating,
             "follow_up_actions": f.follow_up_actions, "follow_up_status": enum_label(f.follow_up_status),
             "project_id": pn.get(f.project_id)}
            for f in db.scalars(select(Feedback).where(_alive(Feedback, include_deleted)).order_by(Feedback.date))
            if scope is None or f.employee_id in scope]


def _fmt_actions(items: list[ActionItem], en: dict[int, str]) -> str:
    lines = []
    for a in items:
        parts = [("[x] " if a.done else "[ ] ") + a.description]
        if a.owner_id:
            parts.append(en.get(a.owner_id, ""))
        if a.due_date:
            parts.append(a.due_date.isoformat())
        lines.append(" | ".join(parts))
    return "\n".join(lines)


def export_meetings(db: Session, include_deleted=False, scope: set[int] | None = None) -> list[dict]:
    en = _emp_names(db)
    pn = dict(db.execute(select(Project.id, Project.name)).all())
    return [{"id": m.id, "date": m.date, "meeting_type": enum_label(m.meeting_type), "title": m.title,
             "attendees": "; ".join(en.get(a.employee_id, "") for a in m.attendees), "notes": m.notes,
             "decisions": m.decisions, "action_items": _fmt_actions(m.action_items, en),
             "project_id": pn.get(m.project_id)}
            for m in db.scalars(select(Meeting).where(_alive(Meeting, include_deleted)).order_by(Meeting.date))
            if scope is None or any(a.employee_id in scope for a in m.attendees)]


# --------------------------------------------------------------------------- specs
SPECS: dict[str, EntitySpec] = {s.name: s for s in [
    EntitySpec("employees", "Employees", Employee, [
        Col("id", "Record ID", "int", aliases=("id", "record")),
        Col("name", "Name", required=True, aliases=("full name", "employee", "employee name", "person")),
        Col("job_title", "Job Title", aliases=("title", "role", "position", "designation")),
        Col("manager_id", "Manager", "employee", aliases=("reports to", "line manager", "manager name")),
        Col("team_id", "Team", "team", aliases=("department", "group", "team name")),
        Col("skills", "Skills", "list", aliases=("skill set", "competencies")),
        Col("responsibilities", "Areas of Responsibility", "text", aliases=("responsibilities", "areas")),
        Col("notes", "Notes", "text", aliases=("comments",)),
    ], key=("name",), description="Team directory", exporter=export_employees),
    EntitySpec("hierarchy", "Hierarchy", None, [
        Col("employee", "Employee", required=True, aliases=("name", "employee name")),
        Col("manager", "Manager", aliases=("reports to", "line manager")),
        Col("relationship_type", "Relationship", aliases=("type", "relationship type")),
        Col("level", "Level", "int", export_only=True),
        Col("chain", "Reporting Chain / Note", "text", export_only=True),
    ], key=("employee", "manager", "relationship_type"),
        description="Primary and matrix reporting lines", exporter=export_hierarchy),
    EntitySpec("projects", "Projects", Project, [
        Col("id", "Record ID", "int", aliases=("id",)),
        Col("name", "Project Name", required=True, aliases=("project", "name", "title")),
        Col("client", "Client", aliases=("customer", "client name")),
        Col("description", "Description", "text", aliases=("summary", "details")),
        Col("start_date", "Start Date", "date", aliases=("start", "begin")),
        Col("end_date", "End Date", "date", aliases=("end", "finish", "deadline", "due date")),
        Col("status", "Status", "enum", enum=ProjectStatus, aliases=("project status", "state")),
        Col("priority", "Priority", "enum", enum=Priority),
        Col("project_manager_id", "Project Manager", "employee", aliases=("pm", "manager", "owner", "lead")),
    ], key=("name",), description="Projects", exporter=export_projects),
    EntitySpec("project_members", "Project Members", ProjectMember, [
        Col("project_id", "Project", "project", required=True, aliases=("project name",)),
        Col("employee_id", "Employee", "employee", required=True, aliases=("member", "name", "team member")),
        Col("role", "Role", aliases=("project role",)),
        Col("allocation_pct", "Allocation %", "pct", aliases=("allocation", "fte", "percent", "allocation percentage")),
        Col("start_date", "Start Date", "date", aliases=("from",)),
        Col("end_date", "End Date", "date", aliases=("to", "until")),
    ], key=("project_id", "employee_id"), description="Project team & allocation", exporter=export_members),
    EntitySpec("milestones", "Milestones", Milestone, [
        Col("project_id", "Project", "project", required=True),
        Col("name", "Milestone", required=True, aliases=("name", "milestone name")),
        Col("due_date", "Due Date", "date", aliases=("date", "due")),
        Col("status", "Status", "enum", enum=MilestoneStatus),
    ], key=("project_id", "name"), description="Project milestones", exporter=export_milestones),
    EntitySpec("tasks", "Tasks", Task, [
        Col("id", "Record ID", "int", aliases=("id",)),
        Col("name", "Task Name", required=True, aliases=("task", "name", "title")),
        Col("description", "Description", "text", aliases=("details",)),
        Col("assignee_id", "Assignee", "employee", aliases=("assigned to", "owner", "responsible")),
        Col("project_id", "Project", "project", aliases=("project name",)),
        Col("priority", "Priority", "enum", enum=Priority),
        Col("due_date", "Due Date", "date", aliases=("due", "deadline")),
        Col("progress", "Progress %", "pct", aliases=("progress", "percent complete", "% complete")),
        Col("status", "Status", "enum", enum=TaskStatus, aliases=("task status", "state")),
    ], key=("name", "project_id"), description="Tasks", exporter=export_tasks),
    EntitySpec("feedback", "Feedback", Feedback, [
        Col("id", "Record ID", "int", aliases=("id",)),
        Col("date", "Date", "date", required=True),
        Col("employee_id", "Employee", "employee", required=True, aliases=("name", "for", "employee name")),
        Col("reviewer_id", "Reviewer", "employee", aliases=("from", "given by", "author")),
        Col("feedback_type", "Feedback Type", "enum", required=True, enum=FeedbackType, aliases=("type", "category")),
        Col("comments", "Comments", "text", required=True, aliases=("feedback", "comment", "notes")),
        Col("rating", "Rating", "rating", aliases=("score",)),
        Col("follow_up_actions", "Follow-up Actions", "text", aliases=("actions", "follow up", "next steps")),
        Col("follow_up_status", "Follow-up Status", "enum", enum=FollowUpStatus),
        Col("project_id", "Project", "project"),
    ], key=("date", "employee_id", "feedback_type", "comments"), description="Feedback & coaching",
        exporter=export_feedback),
    EntitySpec("meetings", "Meeting Notes", Meeting, [
        Col("id", "Record ID", "int", aliases=("id",)),
        Col("date", "Date", "date", required=True),
        Col("meeting_type", "Meeting Type", "enum", required=True, enum=MeetingType, aliases=("type",)),
        Col("title", "Title", required=True, aliases=("subject", "meeting")),
        Col("attendees", "Attendees", "employees", aliases=("participants", "people")),
        Col("notes", "Notes", "text", aliases=("discussion", "minutes")),
        Col("decisions", "Decisions", "text"),
        Col("action_items", "Action Items", "actions", aliases=("actions", "todo")),
        Col("project_id", "Project", "project"),
    ], key=("date", "title"), description="Meeting notes", exporter=export_meetings),
]}

EXPORT_ORDER = ["employees", "hierarchy", "projects", "project_members", "milestones", "tasks", "feedback", "meetings"]


# --------------------------------------------------------------------------- export
def export_table(db: Session, entity: str, include_deleted: bool = False,
                 scope: set[int] | None = None) -> tuple[list[str], list[list[Any]]]:
    """``scope`` limits tasks, feedback and meetings to the people a non-admin may see (None = everything)."""
    spec = SPECS[entity]
    rows = spec.exporter(db, include_deleted, scope)
    headers = [c.header for c in spec.columns]
    return headers, [[r.get(c.field) for c in spec.columns] for r in rows]


def to_csv(headers: list[str], rows: list[list[Any]]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(headers)
    for r in rows:
        w.writerow(["" if v is None else v.isoformat() if isinstance(v, date) else v for v in r])
    return ("﻿" + buf.getvalue()).encode("utf-8")  # BOM so Excel opens UTF-8 correctly


def _safe_cell(v: Any) -> Any:
    # Neutralise spreadsheet formula injection in exported text.
    if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") and not re.fullmatch(r"-?\d+(\.\d+)?", v):
        return "'" + v
    return v


def build_workbook(db: Session, entities: list[str], include_deleted: bool = False,
                   scope: set[int] | None = None) -> bytes:
    wb = Workbook()
    wb.remove(wb.active)
    head_font, head_fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="334155")
    for entity in entities:
        headers, rows = export_table(db, entity, include_deleted, scope)
        ws = wb.create_sheet(SPECS[entity].sheet[:31])
        ws.append(headers)
        for cell in ws[1]:
            cell.font, cell.fill = head_font, head_fill
            cell.alignment = Alignment(vertical="center")
        for r in rows:
            ws.append([_safe_cell(v) for v in r])
        for i, h in enumerate(headers, start=1):
            width = max([len(str(h))] + [min(len(str(r[i - 1] or "")), 60) for r in rows[:500]]) + 2
            ws.column_dimensions[get_column_letter(i)].width = min(max(width, 10), 62)
            if SPECS[entity].columns[i - 1].kind == "date":
                for row in ws.iter_rows(min_row=2, min_col=i, max_col=i):
                    row[0].number_format = "yyyy-mm-dd"
        ws.freeze_panes = "A2"
        if rows:
            ws.auto_filter.ref = ws.dimensions
    about = wb.create_sheet("About")
    about.append(["Team Management System export"])
    about.append(["Generated", datetime.now().isoformat(timespec="seconds")])
    about.append(["Sheets", ", ".join(SPECS[e].sheet for e in entities)])
    about.append(["Re-import", "Edit any sheet and import it again from Import / Export. Record ID links rows to "
                               "existing records; leave it blank for new rows."])
    about["A1"].font = Font(bold=True, size=14)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


# --------------------------------------------------------------------------- auto-mapping
def auto_map(headers: list[str], spec: EntitySpec) -> dict[str, str]:
    """Map spreadsheet headers -> field names."""
    candidates: dict[str, str] = {}
    for c in spec.columns:
        if c.export_only:
            continue
        for label in (c.header, c.field, *c.aliases):
            candidates.setdefault(_norm(label), c.field)
    mapping: dict[str, str] = {}
    used: set[str] = set()
    for h in headers:
        f = candidates.get(_norm(h))
        if f and f not in used:
            mapping[h] = f
            used.add(f)
    for h in headers:  # fuzzy pass for the rest
        if h in mapping or not _norm(h):
            continue
        best = difflib.get_close_matches(_norm(h), [k for k, f in candidates.items() if f not in used], n=1, cutoff=0.8)
        if best:
            mapping[h] = candidates[best[0]]
            used.add(candidates[best[0]])
    return mapping


# --------------------------------------------------------------------------- resolution helpers
class Resolver:
    def __init__(self, db: Session):
        self.db = db
        self._emp: dict[str, list[int]] = {}
        for i, n in db.execute(select(Employee.id, Employee.name).where(Employee.deleted_at.is_(None))):
            self._emp.setdefault(n.strip().lower(), []).append(i)
        self._team = {n.strip().lower(): i for i, n in db.execute(
            select(Team.id, Team.name).where(Team.deleted_at.is_(None)))}
        self._proj: dict[str, list[int]] = {}
        for i, n in db.execute(select(Project.id, Project.name).where(Project.deleted_at.is_(None))):
            self._proj.setdefault(n.strip().lower(), []).append(i)
        self.pending_employees: set[str] = set()  # names being created in the same import

    def employee(self, name: str) -> int | str:
        ids = self._emp.get(name.strip().lower(), [])
        if len(ids) == 1:
            return ids[0]
        if len(ids) > 1:
            raise ValueError(f"'{name}' matches {len(ids)} people - use a unique name")
        if name.strip().lower() in self.pending_employees:
            return f"new:{name.strip()}"
        raise ValueError(f"No employee called '{name}'")

    def team(self, name: str) -> int | str:
        return self._team.get(name.strip().lower(), f"new:{name.strip()}")

    def project(self, name: str) -> int:
        ids = self._proj.get(name.strip().lower(), [])
        if len(ids) == 1:
            return ids[0]
        if len(ids) > 1:
            raise ValueError(f"'{name}' matches {len(ids)} projects")
        raise ValueError(f"No project called '{name}'")


def _parse_actions(raw: Any, res: Resolver) -> list[dict]:
    items = []
    for line in str(raw or "").splitlines():
        line = line.strip().lstrip("-*• ").strip()
        if not line:
            continue
        done = line.lower().startswith("[x]")
        line = re.sub(r"^\[[ xX]?\]\s*", "", line)
        parts = [p.strip() for p in line.split("|")]
        item = {"description": parts[0], "owner_id": None, "due_date": None, "done": done}
        for extra in parts[1:]:
            try:
                item["due_date"] = parse_date(extra)
                continue
            except ValueError:
                pass
            r = res.employee(extra)
            item["owner_id"] = r if isinstance(r, int) else None
        items.append(item)
    return items


def _convert(col: Col, raw: Any, res: Resolver) -> Any:
    if isinstance(raw, str):
        raw = raw.strip()
    empty = raw is None or raw == ""
    if empty:
        if col.kind == "list" or col.kind == "employees" or col.kind == "actions":
            return []
        return None
    k = col.kind
    if k in ("str", "text"):
        s = str(raw)
        if k == "str" and len(s) > 240:
            raise ValueError(f"{col.header} is too long (max 240 characters)")
        return s
    if k == "int":
        return int(float(raw))
    if k == "pct":
        v = float(str(raw).replace("%", ""))
        if 0 < v <= 1 and "." in str(raw) and "%" not in str(raw):
            v *= 100  # 0.5 -> 50%
        if not 0 <= v <= 100:
            raise ValueError(f"{col.header} must be between 0 and 100")
        return int(round(v))
    if k == "rating":
        v = int(float(raw))
        if not 1 <= v <= 5:
            raise ValueError("Rating must be 1-5")
        return v
    if k == "date":
        return parse_date(raw)
    if k == "enum":
        return parse_enum(col.enum, raw)
    if k == "list":
        return split_list(raw)
    if k == "bool":
        return str(raw).strip().lower() in ("1", "true", "yes", "y", "x")
    if k == "employee":
        return res.employee(str(raw))
    if k == "employees":
        return [res.employee(n) for n in split_list(raw)]
    if k == "team":
        return res.team(str(raw))
    if k == "project":
        return res.project(str(raw))
    if k == "actions":
        return _parse_actions(raw, res)
    raise ValueError(f"Unsupported column type {k}")


def _cmp(v: Any) -> Any:
    if isinstance(v, enum.Enum):
        return v.value
    if isinstance(v, str):
        return v.strip()
    return v


# --------------------------------------------------------------------------- preview
def _existing(db: Session, spec: EntitySpec, values: dict) -> Any:
    m = spec.model
    if "id" in values and values["id"]:
        obj = db.get(m, values["id"])
        if obj is not None and getattr(obj, "deleted_at", None) is None:
            return obj
    if any(isinstance(values.get(k), str) and str(values.get(k)).startswith("new:") for k in spec.key):
        return None
    if spec.name == "employees":
        return db.scalar(select(m).where(func.lower(m.name) == values["name"].lower(), m.deleted_at.is_(None)).limit(1))
    if spec.name == "projects":
        return db.scalar(select(m).where(func.lower(m.name) == values["name"].lower(), m.deleted_at.is_(None)).limit(1))
    if spec.name == "project_members":
        return db.scalar(select(m).where(m.project_id == values["project_id"], m.employee_id == values["employee_id"]))
    if spec.name == "milestones":
        return db.scalar(select(m).where(m.project_id == values["project_id"], func.lower(m.name) == values["name"].lower()))
    if spec.name == "tasks":
        q = select(m).where(func.lower(m.name) == values["name"].lower(), m.deleted_at.is_(None))
        q = q.where(m.project_id == values["project_id"]) if values.get("project_id") else q.where(m.project_id.is_(None))
        return db.scalar(q.limit(1))
    if spec.name == "feedback":
        return db.scalar(select(m).where(m.date == values["date"], m.employee_id == values["employee_id"],
                                         m.feedback_type == values["feedback_type"],
                                         m.comments == values["comments"], m.deleted_at.is_(None)).limit(1))
    if spec.name == "meetings":
        return db.scalar(select(m).where(m.date == values["date"], func.lower(m.title) == values["title"].lower(),
                                         m.deleted_at.is_(None)).limit(1))
    return None


def _current_value(obj: Any, f: str) -> Any:
    if f == "attendees":
        return sorted(a.employee_id for a in obj.attendees)
    if f == "action_items":
        return [(a.description, a.owner_id, a.due_date, a.done) for a in obj.action_items]
    return getattr(obj, f)


def _new_value(f: str, v: Any) -> Any:
    if f == "attendees":
        return sorted(x for x in v if isinstance(x, int))
    if f == "action_items":
        return [(a["description"], a["owner_id"], a["due_date"], a["done"]) for a in v]
    return v


def _display(v: Any) -> Any:
    if isinstance(v, enum.Enum):
        return enum_label(v)
    if isinstance(v, date):
        return v.isoformat()
    return v


def preview(db: Session, entity: str, rows: list[dict], mapping: dict[str, str] | None = None) -> dict:
    spec = SPECS.get(entity)
    if not spec:
        raise ValueError(f"Unknown import type '{entity}'")
    headers = list(dict.fromkeys(h for r in rows for h in r.keys()))
    mapping = {h: f for h, f in (mapping or auto_map(headers, spec)).items() if f and spec.col(f)}
    mapped_fields = set(mapping.values())
    missing = [c.header for c in spec.columns if c.required and c.field not in mapped_fields]
    unmapped = [h for h in headers if h not in mapping]
    res = Resolver(db)
    if entity == "employees":
        name_header = next((h for h, f in mapping.items() if f == "name"), None)
        if name_header:
            res.pending_employees = {str(r.get(name_header) or "").strip().lower() for r in rows} - set(res._emp)

    out_rows: list[dict] = []
    seen_keys: dict[tuple, int] = {}
    counts = {"create": 0, "update": 0, "unchanged": 0, "error": 0, "duplicate": 0}
    for idx, raw in enumerate(rows, start=2):  # row 1 = header row in the spreadsheet
        if not any(str(v).strip() for v in raw.values() if v is not None):
            continue
        errors, warnings, values = [], [], {}
        for header, f in mapping.items():
            col = spec.col(f)
            if col.export_only:
                continue
            try:
                values[f] = _convert(col, raw.get(header), res)
            except (ValueError, TypeError) as exc:
                errors.append(f"{col.header}: {exc}")
        for c in spec.columns:
            if c.required and c.field in mapped_fields and values.get(c.field) in (None, "", []) and \
                    not any(e.startswith(c.header) for e in errors):
                errors.append(f"{c.header} is required")
        if missing:
            errors.append(f"Missing required column(s): {', '.join(missing)}")
        if isinstance(values.get("team_id"), str):
            warnings.append(f"Team '{values['team_id'][4:]}' will be created")
        if entity == "employees" and isinstance(values.get("manager_id"), str):
            warnings.append(f"Manager '{values['manager_id'][4:]}' is a new person in this file")
        if entity == "projects" and values.get("start_date") and values.get("end_date") and \
                values["end_date"] < values["start_date"]:
            errors.append("End Date is before Start Date")
        if entity == "hierarchy" and not errors:
            rt = (values.get("relationship_type") or "Primary").strip().lower()
            if rt not in ("primary", ""):
                try:
                    values["relationship_type"] = parse_enum(RelationshipType, rt).value
                except ValueError as exc:
                    errors.append(f"Relationship: {exc}")
            else:
                values["relationship_type"] = "primary"
            for f in ("employee", "manager"):
                if values.get(f):
                    try:
                        values[f + "_ref"] = res.employee(values[f])
                    except ValueError as exc:
                        errors.append(f"{f.title()}: {exc}")

        label = " / ".join(str(_display(values.get(k)) or "") for k in spec.key if k != "comments")[:120]
        action, changes, existing_id = "error", {}, None
        key = tuple(str(_cmp(values.get(k)) or "").lower() for k in spec.key)
        if not errors:
            if key in seen_keys and any(key):
                action = "duplicate"
                errors.append(f"Duplicate of row {seen_keys[key]} in this file")
            else:
                seen_keys[key] = idx
                if entity == "hierarchy":
                    action, changes = _hierarchy_preview(db, values)
                    if action == "error":
                        errors.append(changes.pop("error")[1])
                else:
                    obj = _existing(db, spec, values)
                    if obj is None:
                        action = "create"
                        if values.get("id"):
                            warnings.append("Record ID not found - a new record will be created")
                    else:
                        existing_id = obj.id
                        for f, v in values.items():
                            if f == "id":
                                continue
                            old, new = _current_value(obj, f), _new_value(f, v)
                            if _cmp(old) != _cmp(new) and not (old in (None, "", []) and new in (None, "", [])):
                                changes[f] = [_display(old) if not isinstance(old, list) else str(old),
                                              _display(new) if not isinstance(new, list) else str(new)]
                        action = "update" if changes else "unchanged"
        counts[action] += 1
        out_rows.append({"row": idx, "action": action, "label": label, "existing_id": existing_id,
                         "errors": errors, "warnings": warnings, "changes": changes, "_values": values})
    return {"entity": entity, "sheet": spec.sheet, "mapping": mapping, "missing_columns": missing,
            "unmapped_columns": unmapped,
            "available_fields": [{"field": c.field, "header": c.header, "required": c.required}
                                 for c in spec.columns if not c.export_only],
            "summary": {**counts, "total": len(out_rows)}, "rows": out_rows,
            "can_import": not missing and (counts["create"] + counts["update"]) > 0}


def _hierarchy_preview(db: Session, v: dict) -> tuple[str, dict]:
    emp_id, mgr_ref = v.get("employee_ref"), v.get("manager_ref")
    emp = db.get(Employee, emp_id) if isinstance(emp_id, int) else None
    if v["relationship_type"] == "primary":
        new_mgr = mgr_ref if isinstance(mgr_ref, int) else None
        if emp and emp.manager_id == new_mgr:
            return "unchanged", {}
        if emp and would_create_cycle(db, emp.id, new_mgr):
            return "error", {"error": [None, "This manager would create a reporting loop"]}
        return "update", {"manager": [emp.manager_id if emp else None, v.get("manager")]}
    exists = db.scalar(select(ReportingLine).where(ReportingLine.employee_id == emp_id,
                                                   ReportingLine.manager_id == mgr_ref,
                                                   ReportingLine.relationship_type == v["relationship_type"]))
    return ("unchanged", {}) if exists else ("create", {"matrix_line": [None, v.get("manager")]})


# --------------------------------------------------------------------------- commit
def commit(db: Session, principal, entity: str, rows: list[dict], mapping: dict[str, str] | None = None) -> dict:
    """Apply all valid rows (create/update). Invalid rows are skipped and reported."""
    pv = preview(db, entity, rows, mapping)
    if pv["missing_columns"]:
        raise ValueError(f"Missing required columns: {', '.join(pv['missing_columns'])}")
    spec = SPECS[entity]
    created = updated = 0
    teams_created: dict[str, int] = {}
    new_people: dict[str, Any] = {}
    deferred_managers: list[tuple[Employee, str]] = []

    def team_id(v):
        if isinstance(v, str) and v.startswith("new:"):
            name = v[4:]
            if name.lower() not in teams_created:
                t = Team(name=name)
                db.add(t)
                audit.record_change(db, principal, "create", t, summary=f"Created team '{name}' during import")
                teams_created[name.lower()] = t.id
            return teams_created[name.lower()]
        return v

    for r in pv["rows"]:
        if r["action"] not in ("create", "update"):
            continue
        v = dict(r["_values"])
        v.pop("id", None)
        if entity == "hierarchy":
            _apply_hierarchy(db, principal, v)
            updated += 1
            continue
        if "team_id" in v:
            v["team_id"] = team_id(v["team_id"])
        mgr_new = v.get("manager_id") if isinstance(v.get("manager_id"), str) else None
        if mgr_new:
            v.pop("manager_id")
        attendees = v.pop("attendees", None)
        actions = v.pop("action_items", None)
        if r["action"] == "create":
            obj = spec.model(**v)
            db.add(obj)
            created += 1
            before = None
        else:
            obj = db.get(spec.model, r["existing_id"])
            before = audit.snapshot(obj)
            audit.apply_changes(obj, v)
            updated += 1
        if attendees is not None:
            obj.attendees = [MeetingAttendee(employee_id=e) for e in dict.fromkeys(a for a in attendees if isinstance(a, int))]
        if actions is not None:
            obj.action_items = [ActionItem(**a) for a in actions]
        if entity == "tasks" and getattr(obj, "status", None) == TaskStatus.completed:
            obj.progress = 100
        if spec.name in audit_entities():
            audit.record_change(db, principal, "create" if before is None else "update", obj, before,
                                summary=f"Imported {spec.name[:-1] if spec.name.endswith('s') else spec.name} "
                                        f"'{getattr(obj, 'name', None) or getattr(obj, 'title', None) or obj.id}'")
        else:
            db.flush()
        if entity == "employees":
            new_people[obj.name.lower()] = obj.id
            if mgr_new:
                deferred_managers.append((obj, mgr_new[4:]))
    for emp, mgr_name in deferred_managers:
        mid = new_people.get(mgr_name.lower())
        if mid and mid != emp.id:
            emp.manager_id = mid
    db.flush()
    audit.log(db, principal, "import", entity, None,
              f"Imported {spec.sheet}: {created} created, {updated} updated, "
              f"{pv['summary']['error'] + pv['summary']['duplicate']} skipped")
    return {"entity": entity, "created": created, "updated": updated,
            "unchanged": pv["summary"]["unchanged"], "skipped": pv["summary"]["error"] + pv["summary"]["duplicate"],
            "teams_created": list(teams_created), "errors": [
                {"row": r["row"], "label": r["label"], "errors": r["errors"]} for r in pv["rows"] if r["errors"]]}


def audit_entities() -> set[str]:
    return {"employees", "projects", "tasks", "feedback", "meetings"}


def _apply_hierarchy(db: Session, principal, v: dict) -> None:
    emp = db.get(Employee, v["employee_ref"])
    if v["relationship_type"] == "primary":
        new_mgr = v.get("manager_ref") if isinstance(v.get("manager_ref"), int) else None
        if would_create_cycle(db, emp.id, new_mgr):
            return
        before = audit.snapshot(emp)
        audit.apply_changes(emp, {"manager_id": new_mgr})
        audit.record_change(db, principal, "update", emp, before, summary=f"Imported manager for {emp.name}")
    else:
        db.add(ReportingLine(employee_id=emp.id, manager_id=v["manager_ref"],
                             relationship_type=RelationshipType(v["relationship_type"])))
        db.flush()


def template(entity: str) -> bytes:
    spec = SPECS[entity]
    wb = Workbook()
    ws = wb.active
    ws.title = spec.sheet[:31]
    ws.append([c.header + (" *" if c.required else "") for c in spec.columns if not c.export_only])
    for cell in ws[1]:
        cell.font = Font(bold=True)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
