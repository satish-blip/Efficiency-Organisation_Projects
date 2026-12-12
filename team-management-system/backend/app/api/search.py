"""Module 10 - Global search (PostgreSQL full-text search + prefix matching) and saved searches."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.common import get_or_404
from app.api.feedback import feedback_filter, meeting_filter
from app.api.tasks import visible_tasks_filter
from app.core.deps import Principal, get_principal
from app.db import get_db
from app.models import Employee, Feedback, Meeting, Project, SavedSearch, Task
from app.schemas import SavedSearchIn, SavedSearchOut

router = APIRouter(tags=["search"])

ENTITY_TYPES = ("employee", "project", "task", "feedback", "meeting")


def _fts(doc, q: str):
    """Rank expression + match condition combining full-text and substring matching."""
    tsq = func.websearch_to_tsquery("english", q)
    vec = func.to_tsvector("english", doc)
    return func.ts_rank(vec, tsq), vec.op("@@")(tsq)


@router.get("/search")
def search(q: str, types: str | None = None, limit: int = 20, status: str | None = None,
           db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    q = q.strip()
    if len(q) < 2:
        return {"query": q, "results": []}
    wanted = set(types.split(",")) if types else set(ENTITY_TYPES)
    like = f"%{q}%"
    results: list[dict] = []
    c = func.coalesce

    if "employee" in wanted:
        doc = c(Employee.name, "") + " " + c(Employee.job_title, "") + " " + c(Employee.responsibilities, "") + " " + \
            func.array_to_string(Employee.skills, " ")
        rank, match = _fts(doc, q)
        for e, r in db.execute(select(Employee, rank).where(Employee.deleted_at.is_(None), or_(
                match, Employee.name.ilike(like), Employee.job_title.ilike(like),
                func.array_to_string(Employee.skills, " ").ilike(like))).order_by(rank.desc()).limit(limit)):
            results.append({"type": "employee", "id": e.id, "title": e.name, "subtitle": e.job_title,
                            "url": f"/people/{e.id}", "rank": float(r) + (1 if q.lower() in e.name.lower() else 0)})

    if "project" in wanted:
        doc = c(Project.name, "") + " " + c(Project.client, "") + " " + c(Project.description, "")
        rank, match = _fts(doc, q)
        stmt = select(Project, rank).where(Project.deleted_at.is_(None), or_(
            match, Project.name.ilike(like), Project.client.ilike(like)))
        if status:
            stmt = stmt.where(Project.status == status)
        for pr, r in db.execute(stmt.order_by(rank.desc()).limit(limit)):
            results.append({"type": "project", "id": pr.id, "title": pr.name,
                            "subtitle": " · ".join(x for x in (pr.client, pr.status.value.replace("_", " ")) if x),
                            "url": f"/projects/{pr.id}", "rank": float(r) + (1 if q.lower() in pr.name.lower() else 0)})

    if "task" in wanted:
        doc = c(Task.name, "") + " " + c(Task.description, "")
        rank, match = _fts(doc, q)
        stmt = select(Task, rank).where(Task.deleted_at.is_(None), or_(match, Task.name.ilike(like)))
        if (f := visible_tasks_filter(p)) is not None:
            stmt = stmt.where(f)
        if status:
            stmt = stmt.where(Task.status == status)
        for t, r in db.execute(stmt.order_by(rank.desc()).limit(limit)):
            results.append({"type": "task", "id": t.id, "title": t.name, "subtitle": t.status.value.replace("_", " "),
                            "url": f"/tasks?task={t.id}", "rank": float(r) + (0.5 if q.lower() in t.name.lower() else 0)})

    if "feedback" in wanted:
        doc = c(Feedback.comments, "") + " " + c(Feedback.follow_up_actions, "")
        rank, match = _fts(doc, q)
        stmt = select(Feedback, Employee.name, rank).join(Employee, Employee.id == Feedback.employee_id).where(
            Feedback.deleted_at.is_(None), or_(match, Feedback.comments.ilike(like)))
        if (f := feedback_filter(p)) is not None:
            stmt = stmt.where(f)
        for fb, en, r in db.execute(stmt.order_by(rank.desc()).limit(limit)):
            results.append({"type": "feedback", "id": fb.id, "title": f"Feedback for {en}",
                            "subtitle": fb.comments[:120], "url": f"/feedback?employee={fb.employee_id}",
                            "rank": float(r)})

    if "meeting" in wanted:
        doc = c(Meeting.title, "") + " " + c(Meeting.notes, "") + " " + c(Meeting.decisions, "")
        rank, match = _fts(doc, q)
        stmt = select(Meeting, rank).where(Meeting.deleted_at.is_(None), or_(
            match, Meeting.title.ilike(like), Meeting.notes.ilike(like)))
        if (f := meeting_filter(p)) is not None:
            stmt = stmt.where(f)
        for m, r in db.execute(stmt.order_by(rank.desc()).limit(limit)):
            results.append({"type": "meeting", "id": m.id, "title": m.title, "subtitle": m.date.isoformat(),
                            "url": f"/meetings/{m.id}", "rank": float(r) + (0.5 if q.lower() in m.title.lower() else 0)})

    results.sort(key=lambda r: r["rank"], reverse=True)
    return {"query": q, "results": results[: limit * 2]}


@router.get("/saved-searches", response_model=list[SavedSearchOut])
def list_saved(db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    return db.scalars(select(SavedSearch).where(SavedSearch.user_id == p.user.id).order_by(SavedSearch.name)).all()


@router.post("/saved-searches", response_model=SavedSearchOut, status_code=201)
def save_search(body: SavedSearchIn, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    s = SavedSearch(user_id=p.user.id, **body.model_dump())
    db.add(s)
    db.commit()
    return s


@router.delete("/saved-searches/{search_id}", status_code=204)
def delete_saved(search_id: int, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    s = get_or_404(db, SavedSearch, search_id)
    if s.user_id != p.user.id:
        raise HTTPException(404, "Not found")
    db.delete(s)
    db.commit()

