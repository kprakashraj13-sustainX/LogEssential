from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_end_to_end_api_flow():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "online"

        login_resp = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@2026"})
        assert login_resp.status_code == 200
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        overview = client.get("/api/analytics/overview", headers=headers)
        assert overview.status_code == 200
        ov_data = overview.json()
        assert ov_data["metrics"]["total_logs_processed"] > 0

        # Ingest new suspicious syslog stream
        ingest_resp = client.post(
            "/api/logs/ingest",
            headers=headers,
            json={
                "filename": "pytest_attack.log",
                "log_format": "syslog",
                "content": (
                    "2026-12-08T02:10:00Z auth-srv-99 sshd[999]: Failed password for test.user from 203.0.113.55 port 44111 ssh2\n"
                    "2026-12-08T02:10:05Z auth-srv-99 sshd[999]: Failed password for test.user from 203.0.113.55 port 44112 ssh2\n"
                    "2026-12-08T02:10:12Z fw-edge-99 kernel: DENY OUTBOUND src=10.0.0.10 dst=45.133.1.99 dpt=4444 proto=TCP user=test.user"
                ),
            },
        )
        assert ingest_resp.status_code == 200
        ingest_data = ingest_resp.json()
        assert ingest_data["ingested_count"] == 3
        assert ingest_data["alerts_generated"] >= 1

        # Verify Digital Evidence SHA-256
        ev_id = ingest_data["evidence_id"]
        verify_resp = client.post(f"/api/evidence/{ev_id}/verify", headers=headers)
        assert verify_resp.status_code == 200
        assert verify_resp.json()["verified"] is True

        evidence_detail = client.get(f"/api/evidence/{ev_id}", headers=headers).json()
        Path(evidence_detail["storage_path"]).unlink()
        missing_file_verify = client.post(f"/api/evidence/{ev_id}/verify", headers=headers)
        assert missing_file_verify.status_code == 200
        assert missing_file_verify.json()["verified"] is False
        assert missing_file_verify.json()["computed_vault_file_sha256"] is None

        # Verify PDF Report generation
        incidents = client.get("/api/incidents?privacy_shield=false", headers=headers).json()
        assert len(incidents) >= 1
        pdf_resp = client.get(f"/api/reports/incident/{incidents[0]['id']}/pdf", headers=headers)
        assert pdf_resp.status_code == 200
        assert pdf_resp.content[:4] == b"%PDF"

        # Verify SIEM exports & RBAC viewer restriction
        cef_resp = client.get("/api/logs/export/siem?format=cef", headers=headers)
        assert cef_resp.status_code == 200
        assert "CEF:0|LogSentinel|" in cef_resp.text

        viewer_login = client.post("/api/auth/login", json={"username": "viewer", "password": "Viewer@2026"})
        assert viewer_login.status_code == 200
        viewer_headers = {"Authorization": f"Bearer {viewer_login.json()['access_token']}"}
        forbidden_resp = client.post(
            "/api/logs/ingest",
            headers=viewer_headers,
            json={"filename": "x.log", "content": "test"},
        )
        assert forbidden_resp.status_code == 403
