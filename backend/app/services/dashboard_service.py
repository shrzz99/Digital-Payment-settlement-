"""Dashboard statistics derived exclusively from persisted database records."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import (
    DiscrepancyLog,
    MerchantOrder,
    PaymentTransaction,
    ReconciliationResult,
    ReconciliationRun,
    Refund,
    Settlement,
)
from ..schemas import (
    DashboardActivity,
    DashboardCharts,
    DashboardSummary,
    RecentActivityItem,
    RecentDiscrepancyItem,
)
from ..utils.money import ZERO, money

MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _latest_run(db: Session) -> ReconciliationRun | None:
    return db.query(ReconciliationRun).order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc()).first()


def _sum_column(query_value: object) -> Decimal:
    return money(query_value if query_value is not None else ZERO)


def _with_dates(query: Any, column: Any, date_from: datetime | None, date_to: datetime | None) -> Any:
    if date_from:
        query = query.filter(column >= date_from)
    if date_to:
        query = query.filter(column <= date_to)
    return query


def get_summary(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> DashboardSummary:
    payment_query = _with_dates(
        db.query(PaymentTransaction), PaymentTransaction.transaction_date, date_from, date_to
    )
    total_transactions = int(payment_query.count())
    volume = _sum_column(
        payment_query.filter(func.upper(PaymentTransaction.status) == "SUCCESS")
        .with_entities(func.coalesce(func.sum(PaymentTransaction.amount), 0))
        .scalar()
    )
    order_query = _with_dates(db.query(MerchantOrder), MerchantOrder.order_date, date_from, date_to)
    total_orders = int(order_query.count())
    refund_query = _with_dates(db.query(Refund), Refund.refund_date, date_from, date_to)
    total_refunds = _sum_column(
        refund_query.filter(func.upper(Refund.status) == "COMPLETED")
        .with_entities(func.coalesce(func.sum(Refund.amount), 0))
        .scalar()
    )
    settlement_query = _with_dates(db.query(Settlement), Settlement.settlement_date, date_from, date_to)
    pending_settlements = int(
        settlement_query.filter(func.upper(Settlement.status) == "PENDING").count()
    )

    run = _latest_run(db)
    matched = run.matched_count if run else 0
    unmatched = run.unmatched_count if run else 0
    discrepancy_total = money(run.discrepancy_total) if run else ZERO
    rate = ZERO
    if run and run.records_processed:
        rate = (Decimal(matched) / Decimal(run.records_processed) * Decimal("100")).quantize(Decimal("0.01"))

    return DashboardSummary(
        total_transactions=total_transactions,
        total_transaction_volume=volume,
        successfully_reconciled=matched,
        unmatched_transactions=unmatched,
        total_discrepancy_amount=discrepancy_total,
        pending_settlements=pending_settlements,
        total_orders=total_orders,
        total_refunds=total_refunds,
        reconciliation_rate=rate,
        latest_run_id=run.run_id if run else None,
    )


def _month_buckets(months: int = 6) -> list[tuple[int, int, str]]:
    now = datetime.utcnow()
    buckets: list[tuple[int, int, str]] = []
    for offset in range(months - 1, -1, -1):
        month_index = now.month - offset
        year = now.year
        while month_index <= 0:
            month_index += 12
            year -= 1
        while month_index > 12:
            month_index -= 12
            year += 1
        buckets.append((year, month_index, MONTH_LABELS[month_index - 1]))
    return buckets


def _apply_gateway(query: Any, column: Any, gateway: str | None) -> Any:
    if gateway:
        query = query.filter(func.lower(func.coalesce(column, "Unknown")) == gateway.strip().lower())
    return query


def get_charts(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    gateway: str | None = None,
) -> DashboardCharts:
    buckets = _month_buckets(6)
    payment_totals: dict[tuple[int, int], Decimal] = defaultdict(lambda: ZERO)
    settlement_totals: dict[tuple[int, int], Decimal] = defaultdict(lambda: ZERO)

    payment_query = _apply_gateway(
        _with_dates(
            db.query(PaymentTransaction).filter(func.upper(PaymentTransaction.status) == "SUCCESS"),
            PaymentTransaction.transaction_date,
            date_from,
            date_to,
        ),
        PaymentTransaction.gateway_name,
        gateway,
    )
    for payment in payment_query.all():
        key = (payment.transaction_date.year, payment.transaction_date.month)
        payment_totals[key] += money(payment.amount)

    settlement_query = _apply_gateway(
        _with_dates(
            db.query(Settlement)
            .join(PaymentTransaction, PaymentTransaction.gateway_reference_id == Settlement.gateway_reference_id)
            .filter(func.upper(Settlement.status) == "SETTLED"),
            Settlement.settlement_date,
            date_from,
            date_to,
        ),
        PaymentTransaction.gateway_name,
        gateway,
    )
    for settlement in settlement_query.all():
        key = (settlement.settlement_date.year, settlement.settlement_date.month)
        settlement_totals[key] += money(settlement.net_amount)

    payment_volume = [
        {
            "month": label,
            "volume": float(payment_totals[(year, month)]),
            "fullMonth": f"{year}-{month:02d}",
        }
        for year, month, label in buckets
    ]
    settlement_trends = [
        {
            "month": label,
            "net": float(settlement_totals[(year, month)]),
            "fullMonth": f"{year}-{month:02d}",
        }
        for year, month, label in buckets
    ]

    # Rebuild the distribution from persisted results of the latest run.
    run = _latest_run(db)
    recon_statuses: Counter[str] = Counter()
    if run:
        for row in (
            _apply_gateway(
                _with_dates(
                    db.query(ReconciliationResult.status, func.count(ReconciliationResult.id)).filter(
                        ReconciliationResult.run_id == run.id
                    ),
                    func.coalesce(ReconciliationResult.business_date, ReconciliationResult.created_at),
                    date_from,
                    date_to,
                ),
                ReconciliationResult.gateway_name,
                gateway,
            )
            .group_by(ReconciliationResult.status)
            .all()
        ):
            recon_statuses[row[0]] = int(row[1])
    reconciliation_status = [
        {"name": status.replace("_", " ").title(), "value": count}
        for status, count in sorted(recon_statuses.items())
    ]
    payment_distribution = Counter(
        row[0]
        for row in _apply_gateway(
            _with_dates(
                db.query(PaymentTransaction.status),
                PaymentTransaction.transaction_date,
                date_from,
                date_to,
            ),
            PaymentTransaction.gateway_name,
            gateway,
        ).all()
    )
    payment_status_distribution = [
        {"name": status.replace("_", " ").title(), "value": count}
        for status, count in sorted(payment_distribution.items())
    ]

    return DashboardCharts(
        payment_volume=payment_volume,
        settlement_trends=settlement_trends,
        reconciliation_status=reconciliation_status,
        payment_status_distribution=payment_status_distribution,
    )


def get_activity(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> DashboardActivity:
    items: list[RecentActivityItem] = []

    for payment in _with_dates(
        db.query(PaymentTransaction),
        PaymentTransaction.transaction_date,
        date_from,
        date_to,
    ).order_by(PaymentTransaction.transaction_date.desc()).limit(6).all():
        items.append(
            RecentActivityItem(
                id=f"payment-{payment.id}",
                type="PAYMENT",
                title=f"Payment {payment.transaction_id}",
                subtitle=f"Order {payment.order_id} · {payment.gateway_name}",
                amount=money(payment.amount),
                status=payment.status,
                timestamp=payment.transaction_date,
            )
        )
    for settlement in _with_dates(
        db.query(Settlement),
        Settlement.settlement_date,
        date_from,
        date_to,
    ).order_by(Settlement.settlement_date.desc()).limit(4).all():
        items.append(
            RecentActivityItem(
                id=f"settlement-{settlement.id}",
                type="SETTLEMENT",
                title=f"Settlement {settlement.settlement_id}",
                subtitle=f"Bank ref {settlement.bank_reference_id}",
                amount=money(settlement.net_amount),
                status=settlement.status,
                timestamp=settlement.settlement_date,
            )
        )
    for refund in _with_dates(
        db.query(Refund),
        Refund.refund_date,
        date_from,
        date_to,
    ).order_by(Refund.refund_date.desc()).limit(4).all():
        items.append(
            RecentActivityItem(
                id=f"refund-{refund.id}",
                type="REFUND",
                title=f"Refund {refund.refund_id}",
                subtitle=f"Order {refund.order_id}",
                amount=money(refund.amount),
                status=refund.status,
                timestamp=refund.refund_date,
            )
        )

    items.sort(key=lambda item: item.timestamp, reverse=True)
    recent_discrepancies = [
        RecentDiscrepancyItem(
            id=log.id,
            discrepancy_id=log.discrepancy_id,
            transaction_reference=log.transaction_reference,
            discrepancy_type=log.discrepancy_type,
            difference=money(log.difference),
            investigation_status=log.investigation_status,
            detected_at=log.detected_at,
        )
        for log in _with_dates(
            db.query(DiscrepancyLog),
            DiscrepancyLog.detected_at,
            date_from,
            date_to,
        ).order_by(DiscrepancyLog.detected_at.desc()).limit(5).all()
    ]
    return DashboardActivity(recent_activity=items[:8], recent_discrepancies=recent_discrepancies)
