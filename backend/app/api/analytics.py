from datetime import datetime

from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.analytics.service import get_dashboard_overview
from app.auth.security import get_current_user
from app.database import get_db
from app.models import User

router = APIRouter(prefix="/api/analytics", tags=["Analytics & Threat Radar"])


@router.get("/overview")
def overview(
    period: str | None = None,
    start: datetime | None = None,
    end: datetime | None = None,
    x_privacy_shield: bool = Header(True),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_dashboard_overview(db, period, start, end, x_privacy_shield)
