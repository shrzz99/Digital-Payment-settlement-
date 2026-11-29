"""Pagination helpers shared by list endpoints."""

from __future__ import annotations

from math import ceil
from typing import Any

from fastapi import Query
from sqlalchemy.orm import Query as SqlQuery


def pagination_params(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
) -> tuple[int, int]:
    return page, page_size


def paginate(query: SqlQuery, page: int, page_size: int) -> tuple[list[Any], int, int]:
    total = int(query.count())
    pages = max(1, ceil(total / page_size))
    safe_page = min(page, pages)
    items = query.offset((safe_page - 1) * page_size).limit(page_size).all()
    return items, total, safe_page
