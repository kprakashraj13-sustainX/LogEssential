import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

_TMP_DIR = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DEMO_MODE"] = "true"
os.environ["MODEL_PATH"] = str(Path(_TMP_DIR.name) / "test.pkl")
os.environ["DATABASE_URL"] = (
    f"sqlite:///{(Path(_TMP_DIR.name) / 'test_logsentinel.db').as_posix()}"
)
os.environ["EVIDENCE_VAULT_DIR"] = str(Path(_TMP_DIR.name) / "vault")
