"""Tests for photos.py: members' own photos."""

import base64
import importlib.util
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location(
    "photos", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "photos.py"
)
photos = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(photos)

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100


def test_decode_and_store(tmp_path):
    raw = photos.decode_photo("data:image/jpeg;base64," + base64.b64encode(JPEG).decode())
    assert raw == JPEG
    name = photos.new_name("ab12cd")
    assert photos.NAME_RE.match(name)
    assert name != photos.new_name("ab12cd")
    photos.write_photo(tmp_path, name, raw)
    assert (tmp_path / name).read_bytes() == JPEG
    photos.remove_photo(tmp_path, f"{photos.URL}/{name}")
    assert not (tmp_path / name).exists()


def test_rejects_bad_photos(tmp_path):
    with pytest.raises(photos.PhotoError):
        photos.decode_photo("data:image/png;base64," + base64.b64encode(b"\x89PNG....").decode())
    with pytest.raises(photos.PhotoError):
        photos.decode_photo("data:image/jpeg;base64,!!!")
    with pytest.raises(photos.PhotoError):
        photos.decode_photo(base64.b64encode(JPEG + b"0" * photos.MAX_BYTES).decode())
    other = tmp_path / "secrets.yaml"
    other.write_text("x")
    photos.remove_photo(tmp_path, "/family_calendar/photos/../secrets.yaml")
    photos.remove_photo(tmp_path, "secrets.yaml")
    assert other.exists()
