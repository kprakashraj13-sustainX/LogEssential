import hashlib
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy.orm import Session

from app.analytics.window import UNDATED
from app.config import settings
from app.detection.engine import (
    analyze_and_correlate,
    detector,
    evaluate_rules_and_risk,
)
from app.models import CustomParser, LogSource, NormalizedLog, RawEvidence
from app.models.models import ParseOutcome
from app.normalization.ocsf import SEVERITY_TO_OCSF_ID, to_ocsf
from app.parsers.universal_parser import SYSLOG_HEADER_RE, parse_logs


def ingest_raw_content(
    db: Session,
    content: str,
    filename: str = "stream.log",
    source_name: str | None = None,
    ingest_method: str = "upload",
    log_format: str = "auto",
    custom_parser_id: int | None = None,
    uploaded_by: str | None = "system",
    encoding: str = "utf-8",
) -> dict:
    raw_bytes = content.encode(encoding)
    sha256_hash = hashlib.sha256(raw_bytes).hexdigest()

    custom_pattern = None
    custom_mapping = None
    if custom_parser_id:
        cp = db.query(CustomParser).filter(CustomParser.id == custom_parser_id).first()
        if not cp:
            raise ValueError("Unknown custom parser")
        if cp:
            custom_pattern = cp.pattern
            custom_mapping = cp.field_mapping

    detected_format, records = parse_logs(
        content=content,
        log_format=log_format,
        filename=filename,
        default_source=source_name,
        custom_pattern=custom_pattern,
        custom_mapping=custom_mapping,
    )

    if source_name and uploaded_by != "system_seed":
        for rec in records:
            rec["source_system"] = source_name
    vault_dir = Path(settings.EVIDENCE_VAULT_DIR)
    vault_dir.mkdir(parents=True, exist_ok=True)
    vault_file = vault_dir / uuid4().hex

    evidence = RawEvidence(
        source_name=source_name
        or (records[0]["source_system"] if records else "unknown-source"),
        filename=filename,
        ingest_method=ingest_method,
        log_format=detected_format,
        sha256_hash=sha256_hash,
        byte_size=len(raw_bytes),
        record_count=len(records),
        raw_content=content,
        storage_path=vault_file.name,
        integrity_status="verified",
        uploaded_by=uploaded_by,
    )
    db.add(evidence)
    db.flush()

    attempted = len(records)
    parsed = len(records)
    if detected_format in {"custom", "syslog"}:
        lines = [line.strip() for line in content.splitlines() if line.strip()]
        attempted = len(lines)
        if detected_format == "syslog":
            parsed = sum(bool(SYSLOG_HEADER_RE.match(line)) for line in lines)
    db.add(
        ParseOutcome(
            evidence_id=evidence.id,
            encoding=encoding,
            attempted=attempted,
            parsed=parsed,
        )
    )
    ml_scores = detector.score_records(records)
    created_logs: list[NormalizedLog] = []
    source_cache: dict[str, LogSource] = {
        s.name: s
        for s in db.query(LogSource).filter(
            LogSource.name.in_({r["source_system"] for r in records})
        )
    }

    for rec, (anom_score, is_anom) in zip(records, ml_scores):
        sys_name = rec["source_system"]
        src_obj = source_cache.get(sys_name)
        if not src_obj:
            src_obj = LogSource(
                name=sys_name,
                source_type=rec["source_type"],
                host=sys_name,
                log_format=detected_format,
                status="active",
                last_seen=datetime.now(timezone.utc),
                total_ingested=0,
            )
            db.add(src_obj)
            db.flush()
            source_cache[sys_name] = src_obj

        src_obj.last_seen = datetime.now(timezone.utc)
        src_obj.total_ingested += 1
        src_obj.status = "active"

        risk_score, rules_hit = evaluate_rules_and_risk(rec, anom_score, is_anom)
        ocsf_payload = to_ocsf(rec)
        ocsf_payload["detection_rules"] = rules_hit
        ocsf_payload["ml_anomaly_score"] = anom_score
        ocsf_payload["risk_score"] = risk_score

        final_sev = rec["severity"]
        if risk_score >= 85:
            final_sev = "critical"
        elif risk_score >= 70 and final_sev in {"normal", "warning"}:
            final_sev = "high"

        ocsf_payload.update(
            severity=final_sev, severity_id=SEVERITY_TO_OCSF_ID[final_sev]
        )
        nlog = NormalizedLog(
            evidence_id=evidence.id,
            source_id=src_obj.id,
            event_time=rec["event_time"] or UNDATED,
            class_uid=ocsf_payload["class_uid"],
            class_name=ocsf_payload["class_name"],
            category_name=ocsf_payload["category_name"],
            activity_name=ocsf_payload["activity_name"],
            severity_id=ocsf_payload["severity_id"],
            severity=final_sev,
            source_system=sys_name,
            source_type=rec["source_type"],
            actor_user=rec.get("actor_user"),
            src_ip=rec.get("src_ip"),
            dst_ip=rec.get("dst_ip"),
            dst_port=rec.get("dst_port"),
            status=rec["status"],
            message=rec["message"],
            anomaly_score=anom_score,
            is_anomalous=is_anom or risk_score >= 60,
            risk_score=risk_score,
            ocsf_payload=ocsf_payload,
            raw_line=rec["raw_line"],
        )
        db.add(nlog)
        created_logs.append(nlog)

    db.flush()
    new_alerts = analyze_and_correlate(db, created_logs)
    result = {
        "evidence_id": evidence.id,
        "sha256_hash": sha256_hash,
        "detected_format": detected_format,
        "ingested_count": len(created_logs),
        "anomalies_detected": sum(1 for lg in created_logs if lg.is_anomalous),
        "alerts_generated": len(new_alerts),
    }
    # Create a fresh file exclusively. Clean up only that file on a failed commit.
    with vault_file.open("xb") as output:
        output.write(raw_bytes)
    try:
        db.commit()
    except Exception:
        db.rollback()
        vault_file.unlink(missing_ok=True)
        raise
    return result
