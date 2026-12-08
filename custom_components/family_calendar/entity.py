"""Shared entity base."""

from __future__ import annotations

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .const import DOMAIN, NAME, SIGNAL_UPDATED, VERSION
from .store import FamilyData


class FamilyEntity(Entity):
    """Belongs to the single 'Family Calendar' device and refreshes on every change."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, data: FamilyData, key: str) -> None:
        self.data = data
        self._attr_unique_id = f"{DOMAIN}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, DOMAIN)},
            name=NAME,
            manufacturer="Family Calendar",
            sw_version=VERSION,
            entry_type=DeviceEntryType.SERVICE,
        )

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_UPDATED, self._changed))

    @callback
    def _changed(self, _change: dict) -> None:
        self.async_write_ha_state()
