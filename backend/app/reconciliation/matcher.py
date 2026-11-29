"""Reference-first settlement matching with tightly constrained fallbacks."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal

from .calculator import FeeConfig, aggregate_settlements
from ..utils.money import money, within_tolerance


@dataclass
class MatchDecision:
    settlements: list[object] = field(default_factory=list)
    strategy: str = "NONE"
    confidence: str = "NONE"
    notes: list[str] = field(default_factory=list)

    @property
    def matched(self) -> bool:
        return bool(self.settlements)


def _date_gap(left: datetime, right: datetime) -> int:
    return abs((left - right).days)


def _group_by_reference(settlements: list[object]) -> dict[str, list[object]]:
    groups: dict[str, list[object]] = {}
    for settlement in settlements:
        groups.setdefault(str(settlement.gateway_reference_id).strip().upper(), []).append(settlement)
    for group in groups.values():
        group.sort(key=lambda item: (item.settlement_date, item.id))
    return groups


def _group_valid_by_date(group: list[object], payment_date: datetime, tolerance_days: int) -> bool:
    return all(_date_gap(item.settlement_date, payment_date) <= tolerance_days for item in group)


def match_settlements(
    payment: object,
    order: object | None,
    expected_net: Decimal,
    available_settlements: list[object],
    config: FeeConfig,
) -> MatchDecision:
    """Select exactly one settlement group for a successful payment.

    Order of precedence:
      1. exact gateway reference
      2. order-id reference (validated by amount and date)
      3. amount + date fallback (only when a single group qualifies)

    Amount equality alone is never sufficient for a match.
    """
    groups = _group_by_reference(available_settlements)
    decision = MatchDecision()

    # 1. Exact gateway reference — strongest signal, split settlements included.
    gateway_ref = str(payment.gateway_reference_id).strip().upper()
    if gateway_ref in groups:
        decision.settlements = groups[gateway_ref]
        decision.strategy = "EXACT_REFERENCE"
        decision.confidence = "HIGH"
        decision.notes.append("Matched using exact gateway reference; all split legs included.")
        return decision

    # 2. Order-id reference embedded in settlement reference.
    order_refs: set[str] = set()
    if order is not None:
        order_refs.add(str(order.order_id).strip().upper())
        if order.transaction_reference:
            order_refs.add(str(order.transaction_reference).strip().upper())

    order_candidates: list[tuple[str, list[object]]] = []
    for reference, group in groups.items():
        if any(ref and ref in reference for ref in order_refs):
            gross, _fee, _tax, net = aggregate_settlements(group)
            if within_tolerance(net, expected_net, config.amount_tolerance) and _group_valid_by_date(
                group, payment.transaction_date, config.date_tolerance_days
            ):
                order_candidates.append((reference, group))

    if len(order_candidates) == 1:
        decision.settlements = order_candidates[0][1]
        decision.strategy = "ORDER_REFERENCE"
        decision.confidence = "MEDIUM"
        decision.notes.append("Matched using order reference with amount and date validation.")
        return decision
    if len(order_candidates) > 1:
        decision.notes.append("Order-reference matching was ambiguous; no settlement assigned automatically.")

    # 3. Amount + date fallback — deliberately conservative.
    fallback_candidates: list[tuple[str, list[object]]] = []
    for reference, group in groups.items():
        _gross, _fee, _tax, net = aggregate_settlements(group)
        if within_tolerance(net, expected_net, config.amount_tolerance) and _group_valid_by_date(
            group, payment.transaction_date, config.date_tolerance_days
        ):
            fallback_candidates.append((reference, group))

    if len(fallback_candidates) == 1 and not order_candidates:
        decision.settlements = fallback_candidates[0][1]
        decision.strategy = "AMOUNT_DATE_FALLBACK"
        decision.confidence = "LOW"
        decision.notes.append(
            "Matched by amount and date because reference IDs were inconsistent; manual review advised."
        )
        return decision
    if len(fallback_candidates) > 1:
        decision.notes.append("Amount/date fallback produced multiple candidates; no automatic match applied.")
    elif not fallback_candidates and not order_candidates:
        decision.notes.append("No settlement satisfied the configured matching rules.")

    decision.strategy = "NONE"
    return decision
