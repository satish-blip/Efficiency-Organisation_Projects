"""Read-only data tools used by the AI assistant.

Every tool runs with the caller's :class:`Principal`, so the assistant can never reveal data the user
could not already see in the UI (managers -> their scope, employees -> themselves).
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.feedback import feedback_filter
from app.api.serial import feedback_out, tasks_out
from app.api.tasks import visible_tasks_filter
from app.models import Employee, Feedback, Project, ProjectMember, ProjectStatus, Task, TaskStatus, Team
from app.services.analytics import feedback_trends, projects_with_health, rating_trend, workload
from app.services.hierarchy import reporting_chain


class ToolError(Exception):
    pass


def _find_employee(db: Session, name: str) -> Employee:
    name = (name or "").strip()
    if not name:
        raise ToolError("Please name a person.")
    exact = db.scalars(select(Employee).where(func.lower(Employee.name) == name.lower(),
                                              Employee.deleted_at.is_(None))).all()
    if len(exact) == 1:
        return exact[0]
    cands = db.scalars(select(Employee).where(Employee.deleted_at.is_(None), or_(
        Employee.name.ilike(f"%{name}%"), *[Employee.name.ilike(f"%{part}%") for part in name.split() if len(part) > 2]
    )).limit(6)).all()
    if len(cands) == 1:
        return cands[0]
    if not cands:
        raise ToolError(f"I couldn't find anyone called '{name}'.")
    raise ToolError(f"'{name}' matches several people: {', '.join(c.name for c in cands)}. Which one?")


def _find_project(db: Session, name: str) -> Project:
    cands = db.scalars(select(Project).where(Project.deleted_at.is_(None), Project.name.ilike(f"%{name.strip()}%"))
                       .limit(6)).all()
    exact = [c for c in cands if c.name.lower() == name.strip().lower()]
    if len(exact) == 1 or len(cands) == 1:
        return (exact or cands)[0]
    if not cands:
        raise ToolError(f"I couldn't find a project called '{name}'.")
    raise ToolError(f"'{name}' matches several projects: {', '.join(c.name for c in cands)}.")


def _iso(v):
    return v.isoformat() if isinstance(v, date) else v


def _task_brief(t) -> dict:
    return {"task": t.name, "assignee": t.assignee_name, "project": t.project_name, "status": t.status.value,
            "priority": t.priority.value, "due": _iso(t.due_date), "progress": t.progress, "overdue": t.is_overdue}


# --------------------------------------------------------------------------- tools
def reporting_structure(db: Session, p, person: str) -> dict:
    e = _find_employee(db, person)
    chain = reporting_chain(db, e.id)
    reports = db.scalars(select(Employee).where(Employee.manager_id == e.id, Employee.deleted_at.is_(None))).all()
    team = db.get(Team, e.team_id) if e.team_id else None
    return {"person": e.name, "job_title": e.job_title, "team": team.name if team else None,
            "manager": chain[0].name if chain else None,
            "reporting_chain_up": [f"{m.name} ({m.job_title or 'n/a'})" for m in chain],
            "direct_reports": [f"{r.name} ({r.job_title or 'n/a'})" for r in reports]}


def org_overview(db: Session, p) -> dict:
    emps = db.execute(select(Employee.id, Employee.name, Employee.job_title, Employee.manager_id)
                      .where(Employee.deleted_at.is_(None))).all()
    by_id = {e.id: e for e in emps}
    return {"people": len(emps), "lines": [
        f"{e.name} ({e.job_title or 'n/a'}) reports to {by_id[e.manager_id].name if e.manager_id in by_id else 'nobody (top)'}"
        for e in sorted(emps, key=lambda x: x.name)][:300]}


def person_work(db: Session, p, person: str) -> dict:
    e = _find_employee(db, person)
    today = date.today()
    projects = db.execute(select(Project.name, Project.status, ProjectMember.allocation_pct, ProjectMember.role)
                          .join(ProjectMember, ProjectMember.project_id == Project.id)
                          .where(ProjectMember.employee_id == e.id, Project.deleted_at.is_(None),
                                 Project.status != ProjectStatus.completed,
                                 or_(ProjectMember.end_date.is_(None), ProjectMember.end_date >= today))).all()
    out: dict[str, Any] = {"person": e.name, "job_title": e.job_title,
                           "current_projects": [{"project": n, "status": s.value, "allocation_pct": a, "role": r}
                                                for n, s, a, r in projects]}
    if p.can_see_employee(e.id):
        tasks = tasks_out(db, list(db.scalars(select(Task).where(
            Task.assignee_id == e.id, Task.deleted_at.is_(None), Task.status != TaskStatus.completed)
            .order_by(Task.due_date.asc().nullslast()))))
        out["open_tasks"] = [_task_brief(t) for t in tasks]
        out["workload"] = (workload(db, {e.id}) or [None])[0]
    else:
        out["note"] = "Task details are only visible to this person's managers."
    return out


def projects_overview(db: Session, p, status: str | None = None, health: str | None = None) -> dict:
    q = select(Project).where(Project.deleted_at.is_(None))
    if status and status != "active":
        q = q.where(Project.status == ProjectStatus(status))
    elif status == "active" or not status:
        q = q.where(Project.status != ProjectStatus.completed)
    rows = projects_with_health(db, list(db.scalars(q)))
    if health:
        rows = [r for r in rows if r["health"] == health]
    return {"projects": [{"name": r["name"], "client": r["client"], "status": r["status"].value,
                          "manager": r["project_manager_name"], "end_date": _iso(r["end_date"]),
                          "progress": r["progress"], "health": r["health"], "issues": r["health_reasons"],
                          "schedule_gap_pct": r["schedule_gap"]} for r in rows]}


def project_detail(db: Session, p, project: str) -> dict:
    pr = _find_project(db, project)
    h = projects_with_health(db, [pr])[0]
    q = select(Task).where(Task.project_id == pr.id, Task.deleted_at.is_(None))
    if (f := visible_tasks_filter(p)) is not None:
        q = q.where(f)
    tasks = tasks_out(db, list(db.scalars(q.order_by(Task.due_date.asc().nullslast()))))
    members = db.execute(select(Employee.name, ProjectMember.allocation_pct, ProjectMember.role)
                         .join(ProjectMember, ProjectMember.employee_id == Employee.id)
                         .where(ProjectMember.project_id == pr.id)).all()
    return {"project": pr.name, "client": pr.client, "status": pr.status.value, "manager": h["project_manager_name"],
            "start": _iso(pr.start_date), "end": _iso(pr.end_date), "health": h["health"], "issues": h["health_reasons"],
            "progress": h["progress"], "team": [{"name": n, "allocation_pct": a, "role": r} for n, a, r in members],
            "tasks": [_task_brief(t) for t in tasks]}


def workload_overview(db: Session, p) -> dict:
    rows = workload(db, p.scope)
    return {"people": [{k: r[k] for k in ("name", "job_title", "team", "allocation_pct", "open_tasks", "overdue_tasks",
                                          "blocked_tasks", "due_this_week", "status")} for r in rows],
            "thresholds": "overloaded = allocation > 100% or heavy open-task load; available = allocation < 70%"}


def recent_feedback(db: Session, p, person: str | None = None, limit: int = 10) -> dict:
    q = select(Feedback).where(Feedback.deleted_at.is_(None))
    if (f := feedback_filter(p)) is not None:
        q = q.where(f)
    who = None
    if person:
        e = _find_employee(db, person)
        if not p.can_see_employee(e.id):
            raise ToolError(f"You don't have access to feedback for {e.name}.")
        q = q.where(Feedback.employee_id == e.id)
        who = e
    items = feedback_out(db, list(db.scalars(q.order_by(Feedback.date.desc()).limit(min(limit, 50)))))
    out = {"feedback": [{"date": _iso(f.date), "for": f.employee_name, "by": f.reviewer_name,
                         "type": f.feedback_type.value, "rating": f.rating, "comments": f.comments,
                         "follow_up": f.follow_up_actions, "follow_up_status": f.follow_up_status.value} for f in items]}
    if who:
        out["rating_trend"] = rating_trend(db, who.id)
    return out


def task_list(db: Session, p, filter: str = "overdue", project: str | None = None) -> dict:
    today = date.today()
    q = select(Task).where(Task.deleted_at.is_(None), Task.status != TaskStatus.completed)
    if (f := visible_tasks_filter(p)) is not None:
        q = q.where(f)
    if project:
        q = q.where(Task.project_id == _find_project(db, project).id)
    if filter == "overdue":
        q = q.where(Task.due_date < today)
    elif filter == "blocked":
        q = q.where(Task.status.in_([TaskStatus.blocked, TaskStatus.waiting]))
    elif filter == "due_soon":
        q = q.where(Task.due_date >= today, Task.due_date <= today + timedelta(days=14))
    tasks = tasks_out(db, list(db.scalars(q.order_by(Task.due_date.asc().nullslast()).limit(100))))
    return {"filter": filter, "count": len(tasks), "tasks": [_task_brief(t) for t in tasks]}


def team_risks(db: Session, p) -> dict:
    wl = workload(db, p.scope)
    projects = projects_overview(db, p)["projects"]
    today = date.today()
    q = select(Task).where(Task.deleted_at.is_(None), Task.status != TaskStatus.completed)
    if (f := visible_tasks_filter(p)) is not None:
        q = q.where(f)
    open_tasks = tasks_out(db, list(db.scalars(q)))
    stale_fb = []
    for w in wl:
        last = db.scalar(select(func.max(Feedback.date)).where(Feedback.employee_id == w["employee_id"],
                                                                Feedback.deleted_at.is_(None)))
        if not last or last < today - timedelta(days=90):
            stale_fb.append(w["name"])
    key_person = db.execute(select(Employee.name, func.count(ProjectMember.id))
                            .join(ProjectMember, ProjectMember.employee_id == Employee.id)
                            .join(Project, Project.id == ProjectMember.project_id)
                            .where(Project.status == ProjectStatus.in_progress, Project.deleted_at.is_(None))
                            .group_by(Employee.name).having(func.count(ProjectMember.id) >= 4)).all()
    return {"overloaded_people": [w["name"] for w in wl if w["status"] == "overloaded"],
            "red_projects": [pr for pr in projects if pr["health"] == "red"],
            "amber_projects": [pr["name"] for pr in projects if pr["health"] == "amber"],
            "overdue_tasks": sum(1 for t in open_tasks if t.is_overdue),
            "blocked_tasks": [_task_brief(t) for t in open_tasks if t.status in (TaskStatus.blocked, TaskStatus.waiting)][:20],
            "people_spread_across_4plus_projects": [f"{n} ({c})" for n, c in key_person],
            "no_feedback_in_90_days": stale_fb[:30],
            "unassigned_open_tasks": sum(1 for t in open_tasks if not t.assignee_id)}


def feedback_overview(db: Session, p) -> dict:
    return {"monthly": feedback_trends(db, p.scope, 6)}


TOOLS = {
    "reporting_structure": (reporting_structure, "Who a person reports to, their reporting chain and direct reports.",
                            {"person": {"type": "string", "description": "Person's name (partial is fine)"}}, ["person"]),
    "org_overview": (org_overview, "Every person and who they report to (whole organisation).", {}, []),
    "person_work": (person_work, "What a person is currently working on: projects, allocation, open tasks, workload.",
                    {"person": {"type": "string"}}, ["person"]),
    "projects_overview": (projects_overview,
                          "Projects with status, progress, health (green/amber/red), issues and schedule gap. "
                          "A positive schedule_gap_pct means the project is behind schedule.",
                          {"status": {"type": "string", "enum": ["active", "not_started", "in_progress", "on_hold",
                                                                 "completed"]},
                           "health": {"type": "string", "enum": ["green", "amber", "red"]}}, []),
    "project_detail": (project_detail, "One project's team, health and all its tasks.",
                       {"project": {"type": "string"}}, ["project"]),
    "workload_overview": (workload_overview, "Workload and capacity for everyone the user can see.", {}, []),
    "recent_feedback": (recent_feedback, "Recent feedback (optionally for one person) and their rating trend.",
                        {"person": {"type": "string"}, "limit": {"type": "integer"}}, []),
    "task_list": (task_list, "List open tasks: overdue, blocked/waiting, due in next 14 days, or all open.",
                  {"filter": {"type": "string", "enum": ["overdue", "blocked", "due_soon", "open"]},
                   "project": {"type": "string"}}, []),
    "team_risks": (team_risks, "Risk signals: overload, red/amber projects, overdue/blocked work, key-person "
                               "concentration, people without recent feedback.", {}, []),
    "feedback_overview": (feedback_overview, "Monthly feedback counts and average ratings (last 6 months).", {}, []),
}


def claude_tool_definitions() -> list[dict]:
    return [{"name": n, "description": d,
             "input_schema": {"type": "object", "properties": props, "required": req, "additionalProperties": False}}
            for n, (_, d, props, req) in TOOLS.items()]


def run_tool(db: Session, p, name: str, args: dict) -> dict:
    if name not in TOOLS:
        raise ToolError(f"Unknown tool {name}")
    fn = TOOLS[name][0]
    allowed = set(TOOLS[name][2])
    return fn(db, p, **{k: v for k, v in (args or {}).items() if k in allowed})
