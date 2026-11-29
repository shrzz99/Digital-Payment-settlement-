"""Analytical API endpoints shared by dashboards and financial reports."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import (
    AnalyticalDataModel,
    DiscrepancyAnalysis,
    GatewayPerformanceReport,
    ReconciliationTrend,
    RefundAnalytics,
    SettlementAnalysis,
)
from ..services import analytics_service

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

Granularity = Query(default="month", pattern="^(day|week|month)$")


@router.get("/settlement", response_model=SettlementAnalysis)
def settlement_analysis(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    granularity: str = Granularity,
    gateway: str | None = None,
    run_id: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementAnalysis:
    return analytics_service.settlement_analysis(db, date_from, date_to, granularity, gateway, run_id)


@router.get("/gateways", response_model=GatewayPerformanceReport)
def gateway_performance(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GatewayPerformanceReport:
    return analytics_service.gateway_performance(db, date_from, date_to, gateway)


@router.get("/discrepancies", response_model=DiscrepancyAnalysis)
def discrepancy_analysis(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiscrepancyAnalysis:
    return analytics_service.discrepancy_analysis(db, date_from, date_to, status, gateway)


@router.get("/reconciliation-trend", response_model=ReconciliationTrend)
def reconciliation_trend(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    granularity: str = Granularity,
    run_id: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReconciliationTrend:
    return analytics_service.reconciliation_trend(db, date_from, date_to, granularity, run_id, gateway)


@router.get("/refunds", response_model=RefundAnalytics)
def refund_analytics(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RefundAnalytics:
    return analytics_service.refund_analytics(db, date_from, date_to, gateway)


@router.get("/data-model", response_model=AnalyticalDataModel)
def data_model(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalyticalDataModel:
    return analytics_service.data_model(db)
