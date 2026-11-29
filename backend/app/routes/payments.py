"""Payment gateway transaction endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import PaymentTransaction, ReconciliationResult, ReconciliationRun, User
from ..schemas import ImportSummary, Page, PaymentCreate, PaymentOut
from ..services.import_service import import_csv, validate_upload
from ..utils.csv_export import csv_response
from ..utils.money import money
from ..utils.pagination import paginate, pagination_params

router = APIRouter(prefix="/api/payments", tags=["Payments"])

SORTABLE = {
    "transaction_id": PaymentTransaction.transaction_id,
    "order_id": PaymentTransaction.order_id,
    "amount": PaymentTransaction.amount,
    "transaction_date": PaymentTransaction.transaction_date,
    "status": PaymentTransaction.status,
    "attempt_number": PaymentTransaction.attempt_number,
    "created_at": PaymentTransaction.created_at,
}


def _filtered(
    db: Session,
    search: str | None,
    payment_status: str | None,
    date_from: datetime | None,
    date_to: datetime | None,
    gateway_name: str | None = None,
):
    query = db.query(PaymentTransaction)
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(PaymentTransaction.transaction_id).like(term),
                func.lower(PaymentTransaction.order_id).like(term),
                func.lower(PaymentTransaction.gateway_reference_id).like(term),
            )
        )
    if payment_status and payment_status.upper() != "ALL":
        query = query.filter(func.upper(PaymentTransaction.status) == payment_status.upper())
    if gateway_name and gateway_name.upper() != "ALL":
        query = query.filter(func.lower(PaymentTransaction.gateway_name) == gateway_name.lower())
    if date_from:
        query = query.filter(PaymentTransaction.transaction_date >= date_from)
    if date_to:
        query = query.filter(PaymentTransaction.transaction_date <= date_to)
    return query


@router.get("", response_model=Page[PaymentOut])
def list_payments(
    search: str | None = None,
    payment_status: str | None = None,
    gateway_name: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    sort_by: str = "transaction_date",
    sort_dir: str = "desc",
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[PaymentOut]:
    page, page_size = pagination
    column = SORTABLE.get(sort_by, PaymentTransaction.transaction_date)
    ordered = _filtered(db, search, payment_status, date_from, date_to, gateway_name).order_by(
        column.desc() if sort_dir.lower() == "desc" else column.asc()
    )
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[PaymentOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.post("/import", response_model=ImportSummary)
async def import_payments(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportSummary:
    error = validate_upload(file)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return await import_csv(db, "payments", file)


@router.get("/export")
def export_payments(
    search: str | None = None,
    payment_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    records = _filtered(db, search, payment_status, date_from, date_to).order_by(
        PaymentTransaction.transaction_date.desc()
    ).all()
    rows = [
        {
            "transaction_id": record.transaction_id,
            "order_id": record.order_id,
            "gateway_reference_id": record.gateway_reference_id,
            "transaction_amount": str(money(record.amount)),
            "transaction_date": record.transaction_date.isoformat(),
            "status": record.status,
            "attempt_number": record.attempt_number,
            "gateway_name": record.gateway_name,
        }
        for record in records
    ]
    return csv_response(rows, "payment_transactions_export.csv")


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def create_payment(
    payload: PaymentCreate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOut:
    payment = PaymentTransaction(**payload.model_dump())
    db.add(payment)
    try:
        db.commit()
        db.refresh(payment)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Payment record conflicts with an existing record: {exc.orig}") from None
    return PaymentOut.model_validate(payment)


@router.get("/{payment_pk}", response_model=PaymentOut)
def get_payment(
    payment_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOut:
    payment = db.query(PaymentTransaction).filter(PaymentTransaction.id == payment_pk).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment transaction not found.")
    return PaymentOut.model_validate(payment)


@router.get("/{payment_pk}/reconciliation", response_model=dict)
def payment_reconciliation(
    payment_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    payment = db.query(PaymentTransaction).filter(PaymentTransaction.id == payment_pk).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment transaction not found.")
    run = (
        db.query(ReconciliationRun)
        .order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc())
        .first()
    )
    if not run:
        return {"payment": PaymentOut.model_validate(payment).model_dump(mode="json"), "result": None, "discrepancies": []}
    result = (
        db.query(ReconciliationResult)
        .filter(
            ReconciliationResult.run_id == run.id,
            ReconciliationResult.transaction_id == payment.transaction_id,
        )
        .first()
    )
    if not result:
        return {"payment": PaymentOut.model_validate(payment).model_dump(mode="json"), "result": None, "discrepancies": []}
    from ..schemas import ReconciliationResultOut
    from ..services.reconciliation_service import discrepancies_for_result

    return {
        "payment": PaymentOut.model_validate(payment).model_dump(mode="json"),
        "result": ReconciliationResultOut.model_validate(result).model_dump(mode="json"),
        "discrepancies": discrepancies_for_result(db, result.id),
    }
