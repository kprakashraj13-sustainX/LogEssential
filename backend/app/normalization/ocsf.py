import json
import re
from typing import Any

SEVERITY_TO_OCSF_ID = {
    "normal": 1,
    "warning": 2,
    "high": 3,
    "critical": 4,
}


def _classify_ocsf(record: dict[str, Any]) -> tuple[int, str, str, str]:
    event_type = (record.get("event_type") or "").lower()
    source_type = (record.get("source_type") or "").lower()
    msg = (record.get("message") or "").lower()

    if (
        any(
            k in event_type
            for k in ("ssh", "login", "logon", "auth", "assumerole", "token")
        )
        or "password" in msg
    ):
        return (
            3002,
            "Authentication",
            "Identity & Access Management",
            record.get("event_type") or "Logon",
        )
    if (
        source_type == "firewall"
        or any(k in event_type for k in ("network", "outbound", "http"))
        or record.get("dst_port")
    ):
        return (
            4001,
            "Network Activity",
            "Network Activity",
            record.get("event_type") or "Traffic",
        )
    if source_type == "database" or "export" in msg or "select" in msg:
        return (
            1001,
            "File / Data Activity",
            "System Activity",
            record.get("event_type") or "DataAccess",
        )
    return (
        1007,
        "Process Activity",
        "System Activity",
        record.get("event_type") or "SystemEvent",
    )


def to_ocsf(record: dict[str, Any]) -> dict[str, Any]:
    event_time = record.get("event_time")
    severity = record.get("severity") or "normal"
    severity_id = SEVERITY_TO_OCSF_ID.get(severity, 1)
    class_uid, class_name, category_name, activity_name = _classify_ocsf(record)

    ocsf = {
        "class_uid": class_uid,
        "class_name": class_name,
        "category_name": category_name,
        "activity_name": activity_name,
        "severity_id": severity_id,
        "severity": severity,
        "time": event_time.isoformat() if event_time else None,
        "status": record.get("status", "unknown"),
        "message": record.get("message", ""),
        "device": {
            "hostname": record.get("source_system", "unknown-system"),
            "type": record.get("source_type", "server"),
        },
        "actor": {
            "user": {"name": record.get("actor_user")}
            if record.get("actor_user")
            else None,
        },
        "src_endpoint": {
            "ip": record.get("src_ip"),
        },
        "dst_endpoint": {
            "ip": record.get("dst_ip"),
            "port": record.get("dst_port"),
        },
        "metadata": {
            "version": "1.1.0",
            "product": {"name": "LogSentinel", "vendor_name": "OpenSource"},
        },
    }
    return ocsf


def mask_ip(ip: str | None) -> str | None:
    if not ip:
        return ip
    parts = ip.split(".")
    if len(parts) == 4:
        return f"{parts[0]}.{parts[1]}.xxx.{parts[3]}"
    return "xxx.xxx"


def mask_username(username: str | None) -> str | None:
    if not username:
        return username
    if len(username) <= 2:
        return "*" * len(username)
    return f"{username[0]}{'*' * max(2, len(username) - 2)}{username[-1]}"


def mask_message(message: str) -> str:
    masked = re.sub(
        r"\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b", r"\1.\2.xxx.\4", message
    )
    masked = re.sub(
        r"([a-zA-Z0-9_.+-]+)@([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)", r"***@\2", masked
    )
    return masked


def redact_text(text, account=None):
    if not text:
        return text
    value = mask_message(text)
    if account:
        value = re.sub(
            re.escape(account), lambda m: mask_username(m.group()), value, flags=re.I
        )
    value = re.sub(
        r"(?i)(\b(?:user(?:name)?=|for (?!account\b)(?:invalid user )?|account ['\"]?|activity on ))([\w.+@-]+)",
        lambda m: m[1] + mask_username(m[2]),
        value,
    )
    return re.sub(r"(?i)(?:[a-f0-9]{0,4}:){3,}[a-f0-9:]+", "[address]", value)


def apply_privacy_shield(
    log_dict: dict[str, Any], enabled: bool = True
) -> dict[str, Any]:
    if not enabled:
        return log_dict
    out = dict(log_dict)
    out["actor_user"] = mask_username(out.get("actor_user"))
    out["src_ip"] = mask_ip(out.get("src_ip"))
    out["dst_ip"] = mask_ip(out.get("dst_ip"))
    out["message"] = redact_text(out.get("message", ""), log_dict.get("actor_user"))
    if "ocsf_payload" in log_dict:
        payload = dict(log_dict["ocsf_payload"])
        payload.update(
            message=out["message"],
            actor={"user": {"name": out["actor_user"]} if out["actor_user"] else None},
            src_endpoint={"ip": out["src_ip"]},
            dst_endpoint={"ip": out["dst_ip"], "port": log_dict.get("dst_port")},
        )
        out["ocsf_payload"] = payload
    return out


def export_siem_cef(logs: list[Any]) -> str:
    lines = []
    for log in logs:
        sev = min(10, log.severity_id * 2 + 1)
        ext = (
            f"src={log.src_ip or ''} dst={log.dst_ip or ''} dpt={log.dst_port or ''} "
            f"suser={log.actor_user or ''} act={log.activity_name} msg={log.message}"
        )
        lines.append(
            f"CEF:0|LogSentinel|UniversalSIEM|1.0|{log.class_uid}|{log.class_name}|{sev}|{ext}"
        )
    return "\n".join(lines)


def export_siem_ocsf_jsonl(logs: list[Any]) -> str:
    return "\n".join(json.dumps(log.ocsf_payload) for log in logs)
