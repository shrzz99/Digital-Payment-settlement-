"""CSV download helper shared by data and report endpoints."""

from __future__ import annotations

import csv
import io
from typing import Any

from fastapi.responses import Response

from .money import json_safe


def csv_response(rows: list[dict[str, Any]], filename: str) -> Response:
    buffer = io.StringIO()
    fieldnames = list(dict.fromkeys(key for row in rows for key in row.keys())) or ["id"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow(json_safe(row))
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
