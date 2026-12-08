"""Family members' own photos (for people without a Home Assistant account).

The card crops the photo to a small square JPEG and sends it as a data URL.
It is saved in <config>/family_calendar_photos with a random file name and
served at /family_calendar/photos/<file>.
"""

from __future__ import annotations

import base64
import re
import secrets
from pathlib import Path

FOLDER = "family_calendar_photos"
URL = "/family_calendar/photos"
MAX_BYTES = 600_000
JPEG_MAGIC = b"\xff\xd8\xff"
NAME_RE = re.compile(r"^[a-z0-9]{1,40}-[a-f0-9]{24}\.jpg$")


class PhotoError(ValueError):
    """The photo can't be used."""


def decode_photo(data: str) -> bytes:
    """'data:image/jpeg;base64,...' -> JPEG bytes."""
    text = str(data or "")
    payload = text.split(",", 1)[1] if "," in text else text
    try:
        raw = base64.b64decode(payload, validate=True)
    except (ValueError, TypeError) as err:
        raise PhotoError("The photo is not valid") from err
    if not raw.startswith(JPEG_MAGIC):
        raise PhotoError("The photo must be a JPEG")
    if len(raw) > MAX_BYTES:
        raise PhotoError("The photo is too big")
    return raw


def new_name(member_id: str) -> str:
    """A file name nobody can guess (the folder is served without login, like HA's own uploaded images)."""
    return f"{re.sub(r'[^a-z0-9]', '', member_id.lower())[:40] or 'member'}-{secrets.token_hex(12)}.jpg"


def write_photo(folder: Path, name: str, raw: bytes) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(raw)


def remove_photo(folder: Path, url: str) -> None:
    """Delete a photo saved by us (only our own file names)."""
    name = str(url or "").rsplit("/", 1)[-1]
    if NAME_RE.match(name):
        (folder / name).unlink(missing_ok=True)
