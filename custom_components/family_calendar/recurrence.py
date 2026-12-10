"""Date helpers and recurring-event expansion.

Pure Python (only python-dateutil, which Home Assistant ships), so it can be
unit tested without Home Assistant.

Times are stored as local wall-clock strings in Home Assistant's time zone:
  all-day events: "YYYY-MM-DD"        (end is exclusive, like iCalendar)
  timed events:   "YYYY-MM-DDTHH:MM"
That keeps a "every Monday 08:00" event at 08:00 across daylight-saving changes.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
import re
from typing import Any

from dateutil.rrule import rrulestr

FMT_DATE = "%Y-%m-%d"
FMT_DT = "%Y-%m-%dT%H:%M"
MAX_OCCURRENCES = 2000

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}")
_UNTIL_UTC = re.compile(r"(UNTIL=\d{8}T\d{6})Z", re.IGNORECASE)


def parse(value: str) -> datetime:
    """'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM[...]' -> naive datetime."""
    value = str(value).strip()
    if "T" in value:
        return datetime.strptime(value[:16], FMT_DT)
    return datetime.strptime(value[:10], FMT_DATE)


def fmt(value: datetime, all_day: bool) -> str:
    """Naive datetime -> storage string."""
    return value.strftime(FMT_DATE if all_day else FMT_DT)


def parse_date(value: str) -> date:
    """'YYYY-MM-DD' -> date."""
    return datetime.strptime(str(value)[:10], FMT_DATE).date()


def clean_rrule(rule: str | None) -> str | None:
    """Normalise an RRULE: drop the 'RRULE:' prefix, make UNTIL naive."""
    if not rule:
        return None
    rule = str(rule).strip()
    if rule.upper().startswith("RRULE:"):
        rule = rule[6:]
    rule = _UNTIL_UTC.sub(r"\1", rule)
    return rule or None


def duration(event: dict[str, Any]) -> timedelta:
    """Length of one occurrence (at least one day for all-day events)."""
    start = parse(event["start"])
    end = parse(event.get("end") or event["start"])
    dur = end - start
    if event.get("all_day"):
        return max(dur, timedelta(days=1))
    return max(dur, timedelta(0))


def _overlaps(start: datetime, dur: timedelta, rs: datetime, re_: datetime) -> bool:
    if start >= re_:
        return False
    if dur == timedelta(0):
        return start >= rs
    return start + dur > rs


def _occurrence(event: dict[str, Any], start: datetime, dur: timedelta, key: str | None) -> dict[str, Any]:
    all_day = bool(event.get("all_day"))
    occ = dict(event)
    occ.pop("exdates", None)
    occ["start"] = fmt(start, all_day)
    occ["end"] = fmt(start + dur, all_day)
    occ["occurrence"] = key
    occ["recurring"] = key is not None
    return occ


def build_rule(event: dict[str, Any]):
    """The dateutil rule of a recurring event, or None."""
    rule = clean_rrule(event.get("rrule"))
    if not rule:
        return None
    try:
        return rrulestr(rule, dtstart=parse(event["start"]))
    except (ValueError, TypeError):
        return None


def expand(event: dict[str, Any], range_start: datetime, range_end: datetime) -> list[dict[str, Any]]:
    """All occurrences of an event that overlap [range_start, range_end)."""
    start = parse(event["start"])
    dur = duration(event)
    rule = build_rule(event)
    if rule is None:
        return [_occurrence(event, start, dur, None)] if _overlaps(start, dur, range_start, range_end) else []

    all_day = bool(event.get("all_day"))
    skip = set(event.get("exdates") or [])
    out: list[dict[str, Any]] = []
    for occ_start in rule.between(range_start - dur, range_end, inc=True):
        if not _overlaps(occ_start, dur, range_start, range_end):
            continue
        key = fmt(occ_start, all_day)
        if key in skip:
            continue
        out.append(_occurrence(event, occ_start, dur, key))
        if len(out) >= MAX_OCCURRENCES:
            break
    return out


def expand_all(events: list[dict[str, Any]], range_start: datetime, range_end: datetime) -> list[dict[str, Any]]:
    """Occurrences of many events, sorted by start then title."""
    out: list[dict[str, Any]] = []
    for event in events:
        out.extend(expand(event, range_start, range_end))
    out.sort(key=lambda e: (e["start"][:10], 0 if e.get("all_day") else 1, e["start"], e.get("title", "")))
    return out


def is_occurrence(event: dict[str, Any], key: str) -> bool:
    """True when `key` is a (not removed) occurrence start of the event."""
    try:
        when = parse(key)
    except ValueError:
        return False
    rule = build_rule(event)
    if rule is None:
        return fmt(parse(event["start"]), bool(event.get("all_day"))) == fmt(when, bool(event.get("all_day")))
    hits = rule.between(when, when, inc=True)
    return bool(hits) and key not in (event.get("exdates") or [])


def until_before(rule: str, occurrence: str) -> str:
    """Cut an RRULE so its last occurrence is before `occurrence`."""
    parts = [p for p in clean_rrule(rule).split(";") if p and not p.upper().startswith(("UNTIL=", "COUNT="))]
    last = parse(occurrence) - timedelta(seconds=1)
    parts.append("UNTIL=" + last.strftime("%Y%m%dT%H%M%S"))
    return ";".join(parts)


# ---------------------------------------------------------------- chores


def chore_due(chore: dict[str, Any], day: date) -> bool:
    """Is a chore due on `day`?"""
    repeat = chore.get("repeat") or {}
    kind = repeat.get("type", "daily")
    since = chore.get("since")
    if since and DATE_RE.match(str(since)) and day < parse_date(since):
        return False
    if kind == "once":
        return bool(repeat.get("date")) and parse_date(repeat["date"]) == day
    if kind == "weekdays":
        return day.weekday() < 5
    if kind == "monthly":
        # on that day of the month; the 31st falls on the last day of shorter months
        want = int(repeat.get("day") or 1)
        last = (date(day.year + day.month // 12, day.month % 12 + 1, 1) - timedelta(days=1)).day
        return day.day == min(want, last)
    if kind == "weekly":
        days = repeat.get("days")
        return day.weekday() in (days if days else [parse_date(since).weekday() if since else 0])
    return True  # daily
