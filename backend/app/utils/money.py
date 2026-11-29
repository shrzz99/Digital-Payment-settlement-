"""Money helpers. Every financial value in this project is a Decimal."""

from __future__ import annotations

import json
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def money(value: object) -> Decimal:
    """Convert an arbitrary scalar to a quantised Decimal without float drift."""
    if value is None or value == "":
        return ZERO
    if isinstance(value, Decimal):
        result = value
    elif isinstance(value, bool):
        raise InvalidOperation("Boolean is not a monetary value")
    else:
        # str() avoids binary float representation entering the calculation.
        result = Decimal(str(value).strip().replace(",", ""))
    return result.quantize(CENT, rounding=ROUND_HALF_UP)


def add(*values: object) -> Decimal:
    total = ZERO
    for value in values:
        total += money(value)
    return total.quantize(CENT, rounding=ROUND_HALF_UP)


def subtract(left: object, right: object) -> Decimal:
    return (money(left) - money(right)).quantize(CENT, rounding=ROUND_HALF_UP)


def multiply(left: object, right: object) -> Decimal:
    return (money(left) * money(right)).quantize(CENT, rounding=ROUND_HALF_UP)


def absolute(value: object) -> Decimal:
    return abs(money(value))


def within_tolerance(left: object, right: object, tolerance: object = "0.01") -> bool:
    return absolute(subtract(left, right)) <= money(tolerance)


def json_safe(value: object) -> object:
    """Recursively convert Decimals/datetimes so details can be stored as JSON."""
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(key): json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [json_safe(item) for item in value]
    return value


def dumps(value: object) -> str:
    return json.dumps(json_safe(value), separators=(",", ":"))
