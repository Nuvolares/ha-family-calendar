"""Tests for recipes.py: recent meals and ingredients for a shopping list (no Cookidoo needed)."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "recipes", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "recipes.py"
)
recipes = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(recipes)

SOUP = {"id": "r1", "name": "Tomato soup", "url": "https://x/r1", "image": ""}


def test_recent_meals_newest_first_each_once():
    meals = {
        "2026-12-01": {"dinner": "Tacos"},
        "2026-12-05": {"dinner": "Tomato soup", "lunch": "tacos"},
        "2026-12-10": {"dinner": "Pizza"},
        "2025-01-01": {"dinner": "Too old"},
    }
    linked = {"2026-12-05": {"dinner": SOUP}}
    out = recipes.recent_meals(meals, linked, "2026-12-18")
    assert [m["text"] for m in out] == ["Pizza", "Tomato soup", "tacos"]
    assert out[1]["recipe"] == SOUP
    assert out[0]["recipe"] is None


def test_ingredients_added_with_recipe_note():
    ops = recipes.plan_ingredients([("onions", "100 g"), ("water", "150 g")], "Soup", "https://x/s", [])
    assert ops == [{"op": "add", "item": "onions", "description": "100 g for [Soup](https://x/s)"}]


def test_item_already_on_the_list_gets_the_recipe_added():
    existing = [{"uid": "u1", "summary": "Milk", "status": "needs_action", "description": "2 for [Pie](https://x/p)"}]
    ops = recipes.plan_ingredients([("milk", "1/4 gal")], "Soup", "https://x/s", existing)
    assert ops == [{"op": "update", "uid": "u1", "item": "Milk",
                    "description": "2 for [Pie](https://x/p) + 1/4 gal for [Soup](https://x/s)"}]


def test_same_recipe_is_not_added_twice():
    existing = [{"uid": "u1", "summary": "Milk", "status": "needs_action", "description": "1/4 gal for [Soup](https://x/s)"}]
    assert recipes.plan_ingredients([("Milk", "1/4 gal")], "Soup", "https://x/s", existing) == []


def test_ticked_off_item_does_not_count():
    existing = [{"uid": "u1", "summary": "Milk", "status": "completed"}]
    ops = recipes.plan_ingredients([("milk", "1 cup")], "Soup", None, existing)
    assert ops == [{"op": "add", "item": "milk", "description": "1 cup for Soup"}]


def test_same_ingredient_twice_in_a_recipe_is_one_line():
    ops = recipes.plan_ingredients([("garlic", "2"), ("Garlic", "1")], "Soup", None, [])
    assert ops == [{"op": "add", "item": "garlic", "description": "2 + 1 for Soup"}]


SOUP_NOTE = "1/4 gal for [Soup](https://x/s)"


def test_strip_note_takes_out_only_that_recipe():
    assert recipes.strip_note(f"2 for [Pie](https://x/p) + {SOUP_NOTE}", SOUP_NOTE) == "2 for [Pie](https://x/p)"
    assert recipes.strip_note(f"{SOUP_NOTE} + 2 for [Pie](https://x/p)", SOUP_NOTE) == "2 for [Pie](https://x/p)"
    assert recipes.strip_note(SOUP_NOTE, SOUP_NOTE) == ""
    assert recipes.strip_note("my own note", SOUP_NOTE) == "my own note"


def test_undo_removes_added_items_and_trims_shared_ones():
    items = [
        {"uid": "a", "summary": "milk", "description": SOUP_NOTE},
        {"uid": "b", "summary": "Eggs", "description": "2 for [Pie](https://x/p) + 2 for [Soup](https://x/s)"},
        {"uid": "c", "summary": "Butter", "description": "the good one"},
    ]
    added = [
        {"name": "milk", "note": SOUP_NOTE, "new": True},
        {"name": "eggs", "note": "2 for [Soup](https://x/s)", "new": False},
        {"name": "butter", "note": "1 for [Soup](https://x/s)", "new": True},  # rewritten by you: left alone
    ]
    assert recipes.plan_undo(items, added) == [
        {"op": "remove", "uid": "a"},
        {"op": "update", "uid": "b", "description": "2 for [Pie](https://x/p)"},
    ]


def test_undo_keeps_an_added_item_that_another_recipe_needs_now():
    items = [{"uid": "a", "summary": "milk", "description": f"{SOUP_NOTE} + 1 cup for [Pie](https://x/p)"}]
    ops = recipes.plan_undo(items, [{"name": "milk", "note": SOUP_NOTE, "new": True}])
    assert ops == [{"op": "update", "uid": "a", "description": "1 cup for [Pie](https://x/p)"}]
