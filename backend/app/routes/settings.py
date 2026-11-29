"""Reconciliation configuration endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import SettingsOut, SettingsUpdate
from ..services.settings_service import get_settings, update_settings

router = APIRouter(prefix="/api/settings", tags=["Settings"])


@router.get("/reconciliation", response_model=SettingsOut)
def reconciliation_settings(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettingsOut:
    return get_settings(db)


@router.put("/reconciliation", response_model=SettingsOut)
def save_reconciliation_settings(
    payload: SettingsUpdate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettingsOut:
    return update_settings(db, payload)
