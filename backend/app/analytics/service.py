from datetime import timedelta

from sqlalchemy import Float, Integer, case, cast, func
from sqlalchemy.orm import Session

from app.analytics.window import UNDATED, in_window, iso, window
from app.models import Alert, Incident, LogSource
from app.models import NormalizedLog as Log
from app.models.models import ParseOutcome
from app.normalization.ocsf import redact_text


def source_links(db, predicate, names):
    # Aggregate each relationship once per source before joining, not once per event.
    result = {}
    for attr in (Log.actor_user, Log.src_ip):
        pairs = (
            db.query(Log.source_system.label("system"), attr.label("key"))
            .filter(
                predicate, Log.source_system.in_(names), attr.isnot(None), attr != ""
            )
            .distinct()
            .subquery()
        )
        other = pairs.alias()
        links = (
            db.query(pairs.c.system, other.c.system, func.count())
            .select_from(pairs)
            .join(
                other, (pairs.c.key == other.c.key) & (pairs.c.system < other.c.system)
            )
            .group_by(pairs.c.system, other.c.system)
            .limit(120)
        )
        for a, b, count in links:
            result[a, b] = result.get((a, b), 0) + count
    return [{"a": a, "b": b, "count": n} for (a, b), n in result.items()]


def get_dashboard_overview(
    db: Session, period=None, start=None, end=None, shield=True
) -> dict:
    first, last = window(
        db, period or ("custom" if start or end else "24h"), start, end
    )
    predicate = in_window(Log.event_time, first, last)
    seconds = (last - first).total_seconds()
    slots = (
        30
        if seconds <= 3600
        else 36
        if seconds <= 21600
        else 12
        if seconds == 86400
        else 36
        if seconds <= 86400
        else min(60, max(2, round(seconds / 43200)))
    )
    if db.get_bind().dialect.name == "sqlite":
        epoch = (
            cast(func.strftime("%s", func.substr(Log.event_time, 1, 19)), Float)
            + cast(func.substr(Log.event_time, 21, 6), Float) / 1000000
        )
        epoch = func.coalesce(epoch, cast(func.strftime("%s", Log.event_time), Float))
    else:
        epoch = func.extract("epoch", Log.event_time)
    bucket = cast(func.floor((epoch - first.timestamp()) * slots / seconds), Integer)
    flag = Log.is_anomalous.is_(True)
    suspicious = flag | Log.severity.in_(["warning", "high", "critical"])
    query = (
        db.query(
            bucket,
            func.count(),
            func.sum(case((suspicious, 1), else_=0)),
            func.sum(case((flag, 1), else_=0)),
            func.max(Log.risk_score),
        )
        .filter(predicate)
        .group_by(bucket)
    )
    series = []
    for n in range(slots):
        at = first + timedelta(seconds=n * seconds / slots)
        label = at.strftime(
            "%d %b" if seconds > 86400 else "%H:%M:%S" if seconds < 3600 else "%H:%M"
        )
        series.append(
            dict(
                at=iso(at), time=label, incoming=0, suspicious=0, anomalies=0, risk=None
            )
        )
    for i, n, sus, anom, risk in query:
        row = series[max(0, min(i, slots - 1))]
        row.update(
            incoming=row["incoming"] + n,
            suspicious=row["suspicious"] + sus,
            anomalies=row["anomalies"] + anom,
            risk=max(row["risk"] or 0, risk),
        )
    count = sum(r["incoming"] for r in series)
    counts = dict(
        db.query(Log.severity, func.count())
        .filter(predicate)
        .group_by(Log.severity)
        .all()
    )
    distribution = [
        dict(
            key=k,
            name=k.title(),
            count=counts.get(k, 0),
            percentage=round(counts.get(k, 0) * 100 / count, 1) if count else 0,
        )
        for k in ("normal", "warning", "high", "critical")
    ]
    riskmap = [
        dict(
            system=name,
            avg_risk=round(float(avg), 1),
            max_risk=peak,
            event_count=n,
            status=status or "unknown",
        )
        for name, avg, peak, n, status in db.query(
            Log.source_system,
            func.avg(Log.risk_score),
            func.max(Log.risk_score),
            func.count(),
            func.max(LogSource.status),
        )
        .outerjoin(LogSource, Log.source_id == LogSource.id)
        .filter(predicate)
        .group_by(Log.source_system)
        .order_by(func.max(Log.risk_score).desc(), Log.source_system)
        .limit(50)
    ]
    attempted, parsed = (
        db.query(func.sum(ParseOutcome.attempted), func.sum(ParseOutcome.parsed))
        .filter(in_window(ParseOutcome.measured_at, first, last))
        .one()
    )
    sources, active = db.query(
        func.count(LogSource.id),
        func.sum(case((LogSource.status == "active", 1), else_=0)),
    ).one()
    alerts = db.query(Alert).filter(Alert.false_positive.is_(False))
    incidents = db.query(Incident).filter(
        Incident.status.in_(["open", "investigating"])
    )
    recent = (
        alerts.join(Log, Log.id == Alert.log_id)
        .add_columns(Log.actor_user)
        .filter(predicate)
        .order_by(Alert.created_at.desc())
        .limit(6)
    )

    return {
        "start": iso(first),
        "end": iso(last),
        "metrics": dict(
            total_logs_processed=db.query(func.count(Log.id)).scalar(),
            window_total=count,
            throughput=count * 60 / seconds,
            anomalies=sum(r["anomalies"] for r in series),
            undated=db.query(func.count(Log.id))
            .filter((Log.event_time == UNDATED) | (Log.event_time.is_(None)))
            .scalar(),
            threat_alerts=alerts.filter(Alert.acknowledged.is_(False)).count(),
            total_alerts=alerts.count(),
            connected_systems=sources,
            active_systems=active or 0,
            offline_systems=sources - (active or 0),
            parsing_success_rate=round(parsed * 100 / attempted, 1)
            if attempted
            else None,
            parsed=parsed or 0,
            attempted=attempted or 0,
            open_incidents=incidents.count(),
        ),
        "activity_series": series,
        "severity_distribution": distribution,
        "risk_heatmap": riskmap,
        "edges": source_links(db, predicate, [r["system"] for r in riskmap[:16]])
        if riskmap
        else [],
        "recent_alerts": [
            dict(
                id=a.id,
                incident_id=a.incident_id,
                log_id=a.log_id,
                title=redact_text(a.title, actor) if shield else a.title,
                description=redact_text(a.description, actor)
                if shield
                else a.description,
                severity=a.severity,
                source_system=a.source_system,
                rule_name=a.rule_name,
                acknowledged=a.acknowledged,
                false_positive=a.false_positive,
                created_at=iso(a.created_at),
            )
            for a, actor in recent
        ],
        "top_incidents": [
            dict(
                id=i.id,
                title=redact_text(i.title, i.affected_account) if shield else i.title,
                risk_score=i.risk_score,
                status=i.status,
            )
            for i in incidents.order_by(
                Incident.risk_score.desc(), Incident.id.desc()
            ).limit(4)
        ],
    }
