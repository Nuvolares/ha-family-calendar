"""Limits for kids signed in with their own Home Assistant account: pure helpers (unit-tested)."""

from __future__ import annotations

import re
from typing import Any

PAGES = ("overview", "calendar", "chores", "lists", "meals", "doodles")
CALENDAR = ("own", "own_family", "all")
MEALS = ("hide", "view", "edit")
TODO_RE = re.compile(r"^todo\.[a-z0-9_]{1,120}$")

# A kid may never do these, whatever the limits say.
NEVER = {
    "settings/save", "member/save", "member/delete", "member/reorder", "member/calendars",
    "source/save", "source/delete", "todo/save", "todo/delete", "todo/remind", "todo/assign",
    "chores/test", "chore/save", "chore/delete", "reward/save", "reward/delete", "reward/undo",
    "doodle/delete", "pin/set", "break/save", "break/delete",
}
EVENT_ACTIONS = {"event/create", "event/update", "event/delete"}


def defaults() -> dict[str, Any]:
    return {"calendar": "own", "events": False, "meals": "view", "pages": [], "lists": []}


def clean_limits(raw: Any) -> dict[str, Any]:
    """Validate a kid's limits from the card."""
    raw = raw if isinstance(raw, dict) else {}
    out = defaults()
    if raw.get("calendar") in CALENDAR:
        out["calendar"] = raw["calendar"]
    out["events"] = raw.get("events") is True
    if raw.get("meals") in MEALS:
        out["meals"] = raw["meals"]
    # pages left out of the kid's menu (at least one page stays)
    hidden = [p for p in dict.fromkeys(raw.get("pages") or []) if p in PAGES]
    out["pages"] = hidden if len(hidden) < len(PAGES) else []
    # lists the kid sees (none = all)
    out["lists"] = [x for x in dict.fromkeys(raw.get("lists") or []) if isinstance(x, str) and TODO_RE.match(x)][:30]
    return out


def may(action: str, limits: dict[str, Any] | None) -> bool:
    """May a kid with these limits run this action?"""
    if action in NEVER:
        return False
    limits = {**defaults(), **(limits or {})}
    if action in EVENT_ACTIONS:
        return bool(limits["events"])
    if action in ("meal/set", "meal/ingredients"):
        return limits["meals"] == "edit"
    return True
