"""Decimal-only settlement mathematics. No float ever touches a money value."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from ..utils.money import ZERO, money, subtract


@dataclass(frozen=True)
class FeeConfig:
    processing_fee_rate: Decimal = Decimal("0.018")
    fixed_fee: Decimal = Decimal("0.00")
    tax_rate: Decimal = Decimal("0.18")
    date_tolerance_days: int = 3
    amount_tolerance: Decimal = Decimal("0.01")

    @classmethod
    def from_dict(cls, values: dict[str, object]) -> "FeeConfig":
        return cls(
            processing_fee_rate=Decimal(str(values.get("processing_fee_rate", "0.018"))),
            fixed_fee=money(values.get("fixed_fee", "0.00")),
            tax_rate=Decimal(str(values.get("tax_rate", "0.18"))),
            date_tolerance_days=int(values.get("date_tolerance_days", 3)),
            amount_tolerance=money(values.get("amount_tolerance", "0.01")),
        )

    def as_dict(self) -> dict[str, object]:
        return {
            "processing_fee_rate": str(self.processing_fee_rate),
            "fixed_fee": str(self.fixed_fee),
            "tax_rate": str(self.tax_rate),
            "date_tolerance_days": self.date_tolerance_days,
            "amount_tolerance": str(self.amount_tolerance),
        }


@dataclass(frozen=True)
class FeeBreakdown:
    captured: Decimal
    refunds: Decimal
    expected_fee: Decimal
    expected_tax: Decimal
    expected_net: Decimal
    actual_gross: Decimal = ZERO
    actual_fee: Decimal = ZERO
    actual_tax: Decimal = ZERO
    actual_net: Decimal = ZERO


def calculate_fees(captured: Decimal | str, config: FeeConfig) -> tuple[Decimal, Decimal]:
    """Return (processing fee, tax on fee) for a captured amount."""
    base = money(captured)
    if base <= ZERO:
        return ZERO, ZERO
    # Rates are Decimal fractions, not money values: never quantise them to cents.
    fee = ((base * config.processing_fee_rate) + config.fixed_fee).quantize(Decimal("0.01"))
    tax = (fee * config.tax_rate).quantize(Decimal("0.01"))
    return fee, tax


def calculate_expected_net(
    captured: Decimal | str,
    refunds: Decimal | str,
    config: FeeConfig,
) -> FeeBreakdown:
    """Expected net = captured - refunds - processing fee - tax on fee.

    Fees are charged on the retained (captured minus refunded) amount, so a full
    refund correctly produces a zero expected settlement.
    """
    captured_dec = money(captured)
    refunds_dec = money(refunds)
    fee_base = captured_dec - refunds_dec
    if fee_base < ZERO:
        fee_base = ZERO
    fee, tax = calculate_fees(fee_base, config)
    expected = subtract(fee_base, fee) - tax
    if expected < ZERO:
        expected = ZERO
    return FeeBreakdown(
        captured=captured_dec,
        refunds=refunds_dec,
        expected_fee=fee,
        expected_tax=tax,
        expected_net=expected.quantize(Decimal("0.01")),
    )


def aggregate_settlements(settlements: list[object]) -> tuple[Decimal, Decimal, Decimal, Decimal]:
    """Return (gross, fee, tax, net) aggregated from settlement rows."""
    gross = fee = tax = net = ZERO
    for settlement in settlements:
        gross += money(settlement.gross_amount)
        fee += money(settlement.processing_fee)
        tax += money(settlement.tax_on_processing_fee)
        net += money(settlement.net_amount)
    return (
        gross.quantize(Decimal("0.01")),
        fee.quantize(Decimal("0.01")),
        tax.quantize(Decimal("0.01")),
        net.quantize(Decimal("0.01")),
    )
