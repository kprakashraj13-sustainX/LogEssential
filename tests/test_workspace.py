"""Contract tests. conftest directs all writes to an isolated temporary directory."""

import hashlib
import json
from datetime import datetime

import pytest
from app.main import app
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        c.headers["Authorization"] = "Bearer " + token(c)
        yield c


def token(c):
    return c.post(
        "/api/auth/login", json={"username": "admin", "password": "Admin@2026"}
    ).json()["access_token"]


def ingest(c, events):
    resp = c.post("/api/logs/ingest", json={"content": json.dumps(events)})
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.mark.parametrize(
    "period,seconds",
    [
        ("15m", 900),
        ("1h", 3600),
        ("6h", 21600),
        ("24h", 86400),
        ("7d", 604800),
        ("30d", 2592000),
    ],
)
def test_rolling_ranges(client, period, seconds):
    data = client.get("/api/analytics/overview", params={"period": period}).json()
    assert (
        datetime.fromisoformat(data["end"]) - datetime.fromisoformat(data["start"])
    ).total_seconds() == seconds
    assert 0 < len(data["activity_series"]) <= 60
    assert (
        sum(x["incoming"] for x in data["activity_series"])
        == data["metrics"]["window_total"]
    )
    assert len(data["risk_heatmap"]) <= 50


def test_half_open_utc_and_masks(client):
    records = [
        dict(
            timestamp=t,
            actor="synthetic.person",
            src_ip="192.0.2.20",
            message="Failed for synthetic.person from 192.0.2.20",
            source_system="fixture",
            severity="warning",
        )
        for t in (
            "2001-05-01T05:30:00+05:30",
            "2001-05-01T00:59:59.999Z",
            "2001-05-01T01:00:00Z",
        )
    ]
    assert ingest(client, records)["detected_format"] == "json"
    params = dict(period="custom", start="2001-05-01T00:00Z", end="2001-05-01T01:00Z")
    data = client.get("/api/analytics/overview", params=params).json()
    assert (
        data["metrics"]["window_total"]
        == sum(r["incoming"] for r in data["activity_series"])
        == 2
    )
    assert data["metrics"]["parsing_success_rate"] is None
    r = client.get(
        "/api/logs",
        params={
            **params,
            "sources": ["fixture", "other"],
            "severities": ["warning", "high", "critical"],
        },
    )
    assert r.json()["total"] == 2
    assert "synthetic.person" not in r.text and "192.0.2.20" not in r.text
    for row in r.json()["items"]:
        assert row["event_time"].endswith("+00:00")
        assert row["severity"] == row["ocsf_payload"]["severity"]
    assert client.get("/api/analytics/overview?period=custom").status_code == 422


def test_undated_and_parser_outcomes(client):
    n = ingest(
        client,
        {"source_system": "missing-time", "timestamp": "invalid", "message": "unknown"},
    )
    r = client.get("/api/logs?undated=true&sources=missing-time").json()
    assert r["items"][0]["event_time"] is None
    assert r["items"][0]["evidence_id"] == n["evidence_id"]
    assert (
        client.post("/api/logs/ingest", json={"content": "{invalid"}).status_code == 422
    )
    p = client.post(
        "/api/parsers",
        json=dict(
            name="partial parser",
            pattern="(?P<message>^valid)",
            sample_log="valid",
            field_mapping={},
        ),
    ).json()
    response = client.post(
        "/api/logs/ingest",
        json={"content": "valid\ninvalid", "custom_parser_id": p["id"]},
    )
    assert response.json()["ingested_count"] == 1
    m = client.get("/api/analytics/overview?period=15m").json()["metrics"]
    assert m["parsed"] < m["attempted"] and m["parsing_success_rate"] == round(
        m["parsed"] * 100 / m["attempted"], 1
    )


def test_archive_original_bytes(client):
    raw = b"2026-12-01T01:00:00Z fixture app: caf\xe9"
    data = client.post(
        "/api/logs/upload", files={"file": ("sample.log", raw, "text/plain")}
    ).json()
    assert data["sha256_hash"] == hashlib.sha256(raw).hexdigest()
    url = "/api/evidence/" + str(data["evidence_id"])
    assert client.post(url + "/verify").json()["verified"]
    assert (
        client.get(url, headers={"X-Privacy-Shield": "true"}).json()["raw_content"]
        is None
    )


def test_socket_authentication_and_updates(client):
    with client.websocket_connect("/ws/alerts") as ws:
        ws.send_json({"token": "invalid"})
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
    with client.websocket_connect("/ws/alerts") as ws:
        ws.send_json({"token": token(client)})
        assert ws.receive_json()["type"] == "connected"
        data = ingest(client, dict(timestamp="2020-01-01T00:00:00Z", message="fixture"))
        assert ws.receive_json()["evidence_id"] == data["evidence_id"]


def test_history(client):
    incident = client.get("/api/incidents").json()[0]
    url = "/api/incidents/" + str(incident["id"])
    assert client.patch(url, json={"status": "investigating"}).is_success
    assert client.get(url + "/history").json()[0]["status"] == "investigating"
    assert client.get("/api/incidents/alerts/all?limit=1").is_success


def test_windows_xml(client):
    text = "<Events><Event><ActorUser>tester</ActorUser><DstPort>443</DstPort></Event></Events>"
    n = client.post(
        "/api/logs/ingest", json={"content": text, "source_name": "windows-test"}
    ).json()
    row = client.get(
        "/api/logs?source_system=windows-test&privacy_shield=false"
    ).json()["items"][0]
    assert (
        n["detected_format"] == "xml"
        and row["actor_user"] == "tester"
        and row["dst_port"] == 443
    )


def test_precise_buckets(client):
    ingest(
        client,
        [
            dict(timestamp="2003-02-01T00:01:59.999999Z", message="before"),
            dict(timestamp="2003-02-01T00:02:00.000000Z", message="after"),
        ],
    )
    params = dict(period="custom", start="2003-02-01T00:00Z", end="2003-02-01T01:00Z")
    series = client.get("/api/analytics/overview", params=params).json()[
        "activity_series"
    ]
    assert [r["incoming"] for r in series[:2]] == [1, 1]


def test_masked_status_update_preserves_note(client):
    incident = client.get("/api/incidents").json()[0]
    url = "/api/incidents/" + str(incident["id"])
    note = "Check 192.0.2.8"
    assert client.patch(
        url, json={"status": "open", "analyst_feedback": note}
    ).is_success
    headers = {"X-Privacy-Shield": "true"}
    response = client.patch(url, json={"status": "investigating"}, headers=headers)
    assert response.is_success and "192.0.2.8" not in response.text
    original = client.get(
        "/api/incidents", params={"id": incident["id"], "privacy_shield": False}
    ).json()
    assert original[0]["analyst_feedback"] == note
    assert all(
        not row["sample_log"]
        for row in client.get("/api/parsers", headers=headers).json()
    )
    assert client.post(
        "/api/sources",
        json={"name": "test-private", "host": "192.0.2.8", "source_type": "test"},
    ).is_success
    assert "192.0.2.8" not in client.get("/api/sources", headers=headers).text
