"""Financial reporting endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import ReportSummary
from ..services import report_service

router = APIRouter(prefix="/api/reports", tags=["Reports"])

ALLOWED_KINDS = {
    "summary",
    "date",
    "transaction",
    "settlement",
    "discrepancy",
    "gateway",
    "discrepancy_analysis",
    "refund",
    "reconciliation_history",
}


def _validate_kind(kind: str) -> str:
    value = kind.lower()
    if value not in ALLOWED_KINDS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown report type '{kind}'. Allowed: {', '.join(sorted(ALLOWED_KINDS))}.",
        )
    return value


@router.get("/summary", response_model=ReportSummary)
def report_summary(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportSummary:
    return report_service.get_summary(db, date_from, date_to, status, gateway)


@router.get("/rows", response_model=list[dict])
def report_rows(
    kind: str = "summary",
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    return report_service.get_rows(db, _validate_kind(kind), date_from, date_to, status, gateway)


@router.get("/export/csv")
def export_csv(
    kind: str = "transaction",
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    kind = _validate_kind(kind)
    rows = report_service.get_rows(db, kind, date_from, date_to, status, gateway)
    content = report_service.to_csv(rows)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="reconciliation_{kind}_report.csv"'},
    )


@router.get("/export/pdf")
def export_pdf(
    kind: str = "summary",
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    kind = _validate_kind(kind)
    summary = report_service.get_summary(db, date_from, date_to, status, gateway)
    rows = report_service.get_rows(db, kind, date_from, date_to, status, gateway)
    content = report_service.to_pdf(rows, kind, summary)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="reconciliation_{kind}_report.pdf"'},
    )
