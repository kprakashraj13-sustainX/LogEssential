from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func

from app.models import NormalizedLog as Log

UTC = timezone.utc
# Legacy event_time is NOT NULL. Reserve an explicit sentinel for undated records.
UNDATED = datetime(1, 1, 1, tzinfo=UTC)
DURATIONS = {
    "15m": 900,
    "1h": 3600,
    "6h": 21600,
    "24h": 86400,
    "7d": 604800,
    "30d": 2592000,
}


def utc(dt):
    if dt is None:
        return None
    return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)


def iso(dt):
    value = utc(dt)
    return value.isoformat() if value and value != UNDATED else None


def window(db, period, start=None, end=None, now=None):
    now = utc(now or datetime.now(UTC))
    if period == "custom" or (not period and (start or end)):
        if not start or not end or utc(start) >= utc(end):
            raise HTTPException(422, "Choose a start before the end.")
        return utc(start), utc(end)
    if period == "latest":
        latest = (
            db.query(func.max(Log.event_time)).filter(Log.event_time > UNDATED).scalar()
        )
        first = (utc(latest) or now).replace(hour=0, minute=0, second=0, microsecond=0)
        return first, first + timedelta(days=1)
    if period not in DURATIONS:
        raise HTTPException(422, "Unsupported time range")
    return now - timedelta(seconds=DURATIONS[period]), now


def in_window(field, start, end):
    return (field >= start) & (field < end) & (field > UNDATED)
