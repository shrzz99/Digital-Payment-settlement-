# Database Schema

## Design principles

- **Normalised source data:** orders, payments, refunds and settlements live in separate tables linked by business keys.
- **Decimal money:** every monetary column uses `Numeric(18, 2)`. Python reads/writes `Decimal`, never `float`.
- **Traceable output:** a reconciliation run owns its results; each result owns its discrepancy logs.
- **Portable types:** no SQLite-only column types, so the same models work on PostgreSQL.

## Tables

### Source data

| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `users` | `id`, `email`, `full_name`, `hashed_password`, `role`, `is_active` | unique `email` |
| `merchant_orders` | `id`, `order_id`, `customer_id`, `order_date`, `order_amount`, `payment_status`, `payment_method`, `transaction_reference` | unique `order_id`; indexes on customer, date, status, reference |
| `payment_transactions` | `id`, `transaction_id`, `order_id`, `gateway_reference_id`, `amount`, `transaction_date`, `status`, `attempt_number`, `gateway_name` | unique `transaction_id`, unique `gateway_reference_id`; FK `order_id`; composite indexes `(order_id, status)`, `(transaction_date, status)` |
| `refunds` | `id`, `refund_id`, `original_transaction_id`, `order_id`, `amount`, `refund_date`, `status`, `refund_reference` | unique `refund_id`, unique `refund_reference`; FK `order_id`; index `(order_id, status)` |
| `settlements` | `id`, `settlement_id`, `gateway_reference_id`, `bank_reference_id`, `settlement_date`, `gross_amount`, `processing_fee`, `tax_on_processing_fee`, `net_amount`, `status` | unique `settlement_id`, unique `bank_reference_id`; index `(gateway_reference_id, status)` |

`settlements.gateway_reference_id` is intentionally **not unique**: multiple rows with the same reference represent the legs of a split settlement.

### Reconciliation output

| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `reconciliation_runs` | `id`, `run_id`, `status`, `started_at`, `completed_at`, `records_processed`, `matched_count`, `partially_matched_count`, `unmatched_count`, `discrepant_count`, `expected_total`, `received_total`, `discrepancy_total`, `parameters` (JSON) | unique `run_id`; `parameters` stores the exact fee/tolerance config used |
| `reconciliation_results` | `id`, `run_id`, `transaction_id`, `order_id`, `gateway_reference_id`, `expected_amount`, `received_amount`, `difference`, `status`, `discrepancy_reason`, `details` (JSON) | unique `(run_id, transaction_id)`; FK `run_id`; indexes on `(run_id, status)` and `order_id` |
| `discrepancy_logs` | `id`, `discrepancy_id`, `result_id`, `transaction_reference`, `order_id`, `expected_amount`, `received_amount`, `difference`, `discrepancy_type`, `explanation`, `investigation_status`, `detected_at` | unique `discrepancy_id`; FK `result_id` (`SET NULL`); index `(investigation_status, detected_at)` |
| `app_settings` | `id`, `key`, `value` (JSON), `description` | unique `key`; stores the `reconciliation` configuration |

All tables except the join-free settings table include `created_at` and `updated_at` via `TimestampMixin`.

## Relationships

```text
merchant_orders 1 ──── * payment_transactions   (order_id)
merchant_orders 1 ──── * refunds                (order_id)

reconciliation_runs 1 ──── * reconciliation_results   (run_id)
reconciliation_results 1 ──── * discrepancy_logs      (result_id, nullable)

settlements ── grouped in memory by gateway_reference_id
```

`PaymentTransaction.order_id` and `Refund.order_id` reference `merchant_orders.order_id` (the business key) rather than the surrogate primary key, so CSV imports can use human-readable identifiers directly.

## Result `details` JSON

Every result stores evidence used to reach its conclusion, including:

- `fee_breakdown` — captured, refunds, expected/actual fee, tax, gross and net
- `refunds` — refund ids, references, amounts, dates and statuses
- `settlements` — the exact settlement legs used
- `split_settlement`, `settlement_count`
- `match_strategy` — `EXACT_REFERENCE`, `ORDER_REFERENCE`, `AMOUNT_DATE_FALLBACK` or `NONE`
- `match_confidence` — `HIGH`, `MEDIUM`, `LOW`, `NONE`
- `matching_notes`
- `retry_history`, `retry_detected`, `duplicate_capture_count`
- `configuration` — a copy of the rules used for that run

This is what makes each discrepancy explainable after the fact, even if settings later change.

## Money precision

`Numeric(18, 2)` stores paise precisely. The API serialises these values as JSON strings where needed (for example settlement group totals and report rows) to avoid JavaScript float loss. The UI formats them only for display.
