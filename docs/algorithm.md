# Reconciliation Algorithm

The engine lives in `backend/app/reconciliation/` and is independent of FastAPI:

- `calculator.py` — Decimal fee/tax/net mathematics
- `matcher.py` — reference-first settlement selection
- `engine.py` — draft construction, status assignment, discrepancy explanations and atomic persistence

## 1. Inputs

For each run the engine loads all orders, payments, refunds and settlements from the database, plus the current `reconciliation` configuration.

Normalisation steps:

- Reference strings are trimmed and upper-cased for comparison.
- Payment statuses are upper-cased; only `SUCCESS` payments create a settlement expectation.
- Refunds count only when `status == COMPLETED`.
- Settlements with status `SETTLED` or `PENDING` enter matching; other statuses are ignored.
- Settlements are grouped by `gateway_reference_id`; all legs in a group are consumed together.

## 2. Decimal money maths

```text
retained         = max(captured - completed_refunds, 0)
processing_fee   = round(retained * processing_fee_rate + fixed_fee, 2)
tax              = round(processing_fee * tax_rate, 2)
expected_net     = retained - processing_fee - tax
difference       = expected_net - actual_net
```

Important implementation detail: **rates are never passed through `money()`**. `money()` quantises to two decimal places, which would turn a 1.8% rate (`0.018`) into `0.02`. The `FeeConfig.from_dict()` method therefore parses rates with `Decimal(str(...))` while only fixed fees and tolerances go through `money()`.

Example with captured ₹1,000, a completed refund of ₹200, 1.8% fee and 18% tax on the fee:

```text
retained       = 800.00
fee            = round(800 * 0.018, 2) = 14.40
tax            = round(14.40 * 0.18, 2) = 2.59
expected_net   = 800 - 14.40 - 2.59 = 783.01
```

A full refund produces `retained = 0`, so the expected net settlement is zero.

## 3. Matching precedence

`match_settlements()` picks **at most one settlement group** per successful payment, in this order:

1. **Exact gateway reference** (`EXACT_REFERENCE`, confidence `HIGH`)
   - `payment.gateway_reference_id` must equal the settlement group reference.
   - All legs of a split settlement are included.
   - No amount/date check is applied because the reference is authoritative.

2. **Order reference** (`ORDER_REFERENCE`, confidence `MEDIUM`)
   - The settlement reference contains `order.order_id` or `order.transaction_reference`.
   - The aggregated group net must be within `amount_tolerance` of expected net.
   - **Every leg** must be within `date_tolerance_days` of the payment date.
   - Exactly one candidate group must qualify; ambiguity is not auto-resolved.

3. **Amount + date fallback** (`AMOUNT_DATE_FALLBACK`, confidence `LOW`)
   - Only used when no gateway/order reference matched.
   - Net and date checks as above, but **exactly one** candidate group may qualify.
   - A `UNMATCHED_REFERENCE` discrepancy is always logged to request manual confirmation.

Amount equality alone is never enough. A failed match consumes no settlement, so that settlement can later be reported as unmatched.

## 4. Result statuses

| Status | Meaning |
| --- | --- |
| `MATCHED` | Expected and received net agree within tolerance; fee/tax/net arithmetic also agrees. |
| `PARTIALLY_MATCHED` | A settlement group exists but received net is lower than expected by more than tolerance. |
| `AMOUNT_MISMATCH` | Over-settlement, fee mismatch, tax mismatch or invalid settlement net arithmetic. |
| `MISSING_SETTLEMENT` | Successful payment with no matching bank settlement. |
| `UNMATCHED` | Bank settlement with no known successful payment, or paid order with no gateway transaction. |
| `DUPLICATE` | Multiple successful captures or duplicate gateway references; excluded from totals to avoid double counting. |
| `PENDING` | Failed/other non-success attempt; retained for retry history but excluded from settlement expectation. |
| `REFUND_MISMATCH` | Refunds exceed capture, refund references unknown transaction, or refunded order has no refund record. |

`unmatched` KPIs count both `UNMATCHED` and `MISSING_SETTLEMENT` rows. `discrepant` counts all non-clean statuses except `PENDING`.

## 5. Discrepancy catalogue

Every discrepancy has a `discrepancy_type`, amounts, a difference and a human-readable explanation. Types include:

| Type | Trigger |
| --- | --- |
| `MISSING_GATEWAY_TRANSACTION` | Order marked paid with no payment record. |
| `MISSING_SUCCESSFUL_CAPTURE` | Failed attempt on a paid order with no successful retry. |
| `DUPLICATE_CAPTURE` | More than one successful capture for an order. |
| `MISSING_SETTLEMENT` | No bank credit found for a successful capture. |
| `PARTIAL_SETTLEMENT` | Received net is less than expected by more than tolerance. |
| `OVER_SETTLEMENT` | Received net exceeds expected by more than tolerance. |
| `PROCESSING_FEE_MISMATCH` | Reported fee differs from configured rules. |
| `TAX_MISMATCH` | Reported fee tax differs from configured rules. |
| `SETTLEMENT_NET_MISMATCH` | A settlement row's net differs from gross − fee − tax. |
| `UNMATCHED_REFERENCE` | Amount/date fallback used; manual confirmation advised. |
| `PENDING_SETTLEMENT` | Settlement group exists but is still `PENDING`. |
| `UNMATCHED_SETTLEMENT` | Bank credit with no corresponding capture. |
| `REFUND_AMOUNT_MISMATCH` | Completed refunds exceed the captured amount. |
| `REFUND_WITHOUT_TRANSACTION` | Refund references a transaction that does not exist. |
| `MISSING_REFUND_RECORD` | Order marked `REFUNDED` but no completed refund record. |

## 6. Run persistence and traceability

`ReconciliationEngine.run()`:

1. Builds all result drafts in memory.
2. Generates `RUN-<12 hex chars>` and checks for collisions.
3. Inserts one `reconciliation_runs` row with the exact configuration snapshot.
4. Inserts one `reconciliation_results` row per draft, unique per `(run_id, transaction_id)`.
5. Inserts one `discrepancy_logs` row per issue, all with `investigation_status = OPEN`.
6. Updates run totals and sets status `COMPLETED`.
7. Commits atomically; any exception rolls the whole run back.

Re-running never mutates a previous run. A defensive `_result_keys` guard prevents duplicate transaction ids within a single run.

## 7. Edge cases handled

- **Retries:** failed attempts become `PENDING` results with full retry history. A later `SUCCESS` attempt becomes the canonical capture; earlier successes are marked `DUPLICATE`.
- **Split settlements:** grouped by gateway reference; every leg is consumed and aggregated.
- **Refunds:** applied to the retained amount before fees; refund anomalies are separate results.
- **Rounding:** only final money values are quantised; tolerance defaults to ₹0.01 and 3 days.
- **Partial duplicate references:** duplicate detection also inspects gateway references across the full payment file, not just within one order.
- **Pending credits:** kept in matching but always flagged so they are not mistaken for settled money.

## 8. Configuration impact

Fee rate, fixed fee, tax rate, date tolerance and amount tolerance are editable in **Settings**. They are stored in `app_settings` and snapshotted into each run's `parameters`, so changing settings affects only subsequent runs. **Save & run** performs both actions in one click.

## 9. Analytical layer and shared metrics

Reconciliation results and discrepancy logs carry two additive denormalised keys: `gateway_name` and `business_date`. `init_db()` backfills them for historical rows, and every new run populates them directly. The keys let analytics filter by the business date of the source transaction instead of the row's insertion time, so re-running an old batch does not move its figures into a new period.

`init_db()` also refreshes SQL views that expose operational rows at analytical grains: `fact_orders`, `fact_payments`, `fact_refunds`, `fact_settlements`, `fact_reconciliation`, `dim_gateway`, `dim_status` and `dim_discrepancy`. `backend/app/services/analytics_service.py` is the single definition of every reported metric; the API, charts and report rows all call it, so the same filter set produces the same numbers everywhere.

| Metric | Definition |
| --- | --- |
| Expected settlement | `retained − fee − tax`, grouped by `business_date` |
| Settlement difference | `expected − received`; a negative value is an over-settlement |
| Shortfall % | `difference ÷ expected × 100` for the period |
| Reconciliation success rate | `MATCHED ÷ eligible results × 100`, excluding `PENDING` and `DUPLICATE` attempts |
| Run success rate | `MATCHED ÷ all results in the run × 100` (shown in Reconciliation Center; has a wider denominator and is therefore lower) |
| Payment failure rate | `FAILED captures ÷ all captures × 100` for a gateway |
| Refund rate | `completed refund amount ÷ successful captured volume × 100` |
| Discrepancy exposure | sum of `abs(difference)` over discrepancy logs |
| Unique affected transactions | distinct `transaction_reference` values in a discrepancy category |
| Resolution rate | `(RESOLVED + IGNORED) ÷ discrepancy logs × 100` |

No average settlement-delay metric is claimed: settlement-date and capture-date lag is not persisted for every outcome, so the application does not invent one. A separate `dim_date` table is unnecessary because date analysis groups the persisted `business_date` by day, ISO week or month; `dim_merchant` is intentionally omitted for this single-merchant deployment.
