"""Tests for meal_sync.py: meal plan ⇄ Cookidoo planner decisions (no Cookidoo needed)."""

import importlib.util
from datetime import date
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "meal_sync", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "meal_sync.py"
)
ms = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ms)

D = "2026-12-20"
SOUP = {"id": "r1", "name": "Soup", "url": "", "image": ""}
PIE = {"id": "r2", "name": "Pie", "url": "", "image": ""}


def test_planned_in_the_cookidoo_app_comes_to_the_meal_plan():
    out = ms.diff({}, {}, {D: [SOUP]}, [D])
    assert out == {"to_fc": [(D, SOUP)], "from_fc": [], "to_ck": [], "from_ck": []}


def test_removed_in_the_cookidoo_app_leaves_the_meal_plan():
    out = ms.diff({D: {"dinner": SOUP}}, {D: ["r1"]}, {}, [D])
    assert out["from_fc"] == [(D, "dinner", "r1")] and not out["to_fc"] and not out["to_ck"]


def test_planned_here_and_never_sent_goes_to_cookidoo():
    out = ms.diff({D: {"dinner": PIE}}, {}, {}, [D])
    assert out["to_ck"] == [(D, PIE)]


def test_in_step_means_nothing_to_do():
    out = ms.diff({D: {"dinner": SOUP}}, {D: ["r1"]}, {D: [SOUP]}, [D])
    assert out == {"to_fc": [], "from_fc": [], "to_ck": [], "from_ck": []}


def test_removed_here_is_not_brought_back():
    # removed in the meal plan and already removed in Cookidoo (seen updated on send)
    assert ms.diff({}, {}, {}, [D]) == {"to_fc": [], "from_fc": [], "to_ck": [], "from_ck": []}


def test_pick_slot_dinner_or_next_free():
    slots = ["Breakfast", "Lunch", "Dinner", "Snack"]
    assert ms.pick_slot({}, "dinner", slots) == "dinner"
    assert ms.pick_slot({"dinner": "Tacos"}, "dinner", slots) == "snack"
    assert ms.pick_slot({"dinner": "x", "snack": "y"}, "dinner", slots) == "breakfast"
    assert ms.pick_slot({"breakfast": "a", "lunch": "b", "dinner": "c", "snack": "d"}, "dinner", slots) == "dinner"


def test_still_planned_only_counts_today_and_later():
    fc = {"2026-12-01": {"dinner": SOUP}, D: {"lunch": PIE}}
    assert ms.still_planned("r2", fc, "2026-12-18")
    assert not ms.still_planned("r1", fc, "2026-12-18")


def test_window_is_four_weeks_from_today():
    w = ms.window(date(2026, 12, 18))
    assert w[0] == "2026-12-18" and len(w) == 28


def test_new_key_by_day():
    assert ms.new_key({}) == "m1"
    assert ms.new_key({"m1": "Soup", "dinner": "Tacos"}) == "m2"
    assert ms.new_key({"m1": "Soup", "m2": ""}) == "m2"


def test_removed_here_while_not_running_is_removed_in_cookidoo():
    # both sides had it last time; now only Cookidoo has it
    out = ms.diff({}, {D: ["r1"]}, {D: [SOUP]}, [D])
    assert out["from_ck"] == [(D, "r1")] and not out["to_fc"] and not out["from_fc"]
