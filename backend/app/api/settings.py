from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth.security import get_current_user, require_roles
from app.config import settings
from app.database import get_db
from app.models import SystemSetting, User

router = APIRouter(prefix="/api/settings", tags=["System Settings"])


class SettingsUpdateRequest(BaseModel):
    offline_mode: bool | None = None
    privacy_shield_default: bool | None = None


def _get_bool(db: Session, key: str, default: bool) -> bool:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        return default
    return row.value.lower() == "true"


@router.get("")
def get_settings(
    _user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return {
        "offline_mode": _get_bool(db, "offline_mode", settings.OFFLINE_MODE),
        "privacy_shield_default": _get_bool(
            db, "privacy_shield_default", settings.PRIVACY_MASKING_DEFAULT
        ),
        "database_engine": "PostgreSQL"
        if "postgresql" in settings.DATABASE_URL
        else "SQLite (Local Fallback)",
        "ocsf_version": "1.1.0",
        "ml_engine": "Scikit-learn IsolationForest",
    }


@router.patch("")
def update_settings(
    payload: SettingsUpdateRequest,
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    updates = {}
    if payload.offline_mode is not None:
        updates["offline_mode"] = "true" if payload.offline_mode else "false"
    if payload.privacy_shield_default is not None:
        updates["privacy_shield_default"] = (
            "true" if payload.privacy_shield_default else "false"
        )

    for key, val in updates.items():
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if row:
            row.value = val
        else:
            db.add(SystemSetting(key=key, value=val))
    db.commit()
    return get_settings(_admin, db)
