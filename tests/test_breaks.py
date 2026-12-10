"""Tests for breaks.py: school breaks, vacations and resting chores."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "breaks", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "breaks.py"
)
breaks = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(breaks)


def test_clean_break():
    out = breaks.clean_break({"kind": "vacation", "start": "2027-01-05", "end": "2027-01-02", "members": ["a", "zz"]}, ["a", "b"])
    assert out == {"title": "Vacation", "emoji": "", "kind": "vacation", "start": "2027-01-02", "end": "2027-01-05", "members": ["a"]}
    assert breaks.clean_break({"start": "2027-03-10"}, [])["end"] == "2027-03-10"
    assert breaks.clean_break({"kind": "x", "start": "2027-03-10"}, [])["kind"] == "school"
    for bad in ({}, {"start": "2027-02-30"}, {"start": "soon"}):
        try:
            breaks.clean_break(bad, [])
        except ValueError:
            continue
        raise AssertionError(bad)


def test_titles():
    assert breaks.is_break_title("Spring Break")
    assert breaks.is_break_title("NO SCHOOL")
    assert breaks.is_break_title("Thanksgiving Holiday")
    assert not breaks.is_break_title("Breakfast club")
    assert not breaks.is_break_title("Math test")


def test_kinds_and_pause():
    items = [
        {"start": "2026-12-21", "end": "2027-01-01", "kind": "school", "members": ["kid"]},
        {"start": "2026-12-26", "end": "2026-12-30", "kind": "vacation", "members": []},
    ]
    assert breaks.kinds_on("2026-12-22", "kid", items) == {"school"}
    assert breaks.kinds_on("2026-12-22", "mom", items) == set()
    assert breaks.kinds_on("2026-12-22", "", items) == {"school"}  # a chore for anyone
    assert breaks.kinds_on("2026-12-27", "kid", items) == {"school", "vacation"}
    assert breaks.paused("school", {"school"}) and not breaks.paused("school", set())
    assert breaks.paused("vacation", {"vacation"}) and not breaks.paused("vacation", {"school"})
    assert not breaks.paused("only", {"school"}) and breaks.paused("only", set()) and breaks.paused("only", {"school", "vacation"})
    assert not breaks.paused("", {"school", "vacation"})
