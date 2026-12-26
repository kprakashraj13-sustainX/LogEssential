from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.analytics.window import iso
from app.auth.security import get_current_user, require_roles
from app.database import get_db
from app.models import LogSource, User
from app.normalization.ocsf import redact_text

router = APIRouter(prefix="/api/sources", tags=["Source Management"])


class CreateSourceRequest(BaseModel):
    name: str
    source_type: str
    host: str
    log_format: str = "syslog"


class UpdateSourceStatusRequest(BaseModel):
    status: str


@router.get("")
def list_sources(
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sources = db.query(LogSource).order_by(LogSource.id.asc()).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "source_type": s.source_type,
            "host": redact_text(s.host) if x_privacy_shield else s.host,
            "log_format": s.log_format,
            "status": s.status,
            "last_seen": iso(s.last_seen),
            "total_ingested": s.total_ingested,
        }
        for s in sources
    ]


@router.post("", status_code=201)
def create_source(
    payload: CreateSourceRequest,
    _user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    if db.query(LogSource).filter(LogSource.name == payload.name).first():
        raise HTTPException(
            status_code=400, detail="Source with this name already exists"
        )
    src = LogSource(
        name=payload.name,
        source_type=payload.source_type,
        host=payload.host,
        log_format=payload.log_format,
        status="active",
        last_seen=None,
    )
    db.add(src)
    db.commit()
    db.refresh(src)
    return {
        "id": src.id,
        "name": src.name,
        "source_type": src.source_type,
        "host": src.host,
        "log_format": src.log_format,
        "status": src.status,
        "total_ingested": src.total_ingested,
    }


@router.patch("/{source_id}/status")
def update_source_status(
    source_id: int,
    payload: UpdateSourceStatusRequest,
    _user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    if payload.status not in {"active", "offline", "degraded"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    src = db.query(LogSource).filter(LogSource.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found")
    src.status = payload.status
    db.commit()
    return {"id": src.id, "name": src.name, "status": src.status}
