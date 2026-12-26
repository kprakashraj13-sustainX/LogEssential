import re

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.security import get_current_user, require_roles
from app.database import get_db
from app.models import CustomParser, User
from app.normalization.ocsf import to_ocsf
from app.parsers.universal_parser import analyze_log_dna, parse_with_custom_regex

router = APIRouter(prefix="/api/parsers", tags=["Parser Studio & Log DNA"])


class LogDnaRequest(BaseModel):
    sample_log: str = Field(min_length=1, max_length=32768)


class TestParserRequest(BaseModel):
    pattern: str = Field(min_length=1, max_length=2048)
    field_mapping: dict[str, str]
    sample_log: str = Field(min_length=1, max_length=32768)


class SaveParserRequest(BaseModel):
    name: str
    log_format: str = "regex"
    pattern: str = Field(min_length=1, max_length=2048)
    field_mapping: dict[str, str]
    sample_log: str = Field(min_length=1, max_length=32768)


@router.post("/dna")
def inspect_log_dna(payload: LogDnaRequest, _user: User = Depends(get_current_user)):
    if not payload.sample_log.strip():
        raise HTTPException(status_code=400, detail="Sample log text is required")
    return analyze_log_dna(payload.sample_log)


@router.post("/test")
def test_custom_parser(
    payload: TestParserRequest, _user: User = Depends(get_current_user)
):
    try:
        re.compile(payload.pattern)
    except re.error as exc:
        raise HTTPException(
            status_code=400, detail=f"Invalid regex pattern: {exc}"
        ) from exc

    parsed = parse_with_custom_regex(
        payload.sample_log, payload.pattern, payload.field_mapping
    )
    preview = [
        {
            "parsed": {
                **item,
                "event_time": item["event_time"].isoformat()
                if item["event_time"]
                else None,
            },
            "ocsf": to_ocsf(item),
        }
        for item in parsed
    ]
    return {"matched_count": len(preview), "preview": preview}


@router.get("")
def list_parsers(
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    parsers = db.query(CustomParser).order_by(CustomParser.id.desc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "log_format": p.log_format,
            "pattern": p.pattern,
            "field_mapping": p.field_mapping,
            "sample_log": "" if x_privacy_shield else p.sample_log,
            "created_by": p.created_by,
            "created_at": p.created_at.isoformat(),
        }
        for p in parsers
    ]


@router.post("", status_code=201)
def create_parser(
    payload: SaveParserRequest,
    current_user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    try:
        re.compile(payload.pattern)
    except re.error as exc:
        raise HTTPException(
            status_code=400, detail=f"Invalid regex pattern: {exc}"
        ) from exc

    if db.query(CustomParser).filter(CustomParser.name == payload.name).first():
        raise HTTPException(status_code=400, detail="Parser name already exists")

    cp = CustomParser(
        name=payload.name,
        log_format=payload.log_format,
        pattern=payload.pattern,
        field_mapping=payload.field_mapping,
        sample_log=payload.sample_log,
        created_by=current_user.username,
    )
    db.add(cp)
    db.commit()
    db.refresh(cp)
    return {"id": cp.id, "name": cp.name, "pattern": cp.pattern}
