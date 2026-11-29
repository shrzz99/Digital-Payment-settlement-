"""Core reconciliation engine — independent of FastAPI routes.

The engine loads financial records, applies reference-first matching, computes
expected settlements with Decimal arithmetic, records every discrepancy with a
business explanation, and persists one traceable reconciliation run atomically.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session

from ..config import DEFAULT_RECONCILIATION_CONFIG
from ..models import (
    DiscrepancyLog,
    MerchantOrder,
    PaymentTransaction,
    ReconciliationResult,
    ReconciliationRun,
    Refund,
    Settlement,
)
from ..utils.money import ZERO, absolute, json_safe, money, subtract, within_tolerance
from .calculator import FeeConfig, aggregate_settlements, calculate_expected_net
from .matcher import match_settlements

MATCHED = "MATCHED"
PARTIALLY_MATCHED = "PARTIALLY_MATCHED"
AMOUNT_MISMATCH = "AMOUNT_MISMATCH"
UNMATCHED = "UNMATCHED"
DUPLICATE = "DUPLICATE"
PENDING = "PENDING"
REFUND_MISMATCH = "REFUND_MISMATCH"
MISSING_SETTLEMENT = "MISSING_SETTLEMENT"

DISCREPANCY_STATUSES = {
    PARTIALLY_MATCHED,
    AMOUNT_MISMATCH,
    UNMATCHED,
    DUPLICATE,
    REFUND_MISMATCH,
    MISSING_SETTLEMENT,
}
CAPTURED_ORDER_STATUSES = {"PAID", "CAPTURED", "SETTLED", "SUCCESS"}


@dataclass
class DiscrepancyDraft:
    transaction_reference: str
    order_id: str | None
    expected_amount: Decimal
    received_amount: Decimal
    difference: Decimal
    discrepancy_type: str
    explanation: str


@dataclass
class ResultDraft:
    transaction_id: str
    order_id: str | None
    gateway_reference_id: str | None
    expected_amount: Decimal
    received_amount: Decimal
    difference: Decimal
    status: str
    reason: str | None
    details: dict[str, Any] = field(default_factory=dict)
    discrepancies: list[DiscrepancyDraft] = field(default_factory=list)
    gateway_name: str = "Unknown"
    business_date: datetime | None = None


@dataclass
class EngineOutcome:
    run: ReconciliationRun
    summary: dict[str, Any]


class ReconciliationEngine:
    """Reusable service object; call ``run()`` with any SQLAlchemy session."""

    def __init__(self, db: Session, config: dict[str, object] | None = None) -> None:
        self.db = db
        self.config = FeeConfig.from_dict(config or DEFAULT_RECONCILIATION_CONFIG)
        self._used_settlement_ids: set[int] = set()
        self._result_keys: set[str] = set()

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def run(self) -> EngineOutcome:
        orders = self.db.query(MerchantOrder).all()
        payments = self.db.query(PaymentTransaction).all()
        refunds = self.db.query(Refund).all()
        settlements = self.db.query(Settlement).all()

        self._used_settlement_ids = set()
        self._result_keys = set()
        drafts = self._build_drafts(orders, payments, refunds, settlements)
        summary = self._summarise(drafts)

        run_id = f"RUN-{uuid4().hex[:12].upper()}"
        if self.db.query(ReconciliationRun).filter(ReconciliationRun.run_id == run_id).first():
            raise RuntimeError("Generated duplicate reconciliation run identifier")

        now = datetime.utcnow()
        try:
            run = ReconciliationRun(
                run_id=run_id,
                status="RUNNING",
                started_at=now,
                parameters=self.config.as_dict(),
            )
            self.db.add(run)
            self.db.flush()

            for draft in drafts:
                result = ReconciliationResult(
                    run_id=run.id,
                    transaction_id=draft.transaction_id,
                    order_id=draft.order_id,
                    gateway_reference_id=draft.gateway_reference_id,
                    expected_amount=draft.expected_amount,
                    received_amount=draft.received_amount,
                    difference=draft.difference,
                    status=draft.status,
                    discrepancy_reason=draft.reason,
                    details=json_safe(draft.details),
                    gateway_name=draft.gateway_name,
                    business_date=draft.business_date or now,
                )
                self.db.add(result)
                self.db.flush()

                for issue in draft.discrepancies:
                    self.db.add(
                        DiscrepancyLog(
                            discrepancy_id=f"DISC-{uuid4().hex[:10].upper()}",
                            result_id=result.id,
                            transaction_reference=issue.transaction_reference,
                            order_id=issue.order_id,
                            expected_amount=issue.expected_amount,
                            received_amount=issue.received_amount,
                            difference=issue.difference,
                            discrepancy_type=issue.discrepancy_type,
                            explanation=issue.explanation,
                            investigation_status="OPEN",
                            detected_at=now,
                            gateway_name=draft.gateway_name,
                            business_date=draft.business_date or now,
                        )
                    )

            run.status = "COMPLETED"
            run.completed_at = datetime.utcnow()
            run.records_processed = summary["records_processed"]
            run.matched_count = summary["matched"]
            run.partially_matched_count = summary["partially_matched"]
            run.unmatched_count = summary["unmatched"]
            run.discrepant_count = summary["discrepant"]
            run.expected_total = summary["expected_total"]
            run.received_total = summary["received_total"]
            run.discrepancy_total = summary["discrepancy_total"]
            self.db.commit()
            self.db.refresh(run)
            summary["run_id"] = run.run_id
            summary["generated_at"] = run.completed_at
            return EngineOutcome(run=run, summary=summary)
        except Exception:
            self.db.rollback()
            raise

    # ------------------------------------------------------------------
    # Draft construction
    # ------------------------------------------------------------------

    def _build_drafts(
        self,
        orders: list[MerchantOrder],
        payments: list[PaymentTransaction],
        refunds: list[Refund],
        settlements: list[Settlement],
    ) -> list[ResultDraft]:
        drafts: list[ResultDraft] = []
        payments_by_order: dict[str, list[PaymentTransaction]] = defaultdict(list)
        for payment in payments:
            payments_by_order[payment.order_id].append(payment)
        for group in payments_by_order.values():
            group.sort(key=lambda item: (item.transaction_date, item.attempt_number, item.id))

        payment_ids = {payment.transaction_id for payment in payments}
        completed_refunds = [refund for refund in refunds if refund.status.upper() == "COMPLETED"]
        refunds_by_transaction: dict[str, list[Refund]] = defaultdict(list)
        refunds_by_order: dict[str, list[Refund]] = defaultdict(list)
        for refund in completed_refunds:
            refunds_by_transaction[refund.original_transaction_id].append(refund)
            refunds_by_order[refund.order_id].append(refund)

        settled = [
            settlement
            for settlement in settlements
            if settlement.status.upper() in {"SETTLED", "PENDING"}
        ]

        # Exact duplicate gateway references (possible when importing from heterogeneous files).
        seen_gateway_refs: set[str] = set()
        duplicate_reference_ids: set[int] = set()
        for payment in payments:
            ref = str(payment.gateway_reference_id).strip().upper()
            if ref in seen_gateway_refs:
                duplicate_reference_ids.add(payment.id)
            seen_gateway_refs.add(ref)

        for order in orders:
            order_payments = payments_by_order.get(order.order_id, [])
            retry_history = [
                {
                    "transaction_id": payment.transaction_id,
                    "gateway_reference_id": payment.gateway_reference_id,
                    "attempt_number": payment.attempt_number,
                    "status": payment.status,
                    "amount": str(money(payment.amount)),
                    "transaction_date": payment.transaction_date,
                }
                for payment in order_payments
            ]
            successful = [payment for payment in order_payments if payment.status.upper() == "SUCCESS"]
            canonical_id = successful[0].id if successful else None

            if not order_payments and order.payment_status.upper() in CAPTURED_ORDER_STATUSES:
                drafts.append(
                    self._make_draft(
                        transaction_id=f"ORDER-{order.order_id}",
                        order_id=order.order_id,
                        gateway_reference_id=order.transaction_reference,
                        expected=money(order.order_amount),
                        received=ZERO,
                        status=UNMATCHED,
                        reason="Order is marked paid but no gateway transaction record exists.",
                        details={
                            "order_amount": str(money(order.order_amount)),
                            "order_status": order.payment_status,
                            "detection": "MISSING_GATEWAY_TRANSACTION",
                        },
                        gateway_name="Unknown",
                        business_date=order.order_date,
                        issues=[
                            DiscrepancyDraft(
                                transaction_reference=f"ORDER-{order.order_id}",
                                order_id=order.order_id,
                                expected_amount=money(order.order_amount),
                                received_amount=ZERO,
                                difference=money(order.order_amount),
                                discrepancy_type="MISSING_GATEWAY_TRANSACTION",
                                explanation=(
                                    f"Order {order.order_id} is marked {order.payment_status} but no "
                                    "payment gateway transaction was found for reconciliation."
                                ),
                            )
                        ],
                    )
                )

            for payment in order_payments:
                status = payment.status.upper()

                if status != "SUCCESS":
                    has_success = canonical_id is not None
                    detail = {
                        "retry_history": retry_history,
                        "payment_status": status,
                        "excluded_from_settlement": True,
                        "note": (
                            "A later successful retry covers this order."
                            if has_success
                            else "No successful capture exists for this attempt."
                        ),
                    }
                    issues: list[DiscrepancyDraft] = []
                    if not has_success and order.payment_status.upper() in CAPTURED_ORDER_STATUSES:
                        issues.append(
                            DiscrepancyDraft(
                                transaction_reference=payment.transaction_id,
                                order_id=order.order_id,
                                expected_amount=money(payment.amount),
                                received_amount=ZERO,
                                difference=money(payment.amount),
                                discrepancy_type="MISSING_SUCCESSFUL_CAPTURE",
                                explanation=(
                                    f"Payment attempt {payment.transaction_id} is {status} and the order "
                                    "is marked paid, but no successful capture exists."
                                ),
                            )
                        )
                    drafts.append(
                        self._make_draft(
                            transaction_id=payment.transaction_id,
                            order_id=order.order_id,
                            gateway_reference_id=payment.gateway_reference_id,
                            expected=ZERO,
                            received=ZERO,
                            status=PENDING,
                            reason=f"Payment attempt is {status}; excluded from settlement expectation.",
                            details=detail,
                            gateway_name=payment.gateway_name,
                            business_date=payment.transaction_date,
                            issues=issues,
                        )
                    )
                    continue

                is_duplicate = payment.id != canonical_id or payment.id in duplicate_reference_ids
                if is_duplicate:
                    drafts.append(
                        self._make_draft(
                            transaction_id=payment.transaction_id,
                            order_id=order.order_id,
                            gateway_reference_id=payment.gateway_reference_id,
                            expected=ZERO,
                            received=ZERO,
                            status=DUPLICATE,
                            reason="Multiple successful captures or duplicate reference detected; excluded from settlement totals.",
                            details={
                                "retry_history": retry_history,
                                "canonical_transaction_id": next(
                                    (item.transaction_id for item in successful if item.id == canonical_id), None
                                ),
                                "duplicate_capture": True,
                            },
                            gateway_name=payment.gateway_name,
                            business_date=payment.transaction_date,
                            issues=[
                                DiscrepancyDraft(
                                    transaction_reference=payment.transaction_id,
                                    order_id=order.order_id,
                                    expected_amount=ZERO,
                                    received_amount=ZERO,
                                    difference=ZERO,
                                    discrepancy_type="DUPLICATE_CAPTURE",
                                    explanation=(
                                        f"Order {order.order_id} has multiple successful captures. "
                                        f"Transaction {payment.transaction_id} was excluded to prevent "
                                        "double-counting; investigate before release."
                                    ),
                                )
                            ],
                        )
                    )
                    continue

                drafts.append(self._build_canonical_result(payment, order, order_payments, retry_history, refunds_by_transaction, refunds_by_order, settled))

        self._build_refund_anomalies(payments, orders, completed_refunds, payment_ids, refunds_by_order, drafts)
        reference_gateways = {
            str(payment.gateway_reference_id).strip().upper(): payment.gateway_name for payment in payments
        }
        self._build_unmatched_settlements(settlements, drafts, reference_gateways)
        return drafts

    def _build_canonical_result(
        self,
        payment: PaymentTransaction,
        order: MerchantOrder | None,
        order_payments: list[PaymentTransaction],
        retry_history: list[dict[str, Any]],
        refunds_by_transaction: dict[str, list[Refund]],
        refunds_by_order: dict[str, list[Refund]],
        settled: list[Settlement],
    ) -> ResultDraft:
        captured = money(payment.amount)
        relevant_refunds: list[Refund] = []
        seen_refund_ids: set[int] = set()
        for refund in refunds_by_transaction.get(payment.transaction_id, []) + refunds_by_order.get(
            payment.order_id, []
        ):
            if refund.id not in seen_refund_ids:
                seen_refund_ids.add(refund.id)
                relevant_refunds.append(refund)

        refund_total = sum((money(refund.amount) for refund in relevant_refunds), ZERO).quantize(Decimal("0.01"))
        breakdown = calculate_expected_net(captured, refund_total, self.config)

        available = [
            settlement
            for settlement in settled
            if settlement.id not in self._used_settlement_ids
        ]
        decision = match_settlements(payment, order, breakdown.expected_net, available, self.config)
        matched_settlements = decision.settlements
        self._used_settlement_ids.update(settlement.id for settlement in matched_settlements)

        actual_gross, actual_fee, actual_tax, actual_net = aggregate_settlements(matched_settlements)
        difference = subtract(breakdown.expected_net, actual_net)

        issues: list[DiscrepancyDraft] = []
        status = MATCHED
        reasons: list[str] = []
        refund_problem = refund_total > captured
        if refund_problem:
            status = REFUND_MISMATCH
            reasons.append("Refunds exceed the captured amount.")
            issues.append(
                DiscrepancyDraft(
                    transaction_reference=payment.transaction_id,
                    order_id=payment.order_id,
                    expected_amount=breakdown.expected_net,
                    received_amount=actual_net,
                    difference=difference,
                    discrepancy_type="REFUND_AMOUNT_MISMATCH",
                    explanation=(
                        f"Completed refunds of {refund_total} exceed the captured amount of {captured} "
                        f"for transaction {payment.transaction_id}."
                    ),
                )
            )

        if not matched_settlements:
            if status != REFUND_MISMATCH:
                status = MISSING_SETTLEMENT
            reasons.append("No bank settlement matched this successful payment.")
            issues.append(
                DiscrepancyDraft(
                    transaction_reference=payment.transaction_id,
                    order_id=payment.order_id,
                    expected_amount=breakdown.expected_net,
                    received_amount=ZERO,
                    difference=breakdown.expected_net,
                    discrepancy_type="MISSING_SETTLEMENT",
                    explanation=(
                        f"Expected net settlement of {breakdown.expected_net} was not found in the bank "
                        f"settlement file for gateway reference {payment.gateway_reference_id}."
                    ),
                )
            )
        else:
            if difference > self.config.amount_tolerance:
                status = PARTIALLY_MATCHED if status == MATCHED else status
                reasons.append(f"Received {difference} less than expected.")
                issues.append(
                    DiscrepancyDraft(
                        transaction_reference=payment.transaction_id,
                        order_id=payment.order_id,
                        expected_amount=breakdown.expected_net,
                        received_amount=actual_net,
                        difference=difference,
                        discrepancy_type="PARTIAL_SETTLEMENT",
                        explanation=(
                            f"Expected net {breakdown.expected_net} but received {actual_net} across "
                            f"{len(matched_settlements)} settlement record(s)."
                        ),
                    )
                )
            elif difference < -self.config.amount_tolerance:
                status = AMOUNT_MISMATCH if status in {MATCHED, PARTIALLY_MATCHED} else status
                reasons.append(f"Received {absolute(difference)} more than expected (over-settlement).")
                issues.append(
                    DiscrepancyDraft(
                        transaction_reference=payment.transaction_id,
                        order_id=payment.order_id,
                        expected_amount=breakdown.expected_net,
                        received_amount=actual_net,
                        difference=difference,
                        discrepancy_type="OVER_SETTLEMENT",
                        explanation=(
                            f"Bank records show {actual_net} against an expected net of "
                            f"{breakdown.expected_net} for {payment.transaction_id}."
                        ),
                    )
                )

            fee_difference = subtract(actual_fee, breakdown.expected_fee)
            if not within_tolerance(actual_fee, breakdown.expected_fee, self.config.amount_tolerance):
                status = AMOUNT_MISMATCH if status in {MATCHED, PARTIALLY_MATCHED} else status
                reasons.append("Processing fee differs from configured fee rules.")
                issues.append(
                    DiscrepancyDraft(
                        transaction_reference=payment.transaction_id,
                        order_id=payment.order_id,
                        expected_amount=breakdown.expected_fee,
                        received_amount=actual_fee,
                        difference=fee_difference,
                        discrepancy_type="PROCESSING_FEE_MISMATCH",
                        explanation=(
                            f"Expected processing fee {breakdown.expected_fee} but settlement records "
                            f"report {actual_fee} for {payment.transaction_id}."
                        ),
                    )
                )

            tax_difference = subtract(actual_tax, breakdown.expected_tax)
            if not within_tolerance(actual_tax, breakdown.expected_tax, self.config.amount_tolerance):
                status = AMOUNT_MISMATCH if status in {MATCHED, PARTIALLY_MATCHED} else status
                reasons.append("Tax on processing fee differs from configured rules.")
                issues.append(
                    DiscrepancyDraft(
                        transaction_reference=payment.transaction_id,
                        order_id=payment.order_id,
                        expected_amount=breakdown.expected_tax,
                        received_amount=actual_tax,
                        difference=tax_difference,
                        discrepancy_type="TAX_MISMATCH",
                        explanation=(
                            f"Expected fee tax {breakdown.expected_tax} but settlement records "
                            f"report {actual_tax} for {payment.transaction_id}."
                        ),
                    )
                )

            for settlement in matched_settlements:
                declared_net = subtract(
                    subtract(settlement.gross_amount, settlement.processing_fee),
                    settlement.tax_on_processing_fee,
                )
                if not within_tolerance(declared_net, settlement.net_amount, self.config.amount_tolerance):
                    status = AMOUNT_MISMATCH if status in {MATCHED, PARTIALLY_MATCHED} else status
                    reasons.append("Settlement net does not equal gross minus fees and tax.")
                    issues.append(
                        DiscrepancyDraft(
                            transaction_reference=payment.transaction_id,
                            order_id=payment.order_id,
                            expected_amount=declared_net,
                            received_amount=money(settlement.net_amount),
                            difference=subtract(declared_net, settlement.net_amount),
                            discrepancy_type="SETTLEMENT_NET_MISMATCH",
                            explanation=(
                                f"Settlement {settlement.settlement_id} declares net "
                                f"{settlement.net_amount}, but gross - fee - tax = {declared_net}."
                            ),
                        )
                    )

            if decision.strategy == "AMOUNT_DATE_FALLBACK":
                issues.append(
                    DiscrepancyDraft(
                        transaction_reference=payment.transaction_id,
                        order_id=payment.order_id,
                        expected_amount=breakdown.expected_net,
                        received_amount=actual_net,
                        difference=difference,
                        discrepancy_type="UNMATCHED_REFERENCE",
                        explanation=(
                            f"Settlement for {payment.transaction_id} was matched by amount and date only "
                            "because reference IDs were inconsistent. Manual confirmation is advised."
                        ),
                    )
                )

        details: dict[str, Any] = {
            "fee_breakdown": {
                "captured_amount": str(breakdown.captured),
                "completed_refunds": str(breakdown.refunds),
                "expected_processing_fee": str(breakdown.expected_fee),
                "expected_fee_tax": str(breakdown.expected_tax),
                "expected_net_settlement": str(breakdown.expected_net),
                "actual_gross": str(actual_gross),
                "actual_processing_fee": str(actual_fee),
                "actual_fee_tax": str(actual_tax),
                "actual_net_settlement": str(actual_net),
                "difference": str(difference),
            },
            "refunds": [
                {
                    "refund_id": refund.refund_id,
                    "refund_reference": refund.refund_reference,
                    "amount": str(money(refund.amount)),
                    "date": refund.refund_date,
                    "status": refund.status,
                }
                for refund in relevant_refunds
            ],
            "settlements": [
                {
                    "settlement_id": settlement.settlement_id,
                    "gateway_reference_id": settlement.gateway_reference_id,
                    "bank_reference_id": settlement.bank_reference_id,
                    "date": settlement.settlement_date,
                    "gross_amount": str(money(settlement.gross_amount)),
                    "processing_fee": str(money(settlement.processing_fee)),
                    "tax": str(money(settlement.tax_on_processing_fee)),
                    "net_amount": str(money(settlement.net_amount)),
                    "status": settlement.status,
                }
                for settlement in matched_settlements
            ],
            "split_settlement": len(matched_settlements) > 1,
            "settlement_count": len(matched_settlements),
            "match_strategy": decision.strategy,
            "match_confidence": decision.confidence,
            "matching_notes": decision.notes,
            "retry_history": retry_history,
            "retry_detected": len([item for item in order_payments if item.status.upper() != "SUCCESS"]) > 0,
            "duplicate_capture_count": len([item for item in order_payments if item.status.upper() == "SUCCESS"]) - 1,
            "configuration": self.config.as_dict(),
        }

        return self._make_draft(
            transaction_id=payment.transaction_id,
            order_id=payment.order_id,
            gateway_reference_id=payment.gateway_reference_id,
            expected=breakdown.expected_net,
            received=actual_net,
            difference=difference,
            status=status,
            reason="; ".join(reasons) if reasons else "Expected and received net settlements agree.",
            details=details,
            gateway_name=payment.gateway_name,
            business_date=payment.transaction_date,
            issues=issues,
        )

    def _build_refund_anomalies(
        self,
        payments: list[PaymentTransaction],
        orders: list[MerchantOrder],
        completed_refunds: list[Refund],
        payment_ids: set[str],
        refunds_by_order: dict[str, list[Refund]],
        drafts: list[ResultDraft],
    ) -> None:
        for refund in completed_refunds:
            if refund.original_transaction_id not in payment_ids:
                drafts.append(
                    self._make_draft(
                        transaction_id=f"REFUND-{refund.refund_id}",
                        order_id=refund.order_id,
                        gateway_reference_id=refund.refund_reference,
                        expected=ZERO,
                        received=ZERO,
                        status=REFUND_MISMATCH,
                        reason="Refund references an unknown gateway transaction.",
                        details={
                            "refund": {
                                "refund_id": refund.refund_id,
                                "amount": str(money(refund.amount)),
                                "original_transaction_id": refund.original_transaction_id,
                            },
                            "detection": "REFUND_WITHOUT_TRANSACTION",
                        },
                        gateway_name="Unknown",
                        business_date=refund.refund_date,
                        issues=[
                            DiscrepancyDraft(
                                transaction_reference=refund.original_transaction_id,
                                order_id=refund.order_id,
                                expected_amount=ZERO,
                                received_amount=ZERO,
                                difference=ZERO,
                                discrepancy_type="REFUND_WITHOUT_TRANSACTION",
                                explanation=(
                                    f"Refund {refund.refund_id} references transaction "
                                    f"{refund.original_transaction_id}, which does not exist."
                                ),
                            )
                        ],
                    )
                )

        for order in orders:
            if order.payment_status.upper() == "REFUNDED" and not refunds_by_order.get(order.order_id):
                drafts.append(
                    self._make_draft(
                        transaction_id=f"ORDER-REFUND-{order.order_id}",
                        order_id=order.order_id,
                        gateway_reference_id=order.transaction_reference,
                        expected=ZERO,
                        received=ZERO,
                        status=REFUND_MISMATCH,
                        reason="Order is marked refunded but no completed refund record exists.",
                        details={"detection": "MISSING_REFUND_RECORD"},
                        gateway_name="Unknown",
                        business_date=order.order_date,
                        issues=[
                            DiscrepancyDraft(
                                transaction_reference=f"ORDER-{order.order_id}",
                                order_id=order.order_id,
                                expected_amount=ZERO,
                                received_amount=ZERO,
                                difference=ZERO,
                                discrepancy_type="MISSING_REFUND_RECORD",
                                explanation=(
                                    f"Order {order.order_id} is marked REFUNDED but no completed refund "
                                    "record was found in the refund file."
                                ),
                            )
                        ],
                    )
                )

    def _build_unmatched_settlements(
        self,
        settlements: list[Settlement],
        drafts: list[ResultDraft],
        reference_gateways: dict[str, str] | None = None,
    ) -> None:
        unused = [settlement for settlement in settlements if settlement.id not in self._used_settlement_ids]
        groups: dict[str, list[Settlement]] = defaultdict(list)
        for settlement in unused:
            groups[str(settlement.gateway_reference_id).strip().upper()].append(settlement)

        for reference, group in groups.items():
            group.sort(key=lambda item: (item.settlement_date, item.id))
            _gross, _fee, _tax, net = aggregate_settlements(group)
            pending_only = all(item.status.upper() == "PENDING" for item in group)
            explanation = (
                f"Settlement group {reference} is recorded but still PENDING; no recognised bank credit yet."
                if pending_only
                else (
                    f"Bank settlement group {reference} has no matching successful payment. "
                    f"Received {net} with no corresponding gateway capture."
                )
            )
            gateway_name = (reference_gateways or {}).get(reference, "Unknown")
            business_date = group[0].settlement_date
            drafts.append(
                self._make_draft(
                    transaction_id=f"SETTLEMENT-{reference}",
                    order_id=None,
                    gateway_reference_id=reference,
                    expected=ZERO,
                    received=net,
                    difference=subtract(ZERO, net),
                    status=UNMATCHED,
                    reason=explanation,
                    gateway_name=gateway_name,
                    business_date=business_date,
                    details={
                        "detection": "UNMATCHED_SETTLEMENT",
                        "settlement_count": len(group),
                        "settlements": [
                            {
                                "settlement_id": item.settlement_id,
                                "bank_reference_id": item.bank_reference_id,
                                "date": item.settlement_date,
                                "net_amount": str(money(item.net_amount)),
                                "status": item.status,
                            }
                            for item in group
                        ],
                    },
                    issues=[
                        DiscrepancyDraft(
                            transaction_reference=reference,
                            order_id=None,
                            expected_amount=ZERO,
                            received_amount=net,
                            difference=subtract(ZERO, net),
                            discrepancy_type="PENDING_SETTLEMENT" if pending_only else "UNMATCHED_SETTLEMENT",
                            explanation=explanation,
                        )
                    ],
                )
            )

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _make_draft(
        self,
        transaction_id: str,
        order_id: str | None,
        gateway_reference_id: str | None,
        expected: Decimal,
        received: Decimal,
        status: str,
        reason: str,
        details: dict[str, Any] | None = None,
        issues: list[DiscrepancyDraft] | None = None,
        difference: Decimal | None = None,
        gateway_name: str = "Unknown",
        business_date: datetime | None = None,
    ) -> ResultDraft:
        key = str(transaction_id).strip().upper()
        stored_id = transaction_id
        if key in self._result_keys:
            # Defensive guard: a single reconciliation run must never contain duplicate rows.
            stored_id = f"{transaction_id}-{uuid4().hex[:6].upper()}"
        self._result_keys.add(key)
        return ResultDraft(
            transaction_id=stored_id,
            order_id=order_id,
            gateway_reference_id=gateway_reference_id,
            expected_amount=money(expected),
            received_amount=money(received),
            difference=money(difference) if difference is not None else subtract(expected, received),
            status=status,
            reason=reason,
            details=details or {},
            discrepancies=issues or [],
            gateway_name=gateway_name,
            business_date=business_date,
        )

    def _summarise(self, drafts: list[ResultDraft]) -> dict[str, Any]:
        counts = Counter(draft.status for draft in drafts)
        discrepant_drafts = [draft for draft in drafts if draft.status in DISCREPANCY_STATUSES]
        expected_total = sum((draft.expected_amount for draft in drafts), ZERO).quantize(Decimal("0.01"))
        received_total = sum((draft.received_amount for draft in drafts), ZERO).quantize(Decimal("0.01"))
        discrepancy_total = sum((absolute(draft.difference) for draft in discrepant_drafts), ZERO).quantize(
            Decimal("0.01")
        )
        return {
            "records_processed": len(drafts),
            "matched": counts.get(MATCHED, 0),
            "partially_matched": counts.get(PARTIALLY_MATCHED, 0),
            "unmatched": counts.get(UNMATCHED, 0) + counts.get(MISSING_SETTLEMENT, 0),
            "discrepant": len(discrepant_drafts),
            "expected_total": expected_total,
            "received_total": received_total,
            "discrepancy_total": discrepancy_total,
            "status_counts": dict(counts),
        }
