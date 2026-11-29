"""Merchant order endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import MerchantOrder, User
from ..schemas import ImportSummary, MerchantOrderCreate, MerchantOrderOut, Page
from ..services.import_service import import_csv, validate_upload
from ..utils.csv_export import csv_response
from ..utils.money import money
from ..utils.pagination import paginate, pagination_params

router = APIRouter(prefix="/api/orders", tags=["Orders"])

SORTABLE = {
    "order_id": MerchantOrder.order_id,
    "customer_id": MerchantOrder.customer_id,
    "order_date": MerchantOrder.order_date,
    "order_amount": MerchantOrder.order_amount,
    "payment_status": MerchantOrder.payment_status,
    "created_at": MerchantOrder.created_at,
}


def _filtered(
    db: Session,
    search: str | None,
    payment_status: str | None,
    date_from: datetime | None,
    date_to: datetime | None,
):
    query = db.query(MerchantOrder)
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(MerchantOrder.order_id).like(term),
                func.lower(MerchantOrder.customer_id).like(term),
                func.lower(func.coalesce(MerchantOrder.transaction_reference, "")).like(term),
            )
        )
    if payment_status and payment_status.upper() != "ALL":
        query = query.filter(func.upper(MerchantOrder.payment_status) == payment_status.upper())
    if date_from:
        query = query.filter(MerchantOrder.order_date >= date_from)
    if date_to:
        query = query.filter(MerchantOrder.order_date <= date_to)
    return query


@router.get("", response_model=Page[MerchantOrderOut])
def list_orders(
    search: str | None = None,
    payment_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    sort_by: str = "order_date",
    sort_dir: str = "desc",
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[MerchantOrderOut]:
    page, page_size = pagination
    column = SORTABLE.get(sort_by, MerchantOrder.order_date)
    ordered = _filtered(db, search, payment_status, date_from, date_to).order_by(
        column.desc() if sort_dir.lower() == "desc" else column.asc()
    )
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[MerchantOrderOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.post("/import", response_model=ImportSummary)
async def import_orders(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportSummary:
    error = validate_upload(file)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return await import_csv(db, "orders", file)


@router.get("/export")
def export_orders(
    search: str | None = None,
    payment_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    records = _filtered(db, search, payment_status, date_from, date_to).order_by(MerchantOrder.order_date.desc()).all()
    rows = [
        {
            "order_id": record.order_id,
            "customer_id": record.customer_id,
            "order_date": record.order_date.isoformat(),
            "order_amount": str(money(record.order_amount)),
            "payment_status": record.payment_status,
            "payment_method": record.payment_method,
            "transaction_reference": record.transaction_reference or "",
        }
        for record in records
    ]
    return csv_response(rows, "merchant_orders_export.csv")


@router.post("", response_model=MerchantOrderOut, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: MerchantOrderCreate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MerchantOrderOut:
    order = MerchantOrder(**payload.model_dump())
    db.add(order)
    try:
        db.commit()
        db.refresh(order)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An order with this ID already exists.") from None
    return MerchantOrderOut.model_validate(order)


@router.get("/{order_pk}", response_model=MerchantOrderOut)
def get_order(
    order_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MerchantOrderOut:
    order = db.query(MerchantOrder).filter(MerchantOrder.id == order_pk).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return MerchantOrderOut.model_validate(order)


@router.get("/by-reference/{order_id}", response_model=MerchantOrderOut)
def get_order_by_reference(
    order_id: str,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MerchantOrderOut:
    order = db.query(MerchantOrder).filter(MerchantOrder.order_id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return MerchantOrderOut.model_validate(order)
