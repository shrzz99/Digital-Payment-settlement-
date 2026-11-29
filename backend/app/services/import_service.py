"""CSV import with column validation, type checks and duplicate protection."""

from __future__ import annotations

import io
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from decimal import InvalidOperation

import pandas as pd
from fastapi import UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import MerchantOrder, PaymentTransaction, Refund, Settlement
from ..schemas import ImportErrorItem, ImportSummary
from ..utils.money import ZERO, money

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@dataclass(frozen=True)
class DatasetSpec:
    label: str
    model: type
    required_columns: tuple[str, ...]
    unique_fields: tuple[str, ...]
    builder: Callable[[dict[str, str], dict[str, set[str]]], dict[str, object]]


def _text(row: dict[str, str], key: str) -> str:
    return str(row.get(key, "") or "").strip()


def _decimal(row: dict[str, str], key: str, *, required: bool = True, allow_zero: bool = False) -> object:
    value = _text(row, key)
    if not value:
        if required:
            raise ValueError(f"{key} is required")
        return ZERO
    try:
        parsed = money(value)
    except (InvalidOperation, ValueError):
        raise ValueError(f"{key} must be a valid decimal amount") from None
    if parsed < ZERO or (parsed == ZERO and not allow_zero):
        raise ValueError(f"{key} must be {'non-negative' if allow_zero else 'greater than zero'}")
    return parsed


def _date(row: dict[str, str], key: str) -> datetime:
    value = _text(row, key)
    if not value:
        raise ValueError(f"{key} is required")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=None)
    except ValueError:
        pass
    try:
        parsed = pd.to_datetime(value, errors="raise", dayfirst=False)
        return parsed.to_pydatetime().replace(tzinfo=None)
    except (ValueError, TypeError, AttributeError):
        raise ValueError(f"{key} must be a valid date (YYYY-MM-DD recommended)") from None


def _integer(row: dict[str, str], key: str, default: int = 1) -> int:
    value = _text(row, key)
    if not value:
        return default
    try:
        parsed = int(float(value))
    except ValueError:
        raise ValueError(f"{key} must be a whole number") from None
    if parsed < 1:
        raise ValueError(f"{key} must be at least 1")
    return parsed


def _status(row: dict[str, str], key: str, default: str) -> str:
    return (_text(row, key) or default).upper()


def _build_order(row: dict[str, str], _ctx: dict[str, set[str]]) -> dict[str, object]:
    return {
        "order_id": _text(row, "order_id"),
        "customer_id": _text(row, "customer_id"),
        "order_date": _date(row, "order_date"),
        "order_amount": _decimal(row, "order_amount"),
        "payment_status": _status(row, "payment_status", "PENDING"),
        "payment_method": _text(row, "payment_method") or "UPI",
        "transaction_reference": _text(row, "transaction_reference") or None,
    }


def _build_payment(row: dict[str, str], ctx: dict[str, set[str]]) -> dict[str, object]:
    order_id = _text(row, "order_id")
    if order_id not in ctx["orders"]:
        raise ValueError(f"order_id '{order_id}' does not exist; import orders first")
    return {
        "transaction_id": _text(row, "transaction_id"),
        "order_id": order_id,
        "gateway_reference_id": _text(row, "gateway_reference_id"),
        "amount": _decimal(row, "transaction_amount"),
        "transaction_date": _date(row, "transaction_date"),
        "status": _status(row, "status", "SUCCESS"),
        "attempt_number": _integer(row, "attempt_number"),
        "gateway_name": _text(row, "gateway_name") or "RazorPay",
    }


def _build_refund(row: dict[str, str], ctx: dict[str, set[str]]) -> dict[str, object]:
    order_id = _text(row, "order_id")
    if order_id not in ctx["orders"]:
        raise ValueError(f"order_id '{order_id}' does not exist; import orders first")
    return {
        "refund_id": _text(row, "refund_id"),
        "original_transaction_id": _text(row, "original_transaction_id"),
        "order_id": order_id,
        "amount": _decimal(row, "refund_amount"),
        "refund_date": _date(row, "refund_date"),
        "status": _status(row, "status", "COMPLETED"),
        "refund_reference": _text(row, "refund_reference"),
    }


def _build_settlement(row: dict[str, str], _ctx: dict[str, set[str]]) -> dict[str, object]:
    return {
        "settlement_id": _text(row, "settlement_id"),
        "gateway_reference_id": _text(row, "gateway_reference_id"),
        "bank_reference_id": _text(row, "bank_reference_id"),
        "settlement_date": _date(row, "settlement_date"),
        "gross_amount": _decimal(row, "gross_amount"),
        "processing_fee": _decimal(row, "processing_fee", allow_zero=True),
        "tax_on_processing_fee": _decimal(row, "tax_on_processing_fee", allow_zero=True),
        "net_amount": _decimal(row, "net_amount", allow_zero=True),
        "status": _status(row, "status", "SETTLED"),
    }


SPECS: dict[str, DatasetSpec] = {
    "orders": DatasetSpec(
        label="Merchant orders",
        model=MerchantOrder,
        required_columns=(
            "order_id",
            "customer_id",
            "order_date",
            "order_amount",
            "payment_status",
            "payment_method",
            "transaction_reference",
        ),
        unique_fields=("order_id",),
        builder=_build_order,
    ),
    "payments": DatasetSpec(
        label="Payment transactions",
        model=PaymentTransaction,
        required_columns=(
            "transaction_id",
            "order_id",
            "gateway_reference_id",
            "transaction_amount",
            "transaction_date",
            "status",
        ),
        unique_fields=("transaction_id", "gateway_reference_id"),
        builder=_build_payment,
    ),
    "refunds": DatasetSpec(
        label="Refunds",
        model=Refund,
        required_columns=(
            "refund_id",
            "original_transaction_id",
            "order_id",
            "refund_amount",
            "refund_date",
            "status",
            "refund_reference",
        ),
        unique_fields=("refund_id", "refund_reference"),
        builder=_build_refund,
    ),
    "settlements": DatasetSpec(
        label="Bank settlements",
        model=Settlement,
        required_columns=(
            "settlement_id",
            "gateway_reference_id",
            "bank_reference_id",
            "settlement_date",
            "gross_amount",
            "processing_fee",
            "tax_on_processing_fee",
            "net_amount",
            "status",
        ),
        unique_fields=("settlement_id", "bank_reference_id"),
        builder=_build_settlement,
    ),
}


def validate_upload(file: UploadFile) -> str | None:
    """Return an error message when an uploaded file is unsafe or unsupported."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        return "Only .csv files are accepted."
    return None


async def import_csv(db: Session, dataset: str, file: UploadFile) -> ImportSummary:
    spec = SPECS.get(dataset)
    if spec is None:
        raise ValueError(f"Unknown dataset '{dataset}'")

    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        return ImportSummary(
            dataset=spec.label,
            total_rows=0,
            imported_rows=0,
            rejected_rows=0,
            duplicate_rows=0,
            errors=[ImportErrorItem(row=0, reason="File exceeds the 5 MB upload limit.")],
            message="Upload rejected: file is too large.",
        )

    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return ImportSummary(
            dataset=spec.label,
            total_rows=0,
            imported_rows=0,
            rejected_rows=0,
            duplicate_rows=0,
            errors=[ImportErrorItem(row=0, reason="File must be UTF-8 encoded text.")],
            message="Upload rejected: invalid encoding.",
        )

    try:
        frame = pd.read_csv(io.StringIO(text), dtype=str, keep_default_na=False)
    except pd.errors.EmptyDataError:
        return ImportSummary(
            dataset=spec.label,
            total_rows=0,
            imported_rows=0,
            rejected_rows=0,
            duplicate_rows=0,
            errors=[ImportErrorItem(row=0, reason="CSV file is empty.")],
            message="Upload rejected: CSV file is empty.",
        )
    except Exception as exc:  # pandas raises several parser-specific exception types
        return ImportSummary(
            dataset=spec.label,
            total_rows=0,
            imported_rows=0,
            rejected_rows=0,
            duplicate_rows=0,
            errors=[ImportErrorItem(row=0, reason=f"CSV could not be parsed: {exc}")],
            message="Upload rejected: malformed CSV.",
        )

    frame.columns = [str(column).strip() for column in frame.columns]
    rows = frame.to_dict("records")
    missing = [column for column in spec.required_columns if column not in frame.columns]
    if missing:
        return ImportSummary(
            dataset=spec.label,
            total_rows=len(rows),
            imported_rows=0,
            rejected_rows=len(rows),
            duplicate_rows=0,
            errors=[
                ImportErrorItem(
                    row=1,
                    reason=f"Missing required column(s): {', '.join(missing)}",
                    raw={"missing_columns": ", ".join(missing)},
                )
            ],
            message="Upload rejected: required columns are missing.",
        )

    context = {
        "orders": {order.order_id for order in db.query(MerchantOrder).all()},
    }
    existing_keys = {
        tuple(str(getattr(record, field)) for field in spec.unique_fields)
        for record in db.query(spec.model).all()
    }
    seen_keys = set(existing_keys)
    errors: list[ImportErrorItem] = []
    records: list[object] = []
    duplicates = 0

    for index, row in enumerate(rows, start=2):
        normalised = {key: "" if value is None else str(value) for key, value in row.items()}
        identifier = next(
            (_text(normalised, field) for field in spec.unique_fields if _text(normalised, field)),
            f"row {index}",
        )
        try:
            values = spec.builder(normalised, context)
            key = tuple(str(values[field]) for field in spec.unique_fields)
            if key in seen_keys:
                duplicates += 1
                errors.append(
                    ImportErrorItem(
                        row=index,
                        identifier=identifier,
                        reason="Duplicate record (already present in file or database).",
                        raw=normalised,
                    )
                )
                continue
            seen_keys.add(key)
            records.append(spec.model(**values))
        except ValueError as exc:
            errors.append(
                ImportErrorItem(row=index, identifier=identifier, reason=str(exc), raw=normalised)
            )

    try:
        if records:
            db.add_all(records)
            db.commit()
    except IntegrityError as exc:
        db.rollback()
        errors.append(
            ImportErrorItem(row=0, reason=f"Database constraint prevented import: {exc.orig}")
        )
        records = []

    imported = len(records)
    rejected = len(errors)
    return ImportSummary(
        dataset=spec.label,
        total_rows=len(rows),
        imported_rows=imported,
        rejected_rows=rejected,
        duplicate_rows=duplicates,
        errors=errors,
        message=(
            f"{imported} row(s) imported, {rejected} row(s) rejected, "
            f"{duplicates} duplicate(s) skipped."
        ),
    )
