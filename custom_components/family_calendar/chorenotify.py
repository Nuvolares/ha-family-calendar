"""Chore summary for parents: send the collected chores of the kids every 30 / 60 / 120 minutes."""

from __future__ import annotations

from datetime import datetime
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_change
from homeassistant.util import dt as dt_util

from .digest import due, message, payload

if TYPE_CHECKING:
    from .store import FamilyData

_LOGGER = logging.getLogger(__name__)


class ChoreDigest:
    """Checks at :00 and :30 whether a summary is due and sends it to the chosen parents."""

    def __init__(self, hass: HomeAssistant, data: FamilyData) -> None:
        self.hass = hass
        self.data = data
        self._unsub = None

    @callback
    def async_start(self) -> None:
        self._unsub = async_track_time_change(self.hass, self._tick, minute=[0, 30], second=0)

    @callback
    def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None

    async def _tick(self, now: datetime) -> None:
        conf = self.data.chore_notify
        if not conf["parents"] or not due(now.hour, now.minute, conf["every"]):
            return
        entries = list(self.data.data.get("chore_queue") or [])
        if not entries:
            return
        await self.data.clear_chore_queue()
        await self.async_send(entries, conf["parents"])

    def _parents(self, ids: list[str]) -> list[dict[str, Any]]:
        return [m for m in self.data.members if m["id"] in ids and not m.get("kid") and m.get("phones")]

    async def async_send(self, entries: list[dict[str, Any]], parent_ids: list[str], test: bool = False) -> int:
        names = {m["id"]: m["name"] for m in self.data.members}
        if entries:
            title, text = message(entries, names)
        else:
            title, text = "✅ Chores", "No chores done by the kids yet today."
        if test:
            title = f"{title} (test)"
        dashboard = (self.data.data["settings"].get("doodle_notify") or {}).get("url") or ""
        base = dashboard or "/lovelace"
        url = f"{base}{'&' if '?' in base else '?'}tab=chores"
        data = payload(title, text, url)
        sent = 0
        for parent in self._parents(parent_ids):
            before = sent
            for phone in parent.get("phones") or []:
                try:
                    await self.hass.services.async_call("notify", phone, data, blocking=True)
                    sent += 1
                    _LOGGER.info("Chore summary sent to notify.%s (%s)", phone, parent["name"])
                except Exception as err:  # noqa: BLE001 - keep going with the other phones
                    _LOGGER.warning("Chore summary: notify.%s failed: %s", phone, err)
            if sent > before:
                self.data.set_pending(parent["id"], url)
        return sent

    async def async_test(self, parent_id: str) -> int:
        """Send what would go out now (or today's chores so far) to one parent."""
        entries = list(self.data.data.get("chore_queue") or []) or self.data.kid_chores_today(dt_util.now().date().isoformat())
        return await self.async_send(entries, [parent_id], test=True)
