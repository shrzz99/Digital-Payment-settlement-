"""Persistent reconciliation configuration."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from ..config import DEFAULT_RECONCILIATION_CONFIG
from ..models import AppSetting
from ..schemas import SettingsOut, SettingsUpdate
from ..reconciliation.calculator import FeeConfig

SETTINGS_KEY = "reconciliation"


def get_fee_config(db: Session) -> FeeConfig:
    setting = db.query(AppSetting).filter(AppSetting.key == SETTINGS_KEY).first()
    values = dict(DEFAULT_RECONCILIATION_CONFIG)
    if setting and isinstance(setting.value, dict):
        values.update(setting.value)
    return FeeConfig.from_dict(values)


def get_settings(db: Session) -> SettingsOut:
    config = get_fee_config(db)
    setting = db.query(AppSetting).filter(AppSetting.key == SETTINGS_KEY).first()
    return SettingsOut(
        processing_fee_rate=config.processing_fee_rate,
        fixed_fee=config.fixed_fee,
        tax_rate=config.tax_rate,
        date_tolerance_days=config.date_tolerance_days,
        amount_tolerance=config.amount_tolerance,
        updated_at=setting.updated_at if setting else None,
    )


def update_settings(db: Session, payload: SettingsUpdate) -> SettingsOut:
    values = {
        "processing_fee_rate": str(payload.processing_fee_rate),
        "fixed_fee": str(payload.fixed_fee),
        "tax_rate": str(payload.tax_rate),
        "date_tolerance_days": payload.date_tolerance_days,
        "amount_tolerance": str(payload.amount_tolerance),
    }
    setting = db.query(AppSetting).filter(AppSetting.key == SETTINGS_KEY).first()
    if setting is None:
        setting = AppSetting(
            key=SETTINGS_KEY,
            value=values,
            description="Configurable fee and matching tolerances used by the reconciliation engine.",
        )
        db.add(setting)
    else:
        setting.value = values
        setting.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(setting)
    return SettingsOut(
        processing_fee_rate=payload.processing_fee_rate,
        fixed_fee=payload.fixed_fee,
        tax_rate=payload.tax_rate,
        date_tolerance_days=payload.date_tolerance_days,
        amount_tolerance=payload.amount_tolerance,
        updated_at=setting.updated_at,
    )
