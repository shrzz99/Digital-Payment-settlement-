# Testing Guide

## 1. Backend test suite

```bash
cd backend
python -m pytest -q
```

Expected result on the delivered project:

```text
24 passed, ~250 warnings in ~6-14s
```

The warnings are Python 3.14 deprecation notices for `datetime.utcnow()` from SQLAlchemy/FastAPI dependencies and do not affect correctness.

## 2. Test files

| File | Coverage |
| --- | --- |
| `tests/test_reconciliation.py` | 13 engine-level scenario tests using isolated in-memory databases |
| `tests/test_csv_import.py` | 4 CSV validation, duplicate and upload tests |
| `tests/test_api.py` | 7 authentication, dashboard, analytics, report and error-handling tests |
| `tests/conftest.py` | Fixtures for a fresh test database and authenticated TestClient |
| `tests/helpers.py` | Factories for valid orders, payments, refunds and settlements |

## 3. Required scenario coverage

| # | Required scenario | Automated test |
| --- | --- | --- |
| 1 | Exact match with correct fees, tax and net | `test_exact_transaction_matching_and_decimal_calculation` |
| 2 | Amount mismatch | `test_amount_mismatch_detection` |
| 3 | Missing settlement | `test_missing_settlement_detection` |
| 4 | Duplicate transaction/reference | `test_duplicate_transaction_detection` |
| 5 | Failed payment followed by successful retry | `test_failed_payment_retry_is_not_double_counted` |
| 6 | Multiple successful captures | `test_multiple_successful_captures_flagged` |
| 7 | Split settlement across legs | `test_split_settlement_matching` |
| 8 | Partial settlement | `test_partial_settlement_detected` |
| 9 | Full refund | `test_full_refund` |
| 10 | Partial refund | `test_partial_refund` |
| 11 | Incorrect processing fee | `test_incorrect_processing_fee` |
| 12 | Invalid CSV rows reported without crashing | `test_invalid_csv_rows_are_reported_without_crashing` |
| 13 | Duplicate CSV rows skipped | `test_duplicate_csv_import_is_skipped` |
| 14 | Decimal precision | `test_decimal_precision_calculations` |
| 15 | Repeated runs remain traceable | `test_repeated_reconciliation_runs_are_traceable` |

Additional API guarantees:

- Protected routes reject requests without a JWT (`test_protected_route_requires_token`).
- Login returns a usable token and `/auth/me` resolves the user (`test_login_returns_jwt_and_me`).
- Dashboard values come from persisted records, not constants (`test_dashboard_uses_database_records`).
- CSV/PDF exports contain actual generated data (`test_reports_export_actual_data`).
- Unknown report kinds are rejected (`test_invalid_report_kind`).
- Analytics endpoints derive expected/received, gateway, discrepancy, trend, refund and data-model values from persisted reconciliation records (`test_analytics_endpoints_use_reconciliation_records`).
- Extended report kinds (`gateway`, `discrepancy_analysis`, `refund`, `reconciliation_history`) return rows, CSV and PDF (`test_extended_report_kinds_are_available`).
- Missing columns and non-CSV uploads are handled (`test_missing_columns_return_validation_summary`, `test_non_csv_upload_is_rejected`).

## 4. Frontend verification

```bash
cd frontend
cmd /c npm run build
```

A successful build prints `✓ built` and writes `dist/`. To check the dev server:

```bash
cmd /c npm run dev
# open the URL Vite prints (5173, or 5174 when 5173 is already in use)
```

Manual UI checklist:

1. Unauthenticated visit to `/` redirects to `/login`.
2. Demo login succeeds and redirects to `/`.
3. Dashboard KPIs change when the date range, gateway or time grain changes, or reconciliation is re-run.
4. Dashboard charts show tooltips and legends; clicking a period or gateway filters the view, and clicking a discrepancy category drills into the exception table.
5. Each dataset page: search, status filter, date filter, sorting, pagination, detail modal.
6. Import modal: download sample, import valid file, re-import to see duplicates, download error report.
7. Export CSV downloads a file with the active filters applied.
8. Reconciliation Center: run creates a new `RUN-…` id; the daily/weekly/monthly trend and run comparison update; result modal shows evidence and discrepancies.
9. Refunds: the analytics panel responds to date/gateway filters and shows monthly counts, completed amount and refund rate.
10. Discrepancies: category chart toggles count/exposure and filters the table on click; explanation is visible; status PATCH updates the row.
11. Reports: all nine kinds render rows; gateway filter applies; CSV and PDF download successfully.
12. Settings: save configuration; **Save & run** navigates to the new run.

## 5. Authenticated API smoke check

With `python run.py` already running, the following flow verifies every endpoint used by the UI:

```text
POST /api/auth/login
GET  /api/health, /api/auth/me
GET  /api/dashboard/summary, /charts, /recent-activity (with and without dates)
GET  /api/analytics/settlement, /gateways, /discrepancies, /reconciliation-trend, /refunds, /data-model
GET  /api/orders, /payments, /refunds, /settlements (+ details and exports)
GET  /api/search?q=ORD
GET  /api/reconciliation/summary, /runs, /results, /results/{id}, /discrepancies
GET  /api/reports/summary, /rows (all nine kinds), /export/csv, /export/pdf (with date/status/gateway filters)
GET  /api/settings/reconciliation, PUT same values back
POST /api/reconciliation/run
GET  /samples/merchant_orders.csv
```

The delivered project passed the original 48 checks in this flow plus the analytics endpoints and extended report kinds listed above.

On Windows, `cmd /c npm run build` is required because the local PowerShell execution policy blocks `npm.ps1`. A Vite chunk-size warning for the single Recharts bundle is expected and does not fail the build.

## 6. Adding a test

Engine tests should use the `db` fixture (isolated in-memory SQLite) and the `ReconciliationEngine` directly:

```python
def test_my_scenario(db):
    # create orders/payments/refunds/settlements with helper factories
    outcome = ReconciliationEngine(db).run()
    result = db.query(ReconciliationResult).filter_by(transaction_id="TXN-X").one()
    assert result.status == "MATCHED"
```

API tests should use the `client` and `auth_headers` fixtures so JWT protection is exercised as well.
