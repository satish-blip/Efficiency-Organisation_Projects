"""AI assistant endpoints."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import Principal, get_principal
from app.db import get_db
from app.services import audit
from app.services.ai import assistant
from app.services.ai.reports import REPORT_TYPES
from app.services.ai.tools import ToolError

router = APIRouter(prefix="/assistant", tags=["assistant"])


class Ask(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[dict] = []


class ReportRequest(BaseModel):
    report_type: str
    person: str | None = None
    narrative: bool = True


@router.get("/status")
def status(_: Principal = Depends(get_principal)):
    return {"ai_enabled": assistant.ai_enabled(), "report_types": REPORT_TYPES}


@router.post("/ask")
def ask(body: Ask, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    out = assistant.ask(db, p, body.question, body.history)
    audit.log(db, p, "assistant", None, None, f"Asked: {body.question[:200]}")
    db.commit()
    return out


@router.post("/report")
def report(body: ReportRequest, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    if body.report_type not in REPORT_TYPES:
        raise HTTPException(400, "Unknown report type")
    if body.report_type != "development_summary" and not (p.is_admin or p.is_manager):
        raise HTTPException(403, "Team reports are available to managers")
    try:
        out = assistant.generate_report(db, p, body.report_type, body.person, body.narrative)
    except ToolError as exc:
        raise HTTPException(400, str(exc))
    audit.log(db, p, "report", None, None, f"Generated {out['title']}")
    db.commit()
    return out
