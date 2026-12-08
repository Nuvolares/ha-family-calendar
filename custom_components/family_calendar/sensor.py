"""Chore sensors: one per family member.

State = chores still open today. Attributes: done, total, left (names),
stars_week, stars_total, stars_balance (earned minus rewards redeemed). Handy for automations, e.g. keep the Switch
suspended until today's chores are done.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.event import async_track_time_change
from homeassistant.util import dt as dt_util

from . import FamilyConfigEntry
from .entity import FamilyEntity
from .store import FamilyData


async def async_setup_entry(hass: HomeAssistant, entry: FamilyConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    data = entry.runtime_data
    async_add_entities(ChoreSensor(data, m) for m in data.members)


class ChoreSensor(FamilyEntity, SensorEntity):
    """Chores a family member still has to do today."""

    _attr_icon = "mdi:broom"
    _attr_native_unit_of_measurement = "chores"

    def __init__(self, data: FamilyData, member: dict[str, Any]) -> None:
        super().__init__(data, f"chores_{member['id']}")
        self.member_id = member["id"]
        self._attr_name = f"{member['name']} chores"

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        # A new day brings new chores.
        self.async_on_remove(async_track_time_change(self.hass, self._midnight, hour=0, minute=0, second=5))

    @callback
    def _midnight(self, _now) -> None:
        self.async_write_ha_state()

    def _summary(self) -> dict[str, Any]:
        return self.data.chore_summary(self.member_id, dt_util.now().date())

    @property
    def native_value(self) -> int:
        s = self._summary()
        return s["total"] - s["done"]

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        s = self._summary()
        return {k: s[k] for k in ("done", "total", "left", "stars_week", "stars_total", "stars_balance")}
