# Jury Demonstration Script

Use this as a narrative while clicking through the running application. All figures come from the seeded database; if you have imported extra files or changed settings, the exact numbers may differ, but the relationships still hold.

Reference baseline from the latest seeded run:

| Metric | Value |
| --- | ---: |
| Records processed | 146 |
| Matched | 94 |
| Pending (excluded attempts) | 10 |
| Discrepant | 42 |
| Partially matched | 5 |
| Amount mismatch | 12 |
| Missing settlement | 5 |
| Unmatched | 10 |
| Duplicate | 5 |
| Refund mismatch | 5 |

Seeded source data: 120 orders, 134 payment transactions, 15 refunds and 128 settlement legs.

Analytical baseline with no filters applied (from `/api/analytics/*` on the seeded database):

| Metric | Value |
| --- | ---: |
| Expected settlement | ₹14,84,937.19 |
| Received settlement | ₹14,61,187.00 |
| Signed difference / shortfall | ₹23,750.19 / 1.6% |
| Discrepancy logs / absolute exposure | 168 / ₹6,71,813.64 |
| Completed refunds / refund rate | 15 / ₹1,42,469.05 / 8.26% |
| Gateway captures (Stripe / RazorPay / PayU) | 52 / 39 / 43 |
| Gateway reconciliation rates | 69.57% / 78.38% / 86.84% |

The gateway rate and the run rate (94 ÷ 146 = 64.38%) intentionally use different denominators: gateway analytics excludes pending and duplicate attempts, while the run summary counts every persisted result.

---

## Step 1 — Sign in (30 s)

Open the URL Vite prints, for example <http://127.0.0.1:5174>. The app redirects to `/login`.

Say: *"Routes are protected by JWT. The jury account is pre-filled; password hashing is bcrypt."*

Click **Sign in to workspace**.

## Step 2 — Overview (1 min)

Point to the six KPI cards.

Say: *"None of these numbers are hardcoded. The KPIs come from `/api/dashboard/summary`, which sums persisted payments, orders, refunds and settlements; the analytical charts come from `/api/analytics/*`, backed by fact/dimension views over those same records."*

Actions to show:

- Change the date range, choose a gateway or switch daily/weekly/monthly grain → KPIs and all analytical charts reload together.
- Show **Expected vs received settlement**: grouped bars, tooltips with shortfall %, and click a period for its exact figures.
- Show **Gateway performance**: captured volume versus completed refunds with reconciliation rate per gateway; click a gateway to filter the whole dashboard.
- Show **Discrepancy category analysis**, toggle **Count / Exposure**, then click a category to land on the filtered exception table.
- Show **Refund analytics**: monthly status counts with the completed-amount line and the 8.26% refund rate.
- Click **Refresh** → the loading skeletons appear and data is fetched again.
- Open **Exceptions to review** → each row has a discrepancy type, amount and investigation badge.

Say: *"Every chart, KPI and report reads the same metric definitions in `analytics_service.py`, so a filter can never make the dashboard disagree with an export."*

## Step 3 — Source datasets (2 min)

Visit **Orders**, **Payments**, **Refunds** and **Settlements** in the sidebar.

For each page show:

1. Search by a reference from the table.
2. Change the status filter.
3. Sort a monetary column.
4. Move to page 2.
5. Click a row to open its detail modal.

Talking points:

- **Orders**: "This is the expected side of reconciliation — amount, date and payment status."
- **Payments**: "Gateway captures include attempts. Failed attempts stay visible as retry history but do not create a settlement expectation."
- **Refunds**: "Only completed refunds reduce the retained amount before fees."
- **Settlements**: "Click a split settlement. All legs share one gateway reference and the modal proves gross − fee − tax = net."

## Step 4 — CSV import and export (1.5 min)

On **Payments**, click **Import**.

1. Click **Download sample CSV** and open the file to show the required columns.
2. Upload the same sample file → the summary shows imported rows.
3. Upload it again → duplicate rows are detected and skipped.
4. Optionally upload a deliberately malformed CSV → rejected rows are listed and **Download error report** produces a CSV.

Click **Export CSV** on the dataset page and open the downloaded file. Point out that it honours the active filters.

Say: *"Invalid rows never roll back valid rows. Every rejection carries a row number and reason."*

## Step 5 — Run reconciliation (1.5 min)

Go to **Reconciliation Center** and click **Run reconciliation**.

Show:

- The new `RUN-…` identifier in the KPI helper text.
- Records processed / matched / unmatched / discrepancy value.
- Outcome distribution bars built from `status_counts`.
- **Reconciliation performance trend**: processed, matched, partial and unmatched records with the success-rate line; switch day/week/month grain.
- **Run comparison**: recent runs by matched count and discrepancy value; click a run to focus the results table.
- Run history; the newly created run is at the top.

Say: *"Each run snapshots the fee configuration and stores one result per transaction, unique per run. Re-running never overwrites history, so we can compare runs over time."*

## Step 6 — Inspect evidence (1.5 min)

Click a result row with a non-zero difference.

In the modal show:

- Expected vs received and signed difference.
- **Matching evidence**: `fee_breakdown`, refunds, settlement legs, `match_strategy` and `match_confidence`.
- **Discrepancy log**: type, amounts, difference and explanation.

Say: *"This is why every discrepancy is explainable. We persist the exact inputs and rule used, not just a status."*

Good examples to search for in the results table:

- `AMOUNT_MISMATCH` → fee or tax error.
- `PARTIALLY_MATCHED` → received less than expected.
- `DUPLICATE` → duplicate capture excluded from totals.
- `MISSING_SETTLEMENT` → expected net with no bank credit.
- `PENDING` → failed attempt retained for audit only.

## Step 7 — Investigate discrepancies (1 min)

Go to **Discrepancies**.

1. Filter by a category from the chart, for example `PARTIAL_SETTLEMENT` (30 logs, ₹1,14,588.99 exposure) or status `OPEN`.
2. Toggle the chart to **Exposure** to prioritise `MISSING_SETTLEMENT` (₹2,03,742.63) over high-count, low-value fee errors.
3. Click a row and read the plain-language explanation.
4. Choose **In review** and click **Save status** — the table updates via PATCH.
5. Click **Export CSV** to download the discrepancy log.

Say: *"Investigation state is separate from engine status, so an operator can work an exception without changing the financial result. Counting and valuing exceptions on the same chart shows where to spend review time."*

## Step 8 — Reports (1 min)

Go to **Reports**.

- Switch among all nine kinds: **Executive summary**, **Daily reconciliation**, **Transaction detail**, **Bank settlement detail**, **Gateway performance**, **Discrepancy log**, **Discrepancy analysis**, **Refund report** and **Reconciliation history**.
- Apply a date range, result status and gateway filter; point out the gateway rows match the dashboard chart.
- Click **Export CSV**, then **Export PDF**.

Open the PDF and point out the generated timestamp, record count and table. Say: *"These extended reports call the same analytics service as the charts, so the jury can reconcile any visual against a downloadable row."*

## Step 9 — Settings and rerun (1 min)

Go to **Settings**.

- Show the current fee rate (1.8%), tax (18%), date tolerance (3 days) and amount tolerance (₹0.01).
- Explain that the UI shows percentages while the API stores fractions.
- Change the fee rate slightly, click **Save & run**, and observe the new run in the Reconciliation Center.

Say: *"Changing settings never rewrites past runs because each run stores its own configuration snapshot."*

---

## If something looks inconsistent

- Dashboard reconciliation KPIs always describe the **latest run**, while source-data KPIs describe all records in the selected date range.
- The gateway reconciliation rate excludes pending and duplicate attempts; the run success rate counts every result. Both are labelled so the two figures are not mistaken for the same measure.
- Settlement shortfall is signed: a negative difference is an over-settlement, not missing money.
- `PENDING` payments are excluded from settlement expectations but still counted as results.
- A settlement with `PENDING` status is considered during matching but flagged as `PENDING_SETTLEMENT`.
- Split settlements are one logical match but several table rows; the result's `settlement_count` shows how many legs were used.
- If you imported extra records, use **Clear filters** and **Refresh** before comparing with the baseline table above.
