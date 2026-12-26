from types import SimpleNamespace

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.security import get_current_user
from app.database import get_db
from app.models import Incident, NormalizedLog, RawEvidence, User
from app.normalization.ocsf import mask_ip, mask_username, redact_text
from app.reports.pdf_generator import generate_incident_pdf

router = APIRouter(prefix="/api/reports", tags=["Security Reports"])


@router.get("/incident/{incident_id}/pdf")
def download_incident_pdf(
    incident_id: int,
    x_privacy_shield: bool = Header(False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")

    log_ids = incident.correlated_log_ids or []
    logs = (
        db.query(NormalizedLog)
        .filter(NormalizedLog.id.in_(log_ids))
        .order_by(NormalizedLog.event_time.asc())
        .all()
    )
    ev_ids = list({lg.evidence_id for lg in logs if lg.evidence_id})
    evidences = (
        db.query(RawEvidence).filter(RawEvidence.id.in_(ev_ids)).all() if ev_ids else []
    )

    if x_privacy_shield:

        def masked(item):
            values = dict(vars(item))
            if isinstance(item, Incident):
                for k in ("title", "narrative"):
                    values[k] = redact_text(values[k], item.affected_account)
                values["recommended_steps"] = [
                    redact_text(s, item.affected_account)
                    for s in item.recommended_steps
                ]
                values["affected_account"] = mask_username(item.affected_account)
            else:
                values["actor_user"] = mask_username(item.actor_user)
                values["message"] = redact_text(item.message, item.actor_user)
            values["src_ip"] = mask_ip(item.src_ip)
            return SimpleNamespace(**values)

        incident = masked(incident)
        logs = [masked(row) for row in logs]
    pdf_bytes = generate_incident_pdf(incident, logs, evidences)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=logsentinel-incident-{incident.id}.pdf"
        },
    )
