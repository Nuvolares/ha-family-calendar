"""Which phones belong to which Home Assistant user.

Every Companion app registers itself (a mobile_app config entry) with the user who
signed in and its device name; its notify service is notify.mobile_app_<device name>.
So a family member linked to a Person (which belongs to a user) gets that user's phones.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any


def phones_by_user(entries: Iterable[dict[str, Any]], slugify: Callable[[str], str], exists: Callable[[str], bool] | None = None) -> dict[str, list[str]]:
    """{user_id: [notify service names]} from the mobile_app entries' data."""
    result: dict[str, list[str]] = {}
    for data in entries:
        user, name = data.get("user_id"), data.get("device_name")
        if not user or not name:
            continue
        service = slugify(f"mobile_app_{name}")
        if exists and not exists(service):
            continue
        phones = result.setdefault(user, [])
        if service not in phones:
            phones.append(service)
    for phones in result.values():
        phones.sort()
    return result


def hass_phones_by_user(hass) -> dict[str, list[str]]:
    """The same, read from Home Assistant (only phones whose notify service exists)."""
    from homeassistant.util import slugify

    return phones_by_user(
        (entry.data for entry in hass.config_entries.async_entries("mobile_app")),
        slugify,
        lambda service: hass.services.has_service("notify", service),
    )
