"""Tests for recurrence.py (pure Python, no Home Assistant needed)."""

from datetime import date, datetime
import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "recurrence", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "recurrence.py"
)
rec = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rec)

DEC = (datetime(2026, 12, 1), datetime(2027, 1, 1))


def test_single_timed_and_all_day():
    ev = {"title": "Dentist", "start": "2026-12-07T09:00", "end": "2026-12-07T10:00"}
    assert len(rec.expand(ev, *DEC)) == 1
    assert rec.expand(ev, datetime(2026, 12, 8), datetime(2026, 12, 9)) == []
    trip = {"title": "Trip", "all_day": True, "start": "2026-11-30", "end": "2026-12-02"}
    assert len(rec.expand(trip, *DEC)) == 1  # overlaps Dec 1


def test_weekly_with_exdate_and_until():
    ev = {
        "title": "Soccer",
        "start": "2026-12-01T17:00",
        "end": "2026-12-01T18:00",
        "rrule": "RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222T235959Z",
        "exdates": ["2026-12-08T17:00"],
    }
    starts = [o["start"] for o in rec.expand(ev, *DEC)]
    assert starts == ["2026-12-01T17:00", "2026-12-15T17:00", "2026-12-22T17:00"]
    assert all(o["recurring"] for o in rec.expand(ev, *DEC))


def test_until_before_cuts_series():
    rule = rec.until_before("FREQ=DAILY;COUNT=50", "2026-12-10T08:00")
    ev = {"title": "x", "start": "2026-12-01T08:00", "end": "2026-12-01T09:00", "rrule": rule}
    assert rec.expand(ev, *DEC)[-1]["start"] == "2026-12-09T08:00"


def test_all_day_yearly_birthday():
    ev = {"title": "Bday", "all_day": True, "start": "2020-12-24", "end": "2020-12-25", "rrule": "FREQ=YEARLY"}
    occ = rec.expand(ev, *DEC)
    assert [(o["start"], o["end"]) for o in occ] == [("2026-12-24", "2026-12-25")]


def test_bad_rule_is_single_event():
    ev = {"title": "x", "start": "2026-12-03T08:00", "end": "2026-12-03T09:00", "rrule": "FREQ=NOPE"}
    assert len(rec.expand(ev, *DEC)) == 1


def test_chore_due():
    mon = date(2026, 12, 7)
    assert rec.chore_due({"repeat": {"type": "weekly", "days": [0, 2]}}, mon)
    assert not rec.chore_due({"repeat": {"type": "weekdays"}}, date(2026, 12, 12))
    assert not rec.chore_due({"since": "2026-12-08", "repeat": {"type": "daily"}}, mon)


def test_chore_monthly():
    monthly = {"repeat": {"type": "monthly", "day": 31}}
    assert rec.chore_due(monthly, date(2027, 2, 28))
    assert not rec.chore_due(monthly, date(2027, 2, 27))
    assert rec.chore_due({"repeat": {"type": "monthly", "day": 15}}, date(2026, 12, 15))
    assert rec.chore_due(monthly, date(2026, 12, 31))
