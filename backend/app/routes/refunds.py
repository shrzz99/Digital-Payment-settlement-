"""Refund management endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Refund, User
from ..schemas import ImportSummary, Page, RefundCreate, RefundOut
from ..services.import_service import import_csv, validate_upload
from ..utils.csv_export import csv_response
from ..utils.money import money
from ..utils.pagination import paginate, pagination_params

router = APIRouter(prefix="/api/refunds", tags=["Refunds"])

SORTABLE = {
    "refund_id": Refund.refund_id,
    "order_id": Refund.order_id,
    "amount": Refund.amount,
    "refund_date": Refund.refund_date,
    "status": Refund.status,
    "created_at": Refund.created_at,
}


def _filtered(
    db: Session,
    search: str | None,
    refund_status: str | None,
    date_from: datetime | None,
    date_to: datetime | None,
):
    query = db.query(Refund)
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(Refund.refund_id).like(term),
                func.lower(Refund.order_id).like(term),
                func.lower(Refund.original_transaction_id).like(term),
                func.lower(Refund.refund_reference).like(term),
            )
        )
    if refund_status and refund_status.upper() != "ALL":
        query = query.filter(func.upper(Refund.status) == refund_status.upper())
    if date_from:
        query = query.filter(Refund.refund_date >= date_from)
    if date_to:
        query = query.filter(Refund.refund_date <= date_to)
    return query


@router.get("", response_model=Page[RefundOut])
def list_refunds(
    search: str | None = None,
    refund_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    sort_by: str = "refund_date",
    sort_dir: str = "desc",
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[RefundOut]:
    page, page_size = pagination
    column = SORTABLE.get(sort_by, Refund.refund_date)
    ordered = _filtered(db, search, refund_status, date_from, date_to).order_by(
        column.desc() if sort_dir.lower() == "desc" else column.asc()
    )
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[RefundOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.post("/import", response_model=ImportSummary)
async def import_refunds(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportSummary:
    error = validate_upload(file)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return await import_csv(db, "refunds", file)


@router.get("/export")
def export_refunds(
    search: str | None = None,
    refund_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    records = _filtered(db, search, refund_status, date_from, date_to).order_by(Refund.refund_date.desc()).all()
    rows = [
        {
            "refund_id": record.refund_id,
            "original_transaction_id": record.original_transaction_id,
            "order_id": record.order_id,
            "refund_amount": str(money(record.amount)),
            "refund_date": record.refund_date.isoformat(),
            "status": record.status,
            "refund_reference": record.refund_reference,
        }
        for record in records
    ]
    return csv_response(rows, "refunds_export.csv")


@router.post("", response_model=RefundOut, status_code=status.HTTP_201_CREATED)
def create_refund(
    payload: RefundCreate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RefundOut:
    refund = Refund(**payload.model_dump())
    db.add(refund)
    try:
        db.commit()
        db.refresh(refund)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Refund conflicts with an existing record: {exc.orig}") from None
    return RefundOut.model_validate(refund)


@router.get("/{refund_pk}", response_model=RefundOut)
def get_refund(
    refund_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RefundOut:
    refund = db.query(Refund).filter(Refund.id == refund_pk).first()
    if not refund:
        raise HTTPException(status_code=404, detail="Refund not found.")
    return RefundOut.model_validate(refund)
