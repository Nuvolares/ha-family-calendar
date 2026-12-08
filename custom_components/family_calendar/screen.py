"""Screen settings shared by every card: menu order, home screen, idle return, Overview."""

from __future__ import annotations

import re
from typing import Any

TABS = ("overview", "calendar", "chores", "lists", "meals", "doodles")
VIEWS = ("day", "week", "month", "schedule")
WIDGETS = ("doodles", "chores", "meals", "lists")
TODO_RE = re.compile(r"^todo\.[a-z0-9_]{1,120}$")
ENTITY_RE = re.compile(r"^[a-z_]{1,40}\.[a-z0-9_]{1,120}$")
CAMERA_RE = re.compile(r"^camera\.[a-z0-9_]{1,120}$")
STILL_RE = re.compile(r"^(image|camera)\.[a-z0-9_]{1,120}$")


def _pick(values: Any, allowed: tuple[str, ...]) -> list[str]:
    return [v for v in dict.fromkeys(values if isinstance(values, list) else []) if v in allowed]


def _int(value: Any, default: int, low: int, high: int) -> int:
    try:
        return max(low, min(int(value), high))
    except (TypeError, ValueError):
        return default


def clean_screen(raw: dict[str, Any]) -> dict[str, Any]:
    """Validate the screen settings sent by the card."""
    home = str(raw.get("home") or "")
    tab, _, view = home.partition(":")
    if tab not in TABS or (view and (tab != "calendar" or view not in VIEWS)):
        home = ""
    ov_view = str(raw.get("ov_view") or "")
    return {
        "tabs": _pick(raw.get("tabs"), TABS),
        "hidden": _pick(raw.get("hidden"), TABS),
        "home": home,
        "idle": _int(raw.get("idle"), 0, 0, 3600),
        "ov_view": ov_view if ov_view in (*VIEWS, "none") else "",
        "ov_widgets": _pick(raw.get("ov_widgets"), WIDGETS),
        "ov_lists": [t for t in dict.fromkeys(raw.get("ov_lists") or []) if isinstance(t, str) and TODO_RE.match(t)][:20],
        "ov_doodles": _int(raw.get("ov_doodles"), 5, 1, 20),
        # Doorbell: while bell_entity is in bell_state (an event entity: for bell_hold seconds
        # after each ring) the Overview shows bell_camera live instead of the doodles.
        "bell_entity": bell if ENTITY_RE.match(bell := str(raw.get("bell_entity") or "")) else "",
        "bell_state": str(raw.get("bell_state") or "on").strip()[:40] or "on",
        "bell_camera": cam if CAMERA_RE.match(cam := str(raw.get("bell_camera") or "")) else "",
        "bell_hold": _int(raw.get("bell_hold"), 60, 5, 600),
        # picture shown until the live stream plays ("" = automatic: an image of the camera's device)
        "bell_still": still if STILL_RE.match(still := str(raw.get("bell_still") or "")) else "",
    }
