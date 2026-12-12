"""Batch serializers that resolve display names in one query."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.common import names
from app.models import Feedback, Meeting, Project, Task, TaskStatus
from app.schemas import ActionItemOut, FeedbackOut, MeetingOut, TaskOut


def tasks_out(db: Session, tasks: list[Task]) -> list[TaskOut]:
    today = date.today()
    en = names(db, [t.assignee_id for t in tasks])
    pids = {t.project_id for t in tasks if t.project_id}
    pn = dict(db.execute(select(Project.id, Project.name).where(Project.id.in_(pids or {-1}))).all())
    return [TaskOut(id=t.id, name=t.name, description=t.description, assignee_id=t.assignee_id,
                    assignee_name=en.get(t.assignee_id), project_id=t.project_id, project_name=pn.get(t.project_id),
                    priority=t.priority, due_date=t.due_date, progress=t.progress, status=t.status,
                    completed_at=t.completed_at, version=t.version,
                    is_overdue=bool(t.due_date and t.due_date < today and t.status != TaskStatus.completed))
            for t in tasks]


def feedback_out(db: Session, items: list[Feedback]) -> list[FeedbackOut]:
    en = names(db, [f.employee_id for f in items] + [f.reviewer_id for f in items])
    return [FeedbackOut(id=f.id, date=f.date, employee_id=f.employee_id, employee_name=en.get(f.employee_id),
                        reviewer_id=f.reviewer_id, reviewer_name=en.get(f.reviewer_id), feedback_type=f.feedback_type,
                        comments=f.comments, rating=f.rating, follow_up_actions=f.follow_up_actions,
                        follow_up_status=f.follow_up_status, project_id=f.project_id, meeting_id=f.meeting_id,
                        version=f.version) for f in items]


def meetings_out(db: Session, items: list[Meeting]) -> list[MeetingOut]:
    en = names(db, [a.employee_id for m in items for a in m.attendees])
    pids = {m.project_id for m in items if m.project_id}
    pn = dict(db.execute(select(Project.id, Project.name).where(Project.id.in_(pids or {-1}))).all())
    fb: dict[int, list[int]] = {}
    mids = [m.id for m in items]
    for fid, mid in db.execute(select(Feedback.id, Feedback.meeting_id).where(
            Feedback.meeting_id.in_(mids or [-1]), Feedback.deleted_at.is_(None))):
        fb.setdefault(mid, []).append(fid)
    return [MeetingOut(id=m.id, date=m.date, meeting_type=m.meeting_type, title=m.title, notes=m.notes,
                       decisions=m.decisions, project_id=m.project_id, project_name=pn.get(m.project_id),
                       attendee_ids=[a.employee_id for a in m.attendees],
                       attendee_names=[en.get(a.employee_id, "?") for a in m.attendees],
                       action_items=[ActionItemOut.model_validate(ai) for ai in m.action_items],
                       feedback_ids=fb.get(m.id, []), version=m.version) for m in items]
