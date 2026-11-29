"""Descriptive and diagnostic analytics built from persisted reconciliation facts.

All money is read as Decimal from Numeric(18, 2) columns. Only the final JSON
values are converted to floats for Recharts; percentages are rounded to two
decimal places with Decimal arithmetic before conversion.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from ..models import (
    DiscrepancyLog,
    MerchantOrder,
    PaymentTransaction,
    ReconciliationResult,
    ReconciliationRun,
    Refund,
)
from ..utils.money import ZERO, absolute, money

MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
NON_SETTLEMENT_STATUSES = {"PENDING", "DUPLICATE"}


def _number(value: object) -> Decimal:
    return money(value if value is not None else ZERO)


def _amount(value: object) -> float:
    return float(_number(value))


def _pct(numerator: object, denominator: object) -> float:
    num = Decimal(str(numerator or 0))
    den = Decimal(str(denominator or 0))
    if den == 0:
        return 0.0
    return float((num / den * Decimal("100")).quantize(Decimal("0.01")))


def _date_filter(query: Any, column: Any, date_from: datetime | None, date_to: datetime | None) -> Any:
    if date_from:
        query = query.filter(column >= date_from)
    if date_to:
        query = query.filter(column <= date_to)
    return query


def _period(value: datetime, granularity: str) -> tuple[str, str]:
    if granularity == "day":
        return value.strftime("%Y-%m-%d"), value.strftime("%d %b")
    if granularity == "week":
        iso = value.isocalendar()
        return f"{iso.year}-W{iso.week:02d}", f"W{iso.week:02d} {iso.year}"
    return f"{value.year}-{value.month:02d}", f"{MONTH_LABELS[value.month - 1]} {value.year}"


def _latest_run(db: Session) -> ReconciliationRun | None:
    return db.query(ReconciliationRun).order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc()).first()


def _resolve_run(db: Session, run_id: str | None) -> ReconciliationRun | None:
    if run_id and run_id.upper() != "LATEST":
        run = db.query(ReconciliationRun).filter(ReconciliationRun.run_id == run_id).first()
        if not run:
            raise HTTPException(status_code=404, detail=f"Reconciliation run {run_id} was not found.")
        return run
    return _latest_run(db)


def _gateway_expr(column: Any, gateway: str | None) -> Any:
    return func.lower(func.coalesce(column, "Unknown"))


def _gateway_filter(query: Any, column: Any, gateway: str | None) -> Any:
    if gateway:
        query = query.filter(_gateway_expr(column, gateway) == gateway.strip().lower())
    return query


def _payment_lookup(db: Session) -> tuple[dict[str, str], dict[str, PaymentTransaction]]:
    payments = db.query(PaymentTransaction).all()
    return (
        {payment.transaction_id: payment.gateway_name for payment in payments},
        {payment.transaction_id: payment for payment in payments},
    )


# ---------------------------------------------------------------------------
# A. Expected vs received settlement analysis
# ---------------------------------------------------------------------------


def settlement_analysis(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    granularity: str = "month",
    gateway: str | None = None,
    run_id: str | None = None,
) -> dict[str, Any]:
    run = _resolve_run(db, run_id)
    buckets: dict[str, dict[str, Any]] = {}
    if run:
        date_column = func.coalesce(ReconciliationResult.business_date, ReconciliationResult.created_at)
        query = db.query(ReconciliationResult).filter(ReconciliationResult.run_id == run.id)
        query = query.filter(ReconciliationResult.status.notin_(NON_SETTLEMENT_STATUSES))
        query = _date_filter(query, date_column, date_from, date_to)
        query = _gateway_filter(query, ReconciliationResult.gateway_name, gateway)

        for result in query.all():
            when = result.business_date or result.created_at
            key, label = _period(when, granularity)
            bucket = buckets.setdefault(
                key,
                {
                    "label": label,
                    "expected": ZERO,
                    "received": ZERO,
                    "transactions": 0,
                },
            )
            bucket["expected"] += _number(result.expected_amount)
            bucket["received"] += _number(result.received_amount)
            bucket["transactions"] += 1

    points = []
    for key in sorted(buckets):
        bucket = buckets[key]
        difference = bucket["expected"] - bucket["received"]
        points.append(
            {
                "period": key,
                "label": bucket["label"],
                "expected": _amount(bucket["expected"]),
                "received": _amount(bucket["received"]),
                "difference": _amount(difference),
                "shortfall_pct": _pct(difference, bucket["expected"]),
                "transactions": bucket["transactions"],
            }
        )

    total_expected = sum((_number(point["expected"]) for point in points), ZERO)
    total_received = sum((_number(point["received"]) for point in points), ZERO)
    return {
        "granularity": granularity,
        "gateway": gateway,
        "run_id": run.run_id if run else None,
        "total_expected": _amount(total_expected),
        "total_received": _amount(total_received),
        "total_difference": _amount(total_expected - total_received),
        "shortfall_pct": _pct(total_expected - total_received, total_expected),
        "points": points,
    }


# ---------------------------------------------------------------------------
# B. Payment gateway performance
# ---------------------------------------------------------------------------


def gateway_performance(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
) -> dict[str, Any]:
    txn_gateway, payment_map = _payment_lookup(db)
    payments = _date_filter(
        db.query(PaymentTransaction),
        PaymentTransaction.transaction_date,
        date_from,
        date_to,
    )
    payments = _gateway_filter(payments, PaymentTransaction.gateway_name, gateway)
    payments = payments.all()

    stats: dict[str, dict[str, Any]] = {}

    def bucket(name: str) -> dict[str, Any]:
        return stats.setdefault(
            name,
            {
                "transactions": 0,
                "successful": 0,
                "failed": 0,
                "pending": 0,
                "volume": ZERO,
                "refund_amount": ZERO,
                "matched": 0,
                "eligible": 0,
                "discrepancy_count": 0,
            },
        )

    for payment in payments:
        name = payment.gateway_name or "Unknown"
        row = bucket(name)
        row["transactions"] += 1
        status = payment.status.upper()
        if status == "SUCCESS":
            row["successful"] += 1
            row["volume"] += _number(payment.amount)
        elif status == "FAILED":
            row["failed"] += 1
        elif status == "PENDING":
            row["pending"] += 1

    completed_refunds = _date_filter(
        db.query(Refund).filter(func.upper(Refund.status) == "COMPLETED"),
        Refund.refund_date,
        date_from,
        date_to,
    ).all()
    for refund in completed_refunds:
        name = txn_gateway.get(refund.original_transaction_id, "Unknown")
        if gateway and name.lower() != gateway.strip().lower():
            continue
        bucket(name)["refund_amount"] += _number(refund.amount)

    run = _latest_run(db)
    if run:
        results = db.query(ReconciliationResult).filter(
            ReconciliationResult.run_id == run.id,
            ReconciliationResult.status.notin_(NON_SETTLEMENT_STATUSES),
        )
        results = _date_filter(
            results,
            func.coalesce(ReconciliationResult.business_date, ReconciliationResult.created_at),
            date_from,
            date_to,
        )
        for result in results.all():
            name = result.gateway_name or txn_gateway.get(result.transaction_id, "Unknown")
            if gateway and name.lower() != gateway.strip().lower():
                continue
            row = bucket(name)
            row["eligible"] += 1
            if result.status == "MATCHED":
                row["matched"] += 1

    logs = _date_filter(
        db.query(DiscrepancyLog),
        func.coalesce(DiscrepancyLog.business_date, DiscrepancyLog.detected_at),
        date_from,
        date_to,
    ).all()
    for log in logs:
        name = log.gateway_name or txn_gateway.get(log.transaction_reference, "Unknown")
        if gateway and name.lower() != gateway.strip().lower():
            continue
        bucket(name)["discrepancy_count"] += 1

    rows = []
    for name, row in stats.items():
        rows.append(
            {
                "gateway": name,
                "transactions": row["transactions"],
                "successful": row["successful"],
                "failed": row["failed"],
                "pending": row["pending"],
                "volume": _amount(row["volume"]),
                "refund_amount": _amount(row["refund_amount"]),
                "reconciliation_rate": _pct(row["matched"], row["eligible"]),
                "discrepancy_count": row["discrepancy_count"],
            }
        )
    rows.sort(key=lambda item: (-item["volume"], item["gateway"]))
    return {"gateways": rows}


# ---------------------------------------------------------------------------
# C. Discrepancy category analysis
# ---------------------------------------------------------------------------


def discrepancy_analysis(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
) -> dict[str, Any]:
    query = _date_filter(
        db.query(DiscrepancyLog),
        func.coalesce(DiscrepancyLog.business_date, DiscrepancyLog.detected_at),
        date_from,
        date_to,
    )
    query = _gateway_filter(query, DiscrepancyLog.gateway_name, gateway)
    if status and status.upper() != "ALL":
        query = query.filter(func.upper(DiscrepancyLog.investigation_status) == status.upper())

    rows: dict[str, dict[str, Any]] = {}
    for log in query.all():
        row = rows.setdefault(
            log.discrepancy_type,
            {
                "count": 0,
                "unique": set(),
                "exposure": ZERO,
                "open": 0,
                "resolved": 0,
            },
        )
        row["count"] += 1
        row["unique"].add(log.transaction_reference)
        row["exposure"] += absolute(log.difference)
        if log.investigation_status.upper() == "OPEN":
            row["open"] += 1
        if log.investigation_status.upper() in {"RESOLVED", "IGNORED"}:
            row["resolved"] += 1

    categories = []
    for category, row in rows.items():
        categories.append(
            {
                "category": category,
                "count": row["count"],
                "unique_transactions": len(row["unique"]),
                "exposure": _amount(row["exposure"]),
                "open_count": row["open"],
                "resolved_count": row["resolved"],
            }
        )
    categories.sort(key=lambda item: (-item["exposure"], -item["count"], item["category"]))
    return {
        "total_records": sum(item["count"] for item in categories),
        "total_exposure": _amount(sum((_number(item["exposure"]) for item in categories), ZERO)),
        "categories": categories,
    }


# ---------------------------------------------------------------------------
# D. Reconciliation performance trend
# ---------------------------------------------------------------------------


def reconciliation_trend(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    granularity: str = "day",
    run_id: str | None = None,
    gateway: str | None = None,
) -> dict[str, Any]:
    run = _resolve_run(db, run_id)
    buckets: dict[str, dict[str, Any]] = {}
    if run:
        date_column = func.coalesce(ReconciliationResult.business_date, ReconciliationResult.created_at)
        query = db.query(ReconciliationResult).filter(ReconciliationResult.run_id == run.id)
        query = _date_filter(query, date_column, date_from, date_to)
        query = _gateway_filter(query, ReconciliationResult.gateway_name, gateway)
        for result in query.all():
            when = result.business_date or result.created_at
            key, label = _period(when, granularity)
            row = buckets.setdefault(key, {"label": label, "processed": 0, "matched": 0, "partial": 0, "unmatched": 0})
            row["processed"] += 1
            if result.status == "MATCHED":
                row["matched"] += 1
            elif result.status == "PARTIALLY_MATCHED":
                row["partial"] += 1
            elif result.status in {"UNMATCHED", "MISSING_SETTLEMENT"}:
                row["unmatched"] += 1

    points = []
    for key in sorted(buckets):
        row = buckets[key]
        points.append(
            {
                "period": key,
                "label": row["label"],
                "processed": row["processed"],
                "matched": row["matched"],
                "partially_matched": row["partial"],
                "unmatched": row["unmatched"],
                "reconciliation_rate": _pct(row["matched"], row["processed"]),
            }
        )

    runs = []
    for item in db.query(ReconciliationRun).order_by(ReconciliationRun.started_at.desc()).limit(12).all():
        runs.append(
            {
                "run_id": item.run_id,
                "started_at": item.started_at,
                "processed": item.records_processed,
                "matched": item.matched_count,
                "reconciliation_rate": _pct(item.matched_count, item.records_processed),
                "expected": _amount(item.expected_total),
                "received": _amount(item.received_total),
                "discrepancy": _amount(item.discrepancy_total),
            }
        )
    return {
        "granularity": granularity,
        "run_id": run.run_id if run else None,
        "points": points,
        "runs": runs,
    }


# ---------------------------------------------------------------------------
# E. Refund analytics
# ---------------------------------------------------------------------------


def refund_analytics(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
) -> dict[str, Any]:
    txn_gateway, _ = _payment_lookup(db)
    refunds = _date_filter(db.query(Refund), Refund.refund_date, date_from, date_to).all()
    if gateway:
        refunds = [refund for refund in refunds if txn_gateway.get(refund.original_transaction_id, "Unknown").lower() == gateway.strip().lower()]

    buckets: dict[str, dict[str, Any]] = {}
    totals = {"count": 0, "amount": ZERO, "completed": 0, "pending": 0, "failed": 0}
    for refund in refunds:
        status = refund.status.upper()
        key, label = _period(refund.refund_date, "month")
        row = buckets.setdefault(key, {"label": label, "count": 0, "amount": ZERO, "completed": 0, "pending": 0, "failed": 0})
        row["count"] += 1
        totals["count"] += 1
        if status == "COMPLETED":
            amount = _number(refund.amount)
            row["amount"] += amount
            row["completed"] += 1
            totals["amount"] += amount
            totals["completed"] += 1
        elif status == "PENDING":
            row["pending"] += 1
            totals["pending"] += 1
        elif status == "FAILED":
            row["failed"] += 1
            totals["failed"] += 1

    captured = _date_filter(
        db.query(PaymentTransaction).filter(func.upper(PaymentTransaction.status) == "SUCCESS"),
        PaymentTransaction.transaction_date,
        date_from,
        date_to,
    )
    captured = _gateway_filter(captured, PaymentTransaction.gateway_name, gateway)
    captured_total = money(captured.with_entities(func.coalesce(func.sum(PaymentTransaction.amount), 0)).scalar())

    points = [
        {
            "period": key,
            "label": buckets[key]["label"],
            "count": buckets[key]["count"],
            "amount": _amount(buckets[key]["amount"]),
            "completed": buckets[key]["completed"],
            "pending": buckets[key]["pending"],
            "failed": buckets[key]["failed"],
        }
        for key in sorted(buckets)
    ]
    return {
        "total_refunds": totals["count"],
        "refund_amount": _amount(totals["amount"]),
        "completed": totals["completed"],
        "pending": totals["pending"],
        "failed": totals["failed"],
        "refund_rate": _pct(totals["amount"], captured_total),
        "points": points,
    }


# ---------------------------------------------------------------------------
# Data model catalogue for the analytical layer
# ---------------------------------------------------------------------------


def data_model(db: Session) -> dict[str, Any]:
    facts = [
        "fact_orders",
        "fact_payments",
        "fact_refunds",
        "fact_settlements",
        "fact_reconciliation",
    ]
    dimensions = ["dim_gateway", "dim_status", "dim_discrepancy"]
    source_tables = [
        "merchant_orders",
        "payment_transactions",
        "refunds",
        "settlements",
        "reconciliation_runs",
        "reconciliation_results",
        "discrepancy_logs",
    ]
    counts: dict[str, int] = {}
    for view in facts + dimensions:
        try:
            counts[view] = int(db.execute(text(f"SELECT COUNT(*) FROM {view}")).scalar() or 0)
        except Exception:
            counts[view] = 0
    return {
        "facts": facts,
        "dimensions": dimensions,
        "row_counts": counts,
        "source_tables": source_tables,
    }
