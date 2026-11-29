"""Query helpers for reconciliation results and discrepancy logs."""

from __future__ import annotations

from collections import Counter
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import DiscrepancyLog, ReconciliationResult, ReconciliationRun
from ..schemas import DiscrepancyOut, ReconciliationRunOut, ReconciliationSummary


def latest_run(db: Session) -> ReconciliationRun | None:
    return db.query(ReconciliationRun).order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc()).first()


def status_counts(db: Session, run: ReconciliationRun) -> dict[str, int]:
    rows = (
        db.query(ReconciliationResult.status, func.count(ReconciliationResult.id))
        .filter(ReconciliationResult.run_id == run.id)
        .group_by(ReconciliationResult.status)
        .all()
    )
    return {row[0]: int(row[1]) for row in rows}


def summary_for_run(db: Session, run: ReconciliationRun | None) -> ReconciliationSummary:
    if run is None:
        return ReconciliationSummary()
    return ReconciliationSummary(
        run_id=run.run_id,
        generated_at=run.completed_at or run.started_at,
        records_processed=run.records_processed,
        matched=run.matched_count,
        partially_matched=run.partially_matched_count,
        unmatched=run.unmatched_count,
        discrepant=run.discrepant_count,
        expected_total=run.expected_total,
        received_total=run.received_total,
        discrepancy_total=run.discrepancy_total,
        status_counts=status_counts(db, run),
    )


def discrepancies_for_result(db: Session, result_id: int) -> list[dict[str, Any]]:
    logs = (
        db.query(DiscrepancyLog)
        .filter(DiscrepancyLog.result_id == result_id)
        .order_by(DiscrepancyLog.id)
        .all()
    )
    return [DiscrepancyOut.model_validate(log).model_dump(mode="json") for log in logs]


def get_run(db: Session, run_id: str | None) -> ReconciliationRun | None:
    if run_id and run_id.upper() != "LATEST":
        run = db.query(ReconciliationRun).filter(ReconciliationRun.run_id == run_id).first()
        if not run:
            raise HTTPException(status_code=404, detail=f"Reconciliation run {run_id} was not found.")
        return run
    return latest_run(db)


def run_history(db: Session, limit: int = 20) -> list[ReconciliationRunOut]:
    runs = (
        db.query(ReconciliationRun)
        .order_by(ReconciliationRun.started_at.desc(), ReconciliationRun.id.desc())
        .limit(limit)
        .all()
    )
    return [ReconciliationRunOut.model_validate(run) for run in runs]
