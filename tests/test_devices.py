"""Tests for devices.py: which Companion apps belong to which Home Assistant user."""

import importlib.util
import re
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "devices", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "devices.py"
)
devices = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(devices)


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def test_phones_by_user():
    entries = [
        {"user_id": "u1", "device_name": "Pixel 8"},
        {"user_id": "u1", "device_name": "iPad"},
        {"user_id": "u2", "device_name": "Kid's iPhone"},
        {"user_id": "u2", "device_name": "Kid's iPhone"},  # registered twice
        {"device_name": "No user"},
        {"user_id": "u3"},
    ]
    assert devices.phones_by_user(entries, _slug) == {
        "u1": ["mobile_app_ipad", "mobile_app_pixel_8"],
        "u2": ["mobile_app_kid_s_iphone"],
    }


def test_only_existing_services():
    entries = [{"user_id": "u1", "device_name": "Old phone"}, {"user_id": "u1", "device_name": "New phone"}]
    out = devices.phones_by_user(entries, _slug, lambda s: s != "mobile_app_old_phone")
    assert out == {"u1": ["mobile_app_new_phone"]}
