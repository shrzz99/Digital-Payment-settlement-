"""Pydantic request / response schemas."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .utils.money import money

T = TypeVar("T")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, protect_names=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    pages: int


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------


class UserCreate(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def normalise_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("A valid email address is required")
        return value


class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalise_email(cls, value: str) -> str:
        return value.strip().lower()


class UserOut(ORMModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------------------------------------------------------------------------
# Financial records
# ---------------------------------------------------------------------------


class MerchantOrderCreate(BaseModel):
    order_id: str = Field(min_length=1, max_length=80)
    customer_id: str = Field(min_length=1, max_length=80)
    order_date: datetime
    order_amount: Decimal
    payment_status: str = "PENDING"
    payment_method: str = "UPI"
    transaction_reference: str | None = None

    @field_validator("order_amount")
    @classmethod
    def clean_amount(cls, value: Decimal) -> Decimal:
        return money(value)

    @field_validator("payment_status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        return value.strip().upper()


class MerchantOrderOut(ORMModel):
    id: int
    order_id: str
    customer_id: str
    order_date: datetime
    order_amount: Decimal
    payment_status: str
    payment_method: str
    transaction_reference: str | None
    created_at: datetime
    updated_at: datetime


class PaymentCreate(BaseModel):
    transaction_id: str = Field(min_length=1, max_length=120)
    order_id: str = Field(min_length=1, max_length=80)
    gateway_reference_id: str = Field(min_length=1, max_length=120)
    amount: Decimal
    transaction_date: datetime
    status: str = "SUCCESS"
    attempt_number: int = Field(default=1, ge=1, le=99)
    gateway_name: str = "RazorPay"

    @field_validator("amount")
    @classmethod
    def clean_amount(cls, value: Decimal) -> Decimal:
        return money(value)

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        return value.strip().upper()


class PaymentOut(ORMModel):
    id: int
    transaction_id: str
    order_id: str
    gateway_reference_id: str
    amount: Decimal
    transaction_date: datetime
    status: str
    attempt_number: int
    gateway_name: str
    created_at: datetime
    updated_at: datetime


class RefundCreate(BaseModel):
    refund_id: str = Field(min_length=1, max_length=120)
    original_transaction_id: str = Field(min_length=1, max_length=120)
    order_id: str = Field(min_length=1, max_length=80)
    amount: Decimal
    refund_date: datetime
    status: str = "COMPLETED"
    refund_reference: str = Field(min_length=1, max_length=120)

    @field_validator("amount")
    @classmethod
    def clean_amount(cls, value: Decimal) -> Decimal:
        return money(value)

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        return value.strip().upper()


class RefundOut(ORMModel):
    id: int
    refund_id: str
    original_transaction_id: str
    order_id: str
    amount: Decimal
    refund_date: datetime
    status: str
    refund_reference: str
    created_at: datetime
    updated_at: datetime


class SettlementCreate(BaseModel):
    settlement_id: str = Field(min_length=1, max_length=120)
    gateway_reference_id: str = Field(min_length=1, max_length=120)
    bank_reference_id: str = Field(min_length=1, max_length=120)
    settlement_date: datetime
    gross_amount: Decimal
    processing_fee: Decimal = Decimal("0")
    tax_on_processing_fee: Decimal = Decimal("0")
    net_amount: Decimal
    status: str = "SETTLED"

    @field_validator("gross_amount", "processing_fee", "tax_on_processing_fee", "net_amount")
    @classmethod
    def clean_amount(cls, value: Decimal) -> Decimal:
        return money(value)

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        return value.strip().upper()


class SettlementOut(ORMModel):
    id: int
    settlement_id: str
    gateway_reference_id: str
    bank_reference_id: str
    settlement_date: datetime
    gross_amount: Decimal
    processing_fee: Decimal
    tax_on_processing_fee: Decimal
    net_amount: Decimal
    status: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# CSV import
# ---------------------------------------------------------------------------


class ImportErrorItem(BaseModel):
    row: int
    identifier: str = ""
    reason: str
    raw: dict[str, str] = Field(default_factory=dict)


class ImportSummary(BaseModel):
    dataset: str
    total_rows: int
    imported_rows: int
    rejected_rows: int
    duplicate_rows: int
    errors: list[ImportErrorItem]
    message: str


# ---------------------------------------------------------------------------
# Reconciliation
# ---------------------------------------------------------------------------


class ReconciliationRunOut(ORMModel):
    id: int
    run_id: str
    status: str
    started_at: datetime
    completed_at: datetime | None
    records_processed: int
    matched_count: int
    partially_matched_count: int
    unmatched_count: int
    discrepant_count: int
    expected_total: Decimal
    received_total: Decimal
    discrepancy_total: Decimal
    parameters: dict[str, Any]


class ReconciliationResultOut(ORMModel):
    id: int
    run_id: int
    transaction_id: str
    order_id: str | None
    gateway_reference_id: str | None
    expected_amount: Decimal
    received_amount: Decimal
    difference: Decimal
    status: str
    discrepancy_reason: str | None
    details: dict[str, Any]
    gateway_name: str | None = None
    business_date: datetime | None = None
    created_at: datetime


class ReconciliationSummary(BaseModel):
    run_id: str | None = None
    generated_at: datetime | None = None
    records_processed: int = 0
    matched: int = 0
    partially_matched: int = 0
    unmatched: int = 0
    discrepant: int = 0
    expected_total: Decimal = Decimal("0")
    received_total: Decimal = Decimal("0")
    discrepancy_total: Decimal = Decimal("0")
    status_counts: dict[str, int] = Field(default_factory=dict)


class DiscrepancyOut(ORMModel):
    id: int
    discrepancy_id: str
    result_id: int | None
    transaction_reference: str
    order_id: str | None
    expected_amount: Decimal
    received_amount: Decimal
    difference: Decimal
    discrepancy_type: str
    explanation: str
    investigation_status: str
    detected_at: datetime
    gateway_name: str | None = None
    business_date: datetime | None = None
    created_at: datetime


class DiscrepancyUpdate(BaseModel):
    investigation_status: str = Field(pattern="^(OPEN|IN_REVIEW|RESOLVED|IGNORED)$")


class RunResponse(BaseModel):
    run: ReconciliationRunOut
    summary: ReconciliationSummary


# ---------------------------------------------------------------------------
# Dashboard / reports
# ---------------------------------------------------------------------------


class DashboardSummary(BaseModel):
    total_transactions: int
    total_transaction_volume: Decimal
    successfully_reconciled: int
    unmatched_transactions: int
    total_discrepancy_amount: Decimal
    pending_settlements: int
    total_orders: int
    total_refunds: Decimal
    reconciliation_rate: Decimal
    latest_run_id: str | None


class DashboardCharts(BaseModel):
    payment_volume: list[dict[str, Any]]
    settlement_trends: list[dict[str, Any]]
    reconciliation_status: list[dict[str, Any]]
    payment_status_distribution: list[dict[str, Any]]


class RecentActivityItem(BaseModel):
    id: str
    type: str
    title: str
    subtitle: str
    amount: Decimal
    status: str
    timestamp: datetime


class RecentDiscrepancyItem(BaseModel):
    id: int
    discrepancy_id: str
    transaction_reference: str
    discrepancy_type: str
    difference: Decimal
    investigation_status: str
    detected_at: datetime


class DashboardActivity(BaseModel):
    recent_activity: list[RecentActivityItem]
    recent_discrepancies: list[RecentDiscrepancyItem]


class ReportSummary(BaseModel):
    total_transactions: int
    total_matched: int
    total_unmatched: int
    total_discrepancies: int
    total_expected_settlement: Decimal
    total_received_settlement: Decimal
    total_outstanding: Decimal
    total_refunds: Decimal
    total_processing_fees: Decimal


class SettingsOut(BaseModel):
    processing_fee_rate: Decimal
    fixed_fee: Decimal
    tax_rate: Decimal
    date_tolerance_days: int
    amount_tolerance: Decimal
    updated_at: datetime | None = None


class SettingsUpdate(BaseModel):
    processing_fee_rate: Decimal = Field(ge=0, le=1)
    fixed_fee: Decimal = Field(ge=0)
    tax_rate: Decimal = Field(ge=0, le=1)
    date_tolerance_days: int = Field(ge=0, le=90)
    amount_tolerance: Decimal = Field(ge=0, le=100)

    @field_validator("processing_fee_rate", "tax_rate")
    @classmethod
    def clean_rate(cls, value: Decimal) -> Decimal:
        # Rates need sub-cent precision (e.g. 1.8% = 0.018), never money quantisation.
        return value.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)

    @field_validator("fixed_fee", "amount_tolerance")
    @classmethod
    def clean_amount(cls, value: Decimal) -> Decimal:
        return money(value)


# ---------------------------------------------------------------------------
# Analytical layer (DEVL dashboard / reporting)
# ---------------------------------------------------------------------------


class SettlementAnalysisPoint(BaseModel):
    period: str
    label: str
    expected: float
    received: float
    difference: float
    shortfall_pct: float
    transactions: int


class SettlementAnalysis(BaseModel):
    granularity: str
    gateway: str | None = None
    run_id: str | None = None
    total_expected: float
    total_received: float
    total_difference: float
    shortfall_pct: float
    points: list[SettlementAnalysisPoint]


class GatewayPerformance(BaseModel):
    gateway: str
    transactions: int
    successful: int
    failed: int
    pending: int
    volume: float
    refund_amount: float
    reconciliation_rate: float
    discrepancy_count: int


class GatewayPerformanceReport(BaseModel):
    gateways: list[GatewayPerformance]


class DiscrepancyCategory(BaseModel):
    category: str
    count: int
    unique_transactions: int
    exposure: float
    open_count: int
    resolved_count: int


class DiscrepancyAnalysis(BaseModel):
    total_records: int
    total_exposure: float
    categories: list[DiscrepancyCategory]


class ReconciliationTrendPoint(BaseModel):
    period: str
    label: str
    processed: int
    matched: int
    partially_matched: int
    unmatched: int
    reconciliation_rate: float


class ReconciliationRunCompare(BaseModel):
    run_id: str
    started_at: datetime
    processed: int
    matched: int
    reconciliation_rate: float
    expected: float
    received: float
    discrepancy: float


class ReconciliationTrend(BaseModel):
    granularity: str
    run_id: str | None = None
    points: list[ReconciliationTrendPoint]
    runs: list[ReconciliationRunCompare]


class RefundPoint(BaseModel):
    period: str
    label: str
    count: int
    amount: float
    completed: int
    pending: int
    failed: int


class RefundAnalytics(BaseModel):
    total_refunds: int
    refund_amount: float
    completed: int
    pending: int
    failed: int
    refund_rate: float
    points: list[RefundPoint]


class AnalyticalDataModel(BaseModel):
    facts: list[str]
    dimensions: list[str]
    row_counts: dict[str, int]
    source_tables: list[str]
