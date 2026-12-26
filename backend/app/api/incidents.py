from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.analytics.window import iso
from app.auth.security import get_current_user, require_roles
from app.database import get_db
from app.models import Alert, Incident, NormalizedLog, User
from app.models.models import IncidentChange
from app.normalization.ocsf import apply_privacy_shield, redact_text

router = APIRouter(prefix="/api/incidents", tags=["Incidents & Threat Intelligence"])


class IncidentStatusRequest(BaseModel):
    status: str
    analyst_feedback: str | None = None


class AlertFeedbackRequest(BaseModel):
    acknowledged: bool | None = None
    false_positive: bool | None = None
    note: str | None = None


@router.get("")
def list_incidents(
    id: int | None = None,
    q: str | None = Query(None, max_length=256),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    privacy_shield: bool | None = None,
    x_privacy_shield: bool = Header(True),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    privacy_shield = x_privacy_shield if privacy_shield is None else privacy_shield
    query = db.query(Incident)
    if id is not None:
        query = query.filter(Incident.id == id)
    if q:
        query = query.filter(
            Incident.title.ilike(f"%{q}%") | Incident.summary.ilike(f"%{q}%")
        )
    incidents = (
        query.order_by(Incident.risk_score.desc(), Incident.id.desc())
        .offset(offset)
        .limit(limit)
    )
    results = []
    for inc in incidents:
        item = {
            "id": inc.id,
            "title": inc.title,
            "severity": inc.severity,
            "status": inc.status,
            "risk_score": inc.risk_score,
            "affected_account": inc.affected_account,
            "source_system": inc.source_system,
            "src_ip": inc.src_ip,
            "summary": inc.summary,
            "narrative": inc.narrative,
            "recommended_steps": inc.recommended_steps,
            "correlated_log_ids": inc.correlated_log_ids,
            "analyst_feedback": inc.analyst_feedback,
            "created_at": iso(inc.created_at),
            "updated_at": iso(inc.updated_at),
        }
        if privacy_shield:
            masked = apply_privacy_shield(
                {
                    "actor_user": item["affected_account"],
                    "src_ip": item["src_ip"],
                    "dst_ip": None,
                    "message": item["summary"],
                },
                enabled=True,
            )
            item["affected_account"] = masked["actor_user"]
            item["src_ip"] = masked["src_ip"]
            for key in ("title", "summary", "narrative", "analyst_feedback"):
                item[key] = redact_text(item[key], inc.affected_account)
            item["recommended_steps"] = [
                redact_text(s, inc.affected_account) for s in inc.recommended_steps
            ]
        results.append(item)
    return results


@router.get("/{incident_id}/timeline")
def incident_timeline(
    incident_id: int,
    privacy_shield: bool | None = None,
    x_privacy_shield: bool = Header(True),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    privacy_shield = x_privacy_shield if privacy_shield is None else privacy_shield
    log_ids = inc.correlated_log_ids or []
    logs = (
        db.query(NormalizedLog)
        .filter(NormalizedLog.id.in_(log_ids))
        .order_by(NormalizedLog.event_time.asc())
        .all()
    )
    events = []
    for lg in logs:
        row = {
            "id": lg.id,
            "event_time": iso(lg.event_time),
            "rules": lg.ocsf_payload.get("detection_rules", []),
            "evidence_id": lg.evidence_id,
            "is_anomalous": lg.is_anomalous,
            "source_system": lg.source_system,
            "source_type": lg.source_type,
            "class_name": lg.class_name,
            "activity_name": lg.activity_name,
            "severity": lg.severity,
            "actor_user": lg.actor_user,
            "src_ip": lg.src_ip,
            "dst_ip": lg.dst_ip,
            "dst_port": lg.dst_port,
            "status": lg.status,
            "message": lg.message,
            "risk_score": lg.risk_score,
            "anomaly_score": lg.anomaly_score,
        }
        events.append(apply_privacy_shield(row, enabled=privacy_shield))
    return {
        "incident_id": inc.id,
        "title": redact_text(inc.title, inc.affected_account)
        if privacy_shield
        else inc.title,
        "events": events,
    }


@router.patch("/{incident_id}")
def update_incident_status(
    incident_id: int,
    payload: IncidentStatusRequest,
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    if payload.status not in {"open", "investigating", "resolved", "false_positive"}:
        raise HTTPException(status_code=400, detail="Invalid incident status")
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    inc.status = payload.status
    db.add(IncidentChange(incident_id=inc.id, status=inc.status, changed_by=_user.id))
    if payload.analyst_feedback is not None:
        inc.analyst_feedback = payload.analyst_feedback
    db.commit()
    return {
        "id": inc.id,
        "status": inc.status,
        "analyst_feedback": redact_text(inc.analyst_feedback, inc.affected_account)
        if x_privacy_shield
        else inc.analyst_feedback,
    }


@router.get("/{incident_id}/history")
def history(
    incident_id: int,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return [
        dict(status=c.status, at=iso(c.at))
        for c in db.query(IncidentChange)
        .filter_by(incident_id=incident_id)
        .order_by(IncidentChange.id.desc())
        .limit(100)
    ]


@router.get("/alerts/all")
def list_alerts(
    q: str | None = Query(None, max_length=256),
    id: int | None = None,
    incident_id: int | None = None,
    view: str = "all",
    active: bool = False,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    x_privacy_shield: bool = Header(True),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Alert)
    if id is not None:
        query = query.filter(Alert.id == id)
    if incident_id is not None:
        query = query.filter(Alert.incident_id == incident_id)
    if q:
        query = query.filter(
            Alert.title.ilike(f"%{q}%")
            | Alert.description.ilike(f"%{q}%")
            | Alert.rule_name.ilike(f"%{q}%")
        )
    if view == "active" or active:
        query = query.filter_by(acknowledged=False, false_positive=False)
    elif view == "acknowledged":
        query = query.filter_by(acknowledged=True, false_positive=False)
    elif view == "false_positive":
        query = query.filter_by(false_positive=True)
    alerts = (
        query.outerjoin(NormalizedLog, NormalizedLog.id == Alert.log_id)
        .add_columns(NormalizedLog.actor_user)
        .order_by(Alert.created_at.desc(), Alert.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return [
        {
            "id": a.id,
            "incident_id": a.incident_id,
            "log_id": a.log_id,
            "title": redact_text(a.title, account) if x_privacy_shield else a.title,
            "description": redact_text(a.description, account)
            if x_privacy_shield
            else a.description,
            "severity": a.severity,
            "source_system": a.source_system,
            "rule_name": a.rule_name,
            "acknowledged": a.acknowledged,
            "false_positive": a.false_positive,
            "created_at": iso(a.created_at),
        }
        for a, account in alerts
    ]


@router.patch("/alerts/{alert_id}")
def update_alert(
    alert_id: int,
    payload: AlertFeedbackRequest,
    _user: User = Depends(require_roles("admin", "analyst")),
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    if payload.acknowledged is not None:
        alert.acknowledged = payload.acknowledged
    if payload.false_positive is not None:
        alert.false_positive = payload.false_positive
        if payload.false_positive and alert.incident_id:
            inc = db.query(Incident).filter(Incident.id == alert.incident_id).first()
            if inc:
                inc.status = "false_positive"
                db.add(
                    IncidentChange(
                        incident_id=inc.id, status=inc.status, changed_by=_user.id
                    )
                )
                inc.analyst_feedback = (
                    payload.note or "Marked as false positive by analyst"
                )
    db.commit()
    return {
        "id": alert.id,
        "acknowledged": alert.acknowledged,
        "false_positive": alert.false_positive,
    }
