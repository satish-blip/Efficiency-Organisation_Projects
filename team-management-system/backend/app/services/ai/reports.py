"""Deterministic report builders. Each returns (facts, markdown).

The facts dict is also what Claude receives when the AI narrative is enabled, so the written report
is always grounded in the same numbers the dashboards show.
"""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Employee, Feedback, Project, ProjectStatus, Task, TaskStatus
from app.services.ai import tools as T

REPORT_TYPES = {
    "weekly_summary": "Weekly Team Summary",
    "monthly_report": "Monthly Management Report",
    "development_summary": "Employee Development Summary",
    "project_health": "Project Health Report",
    "workload_analysis": "Workload Analysis",
    "performance_insights": "Performance Insights",
}


def _md_table(headers: list[str], rows: list[list]) -> str:
    if not rows:
        return "_None._\n"
    out = "| " + " | ".join(headers) + " |\n|" + "---|" * len(headers) + "\n"
    for r in rows:
        out += "| " + " | ".join("" if v is None else str(v).replace("|", "/") for v in r) + " |\n"
    return out


def _completed_since(db: Session, p, since: date) -> list:
    q = select(Task).where(Task.deleted_at.is_(None), Task.status == TaskStatus.completed,
                           Task.completed_at >= since)
    if (f := T.visible_tasks_filter(p)) is not None:
        q = q.where(f)
    return list(db.scalars(q))


def weekly_summary(db: Session, p) -> tuple[dict, str]:
    today = date.today()
    done = _completed_since(db, p, today - timedelta(days=7))
    risks = T.team_risks(db, p)
    due = T.task_list(db, p, "due_soon")["tasks"]
    wl = T.workload_overview(db, p)["people"]
    fb = db.scalar(select(func.count()).select_from(Feedback).where(
        Feedback.deleted_at.is_(None), Feedback.date >= today - timedelta(days=7),
        *([Feedback.employee_id.in_(p.scope or {-1})] if p.scope is not None else [])))
    facts = {"week_ending": today.isoformat(), "tasks_completed": len(done), "feedback_given": fb,
             "overdue_tasks": risks["overdue_tasks"], "blocked": risks["blocked_tasks"],
             "red_projects": [r["name"] for r in risks["red_projects"]], "amber_projects": risks["amber_projects"],
             "overloaded": risks["overloaded_people"], "available": [w["name"] for w in wl if w["status"] == "available"],
             "due_next_14_days": due[:15]}
    md = f"# Weekly Team Summary - week ending {today:%d %b %Y}\n\n"
    md += (f"- **{len(done)}** tasks completed this week, **{fb}** feedback records added.\n"
           f"- **{risks['overdue_tasks']}** overdue tasks; **{len(risks['blocked_tasks'])}** blocked or waiting.\n"
           f"- Projects at risk: {', '.join(facts['red_projects']) or 'none'} (red); "
           f"{', '.join(facts['amber_projects']) or 'none'} (amber).\n"
           f"- Overloaded: {', '.join(facts['overloaded']) or 'nobody'}. "
           f"Capacity available: {', '.join(facts['available']) or 'nobody'}.\n\n")
    md += "## Due in the next 14 days\n" + _md_table(
        ["Task", "Owner", "Project", "Due", "Status"],
        [[t["task"], t["assignee"], t["project"], t["due"], t["status"]] for t in due[:15]])
    md += "\n## Blocked / waiting\n" + _md_table(
        ["Task", "Owner", "Project", "Due"], [[t["task"], t["assignee"], t["project"], t["due"]]
                                              for t in risks["blocked_tasks"]])
    return facts, md


def project_health(db: Session, p) -> tuple[dict, str]:
    projects = T.projects_overview(db, p)["projects"]
    order = {"red": 0, "amber": 1, "green": 2}
    projects.sort(key=lambda r: (order[r["health"]], -(r["schedule_gap_pct"] or 0)))
    facts = {"projects": projects}
    md = f"# Project Health Report - {date.today():%d %b %Y}\n\n"
    md += (f"**{sum(r['health'] == 'red' for r in projects)}** red, **{sum(r['health'] == 'amber' for r in projects)}"
           f"** amber, **{sum(r['health'] == 'green' for r in projects)}** green of {len(projects)} active projects.\n\n")
    md += _md_table(["Project", "Client", "Manager", "Status", "Progress", "End", "Health", "Issues"],
                    [[r["name"], r["client"], r["manager"], r["status"].replace("_", " "), f"{r['progress']}%",
                      r["end_date"], r["health"].upper(), "; ".join(r["issues"])] for r in projects])
    return facts, md


def workload_analysis(db: Session, p) -> tuple[dict, str]:
    people = T.workload_overview(db, p)["people"]
    people.sort(key=lambda r: (-r["allocation_pct"], -r["open_tasks"]))
    facts = {"people": people}
    avg = round(sum(r["allocation_pct"] for r in people) / len(people), 1) if people else 0
    md = f"# Workload Analysis - {date.today():%d %b %Y}\n\nAverage allocation **{avg}%** across {len(people)} people.\n\n"
    for label in ("overloaded", "balanced", "available"):
        group = [r for r in people if r["status"] == label]
        md += f"## {label.title()} ({len(group)})\n" + _md_table(
            ["Person", "Team", "Allocation", "Open tasks", "Overdue", "Blocked"],
            [[r["name"], r["team"], f"{r['allocation_pct']}%", r["open_tasks"], r["overdue_tasks"], r["blocked_tasks"]]
             for r in group]) + "\n"
    return facts, md


def development_summary(db: Session, p, person: str) -> tuple[dict, str]:
    work = T.person_work(db, p, person)
    fb = T.recent_feedback(db, p, person, 20)
    facts = {"work": work, "feedback": fb}
    trend = fb.get("rating_trend") or {}
    md = f"# Development Summary - {work['person']}\n\n*{work.get('job_title') or ''}*\n\n"
    md += (f"Rating trend: **{trend.get('direction', 'n/a')}** (recent avg {trend.get('recent_avg')}, "
           f"previous {trend.get('previous_avg')}).\n\n")
    open_fu = [f for f in fb["feedback"] if f["follow_up"] and f["follow_up_status"] != "done"]
    md += "## Open development actions\n" + _md_table(["Date", "From", "Action", "Status"], [
        [f["date"], f["by"], f["follow_up"], f["follow_up_status"]] for f in open_fu])
    md += "\n## Recent feedback\n" + _md_table(["Date", "Type", "From", "Rating", "Comments"], [
        [f["date"], f["type"], f["by"], f["rating"], f["comments"][:160]] for f in fb["feedback"]])
    md += "\n## Current work\n" + _md_table(["Project", "Allocation", "Status"], [
        [x["project"], f"{x['allocation_pct']}%", x["status"]] for x in work["current_projects"]])
    return facts, md


def performance_insights(db: Session, p) -> tuple[dict, str]:
    ids = p.scope
    q = select(Employee).where(Employee.deleted_at.is_(None))
    if ids is not None:
        q = q.where(Employee.id.in_(ids or {-1}))
    rows = []
    for e in db.scalars(q.order_by(Employee.name)):
        tr = T.rating_trend(db, e.id)
        n = db.scalar(select(func.count()).select_from(Feedback).where(Feedback.employee_id == e.id,
                                                                        Feedback.deleted_at.is_(None)))
        done = db.scalar(select(func.count()).select_from(Task).where(
            Task.assignee_id == e.id, Task.status == TaskStatus.completed, Task.deleted_at.is_(None),
            Task.completed_at >= date.today() - timedelta(days=90)))
        rows.append({"name": e.name, "feedback_count": n, "trend": tr["direction"], "recent_avg": tr["recent_avg"],
                     "tasks_completed_90d": done})
    facts = {"people": rows, "monthly_feedback": T.feedback_overview(db, p)["monthly"]}
    md = f"# Performance Insights - {date.today():%d %b %Y}\n\n"
    for label in ("improving", "declining"):
        names = [r["name"] for r in rows if r["trend"] == label]
        md += f"- **{label.title()}:** {', '.join(names) or 'none'}\n"
    md += "\n" + _md_table(["Person", "Feedback items", "Rating trend", "Recent avg", "Tasks done (90d)"],
                           [[r["name"], r["feedback_count"], r["trend"], r["recent_avg"], r["tasks_completed_90d"]]
                            for r in rows])
    return facts, md


def monthly_report(db: Session, p) -> tuple[dict, str]:
    today = date.today()
    ph_f, ph_md = project_health(db, p)
    wl_f, wl_md = workload_analysis(db, p)
    done = _completed_since(db, p, today - timedelta(days=30))
    completed_projects = db.scalars(select(Project).where(Project.status == ProjectStatus.completed,
                                                          Project.deleted_at.is_(None),
                                                          Project.updated_at >= today - timedelta(days=30))).all()
    risks = T.team_risks(db, p)
    facts = {"month": today.strftime("%B %Y"), "tasks_completed_30d": len(done),
             "projects_completed_30d": [x.name for x in completed_projects], "risks": risks,
             "project_health": ph_f, "workload": wl_f}
    md = f"# Monthly Management Report - {today:%B %Y}\n\n## Highlights\n"
    md += (f"- {len(done)} tasks completed in the last 30 days.\n"
           f"- Projects completed: {', '.join(facts['projects_completed_30d']) or 'none'}.\n"
           f"- {risks['overdue_tasks']} overdue tasks, {len(risks['blocked_tasks'])} blocked.\n"
           f"- Overloaded: {', '.join(risks['overloaded_people']) or 'nobody'}.\n"
           f"- No feedback in 90 days: {', '.join(risks['no_feedback_in_90_days'][:10]) or 'nobody'}.\n\n")
    md += ph_md.split("\n", 2)[2] + "\n" + "## Workload\n" + wl_md.split("\n", 2)[2]
    return facts, md


def build(db: Session, p, report_type: str, person: str | None = None) -> tuple[str, dict, str]:
    if report_type == "development_summary":
        if not person:
            raise T.ToolError("Choose a person for the development summary.")
        facts, md = development_summary(db, p, person)
    else:
        fn = {"weekly_summary": weekly_summary, "monthly_report": monthly_report, "project_health": project_health,
              "workload_analysis": workload_analysis, "performance_insights": performance_insights}.get(report_type)
        if not fn:
            raise T.ToolError("Unknown report type")
        facts, md = fn(db, p)
    return REPORT_TYPES[report_type], facts, md
