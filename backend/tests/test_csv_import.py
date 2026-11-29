"""CSV upload validation and duplicate-import tests."""

from __future__ import annotations

from fastapi.testclient import TestClient

ORDER_HEADER = (
    "order_id,customer_id,order_date,order_amount,payment_status,payment_method,transaction_reference\n"
)
VALID_ORDER = "ORD-CSV-001,CUST-CSV-001,2026-07-01T10:00:00,10000.00,PAID,UPI,GW-CSV-001\n"


def _upload(client: TestClient, headers: dict[str, str], content: str, filename: str = "orders.csv"):
    return client.post(
        "/api/orders/import",
        files={"file": (filename, content.encode("utf-8"), "text/csv")},
        headers=headers,
    )


def test_invalid_csv_rows_are_reported_without_crashing(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    content = ORDER_HEADER + VALID_ORDER + "ORD-CSV-002,CUST-CSV-002,not-a-date,abc,PAID,UPI,GW-CSV-002\n"
    response = _upload(client, auth_headers, content)

    assert response.status_code == 200
    summary = response.json()
    assert summary["total_rows"] == 2
    assert summary["imported_rows"] == 1
    assert summary["rejected_rows"] == 1
    assert any("order_amount" in error["reason"] or "order_date" in error["reason"] for error in summary["errors"])
    assert summary["errors"][0]["raw"]


def test_duplicate_csv_import_is_skipped(client: TestClient, auth_headers: dict[str, str]) -> None:
    content = ORDER_HEADER + VALID_ORDER
    first = _upload(client, auth_headers, content)
    second = _upload(client, auth_headers, content)

    assert first.json()["imported_rows"] == 1
    assert second.json()["imported_rows"] == 0
    assert second.json()["duplicate_rows"] == 1
    assert "Duplicate record" in second.json()["errors"][0]["reason"]


def test_missing_columns_return_validation_summary(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = _upload(client, auth_headers, "id,amount\nORD-CSV-003,1000\n")

    assert response.status_code == 200
    summary = response.json()
    assert summary["imported_rows"] == 0
    assert summary["rejected_rows"] == 1
    assert "Missing required column" in summary["errors"][0]["reason"]


def test_non_csv_upload_is_rejected(client: TestClient, auth_headers: dict[str, str]) -> None:
    response = _upload(client, auth_headers, "anything", filename="orders.txt")

    assert response.status_code == 400
    assert "csv" in response.json()["detail"].lower()
