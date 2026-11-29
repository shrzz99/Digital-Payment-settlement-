"""Business-logic tests for the reconciliation engine."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import DEFAULT_RECONCILIATION_CONFIG
from app.models import DiscrepancyLog, ReconciliationResult, ReconciliationRun
from app.reconciliation.calculator import FeeConfig, calculate_expected_net, calculate_fees
from app.reconciliation.engine import ReconciliationEngine

from .helpers import add_order, add_payment, add_refund, add_settlement, expected_net


def run(db: Session):
    return ReconciliationEngine(db, DEFAULT_RECONCILIATION_CONFIG).run()


def result(db: Session, transaction_id: str) -> ReconciliationResult:
    row = (
        db.query(ReconciliationResult)
        .filter(ReconciliationResult.transaction_id == transaction_id)
        .order_by(ReconciliationResult.id.desc())
        .first()
    )
    assert row is not None, f"No reconciliation result for {transaction_id}"
    return row


def discrepancy_types(db: Session) -> set[str]:
    return {row.discrepancy_type for row in db.query(DiscrepancyLog).all()}


def test_exact_transaction_matching_and_decimal_calculation(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-EXACT", gateway_ref="GW-EXACT")
    add_settlement(db, payment, settlement_id="STL-EXACT")

    outcome = run(db)
    row = result(db, "TXN-EXACT")

    assert outcome.summary["matched"] == 1
    assert row.status == "MATCHED"
    assert row.expected_amount == Decimal("9787.60")
    assert row.received_amount == Decimal("9787.60")
    assert row.difference == Decimal("0.00")
    assert row.details["match_strategy"] == "EXACT_REFERENCE"
    assert row.details["fee_breakdown"]["expected_processing_fee"] == "180.00"
    assert row.details["fee_breakdown"]["expected_fee_tax"] == "32.40"


def test_amount_mismatch_detection(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-MISMATCH", gateway_ref="GW-MISMATCH")
    add_settlement(
        db,
        payment,
        net=expected_net("10000.00") + Decimal("250.00"),
        gross=expected_net("10000.00") + Decimal("250.00") + Decimal("212.40"),
        settlement_id="STL-MISMATCH",
    )

    run(db)
    row = result(db, "TXN-MISMATCH")

    assert row.status == "AMOUNT_MISMATCH"
    assert row.difference == Decimal("-250.00")
    assert "OVER_SETTLEMENT" in discrepancy_types(db)
    assert "PROCESSING_FEE_MISMATCH" not in discrepancy_types(db)


def test_missing_settlement_detection(db: Session) -> None:
    order = add_order(db, amount="7500.00")
    add_payment(db, order, transaction_id="TXN-MISSING", gateway_ref="GW-MISSING")

    outcome = run(db)
    row = result(db, "TXN-MISSING")

    assert row.status == "MISSING_SETTLEMENT"
    assert row.received_amount == Decimal("0.00")
    assert row.expected_amount > Decimal("0.00")
    assert outcome.summary["unmatched"] >= 1
    assert "MISSING_SETTLEMENT" in discrepancy_types(db)


def test_duplicate_transaction_detection(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    first = add_payment(db, order, transaction_id="TXN-DUP-1", gateway_ref="GW-DUP-1", attempt=1)
    add_payment(db, order, transaction_id="TXN-DUP-2", gateway_ref="GW-DUP-2", attempt=2)
    add_settlement(db, first, settlement_id="STL-DUP", bank_ref="BANK-DUP")

    run(db)
    canonical = result(db, "TXN-DUP-1")
    duplicate = result(db, "TXN-DUP-2")

    assert canonical.status == "MATCHED"
    assert duplicate.status == "DUPLICATE"
    assert duplicate.expected_amount == Decimal("0.00")
    assert "DUPLICATE_CAPTURE" in discrepancy_types(db)


def test_failed_payment_retry_is_not_double_counted(db: Session) -> None:
    order = add_order(db, amount="5000.00")
    add_payment(db, order, transaction_id="TXN-FAIL", gateway_ref="GW-FAIL", status="FAILED", attempt=1)
    success = add_payment(db, order, transaction_id="TXN-RETRY", gateway_ref="GW-RETRY", attempt=2)
    add_settlement(db, success, settlement_id="STL-RETRY")

    outcome = run(db)
    failed = result(db, "TXN-FAIL")
    retried = result(db, "TXN-RETRY")

    assert failed.status == "PENDING"
    assert failed.expected_amount == Decimal("0.00")
    assert retried.status == "MATCHED"
    assert outcome.summary["matched"] == 1
    assert retried.details["retry_detected"] is True


def test_multiple_successful_captures_flagged(db: Session) -> None:
    order = add_order(db, amount="8000.00")
    add_payment(db, order, transaction_id="TXN-CAP-1", gateway_ref="GW-CAP-1", attempt=1)
    add_payment(db, order, transaction_id="TXN-CAP-2", gateway_ref="GW-CAP-2", attempt=2)
    add_payment(db, order, transaction_id="TXN-CAP-3", gateway_ref="GW-CAP-3", attempt=3)

    run(db)
    statuses = [
        result(db, "TXN-CAP-1").status,
        result(db, "TXN-CAP-2").status,
        result(db, "TXN-CAP-3").status,
    ]
    assert statuses.count("DUPLICATE") == 2
    assert "DUPLICATE_CAPTURE" in discrepancy_types(db)


def test_split_settlement_matching(db: Session) -> None:
    order = add_order(db, amount="20000.00")
    payment = add_payment(db, order, transaction_id="TXN-SPLIT", gateway_ref="GW-SPLIT")
    expected = expected_net("20000.00")
    first_net = (expected * Decimal("0.40")).quantize(Decimal("0.01"))
    fee, tax = calculate_fees("20000.00", FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG))
    fee_a = (fee * Decimal("0.40")).quantize(Decimal("0.01"))
    tax_a = (tax * Decimal("0.40")).quantize(Decimal("0.01"))
    fee_b, tax_b = fee - fee_a, tax - tax_a
    add_settlement(
        db,
        payment,
        settlement_id="STL-SPLIT-1",
        bank_ref="BANK-SPLIT-1",
        gross=first_net + fee_a + tax_a,
        fee=fee_a,
        tax=tax_a,
        net=first_net,
    )
    add_settlement(
        db,
        payment,
        settlement_id="STL-SPLIT-2",
        bank_ref="BANK-SPLIT-2",
        gross=expected - first_net + fee_b + tax_b,
        fee=fee_b,
        tax=tax_b,
        net=expected - first_net,
    )
    assert fee == Decimal("360.00") and tax == Decimal("64.80")

    run(db)
    row = result(db, "TXN-SPLIT")

    assert row.status == "MATCHED"
    assert row.details["split_settlement"] is True
    assert row.details["settlement_count"] == 2
    assert row.received_amount == expected


def test_partial_settlement_detected(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-PARTIAL", gateway_ref="GW-PARTIAL")
    expected = expected_net("10000.00")
    partial = (expected * Decimal("0.50")).quantize(Decimal("0.01"))
    fee, tax = calculate_fees("10000.00", FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG))
    add_settlement(
        db,
        payment,
        gross=partial + fee + tax,
        net=partial,
        settlement_id="STL-PARTIAL",
    )

    run(db)
    row = result(db, "TXN-PARTIAL")

    assert row.status == "PARTIALLY_MATCHED"
    assert row.difference > Decimal("0.00")
    assert "PARTIAL_SETTLEMENT" in discrepancy_types(db)


def test_full_refund(db: Session) -> None:
    order = add_order(db, amount="10000.00", status="REFUNDED")
    payment = add_payment(db, order, transaction_id="TXN-FULLREF", gateway_ref="GW-FULLREF")
    add_refund(db, order, payment, "10000.00", refund_id="RFD-FULL")
    add_settlement(
        db,
        payment,
        gross="0.00",
        fee="0.00",
        tax="0.00",
        net="0.00",
        settlement_id="STL-FULLREF",
    )

    run(db)
    row = result(db, "TXN-FULLREF")

    assert row.status == "MATCHED"
    assert row.expected_amount == Decimal("0.00")
    assert len(row.details["refunds"]) == 1


def test_partial_refund(db: Session) -> None:
    order = add_order(db, amount="10000.00", status="REFUNDED")
    payment = add_payment(db, order, transaction_id="TXN-PARTREF", gateway_ref="GW-PARTREF")
    add_refund(db, order, payment, "2000.00", refund_id="RFD-PART")
    retained = Decimal("8000.00")
    retained_fee, retained_tax = calculate_fees(retained, FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG))
    add_settlement(
        db,
        payment,
        gross=retained,
        fee=retained_fee,
        tax=retained_tax,
        settlement_id="STL-PARTREF",
    )

    run(db)
    row = result(db, "TXN-PARTREF")

    assert row.status == "MATCHED"
    assert row.expected_amount == expected_net("10000.00", "2000.00")
    assert row.details["fee_breakdown"]["completed_refunds"] == "2000.00"


def test_incorrect_processing_fee(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-FEE", gateway_ref="GW-FEE")
    fee, tax = calculate_fees("10000.00", FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG))
    add_settlement(
        db,
        payment,
        fee=fee * Decimal("1.5"),
        tax=tax * Decimal("1.5"),
        settlement_id="STL-FEE",
    )

    run(db)
    row = result(db, "TXN-FEE")

    assert row.status == "AMOUNT_MISMATCH"
    assert "PROCESSING_FEE_MISMATCH" in discrepancy_types(db)
    assert "TAX_MISMATCH" in discrepancy_types(db)


def test_decimal_precision_calculations() -> None:
    config = FeeConfig.from_dict(DEFAULT_RECONCILIATION_CONFIG)
    fee, tax = calculate_fees(Decimal("0.10"), config)
    assert fee == Decimal("0.00")
    assert tax == Decimal("0.00")
    breakdown = calculate_expected_net(Decimal("999999.99"), Decimal("0.01"), config)
    assert isinstance(breakdown.expected_net, Decimal)
    assert breakdown.expected_net == expected_net("999999.99", "0.01")


def test_repeated_reconciliation_runs_are_traceable(db: Session) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-REPEAT", gateway_ref="GW-REPEAT")
    add_settlement(db, payment, settlement_id="STL-REPEAT")

    first = run(db)
    second = run(db)

    assert first.run.run_id != second.run.run_id
    assert db.query(ReconciliationRun).count() == 2
    assert (
        db.query(func.count(ReconciliationResult.id))
        .filter(ReconciliationResult.transaction_id == "TXN-REPEAT")
        .scalar()
        == 2
    )
    for execution in (first, second):
        keys = [
            row.transaction_id
            for row in db.query(ReconciliationResult)
            .filter(ReconciliationResult.run_id == execution.run.id)
            .all()
        ]
        assert len(keys) == len(set(keys))
