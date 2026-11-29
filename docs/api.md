# API Reference

Base URL: `http://127.0.0.1:8000`  
Interactive docs: `http://127.0.0.1:8000/docs`

## Authentication

Most endpoints require:

```http
Authorization: Bearer <access_token>
```

Get a token:

```bash
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@settlements.io","password":"Demo@1234"}'
```

Response:

```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "user": { "id": 1, "email": "demo@settlements.io", "full_name": "...", "role": "ADMIN", "is_active": true, "created_at": "..." }
}
```

An invalid or expired token returns `401`. `POST /api/auth/register` creates a `FINANCE_ANALYST` account and returns the same token shape. `GET /api/health` is public.

## Conventions

- All list endpoints return `Page`: `{ items, total, page, page_size, pages }`.
- Pagination parameters: `page` (default `1`), `page_size` (default `20`, max set by `pagination_params`).
- Sort parameters: `sort_by`, `sort_dir=asc|desc`. Invalid `sort_by` falls back to a safe default column.
- Datetime query parameters accept ISO-8601 strings such as `2026-01-01T00:00:00`.
- Amounts are returned as JSON numbers in Pydantic models and as decimal strings in CSV/report payloads. The UI formats them for display only.
- Validation failures return `422` with `{ "detail": "Request validation failed.", "errors": [...] }`.

---

## Dashboard

| Method | Endpoint | Query parameters | Returns |
| --- | --- | --- | --- |
| GET | `/api/dashboard/summary` | `date_from`, `date_to` | `DashboardSummary` |
| GET | `/api/dashboard/charts` | `date_from`, `date_to` | `DashboardCharts` |
| GET | `/api/dashboard/recent-activity` | `date_from`, `date_to` | `DashboardActivity` |

`DashboardSummary` includes `total_transactions`, `total_transaction_volume`, `successfully_reconciled`, `unmatched_transactions`, `total_discrepancy_amount`, `pending_settlements`, `total_orders`, `total_refunds`, `reconciliation_rate` and `latest_run_id`.

Date filters apply to transaction/settlement/refund dates; reconciliation results are filtered by their creation date.

---

## Analytics

All analytics endpoints require authentication. They read persisted records and the fact/dimension views created by `init_db()`. `granularity` accepts `day`, `week` or `month`; `gateway` is case-insensitive; `run_id` accepts a `RUN-…` id or the literal `LATEST`.

| Method | Endpoint | Query parameters | Returns |
| --- | --- | --- | --- |
| GET | `/api/analytics/settlement` | `date_from`, `date_to`, `granularity=month`, `gateway`, `run_id` | Period points with expected, received, difference, shortfall %, transactions |
| GET | `/api/analytics/gateways` | `date_from`, `date_to`, `gateway` | Per-gateway transactions, success/failure/pending, volume, refund amount, reconciliation rate, discrepancy count |
| GET | `/api/analytics/discrepancies` | `date_from`, `date_to`, `status`, `gateway` | Category records, unique transactions, exposure, open and resolved counts |
| GET | `/api/analytics/reconciliation-trend` | `date_from`, `date_to`, `granularity=day`, `run_id`, `gateway` | Period counts/rate plus up to 12 recent runs for comparison |
| GET | `/api/analytics/refunds` | `date_from`, `date_to`, `gateway` | Refund counts/status, completed amount, refund rate and monthly points |
| GET | `/api/analytics/data-model` | — | Fact/dimension view names, row counts and source tables |

`status` on `/analytics/discrepancies` is an investigation status (`OPEN`, `IN_REVIEW`, `RESOLVED`, `IGNORED`). `status` on the dashboard/reconciliation/report endpoints is a result status.

---

## Source datasets

Replace `<dataset>` with `orders`, `payments`, `refunds` or `settlements`.

| Method | Endpoint | Notes |
| --- | --- | --- |
| GET | `/api/<dataset>` | Filters: `search`, status, `date_from`, `date_to`, `sort_by`, `sort_dir`, pagination |
| GET | `/api/<dataset>/{id}` | Surrogate primary key |
| POST | `/api/<dataset>` | Creates one record; `201`, or `409` on duplicate business key |
| POST | `/api/<dataset>/import` | `multipart/form-data` field `file`; returns `ImportSummary` |
| GET | `/api/<dataset>/export` | CSV download honouring active filters |

Status query parameter names:

| Dataset | Parameter | Example values |
| --- | --- | --- |
| Orders | `payment_status` | `PENDING`, `PAID`, `FAILED`, `REFUNDED` |
| Payments | `payment_status`, `gateway_name` | `SUCCESS`, `PENDING`, `FAILED`; `RazorPay`, `Stripe`, `PayU` |
| Refunds | `refund_status` | `COMPLETED`, `PENDING`, `FAILED` |
| Settlements | `settlement_status` | `SETTLED`, `PENDING`, `FAILED` |

`ImportSummary`:

```json
{
  "dataset": "payments",
  "total_rows": 10,
  "imported_rows": 8,
  "rejected_rows": 1,
  "duplicate_rows": 1,
  "errors": [{ "row": 4, "identifier": "TXN-4", "reason": "amount must be a positive number", "raw": {} }],
  "message": "8 rows imported, 1 rejected, 1 duplicate."
}
```

Valid rows are committed even when other rows fail. Non-CSV uploads return `400`.

Additional detail endpoints:

| Endpoint | Returns |
| --- | --- |
| `GET /api/payments/{id}/reconciliation` | `{ payment, result, discrepancies }` for the latest run |
| `GET /api/settlements/{id}/group` | All settlement legs sharing the gateway reference plus gross/fee/tax/net totals |

---

## Reconciliation

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/api/reconciliation/run` | Executes the engine using current settings; returns `{ run, summary }` |
| GET | `/api/reconciliation/summary` | Summary of the latest run |
| GET | `/api/reconciliation/runs` | `limit` 1–100, newest first |
| GET | `/api/reconciliation/results` | `run_id`, `status`, `search`, sorting, pagination |
| GET | `/api/reconciliation/results/{id}` | `{ result, discrepancies, run }` |
| GET | `/api/reconciliation/discrepancies` | `status`, `discrepancy_type`, `search`, `date_from`, `date_to`, pagination |
| PATCH | `/api/reconciliation/discrepancies/{id}` | Body `{ "investigation_status": "OPEN\|IN_REVIEW\|RESOLVED\|IGNORED" }` |

`run_id` on `/results` accepts the human-readable `RUN-…` identifier, not the numeric primary key.

---

## Reports

| Method | Endpoint | Query parameters |
| --- | --- | --- |
| GET | `/api/reports/summary` | `date_from`, `date_to`, `status`, `gateway` |
| GET | `/api/reports/rows` | `kind`, `date_from`, `date_to`, `status`, `gateway` |
| GET | `/api/reports/export/csv` | `kind`, `date_from`, `date_to`, `status`, `gateway` |
| GET | `/api/reports/export/pdf` | `kind`, `date_from`, `date_to`, `status`, `gateway` |

Allowed `kind` values:

- `summary` — executive metrics
- `date` — daily transaction, expected, received and discrepancy counts
- `transaction` — one row per reconciliation result
- `settlement` — one row per bank settlement
- `gateway` — gateway performance metrics from `/analytics/gateways`
- `discrepancy` — one row per discrepancy log
- `discrepancy_analysis` — category counts, unique transactions, open/resolved logs and exposure
- `refund` — monthly refund counts and completed amount from `/analytics/refunds`
- `reconciliation_history` — recent runs with matched counts, rate, expected/received and discrepancy value

Invalid kinds return `400`. Exports include `Content-Disposition: attachment; filename="..."`. PDFs are rendered with ReportLab and show the first 120 rows.

---

## Settings and search

| Method | Endpoint | Notes |
| --- | --- | --- |
| GET | `/api/settings/reconciliation` | Current fee and tolerance configuration |
| PUT | `/api/settings/reconciliation` | Updates configuration; applies to the next run |
| GET | `/api/search?q=` | Minimum 2 characters; grouped orders/payments/settlements/discrepancies with deep-link `href` values |

`SettingsUpdate` body:

```json
{
  "processing_fee_rate": 0.018,
  "fixed_fee": 0.00,
  "tax_rate": 0.18,
  "date_tolerance_days": 3,
  "amount_tolerance": 0.01
}
```

Rates are fractions (`0.018` = 1.8%), not percentages. The UI converts to/from percentages.

---

## Sample files

`GET /samples/<filename>` serves the CSV templates from `backend/sample_csv/` without authentication:

- `merchant_orders.csv`
- `payment_transactions.csv`
- `refunds.csv`
- `bank_settlements.csv`
