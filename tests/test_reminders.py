"""Tests for reminders.py: list reminders when arriving at a zone."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "reminders", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "reminders.py"
)
rem = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rem)


def test_zone_and_arrival():
    assert rem.zone_state("zone.home", "Home") == "home"
    assert rem.zone_state("zone.grocery_store", "Grocery Store") == "Grocery Store"
    assert rem.entered("not_home", "Grocery Store", "Grocery Store")
    assert rem.entered("home", "Grocery Store", "Grocery Store")
    assert not rem.entered("Grocery Store", "Grocery Store", "Grocery Store")  # already there
    assert not rem.entered("unavailable", "Grocery Store", "Grocery Store")  # phone reconnected
    assert not rem.entered(None, "Grocery Store", "Grocery Store")  # Home Assistant started
    assert not rem.entered("not_home", "Bakery", "Grocery Store")


def test_items_for_member():
    items = [
        {"uid": "1", "summary": "Milk", "status": "needs_action"},
        {"uid": "2", "summary": "Eggs", "status": "completed"},
        {"uid": "3", "summary": "Lego", "status": "needs_action"},
        {"uid": "4", "summary": "Bread", "status": "needs_action"},
    ]
    links = {"3": ["kid"], "4": ["mom", "kid"]}
    assert rem.items_for(items, links, "mom") == ["Milk", "Bread"]
    assert rem.items_for(items, links, "kid") == ["Milk", "Lego", "Bread"]


def test_message_and_payload():
    items = [f"Item {n}" for n in range(15)]
    title, text = rem.message("Groceries", "Kroger", items)
    assert title == "🛒 Groceries: 15 things to get"
    assert text.startswith("You're at Kroger.\n• Item 0")
    assert text.endswith("+ 3 more")
    assert rem.message("Groceries", "Kroger", ["Milk"])[0] == "🛒 Groceries: 1 thing to get"
    url = rem.open_url("/wall-panel/family", "todo.shopping_list")
    assert url == "/wall-panel/family?list=todo.shopping_list"
    data = rem.payload("Groceries", "Kroger", ["Milk"], url, "todo.shopping_list")["data"]
    assert data["clickAction"] == data["url"] == url
    assert data["push"]["sound"] == "default"
    assert data["importance"] == "high"
