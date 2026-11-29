"""Normalised SQLAlchemy models.

Numeric(18, 2) keeps monetary values as Decimal end-to-end. The schema uses only
portable SQLAlchemy types so it runs on SQLite locally and PostgreSQL in deployment.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="FINANCE_ANALYST", nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)


class MerchantOrder(TimestampMixin, Base):
    __tablename__ = "merchant_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    customer_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    order_date: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    order_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    payment_status: Mapped[str] = mapped_column(String(30), index=True, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(40), nullable=False)
    transaction_reference: Mapped[str] = mapped_column(String(120), index=True, nullable=True)

    payments: Mapped[list["PaymentTransaction"]] = relationship(back_populates="order", cascade="all, delete-orphan")
    refunds: Mapped[list["Refund"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class PaymentTransaction(TimestampMixin, Base):
    __tablename__ = "payment_transactions"
    __table_args__ = (
        Index("ix_payment_order_status", "order_id", "status"),
        Index("ix_payment_date_status", "transaction_date", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    transaction_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    order_id: Mapped[str] = mapped_column(
        String(80), ForeignKey("merchant_orders.order_id", ondelete="CASCADE"), index=True, nullable=False
    )
    gateway_reference_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    transaction_date: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), index=True, nullable=False)
    attempt_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    gateway_name: Mapped[str] = mapped_column(String(80), default="RazorPay", nullable=False)

    order: Mapped[MerchantOrder] = relationship(back_populates="payments")


class Refund(TimestampMixin, Base):
    __tablename__ = "refunds"
    __table_args__ = (Index("ix_refund_order_status", "order_id", "status"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    refund_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    original_transaction_id: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    order_id: Mapped[str] = mapped_column(
        String(80), ForeignKey("merchant_orders.order_id", ondelete="CASCADE"), index=True, nullable=False
    )
    amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    refund_date: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), index=True, nullable=False)
    refund_reference: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)

    order: Mapped[MerchantOrder] = relationship(back_populates="refunds")


class Settlement(TimestampMixin, Base):
    __tablename__ = "settlements"
    __table_args__ = (Index("ix_settlement_gateway_status", "gateway_reference_id", "status"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    settlement_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    gateway_reference_id: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    bank_reference_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    settlement_date: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    gross_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    processing_fee: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    tax_on_processing_fee: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    net_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(30), index=True, nullable=False)


class ReconciliationRun(TimestampMixin, Base):
    __tablename__ = "reconciliation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    run_id: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="RUNNING", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    records_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    matched_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    partially_matched_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    unmatched_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    discrepant_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expected_total: Mapped[Any] = mapped_column(Numeric(18, 2), default=0, nullable=False)
    received_total: Mapped[Any] = mapped_column(Numeric(18, 2), default=0, nullable=False)
    discrepancy_total: Mapped[Any] = mapped_column(Numeric(18, 2), default=0, nullable=False)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    results: Mapped[list["ReconciliationResult"]] = relationship(
        back_populates="run", cascade="all, delete-orphan", order_by="ReconciliationResult.id"
    )


class ReconciliationResult(TimestampMixin, Base):
    __tablename__ = "reconciliation_results"
    __table_args__ = (
        UniqueConstraint("run_id", "transaction_id", name="uq_result_run_transaction"),
        Index("ix_result_run_status", "run_id", "status"),
        Index("ix_result_order", "order_id"),
        Index("ix_result_gateway_date", "gateway_name", "business_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    run_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("reconciliation_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    transaction_id: Mapped[str] = mapped_column(String(160), nullable=False)
    order_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    gateway_reference_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    expected_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    received_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    difference: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    discrepancy_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    # Denormalised analytical keys. They are populated by the engine and backfilled
    # for historical rows so the reporting layer never has to parse the details JSON.
    gateway_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    business_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    run: Mapped[ReconciliationRun] = relationship(back_populates="results")
    discrepancies: Mapped[list["DiscrepancyLog"]] = relationship(back_populates="result", cascade="all, delete-orphan")


class DiscrepancyLog(TimestampMixin, Base):
    __tablename__ = "discrepancy_logs"
    __table_args__ = (
        Index("ix_discrepancy_status_date", "investigation_status", "detected_at"),
        Index("ix_discrepancy_gateway_type", "gateway_name", "discrepancy_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    discrepancy_id: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    result_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("reconciliation_results.id", ondelete="SET NULL"), nullable=True
    )
    transaction_reference: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    order_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    expected_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    received_amount: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    difference: Mapped[Any] = mapped_column(Numeric(18, 2), nullable=False)
    discrepancy_type: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    investigation_status: Mapped[str] = mapped_column(String(30), default="OPEN", index=True, nullable=False)
    detected_at: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    gateway_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    business_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    result: Mapped[ReconciliationResult | None] = relationship(back_populates="discrepancies")


class AppSetting(TimestampMixin, Base):
    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    key: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    value: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
