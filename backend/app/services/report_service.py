"""Financial report aggregation plus CSV and PDF renderers."""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import DiscrepancyLog, PaymentTransaction, ReconciliationResult, ReconciliationRun, Refund, Settlement
from ..schemas import ReportSummary
from ..services import analytics_service
from ..utils.money import ZERO, absolute, json_safe, money

DISCREPANCY_STATUSES = {
    "PARTIALLY_MATCHED",
    "AMOUNT_MISMATCH",
    "UNMATCHED",
    "DUPLICATE",
    "REFUND_MISMATCH",
    "MISSING_SETTLEMENT",
}


def _latest_run(db: Session) -> ReconciliationRun | None:
    return db.query(ReconciliationRun).order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc()).first()


def _filtered_results(
    db: Session,
    date_from: datetime | None,
    date_to: datetime | None,
    status: str | None,
    gateway: str | None = None,
) -> list[ReconciliationResult]:
    run = _latest_run(db)
    if run is None:
        return []
    query = db.query(ReconciliationResult).filter(ReconciliationResult.run_id == run.id)
    business_date = func.coalesce(ReconciliationResult.business_date, ReconciliationResult.created_at)
    query = _date_filter(business_date, query, date_from, date_to)
    query = _gateway_filter(query, ReconciliationResult.gateway_name, gateway)
    if status and status.upper() != "ALL":
        query = query.filter(func.upper(ReconciliationResult.status) == status.upper())
    return query.order_by(ReconciliationResult.id).all()


def _date_filter(column: Any, query: Any, date_from: datetime | None, date_to: datetime | None) -> Any:
    if date_from:
        query = query.filter(column >= date_from)
    if date_to:
        query = query.filter(column <= date_to)
    return query


def _gateway_filter(query: Any, column: Any, gateway: str | None) -> Any:
    if gateway:
        query = query.filter(func.lower(func.coalesce(column, "Unknown")) == gateway.strip().lower())
    return query


def _gateway_payment_keys(db: Session, gateway: str | None) -> tuple[set[str], set[str]]:
    query = db.query(PaymentTransaction)
    query = _gateway_filter(query, PaymentTransaction.gateway_name, gateway)
    rows = query.all()
    return (
        {row.transaction_id for row in rows},
        {row.gateway_reference_id for row in rows if row.gateway_reference_id},
    )


def _money_string(value: object) -> str:
    return str(money(Decimal(str(value or 0)).quantize(Decimal("0.01"))))


def get_summary(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
) -> ReportSummary:
    results = _filtered_results(db, date_from, date_to, status, gateway)
    result_ids = [result.id for result in results]
    discrepancies: list[DiscrepancyLog] = []
    if result_ids:
        query = _date_filter(
            func.coalesce(DiscrepancyLog.business_date, DiscrepancyLog.detected_at),
            db.query(DiscrepancyLog).filter(DiscrepancyLog.result_id.in_(result_ids)),
            date_from,
            date_to,
        )
        query = _gateway_filter(query, DiscrepancyLog.gateway_name, gateway)
        discrepancies = query.all()

    expected = sum((money(result.expected_amount) for result in results), ZERO)
    received = sum((money(result.received_amount) for result in results), ZERO)
    outstanding = sum(
        (absolute(result.difference) for result in results if result.status in DISCREPANCY_STATUSES),
        ZERO,
    )
    payment_ids, gateway_refs = _gateway_payment_keys(db, gateway)
    refund_query = _date_filter(
        Refund.refund_date,
        db.query(Refund).filter(func.upper(Refund.status) == "COMPLETED"),
        date_from,
        date_to,
    )
    if gateway:
        refund_query = refund_query.filter(Refund.original_transaction_id.in_(payment_ids))
    refund_total = money(refund_query.with_entities(func.coalesce(func.sum(Refund.amount), 0)).scalar())
    settlement_query = _date_filter(
        Settlement.settlement_date,
        db.query(Settlement).filter(func.upper(Settlement.status) == "SETTLED"),
        date_from,
        date_to,
    )
    if gateway:
        settlement_query = settlement_query.filter(Settlement.gateway_reference_id.in_(gateway_refs))
    fee_total = money(settlement_query.with_entities(func.coalesce(func.sum(Settlement.processing_fee), 0)).scalar())

    matched = sum(1 for result in results if result.status == "MATCHED")
    unmatched = sum(1 for result in results if result.status in {"UNMATCHED", "MISSING_SETTLEMENT"})

    return ReportSummary(
        total_transactions=len(results),
        total_matched=matched,
        total_unmatched=unmatched,
        total_discrepancies=len(discrepancies),
        total_expected_settlement=expected.quantize(Decimal("0.01")),
        total_received_settlement=received.quantize(Decimal("0.01")),
        total_outstanding=outstanding.quantize(Decimal("0.01")),
        total_refunds=refund_total,
        total_processing_fees=fee_total,
    )


def get_rows(
    db: Session,
    kind: str,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
    gateway: str | None = None,
) -> list[dict[str, Any]]:
    results = _filtered_results(db, date_from, date_to, status, gateway)

    if kind == "transaction":
        return [
            {
                "result_id": result.id,
                "transaction_id": result.transaction_id,
                "order_id": result.order_id or "",
                "gateway_reference_id": result.gateway_reference_id or "",
                "gateway_name": result.gateway_name or "Unknown",
                "status": result.status,
                "expected_amount": str(money(result.expected_amount)),
                "received_amount": str(money(result.received_amount)),
                "difference": str(money(result.difference)),
                "reason": result.discrepancy_reason or "",
                "generated_at": result.created_at.isoformat(),
            }
            for result in results
        ]

    if kind == "discrepancy":
        result_map = {result.id: result for result in results}
        log_query = _date_filter(
            func.coalesce(DiscrepancyLog.business_date, DiscrepancyLog.detected_at),
            db.query(DiscrepancyLog),
            date_from,
            date_to,
        )
        log_query = _gateway_filter(log_query, DiscrepancyLog.gateway_name, gateway)
        logs = [
            log
            for log in log_query.order_by(DiscrepancyLog.detected_at.desc()).all()
            if not result_ids_filter(result_map, log)
        ]
        return [
            {
                "discrepancy_id": log.discrepancy_id,
                "transaction_reference": log.transaction_reference,
                "order_id": log.order_id or "",
                "discrepancy_type": log.discrepancy_type,
                "gateway_name": log.gateway_name or "Unknown",
                "expected_amount": str(money(log.expected_amount)),
                "received_amount": str(money(log.received_amount)),
                "difference": str(money(log.difference)),
                "explanation": log.explanation,
                "investigation_status": log.investigation_status,
                "detected_at": log.detected_at.isoformat(),
            }
            for log in logs
        ]

    if kind == "settlement":
        _, gateway_refs = _gateway_payment_keys(db, gateway)
        settlement_query = _date_filter(
            Settlement.settlement_date,
            db.query(Settlement),
            date_from,
            date_to,
        )
        if gateway:
            settlement_query = settlement_query.filter(Settlement.gateway_reference_id.in_(gateway_refs))
        settlements = settlement_query.order_by(Settlement.settlement_date).all()
        return [
            {
                "settlement_id": settlement.settlement_id,
                "gateway_reference_id": settlement.gateway_reference_id,
                "bank_reference_id": settlement.bank_reference_id,
                "settlement_date": settlement.settlement_date.isoformat(),
                "gross_amount": str(money(settlement.gross_amount)),
                "processing_fee": str(money(settlement.processing_fee)),
                "tax": str(money(settlement.tax_on_processing_fee)),
                "net_amount": str(money(settlement.net_amount)),
                "status": settlement.status,
            }
            for settlement in settlements
        ]

    if kind == "date":
        grouped: dict[date, dict[str, Any]] = defaultdict(
            lambda: {"transactions": 0, "expected": ZERO, "received": ZERO, "discrepancies": 0}
        )
        for result in results:
            business_date = result.business_date or result.created_at
            key = business_date.date()
            grouped[key]["transactions"] += 1
            grouped[key]["expected"] += money(result.expected_amount)
            grouped[key]["received"] += money(result.received_amount)
            if result.status in DISCREPANCY_STATUSES:
                grouped[key]["discrepancies"] += 1
        return [
            {
                "date": day.isoformat(),
                "transactions": values["transactions"],
                "expected_amount": str(values["expected"].quantize(Decimal("0.01"))),
                "received_amount": str(values["received"].quantize(Decimal("0.01"))),
                "discrepancies": values["discrepancies"],
            }
            for day, values in sorted(grouped.items())
        ]

    if kind == "gateway":
        data = analytics_service.gateway_performance(db, date_from, date_to, gateway)
        return [
            {
                "gateway": row["gateway"],
                "transactions": row["transactions"],
                "successful": row["successful"],
                "failed": row["failed"],
                "pending": row["pending"],
                "captured_volume": _money_string(row["volume"]),
                "completed_refund_amount": _money_string(row["refund_amount"]),
                "reconciliation_rate_pct": row["reconciliation_rate"],
                "discrepancy_count": row["discrepancy_count"],
            }
            for row in data["gateways"]
        ]

    if kind == "discrepancy_analysis":
        data = analytics_service.discrepancy_analysis(db, date_from, date_to, status, gateway)
        return [
            {
                "category": row["category"],
                "records": row["count"],
                "unique_transactions": row["unique_transactions"],
                "open_logs": row["open_count"],
                "resolved_logs": row["resolved_count"],
                "exposure_amount": _money_string(row["exposure"]),
            }
            for row in data["categories"]
        ]

    if kind == "refund":
        data = analytics_service.refund_analytics(db, date_from, date_to, gateway)
        return [
            {
                "period": row["period"],
                "label": row["label"],
                "count": row["count"],
                "completed_refund_amount": _money_string(row["amount"]),
                "completed_count": row["completed"],
                "pending_count": row["pending"],
                "failed_count": row["failed"],
            }
            for row in data["points"]
        ]

    if kind == "reconciliation_history":
        data = analytics_service.reconciliation_trend(db, date_from, date_to, "day", None, gateway)
        return [
            {
                "run_id": row["run_id"],
                "started_at": row["started_at"].isoformat() if isinstance(row["started_at"], datetime) else str(row["started_at"]),
                "processed": row["processed"],
                "matched": row["matched"],
                "reconciliation_rate_pct": row["reconciliation_rate"],
                "expected_settlement": _money_string(row["expected"]),
                "received_settlement": _money_string(row["received"]),
                "discrepancy_amount": _money_string(row["discrepancy"]),
            }
            for row in data["runs"]
        ]

    summary = get_summary(db, date_from, date_to, status, gateway)
    labels = {
        "total_transactions": "Total transactions processed",
        "total_matched": "Successfully matched",
        "total_unmatched": "Unmatched transactions",
        "total_discrepancies": "Discrepancies detected",
        "total_expected_settlement": "Expected settlement amount",
        "total_received_settlement": "Received settlement amount",
        "total_outstanding": "Outstanding amount",
        "total_refunds": "Total refunds",
        "total_processing_fees": "Total processing fees",
    }
    return [
        {"metric": label, "value": str(getattr(summary, key))}
        for key, label in labels.items()
    ]


def result_ids_filter(result_map: dict[int, ReconciliationResult], log: DiscrepancyLog) -> bool:
    """Return True when a discrepancy should be excluded by the result filter."""
    if log.result_id is None:
        return False
    return log.result_id not in result_map


def to_csv(rows: list[dict[str, Any]]) -> str:
    buffer = io.StringIO()
    fieldnames = list(dict.fromkeys(key for row in rows for key in row.keys())) or ["metric", "value"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow(json_safe(row))
    return buffer.getvalue()


def to_pdf(rows: list[dict[str, Any]], kind: str, summary: ReportSummary) -> bytes:
    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=16 * mm,
        leftMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="Settlement Reconciliation Report",
    )
    styles = getSampleStyleSheet()
    heading = ParagraphStyle(
        "ReportHeading",
        parent=styles["Heading1"],
        fontSize=17,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    subheading = ParagraphStyle(
        "ReportSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#64748B"),
        spaceAfter=12,
    )
    right = ParagraphStyle("RightCell", parent=styles["Normal"], fontSize=8, alignment=TA_RIGHT)

    story: list[Any] = [
        Paragraph("Settlement Reconciliation Report", heading),
        Paragraph(
            f"Report type: {kind.replace('_', ' ').title()} &nbsp;|&nbsp; "
            f"Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')} &nbsp;|&nbsp; "
            f"Records: {summary.total_transactions}",
            subheading,
        ),
    ]

    if rows:
        headers = list(rows[0].keys())
        header_row = [Paragraph(f"<b>{name.replace('_', ' ').title()}</b>", right) for name in headers]
        data = [header_row]
        for row in rows[:120]:
            data.append([Paragraph(str(row.get(name, "")), right) for name in headers])

        table = Table(data, repeatRows=1, hAlign="LEFT", colWidths=[(170 * mm) / len(headers)] * len(headers))
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(table)
        if len(rows) > 120:
            story.append(Spacer(1, 6))
            story.append(Paragraph(f"Showing first 120 of {len(rows)} rows in this PDF.", subheading))
    else:
        story.append(Paragraph("No records match the selected filters.", styles["Normal"]))

    document.build(story)
    return buffer.getvalue()
