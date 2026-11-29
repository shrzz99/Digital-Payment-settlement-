"""Pytest fixtures with an isolated in-memory SQLite database."""

from __future__ import annotations

import os

os.environ["AUTO_SEED"] = "false"
os.environ["DATABASE_URL"] = "sqlite://"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app

TEST_ENGINE = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=TEST_ENGINE, autoflush=False, autocommit=False, expire_on_commit=False)
Base.metadata.create_all(TEST_ENGINE)


@pytest.fixture()
def db():
    session = TestingSessionLocal()
    for table in reversed(Base.metadata.sorted_tables):
        session.execute(table.delete())
    session.commit()
    yield session
    session.close()


@pytest.fixture(autouse=True)
def override_database(db):
    app.dependency_overrides[get_db] = lambda: db
    yield
    app.dependency_overrides.clear()


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture()
def auth_headers(db, client: TestClient) -> dict[str, str]:
    from app.models import User
    from app.utils.security import hash_password

    user = User(
        email="test@settlements.io",
        full_name="Test Analyst",
        hashed_password=hash_password("Test@1234"),
        role="ADMIN",
        is_active=True,
    )
    db.add(user)
    db.commit()
    response = client.post(
        "/api/auth/login", json={"email": "test@settlements.io", "password": "Test@1234"}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
