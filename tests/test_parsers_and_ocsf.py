from app.normalization.ocsf import apply_privacy_shield, to_ocsf
from app.parsers.universal_parser import analyze_log_dna, parse_logs


def test_parse_syslog_ssh_and_firewall():
    raw = (
        "2026-12-08T00:08:12Z auth-srv-01 sshd[4412]: Failed password for rahul.sharma from 185.220.101.45 port 51922 ssh2\n"
        "2026-12-08T00:09:15Z fw-edge-01 kernel: DENY OUTBOUND src=10.14.2.88 dst=45.133.1.99 dpt=4444 proto=TCP user=rahul.sharma"
    )
    fmt, records = parse_logs(raw, log_format="syslog")
    assert fmt == "syslog"
    assert len(records) == 2
    assert records[0]["actor_user"] == "rahul.sharma"
    assert records[0]["status"] == "failed"
    assert records[1]["dst_port"] == 4444
    assert records[1]["source_type"] == "firewall"


def test_parse_json_csv_xml_formats():
    _, json_recs = parse_logs(
        '[{"timestamp":"2026-12-08T01:00:00Z","source_system":"iam","actor":"alice","status":"success","message":"ok"}]',
        log_format="json",
    )
    assert len(json_recs) == 1
    assert json_recs[0]["actor_user"] == "alice"

    _, csv_recs = parse_logs(
        "timestamp,source_system,actor_user,src_ip,status,message\n2026-12-08T02:00:00Z,db-1,bob,10.0.0.5,failed,bad login",
        log_format="csv",
    )
    assert len(csv_recs) == 1
    assert csv_recs[0]["src_ip"] == "10.0.0.5"

    _, xml_recs = parse_logs(
        "<Events><Event><Timestamp>2026-12-08T03:00:00Z</Timestamp><SourceSystem>win-dc</SourceSystem><ActorUser>admin</ActorUser><Status>failed</Status><Message>RDP fail</Message></Event></Events>",
        log_format="xml",
    )
    assert len(xml_recs) == 1
    assert xml_recs[0]["source_system"] == "win-dc"


def test_ocsf_and_privacy_shield():
    _, records = parse_logs(
        "2026-12-08T00:08:12Z auth-srv-01 sshd[4412]: Failed password for rahul.sharma from 185.220.101.45 port 51922 ssh2"
    )
    ocsf = to_ocsf(records[0])
    assert ocsf["class_uid"] == 3002
    assert ocsf["class_name"] == "Authentication"
    masked = apply_privacy_shield(
        {"actor_user": "rahul.sharma", "src_ip": "185.220.101.45", "dst_ip": None, "message": "From 185.220.101.45"},
        enabled=True,
    )
    assert masked["src_ip"] == "185.220.xxx.45"
    assert masked["actor_user"] != "rahul.sharma"


def test_log_dna_extraction():
    dna = analyze_log_dna("2026-12-08T03:15:22Z vpn-gw-01 AUTH_FAIL src=198.51.100.77 dpt=443 user=neha")
    assert dna["line_count"] == 1
    assert "timestamp" in dna["detected_tokens"]
    assert "ip_address" in dna["detected_tokens"]
