import importlib.util
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.models import Alert, Incident, NormalizedLog

_ML_PATH = (
    Path(__file__).resolve().parents[3] / "machine-learning" / "anomaly_detection.py"
)
_spec = importlib.util.spec_from_file_location("logsentinel_ml", str(_ML_PATH))
_ml_module = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(_ml_module)

detector = _ml_module.AnomalyDetector()


def evaluate_rules_and_risk(
    record: dict[str, Any], anomaly_score: float, is_anomalous: bool
) -> tuple[int, list[str]]:
    rules_hit: list[str] = []
    risk = int(anomaly_score * 55)
    dt = record.get("event_time")
    hour = dt.hour if dt else 12
    status = str(record.get("status", "")).lower()
    msg = str(record.get("message", "")).lower()
    port = record.get("dst_port")
    sev = str(record.get("severity", "normal")).lower()

    if status in {"failed", "blocked", "denied"} and (hour < 6 or hour >= 22):
        rules_hit.append("Off-Hours Authentication / Access Failure")
        risk += 25
    elif status == "failed":
        rules_hit.append("Authentication Failure")
        risk += 12

    if port in {4444, 8080, 3389, 5555} and status in {
        "blocked",
        "denied",
        "failed",
        "allowed",
    }:
        rules_hit.append(f"Suspicious Network Port ({port})")
        risk += 22

    if any(k in msg for k in ("bulk", "export", "exfil", "customer_records")):
        rules_hit.append("Sensitive Bulk Data Access")
        risk += 30

    if "assumerole" in str(record.get("event_type", "")).lower() or "privileged" in msg:
        rules_hit.append("Privileged Role Escalation")
        risk += 22

    if "unexpected service restart" in msg or "exited with status" in msg:
        rules_hit.append("Unexpected Service Restart")
        risk += 18

    if sev == "critical":
        risk = max(risk, 88)
    elif sev == "high":
        risk = max(risk, 72)
    elif is_anomalous and not rules_hit:
        rules_hit.append("ML Isolation Forest Behavioral Anomaly")
        risk = max(risk, 65)

    return min(100, risk), rules_hit


def build_incident_story(
    logs: list[NormalizedLog],
    account: str | None,
    src_ip: str | None,
    source_system: str | None,
    rules: list[str],
) -> tuple[str, str, str, list[str]]:
    systems = sorted({lg.source_system for lg in logs})
    failed_count = sum(1 for lg in logs if lg.status in {"failed", "blocked", "denied"})
    from app.analytics.window import UNDATED, utc

    failures = sorted(
        utc(lg.event_time)
        for lg in logs
        if lg.status == "failed"
        and lg.class_uid == 3002
        and utc(lg.event_time) > UNDATED
    )
    has_success_after_fail = len(failures) >= 2 and any(
        lg.class_uid == 3002
        and lg.status == "success"
        and utc(lg.event_time) > failures[1]
        for lg in logs
    )
    has_outbound = any(
        lg.source_type == "firewall" or lg.dst_port in {4444, 8080} for lg in logs
    )
    has_bulk = any(
        "bulk" in lg.message.lower() or "export" in lg.message.lower() for lg in logs
    )

    if account and failed_count >= 2:
        title = f"Suspicious login & cross-system activity on {account}"
    elif has_outbound:
        title = f"Unusual outbound network traffic on {source_system or 'firewall'}"
    elif any("restart" in lg.message.lower() for lg in logs):
        title = f"Unexpected service restart on {source_system or 'application server'}"
    else:
        title = f"Anomalous activity detected on {source_system or 'monitored host'}"

    summary = (
        f"Correlated {len(logs)} event(s) across {', '.join(systems)}"
        + (f" involving account '{account}'" if account else "")
        + (f" from IP {src_ip}" if src_ip else "")
        + "."
    )

    story_parts = []
    if account:
        story_parts.append(
            f"Account '{account}' exhibited unusual activity across {len(systems)} system(s) ({', '.join(systems)})."
        )
    else:
        story_parts.append(
            f"Host '{source_system}' triggered security anomalies across {len(logs)} correlated event(s)."
        )

    if failed_count >= 2:
        story_parts.append(
            f"There were {failed_count} failed or blocked attempts"
            + (f" originating from {src_ip}" if src_ip else "")
            + ", which merit investigation for repeated access attempts."
        )
    if has_success_after_fail:
        story_parts.append(
            "Crucially, a successful login followed those repeated failures, suggesting the account may have been compromised."
        )
    if has_outbound:
        story_parts.append(
            "Network activity was also observed. Check its direction, port and destination."
        )
    if has_bulk:
        story_parts.append(
            "An event mentions a bulk operation or export. Confirm its scope and authorization."
        )
    if not (failed_count >= 2 or has_outbound or has_bulk):
        story_parts.append(
            f"Detection triggers: {', '.join(sorted(set(rules))) or 'Isolation Forest statistical outlier'}."
        )

    steps = [
        f"Temporarily lock or force MFA step-up for account '{account}'."
        if account
        else "Isolate affected host interface from untrusted subnets.",
        f"Block or rate-limit source IP {src_ip} at the perimeter firewall."
        if src_ip
        else "Review recent outbound firewall sessions for unusual destination ports.",
        "Inspect the raw logs in Digital Evidence Vault and verify SHA-256 chain of custody.",
        "Review privileged role grants and database query audit trails around the incident window.",
    ]
    return title, summary, " ".join(story_parts), steps


def analyze_and_correlate(
    db: Session, created_logs: list[NormalizedLog]
) -> list[Alert]:
    new_alerts: list[Alert] = []
    suspicious_logs = [
        lg
        for lg in created_logs
        if lg.risk_score >= 60 or lg.severity in {"high", "critical"}
    ]
    if not suspicious_logs:
        return new_alerts

    # Group suspicious logs by actor_user, then src_ip, then source_system
    groups: dict[str, list[NormalizedLog]] = {}
    for lg in suspicious_logs:
        key = lg.actor_user or lg.src_ip or lg.source_system
        groups.setdefault(key, []).append(lg)

    for key, group_logs in groups.items():
        max_risk = max(lg.risk_score for lg in group_logs)
        sev = (
            "critical"
            if max_risk >= 85 or any(lg.severity == "critical" for lg in group_logs)
            else "high"
        )
        account = next((lg.actor_user for lg in group_logs if lg.actor_user), None)
        src_ip = next((lg.src_ip for lg in group_logs if lg.src_ip), None)
        source_system = group_logs[0].source_system

        # Check if an open incident already exists for this account or IP to correlate into
        existing_inc = None
        if account:
            existing_inc = (
                db.query(Incident)
                .filter(
                    Incident.affected_account == account,
                    Incident.status.in_(["open", "investigating"]),
                )
                .first()
            )
        if not existing_inc and src_ip:
            existing_inc = (
                db.query(Incident)
                .filter(
                    Incident.src_ip == src_ip,
                    Incident.status.in_(["open", "investigating"]),
                )
                .first()
            )

        all_rules = []
        for lg in group_logs:
            all_rules.extend(lg.ocsf_payload.get("detection_rules", []))

        if existing_inc:
            merged_ids = list(
                dict.fromkeys(
                    [
                        *(existing_inc.correlated_log_ids or []),
                        *[lg.id for lg in group_logs],
                    ]
                )
            )
            existing_inc.correlated_log_ids = merged_ids
            existing_inc.risk_score = max(existing_inc.risk_score, max_risk)
            if sev == "critical":
                existing_inc.severity = "critical"
            all_logs = (
                db.query(NormalizedLog)
                .filter(NormalizedLog.id.in_(merged_ids))
                .order_by(NormalizedLog.event_time.asc())
                .all()
            )
            title, summary, narrative, steps = build_incident_story(
                all_logs,
                account or existing_inc.affected_account,
                src_ip or existing_inc.src_ip,
                source_system,
                all_rules,
            )
            existing_inc.title = title
            existing_inc.summary = summary
            existing_inc.narrative = narrative
            existing_inc.recommended_steps = steps
            incident = existing_inc
        else:
            title, summary, narrative, steps = build_incident_story(
                group_logs, account, src_ip, source_system, all_rules
            )
            incident = Incident(
                title=title,
                severity=sev,
                status="open",
                risk_score=max_risk,
                affected_account=account,
                source_system=source_system,
                src_ip=src_ip,
                summary=summary,
                narrative=narrative,
                recommended_steps=steps,
                correlated_log_ids=[lg.id for lg in group_logs],
            )
            db.add(incident)
            db.flush()

        top_log = max(group_logs, key=lambda x: x.risk_score)
        rule_name = (top_log.ocsf_payload.get("detection_rules") or ["Anomaly Rule"])[0]
        alert = Alert(
            incident_id=incident.id,
            log_id=top_log.id,
            title=incident.title,
            description=top_log.message,
            severity=sev,
            source_system=top_log.source_system,
            rule_name=rule_name,
        )
        db.add(alert)
        db.flush()
        new_alerts.append(alert)

    return new_alerts
