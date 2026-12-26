from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.orm import Session

from app.auth.security import hash_password
from app.config import settings
from app.models import CustomParser, LogSource, NormalizedLog, SystemSetting, User
from app.services.ingest import ingest_raw_content

DATASETS_DIR = Path(__file__).resolve().parents[2] / "datasets"


def seed_initial_data(db: Session) -> None:
    if not settings.DEMO_MODE:
        return
    if db.query(User).count() == 0:
        db.add_all(
            [
                User(
                    username="admin",
                    email="admin@logsentinel.local",
                    full_name="Security Administrator",
                    password_hash=hash_password("Admin@2026"),
                    role="admin",
                ),
                User(
                    username="analyst",
                    email="analyst@logsentinel.local",
                    full_name="SOC Analyst",
                    password_hash=hash_password("Analyst@2026"),
                    role="analyst",
                ),
                User(
                    username="viewer",
                    email="viewer@logsentinel.local",
                    full_name="Audit Viewer",
                    password_hash=hash_password("Viewer@2026"),
                    role="viewer",
                ),
            ]
        )
        db.commit()

    if db.query(SystemSetting).count() == 0:
        db.add_all(
            [
                SystemSetting(key="offline_mode", value="true"),
                SystemSetting(key="privacy_shield_default", value="true"),
            ]
        )
        db.commit()

    if db.query(CustomParser).count() == 0:
        db.add(
            CustomParser(
                name="Edge Firewall Key-Value Parser",
                log_format="regex",
                pattern=(
                    r"(?P<timestamp>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\s+"
                    r"(?P<source_system>[\w.\-]+)\s+kernel:\s+(?P<action>DENY|ALLOW).*?"
                    r"src=(?P<src_ip>\d+\.\d+\.\d+\.\d+)\s+dst=(?P<dst_ip>\d+\.\d+\.\d+\.\d+)\s+"
                    r"dpt=(?P<dst_port>\d+)(?:.*?user=(?P<actor_user>[\w.\-]+))?"
                ),
                field_mapping={
                    "timestamp": "timestamp",
                    "source_system": "source_system",
                    "src_ip": "src_ip",
                    "dst_ip": "dst_ip",
                    "dst_port": "dst_port",
                    "actor_user": "actor_user",
                },
                sample_log=(
                    "2026-12-08T00:09:15Z fw-edge-01 kernel: DENY OUTBOUND "
                    "src=10.14.2.88 dst=45.133.1.99 dpt=4444 proto=TCP user=rahul.sharma bytes=482100"
                ),
                created_by="admin",
            )
        )
        db.commit()

    if db.query(NormalizedLog).count() == 0 and DATASETS_DIR.exists():
        sample_files = [
            ("sample_syslog.log", "syslog", "auth-srv-01"),
            ("sample_cloud_events.json", "json", "cloud-iam-prod"),
            ("sample_firewall.csv", "csv", "fw-branch-02"),
            ("sample_windows_events.xml", "xml", "win-dc-01"),
        ]
        for fname, fmt, src_name in sample_files:
            fpath = DATASETS_DIR / fname
            if fpath.exists():
                ingest_raw_content(
                    db=db,
                    content=fpath.read_text(encoding="utf-8"),
                    filename=fname,
                    source_name=src_name,
                    ingest_method="upload",
                    log_format=fmt,
                    uploaded_by="system_seed",
                )

        # Add a couple of offline nodes for realistic Source Management visibility
        for offline_name, stype, host in [
            ("legacy-ids-02", "firewall", "10.14.99.20"),
            ("dr-vault-backup", "database", "10.20.99.50"),
        ]:
            if not db.query(LogSource).filter(LogSource.name == offline_name).first():
                db.add(
                    LogSource(
                        name=offline_name,
                        source_type=stype,
                        host=host,
                        log_format="syslog",
                        status="offline",
                        last_seen=datetime(2026, 12, 7, 22, 15, tzinfo=timezone.utc),
                        total_ingested=0,
                    )
                )
        db.commit()
