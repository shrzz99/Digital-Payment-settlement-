"""API smoke tests for authentication, dashboard and reports."""

from __future__ import annotations

from fastapi.testclient import TestClient

from .helpers import add_order, add_payment, add_settlement


def test_protected_route_requires_token(client: TestClient) -> None:
    assert client.get("/api/dashboard/summary").status_code == 401


def test_login_returns_jwt_and_me(client: TestClient, auth_headers: dict[str, str]) -> None:
    response = client.get("/api/auth/me", headers=auth_headers)

    assert response.status_code == 200
    assert response.json()["email"] == "test@settlements.io"


def test_dashboard_uses_database_records(
    client: TestClient, auth_headers: dict[str, str], db
) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-DASH", gateway_ref="GW-DASH")
    add_settlement(db, payment, settlement_id="STL-DASH")

    from app.reconciliation.engine import ReconciliationEngine
    from app.config import DEFAULT_RECONCILIATION_CONFIG

    ReconciliationEngine(db, DEFAULT_RECONCILIATION_CONFIG).run()

    summary = client.get("/api/dashboard/summary", headers=auth_headers).json()
    charts = client.get("/api/dashboard/charts", headers=auth_headers).json()
    activity = client.get("/api/dashboard/recent-activity", headers=auth_headers).json()

    assert summary["total_transactions"] == 1
    assert summary["successfully_reconciled"] == 1
    assert summary["total_transaction_volume"] == "10000.00"
    assert charts["reconciliation_status"][0]["value"] == 1
    assert len(activity["recent_activity"]) >= 1


def test_reports_export_actual_data(client: TestClient, auth_headers: dict[str, str], db) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-REPORT", gateway_ref="GW-REPORT")
    add_settlement(db, payment, settlement_id="STL-REPORT")

    from app.reconciliation.engine import ReconciliationEngine
    from app.config import DEFAULT_RECONCILIATION_CONFIG

    ReconciliationEngine(db, DEFAULT_RECONCILIATION_CONFIG).run()

    report = client.get("/api/reports/summary", headers=auth_headers).json()
    csv_response = client.get("/api/reports/export/csv?kind=transaction", headers=auth_headers)
    pdf_response = client.get("/api/reports/export/pdf?kind=summary", headers=auth_headers)

    assert report["total_transactions"] == 1
    assert report["total_received_settlement"] == "9787.60"
    assert csv_response.status_code == 200
    assert "TXN-REPORT" in csv_response.text
    assert pdf_response.status_code == 200
    assert pdf_response.content.startswith(b"%PDF")


def test_invalid_report_kind(client: TestClient, auth_headers: dict[str, str]) -> None:
    response = client.get("/api/reports/rows?kind=unknown", headers=auth_headers)

    assert response.status_code == 400


def test_analytics_endpoints_use_reconciliation_records(client: TestClient, auth_headers, db) -> None:
    order = add_order(db, amount="10000.00")
    payment = add_payment(db, order, transaction_id="TXN-ANALYTICS", gateway_ref="GW-ANALYTICS")
    add_settlement(db, payment, settlement_id="STL-ANALYTICS")

    from app.config import DEFAULT_RECONCILIATION_CONFIG
    from app.reconciliation.engine import ReconciliationEngine

    ReconciliationEngine(db, DEFAULT_RECONCILIATION_CONFIG).run()

    settlement = client.get("/api/analytics/settlement", headers=auth_headers)
    gateways = client.get("/api/analytics/gateways", headers=auth_headers)
    discrepancies = client.get("/api/analytics/discrepancies", headers=auth_headers)
    trend = client.get("/api/analytics/reconciliation-trend", headers=auth_headers)
    refunds = client.get("/api/analytics/refunds", headers=auth_headers)
    model = client.get("/api/analytics/data-model", headers=auth_headers)

    for response in (settlement, gateways, discrepancies, trend, refunds, model):
        assert response.status_code == 200

    assert settlement.json()["total_expected"] == 9787.6
    assert settlement.json()["total_received"] == 9787.6
    assert gateways.json()["gateways"][0]["reconciliation_rate"] == 100.0
    assert discrepancies.json()["total_records"] == 0
    assert trend.json()["points"][0]["matched"] == 1
    assert refunds.json()["total_refunds"] == 0
    assert "fact_reconciliation" in model.json()["facts"]


def test_extended_report_kinds_are_available(client: TestClient, auth_headers) -> None:
    for kind in ("gateway", "discrepancy_analysis", "refund", "reconciliation_history"):
        rows = client.get(f"/api/reports/rows?kind={kind}", headers=auth_headers)
        csv_response = client.get(f"/api/reports/export/csv?kind={kind}", headers=auth_headers)
        pdf_response = client.get(f"/api/reports/export/pdf?kind={kind}", headers=auth_headers)

        assert rows.status_code == 200
        assert csv_response.status_code == 200
        assert pdf_response.status_code == 200
        assert pdf_response.content.startswith(b"%PDF")
