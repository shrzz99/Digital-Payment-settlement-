"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Load simple KEY=VALUE files without adding an extra dependency."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


for env_file in (BASE_DIR.parent / ".env", BASE_DIR / ".env"):
    _load_dotenv(env_file)

PORT = int(os.getenv("PORT", "8001"))

# SQLite is used locally. Set DATABASE_URL to a postgresql+psycopg:// URL for production.
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'financial_reconciliation.db'}")

SECRET_KEY = os.getenv("SECRET_KEY", "local-jury-demo-secret-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "120"))

DEMO_EMAIL = os.getenv("DEMO_EMAIL", "demo@settlements.io")
DEMO_PASSWORD = os.getenv("DEMO_PASSWORD", "Demo@1234")
DEMO_NAME = "Jury Demonstration User"

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173",
    ).split(",")
    if origin.strip()
]

DEFAULT_RECONCILIATION_CONFIG: dict[str, object] = {
    "processing_fee_rate": "0.018",     # 1.8% of captured amount
    "fixed_fee": "0.00",                # per successful capture
    "tax_rate": "0.18",                 # 18% tax on processing fee
    "date_tolerance_days": 3,           # fallback matching window
    "amount_tolerance": "0.01",         # rounding tolerance in INR
}

SAMPLE_CSV_DIR = BASE_DIR / "sample_csv"
