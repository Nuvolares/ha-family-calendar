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
        "bell_entity": "",
        "bell_state": "on",
        "bell_camera": "",
        "bell_hold": 60,
        "bell_still": "",
        "bell_actions": [],
        "bell_sound": True,
    }


def test_doorbell():
    out = screen.clean_screen({"bell_entity": "binary_sensor.front_door_ding", "bell_state": " ringing ", "bell_camera": "camera.front_door", "bell_hold": 1})
    assert (out["bell_entity"], out["bell_state"], out["bell_camera"], out["bell_hold"]) == ("binary_sensor.front_door_ding", "ringing", "camera.front_door", 5)
    assert screen.clean_screen({"bell_still": "image.front_door_snapshot"})["bell_still"] == "image.front_door_snapshot"
    assert screen.clean_screen({"bell_still": "sensor.x"})["bell_still"] == ""
    bad = screen.clean_screen({"bell_entity": "not an entity", "bell_camera": "sensor.x", "bell_state": ""})
    assert (bad["bell_entity"], bad["bell_camera"], bad["bell_state"]) == ("", "", "on")


def test_drops_invalid_values():
    out = screen.clean_screen({"home": "chores:week", "idle": "soon", "ov_view": "year", "tabs": "calendar", "ov_doodles": 99})
    assert out["home"] == ""
    assert out["idle"] == 0
    assert out["ov_view"] == ""
    assert out["tabs"] == []
    assert out["ov_doodles"] == 20
    assert screen.clean_screen({"home": "overview", "idle": 99999})["idle"] == 3600
    assert screen.clean_screen({"home": "overview"})["home"] == "overview"


def test_doorbell_actions():
    out = screen.clean_screen({"bell_actions": ["switch.tablet_screen", "button.tablet_bring_to_foreground", "sensor.nope", "switch.tablet_screen", 5]})
    assert out["bell_actions"] == ["switch.tablet_screen", "button.tablet_bring_to_foreground"]
    assert screen.action_service("switch.tablet_screen") == ("switch", "turn_on")
    assert screen.action_service("light.tablet_screen") == ("light", "turn_on")
    assert screen.action_service("button.tablet_load_start_url") == ("button", "press")
    assert screen.action_service("script.doorbell") == ("script", "turn_on")
    assert screen.action_service("sensor.x") is None


def test_bell_sound():
    assert screen.clean_screen({})["bell_sound"] is True
    assert screen.clean_screen({"bell_sound": False})["bell_sound"] is False


def test_is_ring():
    assert screen.is_ring("binary_sensor.door", "off", "on", "on")
    assert not screen.is_ring("binary_sensor.door", "on", "on", "on")  # still ringing: once only
    assert not screen.is_ring("binary_sensor.door", "on", "off", "on")
    assert screen.is_ring("sensor.door", "idle", "Ringing", "ringing")
    assert not screen.is_ring("binary_sensor.door", "off", "unavailable", "unavailable")
    assert screen.is_ring("event.door_ding", "2026-12-08T10:00:00", "2026-12-08T10:05:00", "")
    assert not screen.is_ring("event.door_ding", None, "2026-12-08T10:05:00", "")  # Home Assistant just started
    assert not screen.is_ring("event.door_ding", "unavailable", "2026-12-08T10:05:00", "")
