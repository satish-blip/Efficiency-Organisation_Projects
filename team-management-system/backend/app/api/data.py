"""Module 8 (Excel import/export) and Module 9 (backups) endpoints."""
from __future__ import annotations

import csv
import io
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from openpyxl import load_workbook
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.common import get_or_404
from app.core.deps import Principal, require_admin, require_manager
from app.db import get_db
from app.models import Backup
from app.services import backup as backup_svc
from app.services import excel

router = APIRouter(tags=["import-export"])
MAX_UPLOAD = 20 * 1024 * 1024
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M")


@router.get("/export/entities")
def export_entities(_: Principal = Depends(require_manager)):
    return [{"name": s.name, "sheet": s.sheet, "description": s.description,
             "columns": [{"header": c.header, "required": c.required} for c in s.columns]}
            for s in excel.SPECS.values()]


@router.get("/export/{entity}")
def export(entity: str, format: str = "xlsx", include_deleted: bool = False, db: Session = Depends(get_db),
           p: Principal = Depends(require_manager)):
    entities = excel.EXPORT_ORDER if entity == "all" else [entity]
    if any(e not in excel.SPECS for e in entities):
        raise HTTPException(404, "Unknown export type")
    from app.services import audit
    audit.log(db, p, "export", entity, None, f"Exported {entity} as {format}")
    db.commit()
    if format == "csv":
        if entity == "all":
            raise HTTPException(400, "CSV export is per sheet; choose one entity or use XLSX")
        headers, rows = excel.export_table(db, entity, include_deleted, p.scope)
        return Response(excel.to_csv(headers, rows), media_type="text/csv",
                        headers={"Content-Disposition": f'attachment; filename="tms-{entity}-{_stamp()}.csv"'})
    data = excel.build_workbook(db, entities, include_deleted, p.scope)
    return Response(data, media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="tms-{entity}-{_stamp()}.xlsx"'})


@router.get("/import/template/{entity}")
def import_template(entity: str, _: Principal = Depends(require_manager)):
    if entity not in excel.SPECS:
        raise HTTPException(404, "Unknown import type")
    return Response(excel.template(entity), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="tms-{entity}-template.xlsx"'})


class ImportRequest(BaseModel):
    rows: list[dict]
    mapping: dict[str, str] | None = None


def _clean(rows: list[dict]) -> list[dict]:
    if len(rows) > 20000:
        raise HTTPException(413, "Too many rows (max 20,000 per import)")
    return [{str(k).strip(): v for k, v in r.items() if k is not None and not str(k).startswith("__EMPTY")}
            for r in rows]


@router.post("/import/{entity}/preview")
def import_preview(entity: str, body: ImportRequest, db: Session = Depends(get_db),
                   _: Principal = Depends(require_manager)):
    """Rows are parsed in the browser with SheetJS and posted as JSON objects (header -> value)."""
    try:
        pv = excel.preview(db, entity, _clean(body.rows), body.mapping)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    for r in pv["rows"]:
        r.pop("_values", None)
    return pv


@router.post("/import/{entity}/commit")
def import_commit(entity: str, body: ImportRequest, db: Session = Depends(get_db),
                  p: Principal = Depends(require_admin)):
    rows = _clean(body.rows)
    safety = backup_svc.create_backup(db, "pre-import", p, note=f"Automatic copy before importing {entity}")
    try:
        result = excel.commit(db, p, entity, rows, body.mapping)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc))
    db.commit()
    return {**result, "safety_backup": safety.filename}


@router.post("/import/parse")
async def parse_file(file: UploadFile = File(...), _: Principal = Depends(require_manager)):
    """Server-side parser (for API clients without SheetJS). Returns {sheet: rows}."""
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File too large (max 20 MB)")
    name = (file.filename or "").lower()
    if name.endswith(".csv"):
        text = data.decode("utf-8-sig", errors="replace")
        return {"CSV": list(csv.DictReader(io.StringIO(text)))}
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:  # noqa: BLE001
        raise HTTPException(400, "Could not read the workbook (expected .xlsx or .csv)")
    out = {}
    for ws in wb.worksheets:
        it = ws.iter_rows(values_only=True)
        headers = next(it, None)
        if not headers:
            continue
        hdr = [str(h).strip() if h is not None else f"Column{i + 1}" for i, h in enumerate(headers)]
        out[ws.title] = [dict(zip(hdr, r, strict=False)) for r in it if any(v not in (None, "") for v in r)]
    return out


# --------------------------------------------------------------------------- backups
def _backup_out(b: Backup) -> dict:
    return {"id": b.id, "created_at": b.created_at, "kind": b.kind, "filename": b.filename, "storage": b.storage,
            "size_bytes": b.size_bytes, "record_counts": b.record_counts, "note": b.note}


@router.get("/backups")
def list_backups(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    return [_backup_out(b) for b in db.scalars(select(Backup).order_by(Backup.created_at.desc()))]


@router.post("/backups")
def make_backup(db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    b = backup_svc.create_backup(db, "manual", p)
    db.commit()
    return _backup_out(b)


@router.get("/backups/{backup_id}/download")
def download_backup(backup_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    from app.services.storage import get_storage
    b = get_or_404(db, Backup, backup_id)
    return Response(get_storage().load(b.filename), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{b.filename}"'})


@router.post("/backups/{backup_id}/restore")
def restore(backup_id: int, db: Session = Depends(get_db), p: Principal = Depends(require_admin)):
    b = get_or_404(db, Backup, backup_id)
    try:
        result = backup_svc.restore_backup(db, b, p)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc))
    db.commit()
    return result


@router.post("/backups/upload-restore")
async def upload_restore(file: UploadFile = File(...), db: Session = Depends(get_db),
                         p: Principal = Depends(require_admin)):
    """Restore from a backup .zip downloaded earlier (e.g. after moving to a new server)."""
    data = await file.read(200 * 1024 * 1024)
    try:
        manifest, payload = backup_svc.read_backup(data)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"Not a valid backup file: {exc}")
    safety = backup_svc.create_backup(db, "pre-restore", p, note="Automatic copy before uploaded restore")
    counts = backup_svc.restore_data(db, payload, p)
    from app.services import audit
    audit.log(db, p, "restore", "backup", None, f"Restored uploaded backup from {manifest.get('created_at')}", counts)
    db.commit()
    return {"restored_from": file.filename, "safety_backup": safety.filename, "record_counts": counts}
