"""Workload, capacity, project-health and feedback-trend calculations.

Everything here is plain SQL aggregation so it stays fast for a team of a few hundred people and
is reused by dashboards, reports and the AI assistant.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Employee,
    Feedback,
    Milestone,
    MilestoneStatus,
    Priority,
    Project,
    ProjectMember,
    ProjectStatus,
    Task,
    TaskStatus,
    Team,
)

PRIORITY_POINTS = {Priority.low: 1, Priority.medium: 2, Priority.high: 3, Priority.critical: 4}
ACTIVE_PROJECT = (ProjectStatus.not_started, ProjectStatus.in_progress, ProjectStatus.on_hold)


def _today() -> date:
    return date.today()


# --------------------------------------------------------------------------- workload
def workload(db: Session, employee_ids: set[int] | None = None, today: date | None = None) -> list[dict]:
    today = today or _today()
    s = get_settings()
    emp_q = select(Employee.id, Employee.name, Employee.job_title, Employee.manager_id, Team.name.label("team")) \
        .outerjoin(Team, Team.id == Employee.team_id).where(Employee.deleted_at.is_(None))
    if employee_ids is not None:
        emp_q = emp_q.where(Employee.id.in_(employee_ids or {-1}))
    emps = db.execute(emp_q.order_by(Employee.name)).all()

    alloc_rows = db.execute(
        select(ProjectMember.employee_id, func.sum(ProjectMember.allocation_pct), func.count(ProjectMember.id))
        .join(Project, Project.id == ProjectMember.project_id)
        .where(Project.deleted_at.is_(None), Project.status.in_([ProjectStatus.not_started, ProjectStatus.in_progress]),
               or_(ProjectMember.start_date.is_(None), ProjectMember.start_date <= today),
               or_(ProjectMember.end_date.is_(None), ProjectMember.end_date >= today))
        .group_by(ProjectMember.employee_id)).all()
    alloc = {r[0]: (int(r[1] or 0), int(r[2])) for r in alloc_rows}

    open_tasks = db.execute(
        select(Task.assignee_id, Task.priority, Task.status, Task.due_date)
        .where(Task.deleted_at.is_(None), Task.status != TaskStatus.completed, Task.assignee_id.is_not(None))).all()
    stats: dict[int, dict] = defaultdict(lambda: {"open": 0, "overdue": 0, "blocked": 0, "points": 0, "due_week": 0})
    for aid, prio, status, due in open_tasks:
        st = stats[aid]
        st["open"] += 1
        st["points"] += PRIORITY_POINTS.get(prio, 2)
        if status == TaskStatus.blocked:
            st["blocked"] += 1
        if due and due < today:
            st["overdue"] += 1
        elif due and due <= today + timedelta(days=7):
            st["due_week"] += 1

    out = []
    for e in emps:
        a, pc = alloc.get(e.id, (0, 0))
        st = stats.get(e.id, {"open": 0, "overdue": 0, "blocked": 0, "points": 0, "due_week": 0})
        if a > s.overload_allocation_pct or st["points"] > s.overload_task_points:
            status = "overloaded"
        elif a < s.available_allocation_pct and st["points"] <= s.overload_task_points // 2:
            status = "available"
        else:
            status = "balanced"
        out.append({"employee_id": e.id, "name": e.name, "job_title": e.job_title, "team": e.team,
                    "manager_id": e.manager_id, "allocation_pct": a, "available_pct": max(0, 100 - a),
                    "active_projects": pc, "open_tasks": st["open"], "overdue_tasks": st["overdue"],
                    "blocked_tasks": st["blocked"], "due_this_week": st["due_week"], "task_points": st["points"],
                    "status": status})
    return out


# --------------------------------------------------------------------------- project health
def project_stats(db: Session, project_ids: list[int], today: date | None = None) -> dict[int, dict]:
    today = today or _today()
    if not project_ids:
        return {}
    rows = db.execute(
        select(Task.project_id,
               func.count(Task.id),
               func.sum(case((Task.status != TaskStatus.completed, 1), else_=0)),
               func.sum(case((and_(Task.status != TaskStatus.completed, Task.due_date < today), 1), else_=0)),
               func.sum(case((Task.status == TaskStatus.blocked, 1), else_=0)),
               func.avg(case((Task.status == TaskStatus.completed, 100), else_=Task.progress)))
        .where(Task.project_id.in_(project_ids), Task.deleted_at.is_(None))
        .group_by(Task.project_id)).all()
    out = {pid: {"tasks": 0, "open_tasks": 0, "overdue_tasks": 0, "blocked_tasks": 0, "progress": 0,
                 "missed_milestones": 0, "members": 0} for pid in project_ids}
    for pid, total, open_, overdue, blocked, avg in rows:
        out[pid].update(tasks=total, open_tasks=int(open_ or 0), overdue_tasks=int(overdue or 0),
                        blocked_tasks=int(blocked or 0), progress=int(round(avg or 0)))
    for pid, n in db.execute(select(Milestone.project_id, func.count()).where(
            Milestone.project_id.in_(project_ids),
            or_(Milestone.status == MilestoneStatus.missed,
                and_(Milestone.status == MilestoneStatus.pending, Milestone.due_date < today)))
            .group_by(Milestone.project_id)):
        out[pid]["missed_milestones"] = n
    for pid, n in db.execute(select(ProjectMember.project_id, func.count()).where(
            ProjectMember.project_id.in_(project_ids)).group_by(ProjectMember.project_id)):
        out[pid]["members"] = n
    return out


def project_health(p: Project, st: dict, today: date | None = None) -> tuple[str, list[str], int]:
    """Return (health, reasons, schedule_gap). Health is green / amber / red."""
    today = today or _today()
    reasons: list[str] = []
    score = 0
    gap = 0
    if p.status == ProjectStatus.completed:
        return "green", ["Completed"], 0
    if p.end_date and p.end_date < today:
        reasons.append(f"Past end date ({p.end_date.isoformat()})")
        score += 3
    if p.start_date and p.end_date and p.end_date > p.start_date and st["tasks"]:
        elapsed = min(max((today - p.start_date).days / (p.end_date - p.start_date).days, 0), 1)
        gap = int(round(elapsed * 100 - st["progress"]))
        if gap > 30:
            reasons.append(f"Behind schedule: {st['progress']}% done vs {int(elapsed * 100)}% time elapsed")
            score += 2
        elif gap > 15:
            reasons.append(f"Slightly behind: {st['progress']}% done vs {int(elapsed * 100)}% time elapsed")
            score += 1
    if st["overdue_tasks"]:
        reasons.append(f"{st['overdue_tasks']} overdue task(s)")
        score += 2 if st["open_tasks"] and st["overdue_tasks"] / st["open_tasks"] > 0.25 else 1
    if st["blocked_tasks"]:
        reasons.append(f"{st['blocked_tasks']} blocked task(s)")
        score += 1
    if st["missed_milestones"]:
        reasons.append(f"{st['missed_milestones']} missed milestone(s)")
        score += 2
    if p.status == ProjectStatus.on_hold:
        reasons.append("On hold")
        score += 1
    health = "red" if score >= 3 else "amber" if score >= 1 else "green"
    return health, reasons, gap


def projects_with_health(db: Session, projects: list[Project], today: date | None = None) -> list[dict]:
    stats = project_stats(db, [p.id for p in projects], today)
    pm_names = dict(db.execute(select(Employee.id, Employee.name).where(
        Employee.id.in_({p.project_manager_id for p in projects if p.project_manager_id} or {-1}))).all())
    out = []
    for p in projects:
        st = stats[p.id]
        health, reasons, gap = project_health(p, st, today)
        out.append({"id": p.id, "name": p.name, "client": p.client, "description": p.description,
                    "start_date": p.start_date, "end_date": p.end_date, "status": p.status, "priority": p.priority,
                    "project_manager_id": p.project_manager_id,
                    "project_manager_name": pm_names.get(p.project_manager_id),
                    "member_count": st["members"], "open_tasks": st["open_tasks"], "progress": st["progress"],
                    "overdue_tasks": st["overdue_tasks"], "blocked_tasks": st["blocked_tasks"],
                    "schedule_gap": gap, "health": health, "health_reasons": reasons, "version": p.version})
    return out


# --------------------------------------------------------------------------- feedback trends
def feedback_trends(db: Session, employee_ids: set[int] | None = None, months: int = 12,
                    today: date | None = None) -> list[dict]:
    today = today or _today()
    start = (today.replace(day=1) - timedelta(days=31 * (months - 1))).replace(day=1)
    month = func.to_char(Feedback.date, "YYYY-MM")
    q = select(month, Feedback.feedback_type, func.count(), func.avg(Feedback.rating)) \
        .where(Feedback.deleted_at.is_(None), Feedback.date >= start).group_by(month, Feedback.feedback_type)
    if employee_ids is not None:
        q = q.where(Feedback.employee_id.in_(employee_ids or {-1}))
    buckets: dict[str, dict] = {}
    cur = start
    while cur <= today:
        key = cur.strftime("%Y-%m")
        buckets[key] = {"month": key, "count": 0, "avg_rating": None, "_r": [], "by_type": {}}
        cur = (cur + timedelta(days=32)).replace(day=1)
    for m, ftype, n, avg in db.execute(q):
        b = buckets.get(m)
        if not b:
            continue
        b["count"] += n
        b["by_type"][ftype.value] = n
        if avg is not None:
            b["_r"].append((float(avg), n))
    for b in buckets.values():
        r = b.pop("_r")
        if r:
            b["avg_rating"] = round(sum(a * n for a, n in r) / sum(n for _, n in r), 2)
    return list(buckets.values())


def rating_trend(db: Session, employee_id: int) -> dict:
    """Compare the average rating of the last 3 rated items against the 3 before them."""
    ratings = [r for (r,) in db.execute(select(Feedback.rating).where(
        Feedback.employee_id == employee_id, Feedback.deleted_at.is_(None), Feedback.rating.is_not(None))
        .order_by(Feedback.date.desc()).limit(6))]
    if len(ratings) < 2:
        return {"direction": "insufficient-data", "recent_avg": ratings[0] if ratings else None, "previous_avg": None}
    split = 3 if len(ratings) >= 4 else len(ratings) // 2
    recent, prev = ratings[:split], ratings[split:]
    ra, pa = sum(recent) / len(recent), sum(prev) / len(prev)
    direction = "improving" if ra - pa >= 0.4 else "declining" if pa - ra >= 0.4 else "stable"
    return {"direction": direction, "recent_avg": round(ra, 2), "previous_avg": round(pa, 2)}
