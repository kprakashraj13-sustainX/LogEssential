import csv
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from xml.etree.ElementTree import ParseError

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Response,
    UploadFile,
)
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, defer
from starlette.concurrency import run_in_threadpool

from app.analytics.window import UNDATED, in_window, iso, window
from app.auth.security import get_current_user, require_roles
from app.database import get_db
from app.models import NormalizedLog as Log
from app.models import User
from app.normalization.ocsf import (
    SEVERITY_TO_OCSF_ID,
    apply_privacy_shield,
    export_siem_cef,
    export_siem_ocsf_jsonl,
)
from app.services.ingest import ingest_raw_content
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/logs", tags=["Logs & Ingestion"])
MAX_BYTES = 10 * 1024 * 1024


class RawIngestRequest(BaseModel):
    content: str = Field(max_length=MAX_BYTES)
    filename: str = Field("api_ingest.log", max_length=255)
    source_name: str | None = Field(None, max_length=128)
    ingest_method: str = Field("api", max_length=32)
    log_format: str = "auto"
    custom_parser_id: int | None = None


async def process(db, user, encoding="utf-8", **fields):
    content = fields["content"]
    if len(content.encode(encoding)) > MAX_BYTES:
        raise HTTPException(413, "Maximum upload is 10 MiB")
    if not content.strip() or "\0" in content:
        raise HTTPException(400, "Provide a non-empty text log.")
    if fields["log_format"] not in {
        "auto",
        "syslog",
        "json",
        "xml",
        "csv",
        "custom",
        "regex",
        "jsonl",
        "ndjson",
    }:
        raise HTTPException(422, "Unsupported format")
    if fields["log_format"] in {"jsonl", "ndjson"}:
        fields["log_format"] = "json"
    try:
        result = await run_in_threadpool(
            ingest_raw_content,
            db=db,
            uploaded_by=user.username,
            encoding=encoding,
            **fields,
        )
    except (ValueError, ParseError, csv.Error, OverflowError) as exc:
        db.rollback()
        raise HTTPException(
            422, "Check the log format, content and parser selection."
        ) from exc
    await ws_manager.broadcast({"type": "ingest_update", **result})
    return result


@router.post("/upload")
async def upload_log_file(
    file: UploadFile = File(...),
    source_name: str | None = Form(None, max_length=128),
    log_format: str = Form("auto"),
    custom_parser_id: int | None = Form(None),
    current_user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Maximum upload is 10 MiB")
    try:
        text, encoding = raw.decode("utf-8"), "utf-8"
    except UnicodeDecodeError:
        text, encoding = raw.decode("latin-1"), "latin-1"
    return await process(
        db,
        current_user,
        encoding,
        content=text,
        filename=Path(file.filename or "uploaded.log").name[:255],
        source_name=source_name,
        ingest_method="upload",
        log_format=log_format,
        custom_parser_id=custom_parser_id,
    )


@router.post("/ingest")
async def ingest_logs_api(
    payload: RawIngestRequest,
    current_user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    return await process(db, current_user, **payload.model_dump())


def serialize(lg, shield):
    values = {
        name: getattr(lg, name)
        for name in (
            "id",
            "evidence_id",
            "class_uid",
            "class_name",
            "category_name",
            "activity_name",
            "severity",
            "source_system",
            "source_type",
            "actor_user",
            "src_ip",
            "dst_ip",
            "dst_port",
            "status",
            "message",
            "anomaly_score",
            "is_anomalous",
            "risk_score",
        )
    }
    payload = {
        **lg.ocsf_payload,
        "severity": lg.severity,
        "severity_id": SEVERITY_TO_OCSF_ID[lg.severity],
    }
    values.update(
        event_time=iso(lg.event_time),
        ocsf_payload=payload,
        rules=payload.get("detection_rules", []),
    )
    return apply_privacy_shield(values, enabled=shield)


@router.get("")
def list_logs(
    q: str | None = Query(None, max_length=256),
    severity: str | None = None,
    source_system: str | None = None,
    severities: list[str] | None = Query(None),
    sources: list[str] | None = Query(None),
    id: int | None = None,
    anomalous_only: bool = False,
    privacy_shield: bool | None = None,
    x_privacy_shield: bool = Header(True),
    period: str | None = None,
    start: datetime | None = None,
    end: datetime | None = None,
    undated: bool = False,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Log).options(defer(Log.raw_line))
    if id is not None:
        query = query.filter(Log.id == id)
    if severity and severity != "all":
        query = query.filter(Log.severity == severity.lower())
    if source_system and source_system != "all":
        query = query.filter(Log.source_system == source_system)
    if severities:
        query = query.filter(Log.severity.in_(severities))
    if sources:
        query = query.filter(Log.source_system.in_(sources))
    if anomalous_only:
        query = query.filter(Log.is_anomalous.is_(True))
    if undated:
        query = query.filter((Log.event_time == UNDATED) | Log.event_time.is_(None))
    elif period or start or end:
        start, end = window(db, period, start, end)
        query = query.filter(in_window(Log.event_time, start, end))
    if q:
        like = f"%{q}%"
        query = query.filter(
            Log.message.ilike(like)
            | Log.actor_user.ilike(like)
            | Log.src_ip.ilike(like)
            | Log.source_system.ilike(like)
        )
    total = query.with_entities(Log.id).count()
    items = (
        query.order_by(Log.event_time.desc(), Log.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    shield = x_privacy_shield if privacy_shield is None else privacy_shield
    return dict(
        total=total,
        items=[serialize(lg, shield) for lg in items],
        start=iso(start),
        end=iso(end),
    )


@router.get("/export/siem")
def export_siem(
    format: str = Query("ocsf", pattern="^(ocsf|cef)$"),
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(Log).order_by(Log.event_time.desc(), Log.id.desc()).limit(250)
    logs = [
        SimpleNamespace(
            **serialize(lg, x_privacy_shield),
            severity_id=SEVERITY_TO_OCSF_ID[lg.severity],
        )
        for lg in rows
    ]
    cef = format == "cef"
    body = export_siem_cef(logs) if cef else export_siem_ocsf_jsonl(logs)
    return Response(
        content=body,
        media_type="text/plain" if cef else "application/x-ndjson",
        headers={
            "Content-Disposition": "attachment; filename=logsentinel-export."
            + ("cef" if cef else "jsonl")
        },
    )
