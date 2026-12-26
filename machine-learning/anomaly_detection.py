from __future__ import annotations

import ipaddress
import os
import pickle
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

MODEL_PATH = Path(
    os.getenv("MODEL_PATH")
    or Path(__file__).resolve().parent / "models" / "isolation_forest.pkl"
)
HIGH_RISK_PORTS = {22, 23, 3389, 4444, 5555, 6667, 8080, 9001}


def _is_external_ip(ip: str | None) -> int:
    if not ip:
        return 0
    try:
        addr = ipaddress.ip_address(ip)
        return 0 if (addr.is_private or addr.is_loopback) else 1
    except ValueError:
        return 0


def extract_features(records: list[dict[str, Any]]) -> np.ndarray:
    rows = []
    for rec in records:
        dt = rec.get("event_time")
        hour = dt.hour if dt is not None else 12
        is_off_hours = 1 if (hour < 6 or hour >= 22) else 0
        status = str(rec.get("status", "success")).lower()
        is_failed = 1 if status in {"failed", "blocked", "denied", "error"} else 0
        sev_map = {"normal": 1, "warning": 2, "high": 3, "critical": 4}
        sev_id = sev_map.get(str(rec.get("severity", "normal")).lower(), 1)
        ext_ip = _is_external_ip(rec.get("src_ip")) or _is_external_ip(
            rec.get("dst_ip")
        )
        port = rec.get("dst_port") or 0
        high_port = 1 if port in HIGH_RISK_PORTS else 0
        msg = str(rec.get("message", "")).lower()
        sensitive = (
            1
            if any(
                k in msg
                for k in (
                    "bulk",
                    "export",
                    "assumerole",
                    "admin",
                    "c2",
                    "restart",
                    "exited",
                )
            )
            else 0
        )
        rows.append(
            [hour, is_off_hours, is_failed, sev_id, ext_ip, high_port, sensitive]
        )
    df = pd.DataFrame(
        rows,
        columns=[
            "hour",
            "is_off_hours",
            "is_failed",
            "severity_id",
            "is_external_ip",
            "high_risk_port",
            "sensitive_action",
        ],
    )
    return df.to_numpy(dtype=float)


def build_baseline_training_data() -> np.ndarray:
    rng = np.random.default_rng(42)
    normal_samples = []
    for _ in range(260):
        hour = int(rng.integers(8, 20))
        normal_samples.append([hour, 0, 0, 1, 0, 0, 0])
    for _ in range(30):
        hour = int(rng.integers(7, 21))
        normal_samples.append([hour, 0, 0, 1, 0, 1, 0])
    return np.array(normal_samples, dtype=float)


class AnomalyDetector:
    def __init__(self, model_path: Path | None = None) -> None:
        self.model_path = model_path or MODEL_PATH
        self.model = self._load_or_train()

    def _load_or_train(self) -> IsolationForest:
        if self.model_path.exists():
            try:
                with self.model_path.open("rb") as f:
                    return pickle.load(f)
            except Exception:
                # Fall back in memory without replacing a saved model.
                model = IsolationForest(
                    n_estimators=60, contamination=0.1, random_state=42
                )
                return model.fit(build_baseline_training_data())
        model = IsolationForest(n_estimators=60, contamination=0.1, random_state=42)
        baseline = build_baseline_training_data()
        model.fit(baseline)
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        with self.model_path.open("wb") as f:
            pickle.dump(model, f)
        return model

    def score_records(self, records: list[dict[str, Any]]) -> list[tuple[float, bool]]:
        if not records:
            return []
        features = extract_features(records)
        preds = self.model.predict(features)
        raw_scores = self.model.decision_function(features)
        results: list[tuple[float, bool]] = []
        for idx, (pred, raw) in enumerate(zip(preds, raw_scores)):
            # Convert decision_function (higher=more normal) to 0..1 risk anomaly score
            normalized_score = float(np.clip(0.5 - raw * 1.4, 0.01, 0.99))
            rec = records[idx]
            is_anom = bool(pred == -1 or normalized_score >= 0.62)
            # Boost score when multiple anomaly indicators coincide
            if (
                str(rec.get("severity", "")).lower() in {"high", "critical"}
                and normalized_score < 0.65
            ):
                normalized_score = max(normalized_score, 0.68)
                is_anom = True
            results.append((round(normalized_score, 3), is_anom))
        return results
