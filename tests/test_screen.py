"""Tests for screen.py: validation of the shared screen settings."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "screen", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "screen.py"
)
screen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(screen)


def test_keeps_valid_settings():
    out = screen.clean_screen({
        "tabs": ["overview", "doodles", "calendar", "doodles", "nope"],
        "hidden": ["meals"],
        "home": "calendar:week",
        "idle": "60",
        "ov_view": "week",
        "ov_widgets": ["doodles", "chores", "lists"],
        "ov_lists": ["todo.shopping_list", "calendar.bad", "todo.x"],
        "ov_doodles": 8,
    })
    assert out == {
        "tabs": ["overview", "doodles", "calendar"],
        "hidden": ["meals"],
        "home": "calendar:week",
        "idle": 60,
        "ov_view": "week",
        "ov_widgets": ["doodles", "chores", "lists"],
        "ov_lists": ["todo.shopping_list", "todo.x"],
        "ov_doodles": 8,
    }


def test_drops_invalid_values():
    out = screen.clean_screen({"home": "chores:week", "idle": "soon", "ov_view": "year", "tabs": "calendar", "ov_doodles": 99})
    assert out["home"] == ""
    assert out["idle"] == 0
    assert out["ov_view"] == ""
    assert out["tabs"] == []
    assert out["ov_doodles"] == 20
    assert screen.clean_screen({"home": "overview", "idle": 99999})["idle"] == 3600
    assert screen.clean_screen({"home": "overview"})["home"] == "overview"
