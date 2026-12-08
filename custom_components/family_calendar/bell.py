"""Doorbell "Additional actions": when the doorbell starts ringing, switch on or press the chosen entities.

Runs in the integration (not in the card), so it works with no dashboard open
and happens once per ring, however many screens show the card.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

from homeassistant.core import Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.helpers.event import async_track_state_change_event

from .screen import action_service, is_ring

if TYPE_CHECKING:
    from .store import FamilyData

_LOGGER = logging.getLogger(__name__)


class DoorbellActions:
    """Watches the doorbell entity of Settings → Overview → Doorbell."""

    def __init__(self, hass: HomeAssistant, data: FamilyData) -> None:
        self.hass = hass
        self.data = data
        self._unsub = None
        self._entity = ""

    @property
    def _screen(self) -> dict:
        return self.data.data["settings"].get("screen") or {}

    @callback
    def async_update(self) -> None:
        """(Re)start watching after the settings changed."""
        entity = self._screen.get("bell_entity") or ""
        if not self._screen.get("bell_actions"):
            entity = ""  # nothing to do on a ring
        if entity == self._entity and (self._unsub or not entity):
            return
        self.async_stop()
        self._entity = entity
        if entity:
            self._unsub = async_track_state_change_event(self.hass, [entity], self._changed)

    @callback
    def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        self._entity = ""

    @callback
    def _changed(self, event: Event[EventStateChangedData]) -> None:
        old, new = event.data["old_state"], event.data["new_state"]
        screen = self._screen
        if not is_ring(event.data["entity_id"], old.state if old else None, new.state if new else None, screen.get("bell_state") or "on"):
            return
        for entity_id in screen.get("bell_actions") or []:
            if (call := action_service(entity_id)) is None or self.hass.states.get(entity_id) is None:
                _LOGGER.warning("Doorbell: %s is not available, skipped", entity_id)
                continue
            domain, service = call
            self.hass.async_create_task(self._run(domain, service, entity_id))

    async def _run(self, domain: str, service: str, entity_id: str) -> None:
        try:
            await self.hass.services.async_call(domain, service, {"entity_id": entity_id}, blocking=True)
            _LOGGER.info("Doorbell rang: %s.%s %s", domain, service, entity_id)
        except Exception as err:  # noqa: BLE001 - one failing action must not stop the others
            _LOGGER.warning("Doorbell: %s.%s %s failed: %s", domain, service, entity_id, err)
