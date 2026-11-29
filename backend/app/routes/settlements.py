"""Bank settlement endpoints."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Settlement, User
from ..schemas import ImportSummary, Page, SettlementCreate, SettlementOut
from ..services.import_service import import_csv, validate_upload
from ..utils.csv_export import csv_response
from ..utils.money import ZERO, money, subtract
from ..utils.pagination import paginate, pagination_params

router = APIRouter(prefix="/api/settlements", tags=["Settlements"])

SORTABLE = {
    "settlement_id": Settlement.settlement_id,
    "gateway_reference_id": Settlement.gateway_reference_id,
    "settlement_date": Settlement.settlement_date,
    "gross_amount": Settlement.gross_amount,
    "net_amount": Settlement.net_amount,
    "status": Settlement.status,
    "created_at": Settlement.created_at,
}


def _filtered(
    db: Session,
    search: str | None,
    settlement_status: str | None,
    date_from: datetime | None,
    date_to: datetime | None,
):
    query = db.query(Settlement)
    if search:
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(Settlement.settlement_id).like(term),
                func.lower(Settlement.gateway_reference_id).like(term),
                func.lower(Settlement.bank_reference_id).like(term),
            )
        )
    if settlement_status and settlement_status.upper() != "ALL":
        query = query.filter(func.upper(Settlement.status) == settlement_status.upper())
    if date_from:
        query = query.filter(Settlement.settlement_date >= date_from)
    if date_to:
        query = query.filter(Settlement.settlement_date <= date_to)
    return query


@router.get("", response_model=Page[SettlementOut])
def list_settlements(
    search: str | None = None,
    settlement_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    sort_by: str = "settlement_date",
    sort_dir: str = "desc",
    pagination: tuple[int, int] = Depends(pagination_params),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Page[SettlementOut]:
    page, page_size = pagination
    column = SORTABLE.get(sort_by, Settlement.settlement_date)
    ordered = _filtered(db, search, settlement_status, date_from, date_to).order_by(
        column.desc() if sort_dir.lower() == "desc" else column.asc()
    )
    items, total, safe_page = paginate(ordered, page, page_size)
    return Page(
        items=[SettlementOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        pages=max(1, (total + page_size - 1) // page_size),
    )


@router.post("/import", response_model=ImportSummary)
async def import_settlements(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportSummary:
    error = validate_upload(file)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return await import_csv(db, "settlements", file)


@router.get("/export")
def export_settlements(
    search: str | None = None,
    settlement_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    records = _filtered(db, search, settlement_status, date_from, date_to).order_by(
        Settlement.settlement_date.desc()
    ).all()
    rows = [
        {
            "settlement_id": record.settlement_id,
            "gateway_reference_id": record.gateway_reference_id,
            "bank_reference_id": record.bank_reference_id,
            "settlement_date": record.settlement_date.isoformat(),
            "gross_amount": str(money(record.gross_amount)),
            "processing_fee": str(money(record.processing_fee)),
            "tax_on_processing_fee": str(money(record.tax_on_processing_fee)),
            "net_amount": str(money(record.net_amount)),
            "status": record.status,
        }
        for record in records
    ]
    return csv_response(rows, "bank_settlements_export.csv")


@router.post("", response_model=SettlementOut, status_code=status.HTTP_201_CREATED)
def create_settlement(
    payload: SettlementCreate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementOut:
    settlement = Settlement(**payload.model_dump())
    db.add(settlement)
    try:
        db.commit()
        db.refresh(settlement)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Settlement conflicts with an existing record: {exc.orig}") from None
    return SettlementOut.model_validate(settlement)


@router.get("/{settlement_pk}", response_model=SettlementOut)
def get_settlement(
    settlement_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementOut:
    settlement = db.query(Settlement).filter(Settlement.id == settlement_pk).first()
    if not settlement:
        raise HTTPException(status_code=404, detail="Settlement not found.")
    return SettlementOut.model_validate(settlement)


@router.get("/{settlement_pk}/group", response_model=dict)
def settlement_group(
    settlement_pk: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    settlement = db.query(Settlement).filter(Settlement.id == settlement_pk).first()
    if not settlement:
        raise HTTPException(status_code=404, detail="Settlement not found.")
    group = (
        db.query(Settlement)
        .filter(Settlement.gateway_reference_id == settlement.gateway_reference_id)
        .order_by(Settlement.settlement_date)
        .all()
    )
    total_gross = sum((money(item.gross_amount) for item in group), ZERO)
    total_fee = sum((money(item.processing_fee) for item in group), ZERO)
    total_tax = sum((money(item.tax_on_processing_fee) for item in group), ZERO)
    total_net = sum((money(item.net_amount) for item in group), ZERO)
    return {
        "gateway_reference_id": settlement.gateway_reference_id,
        "split_settlement": len(group) > 1,
        "leg_count": len(group),
        "settlements": [SettlementOut.model_validate(item).model_dump(mode="json") for item in group],
        "totals": {
            "gross_amount": str(total_gross),
            "processing_fee": str(total_fee),
            "tax": str(total_tax),
            "net_amount": str(total_net),
            "declared_net_check": str(subtract(total_gross, total_fee + total_tax)),
        },
    }
