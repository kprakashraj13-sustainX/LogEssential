import hashlib
from pathlib import Path

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session, defer

from app.analytics.window import iso
from app.auth.security import get_current_user
from app.config import settings
from app.database import get_db
from app.models import RawEvidence, User
from app.models.models import ParseOutcome

router = APIRouter(prefix="/api/evidence", tags=["Digital Evidence Vault"])


@router.get("")
def list_evidence(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(RawEvidence)
        .options(defer(RawEvidence.raw_content))
        .order_by(RawEvidence.created_at.desc(), RawEvidence.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [
        {
            "id": ev.id,
            "source_name": ev.source_name,
            "filename": ev.filename,
            "ingest_method": ev.ingest_method,
            "log_format": ev.log_format,
            "sha256_hash": ev.sha256_hash,
            "byte_size": ev.byte_size,
            "record_count": ev.record_count,
            "integrity_status": ev.integrity_status,
            "uploaded_by": ev.uploaded_by,
            "created_at": iso(ev.created_at),
        }
        for ev in items
    ]


@router.get("/{evidence_id}")
def get_evidence_detail(
    evidence_id: int,
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(RawEvidence).filter(RawEvidence.id == evidence_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence record not found")
    return {
        "id": ev.id,
        "source_name": ev.source_name,
        "filename": ev.filename,
        "ingest_method": ev.ingest_method,
        "log_format": ev.log_format,
        "sha256_hash": ev.sha256_hash,
        "byte_size": ev.byte_size,
        "record_count": ev.record_count,
        "integrity_status": ev.integrity_status,
        "raw_content": None if x_privacy_shield else ev.raw_content,
        "storage_path": None if x_privacy_shield else str(vault_path(ev.storage_path)),
        "uploaded_by": ev.uploaded_by,
        "created_at": iso(ev.created_at),
    }


def vault_path(stored: str):
    root = Path(settings.EVIDENCE_VAULT_DIR).resolve()
    file_path = (root / stored.replace("\\", "/").split("/")[-1]).resolve()
    if file_path.parent != root:
        raise HTTPException(400, "Invalid vault location")
    return file_path


@router.post("/{evidence_id}/verify")
def verify_evidence_integrity(
    evidence_id: int,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(RawEvidence).filter(RawEvidence.id == evidence_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence record not found")

    outcome = db.get(ParseOutcome, ev.id)
    try:
        db_hash = hashlib.sha256(
            ev.raw_content.encode(outcome.encoding if outcome else "utf-8")
        ).hexdigest()
    except UnicodeError:
        db_hash = None
    file_path = vault_path(ev.storage_path)
    file_hash = (
        hashlib.sha256(file_path.read_bytes()).hexdigest()
        if file_path.is_file()
        else None
    )

    verified = (
        (db_hash == ev.sha256_hash)
        and (file_hash is not None)
        and (file_hash == ev.sha256_hash)
    )
    ev.integrity_status = (
        "verified" if verified else "missing" if file_hash is None else "tampered"
    )
    db.commit()

    return {
        "evidence_id": ev.id,
        "expected_sha256": ev.sha256_hash,
        "computed_db_sha256": db_hash,
        "computed_vault_file_sha256": file_hash,
        "storage_file_present": file_hash is not None,
        "integrity_status": ev.integrity_status,
        "verified": verified,
    }
