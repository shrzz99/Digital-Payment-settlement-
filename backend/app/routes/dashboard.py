"""Dashboard data endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import DashboardActivity, DashboardCharts, DashboardSummary
from ..services import dashboard_service

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummary)
def summary(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummary:
    return dashboard_service.get_summary(db, date_from, date_to)


@router.get("/charts", response_model=DashboardCharts)
def charts(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardCharts:
    return dashboard_service.get_charts(db, date_from, date_to, gateway)


@router.get("/recent-activity", response_model=DashboardActivity)
def recent_activity(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardActivity:
    return dashboard_service.get_activity(db, date_from, date_to)
