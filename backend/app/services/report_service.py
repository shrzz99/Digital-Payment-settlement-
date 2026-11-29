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

from ..models import DiscrepancyLog, ReconciliationResult, ReconciliationRun, Refund, Settlement
from ..schemas import ReportSummary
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
) -> list[ReconciliationResult]:
    run = _latest_run(db)
    if run is None:
        return []
    query = db.query(ReconciliationResult).filter(ReconciliationResult.run_id == run.id)
    if date_from:
        query = query.filter(ReconciliationResult.created_at >= date_from)
    if date_to:
        query = query.filter(ReconciliationResult.created_at <= date_to)
    if status and status.upper() != "ALL":
        query = query.filter(func.upper(ReconciliationResult.status) == status.upper())
    return query.order_by(ReconciliationResult.id).all()


def _date_filter(column: Any, query: Any, date_from: datetime | None, date_to: datetime | None) -> Any:
    if date_from:
        query = query.filter(column >= date_from)
    if date_to:
        query = query.filter(column <= date_to)
    return query


def get_summary(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    status: str | None = None,
) -> ReportSummary:
    results = _filtered_results(db, date_from, date_to, status)
    result_ids = [result.id for result in results]
    discrepancies: list[DiscrepancyLog] = []
    if result_ids:
        query = _date_filter(
            DiscrepancyLog.detected_at,
            db.query(DiscrepancyLog).filter(DiscrepancyLog.result_id.in_(result_ids)),
            date_from,
            date_to,
        )
        discrepancies = query.all()

    expected = sum((money(result.expected_amount) for result in results), ZERO)
    received = sum((money(result.received_amount) for result in results), ZERO)
    outstanding = sum(
        (absolute(result.difference) for result in results if result.status in DISCREPANCY_STATUSES),
        ZERO,
    )
    refund_query = _date_filter(
        Refund.refund_date,
        db.query(Refund).filter(func.upper(Refund.status) == "COMPLETED"),
        date_from,
        date_to,
    )
    refund_total = money(refund_query.with_entities(func.coalesce(func.sum(Refund.amount), 0)).scalar())
    settlement_query = _date_filter(
        Settlement.settlement_date,
        db.query(Settlement).filter(func.upper(Settlement.status) == "SETTLED"),
        date_from,
        date_to,
    )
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
) -> list[dict[str, Any]]:
    results = _filtered_results(db, date_from, date_to, status)

    if kind == "transaction":
        return [
            {
                "result_id": result.id,
                "transaction_id": result.transaction_id,
                "order_id": result.order_id or "",
                "gateway_reference_id": result.gateway_reference_id or "",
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
        logs = [
            log
            for log in db.query(DiscrepancyLog).order_by(DiscrepancyLog.detected_at.desc()).all()
            if not result_ids_filter(result_map, log)
        ]
        return [
            {
                "discrepancy_id": log.discrepancy_id,
                "transaction_reference": log.transaction_reference,
                "order_id": log.order_id or "",
                "discrepancy_type": log.discrepancy_type,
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
        settlements = _date_filter(
            Settlement.settlement_date,
            db.query(Settlement),
            date_from,
            date_to,
        ).order_by(Settlement.settlement_date).all()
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
            key = result.created_at.date()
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

    summary = get_summary(db, date_from, date_to, status)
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
