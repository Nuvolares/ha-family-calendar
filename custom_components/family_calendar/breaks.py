"""School breaks and vacations, and which chores rest on those days.

A break is {id, title, kind, start, end (both inclusive, YYYY-MM-DD), members ([] = everyone)}.
Kinds: "school" (school break / no school) and "vacation" (away from home).
Breaks are kept in the integration, or found in a linked calendar (e.g. the school's
Google calendar) by words in the event title when that calendar has "breaks" switched on.

A chore's "pause":
  ""         always (default)
  "school"   not on school breaks or vacations (homework, packing the school bag)
  "vacation" not on vacations (things you can't do away from home)
  "only"     only on school breaks, not on vacations (summer chores at home)
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Iterable

KINDS = ("school", "vacation")
PAUSES = ("", "school", "vacation", "only")

# words in a calendar event's title that mean "no school" (English and a few common others)
_WORDS = re.compile(
    r"\b(break|vacation|holidays?|no school|school closed|recess|day off|teacher work ?day|"
    r"inservice|in-service|staff development|ferien|vacances|vacaciones|vakantie)\b",
    re.I,
)

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def is_break_title(title: str) -> bool:
    return bool(_WORDS.search(title or ""))


def clean_break(raw: dict[str, Any], known_members: Iterable[str]) -> dict[str, Any]:
    """A break from the card: checked dates, kind and members. Raises ValueError."""
    title = str(raw.get("title") or "").strip()[:80]
    kind = raw.get("kind") if raw.get("kind") in KINDS else "school"
    start, end = str(raw.get("start") or ""), str(raw.get("end") or raw.get("start") or "")
    if not _DATE.match(start) or not _DATE.match(end):
        raise ValueError("A break needs a start and end date")
    date.fromisoformat(start), date.fromisoformat(end)  # real dates
    if end < start:
        start, end = end, start
    known = set(known_members)
    members = [m for m in dict.fromkeys(raw.get("members") or []) if m in known]
    return {
        "title": title or ("Vacation" if kind == "vacation" else "School break"),
        "emoji": str(raw.get("emoji") or "").strip()[:8],
        "kind": kind,
        "start": start,
        "end": end,
        "members": members,
    }


def kinds_on(day: str, member: str, breaks: Iterable[dict[str, Any]]) -> set[str]:
    """Which kinds of break a member has on a day ("" member = a chore for anyone: any break counts)."""
    out: set[str] = set()
    for b in breaks:
        if b.get("start", "") <= day <= b.get("end", "") and (not b.get("members") or not member or member in b["members"]):
            out.add(b.get("kind") or "school")
    return out


def paused(pause: str, kinds: set[str]) -> bool:
    """Does a chore with this pause rest on a day with these break kinds?"""
    if pause == "school":
        return bool(kinds)
    if pause == "vacation":
        return "vacation" in kinds
    if pause == "only":
        return "school" not in kinds or "vacation" in kinds
    return False
