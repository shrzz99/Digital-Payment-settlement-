"""Deterministic synthetic financial data for jury demonstrations."""

from __future__ import annotations

import random
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from .config import DEFAULT_RECONCILIATION_CONFIG, DEMO_EMAIL, DEMO_NAME, DEMO_PASSWORD
from .models import (
    DiscrepancyLog,
    MerchantOrder,
    PaymentTransaction,
    ReconciliationResult,
    ReconciliationRun,
    Refund,
    Settlement,
    User,
)
from .reconciliation.calculator import FeeConfig, calculate_fees
from .utils.money import ZERO, money
from .utils.security import hash_password

CENT = Decimal("0.01")
SCENARIO_COUNT = 120


def ensure_demo_user(db: Session) -> User:
    user = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if user:
        return user
    user = User(
        email=DEMO_EMAIL,
        full_name=DEMO_NAME,
        hashed_password=hash_password(DEMO_PASSWORD),
        role="ADMIN",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _clear_financial_data(db: Session) -> None:
    for model in (
        DiscrepancyLog,
        ReconciliationResult,
        ReconciliationRun,
        Settlement,
        Refund,
        PaymentTransaction,
        MerchantOrder,
    ):
        db.query(model).delete()
    db.commit()


def generate_sample_data(db: Session, *, reset: bool = True) -> dict[str, int]:
    """Create 120 orders covering every reconciliation status. Returns counts."""
    if reset:
        _clear_financial_data(db)

    random.seed(42)
    config = FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG)
    now = datetime.utcnow()
    counters = {"orders": 0, "payments": 0, "refunds": 0, "settlements": 0}
    bank_sequence = 500000

    def next_bank_ref() -> str:
        nonlocal bank_sequence
        bank_sequence += 1
        return f"BANK{bank_sequence}"

    def make_order(index: int, payment_status: str) -> MerchantOrder:
        order_date = now - timedelta(
            days=random.randint(0, 150),
            hours=random.randint(0, 20),
            minutes=random.randint(0, 59),
        )
        amount = money(random.randint(1500, 25000) + random.choice([0, 49, 99]))
        order = MerchantOrder(
            order_id=f"ORD-{1001 + index}",
            customer_id=f"CUST-{random.randint(10000, 99999)}",
            order_date=order_date,
            order_amount=amount,
            payment_status=payment_status,
            payment_method=random.choice(["UPI", "CARD", "NETBANKING", "WALLET"]),
            transaction_reference=None,
        )
        db.add(order)
        counters["orders"] += 1
        return order

    def make_payment(
        order: MerchantOrder,
        *,
        status: str = "SUCCESS",
        attempt: int = 1,
        sequence: int = 1,
        amount: Decimal | None = None,
    ) -> PaymentTransaction:
        payment = PaymentTransaction(
            transaction_id=f"TXN-{order.order_id[4:]}-{sequence:03d}",
            order_id=order.order_id,
            gateway_reference_id=f"GW-{order.order_id[4:]}-{sequence:03d}",
            amount=money(amount if amount is not None else order.order_amount),
            transaction_date=order.order_date + timedelta(minutes=attempt * 3),
            status=status,
            attempt_number=attempt,
            gateway_name=random.choice(["RazorPay", "Stripe", "PayU"]),
        )
        db.add(payment)
        counters["payments"] += 1
        return payment

    def make_refund(
        order: MerchantOrder,
        payment: PaymentTransaction,
        amount: Decimal,
        *,
        original_transaction_id: str | None = None,
        status: str = "COMPLETED",
        sequence: int = 1,
    ) -> Refund:
        refund = Refund(
            refund_id=f"RFD-{order.order_id[4:]}-{sequence:03d}",
            original_transaction_id=original_transaction_id or payment.transaction_id,
            order_id=order.order_id,
            amount=money(amount),
            refund_date=payment.transaction_date + timedelta(days=random.randint(1, 8)),
            status=status,
            refund_reference=f"RFR-{order.order_id[4:]}-{sequence:03d}",
        )
        db.add(refund)
        counters["refunds"] += 1
        return refund

    def add_settlement(
        payment: PaymentTransaction,
        *,
        retained: Decimal,
        gateway_ref: str | None = None,
        gross: Decimal | None = None,
        fee: Decimal | None | str = None,
        tax: Decimal | None | str = None,
        net: Decimal | None = None,
        status: str = "SETTLED",
        suffix: str = "A",
    ) -> Settlement:
        expected_fee, expected_tax = calculate_fees(retained, config)
        actual_fee = expected_fee if fee is None else money(fee)
        actual_tax = expected_tax if tax is None else money(tax)
        actual_gross = retained if gross is None else money(gross)
        actual_net = actual_gross - actual_fee - actual_tax if net is None else money(net)
        settlement = Settlement(
            settlement_id=f"STL-{payment.order_id[4:]}-{suffix}",
            gateway_reference_id=gateway_ref or payment.gateway_reference_id,
            bank_reference_id=next_bank_ref(),
            settlement_date=payment.transaction_date + timedelta(days=random.randint(1, 3)),
            gross_amount=money(actual_gross),
            processing_fee=money(actual_fee),
            tax_on_processing_fee=money(actual_tax),
            net_amount=money(actual_net),
            status=status,
        )
        db.add(settlement)
        counters["settlements"] += 1
        return settlement

    for index in range(SCENARIO_COUNT):
        if 100 <= index <= 104:
            order_status = "REFUNDED"
        elif 115 <= index <= 119:
            order_status = "PAID"
        elif 85 <= index <= 89:
            order_status = "PAID"
        else:
            order_status = "PAID"

        order = make_order(index, order_status)
        db.flush()

        # Scenario 115: order marked paid with no gateway transaction.
        if index == 115:
            order.transaction_reference = f"GW-{order.order_id[4:]}-001"
            continue

        payment = make_payment(order, status="SUCCESS", attempt=1, sequence=1)
        order.transaction_reference = payment.gateway_reference_id
        captured = money(payment.amount)

        if 60 <= index <= 69:
            # Failed attempt followed by a successful retry.
            make_payment(order, status="FAILED", attempt=1, sequence=0)
            payment.attempt_number = 2
            payment.transaction_date = order.order_date + timedelta(minutes=9)
            order.transaction_reference = payment.gateway_reference_id

        if 70 <= index <= 74:
            # Multiple successful captures; only the first is canonical.
            duplicate = make_payment(order, status="SUCCESS", attempt=2, sequence=2)
            duplicate.transaction_date = order.order_date + timedelta(minutes=12)

        if 100 <= index <= 109:
            # 100-104 full refunds, 105-109 partial refunds.
            refund_amount = captured if index <= 104 else (captured * Decimal("0.35")).quantize(CENT)
            make_refund(order, payment, refund_amount)

        if 110 <= index <= 114:
            # Refund inconsistency: refund greater than capture or unknown original transaction.
            if index % 2 == 0:
                make_refund(order, payment, captured + money(500))
            else:
                missing_txn = f"TXN-MISSING-{index:03d}"
                make_refund(order, payment, money(750), original_transaction_id=missing_txn)

        retained = captured
        if 100 <= index <= 104:
            retained = ZERO
        elif 105 <= index <= 109:
            retained = captured - (captured * Decimal("0.35")).quantize(CENT)
        elif 110 <= index <= 114 and index % 2 == 0:
            retained = ZERO

        if 85 <= index <= 89:
            # Missing settlement.
            pass
        elif 75 <= index <= 79:
            # Split settlement into two legs.
            expected_fee, expected_tax = calculate_fees(retained, config)
            expected_net = retained - expected_fee - expected_tax
            gross_a = (retained * Decimal("0.45")).quantize(CENT)
            fee_a = (expected_fee * Decimal("0.45")).quantize(CENT)
            tax_a = (expected_tax * Decimal("0.45")).quantize(CENT)
            net_a = gross_a - fee_a - tax_a
            add_settlement(
                payment,
                retained=retained,
                gross=gross_a,
                fee=fee_a,
                tax=tax_a,
                net=net_a,
                suffix="S1",
            )
            add_settlement(
                payment,
                retained=retained,
                gross=retained - gross_a,
                fee=expected_fee - fee_a,
                tax=expected_tax - tax_a,
                net=expected_net - net_a,
                suffix="S2",
            )
        elif 80 <= index <= 84:
            # Partial settlement: reduced gross and net, normal fees.
            expected_fee, expected_tax = calculate_fees(retained, config)
            partial_gross = (retained * Decimal("0.60")).quantize(CENT)
            add_settlement(
                payment,
                retained=retained,
                gross=partial_gross,
                net=partial_gross - expected_fee - expected_tax,
                suffix="P1",
            )
        elif 90 <= index <= 94:
            # Incorrect settled amount (over-settlement by 250).
            expected_fee, expected_tax = calculate_fees(retained, config)
            inflated = retained + money(250)
            add_settlement(
                payment,
                retained=retained,
                gross=inflated + expected_fee + expected_tax,
                net=inflated,
                suffix="O1",
            )
        elif 95 <= index <= 99:
            # Incorrect processing fee (50% over the configured rate).
            expected_fee, expected_tax = calculate_fees(retained, config)
            add_settlement(
                payment,
                retained=retained,
                fee=expected_fee * Decimal("1.5"),
                tax=expected_tax * Decimal("1.5"),
                suffix="F1",
            )
        else:
            add_settlement(payment, retained=retained)

        if 116 <= index <= 119:
            # Standalone bank credits with no gateway payment.
            unknown_ref = f"GW-UNKNOWN-{index:03d}"
            settlement = Settlement(
                settlement_id=f"STL-UNKNOWN-{index:03d}",
                gateway_reference_id=unknown_ref,
                bank_reference_id=next_bank_ref(),
                settlement_date=order.order_date + timedelta(days=2),
                gross_amount=money(12000),
                processing_fee=money(216),
                tax_on_processing_fee=money(38.88),
                net_amount=money(11745.12),
                status="SETTLED",
            )
            db.add(settlement)
            counters["settlements"] += 1

    # Pending bank credits that have not cleared yet.
    for index in range(5):
        settlement = Settlement(
            settlement_id=f"STL-PENDING-{index + 1:03d}",
            gateway_reference_id=f"GW-PENDING-{index + 1:03d}",
            bank_reference_id=next_bank_ref(),
            settlement_date=now - timedelta(days=index + 1),
            gross_amount=money(8000 + index * 1000),
            processing_fee=money(144 + index * 18),
            tax_on_processing_fee=money(25.92 + index * 3.24),
            net_amount=money(7830.08 + index * 978.76),
            status="PENDING",
        )
        db.add(settlement)
        counters["settlements"] += 1

    db.commit()
    return counters


def ensure_seed_data(db: Session) -> dict[str, int]:
    """Create demo credentials and sample data only when the database is empty."""
    ensure_demo_user(db)
    if db.query(MerchantOrder).count() == 0:
        return generate_sample_data(db, reset=False)
    return {}
