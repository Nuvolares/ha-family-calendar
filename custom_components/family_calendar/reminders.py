"""List reminders on arrival: pure helpers (no Home Assistant imports, unit-tested).

A list can name zones and family members. When one of those members' person
entity enters one of the zones, their phones get the list's open items.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

MAX_LINES = 12
COOLDOWN = 20 * 60  # seconds: no second reminder for the same person, list and zone


def zone_state(zone_id: str, zone_name: str) -> str:
    """The state a person entity has inside this zone: 'home' for zone.home, else the zone's name."""
    return "home" if zone_id == "zone.home" else zone_name


def entered(old_state: str | None, new_state: str | None, zone: str) -> bool:
    """Did the person just arrive in the zone (and not only reconnect)?"""
    if not zone or new_state != zone:
        return False
    return old_state not in (None, "unavailable", "unknown", zone)


def items_for(items: list[dict[str, Any]], links: dict[str, list[str]], member_id: str) -> list[str]:
    """Open items for this member: not done, and not linked only to other family members."""
    out = []
    for item in items:
        if item.get("status") == "completed":
            continue
        who = links.get(str(item.get("uid") or ""), [])
        if who and member_id not in who:
            continue
        summary = str(item.get("summary") or "").strip()
        if summary:
            out.append(summary)
    return out


def message(list_name: str, place: str, items: list[str]) -> tuple[str, str]:
    """(title, message) of the reminder."""
    count = len(items)
    title = f"🛒 {list_name}: {count} {'thing' if count == 1 else 'things'} to get"
    lines = [f"• {x}" for x in items[:MAX_LINES]]
    if count > MAX_LINES:
        lines.append(f"+ {count - MAX_LINES} more")
    return title, f"You're at {place}.\n" + "\n".join(lines)


def open_url(dashboard: str, entity: str) -> str:
    """Dashboard link that opens the card on this list."""
    base = dashboard or "/lovelace"
    return f"{base}{'&' if '?' in base else '?'}list={quote(entity)}"


def payload(list_name: str, place: str, items: list[str], url: str, entity: str) -> dict[str, Any]:
    """notify.mobile_app_* data: with sound, shown even when the phone is busy, tap opens the list."""
    title, text = message(list_name, place, items)
    return {
        "title": title,
        "message": text,
        "data": {
            "url": url,  # iOS
            "clickAction": url,  # Android
            "tag": f"list-{entity}",
            # iOS: sound, and "time sensitive" so Focus modes let it through
            "push": {"sound": "default", "interruption-level": "time-sensitive"},
            # Android: its own channel with sound, shown as a heads-up
            "channel": "Family lists",
            "importance": "high",
            "priority": "high",
            "ttl": 0,
        },
    }
