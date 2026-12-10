"""Tests for kids.py: what a kid signed in with their own account may do."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "kids", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "kids.py"
)
kids = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kids)


def test_clean_limits():
    assert kids.clean_limits(None) == kids.defaults()
    out = kids.clean_limits({"calendar": "own_family", "events": True, "meals": "hide", "pages": ["meals", "nope"], "lists": ["todo.kids", "x.y"]})
    assert out == {"calendar": "own_family", "events": True, "meals": "hide", "pages": ["meals"], "lists": ["todo.kids"]}
    assert kids.clean_limits({"events": "yes"})["events"] is False
    assert kids.clean_limits({"pages": list(kids.PAGES)})["pages"] == []  # never hide every page


def test_may():
    assert not kids.may("settings/save", {"events": True})
    assert not kids.may("chore/save", None) and not kids.may("doodle/delete", None)
    assert kids.may("chore/toggle", None) and kids.may("doodle/save", None)
    assert not kids.may("event/create", None)
    assert kids.may("event/update", {"events": True})
    assert not kids.may("meal/set", {"meals": "view"})
    assert kids.may("meal/set", {"meals": "edit"})
