import csv
import io
import json
import re
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from typing import Any

ISO_TS_RE = re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?")
SYSLOG_HEADER_RE = re.compile(
    r"^(?P<timestamp>\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?|[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+"
    r"(?P<host>[\w.\-]+)\s+(?P<process>[\w.\-]+?)(?:\[\d+\])?:\s+(?P<body>.+)$"
)
SSH_FAIL_RE = re.compile(
    r"Failed\s+(?P<method>\w+)\s+for\s+(?:invalid\s+user\s+)?(?P<user>[\w.\-]+)\s+from\s+(?P<src_ip>\d+\.\d+\.\d+\.\d+)\s+port\s+(?P<port>\d+)",
    re.IGNORECASE,
)
SSH_OK_RE = re.compile(
    r"Accepted\s+(?P<method>\w+)\s+for\s+(?P<user>[\w.\-]+)\s+from\s+(?P<src_ip>\d+\.\d+\.\d+\.\d+)\s+port\s+(?P<port>\d+)",
    re.IGNORECASE,
)
FW_KV_RE = re.compile(r"(?P<key>\w+)=(?P<val>[^\s]+)")
IP_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
PORT_RE = re.compile(r"\bport\s+(\d{1,5})\b|\bdpt=(\d{1,5})\b", re.IGNORECASE)


def parse_timestamp(raw_ts: str | None) -> datetime | None:
    if not raw_ts:
        return None
    cleaned = raw_ts.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
    for fmt in ("%b %d %H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            dt = datetime.strptime(raw_ts.strip(), fmt)
            if dt.year == 1900:
                dt = dt.replace(year=datetime.now(timezone.utc).year)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def detect_format(content: str, filename: str | None = None) -> str:
    if filename and not filename.lower().endswith((".syslog", ".log")):
        lower = filename.lower()
        if (
            lower.endswith(".json")
            or lower.endswith(".jsonl")
            or lower.endswith(".ndjson")
        ):
            return "json"
        if lower.endswith(".csv"):
            return "csv"
        if lower.endswith(".xml"):
            return "xml"
        if lower.endswith(".log") or lower.endswith(".syslog"):
            return "syslog"
    stripped = content.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return "json"
    if stripped.startswith("<"):
        return "xml"
    first_line = stripped.splitlines()[0] if stripped else ""
    if "," in first_line and (
        "timestamp" in first_line.lower()
        or "source" in first_line.lower()
        or "ip" in first_line.lower()
    ):
        return "csv"
    return "syslog"


def _normalize_severity(val: str | None, status: str, message: str) -> str:
    if val:
        v = str(val).strip().lower()
        if v in {"critical", "crit", "emerg", "alert", "fatal"}:
            return "critical"
        if v in {"high", "error", "err"}:
            return "high"
        if v in {"warning", "warn", "medium"}:
            return "warning"
        if v in {"normal", "info", "low", "debug"}:
            return "normal"
    msg_l = message.lower()
    if "bulk" in msg_l or "exfil" in msg_l or "critical" in msg_l:
        return "critical"
    if (
        "deny" in msg_l
        or "blocked" in msg_l
        or "failed" in msg_l
        or "unexpected" in msg_l
        or status in {"failed", "blocked", "denied"}
    ):
        return (
            "high"
            if (
                "c2" in msg_l
                or "4444" in msg_l
                or "admin" in msg_l
                or "unexpected" in msg_l
            )
            else "warning"
        )
    return "normal"


def _parse_json_records(content: str) -> list[dict[str, Any]]:
    stripped = content.strip()
    records: list[dict[str, Any]] = []
    if stripped.startswith("["):
        data = json.loads(stripped)
        if isinstance(data, list):
            records = [item for item in data if isinstance(item, dict)]
    else:
        try:
            single = json.loads(stripped)
        except json.JSONDecodeError:
            single = None
        if isinstance(single, dict):
            return [_coerce_record(single, content)]
        for line in stripped.splitlines():
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            if isinstance(obj, dict):
                records.append(obj)
    return [_coerce_record(r, json.dumps(r)) for r in records]


def _parse_csv_records(content: str) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(content.strip()))
    results = []
    for row in reader:
        raw_line = ",".join(str(v or "") for v in row.values())
        results.append(_coerce_record(dict(row), raw_line))
    return results


def _parse_xml_records(content: str) -> list[dict[str, Any]]:
    root = ET.fromstring(content.strip())
    nodes = root.findall(".//Event") or root.findall(".//Log") or list(root)
    results = []
    for node in nodes:
        row: dict[str, Any] = {}
        for child in node:
            row[child.tag] = child.text or ""
        if row:
            raw_line = ET.tostring(node, encoding="unicode")
            results.append(_coerce_record(row, raw_line))
    return results


def _parse_syslog_line(line: str, default_source: str | None = None) -> dict[str, Any]:
    m = SYSLOG_HEADER_RE.match(line)
    if not m:
        ips = IP_RE.findall(line)
        port_m = PORT_RE.search(line)
        port = int(port_m.group(1) or port_m.group(2)) if port_m else None
        status = (
            "failed" if "fail" in line.lower() or "error" in line.lower() else "success"
        )
        return _coerce_record(
            {
                "timestamp": ISO_TS_RE.search(line).group(0)
                if ISO_TS_RE.search(line)
                else None,
                "source_system": default_source or "unknown-host",
                "source_type": "application",
                "src_ip": ips[0] if ips else None,
                "dst_port": port,
                "status": status,
                "message": line,
            },
            line,
        )

    ts = m.group("timestamp")
    host = m.group("host")
    process = m.group("process").lower()
    body = m.group("body")

    record: dict[str, Any] = {
        "timestamp": ts,
        "source_system": host,
        "source_type": "server",
        "event_type": process,
        "status": "success",
        "message": body,
    }

    if ssh_fail := SSH_FAIL_RE.search(body):
        record.update(
            {
                "source_type": "server",
                "event_type": "SSHLogin",
                "actor_user": ssh_fail.group("user"),
                "src_ip": ssh_fail.group("src_ip"),
                "dst_port": int(ssh_fail.group("port")),
                "status": "failed",
                "severity": "warning",
            }
        )
    elif ssh_ok := SSH_OK_RE.search(body):
        record.update(
            {
                "source_type": "server",
                "event_type": "SSHLogin",
                "actor_user": ssh_ok.group("user"),
                "src_ip": ssh_ok.group("src_ip"),
                "dst_port": int(ssh_ok.group("port")),
                "status": "success",
                "severity": "normal",
            }
        )
    elif "kernel" in process or "DENY" in body or "ALLOW" in body:
        kvs = {
            km.group("key").lower(): km.group("val") for km in FW_KV_RE.finditer(body)
        }
        is_deny = (
            "deny" in body.lower() or "drop" in body.lower() or "block" in body.lower()
        )
        record.update(
            {
                "source_type": "firewall",
                "event_type": "NetworkTraffic",
                "actor_user": kvs.get("user"),
                "src_ip": kvs.get("src"),
                "dst_ip": kvs.get("dst"),
                "dst_port": int(kvs["dpt"])
                if "dpt" in kvs and kvs["dpt"].isdigit()
                else None,
                "status": "blocked" if is_deny else "allowed",
                "severity": "high" if is_deny else "normal",
            }
        )
    elif "systemd" in process or "restart" in body.lower() or "exited" in body.lower():
        record.update(
            {
                "source_type": "application",
                "event_type": "ServiceStateChange",
                "status": "failed"
                if ("unexpected" in body.lower() or "exited" in body.lower())
                else "success",
                "severity": "warning" if "restart" in body.lower() else "normal",
            }
        )
    elif "nginx" in process or "apache" in process:
        ips = IP_RE.findall(body)
        record.update(
            {
                "source_type": "application",
                "event_type": "HTTPRequest",
                "src_ip": ips[0] if ips else None,
                "status": "failed"
                if any(code in body for code in (" 500 ", " 502 ", " 403 ", " 401 "))
                else "success",
                "severity": "normal",
            }
        )
    return _coerce_record(record, line)


def _coerce_record(raw: dict[str, Any], raw_line: str) -> dict[str, Any]:
    lowered = {str(k).lower(): v for k, v in raw.items()}
    ts_raw = (
        lowered.get("timestamp") or lowered.get("event_time") or lowered.get("time")
    )
    event_time = parse_timestamp(str(ts_raw) if ts_raw else None)

    message = str(lowered.get("message") or lowered.get("msg") or raw_line)
    status = str(lowered.get("status") or lowered.get("outcome") or "success").lower()
    src_ip = lowered.get("src_ip") or lowered.get("source_ip") or lowered.get("srcip")
    dst_ip = lowered.get("dst_ip") or lowered.get("dest_ip") or lowered.get("dstip")
    dst_port_raw = (
        lowered.get("dst_port")
        or lowered.get("dstport")
        or lowered.get("port")
        or lowered.get("dpt")
    )
    try:
        dst_port = int(dst_port_raw) if dst_port_raw not in (None, "") else None
    except (TypeError, ValueError):
        dst_port = None

    actor_user = (
        lowered.get("actor_user")
        or lowered.get("actoruser")
        or lowered.get("actor")
        or lowered.get("user")
        or lowered.get("username")
    )
    source_system = str(
        lowered.get("source_system")
        or lowered.get("sourcesystem")
        or lowered.get("host")
        or "unknown-system"
    )
    source_type = str(
        lowered.get("source_type") or lowered.get("sourcetype") or "server"
    ).lower()
    event_type = str(
        lowered.get("event_type")
        or lowered.get("action")
        or lowered.get("eventid")
        or "SystemEvent"
    )
    severity = _normalize_severity(lowered.get("severity"), status, message)

    return {
        "event_time": event_time,
        "source_system": source_system,
        "source_type": source_type,
        "event_type": event_type,
        "actor_user": str(actor_user) if actor_user else None,
        "src_ip": str(src_ip) if src_ip else None,
        "dst_ip": str(dst_ip) if dst_ip else None,
        "dst_port": dst_port,
        "status": status,
        "severity": severity,
        "message": message,
        "raw_line": raw_line,
    }


def parse_with_custom_regex(
    content: str,
    pattern: str,
    field_mapping: dict[str, str],
    default_source: str | None = None,
) -> list[dict[str, Any]]:
    compiled = re.compile(pattern)
    results = []
    for line in content.splitlines():
        line = line.strip()
        if not line:
            continue
        match = compiled.search(line)
        if not match:
            continue
        gd = match.groupdict()
        mapped: dict[str, Any] = {"source_system": default_source or "custom-source"}
        for regex_group, target_field in field_mapping.items():
            if regex_group in gd:
                mapped[target_field] = gd[regex_group]
        for k, v in gd.items():
            if k not in field_mapping:
                mapped[k] = v
        results.append(_coerce_record(mapped, line))
    return results


def parse_logs(
    content: str,
    log_format: str = "auto",
    filename: str | None = None,
    default_source: str | None = None,
    custom_pattern: str | None = None,
    custom_mapping: dict[str, str] | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    if custom_pattern:
        return "custom", parse_with_custom_regex(
            content, custom_pattern, custom_mapping or {}, default_source
        )

    detected = (
        detect_format(content, filename) if log_format == "auto" else log_format.lower()
    )
    if detected == "json":
        records = _parse_json_records(content)
    elif detected == "csv":
        records = _parse_csv_records(content)
    elif detected == "xml":
        records = _parse_xml_records(content)
    else:
        detected = "syslog"
        records = [
            _parse_syslog_line(line.strip(), default_source=default_source)
            for line in content.splitlines()
            if line.strip()
        ]
    return detected, records


def analyze_log_dna(sample_text: str) -> dict[str, Any]:
    """Identify structural patterns (Log DNA) in unfamiliar log lines and suggest regex."""
    lines = [ln.strip() for ln in sample_text.splitlines() if ln.strip()]
    signatures: Counter[str] = Counter()
    detected_tokens: set[str] = set()

    for line in lines:
        sig = UUID_RE.sub("<UUID>", line)
        sig = ISO_TS_RE.sub("<TIMESTAMP>", sig)
        sig = IP_RE.sub("<IP>", sig)
        sig = re.sub(r"\b\d+\b", "<NUM>", sig)
        if "<TIMESTAMP>" in sig:
            detected_tokens.add("timestamp")
        if "<IP>" in sig:
            detected_tokens.add("ip_address")
        if "<UUID>" in sig:
            detected_tokens.add("uuid")
        if "<NUM>" in sig:
            detected_tokens.add("numeric_metric")
        if "=" in line:
            detected_tokens.add("key_value_pairs")
        signatures[sig] += 1

    suggested_regex = (
        r"(?P<timestamp>\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}Z?)\s+"
        r"(?P<source_system>[\w.\-]+)\s+(?P<message>.+)"
    )
    if "=" in sample_text and IP_RE.search(sample_text):
        suggested_regex = (
            r"(?P<timestamp>\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}Z?)\s+"
            r"(?P<source_system>[\w.\-]+).*?src=(?P<src_ip>\d+\.\d+\.\d+\.\d+)"
            r"(?:.*?dst=(?P<dst_ip>\d+\.\d+\.\d+\.\d+))?(?:.*?dpt=(?P<dst_port>\d+))?"
            r"(?:.*?user=(?P<actor_user>[\w.\-]+))?"
        )

    return {
        "line_count": len(lines),
        "unique_patterns": len(signatures),
        "detected_tokens": sorted(detected_tokens),
        "top_signatures": [
            {"pattern": pat, "count": cnt} for pat, cnt in signatures.most_common(5)
        ],
        "suggested_regex": suggested_regex,
        "suggested_mapping": {
            "timestamp": "timestamp",
            "source_system": "source_system",
            "src_ip": "src_ip",
            "dst_ip": "dst_ip",
            "dst_port": "dst_port",
            "actor_user": "actor_user",
            "message": "message",
        },
    }
