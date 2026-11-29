# SettleFlow — Digital Payment Settlement Reconciliation System

A complete, locally runnable reconciliation platform for merchant orders, gateway captures, refunds, fees, taxes and bank settlements. The backend performs **Decimal-exact, reference-first matching** and records an auditable explanation for every discrepancy. The frontend is a premium React fintech workspace where every button performs a real API action.

> Demo login: **demo@settlements.io** / **Demo@1234**

---

## 1. What this project demonstrates

- **Financial correctness:** all money is stored as `Numeric(18, 2)` and calculated with Python `Decimal`. Fees and tax rates stay at full precision; only final money values are rounded to paise.
- **Real reconciliation:** exact gateway reference → order reference (validated by amount/date) → unique amount+date fallback. Amount alone never matches a payment.
- **Every exception explained:** partial settlements, missing credits, duplicates, retries, refunds, over-settlements, fee/tax errors, net arithmetic errors and unmatched bank credits each produce a typed discrepancy log with a plain-language reason.
- **Auditable runs:** each execution has a `run_id`, persisted parameters, results and discrepancy logs. Repeated runs are safe and traceable.
- **Operational UI:** dashboard KPIs and charts are derived from the database; all tables support search, filters, sorting, pagination, CSV export, CSV import, create and detail views.
- **Analytical layer:** additive fact/dimension SQL views sit beside the transactional schema; the same persisted facts feed interactive settlement, gateway, discrepancy, reconciliation-trend and refund charts.
- **Interactive DEVL visualizations:** grouped expected-vs-received bars, gateway comparisons, discrepancy count/exposure bars, reconciliation trends with daily/weekly/monthly grain and run comparison, refund analytics, tooltips, legends, filters and category drill-downs.
- **Security:** JWT access tokens, bcrypt password hashing, protected routes and validated request schemas.

---

## 2. Quick start

### Prerequisites

- Python 3.10+ (tested on 3.14)
- Node.js 18+ and npm

### Terminal 1 — backend

```bash
cd backend
python -m pip install -r requirements.txt
python run.py
```

API: <http://127.0.0.1:8001> · Swagger docs: <http://127.0.0.1:8001/docs>

The SQLite database is created and seeded automatically on first startup. To disable this, set `AUTO_SEED=false`.

### Terminal 2 — frontend

```bash
cd frontend
cmd /c npm install        # Windows
# npm install             # macOS / Linux
cmd /c npm run dev
```

Open <http://127.0.0.1:5173> (or the next free port Vite prints, such as 5174). Sign in with the demo credentials above.

> The Vite dev server proxies `/api` and `/samples` to the backend, so no CORS configuration is needed locally.

---

## 3. Suggested jury walkthrough (10 minutes)

1. **Sign in** with the demo account. Notice the protected route redirect when logged out.
2. **Overview** — point out that KPIs come from `/api/dashboard/*` and analytical charts from `/api/analytics/*`; use the date range, gateway and time-grain filters, then click a discrepancy category to drill into its records.
3. **Orders → Payments → Refunds → Settlements** — filter, sort, paginate and open a row. Observe split settlements and retry history in the detail modals.
4. **Import** — open Payments → Import, download the sample CSV, import it again to see duplicate detection, then download the rejected-row report if any rows fail.
5. **Export** — click Export CSV on any dataset and open the downloaded file.
6. **Reconciliation Center** — click **Run reconciliation**. Show the new `RUN-…` id, status distribution, daily/weekly/monthly performance trend and recent-run comparison.
7. **Open a result** — inspect expected vs received amounts, fee breakdown, match strategy and discrepancy log.
8. **Discrepancies** — open an exception, read the explanation and change its investigation status with PATCH.
9. **Reports** — switch among executive, settlement, gateway, discrepancy, refund and reconciliation-history reports; apply date/status/gateway filters and export CSV and PDF.
10. **Settings** — change the fee rate or tolerance, save, then use **Save & run** and compare the new run in the Reconciliation Center.

Seeded data deliberately contains all required edge cases, including duplicates, retries, partial refunds, fee errors and split settlements. See [`docs/demo-script.md`](docs/demo-script.md) for exact talking points.

---

## 4. Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite 6, Tailwind CSS 3, React Router 7, Recharts, Lucide React, Framer Motion, Axios |
| Backend | FastAPI, SQLAlchemy 2, Pydantic 2, Pandas, ReportLab, PyJWT, bcrypt |
| Database | SQLite locally; portable schema also works with PostgreSQL |
| Tests | Pytest + FastAPI TestClient, 24 passing tests |

---

## 5. Project structure

```text
digital payment gateway miniproject/
├── README.md
├── .env.example
├── progress.md
├── docs/
│   ├── setup.md
│   ├── database-schema.md
│   ├── algorithm.md
│   ├── api.md
│   ├── testing.md
│   └── demo-script.md
├── backend/
│   ├── app/
│   │   ├── main.py               # FastAPI app, CORS, routers, lifespan seeding
│   │   ├── config.py             # Environment configuration + .env loader
│   │   ├── database.py           # Engine, session factory, analytical columns/views
│   │   ├── models.py             # Normalised SQLAlchemy tables + analytical keys
│   │   ├── schemas.py            # Pydantic request/response models
│   │   ├── deps.py               # JWT authentication dependency
│   │   ├── routes/               # REST endpoints, including analytics.py
│   │   ├── reconciliation/       # engine.py, matcher.py, calculator.py
│   │   ├── services/             # analytics, dashboard, import, reconciliation, report, settings
│   │   ├── utils/                # money, pagination, CSV export, security
│   │   └── seed.py               # Deterministic demo data generator
│   ├── sample_csv/               # Downloadable correctly formatted CSV files
│   ├── tests/                    # 24 automated tests
│   ├── run.py
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/                  # Typed-by-convention Axios service modules
    │   ├── components/           # ui, charts (including AnalyticsCharts), data, layout
    │   ├── context/              # Auth and toast providers
    │   ├── hooks/                # Debounce and animated number hooks
    │   ├── pages/                # Nine functional application pages
    │   ├── utils/                # Formatting and status metadata
    │   ├── App.jsx
    │   └── index.css
    ├── vite.config.js
    ├── tailwind.config.js
    └── package.json
```

---

## 6. Data and money rules

- `retained = captured − completed refunds` (never below zero).
- `processing_fee = round(retained × fee_rate + fixed_fee, 2)`.
- `tax = round(processing_fee × tax_rate, 2)`.
- `expected_net = retained − processing_fee − tax`.
- `difference = expected_net − received_net`; `shortfall % = (expected − received) ÷ expected × 100`.
- Bank settlements are grouped by `gateway_reference_id`, so a split settlement is summed across all legs.
- Only `SETTLED` and `PENDING` settlements enter matching; `PENDING` groups are explicitly flagged.
- A matching result is unique per `(run_id, transaction_id)`; the engine rolls back the whole run on failure.

Shared metric definitions used by the dashboard, analytics endpoints, charts and reports:

| Metric | Definition |
| --- | --- |
| Reconciliation success rate | `MATCHED ÷ eligible results × 100` (pending and duplicate rows are excluded as non-settlement outcomes) |
| Payment failure rate | `FAILED captures ÷ all captures × 100` per gateway |
| Settlement shortfall | `expected − received`; negative values are over-settlements |
| Refund rate | `completed refund amount ÷ successful captured volume × 100` |
| Discrepancy exposure | sum of `abs(difference)` over discrepancy logs |
| Unique affected transactions | distinct `transaction_reference` values within a discrepancy category |
| Resolution rate | `(RESOLVED + IGNORED) ÷ discrepancy logs × 100` |
| Average settlement delay | not implemented; no settlement-capture lag metric is claimed |

See [`docs/algorithm.md`](docs/algorithm.md) for the full decision tree and [`docs/database-schema.md`](docs/database-schema.md) for the analytical layer.

---

## 7. API overview

All endpoints except `/api/auth/login`, `/api/auth/register` and `/api/health` require `Authorization: Bearer <token>`.

| Group | Endpoints |
| --- | --- |
| Auth | `/api/auth/login`, `/register`, `/me` |
| Dashboard | `/api/dashboard/summary`, `/charts`, `/recent-activity` (all accept `date_from`, `date_to`) |
| Analytics | `/api/analytics/settlement`, `/gateways`, `/discrepancies`, `/reconciliation-trend`, `/refunds`, `/data-model` |
| Source data | `/api/orders`, `/payments`, `/refunds`, `/settlements` — list, detail, `POST`, `/import`, `/export` |
| Reconciliation | `/api/reconciliation/run`, `/summary`, `/runs`, `/results`, `/results/{id}`, `/discrepancies`, `PATCH /discrepancies/{id}` |
| Reports | `/api/reports/summary`, `/rows`, `/export/csv`, `/export/pdf` (accept `kind`, `date_from`, `date_to`, `status`, `gateway`) |
| Settings | `/api/settings/reconciliation` GET/PUT |
| Search | `/api/search?q=` |

Full details: [`docs/api.md`](docs/api.md) and interactive Swagger UI at `/docs`.

---

## 8. Testing

```bash
cd backend
python -m pytest -q
# 24 passed
```

The suite covers exact match, amount mismatch, missing settlement, duplicates, failed/successful retries, multiple captures, split settlements, partial settlement, full and partial refunds, incorrect fees, Decimal precision, repeated runs, CSV validation/duplicates and authenticated API/report behaviour. See [`docs/testing.md`](docs/testing.md).

Production build:

```bash
cd frontend
cmd /c npm run build
```

---

## 9. Configuration

Copy `.env.example` to `.env` in the project root. The backend loads `.env` from the project root and from `backend/` automatically. Important variables:

- `DATABASE_URL` — SQLite by default; set a `postgresql+psycopg://` URL for PostgreSQL.
- `SECRET_KEY` — change this outside the demo.
- `ACCESS_TOKEN_EXPIRE_MINUTES` — token lifetime.
- `DEMO_EMAIL` / `DEMO_PASSWORD` — seeded account credentials.
- `CORS_ORIGINS` — allowed browser origins.
- `AUTO_SEED` — set `false` to skip sample data.

Detailed setup and reset instructions: [`docs/setup.md`](docs/setup.md).

---

## 10. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Login fails | Confirm the backend is running on port 8001 (or the `PORT` you set) and use the demo credentials. |
| Frontend shows empty tables | Check that `AUTO_SEED` is not `false`, or import the sample CSVs. |
| `npm run build` fails on a fresh machine | Run `cmd /c npm install` first. |
| Port already in use | Stop the other process, or set `PORT` for the backend and `SF_API_TARGET` for Vite. |
| Export downloads but is empty | Widen filters or clear the date range; exports honour the active filters. |
| Stale dashboard numbers | Click Refresh; reconciliation KPIs come from the latest persisted run. |

---

## 11. Notes

- All data is synthetic. No real financial information is included.
- This is an end-semester jury/demo project, but the reconciliation engine is structured as a reusable service independent of FastAPI.
- Source control: <https://github.com/shrzz99/Digital-Payment-settlement-.git> (`main`).
