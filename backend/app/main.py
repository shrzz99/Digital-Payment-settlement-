"""FastAPI application entry point."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError

from .config import CORS_ORIGINS, SAMPLE_CSV_DIR
from .database import SessionLocal, init_db
from .routes import (
    analytics,
    auth,
    dashboard,
    orders,
    payments,
    reconciliation,
    refunds,
    reports,
    search,
    settings,
    settlements,
)
from .seed import ensure_seed_data


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    if os.getenv("AUTO_SEED", "true").lower() == "true":
        db = SessionLocal()
        try:
            ensure_seed_data(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title="Digital Payment Settlement Reconciliation System",
    description="End-to-end merchant payment, refund, fee and bank settlement reconciliation API.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if SAMPLE_CSV_DIR.exists():
    app.mount("/samples", StaticFiles(directory=str(SAMPLE_CSV_DIR)), name="samples")


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [
        {
            "field": ".".join(str(part) for part in error.get("loc", [])),
            "message": error.get("msg", "Invalid value"),
        }
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": "Request validation failed.", "errors": errors})


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(_: Request, exc: SQLAlchemyError) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"detail": "A database error occurred. The operation was not completed."},
    )


for router in (
    analytics.router,
    auth.router,
    dashboard.router,
    orders.router,
    payments.router,
    refunds.router,
    settlements.router,
    reconciliation.router,
    reports.router,
    settings.router,
    search.router,
):
    app.include_router(router)


@app.get("/", tags=["System"])
def root() -> dict[str, str]:
    return {
        "service": "Digital Payment Settlement Reconciliation System",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["System"])
def health() -> dict[str, str]:
    return {"status": "healthy"}
