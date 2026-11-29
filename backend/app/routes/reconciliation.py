"""Reconciliation engine endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import DiscrepancyLog, ReconciliationResult, User
from ..reconciliation.engine import ReconciliationEngine
from ..schemas import (
    DiscrepancyOut,
    DiscrepancyUpdate,
    Page,
    ReconciliationResultOut,
    ReconciliationRunOut,
    ReconciliationSummary,
    RunResponse,
)
from ..services import reconciliation_service
from ..services.settings_service import get_fee_config
from ..utils.pagination import paginate, pagination_params

router = APIRouter(prefix="/api/reconciliation", tags=["Reconciliation"])


@router.post("/run", response_model=RunResponse)
def run_reconciliation(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RunResponse:
    config = get_fee_config(db)
    outcome = ReconciliationEngine(db, config.as_dict()).run()
    summary = ReconciliationSummary(**outcome.summary)
    return RunResponse(run=ReconciliationRunOut.model_validate(outcome.run), summary=summary)


@router.get("/summary", response_model=ReconciliationSummary)
def summary(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReconciliationSummary:
    return reconciliation_service.summary_for_run(db, reconciliation_service.latest_run(db))


@router.get("/runs", response_model=list[ReconciliationRunOut])
def runs(
    limit: int = Query(20, ge=1, le=100),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReconciliationRunOut]:
    return reconciliation_service.run_history(db, limit)


@router.get("/results", response_model=Page[ReconciliationResultOut])
def results(
    run_id: str | None = None,
    status: str | None = None,
    search: str | None = None,
    sort_by: str = "id",
    sort_dir: str = "desc",
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[ReconciliationResultOut]:
    page, page_size = pagination
    run = reconciliation_service.get_run(db, run_id)
    query = db.query(ReconciliationResult)
    if run:
        query = query.filter(ReconciliationResult.run_id == run.id)
    else:
        return Page(items=[], total=0, page=1, page_size=page_size, pages=1)
    if status and status.upper() != "ALL":
        query = query.filter(func.upper(ReconciliationResult.status) == status.upper())
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(ReconciliationResult.transaction_id).like(term),
                func.lower(func.coalesce(ReconciliationResult.order_id, "")).like(term),
                func.lower(func.coalesce(ReconciliationResult.gateway_reference_id, "")).like(term),
            )
        )
    sortable = {
        "id": ReconciliationResult.id,
        "expected_amount": ReconciliationResult.expected_amount,
        "received_amount": ReconciliationResult.received_amount,
        "difference": ReconciliationResult.difference,
        "status": ReconciliationResult.status,
        "created_at": ReconciliationResult.created_at,
        "transaction_id": ReconciliationResult.transaction_id,
    }
    column = sortable.get(sort_by, ReconciliationResult.id)
    ordered = query.order_by(column.desc() if sort_dir.lower() == "desc" else column.asc())
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[ReconciliationResultOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.get("/results/{result_pk}", response_model=dict)
def result_detail(
    result_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    result = db.query(ReconciliationResult).filter(ReconciliationResult.id == result_pk).first()
    if not result:
        raise HTTPException(status_code=404, detail="Reconciliation result not found.")
    return {
        "result": ReconciliationResultOut.model_validate(result).model_dump(mode="json"),
        "discrepancies": reconciliation_service.discrepancies_for_result(db, result.id),
        "run": ReconciliationRunOut.model_validate(result.run).model_dump(mode="json"),
    }


@router.get("/discrepancies", response_model=Page[DiscrepancyOut])
def discrepancies(
    status: str | None = None,
    discrepancy_type: str | None = None,
    search: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[DiscrepancyOut]:
    page, page_size = pagination
    query = db.query(DiscrepancyLog)
    if status and status.upper() != "ALL":
        query = query.filter(func.upper(DiscrepancyLog.investigation_status) == status.upper())
    if discrepancy_type and discrepancy_type.upper() != "ALL":
        query = query.filter(func.upper(DiscrepancyLog.discrepancy_type) == discrepancy_type.upper())
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(DiscrepancyLog.transaction_reference).like(term),
                func.lower(func.coalesce(DiscrepancyLog.order_id, "")).like(term),
                func.lower(DiscrepancyLog.discrepancy_id).like(term),
                func.lower(DiscrepancyLog.explanation).like(term),
            )
        )
    if date_from:
        query = query.filter(DiscrepancyLog.detected_at >= date_from)
    if date_to:
        query = query.filter(DiscrepancyLog.detected_at <= date_to)
    ordered = query.order_by(DiscrepancyLog.detected_at.desc(), DiscrepancyLog.id.desc())
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[DiscrepancyOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.patch("/discrepancies/{discrepancy_pk}", response_model=DiscrepancyOut)
def update_discrepancy(
    discrepancy_pk: int,
    payload: DiscrepancyUpdate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DiscrepancyOut:
    log = db.query(DiscrepancyLog).filter(DiscrepancyLog.id == discrepancy_pk).first()
    if not log:
        raise HTTPException(status_code=404, detail="Discrepancy not found.")
    log.investigation_status = payload.investigation_status
    log.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(log)
    return DiscrepancyOut.model_validate(log)
