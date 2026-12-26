from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from anomaly_detection import AnomalyDetector, MODEL_PATH, build_baseline_training_data  # noqa: E402
from sklearn.ensemble import IsolationForest  # noqa: E402
import pickle  # noqa: E402


def train_and_save() -> Path:
    model = IsolationForest(n_estimators=60, contamination=0.1, random_state=42)
    baseline = build_baseline_training_data()
    model.fit(baseline)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    with MODEL_PATH.open("wb") as f:
        pickle.dump(model, f)
    detector = AnomalyDetector(MODEL_PATH)
    _ = detector.score_records([])
    return MODEL_PATH


if __name__ == "__main__":
    out = train_and_save()
    print(f"Trained Isolation Forest model saved to {out}")
