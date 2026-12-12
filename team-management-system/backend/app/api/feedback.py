"""Module 5 (Feedback & Development) and Module 6 (Meeting Notes)."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.api.common import ensure_employee, ensure_project, get_or_404, names
from app.api.serial import feedback_out, meetings_out
from app.core.deps import Principal, forbid, get_principal
from app.db import get_db
from app.models import (
    ActionItem,
    Feedback,
    FeedbackType,
    FollowUpStatus,
    Meeting,
    MeetingAttendee,
    MeetingType,
    Project,
)
from app.schemas import (
    FeedbackCreate,
    FeedbackOut,
    FeedbackUpdate,
    MeetingCreate,
    MeetingOut,
    MeetingUpdate,
)
from app.services import audit
from app.services.analytics import feedback_trends, rating_trend

router = APIRouter(tags=["feedback"])
PEER_TYPES = {FeedbackType.peer, FeedbackType.project}


# --------------------------------------------------------------------------- feedback
def feedback_filter(p: Principal):
    if p.scope is None:
        return None
    return or_(Feedback.employee_id.in_(p.scope or {-1}), Feedback.reviewer_id == (p.employee_id or -1))


def can_edit_feedback(p: Principal, f: Feedback) -> bool:
    return p.is_admin or (p.employee_id is not None and f.reviewer_id == p.employee_id) or (
        p.is_manager and p.can_manage_employee(f.employee_id) and f.employee_id != p.employee_id)


@router.get("/feedback", response_model=list[FeedbackOut])
def list_feedback(employee_id: int | None = None, reviewer_id: int | None = None,
                  feedback_type: FeedbackType | None = None, project_id: int | None = None,
                  follow_up_open: bool = False, date_from: date | None = None, date_to: date | None = None,
                  db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    stmt = select(Feedback).where(Feedback.deleted_at.is_(None))
    if (f := feedback_filter(p)) is not None:
        stmt = stmt.where(f)
    if employee_id:
        stmt = stmt.where(Feedback.employee_id == employee_id)
    if reviewer_id:
        stmt = stmt.where(Feedback.reviewer_id == reviewer_id)
    if feedback_type:
        stmt = stmt.where(Feedback.feedback_type == feedback_type)
    if project_id:
        stmt = stmt.where(Feedback.project_id == project_id)
    if follow_up_open:
        stmt = stmt.where(Feedback.follow_up_status.in_([FollowUpStatus.open, FollowUpStatus.in_progress]))
    if date_from:
        stmt = stmt.where(Feedback.date >= date_from)
    if date_to:
        stmt = stmt.where(Feedback.date <= date_to)
    return feedback_out(db, list(db.scalars(stmt.order_by(Feedback.date.desc(), Feedback.id.desc()))))


@router.get("/feedback/trends")
def trends(employee_id: int | None = None, months: int = 12, db: Session = Depends(get_db),
           p: Principal = Depends(get_principal)):
    if employee_id:
        if not p.can_see_employee(employee_id):
            raise forbid()
        ids = {employee_id}
    else:
        ids = p.scope
    return {"monthly": feedback_trends(db, ids, months),
            "rating_trend": rating_trend(db, employee_id) if employee_id else None}


@router.get("/feedback/timeline/{employee_id}")
def coaching_timeline(employee_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Development log: feedback + 1:1/coaching meetings + follow-ups, newest first."""
    if not p.can_see_employee(employee_id):
        raise forbid()
    fb = feedback_out(db, list(db.scalars(select(Feedback).where(Feedback.employee_id == employee_id,
                                                                  Feedback.deleted_at.is_(None)))))
    meetings = list(db.scalars(select(Meeting).where(
        Meeting.deleted_at.is_(None),
        exists().where(MeetingAttendee.meeting_id == Meeting.id, MeetingAttendee.employee_id == employee_id))))
    items = [{"kind": "feedback", "date": f.date, "title": f"{f.feedback_type.value.replace('_', ' ').title()} feedback",
              "by": f.reviewer_name, "rating": f.rating, "body": f.comments, "follow_up": f.follow_up_actions,
              "follow_up_status": f.follow_up_status, "id": f.id} for f in fb]
    items += [{"kind": "meeting", "date": m.date, "title": m.title, "meeting_type": m.meeting_type, "body": m.notes,
               "decisions": m.decisions, "id": m.id,
               "action_items": [{"description": a.description, "done": a.done, "due_date": a.due_date}
                                for a in m.action_items if a.owner_id in (employee_id, None)]}
              for m in meetings]
    items.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
    open_actions = [i for i in fb if i.follow_up_status in (FollowUpStatus.open, FollowUpStatus.in_progress)]
    return {"items": items, "rating_trend": rating_trend(db, employee_id),
            "open_follow_ups": len(open_actions),
            "completed_follow_ups": sum(1 for i in fb if i.follow_up_status == FollowUpStatus.done)}


@router.post("/feedback", response_model=FeedbackOut, status_code=201)
def create_feedback(body: FeedbackCreate, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    ensure_employee(db, body.employee_id)
    data = body.model_dump()
    if not p.is_admin:
        data["reviewer_id"] = p.employee_id  # non-admins always author as themselves
        if body.employee_id == p.employee_id:
            raise HTTPException(400, "You cannot record feedback about yourself")
        if body.feedback_type not in PEER_TYPES and not p.can_manage_employee(body.employee_id):
            raise forbid("Only the person's managers can record this type of feedback")
    ensure_employee(db, data["reviewer_id"], "reviewer")
    ensure_project(db, body.project_id)
    if body.meeting_id:
        get_or_404(db, Meeting, body.meeting_id)
    if data["follow_up_actions"] and data["follow_up_status"] == FollowUpStatus.none:
        data["follow_up_status"] = FollowUpStatus.open
    f = Feedback(**data)
    db.add(f)
    audit.record_change(db, p, "create", f, summary=f"Recorded {f.feedback_type.value} feedback")
    db.commit()
    return feedback_out(db, [f])[0]


@router.patch("/feedback/{feedback_id}", response_model=FeedbackOut)
def update_feedback(feedback_id: int, body: FeedbackUpdate, db: Session = Depends(get_db),
                    p: Principal = Depends(get_principal)):
    f = get_or_404(db, Feedback, feedback_id)
    data = body.model_dump(exclude_unset=True)
    is_subject = p.employee_id == f.employee_id
    if not can_edit_feedback(p, f):
        # The person receiving feedback may update the status of their own follow-up actions.
        if not (is_subject and set(data) <= {"follow_up_status"}):
            raise forbid()
    if "reviewer_id" in data and not p.is_admin:
        data.pop("reviewer_id")
    if "project_id" in data:
        ensure_project(db, data["project_id"])
    before = audit.snapshot(f)
    if audit.apply_changes(f, data):
        audit.record_change(db, p, "update", f, before, summary="Updated feedback")
    db.commit()
    return feedback_out(db, [f])[0]


@router.delete("/feedback/{feedback_id}", status_code=204)
def delete_feedback(feedback_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    f = get_or_404(db, Feedback, feedback_id)
    if not can_edit_feedback(p, f):
        raise forbid()
    audit.soft_delete(db, p, f)
    db.commit()


# --------------------------------------------------------------------------- meetings
def meeting_filter(p: Principal):
    if p.scope is None:
        return None
    conds = [exists().where(MeetingAttendee.meeting_id == Meeting.id, MeetingAttendee.employee_id.in_(p.scope or {-1}))]
    if p.employee_id:
        conds.append(Meeting.project_id.in_(select(Project.id).where(Project.project_manager_id == p.employee_id)))
    return or_(*conds)


def _can_edit_meeting(p: Principal, m: Meeting) -> bool:
    if p.is_admin:
        return True
    ids = {a.employee_id for a in m.attendees}
    return bool(p.employee_id in ids or (p.is_manager and ids & (p.scope or set())))


@router.get("/meetings", response_model=list[MeetingOut])
def list_meetings(employee_id: int | None = None, project_id: int | None = None,
                  meeting_type: MeetingType | None = None, q: str | None = None,
                  open_actions: bool = False, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    stmt = select(Meeting).where(Meeting.deleted_at.is_(None))
    if (f := meeting_filter(p)) is not None:
        stmt = stmt.where(f)
    if employee_id:
        stmt = stmt.where(exists().where(MeetingAttendee.meeting_id == Meeting.id,
                                         MeetingAttendee.employee_id == employee_id))
    if project_id:
        stmt = stmt.where(Meeting.project_id == project_id)
    if meeting_type:
        stmt = stmt.where(Meeting.meeting_type == meeting_type)
    if q:
        stmt = stmt.where(or_(Meeting.title.ilike(f"%{q}%"), Meeting.notes.ilike(f"%{q}%")))
    if open_actions:
        stmt = stmt.where(exists().where(ActionItem.meeting_id == Meeting.id, ActionItem.done.is_(False)))
    return meetings_out(db, list(db.scalars(stmt.order_by(Meeting.date.desc(), Meeting.id.desc()))))


@router.get("/meetings/{meeting_id}")
def get_meeting(meeting_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    m = get_or_404(db, Meeting, meeting_id)
    f = meeting_filter(p)
    if f is not None and not db.scalar(select(Meeting.id).where(Meeting.id == m.id, f)):
        raise forbid()
    fb = list(db.scalars(select(Feedback).where(Feedback.meeting_id == m.id, Feedback.deleted_at.is_(None))))
    owners = names(db, [a.owner_id for a in m.action_items])
    return {"meeting": meetings_out(db, [m])[0], "feedback": feedback_out(db, fb),
            "action_item_owners": owners, "can_edit": _can_edit_meeting(p, m)}


def _apply_meeting(db: Session, m: Meeting, data: dict):
    attendee_ids = data.pop("attendee_ids", None)
    items = data.pop("action_items", None)
    if "project_id" in data:
        ensure_project(db, data["project_id"])
    for k, v in data.items():
        setattr(m, k, v)
    if attendee_ids is not None:
        for eid in attendee_ids:
            ensure_employee(db, eid, "attendee")
        m.attendees = [MeetingAttendee(employee_id=eid) for eid in dict.fromkeys(attendee_ids)]
    if items is not None:
        existing = {a.id: a for a in m.action_items}
        new = []
        for it in items:
            ensure_employee(db, it.get("owner_id"), "action owner")
            if it.get("id") in existing:
                a = existing[it["id"]]
                for k in ("description", "owner_id", "due_date", "done"):
                    setattr(a, k, it[k])
                new.append(a)
            else:
                new.append(ActionItem(**{k: it[k] for k in ("description", "owner_id", "due_date", "done")}))
        m.action_items = new


@router.post("/meetings", response_model=MeetingOut, status_code=201)
def create_meeting(body: MeetingCreate, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    data = body.model_dump()
    if not p.is_admin and p.employee_id and p.employee_id not in data["attendee_ids"]:
        if not set(data["attendee_ids"]) & (p.scope or set()):
            data["attendee_ids"].append(p.employee_id)
    m = Meeting(date=data["date"], meeting_type=data["meeting_type"], title=data["title"])
    db.add(m)
    _apply_meeting(db, m, data)
    audit.record_change(db, p, "create", m)
    db.commit()
    return meetings_out(db, [m])[0]


@router.patch("/meetings/{meeting_id}", response_model=MeetingOut)
def update_meeting(meeting_id: int, body: MeetingUpdate, db: Session = Depends(get_db),
                   p: Principal = Depends(get_principal)):
    m = get_or_404(db, Meeting, meeting_id)
    if not _can_edit_meeting(p, m):
        raise forbid()
    before = audit.snapshot(m)
    _apply_meeting(db, m, body.model_dump(exclude_unset=True))
    m.version += 1
    audit.record_change(db, p, "update", m, before)
    db.commit()
    return meetings_out(db, [m])[0]


@router.delete("/meetings/{meeting_id}", status_code=204)
def delete_meeting(meeting_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    m = get_or_404(db, Meeting, meeting_id)
    if not _can_edit_meeting(p, m):
        raise forbid()
    audit.soft_delete(db, p, m)
    db.commit()
