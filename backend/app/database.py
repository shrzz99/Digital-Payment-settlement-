"""Database engine, session factory, declarative base and analytical layer setup."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

_is_sqlite = DATABASE_URL.startswith("sqlite")

_engine_kwargs: dict[str, object] = {"pool_pre_ping": True}
if _is_sqlite:
    _engine_kwargs["connect_args"] = {"check_same_thread": False}

engine = create_engine(DATABASE_URL, **_engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Shared declarative base for all ORM models."""


def get_db() -> Iterator[sessionmaker]:
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Analytical layer
# ---------------------------------------------------------------------------
# The operational tables stay untouched. These additive columns carry the
# analytical keys onto each reconciliation fact row, and the SQL views below
# expose a stable fact/dimension surface for reporting and the DEVL walkthrough.

ANALYTICAL_COLUMNS = {
    "reconciliation_results": {
        "gateway_name": "VARCHAR(80)",
        "business_date": "TIMESTAMP",
    },
    "discrepancy_logs": {
        "gateway_name": "VARCHAR(80)",
        "business_date": "TIMESTAMP",
    },
}

ANALYTICAL_INDEXES = [
    "CREATE INDEX IF NOT EXISTS ix_result_gateway_date ON reconciliation_results (gateway_name, business_date)",
    "CREATE INDEX IF NOT EXISTS ix_discrepancy_gateway_type ON discrepancy_logs (gateway_name, discrepancy_type)",
]

ANALYTICAL_VIEWS = {
    "dim_gateway": """
        SELECT gateway_name, COUNT(*) AS transaction_count
        FROM payment_transactions
        GROUP BY gateway_name
    """,
    "dim_status": """
        SELECT 'PAYMENT' AS domain, status AS status FROM payment_transactions
        UNION SELECT 'ORDER' AS domain, payment_status AS status FROM merchant_orders
        UNION SELECT 'SETTLEMENT' AS domain, status AS status FROM settlements
        UNION SELECT 'RECONCILIATION' AS domain, status AS status FROM reconciliation_results
    """,
    "dim_discrepancy": """
        SELECT discrepancy_type,
               COUNT(*) AS log_count,
               SUM(ABS(difference)) AS exposure
        FROM discrepancy_logs
        GROUP BY discrepancy_type
    """,
    "fact_orders": """
        SELECT order_id, customer_id, order_date, order_amount,
               payment_status, payment_method, transaction_reference
        FROM merchant_orders
    """,
    "fact_payments": """
        SELECT transaction_id, order_id, gateway_reference_id, gateway_name,
               amount, transaction_date, status, attempt_number
        FROM payment_transactions
    """,
    "fact_refunds": """
        SELECT refund_id, original_transaction_id, order_id, amount,
               refund_date, status, refund_reference
        FROM refunds
    """,
    "fact_settlements": """
        SELECT settlement_id, gateway_reference_id, bank_reference_id,
               settlement_date, gross_amount, processing_fee,
               tax_on_processing_fee, net_amount, status
        FROM settlements
    """,
    "fact_reconciliation": """
        SELECT r.run_id, r.transaction_id, r.order_id, r.gateway_reference_id,
               r.gateway_name, r.business_date, r.expected_amount,
               r.received_amount, r.difference, r.status
        FROM reconciliation_results r
    """,
}


def _ensure_analytical_columns() -> None:
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    for table, columns in ANALYTICAL_COLUMNS.items():
        if table not in existing_tables:
            continue
        present = {column["name"] for column in inspector.get_columns(table)}
        for column, column_type in columns.items():
            if column not in present:
                with engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {column_type}"))
    for statement in ANALYTICAL_INDEXES:
        try:
            with engine.begin() as connection:
                connection.execute(text(statement))
        except Exception:
            # Index creation is an optimisation; never block startup on it.
            pass


def _create_analytical_views() -> None:
    inspector = inspect(engine)
    existing = set(inspector.get_view_names())
    for name, definition in ANALYTICAL_VIEWS.items():
        with engine.begin() as connection:
            if name in existing:
                connection.execute(text(f"DROP VIEW IF EXISTS {name}"))
            connection.execute(text(f"CREATE VIEW {name} AS {definition}"))


def _backfill_analytical_keys() -> None:
    """Populate gateway/date keys on historical results and discrepancy logs."""
    from .models import (
        DiscrepancyLog,
        MerchantOrder,
        PaymentTransaction,
        ReconciliationResult,
        Refund,
    )

    session = SessionLocal()
    try:
        payments = session.query(PaymentTransaction).all()
        payment_by_id = {payment.transaction_id: payment for payment in payments}
        payments_by_order: dict[str, list[PaymentTransaction]] = {}
        for payment in payments:
            payments_by_order.setdefault(payment.order_id, []).append(payment)
        orders = {order.order_id: order for order in session.query(MerchantOrder).all()}
        refunds = {refund.refund_id: refund for refund in session.query(Refund).all()}

        results = (
            session.query(ReconciliationResult)
            .filter(ReconciliationResult.business_date.is_(None))
            .all()
        )
        for result in results:
            payment = payment_by_id.get(result.transaction_id)
            order = orders.get(result.order_id) if result.order_id else None
            refund = None
            if result.transaction_id.startswith("REFUND-"):
                refund = refunds.get(result.transaction_id.removeprefix("REFUND-"))
            if payment:
                gateway = payment.gateway_name
                business_date = payment.transaction_date
            elif order:
                gateway = payments_by_order.get(order.order_id, [None])[0]
                gateway = gateway.gateway_name if gateway else "Unknown"
                business_date = order.order_date
            elif refund:
                gateway = "Unknown"
                business_date = refund.refund_date
            else:
                gateway = "Unknown"
                business_date = result.created_at
            result.gateway_name = gateway or "Unknown"
            result.business_date = business_date

        result_keys = {result.id: result for result in session.query(ReconciliationResult).all()}
        for log in session.query(DiscrepancyLog).filter(DiscrepancyLog.business_date.is_(None)).all():
            result = result_keys.get(log.result_id) if log.result_id else None
            payment = payment_by_id.get(log.transaction_reference)
            if result:
                log.gateway_name = result.gateway_name
                log.business_date = result.business_date
            elif payment:
                log.gateway_name = payment.gateway_name
                log.business_date = payment.transaction_date
            else:
                log.gateway_name = "Unknown"
                log.business_date = log.detected_at
        session.commit()
    finally:
        session.close()


def init_db() -> None:
    """Create tables, upgrade the analytical layer and refresh reporting views."""
    Base.metadata.create_all(bind=engine)
    _ensure_analytical_columns()
    _backfill_analytical_keys()
    _create_analytical_views()
