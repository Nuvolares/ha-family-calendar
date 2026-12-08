"""Chore summary for parents: pure helpers (no Home Assistant imports, unit-tested).

Kids tick chores off; the integration collects them and sends the parents one
message per interval instead of one per chore.
"""

from __future__ import annotations

from typing import Any

EVERY = (30, 60, 120)  # minutes between summaries


def clean_every(value: Any) -> int:
    try:
        minutes = int(value)
    except (TypeError, ValueError):
        return 60
    return minutes if minutes in EVERY else 60


def due(hour: int, minute: int, every: int) -> bool:
    """Is a summary due at this clock time (checked at :00 and :30)?"""
    if every == 30:
        return minute in (0, 30)
    if minute != 0:
        return False
    return every == 60 or hour % 2 == 0


def queue_add(queue: list[dict[str, Any]], entry: dict[str, Any]) -> list[dict[str, Any]]:
    """Add a done chore (once per chore and day)."""
    rest = [e for e in queue if not (e["chore"] == entry["chore"] and e["day"] == entry["day"])]
    return [*rest, entry][-200:]


def queue_remove(queue: list[dict[str, Any]], chore: str, day: str) -> list[dict[str, Any]]:
    """A chore was un-ticked before the summary went out."""
    return [e for e in queue if not (e["chore"] == chore and e["day"] == day)]


def message(entries: list[dict[str, Any]], names: dict[str, str]) -> tuple[str, str]:
    """(title, message): one line per kid with their chores and stars, in the order they were done."""
    kids: dict[str, list[dict[str, Any]]] = {}
    for entry in entries:
        kids.setdefault(entry["member"], []).append(entry)
    count = len(entries)
    title = f"✅ {count} {'chore' if count == 1 else 'chores'} done"
    lines = []
    for member, done in kids.items():
        stars = sum(int(e.get("stars") or 0) for e in done)
        chores = ", ".join(f"{e.get('emoji') or '✔️'} {e['title']}" for e in done)
        lines.append(f"{names.get(member, 'Someone')} (⭐ {stars}): {chores}")
    return title, "\n".join(lines)


def payload(title: str, text: str, url: str) -> dict[str, Any]:
    """notify.mobile_app_* data: with sound; tapping it opens the Chores page."""
    return {
        "title": title,
        "message": text,
        "data": {
            "url": url,  # iOS
            "clickAction": url,  # Android
            "tag": "family-chores",
            "push": {"sound": "default"},
            "channel": "Family chores",
            "importance": "high",
        },
    }
