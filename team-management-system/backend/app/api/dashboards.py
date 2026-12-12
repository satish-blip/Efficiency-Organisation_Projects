"""Module 7 - Dashboards & Reporting (executive, manager, employee)."""
from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serial import feedback_out, tasks_out
from app.core.deps import Principal, get_principal, require_manager
from app.db import get_db
from app.models import (
    ActionItem,
    Employee,
    Feedback,
    FollowUpStatus,
    Meeting,
    Milestone,
    MilestoneStatus,
    Project,
    ProjectMember,
    ProjectStatus,
    Task,
    TaskStatus,
)
from app.services.analytics import feedback_trends, projects_with_health, workload

router = APIRouter(prefix="/dashboards", tags=["dashboards"])


def _active_projects(db: Session) -> list[Project]:
    return list(db.scalars(select(Project).where(Project.deleted_at.is_(None),
                                                 Project.status != ProjectStatus.completed)))


def _upcoming_milestones(db: Session, project_ids: set[int] | None, days: int = 30) -> list[dict]:
    today = date.today()
    q = select(Milestone, Project.name).join(Project, Project.id == Milestone.project_id).where(
        Project.deleted_at.is_(None), Milestone.status == MilestoneStatus.pending,
        Milestone.due_date <= today + timedelta(days=days)).order_by(Milestone.due_date)
    if project_ids is not None:
        q = q.where(Project.id.in_(project_ids or {-1}))
    return [{"id": m.id, "name": m.name, "due_date": m.due_date, "project_id": m.project_id, "project_name": pn,
             "overdue": bool(m.due_date and m.due_date < today)} for m, pn in db.execute(q)]


@router.get("/executive")
def executive(db: Session = Depends(get_db), _: Principal = Depends(require_manager)):
    today = date.today()
    team_size = db.scalar(select(func.count()).select_from(Employee).where(Employee.deleted_at.is_(None)))
    projects = projects_with_health(db, _active_projects(db))
    wl = workload(db)
    open_tasks = db.scalar(select(func.count()).select_from(Task).where(
        Task.deleted_at.is_(None), Task.status != TaskStatus.completed))
    overdue = db.scalar(select(func.count()).select_from(Task).where(
        Task.deleted_at.is_(None), Task.status != TaskStatus.completed, Task.due_date < today))
    blocked = db.scalar(select(func.count()).select_from(Task).where(
        Task.deleted_at.is_(None), Task.status == TaskStatus.blocked))
    status_counts = dict(db.execute(select(Project.status, func.count()).where(Project.deleted_at.is_(None))
                                    .group_by(Project.status)).all())
    task_status = dict(db.execute(select(Task.status, func.count()).where(Task.deleted_at.is_(None))
                                  .group_by(Task.status)).all())
    utilisation = round(sum(min(w["allocation_pct"], 150) for w in wl) / len(wl), 1) if wl else 0
    return {
        "team_size": team_size,
        "active_projects": sum(1 for p in projects if p["status"] == ProjectStatus.in_progress),
        "projects_by_status": {k.value: v for k, v in status_counts.items()},
        "project_health": {h: sum(1 for p in projects if p["health"] == h) for h in ("green", "amber", "red")},
        "at_risk_projects": sorted([p for p in projects if p["health"] != "green"],
                                   key=lambda p: (p["health"] != "red", -p["schedule_gap"]))[:8],
        "open_tasks": open_tasks, "overdue_tasks": overdue, "blocked_tasks": blocked,
        "tasks_by_status": {k.value: v for k, v in task_status.items()},
        "capacity_utilisation_pct": utilisation,
        "workload_summary": {s: sum(1 for w in wl if w["status"] == s) for s in ("overloaded", "balanced", "available")},
        "overloaded": [w for w in wl if w["status"] == "overloaded"],
        "feedback_trends": feedback_trends(db, None, 6),
        "upcoming_milestones": _upcoming_milestones(db, None),
    }


@router.get("/manager")
def manager(employee_id: int | None = None, db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    """Manager view: direct reports, workload, allocation, recent feedback, deadlines, blocked work."""
    mgr_id = employee_id if (employee_id and p.can_see_employee(employee_id)) else p.employee_id
    today = date.today()
    if mgr_id:
        directs = list(db.scalars(select(Employee).where(Employee.manager_id == mgr_id, Employee.deleted_at.is_(None))
                                  .order_by(Employee.name)))
    else:  # admin without a linked employee record: top of the organisation
        directs = list(db.scalars(select(Employee).where(Employee.manager_id.is_(None), Employee.deleted_at.is_(None))))
    scope = p.scope if p.scope is not None else {e for (e,) in db.execute(
        select(Employee.id).where(Employee.deleted_at.is_(None)))}
    team_ids = scope - ({p.employee_id} if p.employee_id else set())
    wl = workload(db, team_ids)
    alloc_rows = db.execute(select(ProjectMember.employee_id, Employee.name, Project.id, Project.name,
                                   ProjectMember.allocation_pct)
                            .join(Project, Project.id == ProjectMember.project_id)
                            .join(Employee, Employee.id == ProjectMember.employee_id)
                            .where(ProjectMember.employee_id.in_(team_ids or {-1}), Project.deleted_at.is_(None),
                                   Project.status.in_([ProjectStatus.in_progress, ProjectStatus.not_started]))).all()
    allocation = [{"employee_id": e, "employee_name": en, "project_id": pid, "project_name": pn, "allocation_pct": a}
                  for e, en, pid, pn, a in alloc_rows]
    open_q = select(Task).where(Task.deleted_at.is_(None), Task.assignee_id.in_(team_ids or {-1}),
                                Task.status != TaskStatus.completed)
    upcoming = tasks_out(db, list(db.scalars(open_q.where(Task.due_date <= today + timedelta(days=14))
                                             .order_by(Task.due_date).limit(30))))
    blocked = tasks_out(db, list(db.scalars(open_q.where(Task.status.in_([TaskStatus.blocked, TaskStatus.waiting])))))
    recent_fb = feedback_out(db, list(db.scalars(select(Feedback).where(
        Feedback.deleted_at.is_(None), Feedback.employee_id.in_(team_ids or {-1}))
        .order_by(Feedback.date.desc()).limit(10))))
    no_recent_fb = [w for w in wl if not db.scalar(select(func.count()).select_from(Feedback).where(
        Feedback.employee_id == w["employee_id"], Feedback.deleted_at.is_(None),
        Feedback.date >= today - timedelta(days=90)))]
    pids = {a["project_id"] for a in allocation}
    return {
        "manager_id": mgr_id,
        "direct_reports": [{"id": d.id, "name": d.name, "job_title": d.job_title} for d in directs],
        "team_size": len(team_ids),
        "workload": wl,
        "overloaded": [w for w in wl if w["status"] == "overloaded"],
        "available": [w for w in wl if w["status"] == "available"],
        "allocation": allocation,
        "upcoming_deadlines": upcoming,
        "blocked_tasks": blocked,
        "recent_feedback": recent_fb,
        "no_feedback_90_days": [{"employee_id": w["employee_id"], "name": w["name"]} for w in no_recent_fb],
        "upcoming_milestones": _upcoming_milestones(db, pids),
    }


@router.get("/employee")
def employee(employee_id: int | None = None, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    eid = employee_id if (employee_id and p.can_see_employee(employee_id)) else p.employee_id
    if not eid:
        return {"employee": None}
    today = date.today()
    e = db.get(Employee, eid)
    projects = projects_with_health(db, list(db.scalars(select(Project).where(
        Project.deleted_at.is_(None), Project.status != ProjectStatus.completed,
        Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.employee_id == eid))))))
    tasks = tasks_out(db, list(db.scalars(select(Task).where(
        Task.deleted_at.is_(None), Task.assignee_id == eid, Task.status != TaskStatus.completed)
        .order_by(Task.due_date.asc().nullslast()))))
    fb = feedback_out(db, list(db.scalars(select(Feedback).where(
        Feedback.deleted_at.is_(None), Feedback.employee_id == eid).order_by(Feedback.date.desc()).limit(10))))
    dev_actions = [f for f in fb if f.follow_up_actions and f.follow_up_status != FollowUpStatus.done]
    actions = db.execute(select(ActionItem, Meeting.title, Meeting.date).join(Meeting, Meeting.id == ActionItem.meeting_id)
                         .where(ActionItem.owner_id == eid, ActionItem.done.is_(False),
                                Meeting.deleted_at.is_(None))).all()
    return {
        "employee": {"id": e.id, "name": e.name, "job_title": e.job_title} if e else None,
        "current_projects": projects,
        "tasks_due": tasks,
        "overdue_count": sum(1 for t in tasks if t.is_overdue),
        "due_this_week": sum(1 for t in tasks if t.due_date and today <= t.due_date <= today + timedelta(days=7)),
        "feedback_received": fb,
        "development_actions": dev_actions,
        "meeting_actions": [{"id": a.id, "description": a.description, "due_date": a.due_date, "meeting": t,
                             "meeting_date": d} for a, t, d in actions],
        "workload": (workload(db, {eid}) or [None])[0],
    }


@router.get("/workload")
def workload_view(db: Session = Depends(get_db), p: Principal = Depends(require_manager)):
    return workload(db, p.scope)
