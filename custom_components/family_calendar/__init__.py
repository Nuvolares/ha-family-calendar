"""Family Calendar: a family calendar, chore chart and meal plan; lists use HA's to-do lists.

All data stays in Home Assistant (.storage/family_calendar). The integration
serves its own dashboard card (custom:family-calendar-card) and exposes:
  calendar.family_calendar            every event
  calendar.family_calendar_<member>   one per family member
  sensor.family_calendar_<member>_chores   chores left today + stars
"""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv, entity_registry as er
from homeassistant.core import ServiceCall
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from .arrive import ArrivalReminders
from .bell import DoorbellActions
from .chorenotify import ChoreDigest
from .const import DOMAIN, FRONTEND_FILE, FRONTEND_URL, PLATFORMS, VERSION
from .meal_sync import CookidooMeals
from .photos import FOLDER as PHOTO_FOLDER, URL as PHOTO_URL
from .store import FamilyData
from .websocket import async_register_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type FamilyConfigEntry = ConfigEntry[FamilyData]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the card and register the websocket API (once per HA start)."""
    path = Path(__file__).parent / "frontend" / FRONTEND_FILE
    # members' own photos (random file names, see photos.py)
    photos = Path(hass.config.path(PHOTO_FOLDER))
    await hass.async_add_executor_job(lambda: photos.mkdir(parents=True, exist_ok=True))
    await hass.http.async_register_static_paths([
        StaticPathConfig(FRONTEND_URL, str(path), False),
        StaticPathConfig(PHOTO_URL, str(photos), True),
    ])
    add_extra_js_url(hass, f"{FRONTEND_URL}?v={VERSION}")
    async_register_websocket(hass)

    async def _reset_pin(call: ServiceCall) -> None:
        data = hass.data.get(DOMAIN)
        if data is None:
            raise HomeAssistantError("Family Calendar is not set up")
        await data.reset_pin()

    # For a forgotten parent PIN; only HA admins can run it.
    async_register_admin_service(hass, DOMAIN, "reset_pin", _reset_pin)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: FamilyConfigEntry) -> bool:
    """Load the family data and create the entities."""
    data = FamilyData(hass)
    await data.async_load()

    def _reload() -> None:
        # Members were added, removed or renamed: rebuild the entities.
        hass.config_entries.async_schedule_reload(entry.entry_id)

    data.on_structure_change = _reload
    # Settings → Overview → Doorbell → Additional actions
    bell = DoorbellActions(hass, data)
    data.on_screen_change = bell.async_update
    bell.async_update()
    entry.async_on_unload(bell.async_stop)
    # list reminders when a family member arrives at a list's zone
    reminders = ArrivalReminders(hass, data)
    data.reminders = reminders
    reminders.async_start()
    entry.async_on_unload(reminders.async_stop)
    # the kids' done chores, collected and sent to the parents every 30 / 60 / 120 minutes
    digest = ChoreDigest(hass, data)
    data.chore_digest = digest
    digest.async_start()
    entry.async_on_unload(digest.async_stop)

    async def _fill_phones(_hass: HomeAssistant) -> None:
        # once: members linked to a Person get that person's Companion apps as their phones
        await data.async_fill_phones()
        await data.async_refresh_cal_breaks()

    async def _breaks(_now) -> None:
        # school breaks found in calendars ("Winter Break", "No School"): chores rest on those days
        await data.async_refresh_cal_breaks()

    entry.async_on_unload(async_track_time_interval(hass, _breaks, timedelta(minutes=30)))

    # optional: meal plan ⇄ Cookidoo planner (Settings → Meals); does nothing while off
    meals_sync = CookidooMeals(hass, data)
    data.cookidoo_meals = meals_sync

    async def _meals(_now=None) -> None:
        await meals_sync.poll()

    entry.async_on_unload(async_track_time_interval(hass, _meals, timedelta(minutes=5)))
    entry.async_on_unload(async_at_started(hass, _meals))

    entry.async_on_unload(async_at_started(hass, _fill_phones))

    # Up to 0.2.0 the integration made its own to-do lists; the card now uses
    # Home Assistant's lists, so remove those old entities.
    registry = er.async_get(hass)
    for reg_entry in er.async_entries_for_config_entry(registry, entry.entry_id):
        if reg_entry.domain == "todo":
            registry.async_remove(reg_entry.entity_id)
    entry.runtime_data = data
    hass.data[DOMAIN] = data
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: FamilyConfigEntry) -> bool:
    """Unload the entities; the data stays on disk."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        hass.data.pop(DOMAIN, None)
    return unloaded
