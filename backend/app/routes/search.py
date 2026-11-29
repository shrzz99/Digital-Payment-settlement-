"""Global search used by the top navigation."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import DiscrepancyLog, MerchantOrder, PaymentTransaction, Settlement, User
from ..utils.money import money

router = APIRouter(prefix="/api/search", tags=["Search"])


@router.get("")
def global_search(
    q: str = Query(min_length=2, max_length=100),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    term = f"%{q.strip().lower()}%"
    results: dict[str, list[dict]] = {}

    orders = (
        db.query(MerchantOrder)
        .filter(
            or_(
                func.lower(MerchantOrder.order_id).like(term),
                func.lower(MerchantOrder.customer_id).like(term),
                func.lower(func.coalesce(MerchantOrder.transaction_reference, "")).like(term),
            )
        )
        .limit(5)
        .all()
    )
    results["orders"] = [
        {
            "id": order.id,
            "label": order.order_id,
            "subtitle": f"{order.customer_id} · INR {money(order.order_amount)}",
            "href": f"/orders?search={order.order_id}",
            "status": order.payment_status,
        }
        for order in orders
    ]

    payments = (
        db.query(PaymentTransaction)
        .filter(
            or_(
                func.lower(PaymentTransaction.transaction_id).like(term),
                func.lower(PaymentTransaction.order_id).like(term),
                func.lower(PaymentTransaction.gateway_reference_id).like(term),
            )
        )
        .limit(5)
        .all()
    )
    results["payments"] = [
        {
            "id": payment.id,
            "label": payment.transaction_id,
            "subtitle": f"{payment.order_id} · INR {money(payment.amount)}",
            "href": f"/payments?search={payment.transaction_id}",
            "status": payment.status,
        }
        for payment in payments
    ]

    settlements = (
        db.query(Settlement)
        .filter(
            or_(
                func.lower(Settlement.settlement_id).like(term),
                func.lower(Settlement.gateway_reference_id).like(term),
                func.lower(Settlement.bank_reference_id).like(term),
            )
        )
        .limit(5)
        .all()
    )
    results["settlements"] = [
        {
            "id": settlement.id,
            "label": settlement.settlement_id,
            "subtitle": f"{settlement.gateway_reference_id} · INR {money(settlement.net_amount)}",
            "href": f"/settlements?search={settlement.settlement_id}",
            "status": settlement.status,
        }
        for settlement in settlements
    ]

    discrepancies = (
        db.query(DiscrepancyLog)
        .filter(
            or_(
                func.lower(DiscrepancyLog.discrepancy_id).like(term),
                func.lower(DiscrepancyLog.transaction_reference).like(term),
                func.lower(func.coalesce(DiscrepancyLog.order_id, "")).like(term),
                func.lower(DiscrepancyLog.discrepancy_type).like(term),
            )
        )
        .limit(5)
        .all()
    )
    results["discrepancies"] = [
        {
            "id": log.id,
            "label": log.transaction_reference,
            "subtitle": f"{log.discrepancy_type.replace('_', ' ').title()} · INR {money(log.difference)}",
            "href": f"/discrepancies?search={log.transaction_reference}",
            "status": log.investigation_status,
        }
        for log in discrepancies
    ]

    results["total"] = sum(len(group) for group in results.values())
    return results
