"""Calendar entities: one for the whole family and one per member.

They work with HA's Calendar panel (view, add, edit, delete) and with calendar
triggers in automations ("30 minutes before an event of Alex ...").
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
import logging
import re
from typing import Any

from homeassistant.components.calendar import CalendarEntity, CalendarEntityFeature, CalendarEvent
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from . import FamilyConfigEntry
from . import recurrence as rec
from .entity import FamilyEntity
from .store import FamilyData

_LOGGER = logging.getLogger(__name__)
LINKED = "linked:"


async def async_setup_entry(hass: HomeAssistant, entry: FamilyConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    data = entry.runtime_data
    # No extra calendars where you already have one: no family calendar when the
    # family events live in e.g. Google, no member calendar when the member has a
    # linked calendar of their own.
    entities: list[FamilyCalendar] = [] if data.family_calendar else [FamilyCalendar(data, None)]
    entities += [FamilyCalendar(data, m) for m in data.members if not data.linked_calendars(m["id"], include_hidden=True)]
    wanted = {e.unique_id for e in entities}
    registry = er.async_get(hass)
    for reg_entry in er.async_entries_for_config_entry(registry, entry.entry_id):
        if reg_entry.domain == "calendar" and reg_entry.unique_id not in wanted:
            registry.async_remove(reg_entry.entity_id)
    async_add_entities(entities)


def _local(value: date | datetime) -> datetime:
    """HA date/aware datetime -> naive local datetime."""
    if isinstance(value, datetime):
        return dt_util.as_local(value).replace(tzinfo=None) if value.tzinfo else value
    return datetime.combine(value, datetime.min.time())


def _ha(value: str, all_day: bool) -> date | datetime:
    """Stored string -> date (all day) or aware datetime."""
    parsed = rec.parse(value)
    if all_day:
        return parsed.date()
    return parsed.replace(tzinfo=dt_util.get_default_time_zone())


def _to_ha_event(occ: dict[str, Any]) -> CalendarEvent:
    all_day = bool(occ.get("all_day"))
    end = _ha(occ["end"], all_day)
    start = _ha(occ["start"], all_day)
    if not all_day and end <= start:
        end = start + timedelta(minutes=1)  # HA requires end > start
    title = f"{occ['emoji']} {occ['title']}" if occ.get("emoji") else occ["title"]
    return CalendarEvent(
        start=start,
        end=end,
        summary=title,
        description=occ.get("notes") or None,
        location=occ.get("location") or None,
        uid=occ["id"],
        recurrence_id=occ.get("occurrence"),
        rrule=occ.get("rrule") or None,
    )


def _parse_ha(value: Any) -> date | datetime | None:
    """calendar.get_events start/end -> date or aware datetime."""
    if not value:
        return None
    if isinstance(value, (date, datetime)):
        return value
    if "T" in str(value):
        parsed = dt_util.parse_datetime(str(value))
        return dt_util.as_local(parsed) if parsed else None
    return dt_util.parse_date(str(value))


WHO_RE = re.compile(r"👪 Who:[ \t]*(.*?)[ \t]*(?:\(#[a-z0-9]+\))?[ \t]*$")


def _who(description: str | None) -> list[str]:
    """Names from the card's '👪 Who: Alex, Mia' line (lower case)."""
    match = WHO_RE.search(description or "")
    return [n.strip().lower() for n in match.group(1).split(",") if n.strip()] if match else []


def _not_linked(uid: str) -> None:
    if uid.startswith(LINKED):
        raise HomeAssistantError("This event belongs to a linked calendar. Change it in that calendar.")


def _from_ha(event: dict[str, Any]) -> dict[str, Any]:
    """HA create/update payload -> our event fields."""
    start = event["dtstart"]
    end = event.get("dtend") or start
    all_day = not isinstance(start, datetime)
    return {
        "title": event.get("summary", ""),
        "all_day": all_day,
        "start": rec.fmt(_local(start), all_day),
        "end": rec.fmt(_local(end), all_day),
        "notes": event.get("description") or "",
        "location": event.get("location") or "",
        "rrule": event.get("rrule") or None,
    }


class FamilyCalendar(FamilyEntity, CalendarEntity):
    """All family events, or the events of one member."""

    _attr_supported_features = (
        CalendarEntityFeature.CREATE_EVENT | CalendarEntityFeature.DELETE_EVENT | CalendarEntityFeature.UPDATE_EVENT
    )

    def __init__(self, data: FamilyData, member: dict[str, Any] | None) -> None:
        super().__init__(data, f"calendar_{member['id']}" if member else "calendar")
        self.member_id = member["id"] if member else None
        self._attr_name = member["name"] if member else None
        self._attr_icon = "mdi:account-circle" if member else "mdi:calendar-heart"

    def _between(self, start: datetime, end: datetime) -> list[dict[str, Any]]:
        return self.data.events_between(start, end, self.member_id)

    @property
    def event(self) -> CalendarEvent | None:
        now = dt_util.now().replace(tzinfo=None)
        for occ in self._between(now - timedelta(days=1), now + timedelta(days=60)):
            ends = rec.parse(occ["end"])
            if ends > now or (ends == rec.parse(occ["start"]) and ends >= now):
                return _to_ha_event(occ)
        return None

    async def async_get_events(self, hass: HomeAssistant, start_date: datetime, end_date: datetime) -> list[CalendarEvent]:
        events = [_to_ha_event(o) for o in self._between(_local(start_date), _local(end_date))]
        family = self.data.family_calendar
        if self.member_id:
            events += await self._linked_events(hass, self.data.linked_calendars(self.member_id), start_date, end_date)
            if family and family not in self.data.linked_calendars(self.member_id):
                # Family events kept in e.g. Google: only the ones tagged with this member.
                name = (self.data.member(self.member_id) or {}).get("name", "").lower()
                events += [e for e in await self._linked_events(hass, [family], start_date, end_date) if name in _who(e.description)]
        elif family:
            events += await self._linked_events(hass, [family], start_date, end_date)
        return events

    async def _linked_events(self, hass: HomeAssistant, entities: list[str], start: datetime, end: datetime) -> list[CalendarEvent]:
        """Events of other HA calendars (read only here)."""
        entities = [e for e in entities if hass.states.get(e)]
        if not entities:
            return []
        try:
            response = await hass.services.async_call(
                "calendar",
                "get_events",
                {"entity_id": entities, "start_date_time": start, "end_date_time": end},
                blocking=True,
                return_response=True,
            )
        except HomeAssistantError as err:
            _LOGGER.debug("Could not read linked calendars %s: %s", entities, err)
            return []
        out: list[CalendarEvent] = []
        for entity_id, payload in (response or {}).items():
            for n, item in enumerate((payload or {}).get("events", [])):
                begin, finish = _parse_ha(item.get("start")), _parse_ha(item.get("end"))
                if begin is None or finish is None:
                    continue
                out.append(
                    CalendarEvent(
                        start=begin,
                        end=finish,
                        summary=item.get("summary") or "",
                        description=item.get("description"),
                        location=item.get("location"),
                        uid=f"{LINKED}{entity_id}:{n}",
                    )
                )
        return out

    async def async_create_event(self, **kwargs: Any) -> None:
        event = _from_ha(kwargs)
        if self.member_id:
            event["members"] = [self.member_id]
        await self.data.create_event(event)

    async def async_update_event(
        self, uid: str, event: dict[str, Any], recurrence_id: str | None = None, recurrence_range: str | None = None
    ) -> None:
        _not_linked(uid)
        scope = "future" if recurrence_range == "THISANDFUTURE" else ("this" if recurrence_id else "all")
        await self.data.update_event(uid, _from_ha(event), recurrence_id, scope)

    async def async_delete_event(self, uid: str, recurrence_id: str | None = None, recurrence_range: str | None = None) -> None:
        _not_linked(uid)
        scope = "future" if recurrence_range == "THISANDFUTURE" else ("this" if recurrence_id else "all")
        await self.data.delete_event(uid, recurrence_id, scope)
