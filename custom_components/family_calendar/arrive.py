"""List reminders on arrival: watch the family's person entities and notify their phones."""

from __future__ import annotations

import logging
import time
from typing import TYPE_CHECKING, Any

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, EventStateChangedData, HomeAssistant, callback

from .reminders import COOLDOWN, entered, items_for, open_url, payload, zone_state

if TYPE_CHECKING:
    from .store import FamilyData

_LOGGER = logging.getLogger(__name__)

PENDING_SECONDS = 10 * 60  # how long a sent reminder waits to be opened


class ArrivalReminders:
    """Sends a list to a family member's phones when they arrive at one of its zones."""

    def __init__(self, hass: HomeAssistant, data: FamilyData) -> None:
        self.hass = hass
        self.data = data
        self._unsub = None
        self._sent: dict[tuple[str, str, str], float] = {}
        # member id -> (dashboard link of the list, until): opened by the app even when it ignores the tap's link
        self.pending: dict[str, tuple[str, float]] = {}

    @callback
    def async_start(self) -> None:
        self._unsub = self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._changed, event_filter=self._is_person)

    @callback
    def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None

    @callback
    def _is_person(self, event_data: EventStateChangedData) -> bool:
        return event_data["entity_id"].startswith("person.")

    def _zone_name(self, zone_id: str) -> str:
        state = self.hass.states.get(zone_id)
        return zone_state(zone_id, state.name if state else "")

    @callback
    def _changed(self, event: Event[EventStateChangedData]) -> None:
        person = event.data["entity_id"]
        old, new = event.data["old_state"], event.data["new_state"]
        members = [m for m in self.data.members if m.get("person") == person and m.get("phones")]
        if not members or new is None:
            return
        for src in self.data.todo_sources:
            zones = src.get("zones") or []
            if not zones:
                continue
            for zone_id in zones:
                if not entered(old.state if old else None, new.state, self._zone_name(zone_id)):
                    continue
                place = (self.hass.states.get(zone_id).name if self.hass.states.get(zone_id) else zone_id)
                for member in members:
                    wanted = src.get("notify") or []
                    if wanted and member["id"] not in wanted:
                        continue
                    key = (member["id"], src["entity"], zone_id)
                    if time.monotonic() - self._sent.get(key, -COOLDOWN) < COOLDOWN:
                        continue
                    self._sent[key] = time.monotonic()
                    self.hass.async_create_task(self.async_send(src["entity"], member, place))

    async def async_send(self, entity: str, member: dict[str, Any], place: str) -> int:
        """Send the open items of a list to a member's phones. Returns how many phones got it."""
        try:
            resp = await self.hass.services.async_call(
                "todo", "get_items", {"entity_id": entity, "status": ["needs_action"]}, blocking=True, return_response=True
            )
        except Exception as err:  # noqa: BLE001 - the list may be gone or unavailable
            _LOGGER.warning("List reminder: could not read %s: %s", entity, err)
            return 0
        raw = ((resp or {}).get(entity) or {}).get("items") or []
        items = items_for(raw, (self.data.data.get("todo_who") or {}).get(entity, {}), member["id"])
        if not items:
            _LOGGER.info("List reminder: %s is empty for %s, nothing sent", entity, member["name"])
            return 0
        src = next((s for s in self.data.todo_sources if s["entity"] == entity), {})
        state = self.hass.states.get(entity)
        name = src.get("name") or (state.name if state else entity)
        dashboard = (self.data.data["settings"].get("doodle_notify") or {}).get("url") or ""
        data = payload(name, place, items, open_url(dashboard, entity), entity)
        sent = 0
        for phone in member.get("phones") or []:
            try:
                await self.hass.services.async_call("notify", phone, data, blocking=True)
                sent += 1
                _LOGGER.info("List reminder: %s sent to notify.%s (%s at %s)", entity, phone, member["name"], place)
            except Exception as err:  # noqa: BLE001 - keep going with the other phones
                _LOGGER.warning("List reminder: notify.%s failed: %s", phone, err)
        if sent:
            self.pending[member["id"]] = (data["data"]["url"], time.time() + PENDING_SECONDS)
        return sent

    @callback
    def take_pending(self, user_id: str) -> str:
        """The list link waiting for this Home Assistant user (once), or ""."""
        now = time.time()
        for member in self.data.members:
            state = self.hass.states.get(member.get("person") or "")
            if not state or state.attributes.get("user_id") != user_id:
                continue
            url, until = self.pending.pop(member["id"], ("", 0))
            return url if until > now else ""
        return ""
