"""Small factory helpers for reconciliation tests."""

from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.config import DEFAULT_RECONCILIATION_CONFIG
from app.models import MerchantOrder, PaymentTransaction, Refund, Settlement
from app.reconciliation.calculator import FeeConfig, calculate_fees
from app.utils.money import money

CONFIG = FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG)
BASE_DATE = datetime(2026, 6, 1, 10, 0, 0)


def add_order(
    db: Session,
    order_id: str = "ORD-TEST-001",
    amount: str | Decimal = "10000.00",
    status: str = "PAID",
) -> MerchantOrder:
    order = MerchantOrder(
        order_id=order_id,
        customer_id="CUST-TEST-001",
        order_date=BASE_DATE,
        order_amount=money(amount),
        payment_status=status,
        payment_method="UPI",
        transaction_reference=f"GW-{order_id}",
    )
    db.add(order)
    db.commit()
    return order


def add_payment(
    db: Session,
    order: MerchantOrder,
    *,
    transaction_id: str = "TXN-TEST-001",
    gateway_ref: str | None = None,
    amount: str | Decimal | None = None,
    status: str = "SUCCESS",
    attempt: int = 1,
    date: datetime | None = None,
) -> PaymentTransaction:
    payment = PaymentTransaction(
        transaction_id=transaction_id,
        order_id=order.order_id,
        gateway_reference_id=gateway_ref or f"GW-{transaction_id}",
        amount=money(amount if amount is not None else order.order_amount),
        transaction_date=date or BASE_DATE + timedelta(minutes=attempt * 2),
        status=status,
        attempt_number=attempt,
        gateway_name="RazorPay",
    )
    db.add(payment)
    db.commit()
    return payment


def expected_net(captured: str | Decimal, refunds: str | Decimal = "0") -> Decimal:
    from app.reconciliation.calculator import calculate_expected_net

    return calculate_expected_net(captured, refunds, CONFIG).expected_net


def add_settlement(
    db: Session,
    payment: PaymentTransaction,
    *,
    net: Decimal | str | None = None,
    gross: Decimal | str | None = None,
    fee: Decimal | str | None = None,
    tax: Decimal | str | None = None,
    status: str = "SETTLED",
    settlement_id: str = "STL-TEST-001",
    bank_ref: str = "BANK-TEST-001",
    gateway_ref: str | None = None,
    date: datetime | None = None,
) -> Settlement:
    retained = money(payment.amount)
    expected_fee, expected_tax = calculate_fees(retained, CONFIG)
    actual_gross = retained if gross is None else money(gross)
    actual_fee = expected_fee if fee is None else money(fee)
    actual_tax = expected_tax if tax is None else money(tax)
    actual_net = actual_gross - actual_fee - actual_tax if net is None else money(net)
    settlement = Settlement(
        settlement_id=settlement_id,
        gateway_reference_id=gateway_ref or payment.gateway_reference_id,
        bank_reference_id=bank_ref,
        settlement_date=date or payment.transaction_date + timedelta(days=1),
        gross_amount=money(actual_gross),
        processing_fee=money(actual_fee),
        tax_on_processing_fee=money(actual_tax),
        net_amount=money(actual_net),
        status=status,
    )
    db.add(settlement)
    db.commit()
    return settlement


def add_refund(
    db: Session,
    order: MerchantOrder,
    payment: PaymentTransaction,
    amount: str | Decimal,
    *,
    refund_id: str = "RFD-TEST-001",
    original_transaction_id: str | None = None,
) -> Refund:
    refund = Refund(
        refund_id=refund_id,
        original_transaction_id=original_transaction_id or payment.transaction_id,
        order_id=order.order_id,
        amount=money(amount),
        refund_date=BASE_DATE + timedelta(days=2),
        status="COMPLETED",
        refund_reference=f"RFR-{refund_id}",
    )
    db.add(refund)
    db.commit()
    return refund
