# Setup Guide

## 1. Requirements

| Software | Version | Purpose |
| --- | --- | --- |
| Python | 3.10+ | Backend API, reconciliation engine, tests |
| Node.js | 18+ | Frontend tooling |
| npm | bundled with Node | Frontend dependencies |

Optional: PostgreSQL 14+ if you want to run the same schema outside SQLite.

## 2. Backend installation

```bash
cd backend
python -m pip install -r requirements.txt
python run.py
```

`run.py` starts Uvicorn on `http://127.0.0.1:8001`. On first startup:

1. `init_db()` creates every table.
2. `ensure_seed_data()` creates the demo user and deterministic sample records unless `AUTO_SEED=false`.

Verify:

```bash
curl http://127.0.0.1:8001/api/health
# {"status":"healthy"}
```

Interactive API documentation is available at <http://127.0.0.1:8001/docs>.

## 3. Frontend installation

```bash
cd frontend
npm install
npm run dev
```

On Windows, if PowerShell blocks `npm` scripts, use `cmd /c npm install` and `cmd /c npm run dev`.

Open the URL Vite prints (5173, or 5174 when 5173 is busy). The Vite config proxies:

- `/api` → `http://127.0.0.1:8001`
- `/samples` → `http://127.0.0.1:8001`

Production build and preview:

```bash
npm run build
npm run preview
```

The built files are written to `frontend/dist/`.

## 4. Configuration

Copy the example file:

```bash
copy .env.example .env        # Windows
cp .env.example .env          # macOS / Linux
```

The backend reads `.env` from the project root and then from `backend/`; existing process environment variables take precedence.

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | SQLite file in `backend/` | Relative SQLite paths resolve from the directory where `python run.py` runs. |
| `SECRET_KEY` | Demo-only string | Must be changed outside a local demo. |
| `ALGORITHM` | `HS256` | JWT signing algorithm. |
| `PORT` | `8001` | Backend Uvicorn port. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `120` | Token lifetime. |
| `DEMO_EMAIL` | `demo@settlements.io` | Created on first seed. |
| `DEMO_PASSWORD` | `Demo@1234` | Created on first seed. |
| `CORS_ORIGINS` | localhost 5173/5174/4173 | Comma-separated browser origins. |
| `AUTO_SEED` | `true` | Set to `false` for an empty database. |
| `SF_API_TARGET` | `http://127.0.0.1:8001` | Vite dev/preview proxy target; set it in the shell before `npm run dev`. |

### PostgreSQL

Install the driver and set the URL:

```bash
python -m pip install "psycopg[binary]"
```

```env
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/reconciliation
```

The models use only portable SQLAlchemy types (`Integer`, `String`, `Text`, `DateTime`, `Numeric`, `JSON`), so no schema changes are required.

## 5. Resetting the demo

Delete the SQLite database and restart the backend:

```bash
cd backend
del financial_reconciliation.db    # Windows
# rm financial_reconciliation.db   # macOS / Linux
python run.py
```

Alternatively set `AUTO_SEED=false` to start empty and import the CSV files from `backend/sample_csv/` through the UI.

## 6. Sample CSV files

| File | Dataset |
| --- | --- |
| `backend/sample_csv/merchant_orders.csv` | Orders |
| `backend/sample_csv/payment_transactions.csv` | Payment captures and retries |
| `backend/sample_csv/refunds.csv` | Refund records |
| `backend/sample_csv/bank_settlements.csv` | Bank settlement legs |

Each dataset page has an **Import** button with a **Download sample CSV** link. Re-importing the same file demonstrates duplicate detection; malformed rows are rejected and can be downloaded as an error report without rolling back valid rows.

## 7. Common issues

- **`npm run build` fails with esbuild postinstall warnings** — run `cmd /c npm install --ignore-scripts` on Windows, or approve the script with `cmd /c npm install-scripts approve esbuild` if your npm version requires it. The delivered build was verified successfully.
- **401 on every API call** — sign in again; the token may have expired or the backend was restarted with a different `SECRET_KEY`.
- **Charts are blank** — no successful payments/settlements in the selected date range; clear the dashboard date filter.
- **Reconciliation Center shows no results** — click **Run reconciliation** to create a run; results are only shown for an existing run.
